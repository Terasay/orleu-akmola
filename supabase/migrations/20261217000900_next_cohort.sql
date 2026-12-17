
create unique index cohorts_one_waitlist on public.cohorts(course_id) where enrollment='next';

create function public.offer_next_cohort() returns trigger language plpgsql security definer set search_path='' as $$
declare g public.cohorts;
begin
 if new.state not in ('held','confirmed') then return null; end if;
 if tg_op='UPDATE' and old.state in ('held','confirmed') then return null; end if;
 select * into g from public.cohorts where id=new.cohort_id;
 if g.enrollment<>'open' or (select count(*) from public.enrollments where cohort_id=g.id and state in ('held','confirmed')) < g.capacity
 then return null; end if;
 if exists(
   select 1 from public.cohorts other where other.course_id=g.course_id and other.id<>g.id and (
     other.enrollment='next' or (other.enrollment='open' and
       (select count(*) from public.enrollments r where r.cohort_id=other.id and r.state in ('held','confirmed')) < other.capacity)
   )
 ) then return null; end if;
 insert into public.cohorts(course_id,teacher_id,name,capacity,price,enrollment)
 values(g.course_id,g.teacher_id,left(g.name,85)||' / +1',g.capacity,g.price,'next') on conflict do nothing;
 return null;
end $$;
revoke all on function public.offer_next_cohort() from public,anon,authenticated;
create trigger next_after_capacity after insert or update of state on public.enrollments
for each row execute function public.offer_next_cohort();
