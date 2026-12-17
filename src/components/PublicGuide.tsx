import {useEffect,useRef,useState} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {useText} from '../lib/i18n'

const stops=[
  {target:'.hero-content',route:'/',title:'guideHomeTitle',description:'guideHomeText'},
  {target:'#courses',route:'/#courses',title:'guideCoursesTitle',description:'guideCourses'},
  {target:'#seminars',route:'/#seminars',title:'guideSeminarsTitle',description:'guideSeminars'},
  {target:'#register',route:'/#register',title:'guideRegTitle',description:'guideRegistration'},
  {target:'#contacts',route:'/#contacts',title:'guideContactsTitle',description:'guideContacts'},
  {target:'#mobileMenu',route:'/price',title:'guideMenuTitle',description:'guideMenu'},
] as const

export function PublicGuide({onToggleMenu}:{onToggleMenu?:(open:boolean)=>void}){
  const trigger=useRef<HTMLButtonElement>(null)
  const [open,setOpen]=useState(false)
  const [step,setStep]=useState(0)
  const {t}=useText()
  const {pathname}=useLocation()
  const current=stops[step]
  const last=step===stops.length-1

  useEffect(()=>{
    const highlighted:HTMLElement[]=[]
    if(!open) return
    if(pathname==='/'){
      const el=document.querySelector<HTMLElement>(current.target)
      if(current.target==='#mobileMenu') onToggleMenu?.(true)
      else onToggleMenu?.(false)
      if(el){
        el.classList.add('site-guide-target')
        highlighted.push(el)
        if(current.target!=='#mobileMenu'){
          el.scrollIntoView({behavior:'smooth',block:'center'})
        }
      }
    }
    return ()=>{
      highlighted.forEach(el=>el.classList.remove('site-guide-target'))
    }
  },[open,step,current.target,pathname,onToggleMenu])

  useEffect(()=>{
    if(!open) return
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        setOpen(false)
        onToggleMenu?.(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('keydown',onKey)
    return ()=>document.removeEventListener('keydown',onKey)
  },[open,onToggleMenu])

  function dismiss(){
    setOpen(false)
    onToggleMenu?.(false)
    trigger.current?.focus()
  }

  return <>
    <button
      ref={trigger}
      className="site-guide-help"
      type="button"
      aria-label={t('guide')}
      onClick={()=>{setStep(0);setOpen(true)}}
    >
      ?
    </button>
    <div className={'site-guide-overlay'+(open?' open':'')} onClick={dismiss} aria-hidden={!open}/>
    <div
      className={'site-guide-card'+(open?' open':'')}
      role="dialog"
      aria-modal="true"
      aria-labelledby="siteGuideTitle"
      aria-hidden={!open}
    >
      <div className="site-guide-progress">{t('guideStep')} {step+1} / {stops.length}</div>
      <h3 id="siteGuideTitle">{t(current.title)}</h3>
      <p>{t(current.description)}</p>
      <div className="site-guide-actions">
        <button type="button" className="site-guide-button secondary" onClick={()=>step?setStep(step-1):dismiss()}>
          {t(step?'back':'guideSkip')}
        </button>
        <button type="button" className="site-guide-button primary" onClick={()=>last?dismiss():setStep(step+1)}>
          {t(last?'guideDone':'guideNext')}
        </button>
      </div>
      <div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
        <Link to={current.route} className="site-guide-staff-link" onClick={dismiss}>{t('guideOpen')} →</Link>
        <Link to="/login" className="site-guide-staff-link" onClick={dismiss}>{t('cabinet')} →</Link>
      </div>
    </div>
  </>
}
