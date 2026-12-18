import {useState,type ChangeEvent,type FormEvent} from 'react'
import {Link} from 'react-router-dom'
import {currency,useText} from '../lib/i18n'
import {Empty,Feedback,Language} from '../components/ui'
import {usePeriod,useTrainer} from '../components/Enrollment'
import {useLoad} from '../hooks/usePortal'
import {exportWorkbook} from '../lib/excel'
import {confirmPayment,deleteContact,deleteGroup,learning,manageContacts,manageGroups,markLearning,normalizeInvite,normalizePhone,saveContact,trainings,upsertGroup,type Cohort,type Contact,type Learner,type Training} from '../lib/enrollment'
import {failureKey} from '../lib/failure'
import {allowed,minPrice,officialPayment,type Data,type Staff} from '../lib/model'

const text=(form:FormData,name:string)=>String(form.get(name)??'').trim()
const blank:Cohort={id:'',course_id:'',teacher_id:null,self_paced:false,name:'',price:0,capacity:25,starts_on:null,ends_on:null,enrollment:'open',whatsapp:'',payment_url:''}
function useAction(done:()=>void){
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  async function run(action:()=>Promise<unknown>,after?:()=>void){
    setBusy(true);setMessage('')
    try{await action();after?.();done();setMessage('saved')}
    catch(error){setMessage(failureKey(error,'group_in_use'))}
    finally{setBusy(false)}
  }
  return {busy,message,run}
}
function Notice({message}:{message:string}){
  const {t}=useText()
  return message?<p role={message==='saved'?'status':'alert'} className={'notice'+(message==='saved'?'':' closed')}>{t(message)}</p>:null
}
const courseTitles=(data:Data,local:ReturnType<typeof useText>['local'])=>new Map(data.courses.map(c=>[c.id,local(c,'title')]))

