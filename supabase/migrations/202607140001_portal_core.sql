-- Sunaar bullion portal: authoritative PostgreSQL schema and security boundary.
-- All weights are integer milligrams. All currency values are integer paise.
-- Apply with the Supabase CLI after reviewing this migration in a non-production project.

create extension if not exists pgcrypto with schema extensions;

create type public.portal_role as enum ('owner', 'accounts', 'vendor');
create type public.membership_status as enum ('invited', 'active', 'suspended', 'revoked');
create type public.invitation_status as enum ('pending', 'accepted', 'expired', 'revoked');
create type public.vendor_status as enum ('invited', 'active', 'suspended', 'closed');
create type public.provider_status as enum ('inactive', 'shadow', 'live', 'degraded');
create type public.payee_mode as enum ('vendor', 'provider');
create type public.quote_status as enum ('valid', 'consumed', 'expired', 'cancelled');
create type public.booking_source as enum ('api', 'externally_confirmed');
create type public.booking_status as enum (
  'draft',
  'quoted',
  'exposure_reserved',
  'provider_pending',
  'confirmed',
  'allocated',
  'dispatched',
  'received',
  'settled',
  'expired',
  'provider_failed',
  'reconciliation_required',
  'reversed'
);
create type public.ledger_direction as enum ('debit', 'credit');
create type public.gold_account as enum ('allocated', 'in_transit', 'received');
create type public.cash_account as enum ('vendor_payable', 'provider_payable');
create type public.payment_method as enum ('bank', 'upi', 'cash', 'other');
create type public.payment_status as enum ('posted', 'reversed');
create type public.delivery_event_type as enum ('allocated', 'dispatched', 'received');
create type public.document_kind as enum (
  'booking_proof', 'challan', 'payment_receipt', 'vendor_statement', 'other'
);
create type public.document_status as enum ('pending_upload', 'ready', 'void');
create type public.integration_event_status as enum ('received', 'processed', 'ignored', 'failed');
create type public.outbox_status as enum ('pending', 'processing', 'posted', 'failed', 'dead_letter');
create type public.notification_channel as enum ('sms', 'whatsapp', 'email');
create type public.notification_status as enum ('pending', 'sending', 'sent', 'failed', 'cancelled');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  slug text not null unique check (slug = lower(slug) and slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  currency text not null default 'INR' check (currency = 'INR'),
  time_zone text not null default 'Asia/Kolkata' check (time_zone = 'Asia/Kolkata'),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(trim(display_name)) between 1 and 120),
  phone text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null check (code = upper(code) and code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  legal_name text not null check (char_length(trim(legal_name)) between 2 and 160),
  trade_name text,
  phone text,
  email text,
  gstin text,
  status public.vendor_status not null default 'invited',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (id, organization_id)
);

create table public.providers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null check (code = upper(code) and code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  display_name text not null check (char_length(trim(display_name)) between 2 and 120),
  adapter_id text not null,
  contract_version text,
  status public.provider_status not null default 'inactive',
  -- This is an identifier in the deployment secret store, never a credential.
  credentials_secret_name text,
  last_health_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, code),
  unique (id, organization_id),
  check (status <> 'live' or (contract_version is not null and credentials_secret_name is not null))
);

create table public.portal_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role public.portal_role not null,
  vendor_id uuid,
  target_phone text,
  target_email text,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null,
  created_by uuid references auth.users(id) on delete set null,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  check ((target_phone is not null)::int + (target_email is not null)::int = 1),
  check ((role = 'vendor' and vendor_id is not null) or (role <> 'vendor' and vendor_id is null)),
  check (expires_at > created_at)
);

create unique index portal_invitations_pending_phone_unique
  on public.portal_invitations (organization_id, target_phone)
  where status = 'pending' and target_phone is not null;
create unique index portal_invitations_pending_email_unique
  on public.portal_invitations (organization_id, lower(target_email))
  where status = 'pending' and target_email is not null;

create table public.organization_memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.portal_role not null,
  vendor_id uuid,
  status public.membership_status not null default 'invited',
  invitation_id uuid references public.portal_invitations(id) on delete restrict,
  invited_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  check ((role = 'vendor' and vendor_id is not null) or (role <> 'vendor' and vendor_id is null)),
  check ((status = 'active' and joined_at is not null) or status <> 'active')
);

create index organization_memberships_user_active_idx
  on public.organization_memberships (user_id, organization_id)
  where status = 'active';
create index organization_memberships_vendor_active_idx
  on public.organization_memberships (vendor_id, user_id)
  where status = 'active' and vendor_id is not null;

create table public.transaction_pin_credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  version smallint not null default 1 check (version = 1),
  algorithm text not null default 'PBKDF2-SHA-256' check (algorithm = 'PBKDF2-SHA-256'),
  iterations integer not null check (iterations >= 310000),
  salt_base64 text not null,
  digest_base64 text not null,
  failed_attempts smallint not null default 0 check (failed_attempts between 0 and 20),
  locked_until timestamptz,
  last_failed_at timestamptz,
  last_verified_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.vendor_provider_mappings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  provider_id uuid not null,
  provider_account_reference text not null,
  delivery_reference text not null,
  allowed_payee_modes public.payee_mode[] not null default array['vendor']::public.payee_mode[],
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade,
  foreign key (provider_id, organization_id)
    references public.providers(id, organization_id) on delete cascade,
  unique (organization_id, vendor_id, provider_id),
  check (cardinality(allowed_payee_modes) between 1 and 2)
);

create table public.vendor_provider_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  provider_id uuid not null,
  adjustment_paise_per_gram bigint not null,
  allowed_payee_modes public.payee_mode[] not null default array['vendor']::public.payee_mode[],
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade,
  foreign key (provider_id, organization_id)
    references public.providers(id, organization_id) on delete cascade,
  check (adjustment_paise_per_gram between -10000000 and 10000000),
  check (cardinality(allowed_payee_modes) between 1 and 2),
  check (effective_to is null or effective_to > effective_from)
);

create index vendor_provider_rules_effective_idx
  on public.vendor_provider_rules (vendor_id, provider_id, effective_from desc);

create table public.vendor_limits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  per_cut_mg bigint not null check (per_cut_mg between 1 and 1000000000),
  daily_mg bigint not null check (daily_mg between 1 and 10000000000),
  max_outstanding_paise bigint not null check (max_outstanding_paise >= 0),
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade,
  check (daily_mg >= per_cut_mg),
  check (effective_to is null or effective_to > effective_from)
);

create index vendor_limits_effective_idx
  on public.vendor_limits (vendor_id, effective_from desc);

create table public.provider_quotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  provider_id uuid not null,
  provider_quote_id text not null,
  contract_version text not null,
  metal text not null default 'XAU' check (metal = 'XAU'),
  purity text not null default '999' check (purity = '999'),
  currency text not null default 'INR' check (currency = 'INR'),
  fine_gold_mg bigint not null check (fine_gold_mg between 1 and 1000000000),
  base_rate_paise_per_gram bigint not null check (base_rate_paise_per_gram between 1 and 100000000),
  adjustment_paise_per_gram bigint not null check (adjustment_paise_per_gram between -10000000 and 10000000),
  final_rate_paise_per_gram bigint not null check (final_rate_paise_per_gram between 1 and 100000000),
  fees_paise bigint not null default 0 check (fees_paise >= 0),
  tax_paise bigint not null default 0 check (tax_paise >= 0),
  total_amount_paise bigint not null check (total_amount_paise > 0),
  quoted_at timestamptz not null,
  expires_at timestamptz not null,
  status public.quote_status not null default 'valid',
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  foreign key (provider_id, organization_id)
    references public.providers(id, organization_id) on delete restrict,
  unique (organization_id, provider_id, provider_quote_id),
  unique (id, organization_id),
  check (expires_at > quoted_at),
  check (final_rate_paise_per_gram = base_rate_paise_per_gram + adjustment_paise_per_gram),
  check (
    total_amount_paise =
      ((final_rate_paise_per_gram * fine_gold_mg + 500) / 1000) + fees_paise + tax_paise
  )
);

create index provider_quotes_vendor_live_idx
  on public.provider_quotes (vendor_id, expires_at)
  where status = 'valid';

create table public.rate_bookings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  vendor_id uuid not null,
  provider_id uuid not null,
  quote_id uuid,
  source public.booking_source not null default 'api',
  client_reference text not null check (char_length(client_reference) between 8 and 120),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 200),
  provider_reference text,
  payee_mode public.payee_mode not null,
  recipient_name text not null check (char_length(trim(recipient_name)) between 2 and 160),
  metal text not null default 'XAU' check (metal = 'XAU'),
  purity text not null default '999' check (purity = '999'),
  currency text not null default 'INR' check (currency = 'INR'),
  fine_gold_mg bigint not null check (fine_gold_mg between 1 and 1000000000),
  base_rate_paise_per_gram bigint not null check (base_rate_paise_per_gram between 1 and 100000000),
  adjustment_paise_per_gram bigint not null check (adjustment_paise_per_gram between -10000000 and 10000000),
  final_rate_paise_per_gram bigint not null check (final_rate_paise_per_gram between 1 and 100000000),
  fees_paise bigint not null default 0 check (fees_paise >= 0),
  tax_paise bigint not null default 0 check (tax_paise >= 0),
  total_amount_paise bigint not null check (total_amount_paise > 0),
  quoted_at timestamptz not null,
  quote_expires_at timestamptz not null,
  reservation_expires_at timestamptz,
  transaction_pin_verified_by uuid references auth.users(id) on delete restrict,
  transaction_pin_verified_at timestamptz,
  status public.booking_status not null default 'draft',
  confirmed_at timestamptz,
  allocated_at timestamptz,
  dispatched_at timestamptz,
  received_at timestamptz,
  settled_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  row_version bigint not null default 1,
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  foreign key (provider_id, organization_id)
    references public.providers(id, organization_id) on delete restrict,
  foreign key (quote_id, organization_id)
    references public.provider_quotes(id, organization_id) on delete restrict,
  unique (organization_id, client_reference),
  unique (organization_id, idempotency_key),
  unique (id, organization_id),
  check (final_rate_paise_per_gram = base_rate_paise_per_gram + adjustment_paise_per_gram),
  check (
    total_amount_paise =
      ((final_rate_paise_per_gram * fine_gold_mg + 500) / 1000) + fees_paise + tax_paise
  ),
  check (quote_expires_at > quoted_at),
  check (
    (transaction_pin_verified_by is null and transaction_pin_verified_at is null)
    or (transaction_pin_verified_by is not null and transaction_pin_verified_at is not null)
  ),
  check (source <> 'api' or quote_id is not null),
  check (source <> 'externally_confirmed' or provider_reference is not null),
  check (status not in ('confirmed', 'allocated', 'dispatched', 'received', 'settled') or confirmed_at is not null),
  check (status not in ('allocated', 'dispatched', 'received', 'settled') or allocated_at is not null),
  check (status not in ('dispatched', 'received', 'settled') or dispatched_at is not null or received_at is not null),
  check (status not in ('received', 'settled') or received_at is not null),
  check (status <> 'settled' or settled_at is not null)
);

