-- Office staff ("staff") work with every course within their granted rights. Teachers stay limited to assigned courses.
alter table public.profiles add column name text not null default '' check(length(name)<=160);
alter table public.profiles drop constraint profiles_permissions_check;
alter table public.profiles add constraint profiles_permissions_check check(
  permissions <@ array['courses','groups','learners','attendance','reports','payments','tabs','contacts']::text[]);

create function public.is_office() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role in ('admin','staff') and not blocked and not password_change_required)
$$;
create function public.office_can(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and not blocked and not password_change_required
  and (role='admin' or (role='staff' and p=any(coalesce(permissions,'{}')))))
$$;
revoke all on function public.is_office(),public.office_can(text) from public,anon,authenticated;
grant execute on function public.is_office(),public.office_can(text) to anon,authenticated;
create or replace function public.course_visible(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.courses where id=p_id and (status='published' or public.is_office() or public.teaches(id)))
$$;

-- Columns
alter table public.catalog_tabs add column visible boolean not null default true;
alter table public.courses add column payment_url text not null default '';
alter table public.cohorts add column payment_url text not null default '';
do $$
declare tbl text;
begin
 foreach tbl in array array['courses','cohorts'] loop
  execute format($f$alter table public.%I add constraint official_payment_url check(payment_url='' or (
   payment_url ~ '^https://(beles[.]orleu[.]edu[.]kz/courses/course/[0-9]+|orleu[.]edu[.]kz/(ru|kk|en)/courses/[A-Za-z0-9-]+)/?$'
   and payment_url !~ '/courses/pay/?$'))$f$,tbl);
 end loop;
end $$;
alter table public.cohorts add column ends_on date;
alter table public.cohorts add column self_paced boolean not null default false;
alter table public.cohorts add constraint cohort_period check(ends_on is null or (starts_on is not null and ends_on>=starts_on));
alter table public.course_contacts alter column course_id drop not null;
alter table public.course_contacts add column position_ru text not null default '' check(length(position_ru)<=200);
alter table public.course_contacts add column position_kk text not null default '' check(length(position_kk)<=200);
alter table public.course_contacts drop constraint course_contacts_phone_check;
alter table public.course_contacts add constraint course_contacts_phone_check check(phone='' or phone ~ '^[1-9][0-9]{7,14}$');
alter table public.enrollments add column region text not null default '' check(region in ('','akmola','other'));
alter table public.enrollments add column org_type text not null default '' check(org_type in ('','school','kindergarten','college','other'));
alter table public.enrollments add column organization text not null default '' check(length(organization)<=200);
alter table public.enrollments add column position text not null default '' check(length(position)<=120);
alter table public.enrollments add column held_until timestamptz;
alter table public.enrollments drop constraint enrollments_training_check;
alter table public.enrollments add constraint enrollments_training_check check(training in ('registered','started','completed','dropped'));

-- Access
alter policy read_teachers on public.teachers using(published or public.is_office() or public.owns_teacher(id));
alter policy read_courses on public.courses using(status='published' or public.is_office() or public.teaches(id));
do $$
declare tbl text;
begin
 foreach tbl in array array['categories','courses','course_variants','course_teachers'] loop
  execute format('alter policy admin_write on public.%I using(public.office_can(''courses'')) with check(public.office_can(''courses''))',tbl);
 end loop;
end $$;
alter policy admin_write on public.catalog_tabs using(public.office_can('tabs')) with check(public.office_can('tabs'));
alter policy contacts_read on public.course_contacts using(course_id is null or exists(select 1 from public.courses c where c.id=course_id and c.status='published'));
alter policy contacts_admin on public.course_contacts using(public.office_can('contacts')) with check(public.office_can('contacts'));
alter policy cohort_read on public.cohorts using(public.is_office() or
 (public.teaches(course_id) and (public.staff_can('groups') or public.staff_can('learners') or public.staff_can('attendance') or public.staff_can('reports'))));
alter policy cohort_add on public.cohorts with check(public.office_can('groups') or
 (public.teaches(course_id) and public.staff_can('groups') and whatsapp=''));
alter policy cohort_edit on public.cohorts using(public.office_can('groups') or (public.teaches(course_id) and public.staff_can('groups')))
 with check(public.office_can('groups') or (public.teaches(course_id) and public.staff_can('groups')));
alter policy cohort_delete on public.cohorts using(public.office_can('groups'));
-- Unpaid registrations are visible only to staff who reconcile payments.
alter policy enrollment_read on public.enrollments using(public.office_can('payments') or (state='confirmed' and (
 public.office_can('learners') or public.office_can('attendance') or public.office_can('reports') or exists(
 select 1 from public.cohorts g where g.id=cohort_id and public.teaches(g.course_id) and
 (public.staff_can('learners') or public.staff_can('attendance') or public.staff_can('reports'))))));
