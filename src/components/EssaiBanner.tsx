'use client';

import React from 'react';
import { useBoutique } from '@/context/BoutiqueContext';
import { Lock, Clock, MessageSquare, RefreshCw } from 'lucide-react';

export function EssaiBanner() {
  const {
    boutique,
    joursEssaiRestants,
    essaiExpire,
    abonnementActif,
    isSupabaseConnected,
    syncStatus,
    synchroniserMaintenant,
  } = useBoutique();

  if (abonnementActif) return null;

  const messageWa = `Bonjour, je souhaite renouveler mon abonnement BoutikApp (3 000 FCFA/mois) pour ma boutique *${boutique.nom_boutique}* (Tél : ${boutique.telephone || 'non renseigné'}, ID : ${boutique.id}).`;
  const lienWa = `https://wa.me/221777132144?text=${encodeURIComponent(messageWa)}`;

  if (essaiExpire) {
    return (
      <div className="bg-rose-50 border-b border-rose-200 px-4 py-3">
        <div className="max-w-md mx-auto space-y-2">
          <div className="flex items-start gap-2">
            <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Lock className="w-4 h-4" />
            </div>
            <div className="flex-1">
              <h3 className="text-xs font-black text-rose-900">
                Essai gratuit terminé — Mode lecture seule
              </h3>
              <p className="text-[11px] text-rose-800 leading-relaxed mt-0.5">
                Toutes vos données restent visibles et en sécurité. Pour enregistrer de nouvelles ventes ou modifications, envoyez <strong>3 000 FCFA</strong> par Wave au <strong>77 713 21 44</strong>.
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <a
              href={lienWa}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Confirmer sur WhatsApp</span>
            </a>
            {isSupabaseConnected && (
              <button
                type="button"
                onClick={() => void synchroniserMaintenant()}
                className="py-2 px-3 bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                <span>Vérifier</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (joursEssaiRestants <= 5) {
    return (
      <div className="bg-amber-50 border-b border-amber-200 px-4 py-2">
        <div className="max-w-md mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] text-amber-900 font-semibold">
            <Clock className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
            <span>
              Plus que <strong>{joursEssaiRestants} jour{joursEssaiRestants > 1 ? 's' : ''}</strong> d&apos;essai gratuit.
            </span>
          </div>
          <a
            href={lienWa}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-lg whitespace-nowrap"
          >
            Renouveler
          </a>
        </div>
      </div>
    );
  }

  return null;
}