create unique index rate_bookings_provider_reference_unique
  on public.rate_bookings (organization_id, provider_id, provider_reference)
  where provider_reference is not null;
-- A provider quote is a single-use executable instruction. It may never back
-- two API bookings, even with different client/idempotency references.
create unique index rate_bookings_api_quote_unique
  on public.rate_bookings (quote_id)
  where source = 'api';
create index rate_bookings_vendor_status_idx
  on public.rate_bookings (vendor_id, status, created_at desc);
create index rate_bookings_reconciliation_idx
  on public.rate_bookings (organization_id, updated_at)
  where status = 'reconciliation_required';

create table public.booking_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  booking_id uuid not null,
  event_type text not null check (char_length(event_type) between 2 and 80),
  from_status public.booking_status,
  to_status public.booking_status,
  safe_details jsonb not null default '{}'::jsonb check (jsonb_typeof(safe_details) = 'object'),
  actor_user_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  foreign key (booking_id, organization_id)
    references public.rate_bookings(id, organization_id) on delete restrict
);

create index booking_events_timeline_idx
  on public.booking_events (booking_id, occurred_at, id);

create table public.booking_reversals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  booking_id uuid not null unique,
  reason text not null check (char_length(trim(reason)) between 10 and 1000),
  approved_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (booking_id, organization_id)
    references public.rate_bookings(id, organization_id) on delete restrict
);

create table public.gold_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  vendor_id uuid not null,
  booking_id uuid not null,
  delivery_event_id uuid,
  account public.gold_account not null,
  direction public.ledger_direction not null,
  entry_type text not null check (entry_type in ('allocation', 'dispatch', 'receipt', 'reversal')),
  fine_gold_mg bigint not null check (fine_gold_mg > 0),
  reversal_of_entry_id uuid references public.gold_ledger_entries(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (booking_id, organization_id)
    references public.rate_bookings(id, organization_id) on delete restrict,
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict
);

create unique index gold_ledger_one_reversal_idx
  on public.gold_ledger_entries (reversal_of_entry_id)
  where reversal_of_entry_id is not null;
create unique index gold_ledger_booking_lifecycle_idx
  on public.gold_ledger_entries (booking_id, entry_type, account, direction)
  where reversal_of_entry_id is null;
create index gold_ledger_vendor_statement_idx
  on public.gold_ledger_entries (vendor_id, created_at, id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  vendor_id uuid not null,
  booking_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  method public.payment_method not null,
  external_reference text not null check (char_length(trim(external_reference)) between 2 and 160),
  paid_at timestamptz not null,
  status public.payment_status not null default 'posted',
  reversal_of_payment_id uuid references public.payments(id) on delete restrict,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (booking_id, organization_id)
    references public.rate_bookings(id, organization_id) on delete restrict,
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  unique (organization_id, method, external_reference)
);

create unique index payments_one_reversal_idx
  on public.payments (reversal_of_payment_id)
  where reversal_of_payment_id is not null;

create table public.cash_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  vendor_id uuid not null,
  booking_id uuid not null,
  payment_id uuid references public.payments(id) on delete restrict,
  account public.cash_account not null,
  direction public.ledger_direction not null,
  entry_type text not null check (entry_type in ('payable', 'payment', 'reversal')),
  amount_paise bigint not null check (amount_paise > 0),
  reversal_of_entry_id uuid references public.cash_ledger_entries(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (booking_id, organization_id)
    references public.rate_bookings(id, organization_id) on delete restrict,
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  check ((entry_type = 'payment' and payment_id is not null) or entry_type <> 'payment')
);

create unique index cash_ledger_one_reversal_idx
  on public.cash_ledger_entries (reversal_of_entry_id)
  where reversal_of_entry_id is not null;
create unique index cash_ledger_booking_payable_idx
  on public.cash_ledger_entries (booking_id, entry_type, account, direction)
  where entry_type = 'payable' and reversal_of_entry_id is null;
create index cash_ledger_vendor_statement_idx
  on public.cash_ledger_entries (vendor_id, created_at, id);

create table public.delivery_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  vendor_id uuid not null,
  booking_id uuid not null,
  event_type public.delivery_event_type not null,
  fine_gold_mg bigint not null check (fine_gold_mg > 0),
  challan_reference text,
  provider_event_id text,
  occurred_at timestamptz not null,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (booking_id, organization_id)
    references public.rate_bookings(id, organization_id) on delete restrict,
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  unique (booking_id, event_type),
  check (event_type <> 'dispatched' or challan_reference is not null)
);

alter table public.gold_ledger_entries
  add constraint gold_ledger_delivery_event_fk
  foreign key (delivery_event_id) references public.delivery_events(id) on delete restrict;

create table public.portal_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  vendor_id uuid not null,
  booking_id uuid,
  payment_id uuid references public.payments(id) on delete restrict,
  delivery_event_id uuid references public.delivery_events(id) on delete restrict,
  kind public.document_kind not null,
  status public.document_status not null default 'pending_upload',
  storage_bucket text not null default 'portal-private-documents'
    check (storage_bucket = 'portal-private-documents'),
  storage_path text not null,
  original_filename text not null,
  content_type text not null,
  size_bytes bigint check (size_bytes is null or size_bytes between 1 and 10485760),
  sha256 text check (sha256 is null or sha256 ~ '^[a-f0-9]{64}$'),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  foreign key (booking_id, organization_id)
    references public.rate_bookings(id, organization_id) on delete restrict,
  unique (storage_bucket, storage_path),
  check ((booking_id is not null)::int + (payment_id is not null)::int + (delivery_event_id is not null)::int = 1),
  check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$')
);

create index portal_documents_booking_idx on public.portal_documents (booking_id) where booking_id is not null;
create index portal_documents_payment_idx on public.portal_documents (payment_id) where payment_id is not null;

create table public.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_role public.portal_role,
  action text not null check (char_length(action) between 3 and 100),
  entity_type text not null check (char_length(entity_type) between 2 and 80),
  entity_id uuid,
  request_id text,
  safe_details jsonb not null default '{}'::jsonb check (jsonb_typeof(safe_details) = 'object'),
  occurred_at timestamptz not null default now()
);

create index audit_log_org_timeline_idx on public.audit_log (organization_id, occurred_at desc, id desc);

create table public.integration_inbox_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  integration_type text not null check (integration_type in ('bullion_provider', 'erp')),
  integration_id text not null,
  external_event_id text not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  signature_verified boolean not null default false,
  status public.integration_event_status not null default 'received',
  failure_code text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (organization_id, integration_type, integration_id, external_event_id)
);

create table public.accounting_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  event_type text not null check (
    event_type in ('booking.confirmed', 'booking.reversed', 'payment.posted', 'payment.reversed', 'delivery.received')
  ),
  aggregate_type text not null check (aggregate_type in ('booking', 'payment', 'delivery')),
  aggregate_id uuid not null,
  idempotency_key text not null,
  schema_version smallint not null default 1 check (schema_version = 1),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status public.outbox_status not null default 'pending',
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  external_posting_id text,
  last_error_code text,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key)
);

create index accounting_outbox_worker_idx
  on public.accounting_outbox (next_attempt_at, created_at)
  where status in ('pending', 'failed');

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  vendor_id uuid,
  recipient_user_id uuid references auth.users(id) on delete set null,
  channel public.notification_channel not null,
  template_key text not null,
  template_version integer not null check (template_version > 0),
  locale text not null default 'en-IN',
  recipient_address_ciphertext text not null,
  template_data jsonb not null check (jsonb_typeof(template_data) = 'object'),
  deduplication_key text not null,
  status public.notification_status not null default 'pending',
  attempt_count integer not null default 0 check (attempt_count >= 0),
  next_attempt_at timestamptz not null default now(),
  provider_message_id text,
  last_error_code text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete restrict,
  unique (organization_id, channel, deduplication_key)
);

create index notification_outbox_worker_idx
  on public.notification_outbox (next_attempt_at, created_at)
  where status in ('pending', 'failed');

comment on column public.provider_quotes.payload_sha256 is
  'Hash of the whitelisted normalized provider response; raw payloads and credentials are not persisted.';
comment on column public.booking_events.safe_details is
  'Must contain vendor-safe operational metadata only. Provider secrets and private rate components are forbidden.';
comment on column public.audit_log.safe_details is
  'Allowlisted audit metadata only; never store tokens, PINs, webhook signatures, or credentials.';
comment on column public.notification_outbox.recipient_address_ciphertext is
  'Application-encrypted recipient address. Do not store plaintext phone/email in the outbox.';

-- ---------------------------------------------------------------------------
-- Identity and authorization helpers
-- ---------------------------------------------------------------------------

create or replace function public.current_session_is_aal2()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function public.is_organization_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.is_vendor_member(p_organization_id uuid, p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.vendor_id = p_vendor_id
      and m.role = 'vendor'
      and m.status = 'active'
  );
$$;

create or replace function public.is_staff_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_session_is_aal2() and exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.role in ('owner', 'accounts')
      and m.status = 'active'
  );
$$;

create or replace function public.is_owner_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_session_is_aal2() and exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
      and m.status = 'active'
  );