export function GroupsPage({data,staff}:{data:Data;staff:Staff}){
  const {t,local}=useText()
  const period=usePeriod()
  const trainer=useTrainer(data)
  const office=staff.role!=='teacher'
  const loaded=useLoad(manageGroups,0,'groups')
  const [selected,setSelected]=useState<Cohort|null>(null)
  const {busy,message,run}=useAction(loaded.retry)
  const courses=courseTitles(data,local)
  const groups=(loaded.data??[]).filter(group=>office||courses.has(group.course_id))
  function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    if(!selected) return
    const fixed=text(form,'schedule')==='fixed'
    const teacher=text(form,'teacher')
    const payment_url=text(form,'payment_url')
    const whatsapp=normalizeInvite(text(form,'whatsapp'))
    const next={name:text(form,'name'),course_id:text(form,'course'),teacher_id:teacher&&teacher!=='self'?teacher:null,self_paced:teacher==='self',
      capacity:Number(form.get('capacity')),price:Number(form.get('price')),starts_on:fixed?text(form,'starts'):null,ends_on:fixed?text(form,'ends'):null,
      whatsapp,payment_url,enrollment:text(form,'state') as Cohort['enrollment']}
    void run(async()=>{
      if(payment_url&&!officialPayment.test(payment_url)) throw Error('invalidPayment')
      if(whatsapp&&!/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,80}$/.test(whatsapp)) throw Error('invalidInvite')
      if(fixed&&(!next.starts_on||!next.ends_on||next.ends_on<next.starts_on)) throw Error('invalidPeriod')
      await upsertGroup(next,selected.id||undefined)
    },()=>setSelected(null))
  }
  return <>
    <div className="staff-title"><h1>{t('cohorts')}</h1><button className="button" onClick={()=>setSelected({...blank})}>{t('add')}</button><Language/></div>
    <Feedback pending={loaded.pending} error={loaded.error} retry={loaded.retry}/><Notice message={message}/>
    {selected&&<GroupForm key={selected.id} group={selected} groups={loaded.data??[]} office={office} data={data} courses={courses} busy={busy} save={save} close={()=>setSelected(null)}/>}
    {groups.length?<div className="panel nonsurface table-scroll cohort-table"><table><thead><tr>
      {['course','cohort','period','teacher','seats','cost','status','actions'].map(k=><th key={k}>{t(k)}</th>)}
    </tr></thead><tbody>{groups.map(group=><tr key={group.id}>
      <th scope="row">{courses.get(group.course_id)||'—'}</th><td>№ {group.name}</td><td>{period(group)}</td>
      <td>{trainer(data.courses.find(c=>c.id===group.course_id),group).name}</td><td>{group.capacity}</td><td>{group.price} ₸</td><td>{t('cohort_'+group.enrollment)}</td>
      <td><div className="actions"><button className="button secondary" onClick={()=>{setSelected(group);window.scrollTo({top:0})}}>{t('edit')}</button>
        {office&&<button className="button secondary" disabled={busy} onClick={()=>{if(confirm(t('removeConfirm'))) void run(()=>deleteGroup(group.id))}}>{t('remove')}</button>}</div></td>
    </tr>)}</tbody></table></div>:loaded.data&&<Empty/>}
  </>
}
function GroupForm({group,groups,office,data,courses,busy,save,close}:{group:Cohort;groups:Cohort[];office:boolean;data:Data;courses:Map<string,string>;busy:boolean;save:(event:FormEvent<HTMLFormElement>)=>void;close:()=>void}){
  const {t,local}=useText()
  const [fixed,setFixed]=useState(!!group.starts_on)
  // A new cohort takes the course price and the next number. Both can be changed.
  function prefill(event:ChangeEvent<HTMLSelectElement>){
    const course=data.courses.find(item=>item.id===event.target.value)
    const form=event.target.form
    if(group.id||!course||!form) return
    const last=Math.max(0,...groups.filter(item=>item.course_id===course.id).map(item=>Number(item.name)||0))
    ;(form.elements.namedItem('name') as HTMLInputElement).value=String(last+1).padStart(2,'0')
    ;(form.elements.namedItem('price') as HTMLInputElement).value=String(minPrice(course))
  }
  return <form className="panel form-grid enrollment-form" onSubmit={save}>
    <h2 className="span-all">{t(group.id?'edit':'newCohort')}</h2>
    <label>{t('course')}<select name="course" defaultValue={group.course_id} onChange={prefill} required><option value="">{t('choose')}</option>
      {[...courses].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
    <label>{t('cohortNumber')}<input name="name" defaultValue={group.name} maxLength={100} required/></label>
    <label>{t('seatLimit')}<input name="capacity" type="number" min={1} max={5000} defaultValue={group.capacity} required/></label>
    <label>{t('cost')} (₸)<input name="price" type="number" min={0} max={100000000} defaultValue={group.id?group.price:''} required/><small>{t('priceHint')}</small></label>
    <label>{t('enrollmentStatus')}<select name="state" defaultValue={group.enrollment}>
      {['open','next','closed'].map(v=><option key={v} value={v}>{t('cohort_'+v)}</option>)}</select></label>
    <label>{t('teacher')}<select name="teacher" defaultValue={group.self_paced?'self':group.teacher_id??''}><option value="">{t('trainerPending')}</option><option value="self">{t('selfPaced')}</option>
      {data.teachers.map(teacher=><option key={teacher.id} value={teacher.id}>{local(teacher,'name')}</option>)}</select></label>
    <label className="span-all">{t('schedule')}<select name="schedule" defaultValue={fixed?'fixed':'forming'} onChange={e=>setFixed(e.target.value==='fixed')}>
      <option value="forming">{t('forming')}</option><option value="fixed">{t('fixedPeriod')}</option></select></label>
    {fixed&&<><label>{t('starts')}<input name="starts" type="date" defaultValue={group.starts_on??''} required/></label>
      <label>{t('ends')}<input name="ends" type="date" defaultValue={group.ends_on??''} required/></label></>}
    {(office||group.id)&&<label>{t('groupChat')}<input name="whatsapp" type="url" defaultValue={group.whatsapp} placeholder="https://chat.whatsapp.com/…"/></label>}
    <label>{t('cohortPayment')}<input name="payment_url" type="url" defaultValue={group.payment_url} placeholder="https://beles.orleu.edu.kz/courses/course/…"/></label>
    <div className="actions span-all"><button disabled={busy} className="button">{t('save')}</button><button type="button" className="button secondary" onClick={close}>{t('close')}</button></div>
  </form>
}

export function ContactsPage({data}:{data:Data}){
  const {t,local}=useText()
  const loaded=useLoad(manageContacts,0,'contacts')
  const [contact,setContact]=useState<Contact|null>(null)
  const {busy,message,run}=useAction(loaded.retry)
  const courses=courseTitles(data,local)
  function commit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const entered=text(form,'phone')
    void run(async()=>{
      const phone=normalizePhone(entered)
      if(entered&&!phone) throw Error('invalidPhone')
      await saveContact({course_id:text(form,'course')||null,name:text(form,'name'),phone,position_ru:text(form,'position_ru'),position_kk:text(form,'position_kk')},contact?.id||undefined)
    },()=>setContact(null))
  }
  return <>
    <div className="staff-title"><h1>{t('responsible')}</h1><button className="button" onClick={()=>setContact({id:'',course_id:null,name:'',position_ru:'',position_kk:'',phone:''})}>{t('add')}</button><Language/></div>
    <Feedback pending={loaded.pending} error={loaded.error} retry={loaded.retry}/><Notice message={message}/>
    {contact&&<form className="panel form-grid enrollment-form" key={contact.id} onSubmit={commit}>
      <label>{t('name')}<input required name="name" maxLength={120} defaultValue={contact.name}/></label>
      <label>{t('phone')} / WhatsApp<input name="phone" type="tel" placeholder="+7 700 000 00 00" defaultValue={contact.phone&&'+'+contact.phone}/></label>
      <label>{t('position')} (RU)<input name="position_ru" maxLength={200} defaultValue={contact.position_ru} required/></label>
      <label>{t('position')} (KZ)<input name="position_kk" maxLength={200} defaultValue={contact.position_kk} required/></label>
      <label className="span-all">{t('course')}<select name="course" defaultValue={contact.course_id??''}><option value="">{t('allCourses')}</option>
        {[...courses].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
      <div className="actions span-all"><button className="button" disabled={busy}>{t('save')}</button>
        <button type="button" className="button secondary" onClick={()=>setContact(null)}>{t('close')}</button></div>
    </form>}
    {loaded.data?.length?<div className="panel nonsurface table-scroll cohort-table"><table><thead><tr>{['name','phone','course','actions'].map(k=><th key={k}>{t(k)}</th>)}</tr></thead>
      <tbody>{loaded.data.map(item=><tr key={item.id}><th scope="row">{item.name}<br/><small>{local(item,'position')}</small></th><td>{item.phone?'+'+item.phone:'—'}</td>
        <td>{item.course_id?courses.get(item.course_id)||'—':t('allCourses')}</td><td><div className="actions">
          <button className="button secondary" onClick={()=>setContact(item)}>{t('edit')}</button>
          <button className="button secondary" disabled={busy} onClick={()=>{if(confirm(t('removeConfirm'))) void run(()=>deleteContact(item.id))}}>{t('remove')}</button></div></td></tr>)}</tbody></table></div>:loaded.data&&<Empty/>}
  </>
}

export function PaymentsPage({data}:{data:Data}){
  const {t,local,locale}=useText()
  const loaded=useLoad(learning,0,'learning')
  const [query,setQuery]=useState('')
  const {busy,message,run}=useAction(loaded.retry)
  const titles=courseTitles(data,local)
  const groups=new Map(loaded.data?.groups.map(g=>[g.id,g]))
  const needle=query.trim().toLowerCase()
  const rows=(loaded.data?.learners??[]).filter(r=>r.state==='held'&&(r.name+' '+r.email+' '+r.phone+' '+r.id.slice(0,8)).toLowerCase().includes(needle))
    .sort((a,b)=>b.created_at.localeCompare(a.created_at))
  function confirmRow(event:FormEvent<HTMLFormElement>,row:Learner){
    event.preventDefault()
    const reference=text(new FormData(event.currentTarget),'reference')
    void run(()=>confirmPayment(row.id,true,reference))
  }
  return <>
    <div className="staff-title"><h1>{t('payments')}</h1><Language/></div>
    <p className="notice">{t('paymentsHint')}</p>
    <label className="staff-search">{t('search')}<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('paymentSearch')}/></label>
    <Feedback pending={loaded.pending} error={loaded.error} retry={loaded.retry}/><Notice message={message}/>
    {rows.length?<div className="panel nonsurface table-scroll cohort-table"><table><thead><tr>{['orderNumber','name','course','toPay','payment'].map(k=><th key={k}>{t(k)}</th>)}</tr></thead>
      <tbody>{rows.map(row=>{const group=groups.get(row.cohort_id)
        return <tr key={row.id}><td>{row.id.slice(0,8).toUpperCase()}<br/><small>{new Date(row.created_at).toLocaleString(locale==='kk'?'kk-KZ':'ru-KZ')}</small>
          {row.held_until&&new Date(row.held_until)<=new Date()&&<><br/><small className="field-error">{t('holdExpired')}</small></>}</td>
          <th scope="row">{row.name}<br/><small>{row.phone}<br/>{row.email}</small></th>
          <td>{titles.get(group?.course_id||'')||'—'}<br/><small>{t('cohort')} № {group?.name}</small></td><td>{currency(row.amount)}</td>
          <td><form className="actions" onSubmit={event=>confirmRow(event,row)}><input name="reference" aria-label={t('receiptNumber')+' · '+row.name} placeholder={t('receiptNumber')} minLength={3} maxLength={100} required/>
            <button className="button" disabled={busy}>{t('confirmPayment')}</button>
            <button type="button" className="button secondary" disabled={busy} onClick={()=>{if(window.confirm(t('rejectConfirm'))) void run(()=>confirmPayment(row.id,false,''))}}>{t('rejectPayment')}</button></form></td></tr>})}</tbody></table></div>:loaded.data&&<Empty/>}
  </>
}

