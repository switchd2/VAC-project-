-- DigestPDF Portal: Supabase database schema & Storage bucket setup
-- Safe to run via `npx supabase db push` or in the Supabase SQL Editor.

create extension if not exists pgcrypto;

-- 1. Main table storing validated PdfSummary reports
create table if not exists public.pdf_summaries (
  id uuid primary key default gen_random_uuid(),
  pdf_filename text not null,
  pdf_size_bytes integer not null default 0 check (pdf_size_bytes >= 0),
  storage_path text,
  total_pages integer not null default 0 check (total_pages >= 0),
  style text not null default 'brief' check (style in ('brief', 'detailed', 'bullets')),
  focus text not null default '',
  mode text not null default 'direct',
  backend text not null default 'gemini',
  model text not null default 'gemini-helium',
  status text not null check (status in ('OK', 'PARTIAL', 'INSUFFICIENT_EVIDENCE')),
  confidence text not null check (confidence in ('low', 'medium', 'high')),
  title text not null,
  tldr text not null,
  summary_json jsonb not null,
  warnings jsonb not null default '[]'::jsonb,
  markdown_report text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_pdf_summaries_created_at
  on public.pdf_summaries (created_at desc);

create index if not exists idx_pdf_summaries_status
  on public.pdf_summaries (status);

alter table public.pdf_summaries enable row level security;

-- MVP single-workspace portal policies (works immediately with the publishable key).
-- For multi-user production deployments, add a `user_id uuid references auth.users(id)`
-- column and replace these policies with `auth.uid() = user_id` checks.
drop policy if exists "digestpdf_select_summaries" on public.pdf_summaries;
create policy "digestpdf_select_summaries"
  on public.pdf_summaries
  for select
  to anon, authenticated
  using (true);

drop policy if exists "digestpdf_insert_summaries" on public.pdf_summaries;
create policy "digestpdf_insert_summaries"
  on public.pdf_summaries
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "digestpdf_delete_summaries" on public.pdf_summaries;
create policy "digestpdf_delete_summaries"
  on public.pdf_summaries
  for delete
  to anon, authenticated
  using (true);

-- 2. Storage bucket for original PDFs (never overwritten; capped at 20 MB, PDF only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'digestpdf-files',
  'digestpdf-files',
  false,
  20971520,
  array['application/pdf']
)
on conflict (id) do update
set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "digestpdf_storage_select" on storage.objects;
create policy "digestpdf_storage_select"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'digestpdf-files');

drop policy if exists "digestpdf_storage_insert" on storage.objects;
create policy "digestpdf_storage_insert"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'digestpdf-files');

drop policy if exists "digestpdf_storage_delete" on storage.objects;
create policy "digestpdf_storage_delete"
  on storage.objects
  for delete
  to anon, authenticated
  using (bucket_id = 'digestpdf-files');