$$;

create or replace function public.current_portal_role(p_organization_id uuid)
returns public.portal_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.user_id = auth.uid()
    and m.status = 'active'
  limit 1;
$$;

revoke all on function public.current_session_is_aal2() from public;
revoke all on function public.is_organization_member(uuid) from public;
revoke all on function public.is_vendor_member(uuid, uuid) from public;
revoke all on function public.is_staff_member(uuid) from public;
revoke all on function public.is_owner_member(uuid) from public;
revoke all on function public.current_portal_role(uuid) from public;
grant execute on function public.current_session_is_aal2() to authenticated, service_role;
grant execute on function public.is_organization_member(uuid) to authenticated, service_role;
grant execute on function public.is_vendor_member(uuid, uuid) to authenticated, service_role;
grant execute on function public.is_staff_member(uuid) to authenticated, service_role;
grant execute on function public.is_owner_member(uuid) to authenticated, service_role;
grant execute on function public.current_portal_role(uuid) to authenticated, service_role;

-- Supabase Auth users are accepted only when provisioned with a valid portal
-- invitation id in app_metadata.portal_invitation_id. Public self-signup must
-- also remain disabled in the Supabase Auth project settings.
create or replace function public.handle_invited_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.portal_invitations%rowtype;
  v_invitation_id uuid;
  v_phone text;
  v_target_phone text;
begin
  begin
    v_invitation_id := (new.raw_app_meta_data ->> 'portal_invitation_id')::uuid;
  exception when others then
    raise exception 'A valid portal invitation is required.' using errcode = '42501';
  end;

  select * into v_invitation
  from public.portal_invitations
  where id = v_invitation_id
    and status = 'pending'
    and expires_at > now()
  for update;

  if not found then
    raise exception 'The portal invitation is missing, expired, or already used.' using errcode = '42501';
  end if;

  if v_invitation.target_email is not null
     and lower(coalesce(new.email, '')) <> lower(v_invitation.target_email) then
    raise exception 'The authenticated email does not match the portal invitation.' using errcode = '42501';
  end if;

  if v_invitation.target_phone is not null then
    v_phone := regexp_replace(coalesce(new.phone, ''), '[^0-9]', '', 'g');
    v_target_phone := regexp_replace(v_invitation.target_phone, '[^0-9]', '', 'g');
    if v_phone = '' or v_phone <> v_target_phone then
      raise exception 'The authenticated phone does not match the portal invitation.' using errcode = '42501';
    end if;
  end if;

  insert into public.user_profiles (user_id, display_name, phone, email)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    new.phone,
    new.email
  );

  insert into public.organization_memberships (
    organization_id,
    user_id,
    role,
    vendor_id,
    status,
    invitation_id,
    invited_by,
    joined_at
  ) values (
    v_invitation.organization_id,
    new.id,
    v_invitation.role,
    v_invitation.vendor_id,
    'active',
    v_invitation.id,
    v_invitation.created_by,
    now()
  );

  update public.portal_invitations
  set status = 'accepted', accepted_by = new.id, accepted_at = now()
  where id = v_invitation.id;

  return new;
end;
$$;

revoke all on function public.handle_invited_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_for_portal on auth.users;
create trigger on_auth_user_created_for_portal
  after insert on auth.users
  for each row execute function public.handle_invited_auth_user();

-- ---------------------------------------------------------------------------
-- Mutation invariants and append-only protections
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger organizations_touch_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();
create trigger user_profiles_touch_updated_at before update on public.user_profiles
  for each row execute function public.set_updated_at();
create trigger vendors_touch_updated_at before update on public.vendors
  for each row execute function public.set_updated_at();
create trigger providers_touch_updated_at before update on public.providers
  for each row execute function public.set_updated_at();
create trigger memberships_touch_updated_at before update on public.organization_memberships
  for each row execute function public.set_updated_at();
create trigger mappings_touch_updated_at before update on public.vendor_provider_mappings
  for each row execute function public.set_updated_at();
create trigger documents_touch_updated_at before update on public.portal_documents
  for each row execute function public.set_updated_at();
create trigger accounting_outbox_touch_updated_at before update on public.accounting_outbox
  for each row execute function public.set_updated_at();
create trigger notification_outbox_touch_updated_at before update on public.notification_outbox
  for each row execute function public.set_updated_at();

create or replace function public.deny_append_only_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only; create a linked reversal instead.', tg_table_name
    using errcode = '55000';
end;
$$;

create trigger booking_events_append_only before update or delete on public.booking_events
  for each row execute function public.deny_append_only_mutation();
create trigger booking_reversals_append_only before update or delete on public.booking_reversals
  for each row execute function public.deny_append_only_mutation();
create trigger gold_ledger_append_only before update or delete on public.gold_ledger_entries
  for each row execute function public.deny_append_only_mutation();
create trigger cash_ledger_append_only before update or delete on public.cash_ledger_entries
  for each row execute function public.deny_append_only_mutation();
create trigger delivery_events_append_only before update or delete on public.delivery_events
  for each row execute function public.deny_append_only_mutation();
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function public.deny_append_only_mutation();

create or replace function public.protect_posted_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or old.status = 'posted' then
    raise exception 'Posted payments are immutable; create a linked reversal.' using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger posted_payments_immutable before update or delete on public.payments
  for each row execute function public.protect_posted_payment();

create or replace function public.validate_booking_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_locked boolean;
  v_transition_allowed boolean := false;
begin
  if tg_op = 'DELETE' then
    if old.status in ('confirmed', 'allocated', 'dispatched', 'received', 'settled', 'reversed') then
      raise exception 'Confirmed bookings cannot be deleted; use a linked reversal.' using errcode = '55000';
    end if;
    return old;
  end if;

  v_locked := old.status in ('confirmed', 'allocated', 'dispatched', 'received', 'settled', 'reversed');
  if v_locked and (
    new.organization_id,
    new.vendor_id,
    new.provider_id,
    new.quote_id,
    new.source,
    new.client_reference,
    new.idempotency_key,
    new.provider_reference,
    new.payee_mode,
    new.recipient_name,
    new.metal,
    new.purity,
    new.currency,
    new.fine_gold_mg,
    new.base_rate_paise_per_gram,
    new.adjustment_paise_per_gram,
    new.final_rate_paise_per_gram,
    new.fees_paise,
    new.tax_paise,
    new.total_amount_paise,
    new.quoted_at,
    new.quote_expires_at,
    new.transaction_pin_verified_by,
    new.transaction_pin_verified_at,
    new.confirmed_at,
    new.created_by,
    new.created_at
  ) is distinct from (
    old.organization_id,
    old.vendor_id,
    old.provider_id,
    old.quote_id,
    old.source,
    old.client_reference,
    old.idempotency_key,
    old.provider_reference,
    old.payee_mode,
    old.recipient_name,
    old.metal,
    old.purity,
    old.currency,
    old.fine_gold_mg,
    old.base_rate_paise_per_gram,
    old.adjustment_paise_per_gram,
    old.final_rate_paise_per_gram,
    old.fees_paise,
    old.tax_paise,
    old.total_amount_paise,
    old.quoted_at,
    old.quote_expires_at,
    old.transaction_pin_verified_by,
    old.transaction_pin_verified_at,
    old.confirmed_at,
    old.created_by,
    old.created_at
  ) then
    raise exception 'The confirmed booking financial snapshot is immutable.' using errcode = '55000';
  end if;

  if new.status <> old.status then
    v_transition_allowed := case old.status
      when 'draft' then new.status in ('quoted', 'exposure_reserved', 'expired')
      when 'quoted' then new.status in ('exposure_reserved', 'expired')
      when 'exposure_reserved' then new.status in ('provider_pending', 'provider_failed', 'expired')
      when 'provider_pending' then new.status in ('confirmed', 'provider_failed', 'reconciliation_required')
      when 'reconciliation_required' then new.status in ('confirmed', 'provider_failed')
      when 'confirmed' then new.status in ('allocated', 'reversed')
      when 'allocated' then new.status in ('dispatched', 'received', 'reversed')
      when 'dispatched' then new.status in ('received', 'reversed')
      when 'received' then new.status in ('settled', 'reversed')
      when 'settled' then new.status = 'reversed'
      else false
    end;

    if not v_transition_allowed then
      raise exception 'Invalid booking state transition: % -> %', old.status, new.status
        using errcode = '55000';
    end if;
  end if;

  if new.status in ('confirmed', 'allocated', 'dispatched', 'received', 'settled')
     and (new.provider_reference is null or new.confirmed_at is null) then
    raise exception 'Provider reference and confirmation timestamp are required.' using errcode = '23514';
  end if;

  if new.status = 'reversed' and not exists (
    select 1 from public.booking_reversals r where r.booking_id = old.id
  ) then
    raise exception 'A linked booking reversal is required.' using errcode = '23514';
  end if;

  new.updated_at := now();
  new.row_version := old.row_version + 1;
  return new;
end;
$$;

create trigger rate_bookings_guard
  before update or delete on public.rate_bookings
  for each row execute function public.validate_booking_mutation();

create or replace function public.validate_ledger_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status public.booking_status;
  v_original record;
begin
  select b.status into v_status
  from public.rate_bookings b
  where b.id = new.booking_id
    and b.organization_id = new.organization_id
    and b.vendor_id = new.vendor_id;

  if v_status is null or v_status not in ('confirmed', 'allocated', 'dispatched', 'received', 'settled', 'reversed') then
    raise exception 'Ledger entries require a financially confirmed booking.' using errcode = '23514';
  end if;

  if new.reversal_of_entry_id is not null then
    if tg_table_name = 'gold_ledger_entries' then
      select organization_id, vendor_id, booking_id, account, direction, fine_gold_mg
      into v_original from public.gold_ledger_entries where id = new.reversal_of_entry_id;
      if not found
         or v_original.organization_id <> new.organization_id
         or v_original.vendor_id <> new.vendor_id
         or v_original.booking_id <> new.booking_id
         or v_original.account <> new.account
         or v_original.fine_gold_mg <> new.fine_gold_mg
         or v_original.direction = new.direction
         or new.entry_type <> 'reversal' then
        raise exception 'Gold reversal must exactly offset its linked entry.' using errcode = '23514';
      end if;
    else
      select organization_id, vendor_id, booking_id, account, direction, amount_paise
      into v_original from public.cash_ledger_entries where id = new.reversal_of_entry_id;
      if not found
         or v_original.organization_id <> new.organization_id
         or v_original.vendor_id <> new.vendor_id
         or v_original.booking_id <> new.booking_id
         or v_original.account <> new.account
         or v_original.amount_paise <> new.amount_paise
         or v_original.direction = new.direction
         or new.entry_type <> 'reversal' then
        raise exception 'Cash reversal must exactly offset its linked entry.' using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger gold_ledger_validate before insert on public.gold_ledger_entries
  for each row execute function public.validate_ledger_entry();
