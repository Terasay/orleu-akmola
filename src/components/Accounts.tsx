import {useState,type FormEvent} from 'react'
import {supabase} from '../lib/api'
import {useLoad} from '../hooks/usePortal'
import {useText} from '../lib/i18n'
import {accessRights,corporateEmail} from '../lib/model'
import {Feedback} from './ui'

type Role='admin'|'staff'|'teacher'
type Account={id:string;name:string;email:string;role:Role;blocked:boolean;permissions:string[]|null}
type Command={action:string;id?:string;name?:string;email?:string;role?:string;blocked?:boolean;permissions?:string[];password?:string}
async function send<T>(body:Command):Promise<T>{
  if(!supabase) throw Error()
  const {data,error}=await supabase.functions.invoke('staff-access',{body})
  if(error) throw error
  return data
}
const load=()=>supabase?send<Account[]>({action:'list'}):Promise.resolve([])
const roleLabel:Record<Role,string>={admin:'accountAdmin',staff:'accountStaff',teacher:'accountTeacher'}
const teacherRights=['courses','groups','learners','attendance','reports']
const blank:Account={id:'',name:'',email:'',role:'staff',blocked:false,permissions:teacherRights}
export function Accounts(){
  const {t,translate}=useText()
  const {data=[],pending,error,retry}=useLoad(load,0,'accounts')
  const [selected,setSelected]=useState<Account|null>(null)
  const [role,setRole]=useState<Role>('staff')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  function open(account:Account){setSelected(account);setRole(account.role);setMessage('')}
  async function run(command:Command,success='saved'){
    setBusy(true);setMessage('')
    try{await send(command);setMessage(success);retry();setSelected(null)}
    catch{setMessage('error')}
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
    void run({action:'create',email,password:String(form.get('password')),...common})
  }
  const rights=role==='teacher'?accessRights.filter(right=>teacherRights.includes(right)):accessRights
  return <section className="cohort-block">
    <div className="row-between"><h2>{t('staffAccounts')}</h2><button className="button" onClick={()=>open(blank)}>{t('addStaff')}</button></div>
    <Feedback pending={pending} error={error} retry={retry}/>
    {message&&<p className="notice" role={['saved','resetSent'].includes(message)?'status':'alert'}>{t(message)}</p>}
    {selected&&<><form className="panel form-grid" key={selected.id} onSubmit={commit}>
      <label>{t('name')}<input name="name" defaultValue={selected.name} minLength={2} maxLength={160} required/></label>
      <label>{t('corporateEmail')}<input name="email" type="email" defaultValue={selected.email} placeholder="name@orleu.edu.kz" disabled={!!selected.id} required/></label>
      {!selected.id&&<label>{t('temporaryPassword')}<input name="password" type="password" autoComplete="new-password" minLength={14} maxLength={72} required/></label>}
      <label>{t('role')}<select value={role} onChange={e=>setRole(e.target.value as Role)}>{(['staff','teacher','admin'] as const)
        .filter(value=>selected.id||value!=='teacher').map(value=><option key={value} value={value}>{t(roleLabel[value])}</option>)}</select></label>
      {selected.id&&<label className="checkbox"><input type="checkbox" name="blocked" defaultChecked={selected.blocked}/>{t('blocked')}</label>}
      {role==='admin'?<p className="notice span-all">{t('allRights')}</p>:<fieldset className="span-all"><legend>{t('access')}</legend><div className="rights">{rights.map(right=><label className="checkbox" key={right}>
        <input type="checkbox" name="permission" value={right} defaultChecked={selected.permissions?.includes(right)??teacherRights.includes(right)}/>{t('right_'+right)}</label>)}</div></fieldset>}
      <div className="actions span-all"><button className="button" disabled={busy}>{t('save')}</button><button type="button" className="button secondary" onClick={()=>setSelected(null)}>{t('close')}</button></div>
    </form>
    {selected.id&&<><form className="panel form-grid" onSubmit={e=>{e.preventDefault();void run({action:'password',id:selected.id,password:String(new FormData(e.currentTarget).get('password'))})}}>
      <label>{t('temporaryPassword')}<input name="password" type="password" autoComplete="new-password" minLength={14} maxLength={72} required/></label>
      <button className="button" disabled={busy}>{t('setPassword')}</button>
    </form>
    <div className="actions"><button className="button secondary" disabled={busy} onClick={()=>void run({action:'reset',id:selected.id},'resetSent')}>{t('sendReset')}</button>
      <button className="button secondary" disabled={busy} onClick={()=>{if(confirm(t('removeConfirm'))) void run({action:'remove',id:selected.id})}}>{t('remove')}</button></div></>}</>}
    <div className="panel nonsurface table-scroll"><table><thead><tr>{['name','role','access','status','edit'].map(key=><th key={key}>{t(key)}</th>)}</tr></thead>
      <tbody>{data.map(account=><tr key={account.id}><th scope="row">{account.name||'—'}<br/><small>{account.email}</small></th><td>{t(roleLabel[account.role])}</td>
        <td>{account.role==='admin'?t('allRights'):(account.permissions??teacherRights).map(right=>t('right_'+right)).join(', ')||'—'}</td>
        <td>{t(account.blocked?'blocked':'active')}</td><td><button className="button secondary" onClick={()=>open(account)}>{t('edit')}</button></td></tr>)}</tbody></table></div>
  </section>
}
