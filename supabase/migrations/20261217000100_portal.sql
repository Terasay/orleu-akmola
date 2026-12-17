
create type public.staff_role as enum ('admin','teacher');
create type public.publication as enum ('draft','published','archived');
create type public.program_type as enum ('course','seminar');
create type public.program_format as enum ('online','onsite','hybrid');
create type public.application_status as enum ('new','in_progress','confirmed','completed','rejected');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role public.staff_role not null,
  created_at timestamptz not null default now()
);
create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles on delete set null,
  name_ru text not null, name_kk text not null,
  position_ru text not null default '', position_kk text not null default '',
  specialty_ru text not null default '', specialty_kk text not null default '',
  bio_ru text not null default '', bio_kk text not null default '',
  photo text not null default '',
  published boolean not null default true
);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name_ru text not null, name_kk text not null
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_ru text not null, title_kk text not null,
  description_ru text not null default '', description_kk text not null default '',
  category_id uuid not null references public.categories on delete restrict,
  kind public.program_type not null,
  format public.program_format not null,
  status public.publication not null default 'draft',
  image text not null default '',
  featured boolean not null default false,
  demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.course_variants (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete cascade,
  hours integer not null check (hours between 1 and 10000),
  price integer not null check (price between 0 and 100000000),
  unique (course_id,hours,price)
);
create table public.course_teachers (
  course_id uuid references public.courses on delete cascade,
  teacher_id uuid references public.teachers on delete restrict,
  is_lead boolean not null default false,
  primary key (course_id,teacher_id)
);
create unique index one_lead on public.course_teachers(course_id) where is_lead;
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses on delete restrict,
  first_name text not null, last_name text not null, phone text not null,
  email text not null, organization text not null, comment text not null default '',
  consent_at timestamptz not null default now(),
  status public.application_status not null default 'new',
  created_at timestamptz not null default now()
);
create table public.site_settings (
  id integer primary key default 1 check(id=1),
  address_ru text not null, address_kk text not null,
  about_ru text not null, about_kk text not null,
  phone text not null, email text not null,
  applications_enabled boolean not null default true
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid, entity text not null, operation text not null,
  entity_id text not null, created_at timestamptz not null default now()
);
create index courses_category on public.courses(category_id);
create index courses_public on public.courses(kind,created_at desc) where status='published';
create index course_teachers_teacher on public.course_teachers(teacher_id);
create index applications_course on public.applications(course_id,created_at desc);
create index applications_rate on public.applications(email,created_at desc);
create index applications_time on public.applications(created_at desc);

create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles where id=auth.uid() and role='admin')
$$;
create function public.owns_teacher(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.teachers t join public.profiles p on t.profile_id=p.id
    where t.id=p_id and p.id=auth.uid() and p.role='teacher')
$$;
create function public.teaches(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.course_teachers where course_id=p_id and public.owns_teacher(teacher_id))
$$;
create function public.course_visible(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.courses where id=p_id and (status='published' or public.is_admin() or public.teaches(id)))
$$;
revoke all on function public.is_admin(), public.owns_teacher(uuid), public.teaches(uuid), public.course_visible(uuid) from public,anon,authenticated;
grant execute on function public.is_admin(), public.owns_teacher(uuid), public.teaches(uuid), public.course_visible(uuid) to anon,authenticated;

alter table public.profiles enable row level security;
alter table public.teachers enable row level security;
alter table public.categories enable row level security;
alter table public.courses enable row level security;
alter table public.course_variants enable row level security;
alter table public.course_teachers enable row level security;
alter table public.applications enable row level security;
alter table public.site_settings enable row level security;
alter table public.audit_logs enable row level security;

create policy read_profiles on public.profiles for select to authenticated using (id=auth.uid() or public.is_admin());
create policy read_teachers on public.teachers for select using (published or public.is_admin() or public.owns_teacher(id));
create policy read_categories on public.categories for select using (true);
create policy read_courses on public.courses for select using (status='published' or public.is_admin() or public.teaches(id));
create policy read_variants on public.course_variants for select using (public.course_visible(course_id));
create policy read_assignments on public.course_teachers for select using (public.course_visible(course_id) and exists(select 1 from public.teachers where id=teacher_id));
create policy read_applications on public.applications for select to authenticated using (public.is_admin() or public.teaches(course_id));
create policy update_status on public.applications for update to authenticated using (public.is_admin() or public.teaches(course_id)) with check (public.is_admin() or public.teaches(course_id));
create policy read_settings on public.site_settings for select using (true);
create policy read_audit on public.audit_logs for select to authenticated using (public.is_admin());