create trigger cash_ledger_validate before insert on public.cash_ledger_entries
  for each row execute function public.validate_ledger_entry();

-- Externally confirmed entries must retain proof. The deferred check allows the
-- booking and its document metadata to be inserted in one transaction.
create or replace function public.require_external_booking_proof()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source = 'externally_confirmed' and new.status in (
    'confirmed', 'allocated', 'dispatched', 'received', 'settled'
  ) and not exists (
    select 1 from public.portal_documents d
    where d.booking_id = new.id and d.kind = 'booking_proof' and d.status = 'ready'
  ) then
    raise exception 'Externally confirmed bookings require a ready booking proof.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create constraint trigger external_booking_proof_required
  after insert or update on public.rate_bookings
  deferrable initially deferred
  for each row execute function public.require_external_booking_proof();

-- ---------------------------------------------------------------------------
-- Atomic financial workflow functions
-- ---------------------------------------------------------------------------

create or replace function public.reserve_booking_exposure(
  p_quote_id uuid,
  p_payee_mode public.payee_mode,
  p_recipient_name text,
  p_client_reference text,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.provider_quotes%rowtype;
  v_vendor public.vendors%rowtype;
  v_mapping public.vendor_provider_mappings%rowtype;
  v_rule public.vendor_provider_rules%rowtype;
  v_limit public.vendor_limits%rowtype;
  v_existing public.rate_bookings%rowtype;
  v_daily_start timestamptz;
  v_daily_mg bigint;
  v_outstanding_paise bigint;
  v_pending_paise bigint;
  v_booking_id uuid;
begin
  if char_length(trim(p_recipient_name)) < 2
     or char_length(p_client_reference) not between 8 and 120
     or char_length(p_idempotency_key) not between 8 and 200 then
    raise exception 'Invalid booking intent fields.' using errcode = '22023';
  end if;

  select * into v_quote
  from public.provider_quotes q
  where q.id = p_quote_id
  for update;

  if not found then
    raise exception 'Quote is unavailable; request a fresh quote.' using errcode = 'P0001';
  end if;

  if not (
    public.is_vendor_member(v_quote.organization_id, v_quote.vendor_id)
    or public.is_staff_member(v_quote.organization_id)
  ) then
    raise exception 'Not authorized for this vendor.' using errcode = '42501';
  end if;

  select * into v_existing
  from public.rate_bookings b
  where b.organization_id = v_quote.organization_id
    and b.idempotency_key = p_idempotency_key;

  if found then
    if v_existing.quote_id = p_quote_id
       and v_existing.payee_mode = p_payee_mode
       and v_existing.client_reference = p_client_reference
       and v_existing.recipient_name = trim(p_recipient_name) then
      return v_existing.id;
    end if;
    raise exception 'Idempotency key was already used for a different request.' using errcode = '23505';
  end if;

  if v_quote.status <> 'valid' or v_quote.expires_at <= now() then
    raise exception 'Quote is unavailable or expired; request a fresh quote.' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.rate_bookings b
    where b.quote_id = v_quote.id
      and b.source = 'api'
  ) then
    raise exception 'Quote was already reserved; request a fresh quote.' using errcode = '23505';
  end if;

  select * into v_vendor
  from public.vendors v
  where v.id = v_quote.vendor_id
    and v.organization_id = v_quote.organization_id
  for update;

  if v_vendor.status <> 'active' then
    raise exception 'Vendor account is not active.' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.providers p
    where p.id = v_quote.provider_id
      and p.organization_id = v_quote.organization_id
      and p.status = 'live'
  ) then
    raise exception 'Provider is not enabled for live execution.' using errcode = 'P0001';
  end if;

  select * into v_mapping
  from public.vendor_provider_mappings m
  where m.organization_id = v_quote.organization_id
    and m.vendor_id = v_quote.vendor_id
    and m.provider_id = v_quote.provider_id
    and m.is_active;

  if not found or not (p_payee_mode = any(v_mapping.allowed_payee_modes)) then
    raise exception 'Provider mapping or selected payee is not allowed.' using errcode = '42501';
  end if;

  select * into v_rule
  from public.vendor_provider_rules r
  where r.organization_id = v_quote.organization_id
    and r.vendor_id = v_quote.vendor_id
    and r.provider_id = v_quote.provider_id
    and r.effective_from <= v_quote.quoted_at
    and (r.effective_to is null or r.effective_to > v_quote.quoted_at)
  order by r.effective_from desc
  limit 1;

  if not found
     or v_rule.adjustment_paise_per_gram <> v_quote.adjustment_paise_per_gram
     or not (p_payee_mode = any(v_rule.allowed_payee_modes)) then
    raise exception 'The effective commercial rule does not match this quote.' using errcode = 'P0001';
  end if;

  select * into v_limit
  from public.vendor_limits l
  where l.organization_id = v_quote.organization_id
    and l.vendor_id = v_quote.vendor_id
    and l.effective_from <= now()
    and (l.effective_to is null or l.effective_to > now())
  order by l.effective_from desc
  limit 1;

  if not found then
    raise exception 'No active vendor exposure limit is configured.' using errcode = '42501';
  end if;
  if v_quote.fine_gold_mg > v_limit.per_cut_mg then
    raise exception 'Requested quantity exceeds the per-booking limit.' using errcode = '42501';
  end if;

  v_daily_start := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  select coalesce(sum(b.fine_gold_mg), 0) into v_daily_mg
  from public.rate_bookings b
  where b.vendor_id = v_quote.vendor_id
    and b.created_at >= v_daily_start
    and b.created_at < v_daily_start + interval '1 day'
    and b.status not in ('draft', 'quoted', 'expired', 'provider_failed');

  if v_daily_mg + v_quote.fine_gold_mg > v_limit.daily_mg then
    raise exception 'Requested quantity exceeds the remaining daily limit.' using errcode = '42501';
  end if;

  select coalesce(sum(case e.direction when 'credit' then e.amount_paise else -e.amount_paise end), 0)
  into v_outstanding_paise
  from public.cash_ledger_entries e
  where e.vendor_id = v_quote.vendor_id;

  select coalesce(sum(b.total_amount_paise), 0) into v_pending_paise
  from public.rate_bookings b
  where b.vendor_id = v_quote.vendor_id
    and b.status in ('exposure_reserved', 'provider_pending', 'reconciliation_required');

  if v_outstanding_paise + v_pending_paise + v_quote.total_amount_paise > v_limit.max_outstanding_paise then
    raise exception 'Requested booking exceeds the outstanding exposure limit.' using errcode = '42501';
  end if;

  insert into public.rate_bookings (
    organization_id,
    vendor_id,
    provider_id,
    quote_id,
    source,
    client_reference,
    idempotency_key,
    payee_mode,
    recipient_name,
    fine_gold_mg,
    base_rate_paise_per_gram,
    adjustment_paise_per_gram,
    final_rate_paise_per_gram,
    fees_paise,
    tax_paise,
    total_amount_paise,
    quoted_at,
    quote_expires_at,
    reservation_expires_at,
    status,
    created_by
  ) values (
    v_quote.organization_id,
    v_quote.vendor_id,
    v_quote.provider_id,
    v_quote.id,
    'api',
    p_client_reference,
    p_idempotency_key,
    p_payee_mode,
    trim(p_recipient_name),
    v_quote.fine_gold_mg,
    v_quote.base_rate_paise_per_gram,
    v_quote.adjustment_paise_per_gram,
    v_quote.final_rate_paise_per_gram,
    v_quote.fees_paise,
    v_quote.tax_paise,
    v_quote.total_amount_paise,
    v_quote.quoted_at,
    v_quote.expires_at,
    least(v_quote.expires_at, now() + interval '2 minutes'),
    'exposure_reserved',
    auth.uid()
  ) returning id into v_booking_id;

  -- Consume the provider quote in the same transaction as the reservation.
  -- Failed/expired bookings never make an old executable quote reusable.
  update public.provider_quotes
  set status = 'consumed'
  where id = v_quote.id;

  insert into public.booking_events (
    organization_id, booking_id, event_type, from_status, to_status, actor_user_id
  ) values (
    v_quote.organization_id, v_booking_id, 'exposure.reserved', 'quoted', 'exposure_reserved', auth.uid()
  );

  insert into public.audit_log (
    organization_id, actor_user_id, actor_role, action, entity_type, entity_id
  ) values (
    v_quote.organization_id,
    auth.uid(),
    public.current_portal_role(v_quote.organization_id),
    'booking.exposure_reserved',
    'rate_booking',
    v_booking_id
  );

  return v_booking_id;
end;
$$;

revoke all on function public.reserve_booking_exposure(uuid, public.payee_mode, text, text, text)
  from public, anon;
grant execute on function public.reserve_booking_exposure(uuid, public.payee_mode, text, text, text)
  to authenticated;

