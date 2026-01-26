-- Store thumbnail assets for faster gallery loading
alter table if exists public.generations
  add column if not exists thumbnail_url text,
  add column if not exists thumbnail_path text;

