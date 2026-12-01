-- GUNPLA HUB database schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(), name text not null unique, slug text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(), name text not null unique, slug text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique,
  description text, price numeric(12,0) not null check(price >= 0), sale_price numeric(12,0) check(sale_price is null or sale_price >= 0),
  stock integer not null default 0 check(stock >= 0), category_id uuid references public.categories(id) on delete set null,
  image_url text, is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.product_tags (
  product_id uuid not null references public.products(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  primary key(product_id,tag_id)
);
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  image_url text not null, sort_order integer not null default 0, created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.tags enable row level security;
alter table public.products enable row level security;
alter table public.product_tags enable row level security;
alter table public.product_images enable row level security;

-- Customers can read active catalog. Admins can manage catalog.
drop policy if exists "public read active products" on public.products;
create policy "public read active products" on public.products for select using (is_active=true or public.is_admin());
drop policy if exists "admin manage products" on public.products;
create policy "admin manage products" on public.products for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "public read tags" on public.tags;
create policy "public read tags" on public.tags for select using (true);
drop policy if exists "admin manage tags" on public.tags;
create policy "admin manage tags" on public.tags for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "public read categories" on public.categories;
create policy "public read categories" on public.categories for select using (true);
drop policy if exists "admin manage categories" on public.categories;
create policy "admin manage categories" on public.categories for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "public read product tags" on public.product_tags;
create policy "public read product tags" on public.product_tags for select using (exists(select 1 from public.products p where p.id=product_id and p.is_active=true) or public.is_admin());
drop policy if exists "admin manage product tags" on public.product_tags;
create policy "admin manage product tags" on public.product_tags for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "public read product images" on public.product_images;
create policy "public read product images" on public.product_images for select using (exists(select 1 from public.products p where p.id=product_id and p.is_active=true) or public.is_admin());
drop policy if exists "admin manage product images" on public.product_images;
create policy "admin manage product images" on public.product_images for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "read own profile or admin" on public.profiles;
create policy "read own profile or admin" on public.profiles for select using (id=auth.uid() or public.is_admin());
drop policy if exists "admin update profiles" on public.profiles;
create policy "admin update profiles" on public.profiles for update using (public.is_admin()) with check (public.is_admin());

-- Create public image bucket. Product images are publicly viewable; uploads/deletes require admin.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
drop policy if exists "public view product images" on storage.objects;
create policy "public view product images" on storage.objects for select using(bucket_id='product-images');
drop policy if exists "admin upload product images" on storage.objects;
create policy "admin upload product images" on storage.objects for insert to authenticated with check(bucket_id='product-images' and public.is_admin());
drop policy if exists "admin update product images" on storage.objects;
create policy "admin update product images" on storage.objects for update to authenticated using(bucket_id='product-images' and public.is_admin()) with check(bucket_id='product-images' and public.is_admin());
drop policy if exists "admin delete product images" on storage.objects;
create policy "admin delete product images" on storage.objects for delete to authenticated using(bucket_id='product-images' and public.is_admin());

-- IMPORTANT: after creating your first Auth user, promote that user manually:
-- update public.profiles set role='admin' where id='AUTH_USER_UUID';
-- A profile row can be created manually after signup:
-- insert into public.profiles(id,full_name,role) values('AUTH_USER_UUID','Store Admin','admin');
