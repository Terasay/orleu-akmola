create function public.enroll_without_payment(p_group uuid,p_name text,p_email text,p_phone text,p_district text,p_consent boolean,p_waitlist boolean)
returns table(id uuid,amount integer,state text) language plpgsql security definer set search_path='' as $$
declare g public.cohorts; chosen text; receipt public.enrollments;
begin
 if p_consent is distinct from true or coalesce(length(trim(p_name)),0) not between 2 and 130
   or coalesce(length(trim(p_district)),0) not between 2 and 100
   or coalesce(length(p_email),0) not between 5 and 160 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
   or coalesce(p_phone,'') !~ '^[+]?[0-9]{7,15}$' then raise exception 'invalid_enrollment'; end if;
 if not exists(select 1 from public.site_settings settings where settings.id=1 and settings.applications_enabled) then raise exception 'applications_disabled'; end if;
 select x.* into g from public.cohorts x join public.courses c on c.id=x.course_id
 where x.id=p_group and c.status='published' for update of x;
 if not found then raise exception 'group_unavailable'; end if;
 if (select count(*) from public.enrollments r where r.cohort_id=g.id and r.created_at>now()-interval '1 minute')>=25 then raise exception 'rate_limited'; end if;
 if p_waitlist then
   if g.enrollment<>'next' then raise exception 'group_unavailable'; end if;
   chosen:='waitlist';
 else
   if g.enrollment<>'open' or (select count(*) from public.enrollments r where r.cohort_id=g.id and r.state in ('held','confirmed')) >= g.capacity then
      raise exception 'group_full';
   end if;
   chosen:='confirmed';
 end if;
 -- A prior waitlist entry can become a checkout when this cohort opens.
 update public.enrollments r set name=trim(p_name),phone=p_phone,district=trim(p_district),state=chosen,amount=0
 where r.cohort_id=g.id and r.email=lower(trim(p_email)) and r.state='waitlist' and chosen<>'waitlist'
 returning r.* into receipt;
 if not found then
   insert into public.enrollments(cohort_id,name,email,phone,district,state,amount)
   values(g.id,trim(p_name),lower(trim(p_email)),p_phone,trim(p_district),chosen,0) returning * into receipt;
 else
   -- Issue a new private receipt when a waitlist record becomes payable.
   update public.enrollments r set id=gen_random_uuid() where r.id=receipt.id returning r.* into receipt;
 end if;
 return query select receipt.id,receipt.amount,receipt.state;
end $$;
create function public.resume_enrollment(p_id uuid)
returns table(id uuid,amount integer,state text) language plpgsql security definer set search_path='' as $$
declare r public.enrollments;
begin
 select * into r from public.enrollments e where e.id=p_id and e.state='waitlist';
 if not found then raise exception 'group_unavailable'; end if;
 return query select * from public.enroll_without_payment(r.cohort_id,r.name,r.email,r.phone,r.district,true,false);
end $$;
revoke all on function public.enroll_without_payment(uuid,text,text,text,text,boolean,boolean),public.resume_enrollment(uuid) from public,anon,authenticated;
grant execute on function public.enroll_without_payment(uuid,text,text,text,text,boolean,boolean),public.resume_enrollment(uuid) to service_role;
revoke execute on function public.reserve_cohort(uuid,text,text,text,text,boolean,boolean,boolean),public.resume_waitlist(uuid,boolean) from service_role;
