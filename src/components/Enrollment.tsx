import {useCallback,useEffect,useState,type FormEvent,type ReactNode} from 'react'
import {Link,useNavigate,useParams} from 'react-router-dom'
import {ArrowLeft,ExternalLink,MessageCircle,Phone,QrCode,UserRound} from 'lucide-react'
import {Feedback} from './ui'
import {useLoad} from '../hooks/usePortal'
import {isDemo} from '../lib/api'
import {currency,useText} from '../lib/i18n'
import {courseCover,hoursAt,minPrice,type Course,type Data} from '../lib/model'
import {indicator,manageContacts,normalizePhone,orgTypes,payDemo,payable,receipt,regions,rememberedOrder,resumeEnrollment,signup,visibleGroups,type Availability} from '../lib/enrollment'

const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function CohortStatus({group}:{group?:Availability}){
  const {t}=useText()
  const state=indicator(group)
  return <span className={'enrollment-state '+state}>{state==='few'?t('cohort_few')+': '+group?.available:t('cohort_'+state)}</span>
}
export function usePeriod(){
  const {t,locale}=useText()
  const format=(value:string)=>new Date(value+'T00:00:00Z').toLocaleDateString(locale==='kk'?'kk-KZ':'ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'})
  return (group?:{starts_on:string|null;ends_on:string|null})=>{
    if(!group?.starts_on) return t('forming')
    const start=format(group.starts_on)
    if(!group.ends_on) return locale==='kk'?start+' бастап':'с '+start
    return locale==='kk'?start+' – '+format(group.ends_on):'с '+start+' по '+format(group.ends_on)
  }
}
export function useTrainer(data:Data){
  const {t,local}=useText()
  return (course:Course|undefined,group?:{teacher_id:string|null;self_paced:boolean})=>{
    if(group?.self_paced) return {name:t('selfPaced'),position:''}
    const teacher=data.teachers.find(item=>item.id===(group?.teacher_id??course?.teacherIds[0]))
    return teacher?{id:teacher.id,name:local(teacher,'name'),position:local(teacher,'position')}:{name:t('trainerPending'),position:''}
  }
}
export function TrainerCard({course,group,data}:{course:Course;group?:Availability;data:Data}){
  const {t}=useText()
  const trainer=useTrainer(data)(course,group)
  return <div className="trainer-card"><span className="avatar" aria-hidden="true"><UserRound size={20}/></span><div>
    <small>{t('teacher')}</small><strong>{trainer.id?<Link to={'/teachers/'+trainer.id}>{trainer.name}</Link>:trainer.name}</strong>
    {trainer.position&&<small>{trainer.position}</small>}
  </div></div>
}
export function Contacts({course}:{course?:string}){
  const {t,local}=useText()
  const contacts=useLoad(manageContacts,0,'public:contacts')
  const data=(contacts.data??[]).filter(contact=>!contact.course_id||contact.course_id===course)
  if(!data.length) return null
  return <section className="panel contacts"><h2>{t('responsible')}</h2><div className="contact-cards">{data.map(contact=>
    <article key={contact.id} className="contact-card">
      <div className="contact-person"><span className="avatar" aria-hidden="true">{contact.name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase()}</span>
        <div><strong>{contact.name}</strong><small>{local(contact,'position')}</small></div></div>
      {contact.phone?<div className="actions"><a className="button secondary" href={'tel:+'+contact.phone}><Phone size={16}/>+{contact.phone}</a>
        <a className="button whatsapp" href={'https://wa.me/'+contact.phone} target="_blank" rel="noreferrer"><MessageCircle size={16}/>WhatsApp</a></div>:<small>{t('phonePending')}</small>}
    </article>)}</div></section>
}
export function Steps({step}:{step:1|2|3}){
  const {t}=useText()
  return <ol className="steps">{(['stepCourse','stepData','stepPayment'] as const).map((key,i)=>
    <li key={key} className={i+1===step?'active':''} aria-current={i+1===step?'step':undefined}>{i+1}. {t(key)}</li>)}</ol>
}
export function Row({label,children}:{label:string;children:ReactNode}){
  return <div className="fact"><span>{label}</span><strong>{children}</strong></div>
}