alter policy read_applications on public.applications using(public.office_can('learners') or (public.teaches(course_id) and public.staff_can('learners')));
alter policy update_status on public.applications using(public.office_can('learners') or (public.teaches(course_id) and public.staff_can('learners')))
 with check(public.office_can('learners') or (public.teaches(course_id) and public.staff_can('learners')));
grant update (name) on public.profiles to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('course-covers','course-covers',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy course_cover_insert on storage.objects for insert to authenticated
 with check(bucket_id='course-covers' and public.office_can('courses') and storage.extension(name) in ('jpg','png','webp'));
create policy course_cover_delete on storage.objects for delete to authenticated using(bucket_id='course-covers' and public.office_can('courses'));
create policy course_cover_read on storage.objects for select to authenticated using(bucket_id='course-covers' and public.office_can('courses'));

-- Courses
create or replace function public.save_course(p_id uuid, p_course jsonb, p_variants jsonb, p_teachers uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not public.office_can('courses') then raise exception 'Forbidden' using errcode='42501'; end if;
  if length(trim(coalesce(p_course->>'title_ru',''))) not between 1 and 200
      or length(trim(coalesce(p_course->>'title_kk',''))) not between 1 and 200
      or octet_length(p_course::text)>50000 or jsonb_array_length(p_variants) not between 1 and 20
      or coalesce(cardinality(p_teachers),0)>25 then raise exception 'Invalid course data'; end if;
  insert into public.courses(id,slug,title_ru,title_kk,description_ru,description_kk,category_id,tab_id,kind,format,status,image,payment_url,featured,demo)
  values(coalesce(p_id,gen_random_uuid()),p_course->>'slug',p_course->>'title_ru',p_course->>'title_kk',
    p_course->>'description_ru',p_course->>'description_kk',(p_course->>'category_id')::uuid,
    nullif(p_course->>'tab_id','')::uuid,
    (p_course->>'kind')::public.program_type,(p_course->>'format')::public.program_format,
    (p_course->>'status')::public.publication,p_course->>'image',coalesce(p_course->>'payment_url',''),
    (p_course->>'featured')::boolean,(p_course->>'demo')::boolean)
  on conflict(id) do update set slug=excluded.slug,title_ru=excluded.title_ru,title_kk=excluded.title_kk,
    description_ru=excluded.description_ru,description_kk=excluded.description_kk,category_id=excluded.category_id,
    tab_id=excluded.tab_id,kind=excluded.kind,format=excluded.format,status=excluded.status,image=excluded.image,
    payment_url=excluded.payment_url,featured=excluded.featured,demo=excluded.demo returning id into result;
  delete from public.course_variants where course_id=result;
  insert into public.course_variants(course_id,hours,price)
    select result,v.hours,v.price from jsonb_to_recordset(p_variants) as v(hours int,price int);
  delete from public.course_teachers where course_id=result;
  insert into public.course_teachers(course_id,teacher_id,is_lead)
    select result,id,n=1 from unnest(p_teachers) with ordinality as t(id,n);
  return result;
end $$;
create or replace function public.remove_course(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not public.office_can('courses') then raise exception 'Forbidden' using errcode='42501'; end if;
  perform 1 from public.courses where id=p_id for update;
  if exists(select 1 from public.applications where course_id=p_id) or exists(select 1 from public.cohorts where course_id=p_id) then
    update public.courses set status='archived' where id=p_id;
    return true;
  end if;
  delete from public.courses where id=p_id;
  return false;
end $$;

-- A registration holds its seat for 24 hours. After that the seat is free, but a late payment can still be confirmed.
create function public.occupied_seats(p_cohort uuid,p_except uuid default null) returns integer
language sql stable security definer set search_path='' as $$
 select count(*)::int from public.enrollments r where r.cohort_id=p_cohort and r.id is distinct from p_except
 and (r.state='confirmed' or (r.state='held' and r.held_until>now()))
$$;
create or replace function public.guard_capacity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.capacity < public.occupied_seats(old.id) then raise exception 'capacity_conflict'; end if;
 if new.course_id<>old.course_id and exists(select 1 from public.enrollments where cohort_id=old.id) then
   raise exception 'group_in_use';
 end if;
 return new;
end $$;
create or replace function public.offer_next_cohort() returns trigger language plpgsql security definer set search_path='' as $$
declare g public.cohorts; number text;
begin
 if new.state not in ('held','confirmed') then return null; end if;
 select * into g from public.cohorts where id=new.cohort_id;
 if g.enrollment<>'open' or public.occupied_seats(g.id)<g.capacity then return null; end if;
 if exists(select 1 from public.cohorts other where other.course_id=g.course_id and other.id<>g.id and (
   other.enrollment='next' or (other.enrollment='open' and public.occupied_seats(other.id)<other.capacity))) then return null; end if;
 if g.name ~ '^[0-9]{1,6}$' then
   number:=(g.name::int+1)::text;
   number:=lpad(number,greatest(length(number),length(g.name)),'0');
 else number:=left(g.name,85)||' / +1'; end if;
 insert into public.cohorts(course_id,teacher_id,self_paced,name,capacity,price,payment_url,enrollment)
 values(g.course_id,g.teacher_id,g.self_paced,number,g.capacity,g.price,g.payment_url,'next') on conflict do nothing;
 return null;
end $$;

drop function public.available_cohorts(uuid);
create function public.available_cohorts(p_course uuid)
returns table(id uuid,course_id uuid,name text,price integer,starts_on date,ends_on date,teacher_id uuid,self_paced boolean,capacity integer,available integer,enrollment text)
language sql stable security definer set search_path='' as $$
 select g.id,g.course_id,g.name,g.price,g.starts_on,g.ends_on,g.teacher_id,g.self_paced,g.capacity,
  greatest(0,g.capacity-public.occupied_seats(g.id)),g.enrollment
 from public.cohorts g join public.courses c on c.id=g.course_id
 where (p_course is null or g.course_id=p_course) and c.status='published'
 order by case g.enrollment when 'open' then 0 when 'next' then 1 else 2 end,g.starts_on,g.name,g.id
$$;

-- Registration without payment is no longer possible for paid cohorts.
drop function public.resume_enrollment(uuid);
drop function public.resume_waitlist(uuid,boolean);
drop function public.enroll_without_payment(uuid,text,text,text,text,boolean,boolean);
drop function public.reserve_cohort(uuid,text,text,text,text,boolean,boolean,boolean);
create function public.register_learner(p_group uuid,p_name text,p_email text,p_phone text,p_region text,p_district text,
 p_org_type text,p_organization text,p_position text,p_consent boolean)
returns table(id uuid,amount integer,state text) language plpgsql security definer set search_path='' as $$
declare g public.cohorts; chosen text; hold timestamptz; mail text:=lower(trim(p_email)); receipt public.enrollments;
begin
 if p_consent is distinct from true or coalesce(length(trim(p_name)),0) not between 2 and 200
   or coalesce(length(trim(p_district)),0) not between 2 and 100
   or coalesce(length(mail),0) not between 5 and 160 or mail !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
   or coalesce(p_phone,'') !~ '^[+]?[0-9]{7,15}$' then raise exception 'invalid_enrollment'; end if;
 if not exists(select 1 from public.site_settings s where s.id=1 and s.applications_enabled) then raise exception 'applications_disabled'; end if;
 select x.* into g from public.cohorts x join public.courses c on c.id=x.course_id
 where x.id=p_group and c.status='published' for update of x;
 if not found or g.enrollment='closed' then raise exception 'group_unavailable'; end if;
 if (select count(*) from public.enrollments r where r.cohort_id=g.id and r.created_at>now()-interval '1 minute')>=25 then raise exception 'rate_limited'; end if;
 update public.enrollments r set state='failed' where r.cohort_id=g.id and r.email=mail and r.state='held' and r.held_until<=now();
 if exists(select 1 from public.enrollments r where r.cohort_id=g.id and r.email=mail and r.state in ('held','confirmed')) then raise exception 'already_registered'; end if;
 if public.occupied_seats(g.id)>=g.capacity then raise exception 'group_full'; end if;
 chosen:=case when g.price=0 then 'confirmed' else 'held' end;
 hold:=case when g.price>0 then now()+interval '24 hours' end;
 -- An earlier waitlist entry becomes a registration with a new private receipt.
 delete from public.enrollments r where r.cohort_id=g.id and r.email=mail and r.state='waitlist';
 insert into public.enrollments(cohort_id,name,email,phone,region,district,org_type,organization,position,state,amount,held_until)
 values(g.id,trim(p_name),mail,p_phone,coalesce(p_region,''),trim(p_district),coalesce(p_org_type,''),trim(coalesce(p_organization,'')),
  trim(coalesce(p_position,'')),chosen,g.price,hold) returning * into receipt;
 return query select receipt.id,receipt.amount,receipt.state;
end $$;
create function public.resume_enrollment(p_id uuid)
returns table(id uuid,amount integer,state text) language plpgsql security definer set search_path='' as $$
declare r public.enrollments;
begin
 select * into r from public.enrollments e where e.id=p_id and e.state='waitlist';
 if not found then raise exception 'group_unavailable'; end if;
 return query select * from public.register_learner(r.cohort_id,r.name,r.email,r.phone,r.region,r.district,r.org_type,r.organization,r.position,true);
end $$;

-- Staff record the payment shown by the central office system.
create function public.confirm_payment(p_id uuid,p_success boolean,p_reference text)
returns void language plpgsql security definer set search_path='' as $$
declare g public.cohorts; r public.enrollments; reference text:=trim(coalesce(p_reference,''));
begin
 if not public.office_can('payments') then raise exception 'forbidden'; end if;
 select x.* into g from public.cohorts x join public.enrollments e on e.cohort_id=x.id where e.id=p_id for update of x;
 select * into r from public.enrollments e where e.id=p_id for update;
 if not found or r.state<>'held' or p_success is null then raise exception 'not_pending'; end if;
 if p_success then
  if length(reference) not between 3 and 100 then raise exception 'invalid_reference'; end if;
  if public.occupied_seats(g.id,r.id)>=g.capacity then raise exception 'group_full'; end if;
  if exists(select 1 from public.enrollments e where e.provider_id=reference) then raise exception 'duplicate_reference'; end if;
 end if;
 update public.enrollments set state=case when p_success then 'confirmed' else 'failed' end,
  provider_id=case when p_success then reference end,paid_at=case when p_success then now() end where id=p_id;
 insert into public.audit_logs(actor_id,entity,entity_id,operation)
 values(auth.uid(),'enrollments',p_id::text,case when p_success then 'CONFIRM' else 'REJECT' end);
end $$;

drop function public.enrollment_receipt(uuid);
create function public.enrollment_receipt(p_id uuid)
returns table(state text,whatsapp text,can_resume boolean,expired boolean,amount integer,payment_url text,cohort text,course_id uuid,slug text,title_ru text,title_kk text)
language sql stable security definer set search_path='' as $$
 select r.state,case when r.state='confirmed' then nullif(g.whatsapp,'') end,
 r.state='waitlist' and g.enrollment<>'closed' and c.status='published' and public.occupied_seats(g.id)<g.capacity,
 r.state='held' and r.held_until<=now(),r.amount,
 case when r.state='held' and r.held_until>now() then coalesce(nullif(g.payment_url,''),nullif(c.payment_url,'')) end,
 g.name,c.id,c.slug,c.title_ru,c.title_kk
 from public.enrollments r join public.cohorts g on g.id=r.cohort_id join public.courses c on c.id=g.course_id where r.id=p_id
$$;
create or replace function public.mark_learning(p_id uuid,p_training text,p_day date,p_present boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.enrollments r join public.cohorts g on g.id=r.cohort_id
 where r.id=p_id and r.state='confirmed' and (public.office_can('attendance') or (public.teaches(g.course_id) and public.staff_can('attendance'))))
 then raise exception 'forbidden'; end if;
 if p_training is not null then update public.enrollments set training=p_training where id=p_id; end if;
 if p_day is not null and p_present is not null then
   insert into public.attendance values(p_id,p_day,p_present)
   on conflict(enrollment_id,day) do update set present=excluded.present;
 end if;
 insert into public.audit_logs(actor_id,entity,entity_id,operation) values(auth.uid(),'enrollments',p_id::text,'UPDATE');
end $$;

revoke all on function public.occupied_seats(uuid,uuid),public.available_cohorts(uuid),public.enrollment_receipt(uuid),
 public.register_learner(uuid,text,text,text,text,text,text,text,text,boolean),public.resume_enrollment(uuid),
 public.confirm_payment(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.available_cohorts(uuid),public.enrollment_receipt(uuid) to anon,authenticated;
grant execute on function public.register_learner(uuid,text,text,text,text,text,text,text,text,boolean),public.resume_enrollment(uuid) to service_role;
grant execute on function public.confirm_payment(uuid,boolean,text) to authenticated;

-- Contacts supplied with the customer's prototype. Values already edited by staff are kept.
update public.site_settings set
  address_ru=case when address_ru='Адрес будет указан позже' then 'Казахстан, г. Кокшетау, ул. Абая, 71' else address_ru end,
  address_kk=case when address_kk='Мекенжай кейін көрсетіледі' then 'Қазақстан, Көкшетау қ., Абай к-сі, 71' else address_kk end,
  phone=case when phone='+7 (000) 000-00-00' then '+7 (7162) 25-46-50' else phone end
where id=1;
