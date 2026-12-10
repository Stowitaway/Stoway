-- Stoway: email renters a reminder to extend their booking on Stoway, 7 days
-- before it ends (one of the measures against bypassing the platform).
-- Run once in the Supabase SQL Editor, AFTER booking_requests.sql.
--
-- Optional. The website already shows the same reminder to renters on the
-- home page and in "My bookings"; this adds an email on top.
--
-- Needs:
--   * The Resend API key in the Vault as 'resend_api_key' (already set up
--     for report emails, see legal_features.sql).
--   * stoway.net verified as a sending domain in Resend (Resend > Domains).
--     Without it, Resend only delivers to your own address, not to renters.
-- Until both are in place this does nothing (no errors, no emails).

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.send_extension_reminders()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  api_key text;
  r record;
begin
  select decrypted_secret into api_key
  from vault.decrypted_secrets
  where name = 'resend_api_key'
  limit 1;
  if api_key is null then
    return;
  end if;

  for r in
    select b.id, b.listing_title, b.end_date, u.email
    from public.bookings b
    join auth.users u on u.id = b.guest_id
    where b.status = 'accepted'
      and b.reminder_sent_at is null
      and b.end_date between current_date and current_date + 7
      -- skip bookings the renter has already asked to extend
      and not exists (
        select 1 from public.bookings n
        where n.extends_booking_id = b.id and n.status in ('pending', 'accepted')
      )
  loop
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || api_key
      ),
      body := jsonb_build_object(
        'from', 'Stoway <reminders@stoway.net>',
        'to', jsonb_build_array(r.email),
        'subject', 'Your Stoway booking ends on ' || to_char(r.end_date, 'DD Mon YYYY'),
        'text',
          'Hello,' || chr(10) || chr(10) ||
          'Your booking for "' || coalesce(r.listing_title, 'your storage space') || '" ends on ' ||
          to_char(r.end_date, 'DD Mon YYYY') || '.' || chr(10) || chr(10) ||
          'Need the space for longer? Extend your booking on Stoway, so it stays covered by our terms:' || chr(10) ||
          'https://stoway.net/bookings' || chr(10) || chr(10) ||
          'The Stoway team'
      )
    );
    update public.bookings set reminder_sent_at = now() where id = r.id;
  end loop;
end;
$$;

revoke all on function public.send_extension_reminders() from public, anon, authenticated;

-- Every day at 08:00 UTC.
select cron.unschedule('stoway-extension-reminders')
  where exists (select 1 from cron.job where jobname = 'stoway-extension-reminders');
select cron.schedule('stoway-extension-reminders', '0 8 * * *', 'select public.send_extension_reminders()');
