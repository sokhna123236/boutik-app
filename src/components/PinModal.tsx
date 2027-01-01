'use client';

import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';

interface PinModalProps {
  ouvert: boolean;
  titre?: string;
  description?: string;
  onFermer: () => void;
  onValider: (pin: string) => boolean;
}

export function PinModal({
  ouvert,
  titre = 'Code Patron requis',
  description = 'Entrez votre code PIN à 4 chiffres pour continuer.',
  onFermer,
  onValider,
}: PinModalProps) {
  const [pin, setPin] = useState('');
  const [erreur, setErreur] = useState(false);

  if (!ouvert) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = onValider(pin.trim());
    if (ok) {
      setPin('');
      setErreur(false);
      onFermer();
    } else {
      setErreur(true);
      setPin('');
    }
  };

  return (
    <div className="fixed inset-0 z-70 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-xs rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-gray-900 text-sm">{titre}</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setPin('');
              setErreur(false);
              onFermer();
            }}
            className="text-gray-400 hover:text-gray-600 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-gray-500 mb-3">{description}</p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            value={pin}
            onChange={e => {
              setPin(e.target.value.replace(/\D/g, ''));
              setErreur(false);
            }}
            placeholder="••••"
            className={`w-full text-center text-2xl tracking-[0.4em] font-black p-3 rounded-xl border focus:outline-none focus:ring-2 ${
              erreur
                ? 'border-rose-400 bg-rose-50 focus:ring-rose-400'
                : 'border-gray-300 focus:ring-emerald-500'
            }`}
          />
          {erreur && (
            <p className="text-xs text-rose-600 font-semibold text-center">
              Code PIN incorrect. Réessayez.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setPin('');
                setErreur(false);
                onFermer();
              }}
              className="flex-1 py-2.5 rounded-xl border border-gray-300 text-gray-700 font-semibold text-xs"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={pin.length < 4}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 text-white font-bold text-xs"
            >
              Déverrouiller
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