-- The server verifies the PBKDF2 digest, then records that boolean result here.
-- This service-role-only boundary serializes attempts, applies a shared lockout,
-- and binds a successful PIN check to exactly one still-reserved booking. A
-- browser must never be allowed to supply p_succeeded directly.
create or replace function public.record_booking_transaction_pin_result(
  p_booking_id uuid,
  p_user_id uuid,
  p_succeeded boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.rate_bookings%rowtype;
  v_credential public.transaction_pin_credentials%rowtype;
  v_role public.portal_role;
  v_now timestamptz := statement_timestamp();
  v_failures smallint;
  v_locked_until timestamptz;
  v_max_attempts constant smallint := 5;
begin
  if p_user_id is null or p_succeeded is null then
    raise exception 'A verified actor and PIN result are required.' using errcode = '22023';
  end if;

  select * into v_booking
  from public.rate_bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'Booking not found.' using errcode = 'P0002';
  end if;
  if v_booking.status <> 'exposure_reserved' then
    raise exception 'PIN verification is allowed only for a reserved booking.' using errcode = '55000';
  end if;

  select m.role into v_role
  from public.organization_memberships m
  where m.organization_id = v_booking.organization_id
    and m.user_id = p_user_id
    and m.status = 'active'
    and (
      m.role in ('owner', 'accounts')
      or (m.role = 'vendor' and m.vendor_id = v_booking.vendor_id)
    )
  limit 1;

  if not found then
    raise exception 'The PIN actor is not authorized for this booking.' using errcode = '42501';
  end if;

  select * into v_credential
  from public.transaction_pin_credentials
  where user_id = p_user_id
  for update;

  if not found then
    raise exception 'Transaction PIN is not configured.' using errcode = '42501';
  end if;

  if v_credential.locked_until is not null and v_credential.locked_until > v_now then
    return jsonb_build_object(
      'accepted', false,
      'locked', true,
      'remainingAttempts', 0,
      'lockedUntil', v_credential.locked_until
    );
  end if;

  if p_succeeded then
    update public.transaction_pin_credentials
    set failed_attempts = 0,
        locked_until = null,
        last_verified_at = v_now,
        updated_at = v_now
    where user_id = p_user_id;

    update public.rate_bookings
    set transaction_pin_verified_by = p_user_id,
        transaction_pin_verified_at = v_now
    where id = v_booking.id;

    insert into public.audit_log (
      organization_id, actor_user_id, actor_role, action, entity_type, entity_id
    ) values (
      v_booking.organization_id,
      p_user_id,
      v_role,
      'booking.transaction_pin_verified',
      'rate_booking',
      v_booking.id
    );

    return jsonb_build_object(
      'accepted', true,
      'locked', false,
      'remainingAttempts', v_max_attempts
    );
  end if;

  v_failures := case
    when v_credential.locked_until is not null and v_credential.locked_until <= v_now then 1
    else least(v_credential.failed_attempts + 1, 20)::smallint
  end;
  v_locked_until := case
    when v_failures >= v_max_attempts then v_now + interval '15 minutes'
    else null
  end;

  update public.transaction_pin_credentials
  set failed_attempts = v_failures,
      locked_until = v_locked_until,
      last_failed_at = v_now,
      updated_at = v_now
  where user_id = p_user_id;

  insert into public.audit_log (
    organization_id, actor_user_id, actor_role, action, entity_type, entity_id,
    safe_details
  ) values (
    v_booking.organization_id,
    p_user_id,
    v_role,
    'booking.transaction_pin_failed',
    'rate_booking',
    v_booking.id,
    jsonb_build_object(
      'failedAttempts', v_failures,
      'lockedUntil', v_locked_until
    )
  );

  return jsonb_build_object(
    'accepted', false,
    'locked', v_locked_until is not null,
    'remainingAttempts', greatest(v_max_attempts - v_failures, 0),
    'lockedUntil', v_locked_until
  );
end;
$$;

revoke all on function public.record_booking_transaction_pin_result(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.record_booking_transaction_pin_result(uuid, uuid, boolean)
  to service_role;

create or replace function public.begin_provider_execution(p_booking_id uuid)
returns public.booking_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.rate_bookings%rowtype;
  v_block_reason text;
begin
  select * into v_booking from public.rate_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.' using errcode = 'P0002'; end if;
  if v_booking.status = 'provider_pending' then
    raise exception 'Provider execution was already claimed; reconcile by client reference and never execute again.'
      using errcode = '55000';
  end if;
  if v_booking.status <> 'exposure_reserved' then
    raise exception 'Booking is not ready for provider execution.' using errcode = '55000';
  end if;
  if v_booking.reservation_expires_at <= now() or v_booking.quote_expires_at <= now() then
    update public.rate_bookings set status = 'expired' where id = v_booking.id;
    insert into public.booking_events (organization_id, booking_id, event_type, from_status, to_status)
    values (v_booking.organization_id, v_booking.id, 'quote.expired', 'exposure_reserved', 'expired');
    return 'expired';
  end if;

  -- Recheck every operational kill switch immediately before claiming the
  -- outbound call. A reservation never grants permission to trade later.
  if not exists (
    select 1 from public.organizations o
    where o.id = v_booking.organization_id and o.is_active
  ) then
    v_block_reason := 'organization_disabled';
  elsif not exists (
    select 1 from public.vendors v
    where v.id = v_booking.vendor_id
      and v.organization_id = v_booking.organization_id
      and v.status = 'active'
  ) then
    v_block_reason := 'vendor_disabled';
  elsif not exists (
    select 1 from public.providers p
    where p.id = v_booking.provider_id
      and p.organization_id = v_booking.organization_id
      and p.status = 'live'
      and nullif(trim(p.contract_version), '') is not null
      and nullif(trim(p.credentials_secret_name), '') is not null
  ) then
    v_block_reason := 'provider_disabled';
  elsif not exists (
    select 1 from public.vendor_provider_mappings m
    where m.organization_id = v_booking.organization_id
      and m.vendor_id = v_booking.vendor_id
      and m.provider_id = v_booking.provider_id
      and m.is_active
      and v_booking.payee_mode = any(m.allowed_payee_modes)
      and nullif(trim(m.provider_account_reference), '') is not null
      and nullif(trim(m.delivery_reference), '') is not null
  ) then
    v_block_reason := 'provider_mapping_disabled';
  end if;

  if v_block_reason is not null then
    update public.rate_bookings set status = 'provider_failed' where id = v_booking.id;
    insert into public.booking_events (
      organization_id, booking_id, event_type, from_status, to_status, safe_details
    ) values (
      v_booking.organization_id,
      v_booking.id,
      'provider.execution_blocked',
      'exposure_reserved',
      'provider_failed',
      jsonb_build_object('reason', v_block_reason)
    );
    return 'provider_failed';
  end if;

  if v_booking.transaction_pin_verified_at is null
     or v_booking.transaction_pin_verified_by is null
     or v_booking.transaction_pin_verified_at < greatest(
       v_booking.created_at,
       now() - interval '5 minutes'
     ) then
    raise exception 'A recent transaction PIN verification is required before provider execution.'
      using errcode = '42501';
  end if;

  update public.rate_bookings set status = 'provider_pending' where id = v_booking.id;
  insert into public.booking_events (organization_id, booking_id, event_type, from_status, to_status)
  values (v_booking.organization_id, v_booking.id, 'provider.requested', 'exposure_reserved', 'provider_pending');
  return 'provider_pending';
end;
$$;

revoke all on function public.begin_provider_execution(uuid) from public, anon, authenticated;
grant execute on function public.begin_provider_execution(uuid) to service_role;

create or replace function public.resolve_provider_attempt(
  p_booking_id uuid,
  p_outcome public.booking_status,
  p_failure_code text default null,
  p_safe_message text default null
)
returns public.booking_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.rate_bookings%rowtype;
begin
  if p_outcome not in ('provider_failed', 'reconciliation_required') then
    raise exception 'Unsupported provider outcome.' using errcode = '22023';
  end if;
  select * into v_booking from public.rate_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.' using errcode = 'P0002'; end if;
  if v_booking.status = p_outcome then return v_booking.status; end if;
  if v_booking.status <> 'provider_pending' then
    raise exception 'Provider outcome does not match current booking state.' using errcode = '55000';
  end if;

  update public.rate_bookings set status = p_outcome where id = v_booking.id;
  insert into public.booking_events (
    organization_id, booking_id, event_type, from_status, to_status, safe_details
  ) values (
    v_booking.organization_id,
    v_booking.id,
    case when p_outcome = 'provider_failed' then 'provider.failed' else 'provider.ambiguous' end,
    'provider_pending',
    p_outcome,
    jsonb_strip_nulls(jsonb_build_object('code', p_failure_code, 'message', p_safe_message))
  );
  return p_outcome;
end;
$$;

revoke all on function public.resolve_provider_attempt(uuid, public.booking_status, text, text)
  from public, anon, authenticated;
grant execute on function public.resolve_provider_attempt(uuid, public.booking_status, text, text)
  to service_role;

create or replace function public.finalize_provider_booking(
  p_booking_id uuid,
  p_provider_reference text,
  p_confirmed_at timestamptz,
  p_fine_gold_mg bigint,
  p_base_rate_paise_per_gram bigint,
  p_fees_paise bigint,
  p_tax_paise bigint
)
returns public.booking_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.rate_bookings%rowtype;
  v_delivery_event_id uuid;
  v_cash_account public.cash_account;
begin
  if p_provider_reference is null or char_length(trim(p_provider_reference)) < 2 then
    raise exception 'A provider confirmation reference is required.' using errcode = '22023';
  end if;

  select * into v_booking from public.rate_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.' using errcode = 'P0002'; end if;

  if v_booking.status in ('confirmed', 'allocated', 'dispatched', 'received', 'settled') then
    if v_booking.provider_reference = p_provider_reference then return v_booking.status; end if;
    raise exception 'Booking is already confirmed with a different provider reference.' using errcode = '23505';
  end if;
  if v_booking.status not in ('provider_pending', 'reconciliation_required') then
    raise exception 'Booking is not awaiting provider confirmation.' using errcode = '55000';
  end if;
  if p_fine_gold_mg <> v_booking.fine_gold_mg
     or p_base_rate_paise_per_gram <> v_booking.base_rate_paise_per_gram
     or p_fees_paise <> v_booking.fees_paise
     or p_tax_paise <> v_booking.tax_paise then
    raise exception 'Provider confirmation differs from the accepted quote; silent slippage is forbidden.'
      using errcode = '22000';
  end if;

  update public.rate_bookings
  set status = 'confirmed', provider_reference = trim(p_provider_reference), confirmed_at = p_confirmed_at
  where id = v_booking.id;

  insert into public.booking_events (organization_id, booking_id, event_type, from_status, to_status)
  values (v_booking.organization_id, v_booking.id, 'provider.confirmed', v_booking.status, 'confirmed');

  insert into public.delivery_events (
    organization_id, vendor_id, booking_id, event_type, fine_gold_mg, occurred_at
  ) values (
    v_booking.organization_id, v_booking.vendor_id, v_booking.id, 'allocated', v_booking.fine_gold_mg, p_confirmed_at
  ) returning id into v_delivery_event_id;

  insert into public.gold_ledger_entries (
    organization_id, vendor_id, booking_id, delivery_event_id, account, direction, entry_type, fine_gold_mg
  ) values (
    v_booking.organization_id,
    v_booking.vendor_id,
    v_booking.id,
    v_delivery_event_id,
    'allocated',
    'credit',
    'allocation',
    v_booking.fine_gold_mg
  );

  v_cash_account := case v_booking.payee_mode
    when 'vendor' then 'vendor_payable'::public.cash_account
    else 'provider_payable'::public.cash_account
  end;
  insert into public.cash_ledger_entries (
    organization_id, vendor_id, booking_id, account, direction, entry_type, amount_paise
  ) values (
    v_booking.organization_id,
    v_booking.vendor_id,
    v_booking.id,
    v_cash_account,
    'credit',
    'payable',
    v_booking.total_amount_paise
  );

  update public.rate_bookings
  set status = 'allocated', allocated_at = p_confirmed_at
  where id = v_booking.id;
  insert into public.booking_events (organization_id, booking_id, event_type, from_status, to_status)
  values (v_booking.organization_id, v_booking.id, 'gold.allocated', 'confirmed', 'allocated');
  update public.provider_quotes set status = 'consumed' where id = v_booking.quote_id;

  insert into public.accounting_outbox (
    organization_id, event_type, aggregate_type, aggregate_id, idempotency_key, payload
  ) values (
    v_booking.organization_id,
    'booking.confirmed',
    'booking',
    v_booking.id,
    'booking.confirmed:' || v_booking.id::text,
    jsonb_build_object(
      'schemaVersion', 1,
      'bookingId', v_booking.id,
      'bookingReference', v_booking.client_reference,
      'vendorId', v_booking.vendor_id,
      'providerId', v_booking.provider_id,
      'providerReference', trim(p_provider_reference),
      'payeeMode', v_booking.payee_mode,
      'fineGoldMg', v_booking.fine_gold_mg,
      'amountPaise', v_booking.total_amount_paise,
      'currency', 'INR',
      'occurredAt', p_confirmed_at
    )
  ) on conflict (organization_id, idempotency_key) do nothing;

  insert into public.audit_log (
    organization_id, action, entity_type, entity_id, safe_details
  ) values (
    v_booking.organization_id,
    'booking.provider_confirmed',
    'rate_booking',
    v_booking.id,
    jsonb_build_object('providerReference', trim(p_provider_reference))
  );
  return 'allocated';
end;
$$;

revoke all on function public.finalize_provider_booking(uuid, text, timestamptz, bigint, bigint, bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.finalize_provider_booking(uuid, text, timestamptz, bigint, bigint, bigint, bigint)
  to service_role;

create or replace function public.expire_stale_booking_reservations(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_row record;
begin
  if p_limit not between 1 and 1000 then raise exception 'Invalid batch limit.' using errcode = '22023'; end if;
  for v_row in
    select id, organization_id
    from public.rate_bookings
    where status = 'exposure_reserved' and reservation_expires_at <= now()
    order by reservation_expires_at
    for update skip locked
    limit p_limit
  loop
    update public.rate_bookings set status = 'expired' where id = v_row.id;
    insert into public.booking_events (organization_id, booking_id, event_type, from_status, to_status)
    values (v_row.organization_id, v_row.id, 'reservation.expired', 'exposure_reserved', 'expired');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.expire_stale_booking_reservations(integer) from public, anon, authenticated;
grant execute on function public.expire_stale_booking_reservations(integer) to service_role;

create or replace function public.record_booking_payment(
  p_booking_id uuid,
  p_amount_paise bigint,
  p_method public.payment_method,
  p_external_reference text,
  p_paid_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.rate_bookings%rowtype;
  v_outstanding bigint;
  v_payment_id uuid;
  v_account public.cash_account;
begin
  select * into v_booking from public.rate_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.' using errcode = 'P0002'; end if;
  if not public.is_staff_member(v_booking.organization_id) then
    raise exception 'An AAL2 Owner or Accounts session is required.' using errcode = '42501';
  end if;
  if v_booking.status not in ('allocated', 'dispatched', 'received') then
    raise exception 'Payment cannot be posted for this booking state.' using errcode = '55000';
  end if;
  if p_amount_paise <= 0 or char_length(trim(p_external_reference)) < 2 then
    raise exception 'Invalid payment details.' using errcode = '22023';
  end if;

  select coalesce(sum(case e.direction when 'credit' then e.amount_paise else -e.amount_paise end), 0)
  into v_outstanding
  from public.cash_ledger_entries e where e.booking_id = v_booking.id;

  if p_amount_paise > v_outstanding then
    raise exception 'Payment exceeds the booking outstanding amount.' using errcode = '22003';
  end if;

  insert into public.payments (
    organization_id, vendor_id, booking_id, amount_paise, method,
    external_reference, paid_at, recorded_by
  ) values (
    v_booking.organization_id, v_booking.vendor_id, v_booking.id, p_amount_paise, p_method,
    trim(p_external_reference), p_paid_at, auth.uid()
  ) returning id into v_payment_id;

  v_account := case v_booking.payee_mode
    when 'vendor' then 'vendor_payable'::public.cash_account
    else 'provider_payable'::public.cash_account
  end;
  insert into public.cash_ledger_entries (
    organization_id, vendor_id, booking_id, payment_id, account,
    direction, entry_type, amount_paise, actor_user_id
  ) values (
    v_booking.organization_id, v_booking.vendor_id, v_booking.id, v_payment_id, v_account,
    'debit', 'payment', p_amount_paise, auth.uid()
  );

  insert into public.accounting_outbox (
    organization_id, event_type, aggregate_type, aggregate_id, idempotency_key, payload
  ) values (
    v_booking.organization_id,
    'payment.posted',
    'payment',
    v_payment_id,
    'payment.posted:' || v_payment_id::text,
    jsonb_build_object(
      'schemaVersion', 1,
      'paymentId', v_payment_id,
      'bookingId', v_booking.id,
      'bookingReference', v_booking.client_reference,
      'vendorId', v_booking.vendor_id,
      'amountPaise', p_amount_paise,
      'currency', 'INR',
      'method', p_method,
      'paymentReference', trim(p_external_reference),
      'occurredAt', p_paid_at
    )
  );

  insert into public.audit_log (
    organization_id, actor_user_id, actor_role, action, entity_type, entity_id
  ) values (
    v_booking.organization_id,
    auth.uid(),
    public.current_portal_role(v_booking.organization_id),
    'payment.posted',
    'payment',
    v_payment_id
  );

  if v_booking.status = 'received' and p_amount_paise = v_outstanding then
    update public.rate_bookings set status = 'settled', settled_at = greatest(now(), p_paid_at)
    where id = v_booking.id;
    insert into public.booking_events (
      organization_id, booking_id, event_type, from_status, to_status, actor_user_id
    ) values (
      v_booking.organization_id, v_booking.id, 'booking.settled', 'received', 'settled', auth.uid()
    );
  end if;
  return v_payment_id;
end;
$$;

revoke all on function public.record_booking_payment(uuid, bigint, public.payment_method, text, timestamptz)
  from public, anon;
grant execute on function public.record_booking_payment(uuid, bigint, public.payment_method, text, timestamptz)
  to authenticated;

create or replace function public.record_delivery_event(
  p_booking_id uuid,
  p_event_type public.delivery_event_type,
  p_occurred_at timestamptz,
  p_challan_reference text default null,
  p_provider_event_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.rate_bookings%rowtype;
  v_event_id uuid;
  v_outstanding bigint;
begin
  if p_event_type not in ('dispatched', 'received') then
    raise exception 'Only dispatched or received events can be recorded manually.' using errcode = '22023';
  end if;
  select * into v_booking from public.rate_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.' using errcode = 'P0002'; end if;
  if not public.is_staff_member(v_booking.organization_id) then
    raise exception 'An AAL2 Owner or Accounts session is required.' using errcode = '42501';
  end if;

  if p_event_type = 'dispatched' and v_booking.status <> 'allocated' then
    raise exception 'Only allocated gold can be dispatched.' using errcode = '55000';
  end if;
  if p_event_type = 'received' and v_booking.status not in ('allocated', 'dispatched') then
    raise exception 'Only allocated or dispatched gold can be received.' using errcode = '55000';
  end if;
  if p_event_type = 'dispatched' and nullif(trim(coalesce(p_challan_reference, '')), '') is null then
    raise exception 'A challan reference is required for dispatch.' using errcode = '22023';
  end if;

  insert into public.delivery_events (
    organization_id, vendor_id, booking_id, event_type, fine_gold_mg,
    challan_reference, provider_event_id, occurred_at, recorded_by
  ) values (
    v_booking.organization_id, v_booking.vendor_id, v_booking.id, p_event_type, v_booking.fine_gold_mg,
    nullif(trim(coalesce(p_challan_reference, '')), ''),
    nullif(trim(coalesce(p_provider_event_id, '')), ''),
    p_occurred_at,
    auth.uid()
  ) returning id into v_event_id;

  if p_event_type = 'dispatched' then
    insert into public.gold_ledger_entries (
      organization_id, vendor_id, booking_id, delivery_event_id, account,
      direction, entry_type, fine_gold_mg, actor_user_id
    ) values
      (v_booking.organization_id, v_booking.vendor_id, v_booking.id, v_event_id,
       'allocated', 'debit', 'dispatch', v_booking.fine_gold_mg, auth.uid()),
      (v_booking.organization_id, v_booking.vendor_id, v_booking.id, v_event_id,
       'in_transit', 'credit', 'dispatch', v_booking.fine_gold_mg, auth.uid());

    update public.rate_bookings set status = 'dispatched', dispatched_at = p_occurred_at
    where id = v_booking.id;
    insert into public.booking_events (
      organization_id, booking_id, event_type, from_status, to_status, actor_user_id
    ) values (
      v_booking.organization_id, v_booking.id, 'gold.dispatched', 'allocated', 'dispatched', auth.uid()
    );
  else
    if v_booking.status = 'allocated' then
      insert into public.gold_ledger_entries (
        organization_id, vendor_id, booking_id, delivery_event_id, account,
        direction, entry_type, fine_gold_mg, actor_user_id
      ) values (
        v_booking.organization_id, v_booking.vendor_id, v_booking.id, v_event_id,
        'allocated', 'debit', 'receipt', v_booking.fine_gold_mg, auth.uid()
      );
    else
      insert into public.gold_ledger_entries (
        organization_id, vendor_id, booking_id, delivery_event_id, account,
        direction, entry_type, fine_gold_mg, actor_user_id
      ) values (
        v_booking.organization_id, v_booking.vendor_id, v_booking.id, v_event_id,
        'in_transit', 'debit', 'receipt', v_booking.fine_gold_mg, auth.uid()
      );
    end if;
    insert into public.gold_ledger_entries (
      organization_id, vendor_id, booking_id, delivery_event_id, account,
      direction, entry_type, fine_gold_mg, actor_user_id
    ) values (
      v_booking.organization_id, v_booking.vendor_id, v_booking.id, v_event_id,
      'received', 'credit', 'receipt', v_booking.fine_gold_mg, auth.uid()
    );

    update public.rate_bookings set status = 'received', received_at = p_occurred_at
    where id = v_booking.id;
    insert into public.booking_events (
      organization_id, booking_id, event_type, from_status, to_status, actor_user_id
    ) values (
      v_booking.organization_id, v_booking.id, 'gold.received', v_booking.status, 'received', auth.uid()
    );

    insert into public.accounting_outbox (
      organization_id, event_type, aggregate_type, aggregate_id, idempotency_key, payload
    ) values (
      v_booking.organization_id,
      'delivery.received',
      'delivery',
      v_event_id,
      'delivery.received:' || v_event_id::text,
      jsonb_build_object(
        'schemaVersion', 1,
        'deliveryEventId', v_event_id,
        'bookingId', v_booking.id,
        'bookingReference', v_booking.client_reference,
        'vendorId', v_booking.vendor_id,
        'fineGoldMg', v_booking.fine_gold_mg,
        'occurredAt', p_occurred_at
      )
    );

    select coalesce(sum(case e.direction when 'credit' then e.amount_paise else -e.amount_paise end), 0)
    into v_outstanding from public.cash_ledger_entries e where e.booking_id = v_booking.id;
    if v_outstanding = 0 then
      update public.rate_bookings set status = 'settled', settled_at = now() where id = v_booking.id;
      insert into public.booking_events (
        organization_id, booking_id, event_type, from_status, to_status, actor_user_id
      ) values (
        v_booking.organization_id, v_booking.id, 'booking.settled', 'received', 'settled', auth.uid()
      );
    end if;
  end if;

  insert into public.audit_log (
    organization_id, actor_user_id, actor_role, action, entity_type, entity_id
  ) values (
    v_booking.organization_id,
    auth.uid(),
    public.current_portal_role(v_booking.organization_id),
    'delivery.' || p_event_type::text,
    'delivery_event',
    v_event_id
  );
  return v_event_id;
end;
$$;

revoke all on function public.record_delivery_event(uuid, public.delivery_event_type, timestamptz, text, text)
  from public, anon;
grant execute on function public.record_delivery_event(uuid, public.delivery_event_type, timestamptz, text, text)
  to authenticated;

create or replace function public.reverse_rate_booking(p_booking_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.rate_bookings%rowtype;
  v_reversal_id uuid;
  v_gold public.gold_ledger_entries%rowtype;
  v_cash public.cash_ledger_entries%rowtype;
begin
  select * into v_booking from public.rate_bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.' using errcode = 'P0002'; end if;
  if not public.is_owner_member(v_booking.organization_id) then
    raise exception 'Only an AAL2 Owner may approve a booking reversal.' using errcode = '42501';
  end if;
  if v_booking.status not in ('confirmed', 'allocated', 'dispatched', 'received', 'settled') then
    raise exception 'This booking state cannot be reversed.' using errcode = '55000';
  end if;
  if char_length(trim(p_reason)) not between 10 and 1000 then
    raise exception 'A reversal reason of at least 10 characters is required.' using errcode = '22023';
  end if;

  insert into public.booking_reversals (
    organization_id, booking_id, reason, approved_by
  ) values (
    v_booking.organization_id, v_booking.id, trim(p_reason), auth.uid()
  ) returning id into v_reversal_id;

  update public.rate_bookings set status = 'reversed' where id = v_booking.id;

  for v_gold in
    select * from public.gold_ledger_entries
    where booking_id = v_booking.id and reversal_of_entry_id is null
    order by created_at, id
  loop
    insert into public.gold_ledger_entries (
      organization_id, vendor_id, booking_id, account, direction, entry_type,
      fine_gold_mg, reversal_of_entry_id, actor_user_id
    ) values (
      v_gold.organization_id,
      v_gold.vendor_id,
      v_gold.booking_id,
      v_gold.account,
      case v_gold.direction when 'credit' then 'debit'::public.ledger_direction
        else 'credit'::public.ledger_direction end,
      'reversal',
      v_gold.fine_gold_mg,
      v_gold.id,
      auth.uid()
    );
  end loop;

  for v_cash in
    select * from public.cash_ledger_entries
    where booking_id = v_booking.id and reversal_of_entry_id is null
    order by created_at, id
  loop
    insert into public.cash_ledger_entries (
      organization_id, vendor_id, booking_id, account, direction, entry_type,
      amount_paise, reversal_of_entry_id, actor_user_id
    ) values (
      v_cash.organization_id,
      v_cash.vendor_id,
      v_cash.booking_id,
      v_cash.account,
      case v_cash.direction when 'credit' then 'debit'::public.ledger_direction
        else 'credit'::public.ledger_direction end,
      'reversal',
      v_cash.amount_paise,
      v_cash.id,
      auth.uid()
    );
  end loop;

  insert into public.booking_events (
    organization_id, booking_id, event_type, from_status, to_status, actor_user_id
  ) values (
    v_booking.organization_id, v_booking.id, 'booking.reversed', v_booking.status, 'reversed', auth.uid()
  );

  insert into public.accounting_outbox (
    organization_id, event_type, aggregate_type, aggregate_id, idempotency_key, payload
  ) values (
    v_booking.organization_id,
    'booking.reversed',
    'booking',
    v_booking.id,
    'booking.reversed:' || v_booking.id::text,
    jsonb_build_object(
      'schemaVersion', 1,
      'reversalId', v_reversal_id,
      'bookingId', v_booking.id,
      'bookingReference', v_booking.client_reference,
      'vendorId', v_booking.vendor_id,
      'providerId', v_booking.provider_id,
      'fineGoldMg', v_booking.fine_gold_mg,
      'amountPaise', -v_booking.total_amount_paise,
      'currency', 'INR',
      'occurredAt', now()
    )
  );

  insert into public.audit_log (
    organization_id, actor_user_id, actor_role, action, entity_type, entity_id,
    safe_details
  ) values (
    v_booking.organization_id,
    auth.uid(),
    'owner',
    'booking.reversed',
    'rate_booking',
    v_booking.id,
    jsonb_build_object('reversalId', v_reversal_id, 'reason', trim(p_reason))
  );
  return v_reversal_id;
end;
$$;

revoke all on function public.reverse_rate_booking(uuid, text) from public, anon;
grant execute on function public.reverse_rate_booking(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security. Vendor identity always comes from auth.uid() membership,
-- never from a request-supplied vendor id.
-- ---------------------------------------------------------------------------

alter table public.organizations enable row level security;
alter table public.user_profiles enable row level security;
alter table public.vendors enable row level security;
alter table public.providers enable row level security;
alter table public.portal_invitations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.transaction_pin_credentials enable row level security;
alter table public.vendor_provider_mappings enable row level security;
alter table public.vendor_provider_rules enable row level security;
alter table public.vendor_limits enable row level security;
alter table public.provider_quotes enable row level security;
alter table public.rate_bookings enable row level security;
alter table public.booking_events enable row level security;
alter table public.booking_reversals enable row level security;
alter table public.gold_ledger_entries enable row level security;
alter table public.payments enable row level security;
alter table public.cash_ledger_entries enable row level security;
alter table public.delivery_events enable row level security;
alter table public.portal_documents enable row level security;
alter table public.audit_log enable row level security;
alter table public.integration_inbox_events enable row level security;
alter table public.accounting_outbox enable row level security;
alter table public.notification_outbox enable row level security;

create policy organizations_member_select on public.organizations
  for select to authenticated
  using (public.is_organization_member(id));

create policy user_profiles_self_or_staff_select on public.user_profiles
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.organization_memberships target
      where target.user_id = user_profiles.user_id
        and public.is_staff_member(target.organization_id)
    )
  );

create policy vendors_isolated_select on public.vendors
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or public.is_vendor_member(organization_id, id)
  );

create policy providers_staff_select on public.providers
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy portal_invitations_owner_select on public.portal_invitations
  for select to authenticated
  using (public.is_owner_member(organization_id));

create policy memberships_self_or_staff_select on public.organization_memberships
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff_member(organization_id));

-- transaction_pin_credentials intentionally has no authenticated policy.
-- Hash material is only accessible through narrowly scoped server operations.

create policy vendor_provider_mappings_staff_select on public.vendor_provider_mappings
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy vendor_provider_rules_staff_select on public.vendor_provider_rules
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy vendor_limits_isolated_select on public.vendor_limits
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or public.is_vendor_member(organization_id, vendor_id)
  );

-- Base quote and booking tables contain private base-rate/adjustment data.
-- Vendors use the safe views below and cannot select either base table.
create policy provider_quotes_staff_select on public.provider_quotes
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy rate_bookings_staff_select on public.rate_bookings
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy booking_events_staff_select on public.booking_events
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy booking_reversals_isolated_select on public.booking_reversals
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or exists (
      select 1 from public.rate_bookings b
      where b.id = booking_reversals.booking_id
        and public.is_vendor_member(b.organization_id, b.vendor_id)
    )
  );

create policy gold_ledger_isolated_select on public.gold_ledger_entries
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or public.is_vendor_member(organization_id, vendor_id)
  );

create policy payments_isolated_select on public.payments
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or public.is_vendor_member(organization_id, vendor_id)
  );

