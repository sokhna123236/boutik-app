'use client';

import React, { createContext, useContext, useState, useEffect, useSyncExternalStore, useRef } from 'react';
import { Boutique, Produit, Client, Vente, Paiement, LigneVente, Depense, CategorieDepense } from '@/types/database';
import { BOUTIQUE_DEMO, PRODUITS_INITIAUX, CLIENTS_INITIAUX, VENTES_INITIALES } from '@/lib/mockData';
import { supabase, isSupabaseConfigured } from '@/lib/supabase/client';

function genererId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const DUREE_ESSAI_JOURS = 30;

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface BoutiqueContextType {
  boutique: Boutique;
  produits: Produit[];
  clients: Client[];
  ventes: Vente[];
  paiements: Paiement[];
  depenses: Depense[];
  isOnline: boolean;
  isSupabaseConnected: boolean;
  syncStatus: SyncStatus;
  joursEssaiRestants: number;
  essaiExpire: boolean;
  abonnementActif: boolean;
  pinActif: boolean;
  estModePatron: boolean;
  deverrouillerPatron: (pin: string) => boolean;
  verrouillerPatron: () => void;
  ajouterVente: (vente: {
    clientId: string | null;
    nomClient?: string;
    lignes: LigneVente[];
    total: number;
    montantPaye: number;
    modePaiement: 'especes' | 'wave' | 'orange_money' | 'dette';
  }) => Promise<Vente | null>;
  annulerVente: (venteId: string) => Promise<void>;
  enregistrerPaiementDette: (clientId: string, montant: number, modePaiement: 'especes' | 'wave' | 'orange_money') => Promise<number>;
  ajouterProduit: (nouveau: Omit<Produit, 'id'>) => Promise<void>;
  modifierProduit: (produitId: string, updates: Partial<Omit<Produit, 'id'>>) => Promise<void>;
  supprimerProduit: (produitId: string) => Promise<void>;
  mettreAJourStock: (produitId: string, quantiteDelta: number) => Promise<void>;
  ajouterClient: (nom: string, telephone: string, soldeDetteInitial?: number) => Promise<Client | null>;
  supprimerClient: (clientId: string) => Promise<void>;
  ajouterDepense: (libelle: string, montant: number, categorie: CategorieDepense) => Promise<void>;
  supprimerDepense: (depenseId: string) => Promise<void>;
  mettreAJourBoutique: (infos: Partial<Boutique>) => void;
  synchroniserMaintenant: () => Promise<void>;
  reinitialiserDonnees: () => void;
  viderDonneesBoutique: () => void;
}

const BoutiqueContext = createContext<BoutiqueContextType | undefined>(undefined);

