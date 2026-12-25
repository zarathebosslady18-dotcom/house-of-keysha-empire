-- STAGING DESIGN ONLY. Not executed against Supabase or any production database.
-- Replace UUID defaults and policy details after the authoritative project is verified.

create table if not exists service_catalogue (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  description text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'APPROVED', 'RETIRED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'canonical_site',
  enquiry_type text not null,
  message text not null,
  status text not null default 'NEW' check (status in ('NEW', 'SCREENING', 'APPROVED', 'OFFER_SENT', 'CLOSED')),
  assigned_provider_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists lead_events (
  id bigint generated always as identity primary key,
  lead_id uuid not null references leads(id) on delete cascade,
  event_type text not null,
  actor_type text not null,
  actor_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists lead_events_lead_id_idx on lead_events (lead_id, created_at desc);
create index if not exists leads_status_created_at_idx on leads (status, created_at desc);
