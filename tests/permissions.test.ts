import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {afterAll,beforeAll,describe,expect,it} from 'vitest'

let pg:PGlite
const admin='90000000-0000-4000-8000-000000000001'
const teacher='90000000-0000-4000-8000-000000000002'
const linked='90000000-0000-4000-8000-000000000003'
const cashier='90000000-0000-4000-8000-000000000008'
const methodist='90000000-0000-4000-8000-000000000009'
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
    create role anon; create role authenticated; create role service_role bypassrls;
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
  for(const file of ['20261217000600_enrollment.sql','20261217000700_staff_access.sql','20261217000800_reconciliation.sql','20261217000900_next_cohort.sql','20261217001000_direct_enrollment.sql','20261217001100_staff_service_grants.sql',
    '20261218000100_staff_role.sql','20261218000200_paid_enrollment.sql'])
    await pg.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'))
  await pg.exec(await readFile(new URL('../supabase/seed.sql',import.meta.url),'utf8'))
  await pg.exec(`
    insert into auth.users values ('${admin}'),('${teacher}'),('${cashier}'),('${methodist}');
    insert into public.profiles(id,role) values ('${admin}','admin'),('${teacher}','teacher');
    insert into public.profiles(id,role,permissions) values ('${cashier}','staff','{payments}'),('${methodist}','staff','{courses,groups,learners,tabs,contacts}');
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

  const group='90000000-0000-4000-8000-000000000020'
  const link='https://chat.whatsapp.com/MockInvite1234'
  const payment='https://beles.orleu.edu.kz/courses/course/79/'
  const service=async()=>{await choose('none');await pg.exec('set role service_role')}
  const register=async(cohort:string,email:string,consent=true)=>{
    await service()
    return (await pg.query<{id:string;state:string;amount:number}>(
      "select * from public.register_learner($1,'Синтетический педагог',$2,'+77000000001','akmola','Учебный район','school','','Учитель',$3)",[cohort,email,consent])).rows[0]
  }
  const receipt=async(id:string)=>{
    await choose('anon')
    return (await pg.query<Record<string,unknown>>('select state,whatsapp,payment_url,expired,can_resume from public.enrollment_receipt($1)',[id])).rows[0]
  }
  const pay=(id:string,reference:string,success=true)=>pg.query('select public.confirm_payment($1,$2,$3)',[id,success,reference])
  it('holds a seat, reveals the chat only after confirmed payment and offers the next cohort',async()=>{
    await choose('none')
    await pg.query("insert into public.cohorts(id,course_id,name,capacity,price,enrollment,whatsapp,payment_url) values ($1,$2,'01',1,7000,'open',$3,$4)",[group,other,link,payment])
    await choose('anon')
    await expect(pg.query("select * from public.register_learner($1,'Имя','a@example.test','+77000000001','','Район','','','',true)",[group])).rejects.toThrow(/permission denied/)
    await expect(pay(group,'R-1')).rejects.toThrow(/permission denied/)
    await expect(pg.query('select whatsapp from public.cohorts')).rejects.toThrow(/permission denied/)
    await expect(submit(other,'legacy@example.test')).rejects.toThrow('use_course_enrollment')
    await expect(register(group,'first@example.test',false)).rejects.toThrow('invalid_enrollment')
    const entry=await register(group,'first@example.test')
    expect(entry).toMatchObject({state:'held',amount:7000})
    await expect(register(group,'first@example.test')).rejects.toThrow('already_registered')
    await expect(register(group,'full@example.test')).rejects.toThrow('group_full')
    expect(await receipt(entry.id)).toEqual({state:'held',whatsapp:null,payment_url:payment,expired:false,can_resume:false})
    expect((await pg.query('select name,available,enrollment from public.available_cohorts($1)',[other])).rows)
      .toEqual([{name:'01',available:0,enrollment:'open'},{name:'02',available:1,enrollment:'next'}])

    for(const user of [methodist,teacher]){
      await choose('authenticated',user)
      expect((await pg.query('select id from public.enrollments')).rows).toEqual([])
      await expect(pay(entry.id,'R-1')).rejects.toThrow('forbidden')
    }
    await choose('authenticated',cashier)
    expect((await pg.query('select id from public.enrollments')).rows).toEqual([{id:entry.id}])
    await expect(pg.exec("update public.enrollments set state='confirmed'")).rejects.toThrow(/permission denied/)
    await expect(pay(entry.id,' ')).rejects.toThrow('invalid_reference')
    await pay(entry.id,'R-100')
    await expect(pay(entry.id,'R-101')).rejects.toThrow('not_pending')
    expect(await receipt(entry.id)).toEqual({state:'confirmed',whatsapp:link,payment_url:null,expired:false,can_resume:false})
    await choose('authenticated',methodist)
    expect((await pg.query('select name from public.enrollments')).rows).toHaveLength(1)
    await expect(pg.query("select public.mark_learning($1,'started',null,null)",[entry.id])).rejects.toThrow('forbidden')
    await choose('authenticated',admin)
    await pg.query("select public.mark_learning($1,'started','2026-12-18',true)",[entry.id])
    expect((await pg.query('select present from public.attendance')).rows).toEqual([{present:true}])
  })
  it('releases expired holds without overbooking and rejects a reused receipt',async()=>{
    await choose('authenticated',admin)
    await pg.query('update public.cohorts set capacity=2 where id=$1',[group])
    const late=await register(group,'late@example.test')
    await choose('authenticated',admin)
    await expect(pg.query('update public.cohorts set capacity=1 where id=$1',[group])).rejects.toThrow('capacity_conflict')
    await choose('none')
    await pg.query("update public.enrollments set held_until=now()-interval '1 minute' where id=$1",[late.id])
    expect(await receipt(late.id)).toMatchObject({state:'held',expired:true,payment_url:null})
    const second=await register(group,'second@example.test')
    await choose('authenticated',cashier)
    await expect(pay(late.id,'R-200')).rejects.toThrow('group_full')
    await expect(pay(second.id,'R-100')).rejects.toThrow('duplicate_reference')
    await pay(second.id,'',false)
    expect(await receipt(second.id)).toMatchObject({state:'failed',whatsapp:null})
    await choose('authenticated',cashier)
    await pay(late.id,'R-200')
    expect(await receipt(late.id)).toMatchObject({state:'confirmed',whatsapp:link})
  })
  it('accepts paid registration for the next cohort and converts an earlier waitlist entry',async()=>{
    await choose('none')
    const {id:next}=(await pg.query<{id:string}>("select id from public.cohorts where course_id=$1 and enrollment='next'",[other])).rows[0]
    const queued=(await pg.query<{id:string}>("insert into public.enrollments(cohort_id,name,email,phone,district,state,amount) values ($1,'Синтетический педагог','queued@example.test','+77000000001','Учебный район','waitlist',0) returning id",[next])).rows[0]
    expect(await receipt(queued.id)).toMatchObject({state:'waitlist',can_resume:true})
    await service()
    expect((await pg.query('select state,amount from public.resume_enrollment($1)',[queued.id])).rows).toEqual([{state:'held',amount:7000}])
    await choose('authenticated',admin)
    await pg.query("update public.cohorts set enrollment='closed' where id=$1",[next])
    await expect(register(next,'closed@example.test')).rejects.toThrow('group_unavailable')
    await choose('none')
    const free='90000000-0000-4000-8000-000000000021'
    await pg.query("insert into public.cohorts(id,course_id,name,capacity,price,enrollment,whatsapp) values ($1,$2,'free',5,0,'open',$3)",[free,other,link])
    expect((await register(free,'free@example.test')).state).toBe('confirmed')
  })
  it('publishes the customer address instead of placeholders',async()=>{
    await choose('anon')
    const {rows:[row]}=await pg.query<{address_ru:string;address_kk:string;phone:string}>('select address_ru,address_kk,phone from public.site_settings')
    expect(row.address_ru).toContain('Абая, 71')
    expect(row.address_kk).toContain('Абай к-сі, 71')
    expect(row.phone).toBe('+7 (7162) 25-46-50')
  })
  it('lets the staff function create accounts and change rights',async()=>{
    const created='90000000-0000-4000-8000-000000000010'
    await choose('none')
    await pg.query('insert into auth.users values ($1)',[created])
    await service()
    await pg.query("insert into public.profiles(id,role,name,permissions,password_change_required) values ($1,'staff','Демо','{reports}',true)",[created])
    await pg.query("select public.update_staff_access($1,$2,'staff',false,'{payments,contacts}',null)",[admin,created])
    await pg.query("update public.profiles set name='Демо сотрудник' where id=$1",[created])
    expect((await pg.query('select role,name,permissions from public.profiles where id=$1',[created])).rows).toEqual([{role:'staff',name:'Демо сотрудник',permissions:['payments','contacts']}])
    await choose('authenticated',created)
    expect((await pg.query('select id from public.enrollments')).rows).toEqual([])
  })
  it('lets the administrator manage every reference section directly',async()=>{
    await choose('authenticated',admin)
    const insert=async(table:string,row:Record<string,unknown>)=>{
      const keys=Object.keys(row)
      return (await pg.query<{id:string}>(`insert into public.${table}(${keys.join()}) values (${keys.map((_,i)=>'$'+(i+1)).join()}) returning id`,Object.values(row))).rows[0].id
    }
    const names={name_ru:'Тест 2',name_kk:'Тест 2'}
    const person=await insert('teachers',{...names,position_ru:'',position_kk:'',specialty_ru:'',specialty_kk:'',bio_ru:'',bio_kk:'',photo:'',published:true})
    const category=await insert('categories',names)
    const tab=await insert('catalog_tabs',{slug:'extra',title_ru:'Ещё',title_kk:'Тағы',filter_mode:'custom',sort_order:9,visible:true})
    const contact=await insert('course_contacts',{name:'Демо 2',phone:'77000000003',position_ru:'Методист',position_kk:'Әдіскер',course_id:null})
    await pg.query('update public.catalog_tabs set sort_order=1 where id=$1',[tab])
    await pg.query(`insert into public.site_settings select * from public.site_settings on conflict(id) do update set applications_enabled=true`)
    const course={slug:'full-setup',title_ru:'Курс',title_kk:'Курс',description_ru:'',description_kk:'',category_id:category,tab_id:tab,kind:'course',format:'online',status:'published',
      image:'',payment_url:payment,featured:false,demo:false}
    const {id}=(await pg.query<{id:string}>('select public.save_course(null,$1,$2,$3) as id',[JSON.stringify(course),'[{"hours":36,"price":21000}]','{'+person+'}'])).rows[0]
    await expect(pg.query('delete from public.teachers where id=$1',[person])).rejects.toThrow(/foreign key/)
    await expect(pg.query('delete from public.categories where id=$1',[category])).rejects.toThrow(/foreign key/)
    await expect(pg.query('select public.save_course(null,$1,$2,$3)',[JSON.stringify(course),'[{"hours":36,"price":21000}]','{}'])).rejects.toThrow(/courses_slug_key/)
    expect((await pg.query('select public.remove_course($1) as archived',[id])).rows).toEqual([{archived:false}])
    for(const [table,row] of [['teachers',person],['categories',category],['catalog_tabs',tab],['course_contacts',contact]]) await pg.query(`delete from public.${table} where id=$1`,[row])
  })
  it('limits office staff to granted rights',async()=>{
    const cohort="insert into public.cohorts(course_id,name,capacity,price,enrollment) values ($1,'office',5,0,'closed')"
    const contact="insert into public.course_contacts(name,phone,position_ru,position_kk) values('Демо','','Методист','Әдіскер')"
    await choose('authenticated',methodist)
    expect((await pg.query('select id from public.courses where id=$1',[hidden])).rows).toHaveLength(1)
    await pg.query(cohort,[hidden])
    await pg.exec(contact)
    await pg.exec("update public.catalog_tabs set visible=false where slug='paid-courses'")
    await pg.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['course-covers','cover.jpg'])
    await expect(pg.query("update public.cohorts set payment_url='https://example.test/pay' where id=$1",[group])).rejects.toThrow(/official_payment_url/)
    await expect(pg.query("update public.cohorts set starts_on='2027-02-02',ends_on='2027-02-01' where id=$1",[group])).rejects.toThrow(/cohort_period/)
    await expect(pg.exec("update public.profiles set permissions='{payments}'")).rejects.toThrow(/permission denied/)
    expect((await pg.query('update public.site_settings set applications_enabled=false returning id')).rows).toEqual([])
    await choose('authenticated',cashier)
    await expect(pg.query(cohort,[hidden])).rejects.toThrow(/row-level security/)
    await expect(pg.exec(contact)).rejects.toThrow(/row-level security/)
    await expect(pg.query('insert into storage.objects(bucket_id,name) values ($1,$2)',['course-covers','bad.jpg'])).rejects.toThrow(/row-level security/)
    await expect(pg.query('select public.remove_course($1)',[hidden])).rejects.toThrow('Forbidden')
    await choose('none')
    await pg.query('update public.profiles set blocked=true where id=$1',[cashier])
    await choose('authenticated',cashier)
    expect((await pg.query('select id from public.enrollments')).rows).toEqual([])
    await choose('anon')
    expect((await pg.query('select name from public.course_contacts')).rows).toEqual([{name:'Демо'}])
  })
})