const emptySubscribe = () => () => {};

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export function BoutiqueProvider({ children }: { children: React.ReactNode }) {
  const [boutique, setBoutique] = useState<Boutique>(BOUTIQUE_DEMO);
  const [produits, setProduits] = useState<Produit[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [ventes, setVentes] = useState<Vente[]>([]);
  const [paiements, setPaiements] = useState<Paiement[]>([]);
  const [depenses, setDepenses] = useState<Depense[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [patronDeverrouille, setPatronDeverrouille] = useState(false);
  const [supabaseUserId, setSupabaseUserId] = useState<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  const isOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true
  );

  // Date du jour (minuit) stable toute la journée pour calculer le décompte d'essai
  const aujourdHuiMs = useSyncExternalStore(
    emptySubscribe,
    () => {
      const m = new Date();
      return new Date(m.getFullYear(), m.getMonth(), m.getDate()).getTime();
    },
    () => 0
  );

  const abonnementActif = Boolean(
    aujourdHuiMs > 0 &&
    boutique.abonnement_actif_jusqu_a &&
    new Date(boutique.abonnement_actif_jusqu_a).getTime() >= aujourdHuiMs
  );

  const joursEssaiRestants = (() => {
    if (aujourdHuiMs === 0 || !boutique.created_at) return DUREE_ESSAI_JOURS;
    const debut = new Date(boutique.created_at);
    if (Number.isNaN(debut.getTime())) return DUREE_ESSAI_JOURS;
    const debutMinuit = new Date(debut.getFullYear(), debut.getMonth(), debut.getDate()).getTime();
    const joursEcoules = Math.max(0, Math.floor((aujourdHuiMs - debutMinuit) / (1000 * 60 * 60 * 24)));
    return Math.max(0, DUREE_ESSAI_JOURS - joursEcoules);
  })();

  const essaiExpire = aujourdHuiMs > 0 && !abonnementActif && joursEssaiRestants <= 0;

  // Bloque toutes les écritures en mode lecture seule (après expiration de l'essai)
  const ecritureBloquee = essaiExpire;

  const pinActif = Boolean(boutique.code_pin && boutique.code_pin.length >= 4);
  const estModePatron = !pinActif || patronDeverrouille;

  const deverrouillerPatron = (pin: string): boolean => {
    if (!pinActif) return true;
    if (pin === boutique.code_pin) {
      setPatronDeverrouille(true);
      return true;
    }
    return false;
  };

  const verrouillerPatron = () => {
    setPatronDeverrouille(false);
  };

  // Charger depuis Supabase si configuré et authentifié
  const chargerDepuisSupabase = async (uid: string) => {
    if (!supabase) return false;
    setSyncStatus('syncing');
    try {
      const [bRes, pRes, cRes, vRes, payRes, dRes] = await Promise.all([
        supabase.from('boutiques').select('*').eq('id', uid).maybeSingle(),
        supabase.from('produits').select('*').eq('boutique_id', uid).order('created_at', { ascending: false }),
        supabase.from('clients').select('*').eq('boutique_id', uid).order('created_at', { ascending: true }),
        supabase.from('ventes').select('*').eq('boutique_id', uid).order('created_at', { ascending: false }),
        supabase.from('paiements').select('*').eq('boutique_id', uid).order('created_at', { ascending: false }),
        supabase.from('depenses').select('*').eq('boutique_id', uid).order('created_at', { ascending: false }),
      ]);

      if (pRes.error || cRes.error || vRes.error || payRes.error || dRes.error) {
        console.error('Erreur chargement Supabase:', pRes.error || cRes.error || vRes.error || payRes.error || dRes.error);
        setSyncStatus('error');
        return false;
      }

      if (bRes.data) setBoutique(bRes.data as Boutique);
      if (pRes.data) setProduits((pRes.data as Produit[]).map(p => ({ ...p, prix_achat: Number(p.prix_achat), prix_vente: Number(p.prix_vente), quantite_stock: Number(p.quantite_stock), seuil_alerte: Number(p.seuil_alerte) })));
      if (cRes.data) setClients((cRes.data as Client[]).map(c => ({ ...c, solde_dette: Number(c.solde_dette) })));
      if (vRes.data) setVentes((vRes.data as Vente[]).map(v => ({ ...v, total: Number(v.total), montant_paye: Number(v.montant_paye), reste_a_payer: Number(v.reste_a_payer) })));
      if (payRes.data) setPaiements((payRes.data as Paiement[]).map(p => ({ ...p, montant: Number(p.montant) })));
      if (dRes.data) setDepenses((dRes.data as Depense[]).map(d => ({ ...d, montant: Number(d.montant) })));

      setSyncStatus('synced');
      return true;
    } catch (e) {
      console.error('Erreur réseau Supabase:', e);
      setSyncStatus('error');
      return false;
    }
  };

  // Charger depuis le localStorage (puis Supabase si session active)
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(async () => {
      if (cancelled) return;
      try {
        const storedBoutique = localStorage.getItem('boutik_boutique');
        const storedProduits = localStorage.getItem('boutik_produits');
        const storedClients = localStorage.getItem('boutik_clients');
        const storedVentes = localStorage.getItem('boutik_ventes');
        const storedPaiements = localStorage.getItem('boutik_paiements');
        const storedDepenses = localStorage.getItem('boutik_depenses');

        if (storedBoutique) {
          const parsed = JSON.parse(storedBoutique) as Boutique;
          if (!parsed.created_at) {
            const storedStart = localStorage.getItem('boutik_essai_debut');
            const debutIso = storedStart || new Date().toISOString();
            localStorage.setItem('boutik_essai_debut', debutIso);
            parsed.created_at = debutIso;
          }
          setBoutique(parsed);
        } else {
          const storedStart = localStorage.getItem('boutik_essai_debut');
          const debutIso = storedStart || new Date().toISOString();
          localStorage.setItem('boutik_essai_debut', debutIso);
          setBoutique({ ...BOUTIQUE_DEMO, created_at: debutIso });
        }
        setProduits(storedProduits ? JSON.parse(storedProduits) : PRODUITS_INITIAUX);
        setClients(storedClients ? JSON.parse(storedClients) : CLIENTS_INITIAUX);
        setVentes(storedVentes ? JSON.parse(storedVentes) : VENTES_INITIALES);
        setPaiements(storedPaiements ? JSON.parse(storedPaiements) : []);
        setDepenses(storedDepenses ? JSON.parse(storedDepenses) : []);
      } catch (e) {
        console.error('Erreur lors de la lecture du localStorage:', e);
        setProduits(PRODUITS_INITIAUX);
        setClients(CLIENTS_INITIAUX);
        setVentes(VENTES_INITIALES);
      } finally {
        if (!cancelled) setIsLoaded(true);
      }

      if (isSupabaseConfigured && supabase && navigator.onLine) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!cancelled && session?.user) {
          userIdRef.current = session.user.id;
          setSupabaseUserId(session.user.id);
          await chargerDepuisSupabase(session.user.id);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Sauvegarder dans localStorage dès modification (cache hors-ligne)
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem('boutik_boutique', JSON.stringify(boutique));
      localStorage.setItem('boutik_produits', JSON.stringify(produits));
      localStorage.setItem('boutik_clients', JSON.stringify(clients));
      localStorage.setItem('boutik_ventes', JSON.stringify(ventes));
      localStorage.setItem('boutik_paiements', JSON.stringify(paiements));
      localStorage.setItem('boutik_depenses', JSON.stringify(depenses));
    } catch (e) {
      console.error('Erreur lors de la sauvegarde dans localStorage:', e);
    }
  }, [boutique, produits, clients, ventes, paiements, depenses, isLoaded]);

  // Helper d'écriture Supabase non-bloquant (offline-first)
  const syncSupabase = async (fn: (uid: string) => PromiseLike<{ error: unknown }>) => {
    const uid = userIdRef.current;
    if (!isSupabaseConfigured || !supabase || !uid || !navigator.onLine) return;
    try {
      setSyncStatus('syncing');
      const { error } = await fn(uid);
      if (error) {
        console.error('Erreur sync Supabase:', error);
        setSyncStatus('error');
      } else {
        setSyncStatus('synced');
      }
    } catch (e) {
      console.error('Exception sync Supabase:', e);
      setSyncStatus('error');
    }
  };

  const synchroniserMaintenant = async () => {
    const uid = userIdRef.current;
    if (!isSupabaseConfigured || !supabase || !uid) return;
    await chargerDepuisSupabase(uid);
  };

  // 1. Ajouter une vente (retourne la vente créée pour pouvoir envoyer le reçu WhatsApp)
  const ajouterVente = async (venteData: {
    clientId: string | null;
    nomClient?: string;
    lignes: LigneVente[];
    total: number;
    montantPaye: number;
    modePaiement: 'especes' | 'wave' | 'orange_money' | 'dette';
  }): Promise<Vente | null> => {
    if (ecritureBloquee) return null;
    const total = Math.max(0, venteData.total);
    const montantPayeEffectif = Math.min(total, Math.max(0, venteData.montantPaye));
    const resteAPayer = Math.max(0, total - montantPayeEffectif);
    const statut = resteAPayer === 0 ? 'paye' : (montantPayeEffectif === 0 ? 'dette_totale' : 'dette_partielle');

    const lignesAvecCout = venteData.lignes.map(l => {
      const prod = produits.find(p => p.id === l.produit_id);
      return {
        ...l,
        prix_achat: l.prix_achat ?? prod?.prix_achat ?? 0,
      };
    });

    const nouvelleVente: Vente = {
      id: genererId('v'),
      client_id: venteData.clientId,
      nom_client: venteData.nomClient || (venteData.clientId ? clients.find(c => c.id === venteData.clientId)?.nom : 'Passant'),
      total,
      montant_paye: montantPayeEffectif,
      reste_a_payer: resteAPayer,
      mode_paiement: venteData.modePaiement,
      statut,
      lignes: lignesAvecCout,
      created_at: new Date().toISOString(),
    };

    setVentes(prev => [nouvelleVente, ...prev]);

    const updatedStocks: { id: string; stock: number }[] = [];
    setProduits(prev =>
      prev.map(p => {
        const ligne = lignesAvecCout.find(l => l.produit_id === p.id);
        if (ligne) {
          const newStock = Math.max(0, p.quantite_stock - ligne.quantite);
          updatedStocks.push({ id: p.id, stock: newStock });
          return { ...p, quantite_stock: newStock };
        }
        return p;
      })
    );

    let newClientSolde: number | null = null;
    if (venteData.clientId && resteAPayer > 0) {
      setClients(prev =>
        prev.map(c => {
          if (c.id === venteData.clientId) {
            newClientSolde = c.solde_dette + resteAPayer;
            return { ...c, solde_dette: newClientSolde };
          }
          return c;
        })
      );
    }

    void syncSupabase(async uid => {
      const res = await supabase!.from('ventes').insert({ ...nouvelleVente, boutique_id: uid });
      if (res.error) return res;
      for (const s of updatedStocks) {
        await supabase!.from('produits').update({ quantite_stock: s.stock }).eq('id', s.id).eq('boutique_id', uid);
      }
      if (venteData.clientId && newClientSolde !== null) {
        await supabase!.from('clients').update({ solde_dette: newClientSolde }).eq('id', venteData.clientId).eq('boutique_id', uid);
      }
      return { error: null };
    });

    return nouvelleVente;
  };

  // 1b. Annuler une vente (remet le stock + ajuste la dette du client)
  const annulerVente = async (venteId: string) => {
    if (ecritureBloquee) return;
    const vente = ventes.find(v => v.id === venteId);
    if (!vente) return;

    setVentes(prev => prev.filter(v => v.id !== venteId));

    const updatedStocks: { id: string; stock: number }[] = [];
    setProduits(prev =>
      prev.map(p => {
        const ligne = vente.lignes.find(l => l.produit_id === p.id);
        if (ligne) {
          const newStock = p.quantite_stock + ligne.quantite;
          updatedStocks.push({ id: p.id, stock: newStock });
          return { ...p, quantite_stock: newStock };
        }
        return p;
      })
    );

    let newClientSolde: number | null = null;
    if (vente.client_id && vente.reste_a_payer > 0) {
      setClients(prev =>
        prev.map(c => {
          if (c.id === vente.client_id) {
            newClientSolde = Math.max(0, c.solde_dette - vente.reste_a_payer);
            return { ...c, solde_dette: newClientSolde };
          }
          return c;
        })
      );
    }

    void syncSupabase(async uid => {
      const res = await supabase!.from('ventes').delete().eq('id', venteId).eq('boutique_id', uid);
      if (res.error) return res;
      for (const s of updatedStocks) {
        await supabase!.from('produits').update({ quantite_stock: s.stock }).eq('id', s.id).eq('boutique_id', uid);
      }
      if (vente.client_id && newClientSolde !== null) {
        await supabase!.from('clients').update({ solde_dette: newClientSolde }).eq('id', vente.client_id).eq('boutique_id', uid);
      }
      return { error: null };
    });
  };

  // 2. Enregistrer un remboursement de dette (retourne le montant effectif encaissé)
  const enregistrerPaiementDette = async (
    clientId: string,
    montant: number,
    modePaiement: 'especes' | 'wave' | 'orange_money'
  ): Promise<number> => {
    if (ecritureBloquee) return 0;
    const client = clients.find(c => c.id === clientId);
    const montantValide = Math.max(0, montant);
    const montantEffectif = client ? Math.min(montantValide, client.solde_dette) : montantValide;
    if (montantEffectif <= 0) return 0;

    const nouveauPaiement: Paiement = {
      id: genererId('pay'),
      client_id: clientId,
      montant: montantEffectif,
      mode_paiement: modePaiement,
      created_at: new Date().toISOString(),
    };

    const nouveauSolde = client ? Math.max(0, client.solde_dette - montantEffectif) : 0;

    setPaiements(prev => [nouveauPaiement, ...prev]);
    setClients(prev =>
      prev.map(c => (c.id === clientId ? { ...c, solde_dette: nouveauSolde } : c))
    );

    void syncSupabase(async uid => {
      const res = await supabase!.from('paiements').insert({ ...nouveauPaiement, boutique_id: uid });
      if (res.error) return res;
      return supabase!.from('clients').update({ solde_dette: nouveauSolde }).eq('id', clientId).eq('boutique_id', uid);
    });

    return montantEffectif;
  };

  // 3. Ajouter un produit
  const ajouterProduit = async (nouveau: Omit<Produit, 'id'>) => {
    if (ecritureBloquee) return;
    const produit: Produit = {
      ...nouveau,
      id: genererId('prod'),
      created_at: new Date().toISOString(),
    };
    setProduits(prev => [produit, ...prev]);
    void syncSupabase(uid => supabase!.from('produits').insert({ ...produit, boutique_id: uid }));
  };

  // 3b. Modifier un produit
  const modifierProduit = async (produitId: string, updates: Partial<Omit<Produit, 'id'>>) => {
    if (ecritureBloquee) return;
    setProduits(prev =>
      prev.map(p => (p.id === produitId ? { ...p, ...updates } : p))
    );
    void syncSupabase(uid =>
      supabase!.from('produits').update(updates).eq('id', produitId).eq('boutique_id', uid)
    );
  };

  // 3c. Supprimer un produit
  const supprimerProduit = async (produitId: string) => {
    if (ecritureBloquee) return;
    setProduits(prev => prev.filter(p => p.id !== produitId));
    void syncSupabase(uid =>
      supabase!.from('produits').delete().eq('id', produitId).eq('boutique_id', uid)
    );
  };

  // 4. Mettre à jour le stock (réapprovisionnement ou ajustement)
  const mettreAJourStock = async (produitId: string, quantiteDelta: number) => {
    if (ecritureBloquee) return;
    let newStock = 0;
    setProduits(prev =>
      prev.map(p => {
        if (p.id === produitId) {
          newStock = Math.max(0, p.quantite_stock + quantiteDelta);
          return { ...p, quantite_stock: newStock };
        }
        return p;
      })
    );
    void syncSupabase(uid =>
      supabase!.from('produits').update({ quantite_stock: newStock }).eq('id', produitId).eq('boutique_id', uid)
    );
  };

  // 5. Ajouter un client rapidement (avec dette initiale optionnelle)
  const ajouterClient = async (nom: string, telephone: string, soldeDetteInitial: number = 0): Promise<Client | null> => {
    if (ecritureBloquee) return null;
    const nouveauClient: Client = {
      id: genererId('c'),
      nom,
      telephone,
      solde_dette: Math.max(0, soldeDetteInitial),
      created_at: new Date().toISOString(),
    };
    setClients(prev => [...prev, nouveauClient]);
    void syncSupabase(uid => supabase!.from('clients').insert({ ...nouveauClient, boutique_id: uid }));
    return nouveauClient;
  };

  // 5b. Supprimer un client
  const supprimerClient = async (clientId: string) => {
    if (ecritureBloquee) return;
    setClients(prev => prev.filter(c => c.id !== clientId));
    void syncSupabase(uid =>
      supabase!.from('clients').delete().eq('id', clientId).eq('boutique_id', uid)
    );
  };

  // 6. Dépenses quotidiennes
  const ajouterDepense = async (libelle: string, montant: number, categorie: CategorieDepense) => {
    if (ecritureBloquee) return;
    const montantValide = Math.max(0, montant);
    if (!libelle.trim() || montantValide <= 0) return;
    const nouvelleDepense: Depense = {
      id: genererId('dep'),
      libelle: libelle.trim(),
      categorie,
      montant: montantValide,
      created_at: new Date().toISOString(),
    };
    setDepenses(prev => [nouvelleDepense, ...prev]);
    void syncSupabase(uid => supabase!.from('depenses').insert({ ...nouvelleDepense, boutique_id: uid }));
  };

  const supprimerDepense = async (depenseId: string) => {
    if (ecritureBloquee) return;
    setDepenses(prev => prev.filter(d => d.id !== depenseId));
    void syncSupabase(uid =>
      supabase!.from('depenses').delete().eq('id', depenseId).eq('boutique_id', uid)
    );
  };

  // 7. Mettre à jour les paramètres boutique
  const mettreAJourBoutique = (infos: Partial<Boutique>) => {
    setBoutique(prev => {
      const updated = { ...prev, ...infos };
      if (!updated.code_pin) {
        setPatronDeverrouille(false);
      }
      return updated;
    });
    void syncSupabase(uid => supabase!.from('boutiques').update(infos).eq('id', uid));
  };

  // Réinitialiser les données aux valeurs de démo
  const reinitialiserDonnees = () => {
    if (ecritureBloquee) return;
    setBoutique(prev => ({ ...BOUTIQUE_DEMO, created_at: prev.created_at, abonnement_actif_jusqu_a: prev.abonnement_actif_jusqu_a }));
    setProduits(PRODUITS_INITIAUX);
    setClients(CLIENTS_INITIAUX);
    setVentes(VENTES_INITIALES);
    setPaiements([]);
    setDepenses([]);
    try {
      localStorage.removeItem('boutik_boutique');
      localStorage.removeItem('boutik_produits');
      localStorage.removeItem('boutik_clients');
      localStorage.removeItem('boutik_ventes');
      localStorage.removeItem('boutik_paiements');
      localStorage.removeItem('boutik_depenses');
    } catch (e) {
      console.error('Erreur lors de la réinitialisation du localStorage:', e);
    }
  };

  // Vider pour démarrer une vraie boutique vierge
  const viderDonneesBoutique = () => {
    if (ecritureBloquee) return;
    setProduits([]);
    setClients([]);
    setVentes([]);
    setPaiements([]);
    setDepenses([]);
    localStorage.removeItem('boutik_produits');
    localStorage.removeItem('boutik_clients');
    localStorage.removeItem('boutik_ventes');
    localStorage.removeItem('boutik_paiements');
    localStorage.removeItem('boutik_depenses');
  };

  return (
    <BoutiqueContext.Provider
      value={{
        boutique,
        produits,
        clients,
        ventes,
        paiements,
        depenses,
        isOnline,
        isSupabaseConnected: isSupabaseConfigured && Boolean(supabaseUserId),
        syncStatus,
        joursEssaiRestants,
        essaiExpire,
        abonnementActif,
        pinActif,
        estModePatron,
        deverrouillerPatron,
        verrouillerPatron,
        ajouterVente,
        annulerVente,
        enregistrerPaiementDette,
        ajouterProduit,
        modifierProduit,
        supprimerProduit,
        mettreAJourStock,
        ajouterClient,
        supprimerClient,
        ajouterDepense,
        supprimerDepense,
        mettreAJourBoutique,
        synchroniserMaintenant,
        reinitialiserDonnees,
        viderDonneesBoutique,
      }}
    >
      {children}
    </BoutiqueContext.Provider>
  );
}

export function useBoutique() {
  const context = useContext(BoutiqueContext);
  if (!context) {
    throw new Error('useBoutique doit être utilisé au sein de BoutiqueProvider');
  }
  return context;
}
