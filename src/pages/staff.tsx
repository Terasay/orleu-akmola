import {useCallback,useEffect,useState,type FormEvent,type ReactNode} from 'react'
import {ArrowDown,ArrowUp,Download,Plus,Search,Trash2} from 'lucide-react'
import {Link,useNavigate,useParams} from 'react-router-dom'
import {z} from 'zod'
import {Empty,Feedback,Language,PageTitle,Portrait} from '../components/ui'
import {Accounts} from '../components/Accounts'
import {useAuth,useLoad} from '../hooks/usePortal'
import * as api from '../lib/api'
import {failureKey} from '../lib/failure'
import {useText} from '../lib/i18n'
import {applicationsCsv,courseCover,formats,kinds,matches,officialPayment,publications,slugify,statuses,tabFilterModes,type CatalogTab,type Category,type Course,type Data,type Settings,type Staff,type Status,type TabFilterMode,type Teacher} from '../lib/model'

type Refresh = ()=>void
const emptyCourse:Course={id:'',slug:'',title_ru:'',title_kk:'',description_ru:'',description_kk:'',category_id:'',tab_id:'',payment_url:'',
  status:'draft',kind:'course',format:'onsite',image:'',featured:false,demo:api.isDemo,teacherIds:[],variants:[]}
const emptyTeacher:Teacher={id:'',name_ru:'',name_kk:'',position_ru:'',position_kk:'',specialty_ru:'',specialty_kk:'',
  bio_ru:'',bio_kk:'',photo:'',published:true}
const emptySettings:Settings={id:1,address_ru:'',address_kk:'',about_ru:'',about_kk:'',phone:'',email:'',applications_enabled:false}

export function Login({auth}:{auth:ReturnType<typeof useAuth>}){
  const {t}=useText()
  const navigate=useNavigate()
  const [signedIn,setSignedIn]=useState(false)
  const [recovering,setRecovering]=useState(false)
  const [sent,setSent]=useState(false)
  const temporary=!!auth.staff?.password_change_required
  const changing=temporary||auth.inviteMode
  useEffect(()=>{if(signedIn&&auth.staff&&!changing) navigate(auth.staff.role==='teacher'?'/dashboard':'/admin',{replace:true})},[signedIn,auth.staff,changing,navigate])
  const [error,setError]=useState(false)
  const [busy,setBusy]=useState(false)
  async function login(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    setError(false)
    setBusy(true)
    try{
      const password=String(form.get('password')??'')
      if(!api.supabase) throw Error()
      if(changing&&password!==form.get('repeat')) throw Error()
      if(recovering&&!changing){
        await api.requestPasswordReset(String(form.get('email')).trim())
        setSent(true)
        return
      }
      if(temporary){
        const {error}=await api.supabase.functions.invoke('staff-access',{body:{action:'own_password',password}})
        if(error) throw error
        // Changing the password may end the current session, so the account signs in again.
        const again=await api.supabase.auth.signInWithPassword({email:auth.staff?.email??'',password})
        if(again.error) throw again.error
        auth.finishPassword()
        auth.finishInvite()
      }else if(auth.inviteMode){
        const {error}=await api.supabase.auth.updateUser({password})
        if(error) throw error
        auth.finishInvite()
      }else{
        const {error}=await api.supabase.auth.signInWithPassword({email:String(form.get('email')),password})
        if(error) throw error
      }
      setSignedIn(true)
    }catch{setError(true)}
    finally{setBusy(false)}
  }
  return <><PageTitle title={t('login')}/><div className="wrap section login-page">
    {auth.staff&&!changing&&<Link className="button" to={auth.staff.role==='teacher'?'/dashboard':'/admin'}>{t('cabinet')}</Link>}
    {api.isDemo?<div className="panel stack">{api.demoAccounts.map(staff=><button key={staff.id} className="button"
      onClick={()=>{api.chooseDemo(staff);navigate(staff.role==='teacher'?'/dashboard':'/admin')}}>{t({admin:'demoLogin',staff:'demoStaff',teacher:'demoTeacher'}[staff.role])}</button>)}</div>:
      <form className="panel stack" onSubmit={login}>
        {!changing&&<label>{t('corporateEmail')}<input type="email" name="email" autoComplete="username" placeholder="name@orleu.edu.kz" required/></label>}
        {(changing||!recovering)&&<label>{t(changing?'newPassword':'password')}<input name="password" type="password" autoComplete={changing?'new-password':'current-password'}
          minLength={temporary?14:changing?10:1} required/></label>}
        {changing&&<label>{t('repeatPassword')}<input name="repeat" type="password" autoComplete="new-password" required/></label>}
        <button disabled={busy} className="button">{t(busy?'loading':changing?'setPassword':recovering?'sendReset':'login')}</button>
        {error&&<p role="alert" className="field-error">{t(changing?'passwordError':recovering?'error':'signInError')}</p>}
        {sent&&recovering&&<p role="status" className="notice">{t('recoverySent')}</p>}
        {!changing&&<button type="button" className="text-link plain" onClick={()=>{setRecovering(!recovering);setError(false);setSent(false)}}>{t(recovering?'backToLogin':'forgotPassword')}</button>}
      </form>}
  </div></>
}