export function RegistrationPage({data}:{data:Data}){
  const {group:id=''}=useParams()
  const {t,local}=useText()
  const navigate=useNavigate()
  const period=usePeriod()
  const state=useLoad(visibleGroups,0,'public:groups')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const group=state.data?.find(item=>item.id===id)
  const course=data.courses.find(item=>item.id===group?.course_id)
  const previous=rememberedOrder(id)
  if(!state.data) return <div className="wrap page"><Feedback pending={state.pending} error={state.error} retry={state.retry}/></div>
  if(!group||!course) return <div className="wrap page stack"><p className="notice">{t('group_unavailable')}</p><Link className="text-link" to="/">{t('allCourses')}</Link></div>
  const available=payable(group)&&!!data.settings?.applications_enabled
  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy) return
    const form=new FormData(event.currentTarget)
    const value=(name:string)=>String(form.get(name)??'').trim()
    const phone=normalizePhone(value('phone'))
    if(!phone){setError('invalidPhone');return}
    setError('');setBusy(true)
    try{
      const order=await signup({group:id,name:[value('surname'),value('given'),value('patronymic')].filter(Boolean).join(' '),
        email:value('email').toLowerCase(),phone:'+'+phone,region:value('region'),district:value('district'),org_type:value('org_type'),
        organization:value('organization'),position:value('position'),consent:form.has('consent')})
      if(order.id) navigate('/enrollment/'+order.id)
      else setError(order.code||'error')
    }catch{setError('error')}
    finally{setBusy(false)}
  }
  return <div className="wrap page checkout">
    <section className="panel stack">
      <Link className="text-link" to={'/courses/'+course.slug+'?group='+id}><ArrowLeft size={17}/>{t('backToCourse')}</Link>
      <Steps step={2}/>
      <h1>{t('learnerData')}</h1>
      <p>{t('noAccount')}</p>
      {previous&&<p className="notice"><Link className="text-link" to={'/enrollment/'+previous}>{t('previousOrder')}</Link></p>}
      {available?<form className="form-grid enrollment-form" onSubmit={send}>
        <label>{t('last_name')}<input name="surname" autoComplete="family-name" maxLength={60} required/></label>
        <label>{t('first_name')}<input name="given" autoComplete="given-name" maxLength={60} required/></label>
        <label>{t('patronymic')}<input name="patronymic" autoComplete="additional-name" maxLength={60}/></label>
        <label>{t('phone')}<input name="phone" type="tel" autoComplete="tel" placeholder="+7 700 000 00 00" maxLength={24} required/></label>
        <label>{t('email')}<input name="email" type="email" autoComplete="email" maxLength={160} required/></label>
        <label>{t('region')}<select name="region">{regions.map(value=><option key={value} value={value}>{t('region_'+value)}</option>)}</select></label>
        <label>{t('district')}<input name="district" minLength={2} maxLength={100} required/></label>
        <label>{t('orgType')}<select name="org_type">{orgTypes.map(value=><option key={value} value={value}>{t('org_'+value)}</option>)}</select></label>
        <label>{t('workplace')}<input name="organization" autoComplete="organization" maxLength={200}/></label>
        <label>{t('position')}<input name="position" autoComplete="organization-title" minLength={2} maxLength={120} required/></label>
        <label className="checkbox span-all"><input type="checkbox" name="consent" required/>{t('consent')}</label>
        {error&&<p role="alert" className="field-error span-all">{t(error)}</p>}
        <button className="button large span-all" disabled={busy}>{busy?t('loading'):group.price?t('pay')+' · '+currency(group.price):t('enroll')}</button>
      </form>:<p className="notice">{t(data.settings?.applications_enabled?'group_full':'applications_disabled')}</p>}
    </section>
    <aside className="panel stack">
      <img className="cover" src={courseCover(course)} alt=""/>
      <h2>{local(course,'title')}</h2>
      <TrainerCard course={course} group={group} data={data}/>
      <div><Row label={t('cohort')}>№ {group.name}</Row><Row label={t('duration')}>{hoursAt(course,group.price)} {t('hours')}</Row>
        <Row label={t('period')}>{period(group)}</Row><Row label={t('toPay')}>{currency(group.price)}</Row></div>
      {group.price>0&&<small>{t('paidOnly')}</small>}
    </aside>
  </div>
}

