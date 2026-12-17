-- Configurable catalog tabs with ordering and RLS
create table public.catalog_tabs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title_ru text not null,
  title_kk text not null,
  filter_mode text not null default 'custom' check (filter_mode in ('custom', 'online', 'paid', 'free', 'seminar')),
  sort_order integer not null default 0
);

alter table public.courses
  add column if not exists tab_id uuid references public.catalog_tabs(id) on delete set null;

create index if not exists catalog_tabs_order on public.catalog_tabs(sort_order, id);
create index if not exists courses_tab on public.courses(tab_id);

alter table public.catalog_tabs enable row level security;

create policy read_catalog_tabs on public.catalog_tabs for select using (true);
create policy admin_write on public.catalog_tabs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.catalog_tabs from anon, authenticated;
grant select on public.catalog_tabs to anon, authenticated;
grant insert, update, delete on public.catalog_tabs to authenticated;

create trigger audit after insert or update or delete on public.catalog_tabs
  for each row execute function public.write_audit();

create or replace function public.save_course(p_id uuid, p_course jsonb, p_variants jsonb, p_teachers uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not public.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  if length(trim(coalesce(p_course->>'title_ru',''))) not between 1 and 200
      or length(trim(coalesce(p_course->>'title_kk',''))) not between 1 and 200
      or octet_length(p_course::text)>50000 or jsonb_array_length(p_variants) not between 1 and 20
      or coalesce(cardinality(p_teachers),0)>25 then raise exception 'Invalid course data'; end if;
  insert into public.courses(id,slug,title_ru,title_kk,description_ru,description_kk,category_id,tab_id,kind,format,status,image,featured,demo)
  values(coalesce(p_id,gen_random_uuid()),p_course->>'slug',p_course->>'title_ru',p_course->>'title_kk',
    p_course->>'description_ru',p_course->>'description_kk',(p_course->>'category_id')::uuid,
    nullif(p_course->>'tab_id','')::uuid,
    (p_course->>'kind')::public.program_type,(p_course->>'format')::public.program_format,
    (p_course->>'status')::public.publication,p_course->>'image',(p_course->>'featured')::boolean,(p_course->>'demo')::boolean)
  on conflict(id) do update set slug=excluded.slug,title_ru=excluded.title_ru,title_kk=excluded.title_kk,
    description_ru=excluded.description_ru,description_kk=excluded.description_kk,category_id=excluded.category_id,
    tab_id=excluded.tab_id,kind=excluded.kind,format=excluded.format,status=excluded.status,image=excluded.image,
    featured=excluded.featured,demo=excluded.demo returning id into result;
  delete from public.course_variants where course_id=result;
  insert into public.course_variants(course_id,hours,price)
    select result,v.hours,v.price from jsonb_to_recordset(p_variants) as v(hours int,price int);
  delete from public.course_teachers where course_id=result;
  insert into public.course_teachers(course_id,teacher_id,is_lead)
    select result,id,n=1 from unnest(p_teachers) with ordinality as t(id,n);
  return result;
end $$;

revoke all on function public.save_course(uuid, jsonb, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.save_course(uuid, jsonb, jsonb, uuid[]) to authenticated;

insert into public.catalog_tabs (id, slug, title_ru, title_kk, filter_mode, sort_order) values
  ('00000000-0000-4000-8000-000000000070', 'online-courses', 'Онлайн-курсы', 'Онлайн-курстар', 'online', 1),
  ('00000000-0000-4000-8000-000000000071', 'paid-courses', 'Платные курсы', 'Ақылы курстар', 'paid', 2)
on conflict do nothing;
