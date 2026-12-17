import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {afterAll,beforeAll,describe,expect,it} from 'vitest'

let pg:PGlite
const admin='90000000-0000-4000-8000-000000000001'
const teacher='90000000-0000-4000-8000-000000000002'
const linked='90000000-0000-4000-8000-000000000003'
const cat='90000000-0000-4000-8000-000000000004'
const own='90000000-0000-4000-8000-000000000005'
const other='90000000-0000-4000-8000-000000000006'
const hidden='90000000-0000-4000-8000-000000000007'
const choose=async(role:'anon'|'authenticated'|'none',user='')=>{
  await pg.exec('reset role')
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[user])
  if(role!=='none') await pg.exec('set role '+role)
}
const submit=(course:string,email:string,options:{consent?:boolean;website?:string}={})=>pg.query(
  "select public.submit_application($1,'Демо','Тест','+77000000001',$2,'Школа','',$3,$4)",
  [course,email,options.consent??true,options.website??''])
beforeAll(async()=>{
  pg=new PGlite()
  // Minimal interfaces supplied by Supabase Auth and Storage in a deployed stack.
  await pg.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth,storage to anon,authenticated;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select,insert,delete on storage.objects to authenticated;
    create function storage.extension(name text) returns text language sql immutable as $$select split_part(name,'.',2)$$;
    alter default privileges in schema public grant all on functions to anon,authenticated;
  `)
  await pg.exec(await readFile(new URL('../supabase/migrations/20261217000100_portal.sql',import.meta.url),'utf8'))
  await pg.exec(await readFile(new URL('../supabase/migrations/20261217000200_branch_settings.sql',import.meta.url),'utf8'))
  await pg.exec(await readFile(new URL('../supabase/migrations/20261217000300_placeholder_content.sql',import.meta.url),'utf8'))
  await pg.exec(await readFile(new URL('../supabase/migrations/20261217000400_reference_alignment.sql',import.meta.url),'utf8'))
  await pg.exec(await readFile(new URL('../supabase/migrations/20261217000500_catalog_tabs.sql',import.meta.url),'utf8'))
  for(const file of ['20261217000600_enrollment.sql','20261217000700_staff_access.sql','20261217000800_reconciliation.sql','20261217000900_next_cohort.sql','20261217001000_direct_enrollment.sql'])
    await pg.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'))
  await pg.exec(await readFile(new URL('../supabase/seed.sql',import.meta.url),'utf8'))
  await pg.exec(`
    insert into auth.users values ('${admin}'),('${teacher}');
    insert into public.profiles(id,role) values ('${admin}','admin'),('${teacher}','teacher');
    insert into public.teachers(id,profile_id,name_ru,name_kk) values ('${linked}','${teacher}','Тест','Тест');
    insert into public.categories(id,name_ru,name_kk) values ('${cat}','Тест','Тест');
    insert into public.courses(id,slug,title_ru,title_kk,category_id,kind,format,status)
    values ('${own}','own','Свой','Өз','${cat}','course','online','published'),
    ('${other}','other','Чужой','Бөтен','${cat}','course','online','published'),
    ('${hidden}','hidden','Черновик','Жоба','${cat}','course','online','draft');
    insert into public.course_teachers values ('${own}','${linked}',true);
    insert into public.course_variants(course_id,hours,price) values ('${hidden}',1,1);
  `)
})
afterAll(async()=>{await pg?.close()})

describe('database authorization',()=>{
  it('permits anonymous submissions on published courses and keeps application data private',async()=>{
    await choose('anon')
    await expect(submit(hidden,'test@example.test')).rejects.toThrow('invalid_course')
    await expect(submit(own,'test@example.test',{consent:false})).rejects.toThrow('invalid_application')
    await submit(own,'owned@example.test')
    await submit(other,'other@example.test')
    await submit(own,'bot@example.test',{website:'spam.example.test'})
    expect((await pg.query('select id from public.courses where id=$1',[hidden])).rows).toEqual([])
    expect((await pg.query('select id from public.course_variants where course_id=$1',[hidden])).rows).toEqual([])
    await expect(pg.query('select email from public.applications')).rejects.toThrow(/permission denied/)
    await expect(pg.query('select profile_id from public.teachers')).rejects.toThrow(/permission denied/)
    expect((await pg.query<{slug:string}>('select slug from public.catalog_tabs order by sort_order')).rows.map(r=>r.slug)).toEqual(['online-courses','paid-courses'])
    await expect(pg.query("insert into public.catalog_tabs(slug,title_ru,title_kk) values('x','X','X')")).rejects.toThrow(/permission denied/)
  })
  it('enforces the limits and blocks application submission when disabled',async()=>{
    await choose('anon')
    for(let i=0;i<3;i++) await submit(own,'limit@example.test')
    await expect(submit(own,'limit@example.test')).rejects.toThrow('rate_limited')
    await choose('authenticated',admin)
    await pg.exec('update public.site_settings set applications_enabled=false')
    await choose('anon')
    await expect(submit(own,'closed@example.test')).rejects.toThrow('applications_disabled')
    await choose('authenticated',admin)
    await pg.exec('update public.site_settings set applications_enabled=true')
  })
  it('limits teachers to assigned applications and allowed fields',async()=>{
    await choose('authenticated',teacher)
    const {rows}=await pg.query<{email:string}>('select email from public.applications')
    expect(rows.map(row=>row.email)).toContain('owned@example.test')
    expect(rows.map(row=>row.email)).not.toContain('other@example.test')
    expect(rows.map(row=>row.email)).not.toContain('bot@example.test')
    expect((await pg.query("update public.applications set status='confirmed' where email='owned@example.test' returning status")).rows).toEqual([{status:'confirmed'}])
    expect((await pg.query("update public.applications set status='confirmed' where email='other@example.test' returning id")).rows).toEqual([])
    await expect(pg.exec("update public.applications set email='changed@example.test'")).rejects.toThrow(/permission denied/)
    await expect(pg.exec("update public.profiles set role='admin'")).rejects.toThrow(/permission denied/)
    await pg.query("select public.update_course_description($1,'Новое описание','Жаңа сипаттама')",[own])
    await expect(pg.query("select public.update_course_description($1,'Нет','Жоқ')",[other])).rejects.toThrow('Forbidden')
    await expect(pg.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['teacher-photos','bad.jpg'])).rejects.toThrow(/row-level security/)
  })
  it('writes courses and variants atomically and archives courses with applications',async()=>{
    await choose('authenticated',admin)
    const course={slug:'integration',title_ru:'Свежий курс',title_kk:'Жаңа курс',description_ru:'',description_kk:'',
      category_id:cat,kind:'course',format:'hybrid',status:'published',image:'',featured:false,demo:true}
    const save=(variants:unknown)=>pg.query<{id:string}>('select public.save_course(null,$1,$2,$3) as id',
      [JSON.stringify(course),JSON.stringify(variants),'{'+linked+'}'])
    await expect(save([{hours:-2,price:10}])).rejects.toThrow(/check constraint/)
    expect((await pg.query("select id from public.courses where slug='integration'")).rows).toEqual([])
    const created=(await save([{hours:20,price:0},{hours:40,price:12000}])).rows[0].id
    await pg.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['teacher-photos','valid.jpg'])
    await choose('anon')
    expect((await pg.query('select hours from public.course_variants where course_id=$1 order by hours',[created])).rows).toEqual([{hours:20},{hours:40}])
    await choose('authenticated',admin)
    expect((await pg.query('select public.remove_course($1) as archived',[own])).rows).toEqual([{archived:true}])
    expect((await pg.query('select public.remove_course($1) as archived',[created])).rows).toEqual([{archived:false}])
    expect((await pg.query("select status from public.applications where email='owned@example.test'")).rows).toEqual([{status:'confirmed'}])
    expect((await pg.query('select operation from public.audit_logs')).rows.length).toBeGreaterThan(0)
    await choose('anon')
    expect((await pg.query('select id from public.courses where id in ($1,$2)',[own,created])).rows).toEqual([])
  })

  it('enrolls immediately, keeps the link private and opens a waitlist when the group fills',async()=>{
    await choose('none')
    const group='90000000-0000-4000-8000-000000000020'
    const link='https://chat.whatsapp.com/MockInvite1234'
    await pg.query("insert into public.cohorts(id,course_id,name,capacity,price,enrollment,whatsapp) values ($1,$2,'1',1,7000,'open',$3)",[group,other,link])
    const reserve=(id:string,email:string,wait=false)=>pg.query<{id:string;state:string;amount:number}>(
      "select * from public.enroll_without_payment($1,'Синтетический педагог',$2,'+77000000001','Учебный район',true,$3)",[id,email,wait])
    await choose('anon')
    await expect(reserve(group,'anon@example.test')).rejects.toThrow(/permission denied/)
    await expect(pg.query('select whatsapp from public.cohorts')).rejects.toThrow(/permission denied/)
    await expect(submit(other,'legacy@example.test')).rejects.toThrow('use_course_enrollment')
    await pg.exec('reset role; set role service_role')
    const [entry]=(await reserve(group,'first@example.test')).rows
    expect(entry).toMatchObject({state:'confirmed',amount:0})
    await expect(reserve(group,'full@example.test')).rejects.toThrow('group_full')
    await choose('anon')
    expect((await pg.query('select * from public.enrollment_receipt($1)',[entry.id])).rows).toEqual([{state:'confirmed',whatsapp:link,can_resume:false}])
    const [{id:next}]=(await pg.query<{id:string}>("select id from public.available_cohorts($1) where enrollment='next'",[other])).rows
    await pg.exec('reset role; set role service_role')
    const [queued]=(await reserve(next,'queued@example.test',true)).rows
    await choose('anon')
    expect((await pg.query('select * from public.enrollment_receipt($1)',[queued.id])).rows).toEqual([{state:'waitlist',whatsapp:null,can_resume:false}])
    await choose('authenticated',teacher)
    expect((await pg.query('select id from public.enrollments')).rows).toEqual([])
    await expect(pg.query("select public.mark_learning($1,'started',null,null)",[entry.id])).rejects.toThrow('forbidden')
    await choose('authenticated',admin)
    await pg.query("select public.mark_learning($1,'started','2026-12-17',true)",[entry.id])
    expect((await pg.query('select present from public.attendance')).rows).toEqual([{present:true}])
    await pg.query('update public.cohorts set capacity=2 where id=$1',[group])
    await pg.exec('reset role; set role service_role')
    await reserve(group,'second@example.test')
    await choose('authenticated',admin)
    await expect(pg.query('update public.cohorts set capacity=1 where id=$1',[group])).rejects.toThrow('capacity_conflict')
    await pg.query("update public.cohorts set enrollment='open' where id=$1",[next])
    await pg.exec('reset role; set role service_role')
    expect((await pg.query('select state from public.resume_enrollment($1)',[queued.id])).rows).toEqual([{state:'confirmed'}])
  })
})