do $$
declare tbl text;
begin
  foreach tbl in array array['teachers','categories','courses','course_variants','course_teachers','site_settings'] loop
    execute format('create policy admin_write on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',tbl);
  end loop;
end $$;

revoke all on public.profiles, public.teachers, public.categories, public.courses, public.course_variants, public.course_teachers, public.applications, public.site_settings, public.audit_logs from anon,authenticated;
grant select on public.teachers,public.categories,public.courses,public.course_variants,public.course_teachers,public.site_settings to anon,authenticated;
revoke select on public.teachers from anon;
grant select (id,name_ru,name_kk,position_ru,position_kk,specialty_ru,specialty_kk,bio_ru,bio_kk,photo,published) on public.teachers to anon;
grant select on public.profiles,public.applications,public.audit_logs to authenticated;
grant insert,update,delete on public.teachers,public.categories,public.courses,public.course_variants,public.course_teachers,public.site_settings to authenticated;
grant update(status) on public.applications to authenticated;

create function public.stamp_course() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;
create trigger stamp_course before update on public.courses for each row execute function public.stamp_course();

create function public.write_audit() returns trigger language plpgsql security definer set search_path='' as $$
declare row_data jsonb;
begin
  if auth.uid() is not null and public.is_admin() then
    if tg_op='DELETE' then row_data=to_jsonb(old); else row_data=to_jsonb(new); end if;
    insert into public.audit_logs(actor_id,entity,operation,entity_id)
    values(auth.uid(),tg_table_name,tg_op,coalesce(row_data->>'id',row_data->>'course_id',''));
  end if;
  return null;
