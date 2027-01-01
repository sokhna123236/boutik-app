'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useBoutique } from '@/context/BoutiqueContext';
import { LigneVente } from '@/types/database';
import { genererLienRecuVenteWhatsApp } from '@/lib/whatsapp';
import {
  Search,
  Plus,
  Minus,
  Check,
  ArrowRight,
  UserPlus,
  ShoppingBag,
  X,
  MessageSquare,
  ScanBarcode,
} from 'lucide-react';

interface BarcodeDetectorResult {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

const LABELS_MODE: Record<string, string> = {
  especes: 'Espèces',
  wave: 'Wave',
  orange_money: 'Orange Money',
  dette: 'Dette',
};

export function VentesScreen() {
  const { boutique, produits, clients, ajouterVente, ajouterClient, essaiExpire } = useBoutique();

  // État du panier
  const [panier, setPanier] = useState<{ [produitId: string]: number }>({});
  const [recherche, setRecherche] = useState('');
  const [filtreCategorie, setFiltreCategorie] = useState<string>('Toutes');

  // Modale d'encaissement
  const [modalEncaissement, setModalEncaissement] = useState(false);
  const [modePaiement, setModePaiement] = useState<'especes' | 'wave' | 'orange_money' | 'dette'>('especes');
  const [montantRecu, setMontantRecu] = useState<number>(0);
  const [clientIdSelectionne, setClientIdSelectionne] = useState<string>('');

  // Modale d'ajout rapide de client
  const [modalNouveauClient, setModalNouveauClient] = useState(false);
  const [nouveauNomClient, setNouveauNomClient] = useState('');
  const [nouveauTelClient, setNouveauTelClient] = useState('');

  // Scanner code-barres
  const [scannerOuvert, setScannerOuvert] = useState(false);
  const [scannerErreur, setScannerErreur] = useState<string | null>(null);
  const [codeManuel, setCodeManuel] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Message de succès + lien reçu WhatsApp
  const [succesMessage, setSuccesMessage] = useState<string | null>(null);
  const [lienRecu, setLienRecu] = useState<string | null>(null);

  const categoriesExistantes = Array.from(
    new Set(produits.map(p => p.categorie).filter((c): c is string => Boolean(c && c.trim())))
  );

  // Calcul du total du panier
  const lignesPanier: LigneVente[] = Object.entries(panier)
    .filter(([, qte]) => qte > 0)
    .map(([pId, qte]): LigneVente | null => {
      const p = produits.find(prod => prod.id === pId);
      if (!p) return null;
      const quantiteValide = Math.min(qte, p.quantite_stock);
      if (quantiteValide <= 0) return null;
      return {
        produit_id: p.id,
        nom_produit: p.nom,
        quantite: quantiteValide,
        prix_unitaire: p.prix_vente,
        prix_achat: p.prix_achat,
        sous_total: p.prix_vente * quantiteValide,
      };
    })
    .filter((ligne): ligne is LigneVente => ligne !== null);

  const totalPanier = lignesPanier.reduce((sum, l) => sum + l.sous_total, 0);
  const totalArticles = lignesPanier.reduce((sum, l) => sum + l.quantite, 0);

  // Fonctions du panier
  const modifierQuantite = (produitId: string, delta: number) => {
    const produit = produits.find(p => p.id === produitId);
    if (!produit) return;
    setPanier(prev => {
      const qteActuelle = prev[produitId] || 0;
      const nouvelleQte = Math.min(produit.quantite_stock, Math.max(0, qteActuelle + delta));
      return {
        ...prev,
        [produitId]: nouvelleQte,
      };
    });
  };

  const ajouterParCodeBarres = (code: string) => {
    const codePropre = code.trim();
    if (!codePropre) return false;
    const trouve = produits.find(p => p.code_barres && p.code_barres.trim() === codePropre);
    if (!trouve) {
      setScannerErreur(`Aucun produit associé au code « ${codePropre} ». Ajoutez-le dans l'onglet Stock.`);
      return false;
    }
    if (trouve.quantite_stock <= 0) {
      setScannerErreur(`« ${trouve.nom} » est en rupture de stock.`);
      return false;
    }
    modifierQuantite(trouve.id, 1);
    setSuccesMessage(`+1 ${trouve.nom} ajouté au panier`);
    setLienRecu(null);
    setScannerOuvert(false);
    setScannerErreur(null);
    setCodeManuel('');
    setTimeout(() => setSuccesMessage(null), 2500);
    return true;
  };

  // Gestion caméra + BarcodeDetector
  useEffect(() => {
    if (!scannerOuvert) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let actif = true;

    const demarrer = async () => {
      const DetectorCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (!navigator.mediaDevices?.getUserMedia || !DetectorCtor) {
        setScannerErreur('Le scan caméra automatique n\'est pas supporté par ce navigateur (essayez Chrome sur Android), ou saisissez le code ci-dessous.');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (!actif || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const detector = new DetectorCtor({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'] });
        timer = setInterval(async () => {
          if (!actif || !videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              ajouterParCodeBarres(codes[0].rawValue);
            }
          } catch {
            // Ignorer les erreurs ponctuelles de lecture frame
          }
        }, 400);
      } catch {
        setScannerErreur('Accès caméra refusé ou indisponible. Saisissez le code manuellement ci-dessous.');
      }
    };

    void demarrer();

    return () => {
      actif = false;
      if (timer) clearInterval(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerOuvert]);

  const ouvrirEncaissement = () => {
    if (totalPanier === 0) return;
    setMontantRecu(totalPanier);
    setModePaiement('especes');
    setClientIdSelectionne('');
    setModalEncaissement(true);
  };

  const reinitialiserPanier = () => {
    setPanier({});
    setModalEncaissement(false);
    setMontantRecu(0);
  };

  const validerLaVente = async () => {
    if (totalPanier === 0) return;

    const montantRecuValide = Math.max(0, montantRecu);
    const montantPayeEffectif = Math.min(totalPanier, montantRecuValide);
    const reste = Math.max(0, totalPanier - montantPayeEffectif);

    // Si dette mais aucun client sélectionné
    if (reste > 0 && !clientIdSelectionne) {
      alert('Veuillez sélectionner le client pour enregistrer la dette.');
      return;
    }

    const clientObj = clients.find(c => c.id === clientIdSelectionne);
    const modeEffectif = reste === totalPanier ? 'dette' : modePaiement;

    const venteCree = await ajouterVente({
      clientId: clientIdSelectionne || null,
      nomClient: clientObj ? clientObj.nom : undefined,
      lignes: lignesPanier,
      total: totalPanier,
      montantPaye: montantPayeEffectif,
      modePaiement: modeEffectif,
    });
    if (!venteCree) return;

    const urlRecu = genererLienRecuVenteWhatsApp({
      telephoneClient: clientObj?.telephone,
      nomClient: clientObj?.nom,
      nomBoutique: boutique.nom_boutique,
      telephoneBoutique: boutique.telephone,
      lignes: lignesPanier,
      total: totalPanier,
      montantPaye: montantPayeEffectif,
      resteAPayer: reste,
      modePaiement: LABELS_MODE[modeEffectif] || modeEffectif,
    });

    setLienRecu(urlRecu);
    setSuccesMessage(
      reste > 0
        ? `Vente validée ! Reste dû : ${reste.toLocaleString('fr-FR')} FCFA (${clientObj?.nom}).`
        : `Vente de ${totalPanier.toLocaleString('fr-FR')} FCFA encaissée !`
    );

    reinitialiserPanier();
  };

  const creerEtSelectionnerClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nouveauNomClient.trim()) return;

    const cree = await ajouterClient(nouveauNomClient.trim(), nouveauTelClient.trim());
    if (cree) {
      setClientIdSelectionne(cree.id);
    }
    setNouveauNomClient('');
    setNouveauTelClient('');
    setModalNouveauClient(false);
  };

  // Filtrage des produits
  const produitsFiltres = produits
    .filter(p => (filtreCategorie === 'Toutes' ? true : p.categorie === filtreCategorie))
    .filter(p =>
      p.nom.toLowerCase().includes(recherche.toLowerCase()) ||
      (p.code_barres && p.code_barres.includes(recherche.trim()))
    );

  const resteAPayer = Math.max(0, totalPanier - Math.max(0, montantRecu));
  const monnaieARendre = Math.max(0, montantRecu - totalPanier);

  return (
    <div className="pb-28">
      {/* Bannière de succès + bouton Reçu WhatsApp */}
      {succesMessage && (
        <div className="fixed top-16 left-4 right-4 z-50 max-w-md mx-auto bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-lg text-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Check className="w-5 h-5 flex-shrink-0" />
              <span className="font-medium text-xs sm:text-sm">{succesMessage}</span>
            </div>
            <button onClick={() => { setSuccesMessage(null); setLienRecu(null); }}>
              <X className="w-4 h-4" />
            </button>
          </div>
          {lienRecu && (
            <a
              href={lienRecu}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 w-full bg-white text-emerald-700 font-bold text-xs py-1.5 px-3 rounded-lg flex items-center justify-center gap-1.5 hover:bg-emerald-50"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Envoyer le reçu sur WhatsApp</span>
            </a>
          )}
        </div>
      )}

      {/* Barre de recherche rapide + Scan code-barres */}
      <div className="p-4 bg-gray-50 border-b border-gray-200 space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher produit ou code-barres..."
              value={recherche}
              onChange={e => setRecherche(e.target.value)}
              className="w-full bg-white pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-emerald-600 shadow-2xs"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setScannerErreur(null);
              setScannerOuvert(true);
            }}
            title="Scanner un code-barres"
            className="bg-gray-900 hover:bg-gray-800 active:scale-95 text-white p-2.5 rounded-xl shadow-xs flex items-center justify-center"
          >
            <ScanBarcode className="w-5 h-5" />
          </button>
        </div>

        {categoriesExistantes.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {['Toutes', ...categoriesExistantes].map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setFiltreCategorie(cat)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-all ${
                  filtreCategorie === cat
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grille des produits - Cartes tactiles larges pour mobile */}
      <div className="p-4 grid grid-cols-2 gap-3 max-w-md mx-auto">
        {produitsFiltres.length === 0 ? (
          <div className="col-span-2 text-center py-10 bg-white rounded-2xl border border-gray-200 text-xs text-gray-500">
            Aucun produit trouvé. Ajoutez des articles dans l&apos;onglet Stock.
          </div>
        ) : produitsFiltres.map(p => {
          const qteDansPanier = panier[p.id] || 0;
          const estStockFaible = p.quantite_stock <= p.seuil_alerte;
          const estEpuise = p.quantite_stock <= 0;

          return (
            <div
              key={p.id}
              onClick={() => !estEpuise && modifierQuantite(p.id, 1)}
              className={`relative bg-white rounded-2xl border p-3.5 flex flex-col justify-between transition-all active:scale-95 cursor-pointer select-none ${
                qteDansPanier > 0
                  ? 'border-emerald-500 shadow-md ring-2 ring-emerald-500/20'
                  : 'border-gray-200 shadow-2xs hover:border-gray-300'
              } ${estEpuise ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {qteDansPanier > 0 && (
                <span className="absolute -top-2 -right-2 bg-emerald-600 text-white font-bold text-xs w-6 h-6 rounded-full flex items-center justify-center shadow-xs">
                  {qteDansPanier}
                </span>
              )}

              <div>
                <h3 className="font-semibold text-gray-900 text-sm line-clamp-2 leading-snug">
                  {p.nom}
                </h3>
                <p className="text-emerald-700 font-bold text-base mt-1">
                  {p.prix_vente.toLocaleString('fr-FR')} <span className="text-xs">FCFA</span>
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between pt-2 border-t border-gray-100">
                <span
                  className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${
                    estEpuise
                      ? 'bg-rose-100 text-rose-700'
                      : estStockFaible
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  Stock: {p.quantite_stock}
                </span>

                {qteDansPanier > 0 && (
                  <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => modifierQuantite(p.id, -1)}
                      className="w-7 h-7 bg-gray-100 text-gray-700 rounded-lg flex items-center justify-center hover:bg-gray-200 active:scale-90"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => modifierQuantite(p.id, 1)}
                      disabled={qteDansPanier >= p.quantite_stock}
                      className="w-7 h-7 bg-emerald-600 text-white rounded-lg flex items-center justify-center hover:bg-emerald-700 active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Barre flottante du panier */}
      {totalPanier > 0 && (
        <div className="fixed bottom-16 left-0 right-0 z-30 px-4 py-2">
          <div className="max-w-md mx-auto bg-gray-900 text-white rounded-2xl p-3 shadow-xl flex items-center justify-between">
            <div className="flex items-center gap-2 pl-2">
              <ShoppingBag className="w-5 h-5 text-emerald-400" />
              <div>
                <span className="text-xs text-gray-300 block">
                  {totalArticles} article{totalArticles > 1 ? 's' : ''}
                </span>
                <span className="font-extrabold text-base text-white">
                  {totalPanier.toLocaleString('fr-FR')} FCFA
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={reinitialiserPanier}
                className="text-xs text-gray-400 hover:text-white px-2 py-1"
              >
                Vider
              </button>
              <button
                onClick={ouvrirEncaissement}
                disabled={essaiExpire}
                className={`font-bold text-sm px-4 py-2.5 rounded-xl flex items-center gap-1.5 shadow-md ${
                  essaiExpire
                    ? 'bg-gray-500 text-gray-200 cursor-not-allowed'
                    : 'bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-white'
                }`}
              >
                <span>{essaiExpire ? 'Lecture seule' : 'Encaisser'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Scanner Code-barres */}
      {scannerOuvert && (
        <div className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                <ScanBarcode className="w-4 h-4 text-emerald-600" />
                <span>Scanner un code-barres</span>
              </h3>
              <button
                type="button"
                onClick={() => setScannerOuvert(false)}
                className="p-1 text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            </div>

            {scannerErreur && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                {scannerErreur}
              </p>
            )}

            <form
              onSubmit={e => {
                e.preventDefault();
                ajouterParCodeBarres(codeManuel);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                placeholder="Ou saisir le code manuellement..."
                value={codeManuel}
                onChange={e => setCodeManuel(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                className="px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold"
              >
                OK
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modale d'Encaissement & Gestion de dette */}
      {modalEncaissement && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-2xl p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <h2 className="font-bold text-lg text-gray-900">Finaliser la vente</h2>
              <button
                onClick={() => setModalEncaissement(false)}
                className="p-1 rounded-full text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="my-4 bg-emerald-50 rounded-2xl p-4 text-center">
              <span className="text-xs text-emerald-800 uppercase font-semibold">Total à payer</span>
              <div className="text-3xl font-extrabold text-emerald-700">
                {totalPanier.toLocaleString('fr-FR')}{' '}
                <span className="text-sm font-semibold">FCFA</span>
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-700 mb-2">
                Moyen de paiement
              </label>
              <div className="grid grid-cols-4 gap-2">
                {([
                  { id: 'especes', label: 'Espèces' },
                  { id: 'wave', label: 'Wave' },
                  { id: 'orange_money', label: 'OM' },
                  { id: 'dette', label: 'Dette' },
                ] as const).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setModePaiement(m.id);
                      if (m.id === 'dette') {
                        setMontantRecu(0);
                      } else if (modePaiement === 'dette' && montantRecu === 0) {
                        setMontantRecu(totalPanier);
                      }
                    }}
                    className={`py-2 px-1 text-center rounded-xl text-xs font-bold border transition-all ${
                      modePaiement === m.id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-4">
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-semibold text-gray-700">Montant reçu du client</label>
                <button
                  type="button"
                  onClick={() => setMontantRecu(totalPanier)}
                  className="text-xs text-emerald-600 font-bold hover:underline"
                >
                  Montant exact
                </button>
              </div>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="0"
                value={montantRecu === 0 ? '' : montantRecu}
                onChange={e => setMontantRecu(Math.max(0, Number(e.target.value) || 0))}
                className="w-full text-xl font-bold p-3 rounded-xl border border-gray-300 text-center focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
              />

              <div className="flex gap-1.5 mt-2 overflow-x-auto pb-1">
                {[500, 1000, 2000, 5000, 10000].map(val => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setMontantRecu(val)}
                    className="flex-1 py-1 px-2 bg-gray-100 hover:bg-gray-200 text-gray-800 text-[11px] font-semibold rounded-lg text-center"
                  >
                    {val.toLocaleString('fr-FR')}
                  </button>
                ))}
              </div>
            </div>

            {monnaieARendre > 0 && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-emerald-900 font-bold text-sm">
                <span>Monnaie à rendre :</span>
                <span className="text-base text-emerald-700 font-extrabold">
                  {monnaieARendre.toLocaleString('fr-FR')} FCFA
                </span>
              </div>
            )}

            {/* Sélection du client (optionnelle si payé comptant pour reçu WhatsApp, obligatoire si dette) */}
            {resteAPayer > 0 ? (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <div className="flex items-center justify-between text-amber-900 font-bold text-sm">
                  <span>Reste à payer (Dette) :</span>
                  <span className="text-base text-rose-600 font-extrabold">
                    {resteAPayer.toLocaleString('fr-FR')} FCFA
                  </span>
                </div>
                <p className="text-xs text-amber-700 mt-1">
                  Ce montant sera ajouté au carnet de crédit du client.
                </p>

                <div className="mt-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-gray-700">À quel client imputer cette dette ?</span>
                    <button
                      type="button"
                      onClick={() => setModalNouveauClient(true)}
                      className="text-xs text-emerald-600 font-bold flex items-center gap-1 hover:underline"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Nouveau client
                    </button>
                  </div>
                  <select
                    value={clientIdSelectionne}
                    onChange={e => setClientIdSelectionne(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-gray-300 text-sm bg-white font-medium focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- Choisir un client --</option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nom} ({c.telephone || 'Sans tél'}) — Dette actuelle : {c.solde_dette} FCFA
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-gray-700">
                    Client <span className="text-gray-400 font-normal">(optionnel, pour reçu WhatsApp)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setModalNouveauClient(true)}
                    className="text-xs text-emerald-600 font-bold flex items-center gap-1 hover:underline"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Nouveau
                  </button>
                </div>
                <select
                  value={clientIdSelectionne}
                  onChange={e => setClientIdSelectionne(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Client passant --</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.nom} ({c.telephone || 'Sans tél'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              onClick={validerLaVente}
              disabled={essaiExpire || (resteAPayer > 0 && !clientIdSelectionne)}
              className={`w-full py-3.5 px-4 rounded-xl text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg transition-all ${
                essaiExpire || (resteAPayer > 0 && !clientIdSelectionne)
                  ? 'bg-gray-400 cursor-not-allowed'
                  : 'bg-emerald-600 hover:bg-emerald-700 active:scale-98'
              }`}
            >
              <Check className="w-5 h-5" />
              <span>{essaiExpire ? 'Lecture seule — Renouvelez' : `Valider la vente (${totalPanier.toLocaleString('fr-FR')} FCFA)`}</span>
            </button>
          </div>
        </div>
      )}

      {/* Modale Rapide Nouveau Client */}
      {modalNouveauClient && (
        <div className="fixed inset-0 z-60 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl">
            <h3 className="font-bold text-gray-900 text-base mb-3">Ajouter un nouveau client</h3>
            <form onSubmit={creerEtSelectionnerClient}>
              <div className="mb-3">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nom complet</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Babacar Diop"
                  value={nouveauNomClient}
                  onChange={e => setNouveauNomClient(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="mb-4">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Numéro de téléphone (pour rappels WhatsApp)
                </label>
                <input
                  type="tel"
                  placeholder="Ex: 77 123 45 67"
                  value={nouveauTelClient}
                  onChange={e => setNouveauTelClient(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalNouveauClient(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
