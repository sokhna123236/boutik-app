-- =====================================================================
-- BoutikApp — Schéma PostgreSQL + Row Level Security (RLS) pour Supabase
-- Idempotent : fonctionne sur un nouveau projet OU une base déjà créée
-- À copier-coller dans Supabase Dashboard > SQL Editor > Run
-- =====================================================================

-- 1. Boutiques (1 boutique par utilisateur Auth)
create table if not exists public.boutiques (
  id uuid primary key references auth.users(id) on delete cascade,
  nom_boutique text not null,
  nom_proprietaire text,
  telephone text not null default '',
  telephone_proprietaire text,
  devise text not null default 'FCFA',
  code_pin text,
  abonnement_actif_jusqu_a timestamptz,
  created_at timestamptz not null default now()
);

alter table public.boutiques add column if not exists nom_proprietaire text;
alter table public.boutiques add column if not exists telephone text not null default '';
alter table public.boutiques add column if not exists telephone_proprietaire text;
alter table public.boutiques add column if not exists devise text not null default 'FCFA';
alter table public.boutiques add column if not exists code_pin text;
alter table public.boutiques add column if not exists abonnement_actif_jusqu_a timestamptz;
alter table public.boutiques add column if not exists created_at timestamptz not null default now();

alter table public.boutiques enable row level security;
drop policy if exists "boutiques_owner_all" on public.boutiques;
create policy "boutiques_owner_all" on public.boutiques
  for all using (auth.uid() = id) with check (auth.uid() = id);

-- 2. Produits
create table if not exists public.produits (
  id text primary key,
  boutique_id uuid not null references public.boutiques(id) on delete cascade,
  nom text not null,
  categorie text,
  code_barres text,
  prix_achat numeric not null default 0 check (prix_achat >= 0),
  prix_vente numeric not null default 0 check (prix_vente >= 0),
  quantite_stock numeric not null default 0 check (quantite_stock >= 0),
  seuil_alerte numeric not null default 5 check (seuil_alerte >= 0),
  created_at timestamptz not null default now()
);

alter table public.produits add column if not exists categorie text;
alter table public.produits add column if not exists code_barres text;
alter table public.produits add column if not exists prix_achat numeric not null default 0;
alter table public.produits add column if not exists prix_vente numeric not null default 0;
alter table public.produits add column if not exists quantite_stock numeric not null default 0;
alter table public.produits add column if not exists seuil_alerte numeric not null default 5;
alter table public.produits add column if not exists created_at timestamptz not null default now();

create index if not exists idx_produits_boutique on public.produits(boutique_id);
alter table public.produits enable row level security;
drop policy if exists "produits_owner_all" on public.produits;
create policy "produits_owner_all" on public.produits
  for all using (auth.uid() = boutique_id) with check (auth.uid() = boutique_id);

-- 3. Clients
create table if not exists public.clients (
  id text primary key,
  boutique_id uuid not null references public.boutiques(id) on delete cascade,
  nom text not null,
  telephone text not null default '',
  solde_dette numeric not null default 0 check (solde_dette >= 0),
  created_at timestamptz not null default now()
);

alter table public.clients add column if not exists telephone text not null default '';
alter table public.clients add column if not exists solde_dette numeric not null default 0;
alter table public.clients add column if not exists created_at timestamptz not null default now();

create index if not exists idx_clients_boutique on public.clients(boutique_id);
alter table public.clients enable row level security;
drop policy if exists "clients_owner_all" on public.clients;
create policy "clients_owner_all" on public.clients
  for all using (auth.uid() = boutique_id) with check (auth.uid() = boutique_id);

-- 4. Ventes (avec lignes stockées en JSONB pour simplicité & hors-ligne)
create table if not exists public.ventes (
  id text primary key,
  boutique_id uuid not null references public.boutiques(id) on delete cascade,
  client_id text references public.clients(id) on delete set null,
  nom_client text,
  total numeric not null check (total >= 0),
  montant_paye numeric not null default 0 check (montant_paye >= 0),
  reste_a_payer numeric not null default 0 check (reste_a_payer >= 0),
  mode_paiement text not null check (mode_paiement in ('especes', 'wave', 'orange_money', 'dette')),
  statut text not null check (statut in ('paye', 'dette_partielle', 'dette_totale')),
  lignes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.ventes add column if not exists nom_client text;
alter table public.ventes add column if not exists montant_paye numeric not null default 0;
alter table public.ventes add column if not exists reste_a_payer numeric not null default 0;
alter table public.ventes add column if not exists mode_paiement text not null default 'especes';
alter table public.ventes add column if not exists statut text not null default 'paye';
alter table public.ventes add column if not exists lignes jsonb not null default '[]'::jsonb;
alter table public.ventes add column if not exists created_at timestamptz not null default now();

create index if not exists idx_ventes_boutique_date on public.ventes(boutique_id, created_at desc);
alter table public.ventes enable row level security;
drop policy if exists "ventes_owner_all" on public.ventes;
create policy "ventes_owner_all" on public.ventes
  for all using (auth.uid() = boutique_id) with check (auth.uid() = boutique_id);

-- 5. Paiements / Remboursements de dettes
create table if not exists public.paiements (
  id text primary key,
  boutique_id uuid not null references public.boutiques(id) on delete cascade,
  client_id text not null references public.clients(id) on delete cascade,
  montant numeric not null check (montant > 0),
  mode_paiement text not null check (mode_paiement in ('especes', 'wave', 'orange_money')),
  note text,
  created_at timestamptz not null default now()
);

alter table public.paiements add column if not exists mode_paiement text not null default 'especes';
alter table public.paiements add column if not exists note text;
alter table public.paiements add column if not exists created_at timestamptz not null default now();

create index if not exists idx_paiements_boutique_date on public.paiements(boutique_id, created_at desc);
alter table public.paiements enable row level security;
drop policy if exists "paiements_owner_all" on public.paiements;
create policy "paiements_owner_all" on public.paiements
  for all using (auth.uid() = boutique_id) with check (auth.uid() = boutique_id);

-- 6. Dépenses quotidiennes
create table if not exists public.depenses (
  id text primary key,
  boutique_id uuid not null references public.boutiques(id) on delete cascade,
  libelle text not null,
  categorie text not null default 'autre',
  montant numeric not null check (montant > 0),
  created_at timestamptz not null default now()
);

alter table public.depenses add column if not exists categorie text not null default 'autre';
alter table public.depenses add column if not exists created_at timestamptz not null default now();

create index if not exists idx_depenses_boutique_date on public.depenses(boutique_id, created_at desc);
alter table public.depenses enable row level security;
drop policy if exists "depenses_owner_all" on public.depenses;
create policy "depenses_owner_all" on public.depenses
  for all using (auth.uid() = boutique_id) with check (auth.uid() = boutique_id);
