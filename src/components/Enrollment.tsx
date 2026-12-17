import {useCallback,useEffect,useState,type FormEvent} from 'react'
import {Link,useNavigate,useParams} from 'react-router-dom'
import {MessageCircle} from 'lucide-react'
import {z} from 'zod'
import {Feedback,PageTitle} from './ui'
import {useLoad} from '../hooks/usePortal'
import {useText} from '../lib/i18n'
import {indicator,receipt,responsible,resumeEnrollment,signup,visibleGroups,type Availability} from '../lib/enrollment'

export function CohortStatus({group}:{group?:Availability}){
  const {t}=useText()
  const state=group?indicator(group):'closed'
  return <span className={'enrollment-state '+state}>{t('cohort_'+state)}</span>
}
export function useCourseEnrollment(course:string){
  const load=useCallback(async()=>({groups:await visibleGroups(course),contacts:await responsible(course)}),[course])
  return useLoad(load,0,course)
}
export function EnrollmentPanel({groups,enabled}:{groups:Availability[];enabled:boolean}){
  const {t,locale}=useText()
  const navigate=useNavigate()
  const [selected,setSelected]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const active=groups.find(g=>g.id===selected)
  const day=new Intl.DateTimeFormat(locale==='kk'?'kk-KZ':'ru-KZ',{dateStyle:'long',timeZone:'UTC'})
  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!active||!enabled||busy) return
    const form=new FormData(event.currentTarget)
    setError('');setBusy(true)
    try{
      const result=await signup({
        group:active.id,name:String(form.get('name')).trim(),email:String(form.get('email')).trim().toLowerCase(),
        phone:String(form.get('phone')).replace(/[^+\d]/g,''),district:String(form.get('district')).trim(),
        consent:form.has('consent'),waitlist:active.enrollment==='next',
      })
      if(result.code&&!result.id){setError(result.code);return}
      if(result.id){navigate('/enrollment/'+result.id);return}
      setError('error')
    }catch{setError('error')}
    finally{setBusy(false)}
  }
  if(!groups.length) return <div className="notice">{t('cohort_closed')}</div>
  return <section className="cohort-block">
    <h2>{t('cohorts')}</h2>
    {!enabled&&<p className="notice">{t('disabled')}</p>}
    <div className="cohort-grid">{groups.map(group=>{
      const status=indicator(group)
      const accepts=enabled&&status!=='closed'
      return <article className="panel stack" key={group.id}>
        <div className="row-between"><strong>{t('cohort')} {group.name}</strong><CohortStatus group={group}/></div>
        <p>{group.starts_on?day.format(new Date(group.starts_on+'T00:00:00Z')):t('forming')}</p>
        {status!=='next'&&<p>{t('seats')}: {group.available}</p>}
        {accepts&&<button type="button" className={group.id===selected?'button':'button secondary'} aria-pressed={group.id===selected}
          onClick={()=>{setSelected(group.id);setError('')}}>{t(status==='next'?'joinWaitlist':'enroll')}</button>}
      </article>
    })}</div>
    {active&&enabled&&<form key={active.id} className="panel form-grid enrollment-form" onSubmit={send}>
      <h3 className="span-all">{t('cohort')} {active.name} · {t(active.enrollment==='next'?'joinWaitlist':'enroll')}</h3>
      <label>{t('participantName')}<input name="name" autoComplete="name" minLength={2} maxLength={130} required/></label>
      <label>{t('district')}<input name="district" minLength={2} maxLength={100} required/></label>
      <label>{t('phone')}<input name="phone" type="tel" autoComplete="tel" required/></label>
      <label>{t('email')}<input name="email" type="email" autoComplete="email" maxLength={160} required/></label>
      <label className="checkbox span-all"><input type="checkbox" name="consent" required/>{t('consent')}</label>
      <button className="button" disabled={busy}>{t(busy?'loading':active.enrollment==='next'?'joinWaitlist':'enroll')}</button>
      {error&&<p role="alert" className="field-error span-all">{t(error)}</p>}
    </form>}
  </section>
}
export function CourseEnrollment({course,enabled}:{course:string;enabled:boolean}){
  const {t}=useText()
  const state=useCourseEnrollment(course)
  return <div className="wrap section course-enrollment">
    <Feedback pending={state.pending} error={state.error} retry={state.retry}/>
    {state.data&&<>
      <EnrollmentPanel groups={state.data.groups} enabled={enabled}/>
      {state.data.contacts.length>0&&<section className="panel course-contacts">
        <h2>{t('responsible')}</h2>
        <ul className="plain-list">{state.data.contacts.map(contact=><li key={contact.id}>
          <a className="text-link" href={'https://wa.me/'+contact.phone} target="_blank" rel="noreferrer">
            <MessageCircle size={18}/>{contact.name} · WhatsApp
          </a>
        </li>)}</ul>
      </section>}
    </>}
  </div>
}
export function EnrollmentReceipt(){
  const {id}=useParams()
  const {t}=useText()
  const load=useCallback(()=>id&&z.uuid().safeParse(id).success?receipt(id):Promise.resolve(null),[id])
  const [revision,setRevision]=useState(0)
  const [resuming,setResuming]=useState(false)
  const [resumeError,setResumeError]=useState('')
  const navigate=useNavigate()
  const state=useLoad(load,revision,id)
  const order=state.data
  useEffect(()=>{
    if(order?.state!=='waitlist') return
    const interval=window.setInterval(()=>setRevision(n=>n+1),15000)
    return ()=>window.clearInterval(interval)
  },[order])
  async function resume(){
    if(!id) return
    setResuming(true);setResumeError('')
    try {
      const result=await resumeEnrollment(id)
      if(result.id){navigate('/enrollment/'+result.id,{replace:true});return}
      setResumeError(result.code||'error')
    }catch{setResumeError('error')}finally{setResuming(false)}
  }
  return <><PageTitle title={t('booking')}/><section className="wrap section form-page">
    {state.error?<Feedback error retry={state.retry}/>:!order?<p className="notice">{t(state.pending?'loading':'empty')}</p>:
      <div className="panel stack">
        <h2>{t('order_'+order.state)}</h2>
        {order.state==='confirmed'&&order.whatsapp&&<a className="button" href={order.whatsapp} target="_blank" rel="noreferrer">{t('groupChat')}</a>}
        {order.can_resume&&<button className="button" disabled={resuming} onClick={()=>void resume()}>{t('enroll')}</button>}
        {resumeError&&<p role="alert" className="field-error">{t(resumeError)}</p>}
        <Link className="text-link" to="/courses">{t('catalog')}</Link>
      </div>}
  </section></>
}
