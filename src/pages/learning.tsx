import {useCallback,useState,type FormEvent} from 'react'
import {useText} from '../lib/i18n'
import {Empty,Feedback,Language} from '../components/ui'
import {useLoad} from '../hooks/usePortal'
import {exportWorkbook} from '../lib/excel'
import {deleteContact,deleteGroup,learning,manageContacts,manageGroups,markLearning,saveContact,upsertGroup,type Cohort,type Contact,type Training} from '../lib/enrollment'
import type {Data,Staff} from '../lib/model'

const text=(form:FormData,name:string)=>String(form.get(name)??'').trim()
const blank:Cohort={id:'',course_id:'',teacher_id:null,name:'',price:0,capacity:20,starts_on:null,enrollment:'closed',whatsapp:''}

export function GroupsPage({data,staff}:{data:Data;staff:Staff}){
  const {t,local}=useText()
  const admin=staff.role==='admin'
  const load=useCallback(async()=>({groups:await manageGroups(),contacts:admin?await manageContacts():[]}),[admin])
  const loaded=useLoad(load,0)
  const [selected,setSelected]=useState<Cohort|null>(null)
  const [contact,setContact]=useState<Contact|null>(null)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const courses=new Map(data.courses.map(c=>[c.id,local(c,'title')]))
  async function run(action:()=>Promise<unknown>,after?:()=>void){
    setBusy(true);setMessage('')
    try{await action();after?.();loaded.retry();setMessage('saved')}
    catch(e){setMessage(e instanceof Error&&['capacity_conflict','group_in_use'].includes(e.message)?e.message:'error')}
    finally{setBusy(false)}
  }
  function saveGroup(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    if(!selected) return
    const g=selected
    void run(()=>upsertGroup({name:text(form,'name'),course_id:text(form,'course'),teacher_id:text(form,'teacher')||null,
      capacity:Number(form.get('capacity')),price:Number(form.get('price')),starts_on:text(form,'starts')||null,
      whatsapp:text(form,'whatsapp'),enrollment:text(form,'state') as Cohort['enrollment']},g.id||undefined),()=>setSelected(null))
  }
  function commitContact(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    void run(()=>saveContact({course_id:text(form,'course'),name:text(form,'name'),phone:text(form,'phone')},contact?.id||undefined),()=>setContact(null))
  }
  return <>
    <div className="staff-title"><h1>{t('cohorts')}</h1><Language/></div>
    <Feedback pending={loaded.pending} error={loaded.error} retry={loaded.retry}/>
    {message&&<p role={message==='saved'?'status':'alert'} className="notice">{t(message)}</p>}
    <div className="actions"><button className="button" onClick={()=>setSelected({...blank})}>{t('add')}</button></div>
    {loaded.data?.groups.some(group=>admin||courses.has(group.course_id))?<div className="panel nonsurface table-scroll cohort-table"><table><thead><tr>
      {['cohort','course','seats','cost','starts','status'].map(k=><th key={k}>{t(k)}</th>)}<th>{t('edit')}</th>
    </tr></thead><tbody>{loaded.data.groups.filter(group=>admin||courses.has(group.course_id)).map(group=><tr key={group.id}>
      <th scope="row">{group.name}</th><td>{courses.get(group.course_id)||'—'}</td><td>{group.capacity}</td><td>{group.price} ₸</td>
      <td>{group.starts_on||t('forming')}</td><td>{t('cohort_'+group.enrollment)}</td>
      <td><div className="actions"><button className="button secondary" onClick={()=>setSelected(group)}>{t('edit')}</button>
        {admin&&<button className="button secondary" disabled={busy} onClick={()=>{if(confirm(t('removeConfirm'))) void run(()=>deleteGroup(group.id))}}>{t('remove')}</button>}</div></td>
    </tr>)}</tbody></table></div>:loaded.data&&<Empty/>}
    {selected&&<form className="panel form-grid enrollment-form" key={selected.id} onSubmit={saveGroup}>
      <label>{t('cohort')}<input name="name" defaultValue={selected.name} maxLength={100} required/></label>
      <label>{t('course')}<select name="course" defaultValue={selected.course_id} required><option value="">{t('choose')}</option>
        {[...courses].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
      <label>{t('teacher')}<select name="teacher" defaultValue={selected.teacher_id??''}><option value="">—</option>
        {data.teachers.map(teacher=><option key={teacher.id} value={teacher.id}>{local(teacher,'name')}</option>)}</select></label>
      <label>{t('seats')}<input name="capacity" type="number" min={1} max={5000} defaultValue={selected.capacity} required/></label>
      <label>{t('cost')} ₸<input name="price" type="number" min={0} max={100000000} defaultValue={selected.price} required/></label>
      <label>{t('starts')}<input name="starts" type="date" defaultValue={selected.starts_on??''}/></label>
      <label>{t('status')}<select name="state" defaultValue={selected.enrollment}>
        {['closed','open','next'].map(v=><option key={v} value={v}>{t('cohort_'+v)}</option>)}</select></label>
      <label>{t('groupChat')}<input name="whatsapp" type="url" defaultValue={selected.whatsapp} placeholder="https://chat.whatsapp.com/…"/></label>
      <div className="actions span-all"><button disabled={busy} className="button">{t('save')}</button><button type="button" className="button secondary" onClick={()=>setSelected(null)}>{t('close')}</button></div>
    </form>}
    {admin&&<section className="cohort-block"><div className="row-between"><h2>{t('responsible')}</h2>
      <button className="button secondary" onClick={()=>setContact({id:'',course_id:'',name:'',phone:''})}>{t('add')}</button></div>
      <ul className="plain-list">{loaded.data?.contacts.map(item=><li className="row-between" key={item.id}>
        <span>{item.name} · {courses.get(item.course_id)||'—'} · +{item.phone}</span><div className="actions">
          <button className="button secondary" onClick={()=>setContact(item)}>{t('edit')}</button>
          <button className="button secondary" onClick={()=>{if(confirm(t('removeConfirm'))) void run(()=>deleteContact(item.id))}}>{t('remove')}</button>
        </div></li>)}</ul>
      {contact&&<form className="panel form-grid" key={contact.id} onSubmit={commitContact}>
        <label>{t('course')}<select required name="course" defaultValue={contact.course_id}><option value="">{t('choose')}</option>
          {[...courses].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
        <label>{t('participantName')}<input required name="name" maxLength={120} defaultValue={contact.name}/></label>
        <label>WhatsApp<input required name="phone" type="tel" pattern="[1-9][0-9]{7,14}" placeholder="77000000000" defaultValue={contact.phone}/></label>
        <div className="actions span-all"><button className="button" disabled={busy}>{t('save')}</button>
          <button type="button" className="button secondary" onClick={()=>setContact(null)}>{t('close')}</button></div>
      </form>}
    </section>}
  </>
}

export function LearningPage({data,staff,report=false}:{data:Data;staff:Staff;report?:boolean}){
  const {t,local}=useText()
  const loaded=useLoad(learning,0)
  const [course,setCourse]=useState('')
  const [group,setGroup]=useState('')
  const [trainer,setTrainer]=useState('')
  const [district,setDistrict]=useState('')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [day,setDay]=useState(new Date().toISOString().slice(0,10))
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const groups=new Map(loaded.data?.groups.filter(g=>staff.role==='admin'||data.courses.some(c=>c.id===g.course_id)).map(g=>[g.id,g]))
  const titles=new Map(data.courses.map(c=>[c.id,local(c,'title')]))
  const coaches=new Map(data.teachers.map(c=>[c.id,local(c,'name')]))
  const rows=(loaded.data?.learners??[]).filter(r=>{
    const g=groups.get(r.cohort_id)
    const date=r.created_at.slice(0,10)
    return (report||r.state==='confirmed')&&!!g&&(!course||g.course_id===course)&&(!group||r.cohort_id===group)&&(!trainer||g?.teacher_id===trainer)
      &&(!district||r.district===district)&&(!from||date>=from)&&(!to||date<=to)
  })
  const ids=new Set(rows.map(r=>r.id))
  const attendance=(loaded.data?.attendance??[]).filter(r=>ids.has(r.enrollment_id)&&(!from||r.day>=from)&&(!to||r.day<=to))
  const byDay=new Map(attendance.filter(r=>r.day===day).map(r=>[r.enrollment_id,r.present]))
  const stats=[
    ['registeredCount',rows.length],
    ['startedCount',rows.filter(r=>r.training!=='registered').length],
    ['studyingCount',rows.filter(r=>r.training==='started').length],
    ['completedCount',rows.filter(r=>r.training==='completed').length],
    ['attendance',attendance.length?Math.round(attendance.filter(r=>r.present).length*100/attendance.length)+'%':'—'],
  ] as const
  const canMark=staff.role==='admin'||(staff.permissions??['attendance']).includes('attendance')
  async function mark(id:string,training:Training|null,date:string|null,present:boolean|null){
    setBusy(true);setMessage('')
    try{await markLearning(id,training,date,present);loaded.retry();setMessage('saved')}
    catch{setMessage('error')}
    finally{setBusy(false)}
  }
  function exportReport(){
    const headings=['participantName','district','course','cohort','teacher','booking','trainingStatus','starts','attendance']
    exportWorkbook([
      [t('reports')],...stats.map(([label,value])=>[t(label),String(value)]),[],headings.map(tKey=>t(tKey)),
      ...rows.map(r=>{const g=groups.get(r.cohort_id);const visits=attendance.filter(a=>a.enrollment_id===r.id)
        return [r.name,r.district,titles.get(g?.course_id||'')||'',g?.name||'',coaches.get(g?.teacher_id||'')||'',
          t('order_'+r.state),t('training_'+r.training),r.created_at.slice(0,10),
          visits.filter(a=>a.present).length+'/'+visits.length]
      }),
    ])
  }
  return <>
    <div className="staff-title"><h1>{t(report?'reports':'learners')}</h1>
      {(report||staff.role==='admin')&&<button className="button" onClick={exportReport}>{t('exportExcel')}</button>}<Language/></div>
    <div className="filters">
      <label>{t('course')}<select value={course} onChange={e=>setCourse(e.target.value)}><option value="">{t('all')}</option>
        {[...titles].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
      <label>{t('cohort')}<select value={group} onChange={e=>setGroup(e.target.value)}><option value="">{t('all')}</option>
        {[...groups.values()].map(g=><option value={g.id} key={g.id}>{g.name}</option>)}</select></label>
      <label>{t('teacher')}<select value={trainer} onChange={e=>setTrainer(e.target.value)}><option value="">{t('all')}</option>
        {[...coaches].map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
      <label>{t('district')}<select value={district} onChange={e=>setDistrict(e.target.value)}><option value="">{t('all')}</option>
        {[...new Set(loaded.data?.learners.map(r=>r.district))].sort().map(v=><option key={v}>{v}</option>)}</select></label>
      <label>{t('periodFrom')}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label>{t('periodTo')}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    {report&&<div className="stat-grid">{stats.map(([label,n])=><div className="panel" key={label}><strong>{n}</strong><span>{t(label)}</span></div>)}</div>}
    <Feedback pending={loaded.pending} error={loaded.error} retry={loaded.retry}/>
    {message&&<p className="notice" role={message==='saved'?'status':'alert'}>{t(message)}</p>}
    {!report&&canMark&&<label className="staff-search">{t('attendance')}<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>}
    {rows.length?<div className="table-scroll panel nonsurface cohort-table"><table><thead><tr>
      {['participantName','district','cohort','booking','trainingStatus',...(!report&&canMark?['attendance']:[])].map(k=><th key={k}>{t(k)}</th>)}
    </tr></thead><tbody>{rows.map(r=><tr key={r.id}>
      <th scope="row">{r.name}{!report&&<><br/><small>{r.email} · {r.phone}</small></>}</th><td>{r.district}</td>
      <td>{groups.get(r.cohort_id)?.name||'—'}</td><td>{t('order_'+r.state)}</td>
      <td>{!report&&canMark&&r.state==='confirmed'?<select aria-label={t('trainingStatus')+' · '+r.name} value={r.training} disabled={busy}
        onChange={e=>void mark(r.id,e.target.value as Training,null,null)}>
        {['registered','started','completed'].map(v=><option key={v} value={v}>{t('training_'+v)}</option>)}
      </select>:t('training_'+r.training)}</td>
      {!report&&canMark&&<td>{r.state==='confirmed'&&<select aria-label={t('attendance')+' · '+r.name}
        disabled={busy||!day} value={byDay.has(r.id)?String(byDay.get(r.id)):'-'} onChange={e=>void mark(r.id,null,day,e.target.value==='true')}>
        <option value="-" disabled>—</option><option value="true">{t('present')}</option><option value="false">{t('absent')}</option>
      </select>}</td>}
    </tr>)}</tbody></table></div>:loaded.data&&<Empty/>}
  </>
}
