import { LigneVente, Produit, Vente, Paiement } from '@/types/database';

/**
 * Utilitaires pour formater les numéros et générer les liens directs WhatsApp (wa.me)
 */

export function normaliserTelephone(telephone: string, indicatifDefaut: string = '221'): string {
  // Retire les espaces, tirets, parenthèses et plus
  let chiffres = telephone.replace(/\D/g, '');

  // Retire le préfixe international "00" (ex: 00221...) non supporté par wa.me
  if (chiffres.startsWith('00')) {
    chiffres = chiffres.slice(2);
  }

  // Si le numéro commence déjà par 221 (ou autre indicatif 225, 223, etc. avec 11-12 chiffres)
  if (chiffres.length >= 11) {
    return chiffres;
  }

  // Format local sénégalais classique à 9 chiffres (ex: 77 123 45 67)
  if (chiffres.length === 9) {
    return `${indicatifDefaut}${chiffres}`;
  }

  return chiffres;
}

function construireUrlWa(telephone: string | undefined, message: string): string {
  const telPropre = telephone && telephone.trim() ? normaliserTelephone(telephone) : '';
  return telPropre
    ? `https://wa.me/${telPropre}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function formatDateCourte(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

export function formatMontant(val: number): string {
  return val.toLocaleString('fr-FR');
}

export function genererLienWhatsApp(params: {
  telephoneClient: string;
  nomClient: string;
  montantDette: number;
  nomBoutique: string;
  telephoneBoutique: string;
  langue?: 'fr' | 'wo';
}): string {
  const montantFormate = formatMontant(params.montantDette);

  const message = params.langue === 'wo'
    ? `Nangadef ${params.nomClient},
Boutique *${params.nomBoutique}* mi ngi lay nuyu.
Li des ci sa compte moy *${montantFormate} FCFA*.
Man nga ñëw faye ko wala nga yónnee ko ci Wave/Orange Money ci numéro bi : *${params.telephoneBoutique}*.
Jërëjëf !`
    : `Bonjour ${params.nomClient},
Petit rappel cordial de la boutique *${params.nomBoutique}*.
Votre solde restant est de *${montantFormate} FCFA*.
Vous pouvez passer régler à la boutique ou nous envoyer le paiement par Wave / Orange Money au numéro : *${params.telephoneBoutique}*.
Merci pour votre fidélité et bonne journée !`;

  return construireUrlWa(params.telephoneClient, message);
}

export function genererLienRecuVenteWhatsApp(params: {
  telephoneClient?: string;
  nomClient?: string;
  nomBoutique: string;
  telephoneBoutique: string;
  lignes: LigneVente[];
  total: number;
  montantPaye: number;
  resteAPayer: number;
  modePaiement: string;
}): string {
  const detailArticles = params.lignes
    .map(l => `• ${l.quantite}x ${l.nom_produit} : ${formatMontant(l.sous_total)} F`)
    .join('\n');

  const entete = params.nomClient ? `Client : ${params.nomClient}\n` : '';
  const ligneReste = params.resteAPayer > 0
    ? `\nReste dû (Dette) : *${formatMontant(params.resteAPayer)} FCFA*`
    : '\nStatut : ✅ Payé';

  const message =
`🧾 *REÇU — ${params.nomBoutique}*
${entete}Date : ${new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}

${detailArticles}

*Total : ${formatMontant(params.total)} FCFA*
Payé (${params.modePaiement}) : ${formatMontant(params.montantPaye)} FCFA${ligneReste}

Merci pour votre visite !
Wave / OM : ${params.telephoneBoutique}`;

  return construireUrlWa(params.telephoneClient, message);
}

export function genererLienRecuPaiementWhatsApp(params: {
  telephoneClient?: string;
  nomClient: string;
  nomBoutique: string;
  telephoneBoutique: string;
  montantVerse: number;
  nouveauSolde: number;
  modePaiement: string;
}): string {
  const message =
`✅ *REÇU DE PAIEMENT — ${params.nomBoutique}*
Client : ${params.nomClient}
Date : ${new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}

Montant reçu (${params.modePaiement}) : *${formatMontant(params.montantVerse)} FCFA*
Nouveau solde restant : *${formatMontant(params.nouveauSolde)} FCFA*

${params.nouveauSolde === 0 ? 'Votre compte est entièrement soldé ! 🎉' : `Wave / OM : ${params.telephoneBoutique}`}
Merci pour votre confiance !`;

  return construireUrlWa(params.telephoneClient, message);
}

export function genererLienReleveClientWhatsApp(params: {
  telephoneClient: string;
  nomClient: string;
  soldeActuel: number;
  nomBoutique: string;
  telephoneBoutique: string;
  ventes: Vente[];
  paiements: Paiement[];
}): string {
  type Entree = { date: string; texte: string };
  const entrees: Entree[] = [
    ...params.ventes
      .filter(v => v.reste_a_payer > 0)
      .map(v => ({
        date: v.created_at,
        texte: `• ${formatDateCourte(v.created_at)} — Crédit : +${formatMontant(v.reste_a_payer)} F (Total ${formatMontant(v.total)} F)`,
      })),
    ...params.paiements.map(p => ({
      date: p.created_at,
      texte: `• ${formatDateCourte(p.created_at)} — Paiement : -${formatMontant(p.montant)} F`,
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 12);

  const historique = entrees.length > 0
    ? entrees.map(e => e.texte).join('\n')
    : '• Aucun mouvement récent enregistré';

  const message =
`📋 *RELEVÉ DE COMPTE — ${params.nomBoutique}*
Client : ${params.nomClient}

*Derniers mouvements :*
${historique}

*Solde actuel restant : ${formatMontant(params.soldeActuel)} FCFA*

Wave / OM : ${params.telephoneBoutique}
Merci pour votre fidélité !`;

  return construireUrlWa(params.telephoneClient, message);
}

export function genererLienListeCoursesWhatsApp(params: {
  nomBoutique: string;
  produits: Produit[];
}): string {
  const lignes = params.produits
    .map(p => `• ${p.nom} (reste ${p.quantite_stock})`)
    .join('\n');

  const message =
`📦 *COMMANDE / RÉAPPRO — ${params.nomBoutique}*
Date : ${new Date().toLocaleDateString('fr-FR')}

Produits bientôt épuisés / en rupture :
${lignes}

Merci de confirmer la disponibilité et le total.`;

  return construireUrlWa(undefined, message);
}

export function genererLienBilanWhatsApp(params: {
  telephoneProprietaire?: string;
  nomBoutique: string;
  periodeLabel: string;
  ca: number;
  encaisse: number;
  recouvrements: number;
  dettesAccordees: number;
  depenses: number;
  beneficeNet: number;
  nbVentes: number;
  nbAlertesStock: number;
}): string {
  const message =
`📊 *BILAN ${params.periodeLabel.toUpperCase()} — ${params.nomBoutique}*
Date : ${new Date().toLocaleDateString('fr-FR')}

• Ventes : ${params.nbVentes}
• Chiffre d'affaires : *${formatMontant(params.ca)} FCFA*
• Encaissé (caisse) : *${formatMontant(params.encaisse)} FCFA*${params.recouvrements > 0 ? ` (dont ${formatMontant(params.recouvrements)} F dettes réglées)` : ''}
• Crédit accordé : ${formatMontant(params.dettesAccordees)} FCFA
• Dépenses : ${formatMontant(params.depenses)} FCFA
• *Bénéfice net estimé : ${formatMontant(params.beneficeNet)} FCFA*
• Alertes stock bas : ${params.nbAlertesStock} produit(s)`;

  return construireUrlWa(params.telephoneProprietaire, message);
}