const started=(r:Learner)=>r.training==='started'||r.training==='completed'
const sum=(rows:Learner[])=>rows.reduce((total,r)=>total+r.amount,0)
const count=(rows:Learner[],training:Training)=>rows.filter(r=>r.training===training).length
export function Overview({data,staff}:{data:Data;staff:Staff}){
  const {t}=useText()
  const loaded=useLoad(learning,0,'learning')
  const groups=new Set(loaded.data?.groups.filter(g=>staff.role!=='teacher'||data.courses.some(c=>c.id===g.course_id)).map(g=>g.id))
  const rows=(loaded.data?.learners??[]).filter(r=>groups.has(r.cohort_id))
  const paid=rows.filter(r=>r.state==='confirmed')
  const payments=allowed(staff,'payments')
  const stats:[string,number][]=[['courses',data.courses.length],['cohorts',groups.size],
    ...(payments?[['awaitingCount',rows.filter(r=>r.state==='held').length] as [string,number]]:[]),
    ['paidCount',paid.length],['studyingCount',count(paid,'started')],['completedCount',count(paid,'completed')]]
  // What still prevents learners from enrolling.
  const hints:[string,string][]=[]
  if(staff.role==='admin'&&!data.settings?.applications_enabled) hints.push(['hintDisabled','/admin/settings'])
  if(staff.role!=='teacher'&&allowed(staff,'groups')&&loaded.data&&!loaded.data.groups.some(g=>g.enrollment!=='closed')) hints.push(['hintNoGroups','/admin/groups'])
  if(staff.role!=='teacher'&&allowed(staff,'courses')&&data.courses.some(c=>c.status==='published'&&!c.payment_url&&minPrice(c)>0)) hints.push(['hintNoPaymentUrl','/admin/courses'])
  return <><div className="staff-title"><h1>{t('overview')}</h1><Language/></div>
    <Feedback pending={loaded.pending} error={loaded.error} retry={loaded.retry}/>
    {loaded.data&&<div className="stat-grid">{stats.map(([label,n])=><div className="panel" key={label}><strong>{n}</strong><span>{t(label)}</span></div>)}</div>}
    {hints.map(([key,route])=><p className="notice" key={key}>{t(key)} <Link className="text-link" to={route}>{t('open')}</Link></p>)}
    {payments&&<Link className="button overview-link" to="/admin/payments">{t('payments')}</Link>}
  </>
}

