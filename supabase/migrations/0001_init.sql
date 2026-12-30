-- Members --------------------------------------------------------------------
-- Everything below belongs to the accounts that exist right now: the one shared login. An account made later, by
-- anyone, can log in but sees nothing. To let one in, run this in the SQL editor:
--   insert into members select id from auth.users where email = '...';

do $$
begin
  if not exists (select 1 from auth.users) then
    raise exception 'Create the shared login first: in Supabase open Authentication, Users, Add user. Then run this again.';
  end if;
end;
$$;

create table members (
  user_id uuid primary key references auth.users (id) on delete cascade
);
insert into members (user_id) select id from auth.users;

create schema private;
revoke all on schema private from public;

-- Runs with the owner's rights, because nobody else may read the list of members.
create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = (select auth.uid()));
$$;

-- Tables ---------------------------------------------------------------------

create table profiles (
  id text primary key check (id in ('oompa', 'loompa')),
  body_photo_path text,
  shape jsonb   -- the person's measurements in meters, for the 3D model; private, so they are never in the code
);
insert into profiles (id) values ('oompa'), ('loompa');

create table items (
  id uuid primary key default gen_random_uuid(),
  owner text not null references profiles (id),
  type text check (type in ('top', 'jumper', 'bottom', 'dress', 'jacket', 'shoes', 'bag', 'sunglasses',
                            'hat', 'jewellery', 'watch', 'belt', 'scarf', 'other')),
  color text check (color in ('black', 'white', 'grey', 'beige', 'brown', 'red', 'orange', 'yellow',
                              'green', 'blue', 'purple', 'pink', 'multicolor')),
  name text,
  brand text,
  note text,
  cut text check (cut in ('tight', 'baggy')),   -- null is the normal fit
  image_path text,
  thumb_path text,
  original_path text,
  width int,
  height int,
  crop jsonb,
  zip jsonb,
  adjust jsonb,
  fit jsonb,         -- how the garment lies in the photo, worked out from its outline
  clean boolean not null default false,   -- true for a picture that is already perfect, like a shop's
  alt_photo jsonb,   -- the photo not in use: a shop photo, or one of the person's own
  photo_is_shop boolean not null default false,   -- true while a shop photo is in use and alt_photo holds the person's own
  alt_is_own boolean not null default false,      -- true while both photos are the person's own
  back_photo jsonb,
  status text not null default 'incoming' check (status in ('incoming', 'ready', 'check')),
  check_reason text check (check_reason in ('waiting_label', 'unsure', 'no_transparency', 'empty_cutout', 'failed')),
  attempts int not null default 0,   -- how often a phone has started on this photo
  claim_id uuid,                     -- set while a phone works on the item; cleared when anyone changes it by hand
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (status <> 'ready' or (type is not null and color is not null and image_path is not null))
);