create policy cash_ledger_isolated_select on public.cash_ledger_entries
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or public.is_vendor_member(organization_id, vendor_id)
  );

create policy delivery_events_isolated_select on public.delivery_events
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or public.is_vendor_member(organization_id, vendor_id)
  );

create policy portal_documents_isolated_select on public.portal_documents
  for select to authenticated
  using (
    public.is_staff_member(organization_id)
    or public.is_vendor_member(organization_id, vendor_id)
  );

create policy audit_log_staff_select on public.audit_log
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy integration_inbox_staff_select on public.integration_inbox_events
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy accounting_outbox_staff_select on public.accounting_outbox
  for select to authenticated
  using (public.is_staff_member(organization_id));

create policy notification_outbox_isolated_select on public.notification_outbox
  for select to authenticated
  using (
    recipient_user_id = auth.uid()
    or public.is_staff_member(organization_id)
    or (vendor_id is not null and public.is_vendor_member(organization_id, vendor_id))
  );

-- Safe vendor projections deliberately omit provider base rates, Sunaar
-- adjustments, adapter identifiers, secret references, and internal metadata.
--
-- These five views intentionally retain security-definer view semantics instead
-- of security_invoker=true: the underlying quote/booking/provider tables are
-- staff-only by policy and direct table grants, so an invoker view would return
-- no vendor rows. Every view below has an explicit row-correlated
-- is_vendor_member(organization_id, vendor_id) predicate, and security_barrier
-- prevents caller predicates from being pushed beneath that tenant filter. Do
-- not add an authenticated definer view without the same explicit tenant test.
create view public.vendor_provider_catalog
with (security_barrier = true)
as
select
  m.organization_id,
  m.vendor_id,
  p.id as provider_id,
  p.display_name as provider_name,
  p.status as provider_status,
  m.provider_account_reference,
  m.delivery_reference,
  m.allowed_payee_modes
