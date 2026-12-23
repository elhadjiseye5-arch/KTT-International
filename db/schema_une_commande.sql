-- KTT International : même contenu que schema.sql, regroupé en UNE seule commande.
-- Pour les éditeurs qui refusent plusieurs commandes
-- (« cannot insert multiple commands into a prepared statement »).
-- Copier TOUT le fichier, de « do » jusqu'à la dernière ligne, puis exécuter.
do $ktt$
begin

-- KTT International — schéma PostgreSQL (Vercel Postgres / Neon)
-- Couvre le cahier des charges : suivi unifié, China Cargo, devis, documents,
-- espace client, rôles internes, notifications, journalisation, paiements (phase 2).
-- Ré-exécutable : chaque objet est créé seulement s'il n'existe pas.


-- Mise à jour automatique de updated_at
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ───────────────────────── Comptes et rôles ─────────────────────────
-- Clients et équipes KTT dans une seule table ; le rôle donne l'espace accessible.
create table if not exists users (
  id             uuid primary key default gen_random_uuid(),
  role           text not null default 'client'
                 check (role in ('admin','transit','china_cargo','payments','client')),
  full_name      text not null,
  company        text,
  phone          text,                       -- format +221XXXXXXXXX
  email          text,
  password_hash  text,                       -- jamais le mot de passe en clair
  client_code    text unique,                -- code à inscrire sur les cartons en Chine, ex. KTT-C-0042
  ninea          text,                       -- identifiant fiscal de l'importateur
  lang           text not null default 'fr' check (lang in ('fr','en')),
  is_active      boolean not null default true,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint users_contact check (phone is not null or email is not null)
);
create unique index if not exists users_email_uq on users (lower(email)) where email is not null;
create unique index if not exists users_phone_uq on users (phone) where phone is not null;
drop trigger if exists users_upd on users;
create trigger users_upd before update on users for each row execute function set_updated_at();

