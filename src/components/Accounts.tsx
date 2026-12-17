import {useState,type FormEvent} from 'react'
import {supabase} from '../lib/api'
import {accessRights} from '../lib/enrollment'
import {useLoad} from '../hooks/usePortal'
import {useText} from '../lib/i18n'
import {Feedback} from '../components/ui'

type Account={id:string;email:string;role:'admin'|'teacher';blocked:boolean;permissions:string[]|null}
type Command={action:string;id?:string;role?:string;blocked?:boolean;permissions?:string[];password?:string}
async function send<T>(body:Command):Promise<T>{
  if(!supabase) throw Error()
  const {data,error}=await supabase.functions.invoke('staff-access',{body})
  if(error) throw error
  return data
}
const load=()=>supabase?send<Account[]>({action:'list'}):Promise.resolve([])
export function Accounts(){
  const {t,translate}=useText()
  const {data=[],pending,error,retry}=useLoad(load,0)
  const [selected,setSelected]=useState<Account|null>(null)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [current,setCurrent]=useState('')
  async function run(command:Command,success='saved'){
    setBusy(true);setMessage('')
    try{await send(command);setMessage(success);retry();setSelected(null)}
    catch{setMessage('error')}
    finally{setBusy(false)}
  }
  if(!supabase) return <p className="notice">{translate('Управление паролями доступно после подключения Supabase.','Құпиясөздерді басқару Supabase қосылғаннан кейін қолжетімді.')}</p>
  function update(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!selected) return
    const form=new FormData(event.currentTarget)
    void run({action:'save',id:selected.id,role:String(form.get('role')),blocked:form.has('blocked'),permissions:form.getAll('permission').map(String)})
  }
  return <section className="cohort-block">
    <h2>{t('staffAccounts')}</h2><Feedback pending={pending} error={error} retry={retry}/>
    {message&&<p className="notice" role={message==='error'?'alert':'status'}>{t(message)}</p>}
    <div className="panel nonsurface table-scroll"><table><thead><tr><th>{t('email')}</th><th>{t('role')}</th><th>{t('status')}</th><th>{t('edit')}</th></tr></thead>
      <tbody>{data.map(account=><tr key={account.id}><th scope="row">{account.email}</th><td>{t(account.role==='admin'?'accountAdmin':'accountTeacher')}</td>
        <td>{t(account.blocked?'blocked':'active')}</td><td><button className="button secondary" onClick={()=>{setSelected(account);setCurrent('')}}>{t('edit')}</button></td></tr>)}</tbody></table></div>
    {selected&&<>
      <form className="panel form-grid" key={selected.id} onSubmit={update}>
        <label>{t('role')}<select name="role" defaultValue={selected.role}><option value="admin">{t('accountAdmin')}</option><option value="teacher">{t('accountTeacher')}</option></select></label>
        <label className="checkbox"><input type="checkbox" name="blocked" defaultChecked={selected.blocked}/>{t('blocked')}</label>
        <fieldset className="span-all"><legend>{t('access')}</legend>{accessRights.map(right=><label className="checkbox" key={right}>
          <input type="checkbox" name="permission" value={right} defaultChecked={selected.permissions?.includes(right)??true}/>
          {t(right==='groups'?'cohorts':right)}
        </label>)}</fieldset>
        <button className="button" disabled={busy}>{t('save')}</button>
      </form>
      <form className="panel form-grid" onSubmit={e=>{e.preventDefault();void run({action:'password',id:selected.id,password:current});setCurrent('')}}>
        <label>{t('temporaryPassword')}<input value={current} onChange={e=>setCurrent(e.target.value)} type="password" autoComplete="new-password" minLength={14} maxLength={72} required/></label>
        <button className="button" disabled={busy}>{t('setPassword')}</button>
      </form>
      <div className="actions"><button className="button secondary" disabled={busy} onClick={()=>void run({action:'reset',id:selected.id},'resetSent')}>{t('sendReset')}</button>
        <button className="button secondary" disabled={busy} onClick={()=>{if(confirm(t('removeConfirm'))) void run({action:'remove',id:selected.id})}}>{t('remove')}</button></div>
    </>}
  </section>
}
