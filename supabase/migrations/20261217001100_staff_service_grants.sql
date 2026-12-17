grant select, insert on public.profiles to service_role;
grant update (password_change_required) on public.profiles to service_role;
grant select (id, profile_id), update (profile_id) on public.teachers to service_role;
grant insert on public.audit_logs to service_role;