end $$;
revoke all on function public.write_audit() from public,anon,authenticated;
do $$
declare tbl text;
begin
  foreach tbl in array array['teachers','categories','courses','course_variants','course_teachers','site_settings','applications'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.write_audit()',tbl);
  end loop;
end $$;

create function public.save_course(p_id uuid,p_course jsonb,p_variants jsonb,p_teachers uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not public.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  if length(trim(coalesce(p_course->>'title_ru',''))) not between 1 and 200
      or length(trim(coalesce(p_course->>'title_kk',''))) not between 1 and 200
      or octet_length(p_course::text)>50000 or jsonb_array_length(p_variants) not between 1 and 20
      or coalesce(cardinality(p_teachers),0)>25 then raise exception 'Invalid course data'; end if;
  insert into public.courses(id,slug,title_ru,title_kk,description_ru,description_kk,category_id,kind,format,status,image,featured,demo)
  values(coalesce(p_id,gen_random_uuid()),p_course->>'slug',p_course->>'title_ru',p_course->>'title_kk',
    p_course->>'description_ru',p_course->>'description_kk',(p_course->>'category_id')::uuid,
    (p_course->>'kind')::public.program_type,(p_course->>'format')::public.program_format,
    (p_course->>'status')::public.publication,p_course->>'image',(p_course->>'featured')::boolean,(p_course->>'demo')::boolean)
  on conflict(id) do update set slug=excluded.slug,title_ru=excluded.title_ru,title_kk=excluded.title_kk,
    description_ru=excluded.description_ru,description_kk=excluded.description_kk,category_id=excluded.category_id,
    kind=excluded.kind,format=excluded.format,status=excluded.status,image=excluded.image,
    featured=excluded.featured,demo=excluded.demo returning id into result;
  delete from public.course_variants where course_id=result;
  insert into public.course_variants(course_id,hours,price)
    select result,v.hours,v.price from jsonb_to_recordset(p_variants) as v(hours int,price int);
  delete from public.course_teachers where course_id=result;
  insert into public.course_teachers(course_id,teacher_id,is_lead)
    select result,id,n=1 from unnest(p_teachers) with ordinality as t(id,n);
  return result;
end $$;

create function public.remove_course(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  perform 1 from public.courses where id=p_id for update;
  if exists(select 1 from public.applications where course_id=p_id) then
    update public.courses set status='archived' where id=p_id;
    return true;
  end if;
  delete from public.courses where id=p_id;
  return false;
end $$;

create function public.update_course_description(p_id uuid,p_ru text,p_kk text) returns void language plpgsql security definer set search_path='' as $$
begin
  if length(p_ru)>8000 or length(p_kk)>8000 then raise exception 'Invalid description'; end if;
  update public.courses c set description_ru=p_ru,description_kk=p_kk
  where c.id=p_id and public.teaches(c.id);
  if not found then raise exception 'Forbidden' using errcode='42501'; end if;
end $$;

create function public.update_public_profile(p_id uuid,p_name_ru text,p_name_kk text,p_specialty_ru text,p_specialty_kk text,p_bio_ru text,p_bio_kk text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if length(trim(p_name_ru)) not between 2 and 160 or length(trim(p_name_kk)) not between 2 and 160
    or length(p_specialty_ru)>200 or length(p_specialty_kk)>200 or length(p_bio_ru)>4000 or length(p_bio_kk)>4000 then
    raise exception 'Invalid profile';
  end if;
  update public.teachers t set name_ru=p_name_ru,name_kk=p_name_kk,specialty_ru=p_specialty_ru,
  specialty_kk=p_specialty_kk,bio_ru=p_bio_ru,bio_kk=p_bio_kk where t.id=p_id and public.owns_teacher(t.id);
  if not found then raise exception 'Forbidden' using errcode='42501'; end if;
end $$;

create function public.submit_application(p_course uuid,p_first text,p_last text,p_phone text,p_email text,
  p_org text,p_comment text,p_consent boolean,p_website text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_website<>'' then return; end if;
  if p_consent is distinct from true
    or coalesce(length(trim(p_first)),0) not between 1 and 80 or coalesce(length(trim(p_last)),0) not between 1 and 80
    or coalesce(p_phone,'') !~ '^[+0-9 ().-]{7,24}$' or length(regexp_replace(p_phone,'[^0-9]','','g')) not between 7 and 15
    or coalesce(p_email,'') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(p_email)>160
    or coalesce(length(trim(p_org)),0) not between 2 and 200 or coalesce(length(p_comment),1001)>1000 then
    raise exception 'invalid_application';
  end if;
  if not exists(select 1 from public.site_settings where id=1 and applications_enabled) then raise exception 'applications_disabled'; end if;
  perform 1 from public.courses where id=p_course and status='published' for share;
  if not found then raise exception 'invalid_course'; end if;
  perform pg_advisory_xact_lock(123667380);
  if (select count(*) from public.applications where created_at>now()-interval '1 minute')>=30
    or (select count(*) from public.applications where email=lower(trim(p_email)) and created_at>now()-interval '1 hour')>=3 then
    raise exception 'rate_limited';
  end if;
  insert into public.applications(course_id,first_name,last_name,phone,email,organization,comment)
  values(p_course,trim(p_first),trim(p_last),trim(p_phone),lower(trim(p_email)),trim(p_org),trim(p_comment));
end $$;

revoke all on function public.save_course(uuid,jsonb,jsonb,uuid[]), public.remove_course(uuid),
  public.update_course_description(uuid,text,text), public.update_public_profile(uuid,text,text,text,text,text,text),
  public.submit_application(uuid,text,text,text,text,text,text,boolean,text) from public,anon,authenticated;
grant execute on function public.save_course(uuid,jsonb,jsonb,uuid[]), public.remove_course(uuid),
  public.update_course_description(uuid,text,text), public.update_public_profile(uuid,text,text,text,text,text,text) to authenticated;
grant execute on function public.submit_application(uuid,text,text,text,text,text,text,boolean,text) to anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('teacher-photos','teacher-photos',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy teacher_photo_insert on storage.objects for insert to authenticated
  with check(bucket_id='teacher-photos' and public.is_admin() and storage.extension(name) in ('jpg','png','webp'));
create policy teacher_photo_delete on storage.objects for delete to authenticated
  using(bucket_id='teacher-photos' and public.is_admin());

create policy teacher_photo_read_admin on storage.objects for select to authenticated
  using(bucket_id='teacher-photos' and public.is_admin());