from public.vendor_provider_mappings m
join public.providers p
  on p.id = m.provider_id and p.organization_id = m.organization_id
where m.is_active
  and public.is_vendor_member(m.organization_id, m.vendor_id);

create view public.vendor_effective_limits
with (security_barrier = true)
as
select distinct on (l.vendor_id)
  l.organization_id,
  l.vendor_id,
  l.per_cut_mg,
  l.daily_mg,
  l.max_outstanding_paise,
  l.effective_from,
  l.effective_to
from public.vendor_limits l
where public.is_vendor_member(l.organization_id, l.vendor_id)
  and l.effective_from <= now()
  and (l.effective_to is null or l.effective_to > now())
order by l.vendor_id, l.effective_from desc;

create view public.vendor_executable_quotes
with (security_barrier = true)
as
select
  q.id as quote_id,
  q.organization_id,
  q.vendor_id,
  q.provider_id,
  p.display_name as provider_name,
  q.provider_quote_id,
  q.metal,
  q.purity,
  q.currency,
  q.fine_gold_mg,
  q.final_rate_paise_per_gram,
  q.fees_paise,
  q.tax_paise,
  q.total_amount_paise,
  q.quoted_at,
  q.expires_at
from public.provider_quotes q
join public.providers p
  on p.id = q.provider_id and p.organization_id = q.organization_id
