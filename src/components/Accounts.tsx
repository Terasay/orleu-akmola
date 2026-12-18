import {useState,type FormEvent} from 'react'
import {callFunction,supabase} from '../lib/api'
import {useLoad} from '../hooks/usePortal'
import {useText} from '../lib/i18n'
import {failureKey} from '../lib/failure'
import {accessRights,corporateEmail,type Teacher} from '../lib/model'
import {Feedback} from './ui'

type Role='admin'|'staff'|'teacher'
type Account={id:string;name:string;email:string;role:Role;blocked:boolean;permissions:string[]|null}
type Command={action:string;id?:string;name?:string;email?:string;role?:string;blocked?:boolean;permissions?:string[];password?:string;teacherId?:string}
const send=<T,>(body:Command)=>callFunction<T>('staff-access',body)
const load=()=>supabase?send<Account[]>({action:'list'}):Promise.resolve([])
const roleLabel:Record<Role,string>={admin:'accountAdmin',staff:'accountStaff',teacher:'accountTeacher'}
const teacherRights=['courses','groups','learners','attendance','reports']
const blank:Account={id:'',name:'',email:'',role:'staff',blocked:false,permissions:teacherRights}
// Without look-alike characters: the password is usually read aloud or retyped.
function temporaryPassword(){
  const alphabet='abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint32Array(16)),value=>alphabet[value%alphabet.length]).join('')
}
function PasswordField(){
  const {t}=useText()
  const [value,setValue]=useState(temporaryPassword)
  return <label>{t('temporaryPassword')}<input name="password" autoComplete="off" spellCheck={false} minLength={14} maxLength={72} required value={value} onChange={e=>setValue(e.target.value)}/></label>
}
export function Accounts({teachers,self,refresh}:{teachers:Teacher[];self:string;refresh:()=>void}){
  const {t,translate,local}=useText()
  const {data=[],pending,error,retry}=useLoad(load,teachers,'accounts')
  const [selected,setSelected]=useState<Account|null>(null)
  const [role,setRole]=useState<Role>('staff')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [issued,setIssued]=useState<{email:string;password:string}|null>(null)
  function open(account:Account){setSelected(account);setRole(account.role);setMessage('');setIssued(null)}
  async function run(command:Command,success='saved'){
    setBusy(true);setMessage('')
    try{
      await send(command)
      setMessage(success);setSelected(null)
      setIssued(command.password?{email:command.email??selected?.email??'',password:command.password}:null)
      retry();refresh()
    }catch(error){setMessage(failureKey(error))}
    finally{setBusy(false)}
  }
  if(!supabase) return <p className="notice">{translate('Управление учётными записями доступно после подключения Supabase.','Есептік жазбаларды басқару Supabase қосылғаннан кейін қолжетімді.')}</p>
  function commit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!selected) return
    const form=new FormData(event.currentTarget)
    const value=(name:string)=>String(form.get(name)??'').trim()
    const common={name:value('name'),role,permissions:form.getAll('permission').map(String)}
    if(selected.id){void run({action:'save',id:selected.id,blocked:form.has('blocked'),...common});return}
    const email=value('email').toLowerCase()
    if(!corporateEmail.test(email)){setMessage('corporateOnly');return}
    void run({action:'create',email,password:String(form.get('password')),...common,...(role==='teacher'?{teacherId:value('teacher')}:{})})
  }
  const unlinked=teachers.filter(teacher=>!teacher.profile_id)
  const nameOf=(account:Account)=>{
    const card=teachers.find(teacher=>teacher.profile_id===account.id)
    return account.name||(card?local(card,'name'):'—')
  }
  const rights=role==='teacher'?accessRights.filter(right=>teacherRights.includes(right)):accessRights
  return <section className="cohort-block">
    <div className="row-between"><h2>{t('staffAccounts')}</h2><button className="button" onClick={()=>open(blank)}>{t('addStaff')}</button></div>
    <Feedback pending={pending} error={error} retry={retry}/>
    {issued&&<p className="notice next" role="status">{t('issuedPassword')}<br/><strong>{issued.email}</strong><strong className="issued">{issued.password}</strong></p>}
    {message&&<p className={'notice'+(['saved','resetSent'].includes(message)?'':' closed')} role={['saved','resetSent'].includes(message)?'status':'alert'}>{t(message)}</p>}
    {selected&&<><form className="panel form-grid" key={selected.id} onSubmit={commit}>
      <label>{t('name')}<input name="name" defaultValue={selected.name} minLength={2} maxLength={160} required/></label>
      <label>{t('corporateEmail')}<input name="email" type="email" defaultValue={selected.email} placeholder="name@orleu.edu.kz" disabled={!!selected.id} required/></label>
      {!selected.id&&<PasswordField/>}
      <label>{t('role')}<select value={role} onChange={e=>setRole(e.target.value as Role)}>{(['staff','teacher','admin'] as const).map(value=><option key={value} value={value}>{t(roleLabel[value])}</option>)}</select></label>
      {!selected.id&&role==='teacher'&&<label>{t('teacherCard')}<select name="teacher" required><option value="">{t('choose')}</option>
        {unlinked.map(teacher=><option key={teacher.id} value={teacher.id}>{local(teacher,'name')}</option>)}</select><small>{t('teacherCardHint')}</small></label>}
      {selected.id&&<label className="checkbox"><input type="checkbox" name="blocked" defaultChecked={selected.blocked}/>{t('blocked')}</label>}
      {role==='admin'?<p className="notice span-all">{t('allRights')}</p>:<fieldset className="span-all"><legend>{t('access')}</legend><div className="rights">{rights.map(right=><label className="checkbox" key={right}>
        <input type="checkbox" name="permission" value={right} defaultChecked={selected.permissions?.includes(right)??teacherRights.includes(right)}/>{t('right_'+right)}</label>)}</div></fieldset>}
      <div className="actions span-all"><button className="button" disabled={busy}>{t('save')}</button><button type="button" className="button secondary" onClick={()=>setSelected(null)}>{t('close')}</button></div>
    </form>
    {selected.id&&<><form className="panel form-grid" onSubmit={e=>{e.preventDefault();void run({action:'password',id:selected.id,password:String(new FormData(e.currentTarget).get('password'))})}}>
      <PasswordField/>
      <button className="button" disabled={busy}>{t('setPassword')}</button>
    </form>
    <div className="actions"><button className="button secondary" disabled={busy} onClick={()=>void run({action:'reset',id:selected.id},'resetSent')}>{t('sendReset')}</button>
      <button className="button secondary" disabled={busy} onClick={()=>{if(confirm(t('removeConfirm'))) void run({action:'remove',id:selected.id})}}>{t('remove')}</button></div></>}</>}
    <div className="panel nonsurface table-scroll"><table><thead><tr>{['name','role','access','status','edit'].map(key=><th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>{data.map(account=><tr key={account.id}><th scope="row">{nameOf(account)}<br/><small>{account.email}</small></th><td>{t(roleLabel[account.role])}</td>
        <td>{account.role==='admin'?t('allRights'):(account.permissions??teacherRights).map(right=>t('right_'+right)).join(', ')||'—'}</td>
        <td>{t(account.blocked?'blocked':'active')}</td><td>{account.id===self?t('yourAccount'):<button className="button secondary" onClick={()=>open(account)}>{t('edit')}</button>}</td></tr>)}</tbody></table></div>
  </section>
}
