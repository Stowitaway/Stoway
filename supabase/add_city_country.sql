-- Stoway is expanding beyond Lisbon to listings anywhere in Europe.
-- Adds the city/country fields needed to search and display listings by
-- city instead of relying on a fixed Lisbon neighbourhood list.

alter table public.listings
  add column if not exists city text,
  add column if not exists country text;

-- Every existing listing was created under the old Lisbon-only model.
update public.listings
  set city = 'Lisbon', country = 'Portugal'
  where city is null;

alter table public.listings
  alter column city set not null,
  alter column country set not null;
