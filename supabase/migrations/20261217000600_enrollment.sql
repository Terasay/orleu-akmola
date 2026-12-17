
alter table public.profiles add column blocked boolean not null default false;
alter table public.profiles add column permissions text[] check (permissions <@ array['courses','groups','learners','attendance','reports']::text[]);
create function public.staff_can(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and not blocked and
 (role='admin' or p=any(coalesce(permissions,array['courses','groups','learners','attendance','reports']))))
$$;
revoke all on function public.staff_can(text) from public,anon,authenticated;
grant execute on function public.staff_can(text) to authenticated;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and not blocked)
$$;
create or replace function public.owns_teacher(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.teachers t join public.profiles p on t.profile_id=p.id where t.id=p_id and p.id=auth.uid() and p.role='teacher' and not p.blocked)
$$;

create table public.cohorts (
 id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses on delete restrict,
 teacher_id uuid references public.teachers on delete set null, name text not null check(length(trim(name)) between 1 and 100),
 capacity integer not null check(capacity between 1 and 5000), price integer not null check(price between 0 and 100000000),
 starts_on date, enrollment text not null check(enrollment in ('open','closed','next')),
 whatsapp text not null default '' check(whatsapp='' or whatsapp ~ '^https://chat[.]whatsapp[.]com/[A-Za-z0-9]{10,80}$')
);
create table public.course_contacts (
 id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120), phone text not null check(phone ~ '^[1-9][0-9]{7,14}$')
);
create table public.enrollments (
 id uuid primary key default gen_random_uuid(), cohort_id uuid not null references public.cohorts on delete restrict,
 name text not null, email text not null, phone text not null, district text not null,
 state text not null check(state in ('waitlist','held','confirmed','failed')),
 training text not null default 'registered' check(training in ('registered','started','completed')),
 amount integer not null check(amount>=0), provider_id text unique, created_at timestamptz not null default now(),
 paid_at timestamptz, check(paid_at is null or state='confirmed')
);
create unique index enrollment_active_email on public.enrollments(cohort_id,email) where state in ('held','confirmed','waitlist');
create index enrollments_created on public.enrollments(created_at);
create table public.attendance (
 enrollment_id uuid not null references public.enrollments on delete cascade, day date not null, present boolean not null,
 primary key(enrollment_id,day)
);
alter table public.cohorts enable row level security;
alter table public.course_contacts enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance enable row level security;
revoke all on public.cohorts,public.course_contacts,public.enrollments,public.attendance from anon,authenticated;
grant select,insert,update,delete on public.cohorts,public.course_contacts to authenticated;
grant select on public.course_contacts to anon;
grant select on public.enrollments,public.attendance to authenticated;
create policy cohort_read on public.cohorts for select to authenticated using(public.is_admin() or
 (public.teaches(course_id) and (public.staff_can('groups') or public.staff_can('learners') or public.staff_can('attendance') or public.staff_can('reports'))));
create policy cohort_add on public.cohorts for insert to authenticated with check(public.is_admin() or
 (public.teaches(course_id) and public.staff_can('groups') and whatsapp=''));
create policy cohort_edit on public.cohorts for update to authenticated
 using(public.is_admin() or (public.teaches(course_id) and public.staff_can('groups')))
 with check(public.is_admin() or (public.teaches(course_id) and public.staff_can('groups')));
create policy cohort_delete on public.cohorts for delete to authenticated using(public.is_admin());
create policy contacts_read on public.course_contacts for select using(exists(select 1 from public.courses where id=course_id and status='published'));
create policy contacts_admin on public.course_contacts for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy enrollment_read on public.enrollments for select to authenticated using(public.is_admin() or exists(
 select 1 from public.cohorts g where g.id=cohort_id and public.teaches(g.course_id) and
 (public.staff_can('learners') or public.staff_can('attendance') or public.staff_can('reports'))));
create policy attendance_read on public.attendance for select to authenticated using(exists(
 select 1 from public.enrollments r where r.id=enrollment_id));
create trigger audit after insert or update or delete on public.cohorts for each row execute function public.write_audit();
create trigger audit after insert or update or delete on public.course_contacts for each row execute function public.write_audit();

create function public.guard_capacity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.capacity < (select count(*) from public.enrollments where cohort_id=old.id and state in ('held','confirmed')) then
   raise exception 'capacity_conflict';
 end if;
 if new.course_id<>old.course_id and exists(select 1 from public.enrollments where cohort_id=old.id) then
   raise exception 'group_in_use';
 end if;
 return new;
end $$;
create trigger guard_capacity before update on public.cohorts for each row execute function public.guard_capacity();

