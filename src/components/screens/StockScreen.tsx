'use client';

import React, { useState } from 'react';
import { useBoutique } from '@/context/BoutiqueContext';
import { Produit } from '@/types/database';
import { genererLienListeCoursesWhatsApp } from '@/lib/whatsapp';
import { PinModal } from '@/components/PinModal';
import {
  Plus,
  Minus,
  Search,
  AlertTriangle,
  PackagePlus,
  X,
  Check,
  Pencil,
  Trash2,
  MessageSquare,
  Lock,
  ScanBarcode,
} from 'lucide-react';

const CATEGORIES_SUGGEREES = ['Alimentation', 'Boissons', 'Hygiène', 'Divers'];

export function StockScreen() {
  const {
    boutique,
    produits,
    mettreAJourStock,
    ajouterProduit,
    modifierProduit,
    supprimerProduit,
    estModePatron,
    deverrouillerPatron,
    essaiExpire,
  } = useBoutique();

  const [recherche, setRecherche] = useState('');
  const [filtreAlerte, setFiltreAlerte] = useState(false);
  const [filtreCategorie, setFiltreCategorie] = useState<string>('Toutes');
  const [produitOuvert, setProduitOuvert] = useState<string | null>(null);

  // Modale d'ajout / modification produit
  const [modalOuverte, setModalOuverte] = useState(false);
  const [produitEnEdition, setProduitEnEdition] = useState<Produit | null>(null);
  const [nom, setNom] = useState('');
  const [categorie, setCategorie] = useState('');
  const [codeBarres, setCodeBarres] = useState('');
  const [prixAchat, setPrixAchat] = useState<number>(0);
  const [prixVente, setPrixVente] = useState<number>(0);
  const [stockInitial, setStockInitial] = useState<number>(10);
  const [seuilAlerte, setSeuilAlerte] = useState<number>(5);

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

  const categoriesExistantes = Array.from(
    new Set(produits.map(p => p.categorie).filter((c): c is string => Boolean(c && c.trim())))
  );

  const produitsAlertes = produits.filter(p => p.quantite_stock <= p.seuil_alerte);

  const produitsAffiches = produits
    .filter(p => (filtreAlerte ? p.quantite_stock <= p.seuil_alerte : true))
    .filter(p => (filtreCategorie === 'Toutes' ? true : p.categorie === filtreCategorie))
    .filter(p =>
      p.nom.toLowerCase().includes(recherche.toLowerCase()) ||
      (p.code_barres && p.code_barres.includes(recherche.trim()))
    );

  const ouvrirAjout = () => {
    setProduitEnEdition(null);
    setNom('');
    setCategorie('');
    setCodeBarres('');
    setPrixAchat(0);
    setPrixVente(0);
    setStockInitial(10);
    setSeuilAlerte(5);
    setModalOuverte(true);
  };

  const ouvrirEdition = (p: Produit) => {
    demanderActionProtegee(() => {
      setProduitEnEdition(p);
      setNom(p.nom);
      setCategorie(p.categorie || '');
      setCodeBarres(p.code_barres || '');
      setPrixAchat(p.prix_achat);
      setPrixVente(p.prix_vente);
      setStockInitial(p.quantite_stock);
      setSeuilAlerte(p.seuil_alerte);
      setModalOuverte(true);
    });
  };

  const handleSauvegarderProduit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nom.trim() || prixVente <= 0) return;

    const seuil = Number.isNaN(Number(seuilAlerte)) ? 5 : Math.max(0, Number(seuilAlerte));
    const donnees = {
      nom: nom.trim(),
      categorie: categorie.trim() || undefined,
      code_barres: codeBarres.trim() || undefined,
      prix_achat: Math.max(0, Number(prixAchat) || 0),
      prix_vente: Math.max(0, Number(prixVente)),
      quantite_stock: Math.max(0, Number(stockInitial) || 0),
      seuil_alerte: seuil,
    };

    if (produitEnEdition) {
      await modifierProduit(produitEnEdition.id, donnees);
    } else {
      await ajouterProduit(donnees);
    }

    setModalOuverte(false);
    setProduitEnEdition(null);
  };

  const handleSupprimer = (p: Produit) => {
    demanderActionProtegee(() => {
      if (confirm(`Supprimer le produit « ${p.nom} » du catalogue ?`)) {
        void supprimerProduit(p.id);
        setModalOuverte(false);
        setProduitEnEdition(null);
      }
    });
  };

  const lienListeGrossiste = genererLienListeCoursesWhatsApp({
    nomBoutique: boutique.nom_boutique,
    produits: produitsAlertes,
  });

  return (
    <div className="pb-24 max-w-md mx-auto">
      {/* Résumé de l'inventaire */}
      <div className="p-4 bg-white border-b border-gray-200 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-gray-50 p-3 rounded-2xl border border-gray-100">
            <span className="text-xs text-gray-500 font-medium">Articles au catalogue</span>
            <div className="text-2xl font-black text-gray-900 mt-0.5">{produits.length}</div>
          </div>
          <div
            onClick={() => setFiltreAlerte(!filtreAlerte)}
            className={`p-3 rounded-2xl border cursor-pointer transition-all ${
              filtreAlerte
                ? 'bg-rose-50 border-rose-300 ring-2 ring-rose-400'
                : 'bg-amber-50/70 border-amber-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs text-amber-900 font-medium">Alertes réappro</span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black text-rose-600 mt-0.5">
              {produitsAlertes.length}
            </div>
          </div>
        </div>

        {/* Bouton liste fournisseur WhatsApp */}
        {produitsAlertes.length > 0 && (
          <a
            href={lienListeGrossiste}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2 px-3 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Envoyer la liste de réappro ({produitsAlertes.length}) sur WhatsApp</span>
          </a>
        )}
      </div>

      {/* Barre d'action & catégories */}
      <div className="p-4 bg-gray-50 border-b border-gray-200 space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher nom ou code-barres..."
              value={recherche}
              onChange={e => setRecherche(e.target.value)}
              className="w-full bg-white pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-emerald-600 shadow-2xs"
            />
          </div>
          <button
            onClick={ouvrirAjout}
            disabled={essaiExpire}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed active:scale-95 text-white py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs"
          >
            <PackagePlus className="w-4 h-4" />
            <span>Nouveau</span>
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
                    ? 'bg-gray-900 text-white'
                    : 'bg-white border border-gray-200 text-gray-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Filtre actif badge */}
      {filtreAlerte && (
        <div className="px-4 py-2 bg-rose-50 border-b border-rose-100 flex items-center justify-between text-xs text-rose-800">
          <span>Affichage filtré : produits à réapprovisionner ({produitsAlertes.length})</span>
          <button onClick={() => setFiltreAlerte(false)} className="font-bold underline">
            Voir tout
          </button>
        </div>
      )}

      {/* Liste des produits avec boutons rapides + / - et réappro en lot */}
      <div className="p-4 space-y-2.5">
        {produitsAffiches.length === 0 ? (
          <div className="text-center py-10 bg-white rounded-2xl border border-gray-200 p-6 text-gray-500 text-xs">
            Aucun produit trouvé. Cliquez sur « Nouveau » pour ajouter un article.
          </div>
        ) : produitsAffiches.map(p => {
          const estStockFaible = p.quantite_stock <= p.seuil_alerte;
          const marge = p.prix_vente - p.prix_achat;
          const estDeploye = produitOuvert === p.id;

          return (
            <div
              key={p.id}
              className={`bg-white rounded-2xl border p-3.5 shadow-2xs ${
                estStockFaible ? 'border-amber-300 bg-amber-50/20' : 'border-gray-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className="flex-1 pr-3 cursor-pointer"
                  onClick={() => setProduitOuvert(estDeploye ? null : p.id)}
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="font-bold text-gray-900 text-sm">{p.nom}</h3>
                    {estStockFaible && (
                      <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-1.5 py-0.5 rounded">
                        Bas
                      </span>
                    )}
                    {p.categorie && (
                      <span className="bg-gray-100 text-gray-600 text-[10px] font-medium px-1.5 py-0.5 rounded">
                        {p.categorie}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-xs text-gray-500 flex-wrap">
                    <span>
                      Vente : <strong className="text-gray-900">{p.prix_vente.toLocaleString('fr-FR')} F</strong>
                    </span>
                    {estModePatron && (
                      <span>
                        Marge : <strong className="text-emerald-700">+{marge.toLocaleString('fr-FR')} F</strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* Contrôleur de stock direct */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => mettreAJourStock(p.id, -1)}
                    disabled={essaiExpire || p.quantite_stock <= 0}
                    className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 flex items-center justify-center hover:bg-gray-200 active:scale-90 disabled:opacity-30"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <div className="text-center min-w-[36px]">
                    <span
                      className={`text-base font-black ${
                        estStockFaible ? 'text-rose-600' : 'text-gray-900'
                      }`}
                    >
                      {p.quantite_stock}
                    </span>
                  </div>

                  <button
                    onClick={() => mettreAJourStock(p.id, 1)}
                    disabled={essaiExpire}
                    className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center hover:bg-emerald-700 active:scale-90 disabled:opacity-30"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Actions rapides (réappro en lot + modifier/supprimer) */}
              {estDeploye && (
                <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-gray-400 font-semibold">Réappro :</span>
                    {[5, 10, 24].map(qty => (
                      <button
                        key={qty}
                        type="button"
                        disabled={essaiExpire}
                        onClick={() => mettreAJourStock(p.id, qty)}
                        className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-800 text-[11px] font-bold border border-emerald-200"
                      >
                        +{qty}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={essaiExpire}
                      onClick={() => ouvrirEdition(p)}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-40 disabled:cursor-not-allowed text-gray-700 text-[11px] font-bold flex items-center gap-1"
                    >
                      {!estModePatron ? <Lock className="w-3 h-3" /> : <Pencil className="w-3 h-3" />}
                      <span>Modifier</span>
                    </button>
                    <button
                      type="button"
                      disabled={essaiExpire}
                      onClick={() => handleSupprimer(p)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed text-rose-600"
                      title="Supprimer ce produit"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modale Ajouter / Modifier Produit */}
      {modalOuverte && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-gray-100 mb-3">
              <h3 className="font-bold text-gray-900 text-base">
                {produitEnEdition ? 'Modifier le produit' : 'Ajouter un produit'}
              </h3>
              <button onClick={() => setModalOuverte(false)} className="text-gray-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSauvegarderProduit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Nom du produit *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Savon Madar, Riz parfumé 5kg..."
                  value={nom}
                  onChange={e => setNom(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Catégorie <span className="text-gray-400 font-normal">(optionnel)</span>
                </label>
                <input
                  type="text"
                  list="categories-boutik"
                  placeholder="Ex: Alimentation, Boissons..."
                  value={categorie}
                  onChange={e => setCategorie(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                />
                <datalist id="categories-boutik">
                  {CATEGORIES_SUGGEREES.map(c => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Prix de vente (FCFA) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={prixVente || ''}
                    onChange={e => setPrixVente(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full p-2.5 rounded-xl border border-gray-300 text-sm font-bold text-emerald-700 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Prix d&apos;achat (FCFA)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={prixAchat || ''}
                    onChange={e => setPrixAchat(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Stock en rayon
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={stockInitial}
                    onChange={e => setStockInitial(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Alerte si moins de
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={seuilAlerte}
                    onChange={e => setSeuilAlerte(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Code-barres <span className="text-gray-400 font-normal">(optionnel)</span>
                </label>
                <div className="relative">
                  <ScanBarcode className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Ex: 6041000123456"
                    value={codeBarres}
                    onChange={e => setCodeBarres(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                {produitEnEdition && (
                  <button
                    type="button"
                    onClick={() => handleSupprimer(produitEnEdition)}
                    className="py-2.5 px-3 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100"
                    title="Supprimer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalOuverte(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 shadow-xs flex items-center justify-center gap-1"
                >
                  <Check className="w-4 h-4" />
                  <span>{produitEnEdition ? 'Enregistrer' : 'Ajouter'}</span>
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
