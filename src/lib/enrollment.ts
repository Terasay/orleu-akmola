import {demoStaff,isDemo,supabase} from './api'
import {demoData} from './demo'
import {allowed} from './model'

export type Cohort={id:string;course_id:string;teacher_id:string|null;self_paced:boolean;name:string;price:number;capacity:number;starts_on:string|null;ends_on:string|null;enrollment:'open'|'next'|'closed';whatsapp:string;payment_url:string}
export type Availability=Omit<Cohort,'whatsapp'|'payment_url'>&{available:number}
export type EnrollmentState='waitlist'|'held'|'confirmed'|'failed'
export const trainings=['registered','started','completed','dropped'] as const
export type Training=typeof trainings[number]
export const regions=['akmola','other'] as const
export const orgTypes=['school','kindergarten','college','other'] as const
export type Signup={group:string;name:string;email:string;phone:string;region:string;district:string;org_type:string;organization:string;position:string;consent:boolean}
export type Learner=Omit<Signup,'group'|'consent'>&{id:string;cohort_id:string;state:EnrollmentState;training:Training;amount:number;created_at:string;paid_at:string|null;held_until:string|null;provider_id:string|null}
export type Attendance={enrollment_id:string;day:string;present:boolean}
export type Contact={id:string;course_id:string|null;name:string;position_ru:string;position_kk:string;phone:string}
export type Receipt={state:EnrollmentState;whatsapp:string|null;can_resume:boolean;expired:boolean;amount:number;payment_url:string|null;cohort:string;course_id:string;slug:string;title_ru:string;title_kk:string}
type Local={groups:Cohort[];learners:Learner[];attendance:Attendance[];contacts:Contact[]}
const key='orleu-enrollment-v2'
const groups:Cohort[]=([
  ['preschool-environment','01',10000,3,'open'],['preschool-environment','02',10000,4,'next'],
  ['special-educational-needs','01',12000,25,'closed'],['special-educational-needs','02',12000,25,'next'],
  ['inclusive-classroom','01',15000,25,'open'],['research-project-activity','01',14000,25,'open'],
  ['global-competencies','01',14000,2,'open'],
] as const).map(([slug,name,price,capacity,enrollment],i)=>({
  id:'00000000-0000-4000-8000-000000000'+(201+i),course_id:demoData.courses.find(c=>c.slug===slug)!.id,teacher_id:null,self_paced:slug==='global-competencies',
  name,price,capacity,starts_on:slug==='inclusive-classroom'?'2027-02-01':null,ends_on:slug==='inclusive-classroom'?'2027-02-12':null,enrollment,whatsapp:'',payment_url:'',
}))
const contacts:Contact[]=[{id:'00000000-0000-4000-8000-000000000301',course_id:null,name:'Сотрудник 01',position_ru:'Координатор курсов',position_kk:'Курстар үйлестірушісі',phone:''}]
function store():Local{
  const stored=sessionStorage.getItem(key)
  return stored?JSON.parse(stored):structuredClone({groups,learners:[],attendance:[],contacts})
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
export const payable=(group:Availability)=>group.enrollment!=='closed'&&group.available>0
export function indicator(group?:Availability){
  if(!group||!payable(group)) return 'closed'
  if(group.enrollment==='next') return 'next'
  return group.available<=3?'few':'open'
}
// The card shows the current cohort. A full or closed one is followed by an offer of the next cohort.
export function courseGroups(groups:Availability[],course:string){
  const own=groups.filter(g=>g.course_id===course)
  const current=own.find(g=>g.enrollment==='open'&&g.available>0)??own.find(g=>g.enrollment!=='next')??own[0]
  return {current,next:current&&!payable(current)?own.find(payable):undefined}
}
export function normalizePhone(value:string){
  let digits=value.replace(/\D/g,'')
  if(digits.length===11&&digits.startsWith('8')) digits='7'+digits.slice(1)
  if(digits.length===10) digits='7'+digits
  return /^[1-9]\d{7,14}$/.test(digits)?digits:''
}
// WhatsApp adds tracking parameters to copied links. Only the invite itself is stored.
export const normalizeInvite=(value:string)=>value.trim().replace(/[?#].*$/,'').replace(/\/$/,'')

const occupied=(data:Local,group:string,except='')=>data.learners.filter(r=>r.cohort_id===group&&r.id!==except&&(r.state==='confirmed'||(r.state==='held'&&!expired(r)))).length
const expired=(learner:Learner)=>!!learner.held_until&&learner.held_until<=new Date().toISOString()
export async function visibleGroups(course?:string):Promise<Availability[]>{
  if(!isDemo) return result(await database().rpc('available_cohorts',{p_course:course??null}))
  return localAvailability(store(),course)
}
function localAvailability(data:Local,course?:string):Availability[]{
  const order={open:0,next:1,closed:2}
  return data.groups.filter(g=>!course||g.course_id===course).map(group=>({
    id:group.id,course_id:group.course_id,teacher_id:group.teacher_id,self_paced:group.self_paced,name:group.name,price:group.price,
    capacity:group.capacity,starts_on:group.starts_on,ends_on:group.ends_on,enrollment:group.enrollment,
    available:Math.max(0,group.capacity-occupied(data,group.id)),
  })).sort((a,b)=>order[a.enrollment]-order[b.enrollment])
}
export async function publicContacts(course?:string):Promise<Contact[]>{
  const rows=isDemo?store().contacts:result(await database().from('course_contacts').select('*').order('name'))??[]
  return rows.filter((c:Contact)=>!c.course_id||c.course_id===course)
}
type Order={id?:string;state?:EnrollmentState;code?:string}
const ordersKey='orleu-orders'
const orders=():Record<string,string>=>{
  try{return JSON.parse(localStorage.getItem(ordersKey)||'{}')}catch{return {}}
}
export const rememberedOrder=(group:string)=>orders()[group]
const remember=(group:string,order:Order)=>{
  if(order.id) localStorage.setItem(ordersKey,JSON.stringify({...orders(),[group]:order.id}))
  return order
}
export async function signup(values:Signup):Promise<Order>{
  if(!isDemo) return remember(values.group,result(await database().functions.invoke<Order>('enrollment',{body:values}))??{code:'error'})
  const data=store()
  const group=localAvailability(data).find(x=>x.id===values.group)
  if(!group||!payable(group)) return {code:'group_full'}
  // No await between reading the current state and committing changes.
  if(data.learners.some(r=>r.cohort_id===group.id&&r.email===values.email&&(r.state==='confirmed'||(r.state==='held'&&!expired(r))))) return {code:'already_registered'}
  const id=crypto.randomUUID()
  const state:EnrollmentState=group.price?'held':'confirmed'
  const {name,email,phone,region,district,org_type,organization,position}=values
  const cohort_id=group.id
  data.learners.push({name,email,phone,region,district,org_type,organization,position,id,cohort_id,state,training:'registered',amount:group.price,created_at:new Date().toISOString(),
    paid_at:null,held_until:group.price?new Date(Date.now()+86400000).toISOString():null,provider_id:null})
  if(group.enrollment==='open'&&!localAvailability(data,group.course_id).some(payable)){
    const previous=data.groups.find(g=>g.id===group.id)
    if(previous) data.groups.push({...previous,id:crypto.randomUUID(),name:/^\d+$/.test(previous.name)?String(Number(previous.name)+1).padStart(previous.name.length,'0'):previous.name.slice(0,85)+' / +1',enrollment:'next',starts_on:null,ends_on:null,whatsapp:''})
  }
  save(data)
  return remember(cohort_id,{id,state})
}
export async function receipt(id:string):Promise<Receipt|null>{
  if(!isDemo) return result(await database().rpc('enrollment_receipt',{p_id:id}).maybeSingle())
  const data=store()
  const learner=data.learners.find(r=>r.id===id)
  const group=data.groups.find(g=>g.id===learner?.cohort_id)
  const course=demoData.courses.find(c=>c.id===group?.course_id)
  if(!learner||!group) return null
  const late=learner.state==='held'&&expired(learner)
  return {state:learner.state,can_resume:false,expired:late,amount:learner.amount,cohort:group.name,course_id:group.course_id,
    slug:course?.slug??'',title_ru:course?.title_ru??'',title_kk:course?.title_kk??'',
    whatsapp:learner.state==='confirmed'?group.whatsapp||null:null,
    payment_url:learner.state==='held'&&!late?group.payment_url||course?.payment_url||null:null}
}
export async function resumeEnrollment(id:string):Promise<Order>{
  return result(await database().functions.invoke<Order>('enrollment',{body:{receipt:id}}))??{code:'error'}
}
function settleDemo(id:string,success:boolean,reference:string){
  const data=store()
  const learner=data.learners.find(r=>r.id===id&&r.state==='held')
  const group=data.groups.find(g=>g.id===learner?.cohort_id)
  if(!learner||!group) throw Error('not_pending')
  if(success){
    if(data.learners.some(r=>r.provider_id===reference)) throw Error('duplicate_reference')
    if(occupied(data,group.id,id)>=group.capacity) throw Error('group_full')
    Object.assign(learner,{provider_id:reference,paid_at:new Date().toISOString()})
  }
  learner.state=success?'confirmed':'failed'
  save(data)
}
export async function payDemo(id:string){if(isDemo) settleDemo(id,true,'DEMO-'+id.slice(0,8))}
export async function confirmPayment(id:string,success:boolean,reference:string){
  if(!isDemo){result(await database().rpc('confirm_payment',{p_id:id,p_success:success,p_reference:reference}));return}
  const staff=demoStaff()
  if(!staff||!allowed(staff,'payments')) throw Error('forbidden')
  settleDemo(id,success,reference)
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
  if(group.enrollment==='next'&&data.groups.some(g=>g.id!==id&&g.course_id===group.course_id&&g.enrollment==='next')) throw Error('cohorts_one_waitlist')
  if(id){
    if(group.capacity<occupied(data,id)) throw Error('capacity_conflict')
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
  return result(await database().from('course_contacts').select('*').order('name'))??[]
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
