-- Create collections table for favorites lists
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) not null,
  name text not null,
  description text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

-- Create junction table for collection items
create table public.collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid references public.collections(id) on delete cascade not null,
  generation_id uuid not null, -- References either generations.id or video_generations.id
  generation_type text not null check (generation_type in ('image', 'video')),
  sort_order integer not null default 0,
  added_at timestamp with time zone default now() not null,
  unique(collection_id, generation_id, generation_type)
);

-- RLS Policies for collections
alter table public.collections enable row level security;

create policy "Users can view their own collections." on public.collections
  for select using (auth.uid() = user_id);

create policy "Users can create their own collections." on public.collections
  for insert with check (auth.uid() = user_id);

create policy "Users can update their own collections." on public.collections
  for update using (auth.uid() = user_id);

create policy "Users can delete their own collections." on public.collections
  for delete using (auth.uid() = user_id);

-- RLS Policies for collection_items
alter table public.collection_items enable row level security;

create policy "Users can view items in their own collections." on public.collection_items
  for select using (
    exists (
      select 1 from public.collections
      where collections.id = collection_items.collection_id
      and collections.user_id = auth.uid()
    )
  );

create policy "Users can add items to their own collections." on public.collection_items
  for insert with check (
    exists (
      select 1 from public.collections
      where collections.id = collection_items.collection_id
      and collections.user_id = auth.uid()
    )
  );

create policy "Users can remove items from their own collections." on public.collection_items
  for delete using (
    exists (
      select 1 from public.collections
      where collections.id = collection_items.collection_id
      and collections.user_id = auth.uid()
    )
  );

create policy "Users can update items in their own collections." on public.collection_items
  for update using (
    exists (
      select 1 from public.collections
      where collections.id = collection_items.collection_id
      and collections.user_id = auth.uid()
    )
  );

-- Create indexes for better performance
create index collection_items_collection_id_idx on public.collection_items(collection_id);
create index collection_items_generation_id_idx on public.collection_items(generation_id);
create index collections_user_id_idx on public.collections(user_id);