export function LearningPage({data,staff,report=false}:{data:Data;staff:Staff;report?:boolean}){
  const {t,local}=useText()
  const period=usePeriod()
  const trainerOf=useTrainer(data)
  const loaded=useLoad(learning,0,'learning')
  const [course,setCourse]=useState('')
  const [group,setGroup]=useState('')
  const [trainer,setTrainer]=useState('')
  const [district,setDistrict]=useState('')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [day,setDay]=useState(new Date().toISOString().slice(0,10))
  const {busy,message,run}=useAction(loaded.retry)
  const titles=courseTitles(data,local)
  const groups=new Map(loaded.data?.groups.filter(g=>staff.role!=='teacher'||titles.has(g.course_id)).map(g=>[g.id,g]))
  const trainerName=(g?:Cohort)=>trainerOf(data.courses.find(c=>c.id===g?.course_id),g).name
  const paidOn=(r:Learner)=>(r.paid_at??r.created_at).slice(0,10)
  // Only confirmed payments form the learner register and reports.
  const paid=(loaded.data?.learners??[]).filter(r=>r.state==='confirmed'&&groups.has(r.cohort_id))
  const rows=paid.filter(r=>{
    const g=groups.get(r.cohort_id)!
    const date=paidOn(r)
    return (!course||g.course_id===course)&&(!group||g.id===group)&&(!trainer||g.teacher_id===trainer)
      &&(!district||r.district===district)&&(!from||date>=from)&&(!to||date<=to)
  })
  const ids=new Set(rows.map(r=>r.id))
  const attendance=(loaded.data?.attendance??[]).filter(r=>ids.has(r.enrollment_id)&&(!from||r.day>=from)&&(!to||r.day<=to))
  const byDay=new Map(attendance.filter(r=>r.day===day).map(r=>[r.enrollment_id,r.present]))
  const stats:[string,string|number][]=[
    ['paidCount',rows.length],['notStartedCount',count(rows,'registered')],['studyingCount',count(rows,'started')],
    ['completedCount',count(rows,'completed')],['droppedCount',count(rows,'dropped')],
    ['attendance',attendance.length?Math.round(attendance.filter(r=>r.present).length*100/attendance.length)+'%':'—'],['paidSum',currency(sum(rows))],
  ]
  const summary=[...groups.values()].map(g=>({g,rows:rows.filter(r=>r.cohort_id===g.id)})).filter(item=>item.rows.length)
  const summaryHeadings=['course','cohort','period','teacher','paidCount','startedCount','completedCount','droppedCount','paidSum']
  const summaryRows=summary.map(({g,rows})=>[titles.get(g.course_id)||'—',g.name,period(g),trainerName(g),rows.length,rows.filter(started).length,
    count(rows,'completed'),count(rows,'dropped'),sum(rows)])
  const canMark=allowed(staff,'attendance')
  const mark=(id:string,training:Training|null,date:string|null,present:boolean|null)=>void run(()=>markLearning(id,training,date,present))
  function exportReport(){
    const headings=['name','phone','email','region','district','orgType','workplace','position','course','cohort','teacher','paidSum','paidOn','receiptNumber','trainingStatus','attendance']
    exportWorkbook([
      [t('reports')],...stats.map(([label,value])=>[t(label),value]),[],summaryHeadings.map(key=>t(key)),...summaryRows,[],headings.map(key=>t(key)),
      ...rows.map(r=>{const g=groups.get(r.cohort_id);const visits=attendance.filter(a=>a.enrollment_id===r.id)
        return [r.name,r.phone,r.email,r.region?t('region_'+r.region):'',r.district,r.org_type?t('org_'+r.org_type):'',r.organization,r.position,
          titles.get(g?.course_id||'')||'',g?.name||'',trainerName(g),r.amount,paidOn(r),r.provider_id??'',t('training_'+r.training),
          visits.filter(a=>a.present).length+'/'+visits.length]
      }),
    ])
  }
  return <>
    <div className="staff-title"><h1>{t(report?'reports':'learners')}</h1>
      {(report||staff.role!=='teacher')&&<button className="button" onClick={exportReport}>{t('exportExcel')}</button>}<Language/></div>
    <div className="filters">
      <label>{t('course')}<select value={course} onChange={e=>{setCourse(e.target.value);setGroup('')}}><option value="">{t('all')}</option>
        {[...titles].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
      <label>{t('cohort')}<select value={group} onChange={e=>setGroup(e.target.value)}><option value="">{t('all')}</option>
        {[...groups.values()].filter(g=>!course||g.course_id===course).map(g=><option value={g.id} key={g.id}>{course?'':(titles.get(g.course_id)||'—')+' '}№ {g.name}</option>)}</select></label>
      <label>{t('teacher')}<select value={trainer} onChange={e=>setTrainer(e.target.value)}><option value="">{t('all')}</option>
        {data.teachers.map(item=><option key={item.id} value={item.id}>{local(item,'name')}</option>)}</select></label>
      <label>{t('district')}<select value={district} onChange={e=>setDistrict(e.target.value)}><option value="">{t('all')}</option>
        {[...new Set(paid.map(r=>r.district))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
      <label>{t('periodFrom')}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>{t('periodTo')}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    <Feedback pending={loaded.pending} error={loaded.error} retry={loaded.retry}/><Notice message={message}/>
    {loaded.data&&<div className="stat-grid">{stats.map(([label,n])=><div className="panel" key={label}><strong>{n}</strong><span>{t(label)}</span></div>)}</div>}
    {report?(summary.length?<div className="table-scroll panel nonsurface cohort-table"><table><thead><tr>{summaryHeadings.map(k=><th key={k}>{t(k)}</th>)}</tr></thead>
      <tbody>{summaryRows.map((row,i)=><tr key={summary[i].g.id}>{row.map((value,j)=>j?<td key={j}>{j===8?currency(Number(value)):value}</td>:<th scope="row" key={j}>{value}</th>)}</tr>)}</tbody></table></div>:loaded.data&&<Empty/>):<>
      {canMark&&<label className="staff-search">{t('attendanceDay')}<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>}
      {rows.length?<div className="table-scroll panel nonsurface cohort-table"><table><thead><tr>
        {['name','course','district','workplace','trainingStatus',...(canMark?['attendance']:[])].map(k=><th key={k}>{t(k)}</th>)}
      </tr></thead><tbody>{rows.map(r=>{const g=groups.get(r.cohort_id);return <tr key={r.id}>
        <th scope="row">{r.name}<br/><small>{r.email}<br/>{r.phone}</small></th><td>{titles.get(g?.course_id||'')||'—'}<br/><small>№ {g?.name}</small></td><td>{r.district}</td>
        <td>{r.organization||'—'}<br/><small>{r.position}</small></td>
        <td>{canMark?<select aria-label={t('trainingStatus')+' · '+r.name} value={r.training} disabled={busy} onChange={e=>mark(r.id,e.target.value as Training,null,null)}>
          {trainings.map(v=><option key={v} value={v}>{t('training_'+v)}</option>)}</select>:t('training_'+r.training)}</td>
        {canMark&&<td><select aria-label={t('attendance')+' · '+r.name} disabled={busy||!day} value={byDay.has(r.id)?String(byDay.get(r.id)):'-'} onChange={e=>mark(r.id,null,day,e.target.value==='true')}>
          <option value="-" disabled>—</option><option value="true">{t('present')}</option><option value="false">{t('absent')}</option></select></td>}
      </tr>})}</tbody></table></div>:loaded.data&&<Empty/>}</>}
  </>
}
