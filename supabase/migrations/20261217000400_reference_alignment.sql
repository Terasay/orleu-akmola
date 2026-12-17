-- Allow submitting the quick registration form without a mandatory organization field while keeping consent, phone, email, honeypot, and rate limits enforced in PostgreSQL.
create or replace function public.submit_application(
  p_course uuid,
  p_first text,
  p_last text,
  p_phone text,
  p_email text,
  p_org text,
  p_comment text,
  p_consent boolean,
  p_website text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_website <> '' then
    return;
  end if;
  if p_consent is distinct from true
    or coalesce(length(trim(p_first)), 0) not between 1 and 80
    or coalesce(length(trim(p_last)), 0) not between 1 and 80
    or coalesce(p_phone, '') !~ '^[+0-9 ().-]{7,24}$'
    or length(regexp_replace(p_phone, '[^0-9]', '', 'g')) not between 7 and 15
    or coalesce(p_email, '') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    or length(p_email) > 160
    or coalesce(length(trim(p_org)), 201) > 200
    or coalesce(length(p_comment), 1001) > 1000 then
    raise exception 'invalid_application';
  end if;
  if not exists(select 1 from public.site_settings where id = 1 and applications_enabled) then
    raise exception 'applications_disabled';
  end if;
  perform 1 from public.courses where id = p_course and status = 'published' for share;
  if not found then
    raise exception 'invalid_course';
  end if;
  perform pg_advisory_xact_lock(123667380);
  if (select count(*) from public.applications where created_at > now() - interval '1 minute') >= 30
    or (select count(*) from public.applications where email = lower(trim(p_email)) and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'rate_limited';
  end if;
  insert into public.applications(course_id, first_name, last_name, phone, email, organization, comment)
  values (p_course, trim(p_first), trim(p_last), trim(p_phone), lower(trim(p_email)), trim(coalesce(p_org, '')), trim(coalesce(p_comment, '')));
end $$;

revoke all on function public.submit_application(uuid, text, text, text, text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.submit_application(uuid, text, text, text, text, text, text, boolean, text) to anon, authenticated;
