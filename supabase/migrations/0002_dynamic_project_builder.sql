-- SURASA CREATIVE OS — Dynamic Project Builder & Product Information Library
-- Catalogue source: Surasa Lanka Product Catalogue - Sales Rep - Reference Edition.
-- Product names, pack variants and short descriptions are catalogue-derived; regulated label facts are deliberately not inferred.

alter table public.projects
  add column if not exists project_type text not null default 'general',
  add column if not exists project_subtype text not null default '',
  add column if not exists scope_type text not null default 'single_project',
  add column if not exists objective text not null default '',
  add column if not exists target_audience text not null default '',
  add column if not exists creative_direction text not null default '',
  add column if not exists deliverables jsonb not null default '[]'::jsonb,
  add column if not exists information_needed jsonb not null default '[]'::jsonb,
  add column if not exists project_details jsonb not null default '{}'::jsonb;

create table if not exists public.product_catalog (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  name text not null,
  category text not null check (category in ('Bottled Drinks','Frozen Foods','Chilled Desserts','Other')),
  subcategory text not null default '',
  description text not null default '',
  catalogue_page integer,
  source_label text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.product_catalog(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade,
  pack_label text not null,
  pack_size text not null default '',
  pack_count text,
  packaging text,
  cap text,
  catalogue_page integer,
  pack_photo_status text not null default 'needs_review' check (pack_photo_status in ('shown_in_catalogue','pending','needs_review')),
  created_at timestamptz not null default timezone('utc', now()),
  unique(product_id, pack_label)
);

create table if not exists public.product_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  product_id uuid not null references public.product_catalog(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  fact_key text not null,
  fact_value text not null default '',
  verification_status text not null default 'needs_verification'
    check (verification_status in ('missing','supplied','needs_verification','verified','rejected')),
  source_reference text not null default '',
  verified_by text,
  verified_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique(user_id, project_id, product_id, variant_id, fact_key)
);

create table if not exists public.project_product_variants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  product_id uuid not null references public.product_catalog(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  unique(project_id, variant_id)
);

create index if not exists product_catalog_category_idx on public.product_catalog(category, name);
create index if not exists product_variants_product_idx on public.product_variants(product_id);
create index if not exists product_facts_user_product_idx on public.product_facts(user_id, product_id, variant_id);
create index if not exists product_facts_project_idx on public.product_facts(user_id, project_id);
create index if not exists project_product_variants_project_idx on public.project_product_variants(user_id, project_id);

alter table public.product_catalog enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_facts enable row level security;
alter table public.project_product_variants enable row level security;

create policy 'authenticated users can read shared and own products' on public.product_catalog
  for select to authenticated using (owner_id is null or owner_id = auth.uid());
create policy 'users manage their own products' on public.product_catalog
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy 'authenticated users can read shared and own variants' on public.product_variants
  for select to authenticated using (
    owner_id is null or owner_id = auth.uid()
  );
create policy 'users manage their own variants' on public.product_variants
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy 'users manage their own product facts' on public.product_facts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy 'users manage their own project product variants' on public.project_product_variants
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

insert into public.product_catalog (id,name,category,subcategory,description,catalogue_page,source_label) values
('10000000-0000-4000-8000-000000000001', 'Passion Juice', 'Bottled Drinks', 'Tropical Fruit Drinks', 'A bright, tangy fruit drink with the taste of passion fruit.', 3, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000002', 'Mix Fruit Juice', 'Bottled Drinks', 'Tropical Fruit Drinks', 'A mixed fruit drink with a sweet, fruity finish.', 3, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000003', 'Orange Juice', 'Bottled Drinks', 'Citrus Drinks', 'An orange drink with a bright citrus taste.', 4, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000004', 'Lemon Juice', 'Bottled Drinks', 'Citrus Drinks', 'A light lemon drink with a tangy citrus finish.', 4, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000005', 'Strawberry Drinking Yoghurt', 'Bottled Drinks', 'Drinking Yoghurt', 'Smooth drinking yoghurt with a sweet strawberry flavour.', 5, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000006', 'Vanilla Drinking Yoghurt', 'Bottled Drinks', 'Drinking Yoghurt', 'Smooth drinking yoghurt with a mellow vanilla finish.', 5, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000007', 'Kottu Rotti', 'Frozen Foods', 'Kottu & Paratha', 'Chopped rotti for preparing Sri Lankan kottu.', 7, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000008', 'Butter Cut Kottu Rotti', 'Frozen Foods', 'Kottu & Paratha', 'Cut rotti for pan-tossed kottu with your choice of additions.', 7, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000009', 'Roasted Plain Paratha', 'Frozen Foods', 'Kottu & Paratha', 'Roasted plain flatbread for meals and wraps.', 8, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000010', 'Vegetable Samosa', 'Frozen Foods', 'Vegetable Short Eats', 'Triangular pastry filled with a savoury vegetable mixture.', 9, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000011', 'Vegetable Roti', 'Frozen Foods', 'Vegetable Short Eats', 'Folded roti with a savoury vegetable filling.', 9, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000012', 'Fish Chinese Rolls', 'Frozen Foods', 'Rolls & Pizza Bread', 'A Sri Lankan short eat with a breaded exterior and fish filling.', 10, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000013', 'Pizza Bread with Mix Herb', 'Frozen Foods', 'Rolls & Pizza Bread', 'Pizza bases with mixed herbs and room for your own toppings.', 10, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000014', 'Samosa Sheets', 'Frozen Foods', 'Samosa Sheets', 'Pastry sheets for folding around a savoury filling.', 11, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000015', 'Egg Roll & Samosa Sheets', 'Frozen Foods', 'Samosa Sheets', 'Sheets for preparing egg rolls or samosas.', 11, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000016', 'Pearly Feeds Roll Sheets', 'Frozen Foods', 'Roll Sheets', 'Sheets for wrapping a choice of savoury fillings.', 12, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000017', 'Roll Sheets', 'Frozen Foods', 'Roll Sheets', 'Roll sheets in a smaller pack, suited to home preparation and smaller batches.', 12, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000018', 'Tortilla Sheets (White Flour)', 'Frozen Foods', 'Wraps & Egg Roti', 'Tortilla sheets for vegetables, meat or other fillings.', 13, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000019', 'Egg Roti Sheets', 'Frozen Foods', 'Wraps & Egg Roti', 'Sheets for serving plain or folded around a savoury filling.', 13, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000020', 'Puff Pastry Sheets', 'Frozen Foods', 'Pastry Sheets', 'Puff pastry sheets for turnovers, pies and other bakes.', 14, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000021', 'Patties Sheets', 'Frozen Foods', 'Pastry Sheets', 'Pastry sheets for filling and folding into half-moon patties.', 14, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000022', 'Cream Caramel', 'Chilled Desserts', 'Caramel Desserts', 'A smooth caramel dessert with a caramel topping.', 16, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000023', 'Caramel Pudding', 'Chilled Desserts', 'Caramel Desserts & Puddings', 'A soft caramel pudding to enjoy chilled.', 16, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000024', 'Jelly Pudding', 'Chilled Desserts', 'Puddings', 'A colourful jelly dessert to enjoy chilled.', 17, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000025', 'Watalappam', 'Chilled Desserts', 'Watalappam', 'Traditional Sri Lankan watalappam in individual, sharing and foil-tray packs.', 18, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000026', 'Jelly Yoghurt', 'Chilled Desserts', 'Yoghurt & Kiri Pani', 'Creamy yoghurt paired with a colourful layer of jelly.', 21, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition'),
('10000000-0000-4000-8000-000000000027', 'Kiri Pani', 'Chilled Desserts', 'Yoghurt & Kiri Pani', 'A sweet, chilled dessert inspired by a familiar Sri Lankan pairing.', 21, 'Surasa Lanka Product Catalogue - Sales Rep - Reference Edition')
on conflict (id) do nothing;

insert into public.product_variants (id,product_id,pack_label,pack_size,pack_count,packaging,catalogue_page,pack_photo_status) values
('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '200 mL', '200 mL', null, null, 3, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', '200 mL', '200 mL', null, null, 3, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', '200 mL · Red cap', '200 mL', null, 'Red cap', 4, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', '200 mL · White cap', '200 mL', null, 'White cap', 4, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000005', '200 mL', '200 mL', null, null, 5, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000006', '200 mL', '200 mL', null, null, 5, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000007', '500 g', '500 g', null, null, 7, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000007', '5 kg', '5 kg', null, null, 8, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000008', '1 kg', '1 kg', null, null, 7, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000009', '500 g / 6 pcs', '500 g', '6 pcs', null, 8, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000010', '276 g / 6 pcs', '276 g', '6 pcs', null, 9, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000011', '470 g / 6 pcs', '470 g', '6 pcs', null, 9, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000012', '400 g / 6 pcs', '400 g', '6 pcs', null, 10, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000013', '200 g / 4 pcs', '200 g', '4 pcs', null, 10, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000014', '1 kg / 50 sheets', '1 kg', '50 sheets', null, 11, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000015', '435 g / 20 pcs', '435 g', '20 pcs', null, 11, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-000000000016', '1 kg / 45 pcs', '1 kg', '45 pcs', null, 12, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000018', '10000000-0000-4000-8000-000000000017', '380 g / 20 pcs', '380 g', '20 pcs', null, 12, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000019', '10000000-0000-4000-8000-000000000018', '960 g / 12 sheets', '960 g', '12 sheets', null, 13, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000019', '760 g / 22 pcs', '760 g', '22 pcs', null, 13, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000021', '10000000-0000-4000-8000-000000000020', '3.5 kg / 66 pcs', '3.5 kg', '66 pcs', null, 14, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000022', '10000000-0000-4000-8000-000000000021', '2.7 kg / 72 pcs', '2.7 kg', '72 pcs', null, 14, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000023', '10000000-0000-4000-8000-000000000022', '80 g', '80 g', null, null, 16, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000024', '10000000-0000-4000-8000-000000000023', '200 g', '200 g', null, null, 16, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000025', '10000000-0000-4000-8000-000000000023', '500 g', '500 g', null, null, 17, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000026', '10000000-0000-4000-8000-000000000024', '80 g', '80 g', null, null, 17, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000027', '10000000-0000-4000-8000-000000000025', '80 g / Small cup', '80 g', null, 'Small cup', 18, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000028', '10000000-0000-4000-8000-000000000025', '200 g', '200 g', null, null, 18, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000029', '10000000-0000-4000-8000-000000000025', '500 g', '500 g', null, null, 19, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000030', '10000000-0000-4000-8000-000000000025', '1 kg / Foil tray', '1 kg', null, 'Foil tray', 19, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000031', '10000000-0000-4000-8000-000000000025', '2 kg / Foil tray', '2 kg', null, 'Foil tray', 20, 'pending'),
('20000000-0000-4000-8000-000000000032', '10000000-0000-4000-8000-000000000025', '4 kg / Foil tray', '4 kg', null, 'Foil tray', 20, 'pending'),
('20000000-0000-4000-8000-000000000033', '10000000-0000-4000-8000-000000000026', '80 g', '80 g', null, null, 21, 'shown_in_catalogue'),
('20000000-0000-4000-8000-000000000034', '10000000-0000-4000-8000-000000000027', '160 mL', '160 mL', null, null, 21, 'shown_in_catalogue')
on conflict (id) do nothing;