-- Sessions ouvertes de l'espace client (empreinte du jeton, jamais le jeton lui-même)
create table if not exists sessions (
  token_hash  text primary key,
  user_id     uuid not null references users(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

-- ───────────────────────── Dossiers d'expédition ─────────────────────────
-- Un dossier = une référence KTT principale (KTT-24871), visible par le client.
create table if not exists shipments (
  id              uuid primary key default gen_random_uuid(),
  ktt_ref         text not null unique check (ktt_ref ~ '^KTT-[0-9]{5,}$'),
  client_id       uuid references users(id) on delete set null,
  service         text not null check (service in ('china_cargo','transit','transport')),
  mode            text not null check (mode in ('sea_lcl','sea_fcl','air','road')),
  container_type  text check (container_type in ('20','40','40HC','reefer','out_of_gauge')),
  goods_type      text,
  goods_description text,
  cartons         integer check (cartons >= 0),
  weight_kg       numeric(12,2) check (weight_kg >= 0),
  volume_m3       numeric(10,3) check (volume_m3 >= 0),
  origin          text,                        -- ex. Guangzhou
  destination     text,                        -- ex. Touba, Bamako
  current_status  text not null default 'recu_chine',   -- recopié du dernier évènement confirmé
  assigned_to     uuid references users(id) on delete set null,   -- agent KTT responsable
  delivered_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists shipments_client_idx on shipments (client_id);
create index if not exists shipments_status_idx on shipments (current_status);
drop trigger if exists shipments_upd on shipments;
create trigger shipments_upd before update on shipments for each row execute function set_updated_at();

-- Références secondaires rattachées au dossier (cargo Chine, conteneur, BL, LTA, transporteur)
create table if not exists shipment_refs (
  id           uuid primary key default gen_random_uuid(),
  shipment_id  uuid not null references shipments(id) on delete cascade,
  kind         text not null check (kind in ('china_cargo','container','bl','awb','carrier','customs')),
  value        text not null,
  created_at   timestamptz not null default now()
);
-- En groupage, plusieurs dossiers partagent le même conteneur ou BL.
alter table shipment_refs drop constraint if exists shipment_refs_kind_value_key;
create unique index if not exists shipment_refs_uq on shipment_refs (shipment_id, kind, value);
create index if not exists shipment_refs_value_idx on shipment_refs (upper(value));

-- Chronologie du suivi : une ligne par statut, confirmé ou estimé
create table if not exists shipment_events (
  id           uuid primary key default gen_random_uuid(),
  shipment_id  uuid not null references shipments(id) on delete cascade,
  status       text not null check (status in (
                 'recu_chine','colis_enregistre','consolidation','expedition_preparee',
                 'depart_confirme','arrivee_senegal','formalites','dedouanee',
                 'transport','livree','incident')),
  location     text,
  occurred_at  timestamptz not null,
  is_estimate  boolean not null default false,          -- le site distingue confirmé / estimé
  source       text not null default 'manual'
               check (source in ('manual','china_cargo_api','carrier_api','customs')),
  note         text,
  created_by   uuid references users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists shipment_events_ship_idx on shipment_events (shipment_id, occurred_at);

-- ───────────────────────── China Cargo ─────────────────────────
-- Colis reçus à l'entrepôt partenaire, avant ou après rattachement à un dossier
create table if not exists cargo_parcels (
  id                 uuid primary key default gen_random_uuid(),
  cargo_ref          text not null unique,               -- ex. CN-GZ-55102
  client_id          uuid references users(id) on delete set null,
  client_code        text,                               -- lu sur le carton, sert à retrouver le client
  shipment_id        uuid references shipments(id) on delete set null,
  consolidation_id   uuid,                               -- rempli lors du regroupement
  supplier_name      text,
  supplier_tracking  text,                               -- n° de suivi du transporteur chinois
  cartons            integer check (cartons >= 0),
  weight_kg          numeric(12,2),
  volume_m3          numeric(10,3),
  description        text,
  status             text not null default 'recu'
                     check (status in ('attendu','recu','enregistre','consolide','charge','litige')),
  received_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists cargo_parcels_client_idx on cargo_parcels (client_id);
drop trigger if exists cargo_parcels_upd on cargo_parcels;
create trigger cargo_parcels_upd before update on cargo_parcels for each row execute function set_updated_at();

-- Regroupements / chargements de conteneurs en Chine
create table if not exists consolidations (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique,                  -- ex. CONSO-GZ-2026-118
  warehouse       text,                                  -- ex. Guangzhou
  mode            text not null check (mode in ('sea_lcl','sea_fcl','air')),
  container_no    text,
  container_type  text check (container_type in ('20','40','40HC','reefer')),
  seal_no         text,
  vessel_or_flight text,
  etd             date,                                  -- départ prévu
  eta             date,                                  -- arrivée prévue à Dakar
  status          text not null default 'ouverte'
                  check (status in ('ouverte','fermee','chargee','partie','arrivee')),
  created_at      timestamptz not null default now()
);
do $$ begin
  alter table cargo_parcels add constraint cargo_parcels_conso_fk
    foreign key (consolidation_id) references consolidations(id) on delete set null;
exception when duplicate_object then null; end $$;

-- ───────────────────────── Devis ─────────────────────────
create table if not exists quotes (
  id            uuid primary key default gen_random_uuid(),
  quote_number  text not null unique,                    -- ex. DV-2026-9003 (accusé de réception)
  client_id     uuid references users(id) on delete set null,
  service       text not null check (service in ('china','transit','transport')),
  goods_type    text,
  weight_volume text,                                    -- saisie libre : « 850 kg » ou « 4 m³ »
  container     text,
  mode          text check (mode in ('mer','air','route')),
  origin        text,
  destination   text,
  full_name     text not null,
  company       text,
  phone         text not null,
  email         text,
  message       text,
  lang          text not null default 'fr' check (lang in ('fr','en')),
  status        text not null default 'nouveau'
                check (status in ('nouveau','contacte','devis_envoye','accepte','refuse','expire')),
  amount_xof    bigint check (amount_xof >= 0),          -- montant proposé en FCFA
  valid_until   date,
  assigned_to   uuid references users(id) on delete set null,
  shipment_id   uuid references shipments(id) on delete set null,  -- dossier créé si accepté
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists quotes_status_idx on quotes (status, created_at desc);
drop trigger if exists quotes_upd on quotes;
create trigger quotes_upd before update on quotes for each row execute function set_updated_at();

-- ───────────────────────── Documents ─────────────────────────
-- Fiche de chaque fichier ; le contenu est dans document_files.
create table if not exists documents (
  id           uuid primary key default gen_random_uuid(),
  shipment_id  uuid references shipments(id) on delete cascade,
  quote_id     uuid references quotes(id) on delete cascade,
  payment_id   uuid,                                     -- justificatif de paiement (phase 2)
  kind         text not null check (kind in (
                 'bl','awb','facture_commerciale','liste_colisage','certificat_origine',
                 'declaration_douane','bon_enlevement','facture_ktt','justificatif','photo','autre')),
  file_name    text not null,
  blob_url     text not null,
  size_bytes   bigint,
  visible_to_client boolean not null default true,
  uploaded_by  uuid references users(id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint documents_owner check (num_nonnulls(shipment_id, quote_id, payment_id) >= 1)
);
create index if not exists documents_ship_idx on documents (shipment_id);

-- Contenu des fichiers (PDF et images, 3 Mo maximum), servi par /api/document
create table if not exists document_files (
  document_id  uuid primary key references documents(id) on delete cascade,
  mime         text not null,
  content      bytea not null
);

-- ───────────────────────── Contact et échanges ─────────────────────────
create table if not exists contact_messages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references users(id) on delete set null,
  shipment_id uuid references shipments(id) on delete set null,
  full_name   text not null,
  contact     text not null,                             -- téléphone ou e-mail saisi
  subject     text not null check (subject in ('dossier','devenir_client','partenariat','autre')),
  message     text not null,
  channel     text not null default 'site' check (channel in ('site','whatsapp','email','telephone','agence')),
  direction   text not null default 'entrant' check (direction in ('entrant','sortant')),
  handled_by  uuid references users(id) on delete set null,
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- « Me prévenir à l'ouverture » de KTT Payment Services
create table if not exists launch_waitlist (
  id          uuid primary key default gen_random_uuid(),
  service     text not null default 'payment_services',
  phone       text not null,
  lang        text not null default 'fr',
  created_at  timestamptz not null default now(),
  unique (service, phone)
);

-- ───────────────────────── Partenaires ─────────────────────────
create table if not exists partners (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  category     text not null check (category in ('china_cargo','maritime','aerien','transport_routier','paiement','autre')),
  is_exclusive boolean not null default false,
  country      text,
  logo_url     text,
  website      text,
  description_fr text,
  description_en text,
  contract_signed_on date,
  is_published boolean not null default false,           -- affiché seulement si collaboration validée
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

-- ───────────────────────── Paiements (phase 2) ─────────────────────────
-- Uniquement via une banque / un établissement agréé BCEAO : KTT ne détient pas les fonds.
create table if not exists payment_requests (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique,                  -- ex. PAY-2026-0001
  client_id       uuid not null references users(id) on delete restrict,
  shipment_id     uuid references shipments(id) on delete set null,
  invoice_type    text not null check (invoice_type in ('maritime','magasinage','manutention','transport','transfert','change')),
  payee_name      text not null,                         -- compagnie, terminal, transporteur…
  invoice_number  text,
  amount_xof      bigint not null check (amount_xof > 0),
  provider        text,                                  -- prestataire agréé utilisé
  provider_ref    text,                                  -- référence de transaction chez le prestataire
  status          text not null default 'demande'
                  check (status in ('demande','kyc_en_attente','en_cours','paye','rapproche','echoue','annule','rembourse')),
  kyc_checked_by  uuid references users(id) on delete set null,
  reconciled_at   timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
drop trigger if exists payment_requests_upd on payment_requests;
create trigger payment_requests_upd before update on payment_requests for each row execute function set_updated_at();
do $$ begin
  alter table documents add constraint documents_payment_fk
    foreign key (payment_id) references payment_requests(id) on delete cascade;
exception when duplicate_object then null; end $$;

-- ───────────────────────── Notifications et journal ─────────────────────────
create table if not exists notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references users(id) on delete cascade,
  shipment_id  uuid references shipments(id) on delete cascade,
  channel      text not null check (channel in ('email','sms','whatsapp')),
  recipient    text not null,
  template     text not null,                            -- ex. status_change, quote_received
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'en_attente' check (status in ('en_attente','envoye','echoue')),
  error        text,
  sent_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists notifications_pending_idx on notifications (status) where status = 'en_attente';

-- Journalisation des opérations (exigence §6 du cahier des charges)
create table if not exists audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid references users(id) on delete set null,
  action      text not null,                             -- ex. shipment.status.update
  entity      text not null,                             -- ex. shipments
  entity_id   uuid,
  before      jsonb,
  after       jsonb,
  ip          inet,
  created_at  timestamptz not null default now()
);
create index if not exists audit_log_entity_idx on audit_log (entity, entity_id, created_at desc);

-- Coordonnées affichées sur le site, modifiables dans l'administration
create table if not exists settings (
  key         text primary key,
  value       text not null,
  updated_at  timestamptz not null default now()
);

-- ───────────────────────── Vue de suivi public ─────────────────────────
-- Recherche par référence KTT OU par référence secondaire (cargo, conteneur, BL…)
create or replace view tracking_lookup as
  select s.id as shipment_id, s.ktt_ref as ref from shipments s
  union all
  select r.shipment_id, r.value from shipment_refs r;

end
$ktt$;