create function public.available_cohorts(p_course uuid)
returns table(id uuid,course_id uuid,name text,price integer,starts_on date,available integer,enrollment text)
language sql stable security definer set search_path='' as $$
 select g.id,g.course_id,g.name,g.price,g.starts_on,g.capacity-count(r.id)::int,g.enrollment
 from public.cohorts g join public.courses c on c.id=g.course_id
 left join public.enrollments r on r.cohort_id=g.id and r.state in ('held','confirmed')
 where (p_course is null or g.course_id=p_course) and c.status='published'
 group by g.id order by case g.enrollment when 'open' then 0 when 'next' then 1 else 2 end,g.starts_on,g.id
$$;
create function public.reserve_cohort(p_group uuid,p_name text,p_email text,p_phone text,p_district text,p_consent boolean,p_waitlist boolean,p_payments boolean)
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
   if g.price>0 and p_payments is distinct from true then raise exception 'payments_unavailable'; end if;
   chosen:=case when g.price=0 then 'confirmed' else 'held' end;
 end if;
 -- A prior waitlist entry can become a checkout when this cohort opens.
 update public.enrollments r set name=trim(p_name),phone=p_phone,district=trim(p_district),state=chosen,amount=g.price
 where r.cohort_id=g.id and r.email=lower(trim(p_email)) and r.state='waitlist' and chosen<>'waitlist'
 returning r.* into receipt;
 if not found then
   insert into public.enrollments(cohort_id,name,email,phone,district,state,amount)
   values(g.id,trim(p_name),lower(trim(p_email)),p_phone,trim(p_district),chosen,g.price) returning * into receipt;
 else
   -- Issue a new private receipt when a waitlist record becomes payable.
   update public.enrollments r set id=gen_random_uuid() where r.id=receipt.id returning r.* into receipt;
 end if;
 return query select receipt.id,receipt.amount,receipt.state;
end $$;
create function public.settle_cohort(p_id uuid,p_provider text,p_amount integer,p_success boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare r public.enrollments;
begin
 select * into r from public.enrollments where id=p_id for update;
 if not found or r.amount<>p_amount or p_amount<1 or coalesce(length(p_provider),0) not between 1 and 100
  or (r.provider_id is not null and r.provider_id<>p_provider) then return false; end if;
 if r.state='confirmed' then return p_success and r.provider_id=p_provider; end if;
 if r.state<>'held' then return r.state='failed' and not p_success and r.provider_id=p_provider; end if;
 update public.enrollments set state=case when p_success then 'confirmed' else 'failed' end,
   provider_id=p_provider,paid_at=case when p_success then now() end where id=p_id;
 return true;
end $$;
create function public.enrollment_receipt(p_id uuid)
returns table(state text,whatsapp text) language sql stable security definer set search_path='' as $$
 select r.state,case when r.state='confirmed' then nullif(g.whatsapp,'') end
 from public.enrollments r join public.cohorts g on g.id=r.cohort_id where r.id=p_id
$$;
create function public.mark_learning(p_id uuid,p_training text,p_day date,p_present boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.enrollments r join public.cohorts g on g.id=r.cohort_id
 where r.id=p_id and r.state='confirmed' and (public.is_admin() or (public.teaches(g.course_id) and public.staff_can('attendance'))))
 then raise exception 'forbidden'; end if;
 if p_training is not null then update public.enrollments set training=p_training where id=p_id; end if;
 if p_day is not null and p_present is not null then
   insert into public.attendance values(p_id,p_day,p_present)
   on conflict(enrollment_id,day) do update set present=excluded.present;
 end if;
 insert into public.audit_logs(actor_id,entity,entity_id,operation) values(auth.uid(),'enrollments',p_id::text,'UPDATE');
end $$;
revoke all on function public.available_cohorts(uuid),public.enrollment_receipt(uuid),public.reserve_cohort(uuid,text,text,text,text,boolean,boolean,boolean),
 public.settle_cohort(uuid,text,integer,boolean),public.mark_learning(uuid,text,date,boolean) from public,anon,authenticated;
grant execute on function public.available_cohorts(uuid),public.enrollment_receipt(uuid) to anon,authenticated;
grant execute on function public.reserve_cohort(uuid,text,text,text,text,boolean,boolean,boolean),public.settle_cohort(uuid,text,integer,boolean) to service_role;
grant execute on function public.mark_learning(uuid,text,date,boolean) to authenticated;

-- Prevent the old inquiry form from bypassing enrollment where a course has cohorts.
create function public.guard_legacy_application() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.cohorts where course_id=new.course_id) then raise exception 'use_course_enrollment'; end if;
 return new;
end $$;
create trigger guard_legacy_application before insert on public.applications for each row execute function public.guard_legacy_application();
