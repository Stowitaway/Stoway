-- Stoway: booking requests (no payment yet), private exact addresses, and
-- chat only after a booking. Run once in the Supabase dashboard:
-- SQL Editor > New query > paste all of this > Run.
--
-- How it works:
--   1. A renter sends a booking request for some dates (status 'pending').
--   2. The host accepts or declines it in the Stowkeeper dashboard.
--   3. Once accepted, the renter sees the exact address and the host's real
--      name, both see each other's real names, and a chat opens between them.
-- Before that, nobody sees real names or the exact address, and no chat can
-- be started. Card payments (Stripe) will later plug into step 2.
--
-- Safe to run more than once.

-- 1. Bookings --------------------------------------------------------------
-- Same definition as in payments_schema.sql; skipped if it already exists.
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  host_id uuid not null references auth.users(id) on delete cascade,
  guest_id uuid not null references auth.users(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  daily_price numeric not null,
  late_fee_per_day numeric,
  total_amount numeric not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'expired', 'completed', 'cancelled')),
  stripe_payment_intent_id text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

alter table public.bookings
  add column if not exists listing_title text,
  add column if not exists guest_name text,   -- filled in only once accepted
  add column if not exists host_name text,    -- filled in only once accepted
  add column if not exists extends_booking_id uuid references public.bookings(id) on delete set null,
  add column if not exists reminder_sent_at timestamptz;

alter table public.bookings enable row level security;

drop policy if exists "Participants can view their bookings" on public.bookings;
create policy "Participants can view their bookings"
  on public.bookings for select
  to authenticated
  using (auth.uid() = host_id or auth.uid() = guest_id);

-- Nobody writes to bookings directly: only through the functions below.

-- 2. Exact addresses, private ----------------------------------------------
-- Visible to the host, and to renters whose booking the host accepted.
create table if not exists public.listing_addresses (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  address text not null check (char_length(address) between 3 and 300),
  updated_at timestamptz not null default now()
);

alter table public.listing_addresses enable row level security;

drop policy if exists "Hosts manage their own addresses" on public.listing_addresses;
create policy "Hosts manage their own addresses"
  on public.listing_addresses for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (
    auth.uid() = owner_id
    and exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid())
  );

drop policy if exists "Renters with an accepted booking see the address" on public.listing_addresses;
create policy "Renters with an accepted booking see the address"
  on public.listing_addresses for select
  to authenticated
  using (
    exists (
      select 1 from public.bookings b
      where b.listing_id = listing_addresses.listing_id
        and b.guest_id = auth.uid()
        and b.status in ('accepted', 'completed')
    )
  );

