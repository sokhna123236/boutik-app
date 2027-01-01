'use client';

import React, { useState } from 'react';
import { useBoutique } from '@/context/BoutiqueContext';
import { CategorieDepense } from '@/types/database';
import { genererLienBilanWhatsApp, formatDateCourte } from '@/lib/whatsapp';
import { PinModal } from '@/components/PinModal';
import {
  TrendingUp,
  DollarSign,
  AlertCircle,
  ShoppingCart,
  Clock,
  MessageSquare,
  Plus,
  Trash2,
  RotateCcw,
  Lock,
  Award,
  Wallet,
  X,
} from 'lucide-react';

const LABELS_PAIEMENT: Record<string, string> = {
  especes: 'Espèces',
  wave: 'Wave',
  orange_money: 'Orange Money',
  dette: 'Dette',
};

const LABELS_DEPENSE: Record<CategorieDepense, string> = {
  marchandise: 'Marchandise / Livraison',
  transport: 'Transport',
  facture: 'Électricité / Eau / Loyer',
  salaire: 'Salaire',
  autre: 'Autre',
};

type Periode = 'jour' | 'semaine' | 'mois';

const emptySubscribe = () => () => {};

export function BilanScreen() {
  const {
    boutique,
    ventes,
    produits,
    paiements,
    depenses,
    annulerVente,
    ajouterDepense,
    supprimerDepense,
    estModePatron,
    deverrouillerPatron,
    essaiExpire,
  } = useBoutique();

  const [periode, setPeriode] = useState<Periode>('jour');
  const [modalDepense, setModalDepense] = useState(false);
  const [libelleDepense, setLibelleDepense] = useState('');
  const [montantDepense, setMontantDepense] = useState('');
  const [categorieDepense, setCategorieDepense] = useState<CategorieDepense>('marchandise');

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

  const debutDuJour = React.useSyncExternalStore(
    emptySubscribe,
    () => {
      const m = new Date();
      return new Date(m.getFullYear(), m.getMonth(), m.getDate()).getTime();
    },
    () => 0
  );

  const debutPeriode = debutDuJour > 0
    ? periode === 'jour'
      ? debutDuJour
      : periode === 'semaine'
      ? debutDuJour - 6 * 24 * 60 * 60 * 1000
      : (() => {
          const d = new Date(debutDuJour);
          return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
        })()
    : 0;

  const labelPeriode = periode === 'jour' ? "Aujourd'hui" : periode === 'semaine' ? '7 derniers jours' : 'Ce mois';

  const ventesPeriode = debutPeriode > 0
    ? ventes.filter(v => new Date(v.created_at).getTime() >= debutPeriode)
    : [];
  const paiementsPeriode = debutPeriode > 0
    ? paiements.filter(p => new Date(p.created_at).getTime() >= debutPeriode)
    : [];
  const depensesPeriode = debutPeriode > 0
    ? depenses.filter(d => new Date(d.created_at).getTime() >= debutPeriode)
    : [];

  const ca = ventesPeriode.reduce((acc, v) => acc + v.total, 0);
  const encaisseVentes = ventesPeriode.reduce((acc, v) => acc + v.montant_paye, 0);
  const recouvrements = paiementsPeriode.reduce((acc, p) => acc + p.montant, 0);
  const encaisse = encaisseVentes + recouvrements;
  const dettesAccordees = ventesPeriode.reduce((acc, v) => acc + v.reste_a_payer, 0);
  const totalDepenses = depensesPeriode.reduce((acc, d) => acc + d.montant, 0);

  // Marge brute (utilise le prix_achat snapshoté sur la vente, ou celui du produit)
  const margeBrute = ventesPeriode.reduce((totalBenef, vente) => {
    const benefVente = vente.lignes.reduce((bLigne, l) => {
      const prod = produits.find(p => p.id === l.produit_id);
      const prixAchat = l.prix_achat ?? prod?.prix_achat ?? 0;
      return bLigne + (l.sous_total - prixAchat * l.quantite);
    }, 0);
    return totalBenef + benefVente;
  }, 0);

  const beneficeNet = margeBrute - totalDepenses;

  // Top 5 produits vendus sur la période
  const statsProduits = new Map<string, { nom: string; qte: number; ca: number }>();
  for (const v of ventesPeriode) {
    for (const l of v.lignes) {
      const actuel = statsProduits.get(l.produit_id) || { nom: l.nom_produit, qte: 0, ca: 0 };
      actuel.qte += l.quantite;
      actuel.ca += l.sous_total;
      statsProduits.set(l.produit_id, actuel);
    }
  }
  const topProduits = Array.from(statsProduits.values())
    .sort((a, b) => b.qte - a.qte)
    .slice(0, 5);

  const produitsAlertes = produits.filter(p => p.quantite_stock <= p.seuil_alerte);

  const lienBilanWhatsApp = genererLienBilanWhatsApp({
    telephoneProprietaire: boutique.telephone_proprietaire || boutique.telephone,
    nomBoutique: boutique.nom_boutique,
    periodeLabel: labelPeriode,
    ca,
    encaisse,
    recouvrements,
    dettesAccordees,
    depenses: totalDepenses,
    beneficeNet,
    nbVentes: ventesPeriode.length,
    nbAlertesStock: produitsAlertes.length,
  });

  const handleAjouterDepense = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.max(0, parseFloat(montantDepense) || 0);
    if (!libelleDepense.trim() || val <= 0) return;
    await ajouterDepense(libelleDepense.trim(), val, categorieDepense);
    setLibelleDepense('');
    setMontantDepense('');
    setCategorieDepense('marchandise');
    setModalDepense(false);
  };

  const handleAnnulerVente = (venteId: string, montant: number) => {
    demanderActionProtegee(() => {
      if (confirm(`Annuler cette vente de ${montant.toLocaleString('fr-FR')} FCFA ? Le stock sera restauré et la dette éventuelle ajustée.`)) {
        void annulerVente(venteId);
      }
    });
  };

  return (
    <div className="pb-24 max-w-md mx-auto">
      {/* En-tête Bilan */}
      <div className="p-4 bg-white border-b border-gray-200">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Bilan d&apos;activité</h2>
            <p className="text-xs text-gray-500">{labelPeriode}</p>
          </div>
          <a
            href={lienBilanWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs"
            title="Envoyer le bilan au propriétaire sur WhatsApp"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Rapport WA</span>
          </a>
        </div>

        {/* Sélecteur de période */}
        <div className="flex gap-1 p-1 bg-gray-100 rounded-xl mt-3">
          {([
            { id: 'jour', label: "Aujourd'hui" },
            { id: 'semaine', label: '7 jours' },
            { id: 'mois', label: 'Ce mois' },
          ] as const).map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriode(p.id)}
              className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${
                periode === p.id ? 'bg-white text-emerald-700 shadow-xs' : 'text-gray-500'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* 4 cartes KPI */}
        <div className="grid grid-cols-2 gap-3 mt-4">
          <div className="bg-emerald-50 p-3.5 rounded-2xl border border-emerald-100">
            <div className="flex items-center gap-1.5 text-xs text-emerald-800 font-semibold mb-1">
              <DollarSign className="w-3.5 h-3.5" />
              <span>Chiffre d&apos;affaires</span>
            </div>
            <div className="text-xl font-black text-emerald-700">
              {ca.toLocaleString('fr-FR')} <span className="text-xs">FCFA</span>
            </div>
            <span className="text-[10px] text-emerald-600 block mt-0.5">
              {ventesPeriode.length} vente{ventesPeriode.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="bg-blue-50 p-3.5 rounded-2xl border border-blue-100">
            <div className="flex items-center gap-1.5 text-xs text-blue-800 font-semibold mb-1">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Bénéfice net</span>
            </div>
            {estModePatron ? (
              <>
                <div className={`text-xl font-black ${beneficeNet >= 0 ? 'text-blue-700' : 'text-rose-600'}`}>
                  {beneficeNet.toLocaleString('fr-FR')} <span className="text-xs">FCFA</span>
                </div>
                <span className="text-[10px] text-blue-600 block mt-0.5">
                  Marge {margeBrute.toLocaleString('fr-FR')} - Dép. {totalDepenses.toLocaleString('fr-FR')}
                </span>
              </>
            ) : (
              <button
                type="button"
                onClick={() => demanderActionProtegee(() => {})}
                className="mt-1 w-full py-2 bg-white/80 rounded-xl text-xs font-bold text-blue-800 flex items-center justify-center gap-1 border border-blue-200"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Code Patron</span>
              </button>
            )}
          </div>

          <div className="bg-gray-50 p-3.5 rounded-2xl border border-gray-200">
            <span className="text-xs text-gray-600 font-medium block mb-1">Reçu en caisse</span>
            <div className="text-lg font-black text-gray-900">
              {encaisse.toLocaleString('fr-FR')} <span className="text-xs">FCFA</span>
            </div>
            <span className="text-[10px] text-gray-500 block mt-0.5">
              {recouvrements > 0
                ? `Dont ${recouvrements.toLocaleString('fr-FR')} F de dettes réglées`
                : 'Espèces, Wave & OM'}
            </span>
          </div>

          <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-200">
            <span className="text-xs text-amber-800 font-medium block mb-1">Crédit accordé</span>
            <div className="text-lg font-black text-rose-600">
              {dettesAccordees.toLocaleString('fr-FR')} <span className="text-xs">FCFA</span>
            </div>
            <span className="text-[10px] text-amber-700 block mt-0.5">À encaisser plus tard</span>
          </div>
        </div>
      </div>

      {/* Dépenses */}
      <div className="p-4 bg-white border-b border-gray-200">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-rose-500" />
            <span>Dépenses ({totalDepenses.toLocaleString('fr-FR')} F)</span>
          </h3>
          <button
            type="button"
            disabled={essaiExpire}
            onClick={() => setModalDepense(true)}
            className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed text-rose-700 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter</span>
          </button>
        </div>

        {depensesPeriode.length === 0 ? (
          <p className="text-xs text-gray-400">
            Aucune dépense notée (livraison, électricité, transport…).
          </p>
        ) : (
          <div className="space-y-1.5">
            {depensesPeriode.slice(0, 6).map(d => (
              <div key={d.id} className="flex items-center justify-between p-2 rounded-xl bg-gray-50 text-xs">
                <div>
                  <span className="font-semibold text-gray-800">{d.libelle}</span>
                  <span className="text-[10px] text-gray-400 block">
                    {LABELS_DEPENSE[d.categorie]} • {formatDateCourte(d.created_at)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-rose-600">-{d.montant.toLocaleString('fr-FR')} F</span>
                  <button
                    type="button"
                    disabled={essaiExpire}
                    onClick={() => demanderActionProtegee(() => { void supprimerDepense(d.id); })}
                    className="text-gray-400 hover:text-rose-600 disabled:opacity-30 disabled:cursor-not-allowed p-1"
                    title="Supprimer cette dépense"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Top produits vendus */}
      {topProduits.length > 0 && (
        <div className="p-4 bg-white border-b border-gray-200">
          <h3 className="font-bold text-gray-900 text-sm mb-2 flex items-center gap-1.5">
            <Award className="w-4 h-4 text-amber-500" />
            <span>Top produits ({labelPeriode})</span>
          </h3>
          <div className="space-y-1.5">
            {topProduits.map((tp, idx) => (
              <div key={tp.nom + idx} className="flex items-center justify-between text-xs p-2 rounded-xl bg-amber-50/50 border border-amber-100">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <span className="font-semibold text-gray-900">{tp.nom}</span>
                </div>
                <span className="text-gray-600 font-bold">{tp.qte} vendus • {tp.ca.toLocaleString('fr-FR')} F</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alerte stock faible */}
      {produitsAlertes.length > 0 && (
        <div className="p-4 bg-amber-50/80 border-b border-amber-200">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm mb-2">
            <AlertCircle className="w-4 h-4 text-amber-600" />
            <span>{produitsAlertes.length} produit(s) bientôt épuisé(s) :</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {produitsAlertes.map(p => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg text-xs font-medium border border-amber-200 text-gray-800 shadow-2xs"
              >
                <span>{p.nom}</span>
                <strong className="text-rose-600">({p.quantite_stock} restants)</strong>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Historique des ventes */}
      <div className="p-4">
        <h3 className="font-bold text-gray-900 text-sm mb-3 flex items-center gap-1.5">
          <ShoppingCart className="w-4 h-4 text-gray-500" />
          <span>Ventes récentes ({ventesPeriode.length})</span>
        </h3>

        {ventesPeriode.length === 0 ? (
          <div className="p-6 text-center bg-white rounded-2xl border border-gray-200 text-gray-500 text-xs">
            Aucune vente enregistrée sur cette période.
          </div>
        ) : (
          <div className="space-y-2.5">
            {ventesPeriode.map(v => (
              <div key={v.id} className="bg-white p-3.5 rounded-2xl border border-gray-200 shadow-2xs">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-gray-900">
                        {v.nom_client || 'Passant'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          v.statut === 'paye'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {v.statut === 'paye' ? 'Payé' : v.statut === 'dette_partielle' ? 'Partiel' : 'Dette'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-gray-400 mt-0.5">
                      <Clock className="w-3 h-3" />
                      <span>
                        {periode !== 'jour' ? `${formatDateCourte(v.created_at)} ` : ''}
                        {new Date(v.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span>•</span>
                      <span>{LABELS_PAIEMENT[v.mode_paiement] || v.mode_paiement}</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="font-black text-sm text-gray-900">
                      {v.total.toLocaleString('fr-FR')} FCFA
                    </span>
                    {v.reste_a_payer > 0 && (
                      <span className="block text-[11px] font-bold text-rose-600">
                        Dette: {v.reste_a_payer.toLocaleString('fr-FR')} F
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2 pt-2 border-t border-gray-100 text-xs text-gray-600 space-y-0.5">
                  {v.lignes.map((l, idx) => (
                    <div key={idx} className="flex justify-between text-[11px]">
                      <span>
                        {l.quantite}x {l.nom_produit}
                      </span>
                      <span className="text-gray-400">{l.sous_total.toLocaleString('fr-FR')} F</span>
                    </div>
                  ))}
                </div>

                <div className="mt-2 pt-2 border-t border-gray-100 flex justify-end">
                  <button
                    type="button"
                    disabled={essaiExpire}
                    onClick={() => handleAnnulerVente(v.id, v.total)}
                    className="text-[11px] text-rose-600 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 rounded-lg font-semibold flex items-center gap-1"
                  >
                    {!estModePatron ? <Lock className="w-3 h-3" /> : <RotateCcw className="w-3 h-3" />}
                    <span>Annuler la vente</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modale Ajouter Dépense */}
      {modalDepense && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-gray-900 text-base">Noter une dépense</h3>
              <button onClick={() => setModalDepense(false)} className="text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAjouterDepense} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="Ex: Livraison pain, Électricité..."
                  value={libelleDepense}
                  onChange={e => setLibelleDepense(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Catégorie</label>
                <select
                  value={categorieDepense}
                  onChange={e => setCategorieDepense(e.target.value as CategorieDepense)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm bg-white focus:ring-2 focus:ring-emerald-500"
                >
                  {(Object.keys(LABELS_DEPENSE) as CategorieDepense[]).map(cat => (
                    <option key={cat} value={cat}>{LABELS_DEPENSE[cat]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Montant (FCFA) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  placeholder="Ex: 5000"
                  value={montantDepense}
                  onChange={e => setMontantDepense(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm font-bold focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalDepense(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm"
                >
                  Enregistrer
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