create table outfits (
  id uuid primary key default gen_random_uuid(),
  owner text not null references profiles (id),
  name text,
  note text,
  seasons text[] not null check (cardinality(seasons) >= 1 and seasons <@ array['summer', 'autumn', 'winter', 'spring']),
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table outfit_items (
  outfit_id uuid not null references outfits (id) on delete cascade,
  item_id uuid not null references items (id) on delete cascade,
  x real not null,
  y real not null,
  width real not null,
  rotation real not null default 0,
  z int not null,
  open real not null default 0 check (open between 0 and 1),
  primary key (outfit_id, item_id)
);
create index outfit_items_item on outfit_items (item_id);

create table calendar_entries (
  id uuid primary key default gen_random_uuid(),
  owner text not null references profiles (id),
  date date not null,
  outfit_id uuid references outfits (id) on delete set null,
  item_ids uuid[] not null   -- what was worn, kept even if the outfit changes later
);
create index calendar_entries_outfit on calendar_entries (outfit_id);
create index calendar_entries_day on calendar_entries (owner, date);

create table fittings (
  outfit_id uuid references outfits (id) on delete cascade,
  profile text references profiles (id),
  base text not null check (base in ('photo', 'mannequin')),
  layers jsonb not null,
  result_path text,
  primary key (outfit_id, profile)
);

-- Functions ------------------------------------------------------------------

-- Returns a new claim id, or null when the other phone is already working on the item.
create function claim_item(p_id uuid) returns uuid
language sql security invoker set search_path = public as $$
  update items set claimed_at = now(), claim_id = gen_random_uuid(),
    attempts = attempts + (status = 'incoming')::int
  where id = p_id
    and (status = 'incoming' or check_reason = 'waiting_label')
    and (claimed_at is null or claimed_at < now() - interval '2 minutes')
  returning claim_id;
$$;

create function save_outfit(p_outfit jsonb, p_layers jsonb, p_today date) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid := coalesce((p_outfit ->> 'id')::uuid, gen_random_uuid());
begin
  insert into outfits (id, owner, name, note, seasons, favorite)
  values (v_id, p_outfit ->> 'owner', p_outfit ->> 'name', p_outfit ->> 'note',
          array(select jsonb_array_elements_text(p_outfit -> 'seasons')),
          coalesce((p_outfit ->> 'favorite')::boolean, false))
  on conflict (id) do update set
    owner = excluded.owner, name = excluded.name, note = excluded.note,
    seasons = excluded.seasons, favorite = excluded.favorite;

  delete from outfit_items where outfit_id = v_id;
  insert into outfit_items (outfit_id, item_id, x, y, width, rotation, z, open)
  select v_id, l.item_id, l.x, l.y, l.width, l.rotation, l.z, l.open
  from jsonb_to_recordset(p_layers)
    as l (item_id uuid, x real, y real, width real, rotation real, z int, open real);

  update calendar_entries
  set item_ids = array(select item_id from outfit_items where outfit_id = v_id order by z)
  where outfit_id = v_id and date >= p_today;

  return v_id;
end;
$$;

-- An item's current photo, in the shape the app calls a Photo.
create function photo_of(i items) returns jsonb
language sql immutable set search_path = public as $$
  select case when i.image_path is null then null else jsonb_build_object(
    'imagePath', i.image_path, 'thumbPath', i.thumb_path, 'originalPath', i.original_path,
    'width', i.width, 'height', i.height, 'crop', i.crop, 'zip', i.zip, 'adjust', i.adjust, 'fit', i.fit, 'clean', i.clean) end;
$$;

create function use_photo(p_item uuid, p_photo jsonb) returns void
language sql security invoker set search_path = public as $$
  update items set
    image_path = p_photo ->> 'imagePath', thumb_path = p_photo ->> 'thumbPath',
    original_path = p_photo ->> 'originalPath',
    width = (p_photo ->> 'width')::int, height = (p_photo ->> 'height')::int,
    crop = nullif(p_photo -> 'crop', 'null'), zip = nullif(p_photo -> 'zip', 'null'),
    adjust = nullif(p_photo -> 'adjust', 'null'), fit = nullif(p_photo -> 'fit', 'null'),
    clean = coalesce((p_photo ->> 'clean')::boolean, false)
  where id = p_item;
$$;

create function switch_photo(p_item uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_item items;
begin
  select * into strict v_item from items where id = p_item for update;
  if v_item.alt_photo is null then raise exception 'This item has only one photo'; end if;
  perform use_photo(p_item, v_item.alt_photo);
  update items set alt_photo = photo_of(v_item),
    photo_is_shop = not v_item.photo_is_shop and not v_item.alt_is_own where id = p_item;
end;
$$;

-- Turns the upload p_from into the front ('main') or back photo of p_item. The person's own front photo is
-- always kept; of two own photos, that is the one in use. Returns the photo that is no longer used by anything, so its files can be removed.
create function replace_photo(p_item uuid, p_from uuid, p_slot text) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  v_item items;
  v_from items;
  v_dropped jsonb;
begin
  if p_item = p_from then raise exception 'Choose a different photo'; end if;
  if p_slot not in ('main', 'back') then raise exception 'Unknown photo slot'; end if;
  select * into strict v_item from items where id = p_item for update;
  select * into strict v_from from items where id = p_from for update;
  if v_from.image_path is null then raise exception 'That photo is not ready yet'; end if;
  if exists (select 1 from outfit_items where item_id = p_from)
     or exists (select 1 from calendar_entries where p_from = any (item_ids)) then
    raise exception 'That photo belongs to an item used in an outfit';
  end if;

  if p_slot = 'back' then
    v_dropped := v_item.back_photo;
    update items set back_photo = photo_of(v_from) where id = p_item;
  else
    v_dropped := case when v_item.photo_is_shop then photo_of(v_item) else v_item.alt_photo end;
    perform use_photo(p_item, photo_of(v_from));
    update items set photo_is_shop = true, alt_is_own = false,
      alt_photo = case when v_item.photo_is_shop then v_item.alt_photo else photo_of(v_item) end
    where id = p_item;
  end if;
  delete from items where id = p_from;
  return v_dropped;
end;
$$;

-- For the backup job only. Removes those of the given outfits that have no clothes left at this moment, and says which.
-- Locking them first makes it wait for someone who is just saving one, and then see what they saved.
create function delete_emptied_outfits(p_ids uuid[]) returns setof uuid
language plpgsql security invoker set search_path = public as $$
begin
  perform 1 from outfits where id = any (p_ids) for update;
  return query delete from outfits o
    where o.id = any (p_ids) and not exists (select 1 from outfit_items where outfit_id = o.id)
    returning o.id;
end;
$$;

-- Access: only members, never the public key on its own ------------------------

alter table members enable row level security;   -- and no policy, so nobody gets in through the API
alter table profiles enable row level security;
alter table items enable row level security;
alter table outfits enable row level security;
alter table outfit_items enable row level security;
alter table calendar_entries enable row level security;
alter table fittings enable row level security;

create policy "members" on profiles for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "members" on items for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "members" on outfits for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "members" on outfit_items for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "members" on calendar_entries for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "members" on fittings for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));

-- Supabase hands out rights on every new table by itself, so take them all back before granting.
revoke all on members, profiles, items, outfits, outfit_items, calendar_entries, fittings
  from public, anon, authenticated, service_role;
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on profiles, items, outfits, outfit_items, calendar_entries, fittings
  to authenticated, service_role;

grant usage on schema private to authenticated;
revoke execute on function private.is_member() from public, anon, service_role;
grant execute on function private.is_member() to authenticated;

revoke execute on function claim_item(uuid), save_outfit(jsonb, jsonb, date), photo_of(items),
  use_photo(uuid, jsonb), switch_photo(uuid), replace_photo(uuid, uuid, text) from public, anon;
grant execute on function claim_item(uuid), save_outfit(jsonb, jsonb, date), photo_of(items),
  use_photo(uuid, jsonb), switch_photo(uuid), replace_photo(uuid, uuid, text) to authenticated, service_role;

revoke execute on function delete_emptied_outfits(uuid[]) from public, anon, authenticated;
grant execute on function delete_emptied_outfits(uuid[]) to service_role;

insert into storage.buckets (id, name, public, file_size_limit) values ('wardrobe', 'wardrobe', false, 20971520);
create policy "wardrobe members" on storage.objects for all to authenticated
  using (bucket_id = 'wardrobe' and (select private.is_member()))
  with check (bucket_id = 'wardrobe' and (select private.is_member()));
