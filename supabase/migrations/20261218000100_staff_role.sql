-- A separate migration: PostgreSQL cannot use a new enum value in the transaction that adds it.
alter type public.staff_role add value if not exists 'staff';
