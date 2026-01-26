-- Track in-progress generations for resume on refresh
alter table if exists public.generations
  add column if not exists status text default 'completed',
  add column if not exists error text,
  add column if not exists prediction_id text,
  add column if not exists poll_url text;

alter table if exists public.video_generations
  add column if not exists status text default 'completed',
  add column if not exists error text,
  add column if not exists prediction_id text,
  add column if not exists poll_url text;

