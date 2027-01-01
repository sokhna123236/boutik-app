'use client';

import React, { useState } from 'react';
import { useBoutique, DUREE_ESSAI_JOURS } from '@/context/BoutiqueContext';
import { PinModal } from '@/components/PinModal';
import { Store, Phone, Cloud, RotateCcw, Check, Sparkles, Lock, Unlock, RefreshCw } from 'lucide-react';

export function ReglagesScreen() {
  const {
    boutique,
    mettreAJourBoutique,
    reinitialiserDonnees,
    viderDonneesBoutique,
    isSupabaseConnected,
    syncStatus,
    synchroniserMaintenant,
    joursEssaiRestants,
    essaiExpire,
    abonnementActif,
    pinActif,
    estModePatron,
    deverrouillerPatron,
    verrouillerPatron,
  } = useBoutique();

  const [draft, setDraft] = useState<{
    nom_boutique: string;
    telephone: string;
    telephone_proprietaire: string;
    nom_proprietaire: string;
  } | null>(null);
  const [sauvegardeOk, setSauvegardeOk] = useState(false);

  // Code PIN Patron
  const [nouveauPin, setNouveauPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [pinModal, setPinModal] = useState(false);
  const [actionApresPin, setActionApresPin] = useState<(() => void) | null>(null);

  const nomBoutique = draft?.nom_boutique ?? boutique.nom_boutique;
  const telephone = draft?.telephone ?? boutique.telephone;
  const telephoneProprio = draft?.telephone_proprietaire ?? (boutique.telephone_proprietaire || '');
  const nomProprio = draft?.nom_proprietaire ?? (boutique.nom_proprietaire || '');

  const updateDraft = (
    patch: Partial<{
      nom_boutique: string;
      telephone: string;
      telephone_proprietaire: string;
      nom_proprietaire: string;
    }>
  ) => {
    setDraft({
      nom_boutique: nomBoutique,
      telephone,
      telephone_proprietaire: telephoneProprio,
      nom_proprietaire: nomProprio,
      ...patch,
    });
  };

  const demanderActionProtegee = (action: () => void) => {
    if (estModePatron) {
      action();
    } else {
      setActionApresPin(() => action);
      setPinModal(true);
    }
  };

  const handleEnregistrer = (e: React.FormEvent) => {
    e.preventDefault();
    mettreAJourBoutique({
      nom_boutique: nomBoutique,
      telephone: telephone,
      telephone_proprietaire: telephoneProprio.trim() || undefined,
      nom_proprietaire: nomProprio,
    });
    setDraft(null);
    setSauvegardeOk(true);
    setTimeout(() => setSauvegardeOk(false), 3000);
  };

  const handleConfigurerPin = (e: React.FormEvent) => {
    e.preventDefault();
    const pinPropre = nouveauPin.replace(/\D/g, '');
    if (pinPropre.length < 4) {
      setPinMsg('Le code PIN doit contenir au moins 4 chiffres.');
      return;
    }
    demanderActionProtegee(() => {
      mettreAJourBoutique({ code_pin: pinPropre });
      setNouveauPin('');
      setPinMsg('Code PIN activé ! Cliquez sur « Verrouiller » pour passer en mode Employé.');
      setTimeout(() => setPinMsg(null), 4000);
    });
  };

  const handleSupprimerPin = () => {
    demanderActionProtegee(() => {
      mettreAJourBoutique({ code_pin: undefined });
      setPinMsg('Protection PIN désactivée.');
      setTimeout(() => setPinMsg(null), 3000);
    });
  };

  const handleVider = () => {
    demanderActionProtegee(() => {
      if (confirm('Voulez-vous vider tous les produits et clients de test pour démarrer votre vraie boutique à zéro ?')) {
        viderDonneesBoutique();
        alert('Boutique remise à zéro ! Vous pouvez maintenant ajouter vos vrais produits et clients.');
      }
    });
  };

  const handleReset = () => {
    demanderActionProtegee(() => {
      if (confirm('Voulez-vous recharger les données d\'exemple (pain, café, lait...) ?')) {
        reinitialiserDonnees();
        setDraft(null);
        alert('Données d\'exemple rechargées !');
      }
    });
  };

  const labelSync =
    !isSupabaseConnected
      ? 'Local'
      : syncStatus === 'syncing'
      ? 'Sync...'
      : syncStatus === 'synced'
      ? 'Synchronisé'
      : syncStatus === 'error'
      ? 'Erreur'
      : 'Connecté';

  return (
    <div className="pb-24 max-w-md mx-auto p-4 space-y-4">
      {/* Profil de la boutique */}
      <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
        <div className="flex items-center gap-2 pb-3 border-b border-gray-100 mb-4">
          <Store className="w-5 h-5 text-emerald-600" />
          <h2 className="font-bold text-gray-900 text-base">Informations de la Boutique</h2>
        </div>

        <form onSubmit={handleEnregistrer} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Nom de la Boutique
            </label>
            <input
              type="text"
              required
              value={nomBoutique}
              onChange={e => updateDraft({ nom_boutique: e.target.value })}
              className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500 font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Nom du propriétaire / gérant
            </label>
            <input
              type="text"
              value={nomProprio}
              onChange={e => updateDraft({ nom_proprietaire: e.target.value })}
              placeholder="Ex: Mamadou Diallo"
              className="w-full p-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Numéro Wave / Orange Money (relances & reçus)
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="tel"
                required
                value={telephone}
                onChange={e => updateDraft({ telephone: e.target.value })}
                placeholder="77 123 45 67"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Numéro WhatsApp du Patron <span className="text-gray-400 font-normal">(rapport bilan)</span>
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="tel"
                value={telephoneProprio}
                onChange={e => updateDraft({ telephone_proprietaire: e.target.value })}
                placeholder="Laisser vide = même numéro que ci-dessus"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white font-bold rounded-xl text-sm shadow-xs flex items-center justify-center gap-1.5"
          >
            {sauvegardeOk ? <Check className="w-4 h-4" /> : null}
            <span>{sauvegardeOk ? 'Enregistré avec succès !' : 'Enregistrer les modifications'}</span>
          </button>
        </form>
      </div>

      {/* Mode Patron / Employé (Code PIN) */}
      <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs space-y-3">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2">
            {estModePatron ? (
              <Unlock className="w-5 h-5 text-emerald-600" />
            ) : (
              <Lock className="w-5 h-5 text-amber-600" />
            )}
            <h2 className="font-bold text-gray-900 text-base">Mode Patron / Employé</h2>
          </div>
          {pinActif && (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                estModePatron ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {estModePatron ? 'Patron' : 'Employé'}
            </span>
          )}
        </div>

        <p className="text-xs text-gray-500 leading-relaxed">
          Protégez le <strong>bénéfice net</strong>, la <strong>modification des prix</strong>, la <strong>suppression</strong> et l&apos;<strong>annulation des ventes</strong> par un code PIN à 4 chiffres.
        </p>

        {pinActif && (
          <div className="flex gap-2">
            {estModePatron ? (
              <button
                type="button"
                onClick={verrouillerPatron}
                className="flex-1 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Verrouiller (Mode Employé)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPinModal(true)}
                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Passer en Mode Patron</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSupprimerPin}
              className="py-2 px-3 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl text-xs font-bold"
            >
              Désactiver
            </button>
          </div>
        )}

        <form onSubmit={handleConfigurerPin} className="flex gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder={pinActif ? 'Nouveau code PIN (4 chiffres)' : 'Créer un code PIN (4 chiffres)'}
            value={nouveauPin}
            onChange={e => setNouveauPin(e.target.value.replace(/\D/g, ''))}
            className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-xs focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            className="px-3.5 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-bold"
          >
            {pinActif ? 'Changer' : 'Activer'}
          </button>
        </form>

        {pinMsg && (
          <p className="text-xs text-emerald-700 font-semibold">{pinMsg}</p>
        )}
      </div>

      {/* État de connexion Supabase */}
      <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-2xs">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-blue-600" />
            <h2 className="font-bold text-gray-900 text-base">Synchronisation Cloud Supabase</h2>
          </div>
          {isSupabaseConnected && (
            <button
              type="button"
              onClick={() => void synchroniserMaintenant()}
              className="text-xs text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          )}
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl bg-gray-50 border border-gray-200">
          <div>
            <span className="text-xs font-semibold text-gray-800 block">État de la base de données</span>
            <span className="text-[11px] text-gray-500">
              {isSupabaseConnected
                ? 'Sauvegarde automatique dans le cloud (+ cache hors-ligne)'
                : 'Stockage local actif (Mode Hors-ligne / Démo)'}
            </span>
          </div>
          <span
            className={`px-2 py-1 rounded-full text-[10px] font-bold ${
              isSupabaseConnected && syncStatus !== 'error'
                ? 'bg-emerald-100 text-emerald-800'
                : syncStatus === 'error'
                ? 'bg-rose-100 text-rose-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {labelSync}
          </span>
        </div>

        <p className="text-xs text-gray-500 mt-3 leading-relaxed">
          Exécutez le fichier <code className="bg-gray-100 px-1 py-0.5 rounded text-[11px]">supabase/schema.sql</code> dans votre projet Supabase, puis ajoutez <code className="bg-gray-100 px-1 py-0.5 rounded text-[11px]">NEXT_PUBLIC_SUPABASE_URL</code> et <code className="bg-gray-100 px-1 py-0.5 rounded text-[11px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> dans <code className="bg-gray-100 px-1 py-0.5 rounded text-[11px]">.env.local</code>.
        </p>
      </div>

      {/* Abonnement Wave */}
      <div className="bg-gradient-to-br from-emerald-700 to-teal-800 text-white p-5 rounded-2xl shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-300" />
            <h2 className="font-bold text-white text-base">Abonnement BoutikApp</h2>
          </div>
          <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${essaiExpire ? 'bg-rose-500 text-white' : 'bg-white/20'}`}>
            {abonnementActif
              ? 'Abonnement actif'
              : essaiExpire
              ? 'Essai expiré'
              : `Essai : ${joursEssaiRestants} jour${joursEssaiRestants > 1 ? 's' : ''} restant${joursEssaiRestants > 1 ? 's' : ''}`}
          </span>
        </div>
        {!abonnementActif && (
          <div className="mt-2.5 w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${essaiExpire ? 'bg-rose-400' : joursEssaiRestants <= 5 ? 'bg-amber-300' : 'bg-emerald-300'}`}
              style={{ width: `${Math.min(100, Math.max(0, (joursEssaiRestants / DUREE_ESSAI_JOURS) * 100))}%` }}
            />
          </div>
        )}
        <p className="text-xs text-emerald-100 mt-2 leading-relaxed">
          Tarif : <strong>3 000 FCFA / mois</strong>. Pour renouveler votre accès, envoyez votre paiement par Wave au :
        </p>
        <div className="mt-3 bg-white/10 backdrop-blur-xs p-3 rounded-xl flex items-center justify-between border border-white/20">
          <span className="font-black text-lg text-white tracking-wider">77 713 21 44</span>
          <a
            href="https://wa.me/221777132144?text=Bonjour,%20je%20souhaite%20renouveler%20mon%20abonnement%20BoutikApp"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold bg-white text-emerald-800 px-3 py-1.5 rounded-lg active:scale-95 shadow-xs"
          >
            Confirmer sur WhatsApp
          </a>
        </div>
      </div>

      {/* Réinitialisation & Vider */}
      <div className="pt-2 space-y-2 text-center">
        <button
          onClick={handleVider}
          className="w-full py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
        >
          <span>Démarrer ma vraie boutique à zéro (Effacer les tests)</span>
        </button>

        <button
          onClick={handleReset}
          className="text-xs text-gray-500 hover:text-gray-700 font-medium flex items-center justify-center gap-1 mx-auto pt-1"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Recharger les exemples de démonstration</span>
        </button>
      </div>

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