export function PasswordPage(){
  const {t}=useText()
  if(api.isDemo) return <><StaffHeader title={t('changePassword')}/><p className="notice">{t('demoPassword')}</p></>
  return <><StaffHeader title={t('changePassword')}/><ManagedForm save={async form=>{
    const password=String(form.get('password'))
    if(password!==form.get('repeat')) throw Error('passwordError')
    await api.changeOwnPassword(password)
  }}><label>{t('newPassword')}<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required/></label>
    <label>{t('repeatPassword')}<input name="repeat" type="password" autoComplete="new-password" required/></label></ManagedForm></>
}
export function StaffHeader({title,children}:{title:string;children?:ReactNode}){
  return <div className="staff-title"><h1>{title}</h1>{children}<Language/></div>
}
function ManagedForm({children,save,onSaved,action='save'}:{children:ReactNode;save:(form:FormData)=>Promise<void>;onSaved?:()=>void;action?:string}){
  const {t}=useText()
  const [busy,setBusy]=useState(false)
  const [result,setResult]=useState('')
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    setBusy(true)
    setResult('')
    try{await save(form);setResult('saved');onSaved?.()}
    catch(error){setResult(failureKey(error))}
    finally{setBusy(false)}
  }
  return <form className="panel form-grid" onSubmit={submit}>{children}
    <div className="span-all actions"><button className="button" disabled={busy}>{t(busy?'loading':action)}</button>
      {result&&<span className={result==='saved'?'success':'field-error'} role={result==='saved'?'status':'alert'}>{t(result)}</span>}</div>
  </form>
}
function Pair({field,row,area=false,required=false,max=200}:{field:string;row:object;area?:boolean;required?:boolean;max?:number}){
  const {t}=useText()
  return <>{['ru','kk'].map(locale=>{
    const name=field+'_'+locale
    const value=String((row as Record<string,unknown>)[name]??'')
    return <label key={name}>{t(field)} ({locale==='kk'?'KZ':'RU'})
      {area?<textarea name={name} defaultValue={value} maxLength={max} rows={5} required={required}/>:<input name={name} defaultValue={value} maxLength={max} required={required}/>}</label>
  })}</>
}
const field=(form:FormData,key:string)=>String(form.get(key)??'').trim()
const pair=(form:FormData,key:string)=>Object.fromEntries(['ru','kk'].map(l=>[key+'_'+l,field(form,key+'_'+l)]))

