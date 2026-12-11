-- Verify recovery e-mail before a public signup can create an account.
create table if not exists public.signup_email_otps (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  verification_token_hash text,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  verified_at timestamptz,
  used boolean not null default false,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists signup_email_otps_email_at on public.signup_email_otps (email, created_at desc);
create index if not exists signup_email_otps_ip_at on public.signup_email_otps (ip, created_at desc);
alter table public.signup_email_otps enable row level security;
revoke all on public.signup_email_otps from public, anon, authenticated;
grant all on public.signup_email_otps to service_role;
