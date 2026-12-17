
alter table public.enrollments add column last_check_at timestamptz;

create function public.pending_checkout_batch()
returns table(id uuid,amount integer) language sql security definer set search_path='' as $$
 with next as (
   select r.id from public.enrollments r where r.state='held' and r.created_at<now()-interval '3 minutes'
   and (r.last_check_at is null or r.last_check_at<now()-interval '5 minutes')
   order by r.last_check_at nulls first,r.created_at limit 15 for update skip locked
 )
 update public.enrollments r set last_check_at=now() from next where r.id=next.id returning r.id,r.amount
$$;

create function public.resume_waitlist(p_id uuid,p_payments boolean)
returns table(id uuid,amount integer,state text) language plpgsql security definer set search_path='' as $$
declare r public.enrollments;
begin
 select * into r from public.enrollments e where e.id=p_id and e.state='waitlist';
 if not found then raise exception 'group_unavailable'; end if;
 return query select * from public.reserve_cohort(r.cohort_id,r.name,r.email,r.phone,r.district,true,false,p_payments);
end $$;

revoke all on function public.pending_checkout_batch(),public.resume_waitlist(uuid,boolean) from public,anon,authenticated;
grant execute on function public.pending_checkout_batch(),public.resume_waitlist(uuid,boolean) to service_role;

drop function public.enrollment_receipt(uuid);
create function public.enrollment_receipt(p_id uuid)
returns table(state text,whatsapp text,can_resume boolean) language sql stable security definer set search_path='' as $$
 select r.state,case when r.state='confirmed' then nullif(g.whatsapp,'') end,
 r.state='waitlist' and g.enrollment='open' and c.status='published'
 and (select count(*) from public.enrollments x where x.cohort_id=g.id and x.state in ('held','confirmed')) < g.capacity
 from public.enrollments r join public.cohorts g on g.id=r.cohort_id join public.courses c on c.id=g.course_id where r.id=p_id
$$;
revoke all on function public.enrollment_receipt(uuid) from public,anon,authenticated;
grant execute on function public.enrollment_receipt(uuid) to anon,authenticated;
