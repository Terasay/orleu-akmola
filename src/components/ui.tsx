import {useEffect,useState,type ReactNode} from 'react'
import {ArrowRight,ChevronRight,GraduationCap,Landmark,MapPin,UserRound} from 'lucide-react'
import {Link,useLocation} from 'react-router-dom'
import {useText} from '../lib/i18n'

export function Brand(){
  const {t}=useText()
  return <Link className="site-brand" to="/" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}>
    <div className="logo">
      <img src="/images/orleu-logo.png" alt="ORLEU" width="56" height="56"/>
    </div>
    <div className="site-title">
      <div className="site-title-main">{t('brandMain')}</div>
      <div className="site-title-sub">{t('brandSub')}</div>
    </div>
  </Link>
}
export function LinkButton({to,children,secondary=false}:{to:string;children:ReactNode;secondary?:boolean}){
  return <Link to={to} className={'button'+(secondary?' secondary':'')}>{children}<ArrowRight size={17}/></Link>
}
export function PageTitle({title,description}:{title:string;description?:string}){
  const {t}=useText()
  return <div className="page-title"><div className="wrap"><div className="crumb"><Link to="/">{t('home')}</Link><ChevronRight size={14}/>{title}</div>
    <h1>{title}</h1>{description&&<p>{description}</p>}</div></div>
}
export function SectionTitle({title}:{title:string}){
  return <h2 className="section-title">{title}</h2>
}
export function Feedback({pending,error,retry}:{pending?:boolean;error?:boolean;retry?:()=>void}){
  const {t}=useText()
  if(!pending&&!error) return null
  return <div className="notice" role={error?'alert':'status'}>{t(error?'error':'loading')}
    {error&&retry&&<button className="secondary button" onClick={retry}>{t('retry')}</button>}</div>
}
export function Empty(){
  const {t}=useText()
  return <div className="empty"><GraduationCap size={30}/>{t('empty')}</div>
}
export function Portrait({src}:{src:string}){
  const [failed,setFailed]=useState(false)
  return <div className="portrait">{src&&!failed?<img loading="lazy" alt="" src={src} onError={()=>setFailed(true)}/>:<UserRound size={66} strokeWidth={1.25}/>}</div>
}
export function Placeholder({kind='institute'}:{kind?:'institute'|'map'}){
  const Icon=kind==='map'?MapPin:Landmark
  return <div className={'placeholder placeholder-'+kind} aria-hidden="true"><span><Icon size={47} strokeWidth={1.4}/></span></div>
}
export function isPlaceholderContact(kind:'phone'|'email',value:string){
  const destination=kind==='phone'?value.replace(/[^+\d]/g,''):value.trim()
  return !destination||(kind==='phone'?destination==='+70000000000':destination.endsWith('.test'))
}
export function ContactValue({kind,value}:{kind:'phone'|'email';value:string}){
  const destination=kind==='phone'?value.replace(/[^+\d]/g,''):value.trim()
  if(isPlaceholderContact(kind,value)) return <span>{value||'—'}</span>
  return <a href={(kind==='phone'?'tel:':'mailto:')+destination}>{value}</a>
}
export function Language(){
  const {change,locale}=useText()
  return <div className="language-switch">
    <button type="button" className={'lang-btn'+(locale==='kk'?' active':'')} lang="kk" aria-pressed={locale==='kk'} onClick={()=>void change('kk')}>
      🇰🇿 KZ
    </button>
    <button type="button" className={'lang-btn'+(locale==='ru'?' active':'')} lang="ru" aria-pressed={locale==='ru'} onClick={()=>void change('ru')}>
      🇷🇺 RU
    </button>
  </div>
}
export function ResetScroll(){
  const {pathname,hash}=useLocation()
  useEffect(()=>{
    if(hash){
      const id=hash.slice(1)
      const timer=window.setTimeout(()=>{
        document.getElementById(id)?.scrollIntoView({behavior:'smooth'})
      },50)
      return ()=>window.clearTimeout(timer)
    }
    window.scrollTo({top:0,behavior:'instant'})
  },[pathname,hash])
  return null
}