-- 3. Request a booking (renter) -------------------------------------------
-- The price comes from the listing, never from the browser. Monthly price,
-- charged pro rata per day (30-day month).
create or replace function public.request_booking(
  p_listing_id uuid,
  p_start date,
  p_end date,
  p_extends uuid default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.listings;
  b public.bookings;
begin
  if auth.uid() is null then
    raise exception 'Please log in first.';
  end if;

  select * into l from public.listings where id = p_listing_id;
  if not found then
    raise exception 'This listing no longer exists.';
  end if;
  if l.owner_id = auth.uid() then
    raise exception 'You cannot book your own space.';
  end if;
  if p_start is null or p_end is null or p_end <= p_start then
    raise exception 'The end date must be after the start date.';
  end if;
  if p_start < current_date then
    raise exception 'The start date cannot be in the past.';
  end if;
  if p_end > p_start + 731 then
    raise exception 'A booking can last at most two years.';
  end if;
  if exists (
    select 1 from public.bookings
    where listing_id = p_listing_id and guest_id = auth.uid() and status = 'pending'
  ) then
    raise exception 'You already have a request waiting for this space.';
  end if;
  if exists (
    select 1 from public.bookings
    where listing_id = p_listing_id
      and status = 'accepted'
      and daterange(start_date, end_date) && daterange(p_start, p_end)
  ) then
    raise exception 'This space is already booked for some of these dates.';
  end if;
  if p_extends is not null and not exists (
    select 1 from public.bookings
    where id = p_extends and guest_id = auth.uid() and listing_id = p_listing_id and status = 'accepted'
  ) then
    raise exception 'This booking cannot be extended.';
  end if;

  insert into public.bookings (
    listing_id, host_id, guest_id, start_date, end_date,
    daily_price, total_amount, status, listing_title, extends_booking_id
  )
  values (
    l.id, l.owner_id, auth.uid(), p_start, p_end,
    round(l.price / 30.0, 2), round(l.price * (p_end - p_start) / 30.0, 2),
    'pending',
    -- title is jsonb: either a plain string or {"en": ..., "de": ...}
    coalesce(l.title->>'en', l.title #>> '{}'),
    p_extends
  )
  returning * into b;

  return b;
end;
$$;

-- 4. Accept or decline (host) ---------------------------------------------
-- Accepting shares both real names and opens the chat.
create or replace function public.respond_to_booking(p_booking_id uuid, p_accept boolean)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  host_full text;
  guest_full text;
begin
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or b.host_id is distinct from auth.uid() then
    raise exception 'Booking not found.';
  end if;
  if b.status <> 'pending' then
    raise exception 'This request has already been answered.';
  end if;

  if not p_accept then
    update public.bookings
      set status = 'rejected', decided_at = now()
      where id = b.id
      returning * into b;
    return b;
  end if;

  if exists (
    select 1 from public.bookings
    where listing_id = b.listing_id
      and status = 'accepted'
      and id <> b.id
      and daterange(start_date, end_date) && daterange(b.start_date, b.end_date)
  ) then
    raise exception 'You have already accepted another booking for some of these dates.';
  end if;

  select coalesce(nullif(raw_user_meta_data->>'full_name', ''), email) into host_full
    from auth.users where id = b.host_id;
  select coalesce(nullif(raw_user_meta_data->>'full_name', ''), email) into guest_full
    from auth.users where id = b.guest_id;

  update public.bookings
    set status = 'accepted', decided_at = now(), host_name = host_full, guest_name = guest_full
    where id = b.id
    returning * into b;

  insert into public.conversations (listing_id, listing_title, host_id, host_name, guest_id, guest_name)
  values (b.listing_id, b.listing_title, b.host_id, host_full, b.guest_id, guest_full)
  on conflict (listing_id, guest_id)
    do update set host_name = excluded.host_name, guest_name = excluded.guest_name;

  return b;
end;
$$;

-- 5. Withdraw a request that's still pending (renter) ----------------------
create or replace function public.cancel_booking_request(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  update public.bookings
    set status = 'cancelled', decided_at = now()
    where id = p_booking_id and guest_id = auth.uid() and status = 'pending'
    returning * into b;
  if not found then
    raise exception 'This request can no longer be withdrawn.';
  end if;
  return b;
end;
$$;

revoke all on function public.request_booking(uuid, date, date, uuid) from public, anon;
revoke all on function public.respond_to_booking(uuid, boolean) from public, anon;
revoke all on function public.cancel_booking_request(uuid) from public, anon;
grant execute on function public.request_booking(uuid, date, date, uuid) to authenticated;
grant execute on function public.respond_to_booking(uuid, boolean) to authenticated;
grant execute on function public.cancel_booking_request(uuid) to authenticated;

-- 6. Chat only after a booking ---------------------------------------------
-- Conversations are now only created by respond_to_booking when a host
-- accepts. Messages can only be sent where there is an accepted booking.
-- Older conversations stay readable but can't receive new messages.
drop policy if exists "Guests can start a conversation" on public.conversations;

drop policy if exists "Participants can send messages" on public.messages;
create policy "Participants can send messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1
      from public.conversations c
      join public.bookings b
        on b.listing_id = c.listing_id and b.host_id = c.host_id and b.guest_id = c.guest_id
      where c.id = conversation_id
        and (c.host_id = auth.uid() or c.guest_id = auth.uid())
        and b.status in ('accepted', 'completed')
    )
  );

-- 7. Remove real names from public listings --------------------------------
-- Listings are readable by anyone, so the host's name must not be stored
-- there. New listings store a random display name instead.
update public.listings set host_name = 'Stowkeeper'
  where host_name is distinct from 'Stowkeeper';