export function CourseAside({course,groups,data,selected,select}:{course:Course;groups:Availability[];data:Data;selected?:Availability;select:(id:string)=>void}){
  const {t}=useText()
  const next=selected&&!payable(selected)?groups.find(payable):undefined
  const price=selected?.price??minPrice(course)
  const enabled=!!data.settings?.applications_enabled
  return <aside className="panel stack course-aside">
    <CohortStatus group={selected}/>
    <div><span className="muted">{t('cost')}</span><strong className="price">{currency(price)}</strong></div>
    {groups.length>1&&<fieldset><legend>{t('chooseCohort')}</legend>{[...groups].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).map(group=><label className="checkbox" key={group.id}>
      <input type="radio" name="cohort" checked={group.id===selected?.id} onChange={()=>select(group.id)}/>№ {group.name} · {t('cohort_'+indicator(group))}</label>)}</fieldset>}
    {!enabled?<p className="notice">{t('applications_disabled')}</p>:selected&&payable(selected)?<>
      {selected.enrollment==='next'&&<p className="notice next">{t('nextNotice')}</p>}
      <Link className={'button large'+(selected.enrollment==='next'?' violet':'')} to={'/registration/'+selected.id}>{t(price?'enrollPay':'enroll')}</Link>
      <small>{t('linkAfterPayment')}</small>
    </>:<>
      <p className="notice closed">{t(selected?.enrollment==='open'?'groupFullNotice':'closedNotice')}</p>
      {next&&<button type="button" className="button large violet" onClick={()=>select(next.id)}>{t('nextCohort')}</button>}
    </>}
  </aside>
}

export function EnrollmentReceipt(){
  const {id=''}=useParams()
  const {t,local}=useText()
  const navigate=useNavigate()
  const load=useCallback(()=>uuid.test(id)?receipt(id):Promise.resolve(null),[id])
  const [revision,setRevision]=useState(0)
  const [busy,setBusy]=useState(false)
  const [failure,setFailure]=useState('')
  const state=useLoad(load,revision,'receipt:'+id)
  const order=state.data
  const waiting=order?.state==='held'&&!order.expired
  useEffect(()=>{
    if(!waiting) return
    const interval=window.setInterval(()=>setRevision(n=>n+1),15000)
    return ()=>window.clearInterval(interval)
  },[waiting])
  async function run(action:()=>Promise<void>){
    setBusy(true);setFailure('')
    try{await action()}catch(error){setFailure(error instanceof Error&&error.message==='group_full'?'group_full':'error')}finally{setBusy(false)}
  }
  const resume=()=>run(async()=>{
    const result=await resumeEnrollment(id)
    if(result.id) navigate('/enrollment/'+result.id,{replace:true})
    else setFailure(result.code||'error')
  })
  if(!order) return <div className="wrap page">{state.pending||state.error?<Feedback pending={state.pending} error={state.error} retry={state.retry}/>:<p className="notice">{t('empty')}</p>}</div>
  const title=order.state==='held'?(order.expired?'order_expired':'order_held'):'order_'+order.state
  return <div className="wrap page narrow stack"><section className="panel stack">
    {order.state==='held'&&!order.expired&&<Steps step={3}/>}
    <h1>{t(title)}</h1>
    <div className="order-summary"><strong>{local(order,'title')}</strong>
      <Row label={t('cohort')}>№ {order.cohort}</Row><Row label={t('toPay')}>{currency(order.amount)}</Row>
      <Row label={t('orderNumber')}>{id.slice(0,8).toUpperCase()}</Row></div>
    {waiting&&<>
      <div className="qr-hint"><QrCode size={52} strokeWidth={1.4} aria-hidden="true"/><div><h2>Kaspi QR</h2><p>{t(order.payment_url?'qrHint':'paymentLinkMissing')}</p></div></div>
      {order.payment_url&&<a className="button large" href={order.payment_url} target="_blank" rel="noreferrer">{t('officialPayment')}<ExternalLink size={17}/></a>}
      <p className="notice" role="status">{t('paymentWait')}</p>
      {isDemo&&<button className="button secondary" disabled={busy} onClick={()=>void run(async()=>{await payDemo(id);setRevision(n=>n+1)})}>{t('testPayment')}</button>}
    </>}
    {order.state==='confirmed'&&<><p>{t('seatSecured')}</p>{order.whatsapp?<a className="button large whatsapp" href={order.whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={19}/>{t('groupChat')}</a>:<p className="notice">{t('chatPending')}</p>}</>}
    {order.can_resume&&<button className="button large" disabled={busy} onClick={()=>void resume()}>{t('enrollPay')}</button>}
    {failure&&<p role="alert" className="field-error">{t(failure)}</p>}
    <Link className="text-link" to={order.expired||order.state==='failed'?'/courses/'+order.slug:'/'}>{t(order.expired||order.state==='failed'?'backToCourse':'allCourses')}</Link>
  </section><Contacts course={order.course_id}/></div>
}