export function CourseManager({data,teacher=false,refresh}:{data:Data;teacher?:boolean;refresh:Refresh}){
  const {t,local}=useText()
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  const [kind,setKind]=useState('')
  const [editing,setEditing]=useState<string|null>(null)
  const [error,setError]=useState(false)
  const rows=data.courses.filter(c=>matches(query,local(c,'title'),c.slug)&&(!status||c.status===status)&&(!kind||c.kind===kind))
  async function remove(c:Course){
    if(!window.confirm(t('removeCourse'))) return
    setError(false)
    try {await api.removeCourse(c.id);refresh()} catch {setError(true)}
  }
  const selected=rows.find(c=>c.id===editing)
  return <><StaffHeader title={t('programs')}>{!teacher&&<Link className="button" to="/admin/courses/new"><Plus size={18}/>{t('add')}</Link>}</StaffHeader>
    <div className="filters">
      <label>{t('search')}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label>{t('status')}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t('all')}</option>
        {publications.map(s=><option key={s} value={s}>{t(s)}</option>)}</select></label>
      <label>{t('type')}<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">{t('all')}</option>
        {kinds.map(s=><option key={s} value={s}>{t(s)}</option>)}</select></label>
    </div>
    {error&&<Feedback error/>}
    {rows.length?<div className="table-scroll panel nonsurface"><table><thead><tr><th>{t('title')}</th><th>{t('type')}</th><th>{t('status')}</th><th>{t('actions')}</th></tr></thead>
      <tbody>{rows.map(c=><tr key={c.id}><th scope="row">{local(c,'title')}</th><td>{t(c.kind)}</td><td>{t(c.status)}</td>
        <td><div className="actions">{teacher?<button className="button secondary" onClick={()=>setEditing(c.id)}>{t('edit')}</button>:
          <><Link className="button secondary" to={'/admin/courses/'+c.id+'/edit'}>{t('edit')}</Link>
            <button className="icon-button danger" aria-label={t('remove')+' '+local(c,'title')} onClick={()=>void remove(c)}><Trash2 size={17}/></button></>}</div></td></tr>)}</tbody></table></div>:<Empty/>}
    {teacher&&selected&&<div className="editor" key={selected.id}><h2>{local(selected,'title')}</h2><ManagedForm save={async form=>{
      await api.updateDescription(selected.id,field(form,'description_ru'),field(form,'description_kk'));refresh()
    }}><Pair field="description" row={selected} area max={8000}/></ManagedForm></div>}
  </>
}
export function CourseEditor({data,refresh}:{data:Data;refresh:Refresh}){
  const {id}=useParams()
  const {t,local,translate}=useText()
  const navigate=useNavigate()
  const course=id?data.courses.find(c=>c.id===id):emptyCourse
  const [variants,setVariants]=useState(course?.variants.length||1)
  const [assignments,setAssignments]=useState(course?.teacherIds||[])
  const [lead,setLead]=useState(course?.teacherIds[0]||'')
  const [cover,setCover]=useState(course?.image||'')
  const [file,setFile]=useState<File>()
  const [round,setRound]=useState(0)
  const [titles,setTitles]=useState({title_ru:course?.title_ru||'',title_kk:course?.title_kk||''})
  const [preview,setPreview]=useState('')
  useEffect(()=>{
    if(!file){setPreview('');return}
    const url=URL.createObjectURL(file)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[file])
  if(!course) return <Empty/>
  const original=course
  async function save(form:FormData){
    const ordered=[lead,...assignments.filter(id=>id!==lead)].filter(id=>assignments.includes(id))
    const next={...original,...pair(form,'title'),...pair(form,'description'),slug:field(form,'slug')||slugify(field(form,'title_ru')),payment_url:field(form,'payment_url'),
      category_id:field(form,'category_id'),tab_id:field(form,'tab_id')||null,image:cover,kind:field(form,'kind') as Course['kind'],
      format:field(form,'format') as Course['format'],status:field(form,'status') as Course['status'],
      teacherIds:ordered,
      variants:Array.from({length:variants},(_,i)=>({hours:Number(form.get('hours'+i)),price:Number(form.get('price'+i))})),
    }
    if(new Set(next.variants.map(v=>v.hours+'/'+v.price)).size!==variants) throw Error('duplicateVariants')
    if(next.payment_url&&!officialPayment.test(next.payment_url)) throw Error('invalidPayment')
    await api.saveCourse(next,file)
  }
  return <><StaffHeader title={t(id?'edit':'add')}/><ManagedForm save={save} onSaved={()=>{refresh();navigate('/admin/courses')}}>
    <div className="form-grid span-all" onInput={event=>{const input=event.target as HTMLInputElement;if(input.name in titles) setTitles({...titles,[input.name]:input.value})}}><Pair field="title" row={course} required/></div>
    <Pair field="description" row={course} area max={8000}/>
    <label>{t('category')}<select name="category_id" defaultValue={course.category_id} required><option value="">{t('choose')}</option>
      {data.categories.map(c=><option value={c.id} key={c.id}>{local(c,'name')}</option>)}</select></label>
    <label>{t('catalogTab')}<select name="tab_id" defaultValue={course.tab_id||''}><option value="">—</option>
      {data.tabs.map(tab=><option value={tab.id} key={tab.id}>{local(tab,'title')}</option>)}</select></label>
    <label>{t('type')}<select name="kind" defaultValue={course.kind}>{kinds.map(s=><option value={s} key={s}>{t(s)}</option>)}</select></label>
    <label>{t('format')}<select name="format" defaultValue={course.format}>{formats.map(s=><option value={s} key={s}>{t(s)}</option>)}</select></label>
    <label>{t('status')}<select name="status" defaultValue={course.status}>{publications.map(s=><option value={s} key={s}>{t(s)}</option>)}</select></label>
    <label>{t('slug')}<input name="slug" defaultValue={course.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={140} placeholder={t('slugAuto')}/></label>
    <label className="span-all">{t('paymentUrl')}<input name="payment_url" type="url" defaultValue={course.payment_url} placeholder="https://beles.orleu.edu.kz/courses/course/…"/><small>{t('invalidPayment')}</small></label>
    <fieldset className="span-all cover-editor"><legend>{t('cover')}</legend><img src={preview||courseCover({image:cover,...titles})} alt={t('cover')}/>
      <div className="stack"><p>{t('coverHint')}</p><label>{t('coverUpload')}<input key={round} type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>setFile(event.target.files?.[0])}/></label>
        {(file||cover)&&<button type="button" className="button secondary" onClick={()=>{setFile(undefined);setCover('');setRound(n=>n+1)}}>{t('coverAuto')}</button>}</div></fieldset>
    <fieldset className="span-all"><legend>{t('variants')}</legend><div className="stack">
      {Array.from({length:variants},(_,i)=><div className="form-grid compact" key={i}>
        <label>{t('duration')} ({t('hours')})<input name={'hours'+i} type="number" min={1} max={10000} defaultValue={course.variants[i]?.hours} required/></label>
        <label>{t('cost')} (₸)<input name={'price'+i} type="number" min={0} max={100000000} defaultValue={course.variants[i]?.price} required/></label></div>)}
      <div className="actions"><button type="button" className="button secondary" disabled={variants>=20} onClick={()=>setVariants(n=>n+1)}>{t('add')}</button>
        <button type="button" className="button secondary" disabled={variants<=1} onClick={()=>setVariants(n=>n-1)}>{translate('Убрать последний','Соңғысын алып тастау')}</button></div>
    </div></fieldset>
    <fieldset className="span-all"><legend>{t('assignments')}</legend><div className="assignment-list">
      {data.teachers.map(teacher=><label className="checkbox" key={teacher.id}>
        <input type="checkbox" checked={assignments.includes(teacher.id)} onChange={e=>{
          setAssignments(e.target.checked?[...assignments,teacher.id]:assignments.filter(x=>x!==teacher.id))
        }}/>{local(teacher,'name')}</label>)}</div>
      {assignments.length>0&&<label>{t('lead')}<select value={lead} onChange={e=>setLead(e.target.value)}>
        <option value="">{t('choose')}</option>{data.teachers.filter(t=>assignments.includes(t.id)).map(teacher=>
          <option key={teacher.id} value={teacher.id}>{local(teacher,'name')}</option>)}</select></label>}
    </fieldset>
  </ManagedForm></>
}
export function TabManager({data,refresh}:{data:Data;refresh:Refresh}){
  const {t,local}=useText()
  const [selected,setSelected]=useState<CatalogTab|null>(null)
  const [error,setError]=useState('')
  const rows=data.tabs
  async function remove(id:string){
    if(!window.confirm(t('removeConfirm'))) return
    setError('')
    try{await api.removeTab(id);setSelected(null);refresh()}catch(error){setError(failureKey(error))}
  }
  async function move(index:number,delta:-1|1){
    const target=index+delta
    if(target<0||target>=rows.length) return
    const next=[...rows]
    const [item]=next.splice(index,1)
    next.splice(target,0,item)
    setError('')
    try{await api.reorderTabs(next.map(x=>x.id));refresh()}catch(error){setError(failureKey(error))}
  }
  const emptyTab:CatalogTab={id:'',slug:'',title_ru:'',title_kk:'',filter_mode:'custom',sort_order:rows.length+1,visible:true}
  return <><StaffHeader title={t('tabs')}><button className="button" onClick={()=>setSelected(emptyTab)}><Plus size={18}/>{t('add')}</button></StaffHeader>
    {error&&<p className="notice closed" role="alert">{t(error)}</p>}
    <div className="table-scroll panel nonsurface"><table><thead><tr><th>{t('title')}</th><th>{t('tabMode')}</th><th>{t('visibility')}</th><th>{t('actions')}</th></tr></thead>
      <tbody>{rows.map((tab,index)=><tr key={tab.id}><th scope="row">{local(tab,'title')}</th><td>{t('tab_'+tab.filter_mode)}</td><td>{t(tab.visible?'shown':'hidden')}</td><td><div className="actions">
        <button type="button" className="icon-button" aria-label={t('moveUp')+' '+local(tab,'title')} disabled={index===0} onClick={()=>void move(index,-1)}><ArrowUp size={16}/></button>
        <button type="button" className="icon-button" aria-label={t('moveDown')+' '+local(tab,'title')} disabled={index===rows.length-1} onClick={()=>void move(index,1)}><ArrowDown size={16}/></button>
        <button type="button" className="button secondary" onClick={()=>setSelected(tab)}>{t('edit')}</button>
        <button type="button" className="icon-button danger" aria-label={t('remove')+' '+local(tab,'title')} onClick={()=>void remove(tab.id)}><Trash2 size={17}/></button>
      </div></td></tr>)}</tbody></table></div>
    {!rows.length&&<Empty/>}
    {selected&&<div className="editor" key={selected.id||'new'}><h2>{selected.id?local(selected,'title'):t('add')}</h2><ManagedForm save={async f=>{
      await api.saveTab({
        ...selected,
        ...pair(f,'title'),
        slug:field(f,'slug')||slugify(field(f,'title_ru')),
        visible:f.has('visible'),
        filter_mode:field(f,'filter_mode') as TabFilterMode,
        sort_order:selected.id?selected.sort_order:rows.length+1,
      })
      refresh()
    }} onSaved={()=>setSelected(null)}>
      <Pair field="title" row={selected} required/>
      <label>{t('slug')}<input name="slug" defaultValue={selected.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} placeholder={t('slugAuto')}/></label>
      <label className="checkbox"><input type="checkbox" name="visible" defaultChecked={selected.visible}/>{t('tabVisible')}</label>
      <label>{t('tabMode')}<select name="filter_mode" defaultValue={selected.filter_mode}>
        {tabFilterModes.map(mode=><option key={mode} value={mode}>{t('tab_'+mode)}</option>)}
      </select></label>
    </ManagedForm></div>}
  </>
}
export function Categories({data,refresh}:{data:Data;refresh:Refresh}){
  const {t,local}=useText()
  const [selected,setSelected]=useState<Category|null>(null)
  const [error,setError]=useState('')
  const [query,setQuery]=useState('')
  const rows=data.categories.filter(c=>matches(query,local(c,'name')))
  async function remove(id:string){
    if(!window.confirm(t('removeConfirm'))) return
    setError('')
    try{await api.removeCategory(id);setSelected(null);refresh()}catch(error){setError(failureKey(error))}
  }
  return <><StaffHeader title={t('categories')}><button className="button" onClick={()=>setSelected({id:'',name_ru:'',name_kk:''})}><Plus size={18}/>{t('add')}</button></StaffHeader>
    <label className="staff-search">{t('search')}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {error&&<p className="notice closed" role="alert">{t(error)}</p>}
    <div className="table-scroll panel nonsurface"><table><thead><tr><th>{t('title')}</th><th>{t('edit')}</th></tr></thead>
      <tbody>{rows.map(c=><tr key={c.id}><th scope="row">{local(c,'name')}</th><td><div className="actions">
        <button className="button secondary" onClick={()=>setSelected(c)}>{t('edit')}</button>
        <button className="icon-button danger" aria-label={t('remove')+' '+local(c,'name')} onClick={()=>void remove(c.id)}><Trash2 size={17}/></button></div></td></tr>)}</tbody></table></div>
    {!rows.length&&<Empty/>}
    {selected&&<div className="editor" key={selected.id}><ManagedForm save={async f=>{
      await api.saveCategory({...selected,name_ru:field(f,'name_ru'),name_kk:field(f,'name_kk')});refresh()
    }} onSaved={()=>setSelected(null)}><Pair field="name" row={selected} required/></ManagedForm></div>}
  </>
}
export function TeacherManager({data,refresh,staff}:{data:Data;refresh:Refresh;staff?:Staff}){
  const {t,local,translate}=useText()
  const [selected,setSelected]=useState<Teacher|null>(null)
  const [query,setQuery]=useState('')
  useEffect(()=>{
    if(selected) document.getElementById('teacher-editor')?.focus()
  },[selected])
  const teacher=staff?data.teachers.find(t=>t.profile_id===staff.id):selected
  const [failure,setFailure]=useState('')
  async function remove(id:string){
    if(!window.confirm(t('removeConfirm'))) return
    setFailure('')
    try{await api.removeTeacher(id);refresh()}catch(error){setFailure(failureKey(error,'teacherInUse'))}
  }
  const rows=data.teachers.filter(r=>matches(query,local(r,'name'),local(r,'position')))
  return <><StaffHeader title={t(staff?'profile':'teachers')}>{!staff&&<button className="button" onClick={()=>setSelected({...emptyTeacher})}><Plus size={18}/>{t('add')}</button>}</StaffHeader>
    {!staff&&!selected&&<>
      <label className="staff-search">{t('search')}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {failure&&<p className="notice closed" role="alert">{t(failure)}</p>}
      {rows.length?<div className="table-scroll panel nonsurface"><table><thead><tr><th>{t('name')}</th><th>{t('position')}</th><th>{t('status')}</th><th>{t('edit')}</th></tr></thead>
      <tbody>{rows.map(item=><tr key={item.id}><th scope="row">{local(item,'name')}</th><td>{local(item,'position')}</td>
        <td>{t(item.published?'published':'draft')}</td><td><div className="actions"><button className="button secondary" onClick={()=>setSelected(item)}>{t('edit')}</button>
          {!item.profile_id&&<button className="icon-button danger" aria-label={t('remove')+' '+local(item,'name')} onClick={()=>void remove(item.id)}><Trash2 size={17}/></button>}</div></td></tr>)}</tbody></table></div>:<Empty/>}</>}
    {!teacher&&staff&&<Empty/>}
    {teacher&&<div className="editor" id="teacher-editor" tabIndex={-1} key={teacher.id}>
      {!staff&&<button type="button" className="button secondary" onClick={()=>setSelected(null)}>{translate('К списку преподавателей','Оқытушылар тізіміне')}</button>}
      <h2>{local(teacher,'name')||t('add')}</h2>
      <ManagedForm save={async form=>{
        const next={...teacher,...pair(form,'name'),...pair(form,'specialty'),...pair(form,'bio')}
        if(staff) await api.updateProfile(next)
        else{
          const file=form.get('photo')
          await api.saveTeacher({...next,...pair(form,'position'),published:form.has('published')},file instanceof File&&file.size?file:undefined)
          setSelected(null)
        }
        refresh()
      }}>
        <div className="small-portrait span-all"><Portrait key={teacher.photo} src={teacher.photo}/></div>
        <Pair field="name" row={teacher} required max={160}/>
        {!staff&&<Pair field="position" row={teacher}/>}
        <Pair field="specialty" row={teacher}/>
        <Pair field="bio" row={teacher} area max={4000}/>
        {!staff&&<><label>{t('photo')} (JPEG, PNG, WebP)<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"/></label>
          <label className="checkbox"><input type="checkbox" name="published" defaultChecked={teacher.published}/>{t('published')}</label></>}
      </ManagedForm>
    </div>}
  </>
}
export function Users({data,refresh,staff}:{data:Data;refresh:Refresh;staff:Staff}){
  const {t,local,translate}=useText()
  const unlinked=data.teachers.filter(teacher=>!teacher.profile_id)
  return <><StaffHeader title={t('users')}/><Accounts teachers={data.teachers} self={staff.id} refresh={refresh}/>
    <div className="table-scroll panel nonsurface"><table><thead><tr><th>{t('name')}</th><th>{t('status')}</th></tr></thead>
      <tbody>{data.teachers.map(item=><tr key={item.id}><th scope="row">{local(item,'name')}</th>
        <td>{item.profile_id?translate('Учётная запись привязана','Есептік жазба байланыстырылған'):translate('Без учётной записи','Есептік жазбасы жоқ')}</td></tr>)}</tbody></table></div>
    <div className="editor"><h2>{t('invite')}</h2>{api.isDemo&&<p className="notice">{translate('Учётная запись создаётся только в браузере.','Есептік жазба тек браузерде жасалады.')}</p>}
      {unlinked.length?<><p className="notice">{t('inviteHint')}</p><ManagedForm action="sendInvite" save={async form=>{await api.invite(z.email().parse(field(form,'email')),field(form,'teacher'));refresh()}}>
        <label>{t('teacher')}<select name="teacher" required><option value="">{t('choose')}</option>
          {unlinked.map(teacher=><option key={teacher.id} value={teacher.id}>{local(teacher,'name')}</option>)}</select></label>
        <label>{t('corporateEmail')}<input name="email" type="email" placeholder="name@orleu.edu.kz" maxLength={160} required/></label>
      </ManagedForm></>:<Empty/>}</div></>
}
export function SettingsForm({data,refresh}:{data:Data;refresh:Refresh}){
  const {t}=useText()
  const settings=data.settings||emptySettings
  return <><StaffHeader title={t('settings')}/><ManagedForm save={async form=>{
    await api.saveSettings({...settings,...pair(form,'address'),...pair(form,'about'),phone:field(form,'phone'),email:z.email().parse(field(form,'email')),
      applications_enabled:form.has('enabled')});refresh()
  }}>
    <Pair field="address" row={settings} required/><Pair field="about" row={settings} area required max={8000}/>
    <label>{t('phone')}<input type="tel" name="phone" defaultValue={settings.phone} maxLength={40} required/></label>
    <label>{t('email')}<input type="email" name="email" defaultValue={settings.email} maxLength={160} required/></label>
    <label className="checkbox span-all"><input type="checkbox" name="enabled" defaultChecked={settings.applications_enabled}/>{t('acceptApplications')}</label>
  </ManagedForm></>
}
export function Applications({data,office}:{data:Data;office:boolean}){
  const {t,local,locale}=useText()
  const [filter,setFilter]=useState('')
  const [query,setQuery]=useState('')
  const [notice,setNotice]=useState(false)
  const [changing,setChanging]=useState('')
  const fetchRows=useCallback(()=>api.applications(),[])
  const {data:applications=[],pending,error,retry}=useLoad(fetchRows,data,'applications')
  const courseTitle=(id:string)=>{const row=data.courses.find(c=>c.id===id);return row?local(row,'title'):'—'}
  const displayDate=(date:string)=>new Intl.DateTimeFormat(locale==='ru'?'ru-KZ':'kk-KZ',{dateStyle:'medium',timeStyle:'short'}).format(new Date(date))
  const fields=['date','first_name','last_name','phone','email','organization','course','comment','status']
  const rows=applications.filter(a=>(!filter||a.status===filter)&&matches(query,a.first_name+' '+a.last_name,a.email,a.organization,courseTitle(a.course_id)))
  function download(){
    const csv=applicationsCsv([fields.map(x=>t(x)),...rows.map(a=>[a.created_at,a.first_name,a.last_name,a.phone,a.email,a.organization,courseTitle(a.course_id),a.comment,t(a.status)])])
    const href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
    const anchor=document.createElement('a');anchor.href=href;anchor.download='applications.csv';anchor.click()
    setTimeout(()=>URL.revokeObjectURL(href),1000)
  }
  async function change(id:string,status:Status){
    setChanging(id);setNotice(false)
    try{await api.changeStatus(id,status);retry()}catch{setNotice(true)}finally{setChanging('')}
  }
  return <><StaffHeader title={t('applications')}>{office&&<button className="button secondary" onClick={download} disabled={!rows.length}><Download size={17}/>{t('exportCsv')}</button>}</StaffHeader>
    <p className="notice">{t('applicationsHint')}</p>
    <div className="filters"><label className="search"><span>{t('search')}</span><span className="search-wrap"><Search size={18}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></span></label>
      <label>{t('status')}<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{t('all')}</option>
        {statuses.map(s=><option key={s} value={s}>{t(s)}</option>)}</select></label></div>
    <Feedback pending={pending} error={error||notice} retry={retry}/>
    {rows.length?<div className="table-scroll panel nonsurface"><table><thead><tr>{['date','name','contacts','organization','course','comment','status'].map(k=><th key={k}>{t(k)}</th>)}</tr></thead>
      <tbody>{rows.map(a=><tr key={a.id}><td>{displayDate(a.created_at)}</td>
        <th scope="row">{a.first_name} {a.last_name}</th><td>{a.phone}<br/>{a.email}</td><td>{a.organization}</td><td>{courseTitle(a.course_id)}</td><td>{a.comment||'—'}</td>
        <td><select aria-label={t('status')+' · '+a.first_name+' '+a.last_name} value={a.status} disabled={changing===a.id||pending}
          onChange={e=>void change(a.id,e.target.value as Status)}>{statuses.map(s=><option key={s} value={s}>{t(s)}</option>)}</select></td></tr>)}</tbody></table></div>:!pending&&<Empty/>}
  </>
}
export function AuditLog(){
  const {t,translate,locale}=useText()
  const {data=[],error,pending,retry}=useLoad(api.auditLog,0,'audit')
  const labels:Record<string,string>={courses:'programs',catalog_tabs:'tabs',categories:'categories',teachers:'teachers',course_variants:'variants',
    course_teachers:'assignments',site_settings:'settings',applications:'applications',profiles:'users',cohorts:'cohorts',course_contacts:'responsible',enrollments:'learners'}
  const operations:Record<string,string>={INSERT:'add',UPDATE:'edit',DELETE:'remove',INVITE:'invite',CONFIRM:'confirmPayment',REJECT:'rejectPayment',PASSWORD:'setPassword',RESET:'sendReset',REMOVE:'remove'}
  return <><StaffHeader title={t('audit')}/><Feedback error={error} pending={pending} retry={retry}/>
    {data.length?<div className="table-scroll panel nonsurface"><table><thead><tr>{['date','entity','operation','users'].map(key=><th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>{data.map((log,i)=><tr key={log.id+'-'+i}><td>{new Date(log.created_at).toLocaleString(locale==='ru'?'ru-KZ':'kk-KZ')}</td>
        <td>{t(labels[log.entity]||'settings')}<br/><small>{log.entity_id}</small></td><td>{t(operations[log.operation]||'edit')}</td>
        <td>{log.actor_id||translate('Система','Жүйе')}</td></tr>)}</tbody></table></div>:!pending&&<Empty/>}</>
}