join public.vendor_provider_mappings m
  on m.organization_id = q.organization_id
 and m.vendor_id = q.vendor_id
 and m.provider_id = q.provider_id
 and m.is_active
where q.status = 'valid'
  and q.expires_at > now()
  and p.status = 'live'
  and public.is_vendor_member(q.organization_id, q.vendor_id);

create view public.vendor_rate_bookings
with (security_barrier = true)
as
select
  b.id as booking_id,
  b.organization_id,
  b.vendor_id,
  b.provider_id,
  p.display_name as provider_name,
  b.client_reference,
  b.provider_reference,
  b.payee_mode,
  b.recipient_name,
  b.metal,
  b.purity,
  b.currency,
  b.fine_gold_mg,
  b.final_rate_paise_per_gram,
  b.fees_paise,
  b.tax_paise,
  b.total_amount_paise,
  b.status,
  b.quoted_at,
  b.quote_expires_at,
  b.confirmed_at,
  b.allocated_at,
  b.dispatched_at,
  b.received_at,
  b.settled_at,
  b.created_at
from public.rate_bookings b
join public.providers p
  on p.id = b.provider_id and p.organization_id = b.organization_id
where public.is_vendor_member(b.organization_id, b.vendor_id);

create view public.vendor_booking_timeline
with (security_barrier = true)
as
select
  e.id as event_id,
  e.organization_id,
  e.booking_id,
  e.event_type,
  e.from_status,
  e.to_status,
  e.occurred_at
from public.booking_events e
join public.rate_bookings b
  on b.id = e.booking_id and b.organization_id = e.organization_id
where public.is_vendor_member(b.organization_id, b.vendor_id);

revoke all on table public.organizations from anon, authenticated;
revoke all on table public.user_profiles from anon, authenticated;
revoke all on table public.vendors from anon, authenticated;
revoke all on table public.providers from anon, authenticated;
revoke all on table public.portal_invitations from anon, authenticated;
revoke all on table public.organization_memberships from anon, authenticated;
revoke all on table public.transaction_pin_credentials from anon, authenticated;
revoke all on table public.vendor_provider_mappings from anon, authenticated;
revoke all on table public.vendor_provider_rules from anon, authenticated;
revoke all on table public.vendor_limits from anon, authenticated;
revoke all on table public.provider_quotes from anon, authenticated;
revoke all on table public.rate_bookings from anon, authenticated;
revoke all on table public.booking_events from anon, authenticated;
revoke all on table public.booking_reversals from anon, authenticated;
revoke all on table public.gold_ledger_entries from anon, authenticated;
revoke all on table public.payments from anon, authenticated;
revoke all on table public.cash_ledger_entries from anon, authenticated;
revoke all on table public.delivery_events from anon, authenticated;
revoke all on table public.portal_documents from anon, authenticated;
revoke all on table public.audit_log from anon, authenticated;
revoke all on table public.integration_inbox_events from anon, authenticated;
revoke all on table public.accounting_outbox from anon, authenticated;
revoke all on table public.notification_outbox from anon, authenticated;

grant select on table
  public.organizations,
  public.user_profiles,
  public.vendors,
  public.providers,
  public.portal_invitations,
  public.organization_memberships,
  public.vendor_provider_mappings,
  public.vendor_provider_rules,
  public.vendor_limits,
  public.provider_quotes,
  public.rate_bookings,
  public.booking_events,
  public.booking_reversals,
  public.gold_ledger_entries,
  public.payments,
  public.cash_ledger_entries,
  public.delivery_events,
  public.portal_documents,
  public.audit_log,
  public.integration_inbox_events,
  public.accounting_outbox,
  public.notification_outbox
to authenticated;

revoke all on public.vendor_provider_catalog from anon, authenticated;
revoke all on public.vendor_effective_limits from anon, authenticated;
revoke all on public.vendor_executable_quotes from anon, authenticated;
revoke all on public.vendor_rate_bookings from anon, authenticated;
revoke all on public.vendor_booking_timeline from anon, authenticated;
grant select on public.vendor_provider_catalog to authenticated;
grant select on public.vendor_effective_limits to authenticated;
grant select on public.vendor_executable_quotes to authenticated;
grant select on public.vendor_rate_bookings to authenticated;
grant select on public.vendor_booking_timeline to authenticated;

grant all on table
  public.organizations,
  public.user_profiles,
  public.vendors,
  public.providers,
  public.portal_invitations,
  public.organization_memberships,
  public.transaction_pin_credentials,
  public.vendor_provider_mappings,
  public.vendor_provider_rules,
  public.vendor_limits,
  public.provider_quotes,
  public.rate_bookings,
  public.booking_events,
  public.booking_reversals,
  public.gold_ledger_entries,
  public.payments,
  public.cash_ledger_entries,
  public.delivery_events,
  public.portal_documents,
  public.audit_log,
  public.integration_inbox_events,
  public.accounting_outbox,
  public.notification_outbox
to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ---------------------------------------------------------------------------
-- Private Supabase Storage bucket. Object bytes stay private; portal_documents
-- is the ownership/metadata authority. Uploads are non-upsert and capped at 10MB.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portal-private-documents',
  'portal-private-documents',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists portal_private_documents_read on storage.objects;
create policy portal_private_documents_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'portal-private-documents'
    and exists (
      select 1 from public.portal_documents d
      where d.storage_bucket = bucket_id
        and d.storage_path = name
        and d.status = 'ready'
        and (
          public.is_staff_member(d.organization_id)
          or public.is_vendor_member(d.organization_id, d.vendor_id)
        )
    )
  );

drop policy if exists portal_private_documents_insert on storage.objects;
create policy portal_private_documents_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'portal-private-documents'
    and owner_id = auth.uid()::text
    and exists (
      select 1 from public.portal_documents d
      where d.storage_bucket = bucket_id
        and d.storage_path = name
        and d.status = 'pending_upload'
        and d.uploaded_by = auth.uid()
        and (
          public.is_staff_member(d.organization_id)
          or public.is_vendor_member(d.organization_id, d.vendor_id)
        )
    )
  );

-- No authenticated UPDATE/DELETE policy is created. Verification promotes the
-- metadata row to ready through a server operation; object replacement is not
-- allowed. The service role handles retention and legal deletion workflows.
