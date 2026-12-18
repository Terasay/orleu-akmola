import {createClient} from '@supabase/supabase-js'
import {adminId,coordinatorId,teacherId,demoData} from './demo'
import {allowed,corporateEmail,type AccessRight} from './model'
import type {Application,Audit,CatalogTab,Category,Course,Data,Settings,Staff,Status,Teacher} from './model'

export const initialInvite=/(?:^|[&#])type=(invite|recovery)(?:&|$)/.test(window.location.hash)
const mode=import.meta.env.VITE_PORTAL_MODE
export const isDemo=mode==='demo'||(!mode&&!import.meta.env.VITE_SUPABASE_URL&&!import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
const url=import.meta.env.VITE_SUPABASE_URL
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase=!isDemo&&url&&key ? createClient(url,key) : null
const server=()=>{
  if(!supabase) throw new Error('configuration')
  return supabase
}
const db = <T>({data,error}:{data:T;error:{message:string}|null})=>{
  if(error) throw new Error(error.message)
  return data
}
// A server function explains a refusal with a code in its response body.
export async function callFunction<T>(name:string,body:object):Promise<T>{
  const {data,error}=await server().functions.invoke(name,{body})
  if(!error) return data
  const details=error.context instanceof Response?await error.context.json().catch(()=>null):null
  throw new Error(details?.code||error.message)
}
type DemoStore = Data & { applications:Application[]; staff:Staff[]; audit:Audit[] }
export const demoAccounts:Staff[]=[
  {id:adminId,role:'admin',email:'admin@example.test'},
  {id:coordinatorId,role:'staff',email:'coordinator@example.test',permissions:['courses','groups','payments','learners','attendance','reports']},
  {id:teacherId,role:'teacher',email:'teacher@example.test'},
]
const demoStorageKey='orleu-demo-v4'
function readDemo():DemoStore{
  const value=sessionStorage.getItem(demoStorageKey)
  return value?JSON.parse(value):{...structuredClone(demoData),applications:[],staff:demoAccounts,audit:[]}
}
function mutateDemo(change:(data:DemoStore)=>void){
  const data=readDemo()
  change(data)
  sessionStorage.setItem(demoStorageKey,JSON.stringify(data))
}
export function demoStaff(){
  const id=sessionStorage.getItem('orleu-staff')
  return readDemo().staff.find(staff=>staff.id===id)||null
}
export function chooseDemo(staff:Staff|null){
  if(staff) sessionStorage.setItem('orleu-staff',staff.id)
  else sessionStorage.removeItem('orleu-staff')
  window.dispatchEvent(new Event('orleu-auth'))
}
const owns=(data:DemoStore,staff:Staff,course:Course|undefined)=>!!course?.teacherIds.some(
  id=>data.teachers.some(teacher=>teacher.id===id&&teacher.profile_id===staff.id))
function requireDemo(role?:Staff['role']){
  const staff=demoStaff()
  if(!staff||(role&&staff.role!==role)) throw new Error('forbidden')
  return staff
}
function requireDemoRight(right:AccessRight){
  const staff=requireDemo()
  if(staff.role==='teacher'||!allowed(staff,right)) throw new Error('forbidden')
}
function auditDemo(data:DemoStore,entity:string,operation:string,id:string){
  const staff=demoStaff()
  if(staff&&staff.role!=='teacher') data.audit.unshift({id:Date.now(),actor_id:staff.id,entity,operation,entity_id:id,created_at:new Date().toISOString()})
}
const teacherColumns='id,name_ru,name_kk,position_ru,position_kk,specialty_ru,specialty_kk,bio_ru,bio_kk,photo,published'
const courseColumns='*,course_variants(hours,price),course_teachers(teacher_id,is_lead)'
type CourseRow=Omit<Course,'variants'|'teacherIds'>&{course_variants:Course['variants'];course_teachers:{teacher_id:string;is_lead:boolean}[]}
const mapCourse=({course_variants,course_teachers,...course}:CourseRow):Course=>({...course,
  variants:course_variants.sort((a,b)=>a.hours-b.hours||a.price-b.price),
  teacherIds:course_teachers.sort((a,b)=>Number(b.is_lead)-Number(a.is_lead)).map(x=>x.teacher_id),
})
// Explicit pages avoid PostgREST's per-response row limit.
async function pages<T>(get:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>) {
  const result:T[]=[]
  for(let from=0;;from+=500){
    const batch=db(await get(from,from+499))??[]
    result.push(...batch)
    if(batch.length<500) return result
  }
}
export async function readData(staff?:Staff):Promise<Data>{
  if(isDemo){
    const data=readDemo()
    const visible=staff&&staff.role!=='teacher'?data.courses:staff?data.courses.filter(c=>owns(data,staff,c)):data.courses.filter(c=>c.status==='published')
    return {courses:visible,categories:data.categories,tabs:[...data.tabs].sort((a,b)=>a.sort_order-b.sort_order),settings:data.settings,
      teachers:data.teachers.filter(t=>(staff&&staff.role!=='teacher')||t.published||t.profile_id===staff?.id)}
  }
  const client=server()
  const own=staff?.role==='teacher' ? db(await client.from('teachers').select('id').eq('profile_id',staff.id).maybeSingle()) : null
  const owned=own?await pages<{course_id:string}>((from,to)=>client.from('course_teachers').select('course_id')
    .eq('teacher_id',own.id).order('course_id').range(from,to)):[]
  const [courses,categories,tabs,teachers,settings]=await Promise.all([
    staff?.role==='teacher'&&!owned.length?[]:pages<CourseRow>((from,to)=>{
      let query=client.from('courses').select(courseColumns)
      if(!staff) query=query.eq('status','published')
      if(staff?.role==='teacher') query=query.in('id',owned.map(x=>x.course_id))
      return query.order('created_at',{ascending:false}).order('id').range(from,to)
    }),
    pages<Category>((from,to)=>client.from('categories').select('*').order('id').range(from,to)),
    pages<CatalogTab>((from,to)=>client.from('catalog_tabs').select('*').order('sort_order').order('id').range(from,to)),
    pages<Teacher>((from,to)=>{
      let query=client.from('teachers').select(staff?'*':teacherColumns)
      if(!staff) query=query.eq('published',true)
      return query.order('id').range(from,to).overrideTypes<Teacher[],{merge:false}>()
    }),
    client.from('site_settings').select('*').eq('id',1).maybeSingle(),
  ])
  return {courses:courses.map(mapCourse),categories,tabs,teachers,settings:db(settings)}
}
export async function applications(){
  if(isDemo){
    const staff=requireDemo()
    const data=readDemo()
    return data.applications.filter(a=>staff.role!=='teacher'||owns(data,staff,data.courses.find(c=>c.id===a.course_id)))
  }
  return pages<Application>((from,to)=>server().from('applications').select('*')
    .order('created_at',{ascending:false}).order('id').range(from,to))
}
export async function changeStatus(id:string,status:Status){
  if(isDemo){
    const staff=requireDemo()
    mutateDemo(data=>{
      const row=data.applications.find(a=>a.id===id)
      if(!row||staff.role==='teacher'&&!owns(data,staff,data.courses.find(c=>c.id===row.course_id))) throw new Error('forbidden')
      row.status=status
      auditDemo(data,'applications','UPDATE',id)
    })
    return
  }
  db(await server().from('applications').update({status}).eq('id',id).select('id').single())
}
export async function saveCourse(course:Course,cover?:File){
  if(isDemo) requireDemoRight('courses')
  const uploaded=cover?await uploadPhoto(cover,'course-covers'):''
  if(uploaded) course={...course,image:uploaded}
  const {id,variants,teacherIds,...fields}=course
  if(isDemo){
    mutateDemo(data=>{
      if(data.courses.some(c=>c.slug===course.slug&&c.id!==id)) throw new Error('duplicateSlug')
      const next={...course,id:id||crypto.randomUUID()}
      data.courses=[next,...data.courses.filter(c=>c.id!==id)]
      auditDemo(data,'courses',id?'UPDATE':'INSERT',next.id)
    })
    return
  }
  try {
    db(await server().rpc('save_course',{p_id:id||null,p_course:fields,p_variants:variants,p_teachers:teacherIds}))
  } catch(error) {
    if(uploaded) await server().storage.from('course-covers').remove([uploaded.split('/').pop()!])
    throw error
  }
}
export async function removeCourse(id:string){
  if(isDemo){
    requireDemoRight('courses')
    mutateDemo(data=>{
      const course=data.courses.find(c=>c.id===id)
      if(!course) return
      if(data.applications.some(a=>a.course_id===id)) course.status='archived'
      else data.courses=data.courses.filter(c=>c.id!==id)
      auditDemo(data,'courses',course.status==='archived'?'UPDATE':'DELETE',id)
    })
    return
  }
  db(await server().rpc('remove_course',{p_id:id}))
}
export async function updateDescription(id:string,ru:string,kk:string){
  if(isDemo){
    const staff=requireDemo('teacher')
    mutateDemo(data=>{
      const course=data.courses.find(c=>c.id===id)
      if(!course||!owns(data,staff,course)) throw new Error('forbidden')
      course.description_ru=ru
      course.description_kk=kk
    })
    return
  }
  db(await server().rpc('update_course_description',{p_id:id,p_ru:ru,p_kk:kk}))
}
export async function saveCategory(item:Category){
  const {id,...fields}=item
  if(isDemo){
    requireDemoRight('courses')
    mutateDemo(data=>{
      const next={...item,id:id||crypto.randomUUID()}
      const index=data.categories.findIndex(x=>x.id===id)
      if(index<0) data.categories.push(next)
      else data.categories[index]=next
      auditDemo(data,'categories',id?'UPDATE':'INSERT',next.id)
    })
    return
  }
  db(id?await server().from('categories').update(fields).eq('id',id):await server().from('categories').insert(fields))
}
export async function removeCategory(id:string){
  if(isDemo){
    requireDemoRight('courses')
    mutateDemo(data=>{
      if(data.courses.some(c=>c.category_id===id)) throw new Error('inUse')
      data.categories=data.categories.filter(c=>c.id!==id)
      auditDemo(data,'categories','DELETE',id)
    })
    return
  }
  db(await server().from('categories').delete().eq('id',id))
}
export async function saveTab(item:CatalogTab){
  const {id,...fields}=item
  if(isDemo){
    requireDemoRight('tabs')
    mutateDemo(data=>{
      if(data.tabs.some(x=>x.slug===item.slug&&x.id!==id)) throw new Error('duplicateSlug')
      const next={...item,id:id||crypto.randomUUID()}
      const index=data.tabs.findIndex(x=>x.id===id)
      if(index<0) data.tabs.push(next)
      else data.tabs[index]=next
      auditDemo(data,'catalog_tabs',id?'UPDATE':'INSERT',next.id)
    })
    return
  }
  db(id?await server().from('catalog_tabs').update(fields).eq('id',id):await server().from('catalog_tabs').insert(fields))
}
export async function removeTab(id:string){
  if(isDemo){
    requireDemoRight('tabs')
    mutateDemo(data=>{
      data.tabs=data.tabs.filter(t=>t.id!==id)
      data.courses.forEach(c=>{if(c.tab_id===id) c.tab_id=null})
      auditDemo(data,'catalog_tabs','DELETE',id)
    })
    return
  }
  db(await server().from('catalog_tabs').delete().eq('id',id))
}
export async function reorderTabs(orderedIds:string[]){
  if(isDemo){
    requireDemoRight('tabs')
    mutateDemo(data=>{
      orderedIds.forEach((tabId,idx)=>{
        const row=data.tabs.find(t=>t.id===tabId)
        if(row) row.sort_order=idx+1
      })
      auditDemo(data,'catalog_tabs','UPDATE',orderedIds[0]||'')
    })
    return
  }
  await Promise.all(orderedIds.map((tabId,idx)=>
    server().from('catalog_tabs').update({sort_order:idx+1}).eq('id',tabId).then(db)
  ))
}
const mimeExtensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}
async function uploadPhoto(file:File,folder:'teacher-photos'|'course-covers'){
  const extension=mimeExtensions[file.type]
  if(!extension||file.size>5*1024*1024) throw new Error('photoInvalid')
  if(isDemo){
    if(file.size>750*1024) throw new Error('photoInvalid')
    return new Promise<string>((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(String(reader.result))
      reader.onerror=reject
      reader.readAsDataURL(file)
    })
  }
  const bucket=server().storage.from(folder)
  const name=crypto.randomUUID()+'.'+extension
  db(await bucket.upload(name,file,{contentType:file.type}))
  return bucket.getPublicUrl(name).data.publicUrl
}
export async function saveTeacher(item:Teacher,photo?:File){
  if(isDemo) requireDemo('admin')
  const {id,profile_id,...fields}=item
  if(photo) fields.photo=await uploadPhoto(photo,'teacher-photos')
  if(isDemo){
    mutateDemo(data=>{
      const next={...fields,profile_id,id:id||crypto.randomUUID()}
      const index=data.teachers.findIndex(x=>x.id===id)
      if(index<0) data.teachers.push(next)
      else data.teachers[index]=next
      auditDemo(data,'teachers',id?'UPDATE':'INSERT',next.id)
    })
    return
  }
  try {
    db(id?await server().from('teachers').update(fields).eq('id',id):await server().from('teachers').insert(fields))
  } catch(error) {
    if(photo) await server().storage.from('teacher-photos').remove([fields.photo.split('/').pop()!])
    throw error
  }
}
export async function removeTeacher(id:string){
  if(isDemo){
    requireDemo('admin')
    mutateDemo(data=>{
      if(data.courses.some(c=>c.teacherIds.includes(id))) throw new Error('inUse')
      data.teachers=data.teachers.filter(t=>t.id!==id)
      auditDemo(data,'teachers','DELETE',id)
    })
    return
  }
  db(await server().from('teachers').delete().eq('id',id))
}
export async function updateProfile(item:Teacher){
  const {id,name_ru,name_kk,specialty_ru,specialty_kk,bio_ru,bio_kk}=item
  if(isDemo){
    const staff=requireDemo('teacher')
    mutateDemo(data=>{
      const row=data.teachers.find(t=>t.id===id&&t.profile_id===staff.id)
      if(!row) throw new Error('forbidden')
      Object.assign(row,{name_ru,name_kk,specialty_ru,specialty_kk,bio_ru,bio_kk})
    })
    return
  }
  db(await server().rpc('update_public_profile',{p_id:id,p_name_ru:name_ru,p_name_kk:name_kk,p_specialty_ru:specialty_ru,
    p_specialty_kk:specialty_kk,p_bio_ru:bio_ru,p_bio_kk:bio_kk}))
}
export async function saveSettings(settings:Settings){
  if(isDemo){
    requireDemo('admin')
    mutateDemo(data=>{data.settings=settings;auditDemo(data,'site_settings','UPDATE','1')})
    return
  }
  db(await server().from('site_settings').upsert(settings))
}
export async function invite(email:string,id:string){
  if(!corporateEmail.test(email)) throw new Error('corporateOnly')
  if(isDemo){
    requireDemo('admin')
    mutateDemo(data=>{
      const teacher=data.teachers.find(t=>t.id===id)
      if(!teacher||teacher.profile_id||data.staff.some(s=>s.email===email)) throw new Error('profile_unavailable')
      teacher.profile_id=crypto.randomUUID()
      data.staff.push({id:teacher.profile_id,role:'teacher',email})
      auditDemo(data,'profiles','INVITE',teacher.profile_id)
    })
    return
  }
  await callFunction('invite-teacher',{email,teacherId:id})
}
export async function requestPasswordReset(email:string){
  const {error}=await server().auth.resetPasswordForEmail(email,{redirectTo:window.location.origin+'/login'})
  if(error) throw error
}
export async function changeOwnPassword(password:string){
  const {error}=await server().auth.updateUser({password})
  if(error) throw error
}
export async function auditLog(){
  if(isDemo){requireDemo('admin');return readDemo().audit}
  return db(await server().from('audit_logs').select('*').order('id',{ascending:false}).limit(100)) as Audit[]
}
