
alter table public.profiles add column password_change_required boolean not null default false;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and not blocked and not password_change_required)
$$;
create or replace function public.staff_can(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and not blocked and not password_change_required and
 (role='admin' or p=any(coalesce(permissions,array['courses','groups','learners','attendance','reports']))))
$$;
create or replace function public.owns_teacher(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.teachers t join public.profiles p on t.profile_id=p.id where t.id=p_id and p.id=auth.uid()
 and p.role='teacher' and not p.blocked and not p.password_change_required)
$$;
create function public.update_staff_access(p_actor uuid,p_target uuid,p_role text,p_blocked boolean,p_permissions text[],p_password boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(71226301);
 if p_actor=p_target or not exists(select 1 from public.profiles where id=p_actor and role='admin' and not blocked and not password_change_required)
 then raise exception 'forbidden'; end if;
 update public.profiles set role=coalesce(p_role::public.staff_role,role),blocked=coalesce(p_blocked,blocked),
 permissions=coalesce(p_permissions,permissions),password_change_required=coalesce(p_password,password_change_required) where id=p_target;
 if not found then raise exception 'not_found'; end if;
end $$;
revoke all on function public.update_staff_access(uuid,uuid,text,boolean,text[],boolean) from public,anon,authenticated;
grant execute on function public.update_staff_access(uuid,uuid,text,boolean,text[],boolean) to service_role;

drop policy read_applications on public.applications;
drop policy update_status on public.applications;
create policy read_applications on public.applications for select to authenticated using(
  public.is_admin() or (public.teaches(course_id) and public.staff_can('learners')));
create policy update_status on public.applications for update to authenticated using(
  public.is_admin() or (public.teaches(course_id) and public.staff_can('learners'))) with check(
  public.is_admin() or (public.teaches(course_id) and public.staff_can('learners')));

create or replace function public.update_course_description(p_id uuid,p_ru text,p_kk text) returns void language plpgsql security definer set search_path='' as $$
begin
  if length(p_ru)>8000 or length(p_kk)>8000 then raise exception 'Invalid description'; end if;
  update public.courses c set description_ru=p_ru,description_kk=p_kk
  where c.id=p_id and public.teaches(c.id) and public.staff_can('courses');
  if not found then raise exception 'Forbidden' using errcode='42501'; end if;
end $$;
create or replace function public.remove_course(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  perform 1 from public.courses where id=p_id for update;
  if exists(select 1 from public.applications where course_id=p_id) or exists(select 1 from public.cohorts where course_id=p_id) then
    update public.courses set status='archived' where id=p_id;
    return true;
  end if;
  delete from public.courses where id=p_id;
  return false;
end $$;
create or replace function public.write_audit() returns trigger language plpgsql security definer set search_path='' as $$
declare row_data jsonb;
begin
  if auth.uid() is not null and exists(select 1 from public.profiles where id=auth.uid() and not blocked and not password_change_required) then
    if tg_op='DELETE' then row_data=to_jsonb(old); else row_data=to_jsonb(new); end if;
    insert into public.audit_logs(actor_id,entity,operation,entity_id)
    values(auth.uid(),tg_table_name,tg_op,coalesce(row_data->>'id',row_data->>'course_id',''));
  end if;
  return null;
end $$;
