-- Allow NULL for image_url during generating phase
ALTER TABLE public.generations ALTER COLUMN image_url DROP NOT NULL;
ALTER TABLE public.generations ALTER COLUMN storage_path DROP NOT NULL;

