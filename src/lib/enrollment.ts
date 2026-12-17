import {isDemo,supabase} from './api'
import {demoData} from './demo'

export type Cohort={id:string;course_id:string;teacher_id:string|null;name:string;price:number;capacity:number;starts_on:string|null;enrollment:'open'|'next'|'closed';whatsapp:string}
export type Availability=Pick<Cohort,'id'|'course_id'|'name'|'price'|'starts_on'|'enrollment'>&{available:number}
export type EnrollmentState='waitlist'|'held'|'confirmed'|'failed'
export type Training='registered'|'started'|'completed'
export type Signup={group:string;name:string;email:string;phone:string;district:string;consent:boolean;waitlist:boolean}
export type Learner=Pick<Signup,'name'|'email'|'phone'|'district'>&{id:string;cohort_id:string;state:EnrollmentState;training:Training;amount:number;created_at:string;paid_at:string|null}
export type Attendance={enrollment_id:string;day:string;present:boolean}
export type Contact={id:string;course_id:string;name:string;phone:string}
export const accessRights=['courses','groups','learners','attendance','reports'] as const
export type AccessRight=typeof accessRights[number]
type Local={groups:Cohort[];learners:Learner[];attendance:Attendance[];contacts:Contact[]}
const key='orleu-enrollment-v1'
const sample=demoData.courses.find(c=>c.slug==='preschool-environment')
const groups:Cohort[]=sample?[
  {id:'00000000-0000-4000-8000-000000000201',course_id:sample.id,teacher_id:null,name:'01',price:10000,capacity:3,starts_on:null,enrollment:'open',whatsapp:''},
  {id:'00000000-0000-4000-8000-000000000202',course_id:sample.id,teacher_id:null,name:'02',price:10000,capacity:4,starts_on:null,enrollment:'next',whatsapp:''},
]:[]
function store():Local{
  const stored=sessionStorage.getItem(key)
  return stored?JSON.parse(stored):{groups:structuredClone(groups),learners:[],attendance:[],contacts:[]}
}
const save=(state:Local)=>sessionStorage.setItem(key,JSON.stringify(state))
function database(){
  if(!supabase) throw new Error('configuration')
  return supabase
}
function result<T>(response:{data:T;error:{message:string}|null}){
  if(response.error) throw new Error(response.error.message)
  return response.data
}
export function indicator(group:Availability){
  if(group.enrollment==='next') return 'next'
  if(group.enrollment==='closed'||group.available<=0) return 'closed'
  return group.available<=3?'few':'open'
}
export async function visibleGroups(course?:string):Promise<Availability[]>{
  if(!isDemo) return result(await database().rpc('available_cohorts',{p_course:course??null}))
  return localAvailability(store(),course)
}
function localAvailability(data:Local,course?:string):Availability[]{
  return data.groups.filter(g=>!course||g.course_id===course).map(g=>({
    id:g.id,course_id:g.course_id,name:g.name,price:g.price,starts_on:g.starts_on,enrollment:g.enrollment,
    available:g.capacity-data.learners.filter(r=>r.cohort_id===g.id&&['held','confirmed'].includes(r.state)).length,
  }))
}
export async function responsible(course:string):Promise<Contact[]>{
  if(isDemo) return store().contacts.filter(c=>c.course_id===course)
  return result(await database().from('course_contacts').select('*').eq('course_id',course))??[]
}
type Order={id?:string;state?:EnrollmentState;code?:string}
export async function signup(values:Signup):Promise<Order>{
  if(!isDemo) return result(await database().functions.invoke<Order>('enrollment',{body:values}))??{code:'error'}
  const data=store()
  const group=localAvailability(data).find(x=>x.id===values.group)
  if(!group||group.enrollment!==(values.waitlist?'next':'open')||(!values.waitlist&&group.available<=0)) return {code:'group_full'}
  // No await between reading the current state and committing changes.
  const state:EnrollmentState=values.waitlist?'waitlist':'confirmed'
  if(data.learners.some(r=>r.cohort_id===group.id&&r.email===values.email&&r.state!=='failed')) return {code:'already_registered'}
  const id=crypto.randomUUID()
  const {name,email,phone,district}=values
  data.learners.push({id,cohort_id:group.id,name,email,phone,district,state,training:'registered',amount:0,
    created_at:new Date().toISOString(),paid_at:null})
  if(!values.waitlist&&!localAvailability(data,group.course_id).some(g=>g.enrollment==='next'||(g.enrollment==='open'&&g.available>0))){
    const previous=data.groups.find(g=>g.id===group.id)
    if(previous) data.groups.push({...previous,id:crypto.randomUUID(),name:previous.name.slice(0,85)+' / +1',enrollment:'next',starts_on:null,whatsapp:''})
  }
  save(data)
  return {id,state}
}
export async function receipt(id:string):Promise<{state:EnrollmentState;whatsapp:string|null;can_resume:boolean}|null>{
  if(!isDemo) return result(await database().rpc('enrollment_receipt',{p_id:id}).maybeSingle())
  const data=store()
  const learner=data.learners.find(r=>r.id===id)
  if(!learner) return null
  return {state:learner.state,can_resume:learner.state==='waitlist'&&localAvailability(data).some(g=>g.id===learner.cohort_id&&g.enrollment==='open'&&g.available>0),whatsapp:learner.state==='confirmed'?data.groups.find(g=>g.id===learner.cohort_id)?.whatsapp||null:null}
}
export async function resumeEnrollment(id:string):Promise<Order>{
  if(!isDemo) return result(await database().functions.invoke<Order>('enrollment',{body:{receipt:id}}))??{code:'error'}
  const data=store()
  const learner=data.learners.find(r=>r.id===id&&r.state==='waitlist')
  const group=localAvailability(data).find(g=>g.id===learner?.cohort_id&&g.enrollment==='open'&&g.available>0)
  if(!learner||!group) return {code:'group_full'}
  learner.id=crypto.randomUUID();learner.state='confirmed';learner.amount=0
  save(data)
  return {id:learner.id,state:learner.state}
}
export async function manageGroups():Promise<Cohort[]>{
  if(isDemo) return store().groups
  return result(await database().from('cohorts').select('*').order('name'))??[]
}
export async function upsertGroup(group:Omit<Cohort,'id'>,id?:string){
  if(!isDemo){
    const db=database().from('cohorts')
    result(id?await db.update(group).eq('id',id).select('id').single():await db.insert(group))
    return
  }
  const data=store()
  if(id){
    if(group.capacity<data.learners.filter(r=>r.cohort_id===id&&['confirmed','held'].includes(r.state)).length) throw Error('capacity_conflict')
    data.groups=data.groups.map(g=>g.id===id?{...group,id}:g)
  }else data.groups.push({...group,id:crypto.randomUUID()})
  save(data)
}
export async function deleteGroup(id:string){
  if(!isDemo){result(await database().from('cohorts').delete().eq('id',id).select('id').single());return}
  const data=store()
  if(data.learners.some(r=>r.cohort_id===id)) throw Error('group_in_use')
  data.groups=data.groups.filter(g=>g.id!==id)
  save(data)
}
export async function manageContacts():Promise<Contact[]>{
  if(isDemo) return store().contacts
  return result(await database().from('course_contacts').select('*'))??[]
}
export async function saveContact(contact:Omit<Contact,'id'>,id?:string){
  if(!isDemo){const db=database().from('course_contacts');result(id?await db.update(contact).eq('id',id):await db.insert(contact));return}
  const data=store()
  if(id) data.contacts=data.contacts.map(c=>c.id===id?{...contact,id}:c)
  else data.contacts.push({...contact,id:crypto.randomUUID()})
  save(data)
}
export async function deleteContact(id:string){
  if(!isDemo){result(await database().from('course_contacts').delete().eq('id',id));return}
  const data=store()
  data.contacts=data.contacts.filter(c=>c.id!==id)
  save(data)
}
async function fetchAll<T>(page:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:{message:string}|null}>){
  const rows:T[]=[]
  for(let from=0;;from+=500){
    const next=result(await page(from,from+499))??[]
    rows.push(...next)
    if(next.length<500) return rows
  }
}
export async function learning(){
  if(isDemo){const {learners,attendance,groups}=store();return {learners,attendance,groups}}
  const [learners,attendance,groups]=await Promise.all([
    fetchAll<Learner>((a,b)=>database().from('enrollments').select('*').order('id').range(a,b)),
    fetchAll<Attendance>((a,b)=>database().from('attendance').select('*').order('enrollment_id').order('day').range(a,b)),
    manageGroups(),
  ])
  return {learners,attendance,groups}
}
export async function markLearning(id:string,training:Training|null,day:string|null,present:boolean|null){
  if(!isDemo){result(await database().rpc('mark_learning',{p_id:id,p_training:training,p_day:day,p_present:present}));return}
  const data=store()
  const learner=data.learners.find(r=>r.id===id&&r.state==='confirmed')
  if(!learner) throw Error('forbidden')
  if(training) learner.training=training
  if(day&&present!==null){
    data.attendance=data.attendance.filter(a=>a.enrollment_id!==id||a.day!==day)
    data.attendance.push({enrollment_id:id,day,present})
  }
  save(data)
}
