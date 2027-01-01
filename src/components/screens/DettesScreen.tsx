'use client';

import React, { useState } from 'react';
import { useBoutique } from '@/context/BoutiqueContext';
import { Client } from '@/types/database';
import {
  genererLienWhatsApp,
  genererLienRecuPaiementWhatsApp,
  genererLienReleveClientWhatsApp,
  formatDateCourte,
} from '@/lib/whatsapp';
import { PinModal } from '@/components/PinModal';
import {
  MessageSquare,
  CreditCard,
  Search,
  UserPlus,
  CheckCircle,
  AlertCircle,
  Phone,
  X,
  Users,
  History,
  Trash2,
  Clock,
  Lock,
} from 'lucide-react';

const emptySubscribe = () => () => {};

const LABELS_MODE: Record<string, string> = {
  especes: 'Espèces',
  wave: 'Wave',
  orange_money: 'Orange Money',
  dette: 'Dette',
};

export function DettesScreen() {
  const {
    clients,
    ventes,
    paiements,
    boutique,
    enregistrerPaiementDette,
    ajouterClient,
    supprimerClient,
    estModePatron,
    deverrouillerPatron,
    essaiExpire,
  } = useBoutique();

  const maintenantMs = React.useSyncExternalStore(
    emptySubscribe,
    () => {
      const m = new Date();
      return new Date(m.getFullYear(), m.getMonth(), m.getDate()).getTime();
    },
    () => 0
  );

  const [recherche, setRecherche] = useState('');
  const [langueRappel, setLangueRappel] = useState<'fr' | 'wo'>('fr');
  const [filtreMode, setFiltreMode] = useState<'tous' | 'dettes'>('dettes');

  // Modale de remboursement
  const [clientEnRemboursement, setClientEnRemboursement] = useState<string | null>(null);
  const [montantRemboursement, setMontantRemboursement] = useState<number>(0);
  const [modeRemboursement, setModeRemboursement] = useState<'especes' | 'wave' | 'orange_money'>('especes');

  // Toast reçu WhatsApp après paiement
  const [toastPaiement, setToastPaiement] = useState<{ texte: string; lienWa: string } | null>(null);

  // Modale historique / relevé client
  const [clientHistoriqueId, setClientHistoriqueId] = useState<string | null>(null);

  // Modale d'ajout nouveau client
  const [modalNouveauClient, setModalNouveauClient] = useState(false);
  const [nomClient, setNomClient] = useState('');
  const [telClient, setTelClient] = useState('');
  const [detteInitiale, setDetteInitiale] = useState<string>('');

  // PIN Patron
  const [pinModal, setPinModal] = useState(false);
  const [actionApresPin, setActionApresPin] = useState<(() => void) | null>(null);

  const demanderActionProtegee = (action: () => void) => {
    if (estModePatron) {
      action();
    } else {
      setActionApresPin(() => action);
      setPinModal(true);
    }
  };

  // Filtrer selon le mode sélectionné
  const clientsFiltres = clients
    .filter(c => {
      if (filtreMode === 'dettes') return c.solde_dette > 0;
      return true;
    })
    .filter(c =>
      c.nom.toLowerCase().includes(recherche.toLowerCase()) ||
      c.telephone.includes(recherche)
    )
    .sort((a, b) => b.solde_dette - a.solde_dette);

  // Ancienneté approximative de la dette la plus ancienne
  const getJoursDette = (client: Client): number => {
    if (client.solde_dette <= 0 || maintenantMs === 0) return 0;
    const ventesCredit = ventes
      .filter(v => v.client_id === client.id && v.reste_a_payer > 0)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const refIso = ventesCredit[0]?.created_at || client.created_at;
    if (!refIso) return 0;
    return Math.max(0, Math.floor((maintenantMs - new Date(refIso).getTime()) / (1000 * 60 * 60 * 24)));
  };

  const totalDettes = clients.reduce((acc, c) => acc + c.solde_dette, 0);
  const nbDebiteurs = clients.filter(c => c.solde_dette > 0).length;

  const ouvrirRemboursement = (clientId: string, soldeActuel: number) => {
    setClientEnRemboursement(clientId);
    setMontantRemboursement(soldeActuel);
    setModeRemboursement('especes');
  };

  const validerRemboursement = async () => {
    if (!clientEnRemboursement || !clientCible || montantRemboursement <= 0) return;
    const montantEffectif = await enregistrerPaiementDette(
      clientEnRemboursement,
      Math.min(Math.max(0, montantRemboursement), clientCible.solde_dette),
      modeRemboursement
    );
    if (montantEffectif > 0) {
      const nouveauSolde = Math.max(0, clientCible.solde_dette - montantEffectif);
      setToastPaiement({
        texte: `Paiement de ${montantEffectif.toLocaleString('fr-FR')} FCFA enregistré pour ${clientCible.nom}.`,
        lienWa: genererLienRecuPaiementWhatsApp({
          telephoneClient: clientCible.telephone,
          nomClient: clientCible.nom,
          nomBoutique: boutique.nom_boutique,
          telephoneBoutique: boutique.telephone,
          montantVerse: montantEffectif,
          nouveauSolde,
          modePaiement: LABELS_MODE[modeRemboursement] || modeRemboursement,
        }),
      });
    }
    setClientEnRemboursement(null);
  };

  const creerNouveauClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomClient.trim()) return;

    const montant = Math.max(0, parseFloat(detteInitiale) || 0);
    await ajouterClient(nomClient.trim(), telClient.trim(), montant);

    setNomClient('');
    setTelClient('');
    setDetteInitiale('');
    setModalNouveauClient(false);
    setFiltreMode('tous');
  };

  const handleSupprimerClient = (client: Client) => {
    demanderActionProtegee(() => {
      if (confirm(`Supprimer le client « ${client.nom} » ?`)) {
        void supprimerClient(client.id);
        setClientHistoriqueId(null);
      }
    });
  };

  const clientCible = clients.find(c => c.id === clientEnRemboursement);
  const clientHistorique = clients.find(c => c.id === clientHistoriqueId);

  const ventesClient = clientHistorique
    ? ventes.filter(v => v.client_id === clientHistorique.id)
    : [];
  const paiementsClient = clientHistorique
    ? paiements.filter(p => p.client_id === clientHistorique.id)
    : [];

  type Mouvement =
    | { id: string; type: 'vente'; date: string; montant: number; detail: string; total: number }
    | { id: string; type: 'paiement'; date: string; montant: number; detail: string };

  const mouvementsClient: Mouvement[] = clientHistorique
    ? [
        ...ventesClient.map(v => ({
          id: v.id,
          type: 'vente' as const,
          date: v.created_at,
          montant: v.reste_a_payer,
          total: v.total,
          detail: v.lignes.map(l => `${l.quantite}x ${l.nom_produit}`).join(', '),
        })),
        ...paiementsClient.map(p => ({
          id: p.id,
          type: 'paiement' as const,
          date: p.created_at,
          montant: p.montant,
          detail: `Règlement par ${LABELS_MODE[p.mode_paiement] || p.mode_paiement}`,
        })),
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    : [];

  return (
    <div className="pb-24 max-w-md mx-auto">
      {/* Bannière reçu paiement WhatsApp */}
      {toastPaiement && (
        <div className="fixed top-16 left-4 right-4 z-50 max-w-md mx-auto bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-lg text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold">{toastPaiement.texte}</span>
            <button onClick={() => setToastPaiement(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <a
            href={toastPaiement.lienWa}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 w-full bg-white text-emerald-700 font-bold text-xs py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 hover:bg-emerald-50"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Envoyer le reçu de paiement sur WhatsApp</span>
          </a>
        </div>
      )}

      {/* Carte Résumé */}
      <div className="p-4 bg-gradient-to-br from-rose-600 to-amber-600 text-white shadow-md">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs uppercase tracking-wider text-rose-100 font-semibold">
              Total à recouvrer
            </span>
            <div className="text-3xl font-black mt-1">
              {totalDettes.toLocaleString('fr-FR')} <span className="text-sm font-semibold">FCFA</span>
            </div>
          </div>
          <div className="bg-white/20 backdrop-blur-xs p-3 rounded-2xl">
            <AlertCircle className="w-7 h-7 text-white" />
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-white/20 flex items-center justify-between text-xs text-rose-100">
          <span>{nbDebiteurs} client{nbDebiteurs > 1 ? 's' : ''} endetté{nbDebiteurs > 1 ? 's' : ''} • {clients.length} au total</span>

          <div className="flex items-center gap-1 bg-black/20 p-1 rounded-lg">
            <span className="text-[11px] pr-1">Rappels :</span>
            <button
              onClick={() => setLangueRappel('fr')}
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${langueRappel === 'fr' ? 'bg-white text-rose-700' : 'text-white/80'}`}
            >FR</button>
            <button
              onClick={() => setLangueRappel('wo')}
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${langueRappel === 'wo' ? 'bg-white text-rose-700' : 'text-white/80'}`}
            >Wolof</button>
          </div>
        </div>
      </div>

      {/* Barre outils */}
      <div className="p-3 bg-gray-50 border-b border-gray-200 space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher un client ou tél..."
              value={recherche}
              onChange={e => setRecherche(e.target.value)}
              className="w-full bg-white pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-emerald-600 shadow-2xs"
            />
          </div>
          <button
            onClick={() => setModalNouveauClient(true)}
            disabled={essaiExpire}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed active:scale-95 text-white p-2.5 rounded-xl shadow-xs flex items-center justify-center"
            title={essaiExpire ? 'Mode lecture seule' : 'Nouveau client'}
          >
            <UserPlus className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-1 p-1 bg-gray-200 rounded-xl">
          <button
            onClick={() => setFiltreMode('dettes')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${
              filtreMode === 'dettes' ? 'bg-white text-rose-700 shadow-xs' : 'text-gray-500'
            }`}
          >
            Avec dettes ({nbDebiteurs})
          </button>
          <button
            onClick={() => setFiltreMode('tous')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${
              filtreMode === 'tous' ? 'bg-white text-gray-700 shadow-xs' : 'text-gray-500'
            }`}
          >
            <span className="flex items-center justify-center gap-1">
              <Users className="w-3 h-3" /> Tous ({clients.length})
            </span>
          </button>
        </div>
      </div>

      {/* Liste des clients */}
      <div className="p-4 space-y-3">
        {clientsFiltres.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-gray-200 p-6">
            <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto mb-2" />
            <h3 className="font-bold text-gray-900 text-base">
              {filtreMode === 'dettes' ? 'Aucune dette en attente !' : 'Aucun client enregistré'}
            </h3>
            <p className="text-xs text-gray-500 mt-1">
              {filtreMode === 'dettes'
                ? 'Tous vos clients sont à jour. Bravo !'
                : 'Ajoutez votre premier client avec le bouton +'}
            </p>
          </div>
        ) : (
          clientsFiltres.map(client => {
            const lienWhatsApp = genererLienWhatsApp({
              telephoneClient: client.telephone,
              nomClient: client.nom,
              montantDette: client.solde_dette,
              nomBoutique: boutique.nom_boutique,
              telephoneBoutique: boutique.telephone,
              langue: langueRappel,
            });

            const aUneDette = client.solde_dette > 0;
            const joursDette = getJoursDette(client);

            return (
              <div
                key={client.id}
                className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs hover:shadow-xs transition-shadow"
              >
                <div
                  className="flex items-start justify-between cursor-pointer"
                  onClick={() => setClientHistoriqueId(client.id)}
                >
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="font-bold text-gray-900 text-base">{client.nom}</h3>
                      {aUneDette && joursDette >= 7 && (
                        <span
                          className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                            joursDette >= 15
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          {joursDette}j
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-xs text-gray-500 mt-0.5">
                      <Phone className="w-3 h-3" />
                      <span>{client.telephone || 'Aucun numéro'}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    {aUneDette ? (
                      <>
                        <span className="text-xs text-gray-500">Doit</span>
                        <div className="text-lg font-black text-rose-600">
                          {client.solde_dette.toLocaleString('fr-FR')} <span className="text-xs">FCFA</span>
                        </div>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-full">
                        <CheckCircle className="w-3 h-3" /> À jour
                      </span>
                    )}
                  </div>
                </div>

                {/* Boutons d'action */}
                <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setClientHistoriqueId(client.id)}
                    className="p-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl flex items-center justify-center"
                    title="Voir l'historique / relevé"
                  >
                    <History className="w-4 h-4" />
                  </button>

                  {aUneDette && client.telephone.trim() ? (
                    <a
                      href={lienWhatsApp}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all"
                    >
                      <MessageSquare className="w-4 h-4 fill-white" />
                      <span>Rappeler</span>
                    </a>
                  ) : aUneDette ? (
                    <button
                      disabled
                      className="flex-1 bg-gray-100 text-gray-400 py-2 px-3 rounded-xl text-xs font-medium cursor-not-allowed"
                    >
                      Pas de tél
                    </button>
                  ) : (
                    <div className="flex-1 text-center text-xs text-emerald-600 font-semibold py-2">
                      ✓ Aucune dette
                    </div>
                  )}

                  {aUneDette && (
                    <button
                      onClick={() => ouvrirRemboursement(client.id, client.solde_dette)}
                      disabled={essaiExpire}
                      className="flex-1 bg-gray-900 hover:bg-gray-800 disabled:bg-gray-300 disabled:cursor-not-allowed active:scale-95 text-white py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>{essaiExpire ? 'Lecture seule' : 'Encaisser'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modale Historique / Relevé de compte client */}
      {clientHistorique && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 max-h-[88vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div>
                <h3 className="font-bold text-gray-900 text-base">{clientHistorique.nom}</h3>
                <p className="text-xs text-gray-500">{clientHistorique.telephone || 'Aucun téléphone'}</p>
              </div>
              <button
                onClick={() => setClientHistoriqueId(null)}
                className="p-1 rounded-full text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="my-3 bg-gray-50 rounded-2xl p-3 flex items-center justify-between">
              <div>
                <span className="text-[11px] text-gray-500 block">Solde actuel restant</span>
                <span className={`text-xl font-black ${clientHistorique.solde_dette > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {clientHistorique.solde_dette.toLocaleString('fr-FR')} FCFA
                </span>
              </div>
              <a
                href={genererLienReleveClientWhatsApp({
                  telephoneClient: clientHistorique.telephone,
                  nomClient: clientHistorique.nom,
                  soldeActuel: clientHistorique.solde_dette,
                  nomBoutique: boutique.nom_boutique,
                  telephoneBoutique: boutique.telephone,
                  ventes: ventesClient,
                  paiements: paiementsClient,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Relevé WA</span>
              </a>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {mouvementsClient.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-8">
                  Aucun mouvement enregistré pour ce client.
                </p>
              ) : (
                mouvementsClient.map(m => (
                  <div key={m.id} className="p-3 rounded-xl border border-gray-100 bg-gray-50/70 flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            m.type === 'paiement'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {m.type === 'paiement' ? 'Paiement' : m.montant > 0 ? 'Crédit' : 'Payé comptant'}
                        </span>
                        <span className="text-[11px] text-gray-400">{formatDateCourte(m.date)}</span>
                      </div>
                      <p className="text-xs text-gray-600 mt-1 line-clamp-2">{m.detail || '—'}</p>
                    </div>
                    <div className="text-right font-black text-xs whitespace-nowrap">
                      {m.type === 'paiement' ? (
                        <span className="text-emerald-700">-{m.montant.toLocaleString('fr-FR')} F</span>
                      ) : m.montant > 0 ? (
                        <span className="text-rose-600">+{m.montant.toLocaleString('fr-FR')} F</span>
                      ) : (
                        <span className="text-gray-500">{m.total.toLocaleString('fr-FR')} F</span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleSupprimerClient(clientHistorique)}
                disabled={essaiExpire}
                className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed text-rose-600 text-xs font-bold flex items-center gap-1"
              >
                {!estModePatron ? <Lock className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>Supprimer</span>
              </button>
              <button
                type="button"
                onClick={() => setClientHistoriqueId(null)}
                className="py-2 px-4 rounded-xl bg-gray-900 text-white text-xs font-bold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Encaissement */}
      {clientEnRemboursement && clientCible && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div>
                <h3 className="font-bold text-gray-900 text-base">Règlement de dette</h3>
                <p className="text-xs text-gray-500">Client : {clientCible.nom}</p>
              </div>
              <button onClick={() => setClientEnRemboursement(null)} className="p-1 rounded-full text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="my-4 bg-gray-50 rounded-2xl p-4 text-center">
              <span className="text-xs text-gray-500">Dette totale actuelle</span>
              <div className="text-2xl font-black text-rose-600">
                {clientCible.solde_dette.toLocaleString('fr-FR')} FCFA
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Montant que le client verse aujourd&apos;hui
              </label>
              <input
                type="number"
                step="any"
                min="0"
                max={clientCible.solde_dette}
                placeholder="0"
                value={montantRemboursement === 0 ? '' : montantRemboursement}
                onChange={e =>
                  setMontantRemboursement(
                    Math.min(clientCible.solde_dette, Math.max(0, Number(e.target.value) || 0))
                  )
                }
                className="w-full text-xl font-bold p-3 rounded-xl border border-gray-300 text-center focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setMontantRemboursement(clientCible.solde_dette)}
                  className="flex-1 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-lg"
                >
                  Tout solder ({clientCible.solde_dette.toLocaleString('fr-FR')} F)
                </button>
                <button
                  type="button"
                  onClick={() => setMontantRemboursement(Math.floor(clientCible.solde_dette / 2))}
                  className="flex-1 py-1.5 bg-gray-100 text-gray-700 text-xs font-bold rounded-lg"
                >
                  Moitié (50%)
                </button>
              </div>
            </div>

            <div className="mb-5">
              <label className="block text-xs font-semibold text-gray-700 mb-2">Reçu par</label>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'especes', label: 'Espèces' },
                  { id: 'wave', label: 'Wave' },
                  { id: 'orange_money', label: 'Orange Money' },
                ] as const).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModeRemboursement(m.id)}
                    className={`py-2 text-xs font-bold rounded-xl border ${
                      modeRemboursement === m.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-gray-50 text-gray-700 border-gray-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={validerRemboursement}
              disabled={montantRemboursement <= 0}
              className={`w-full py-3 text-white font-bold rounded-xl shadow-lg flex items-center justify-center gap-2 ${
                montantRemboursement <= 0
                  ? 'bg-gray-400 cursor-not-allowed'
                  : 'bg-emerald-600 hover:bg-emerald-700 active:scale-98'
              }`}
            >
              <CheckCircle className="w-5 h-5" />
              <span>Valider ({montantRemboursement.toLocaleString('fr-FR')} FCFA)</span>
            </button>
          </div>
        </div>
      )}

      {/* Modale Nouveau Client */}
      {modalNouveauClient && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl">
            <h3 className="font-bold text-gray-900 text-base mb-1">Nouveau client</h3>
            <p className="text-xs text-gray-500 mb-4">
              Ajoutez le client et saisissez sa dette si elle existe déjà.
            </p>
            <form onSubmit={creerNouveauClient}>
              <div className="mb-3">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nom complet *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Moussa Diatta"
                  value={nomClient}
                  onChange={e => setNomClient(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                  autoFocus
                />
              </div>
              <div className="mb-3">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Téléphone WhatsApp <span className="text-gray-400 font-normal">(optionnel)</span>
                </label>
                <input
                  type="tel"
                  placeholder="Ex: 77 987 65 43"
                  value={telClient}
                  onChange={e => setTelClient(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="mb-4">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Dette actuelle en FCFA <span className="text-gray-400 font-normal">(optionnel)</span>
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="0 si aucune dette pour l'instant"
                  value={detteInitiale}
                  onChange={e => setDetteInitiale(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Laissez vide si le client n&apos;a pas encore de dette
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalNouveauClient(false);
                    setNomClient('');
                    setTelClient('');
                    setDetteInitiale('');
                  }}
                  className="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700"
                >
                  Ajouter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PinModal
        ouvert={pinModal}
        onFermer={() => {
          setPinModal(false);
          setActionApresPin(null);
        }}
        onValider={pin => {
          const ok = deverrouillerPatron(pin);
          if (ok && actionApresPin) {
            actionApresPin();
            setActionApresPin(null);
          }
          return ok;
        }}
      />
    </div>
  );
}
