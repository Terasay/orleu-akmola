import {useEffect,useState} from 'react'
import {ArrowRight,BookOpen,CalendarDays,ChevronDown,Clock3,Laptop,Printer,Search,UserRound} from 'lucide-react'
import {Link,useNavigate,useParams,useSearchParams} from 'react-router-dom'
import {useForm} from 'react-hook-form'
import {zodResolver} from '@hookform/resolvers/zod'
import {ContactValue,Empty,Feedback,LinkButton,PageTitle,Portrait,SectionTitle,isPlaceholderContact} from '../components/ui'
import {CourseEnrollment,CohortStatus,useCourseEnrollment} from '../components/Enrollment'
import {visibleGroups,type Availability} from '../lib/enrollment'
import {useLoad} from '../hooks/usePortal'
import {isDemo,submitApplication} from '../lib/api'
import {currency,useText} from '../lib/i18n'
import {applicationSchema,formats,groupPrice,matches,matchesTab,minPrice,stripLeadingEmoji,type ApplicationInput,type Course,type Data,type Teacher} from '../lib/model'

const official='https://orleu.edu.kz/ru/about/branches/akmola'
const mapEmbed='https://www.google.com/maps?q=%D0%9A%D0%BE%D0%BA%D1%88%D0%B5%D1%82%D0%B0%D1%83,+%D0%9A%D0%B0%D0%B7%D0%B0%D1%85%D1%81%D1%82%D0%B0%D0%BD&output=embed'
const twoGisUrl='https://2gis.kz/kokshetau'

function whatsappLink(phone:string,locale:'ru'|'kk'){
  if(!phone||isPlaceholderContact('phone',phone)) return ''
  const digits=phone.replace(/\D/g,'')
  const msg=locale==='kk'
    ?'Сәлеметсіз бе! ORLEU курстары туралы нақтылағым келеді.'
    :'Здравствуйте! Хочу узнать подробнее о курсах ORLEU.'
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
}

function CourseCard({course,data,compact=false,availability}:{course:Course;data:Data;compact?:boolean;availability?:Availability[]}){
  const {t,local,locale}=useText()
  const seminar=course.kind==='seminar'
  const Icon=seminar?CalendarDays:BookOpen
  const title=local(course,'title')
  const details='/courses/'+course.slug
  const registration='/registration?course='+course.id
  const teacher=data.teachers.find(item=>item.id===course.teacherIds[0])
  const category=data.categories.find(item=>item.id===course.category_id)
  const lengths=[...new Set(course.variants.map(v=>v.hours))]
  const group=availability?.find(g=>g.course_id===course.id&&g.enrollment==='open'&&g.available>0)
    ??availability?.find(g=>g.course_id===course.id&&g.enrollment==='next')
  const price=group?.price??minPrice(course)
  return <article className={'course-card'+(compact?' compact-card':'')}>
    {course.image&&<div className="card-art"><img src={course.image} alt="" loading="lazy"/></div>}
    <div className="card-body">
      <div className="course-heading"><Icon size={23} aria-hidden="true"/><h3><Link to={details}>{title}</Link></h3></div>
      <p>{local(course,'description')}</p>{availability&&<CohortStatus group={group}/>}
      {!compact&&<>
        <div className="meta">{category&&<span>{local(category,'name')}</span>}<span><Laptop size={16}/>{t(course.format)}</span>
          {group?.enrollment==='open'&&<span>{t('seats')}: {group.available}</span>}{lengths.length>0&&<span><Clock3 size={16}/>{lengths.join(' / ')} {t('hours')}</span>}</div>
        {teacher&&<div className="meta"><span><UserRound size={16}/>{local(teacher,'name')}</span></div>}
      </>}
      {(!compact||seminar)&&<div className="card-footer">
        {!compact&&Number.isFinite(price)&&<strong>{currency(price,locale)}</strong>}
        <Link className="button" to={registration}>{t('enroll')}</Link>
      </div>}
    </div>
  </article>
}

function CourseGrid({courses,data,compact=false,seminars=false,availability}:{courses:Course[];data:Data;compact?:boolean;seminars?:boolean;availability?:Availability[]}){
  return courses.length?<div className={'cards'+(seminars?' seminar-grid':'')}>{courses.map(course=>
    <CourseCard course={course} data={data} compact={compact} availability={availability} key={course.id}/>)}</div>:<Empty/>
}

function TeacherCard({teacher,courses}:{teacher:Teacher;courses:Course[]}){
  const {t,local}=useText()
  const assigned=courses.filter(c=>c.teacherIds.includes(teacher.id))
  return <article className="teacher-card"><Portrait key={teacher.photo} src={teacher.photo}/><div className="card-body">
    <h3><Link to={'/teachers/'+teacher.id}>{local(teacher,'name')}</Link></h3>
    <p>{local(teacher,'position')}</p>{local(teacher,'specialty')&&<small>{local(teacher,'specialty')}</small>}
    {assigned.length>0&&<ul className="plain-list">{assigned.map(c=><li key={c.id}><Link to={'/courses/'+c.slug}>{local(c,'title')}</Link></li>)}</ul>}
    <Link className="text-link" to={'/teachers/'+teacher.id}>{t('details')} <ArrowRight size={15}/></Link>
  </div></article>
}

function PlatformDirections(){
  const {t}=useText()
  return <div className="about">
    <img src="/images/about-photo.jpg" alt={t('platformTitle')} loading="lazy"/>
    <div>
      <h2 id="aboutTitle">{t('platformTitle')}</h2>
      <div className="features">
        <div className="feature">
          <h3>📚</h3>
          <p id="feature1">{t('feature1')}</p>
        </div>
        <div className="feature">
          <h3>👩‍🏫</h3>
          <p id="feature2">{t('feature2')}</p>
        </div>
        <div className="feature">
          <h3>🎓</h3>
          <p id="feature3">{t('feature3')}</p>
        </div>
        <div className="feature">
          <h3>💻</h3>
          <p id="feature4">{t('feature4')}</p>
        </div>
      </div>
    </div>
  </div>
}

function ContactsBlock({data}:{data:Data}){
  const {t,local,locale}=useText()
  const s=data.settings
  if(!s) return <Empty/>
  const waHref=whatsappLink(s.phone,locale)
  return <div className="contacts-grid">
    <div className="contact-info">
      <div className="contact-item">
        <div className="contact-icon" aria-hidden="true">📍</div>
        <div>
          <h3 id="officeTitle">{t('officeTitle')}</h3>
          <p id="officeAddress">{local(s,'address')}</p>
        </div>
      </div>
      <div className="contact-item">
        <div className="contact-icon" aria-hidden="true">📱</div>
        <div>
          <h3 id="phoneTitle">{t('phoneTitle')}</h3>
          <ContactValue kind="phone" value={s.phone}/>
        </div>
      </div>
      <div className="contact-item">
        <div className="contact-icon" aria-hidden="true">✉️</div>
        <div>
          <h3 id="emailTitle">{t('emailTitle')}</h3>
          <ContactValue kind="email" value={s.email}/>
        </div>
      </div>
      <div className="contact-actions">
        {waHref
          ?<a className="contact-button whatsapp" href={waHref} id="whatsappButton" rel="noopener noreferrer" target="_blank">{t('whatsappButton')}</a>
          :<a className="contact-button whatsapp" href="#register" id="whatsappButton">{t('whatsappButton')}</a>}
        <a className="contact-button map-link" href={twoGisUrl} id="twoGisButton" rel="noopener noreferrer" target="_blank">
          {t('twoGisButton')}
        </a>
      </div>
    </div>
    <div className="map-wrapper">
      <iframe
        allowFullScreen
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        src={mapEmbed}
        title="Google Maps — ORLEU"
      />
      <div className="map-fallback" id="mapFallback">{t('mapFallback')}</div>
    </div>
  </div>
}

export function Home({data}:{data:Data}){
  const {t,local,locale}=useText()
  const [selectedProgram,setSelectedProgram]=useState('')
  const courses=data.courses.filter(c=>c.kind==='course')
  const seminars=data.courses.filter(c=>c.kind==='seminar')
  const featured=(courses.filter(c=>c.featured).length?courses.filter(c=>c.featured):courses).slice(0,7)

  const minCoursePrice=Math.min(...courses.map(minPrice))
  const minSeminarPrice=Math.min(...seminars.map(minPrice))
  const formatStartPrice=(price:number)=>Number.isFinite(price)
    ?(locale==='kk'?`${currency(price,locale)} ${t('from')}`:`${t('from')} ${currency(price,locale)}`)
    :'—'
  const waHref=data.settings?.phone?whatsappLink(data.settings.phone,locale):''
  const phoneDestination=data.settings?.phone&&!isPlaceholderContact('phone',data.settings.phone)
    ?'tel:'+data.settings.phone.replace(/[^+\d]/g,'')
    :'#contacts'

  function handleSeminarEnroll(seminarId:string){
    setSelectedProgram(seminarId)
    document.getElementById('register')?.scrollIntoView({behavior:'smooth'})
  }

  return <>
    <section className="hero" aria-labelledby="heroMainTitle">
      <div className="hero-content">
        <img alt="ORLEU" id="heroLogo" src="/images/orleu-logo-white.png"/>
        <div id="heroText">
          <h1 className="hero-line hero-main" id="heroMainTitle">{t('heroTitle')}</h1>
          <div className="hero-line" id="heroSecondLine">{t('directionsNew')}</div>
          <div className="hero-line" id="heroThirdLine">{t('heroThirdLine')}</div>
        </div>
        <Link className="btn" to="/courses" id="heroButton">{t('explore')}</Link>
        <div aria-label={t('programs')} className="hero-offer">
          <div className="hero-eyebrow">
            <span className="hero-eyebrow-dot"/>
            <span id="heroYearText">{t('heroYearText')}</span>
          </div>
          <div className="hero-offer-grid">
            <Link className="hero-offer-card" to="/courses">
              <div className="hero-offer-icon" aria-hidden="true">📚</div>
              <div>
                <span className="hero-offer-label" id="heroCoursesLabel">{t('courses')}</span>
                <strong id="heroCoursesPrice">{formatStartPrice(minCoursePrice)}</strong>
              </div>
            </Link>
            <Link className="hero-offer-card" to="/seminars">
              <div className="hero-offer-icon" aria-hidden="true">🎓</div>
              <div>
                <span className="hero-offer-label" id="heroSeminarsLabel">{t('seminars')}</span>
                <strong id="heroSeminarsPrice">{formatStartPrice(minSeminarPrice)}</strong>
              </div>
            </Link>
            <Link className="hero-offer-card hero-offer-card--accent" to="/price">
              <div className="hero-offer-icon" aria-hidden="true">✨</div>
              <div>
                <span className="hero-offer-label" id="heroProgramsLabel">{t('heroProgramsLabel')}</span>
                <strong id="heroProgramsCount">{data.courses.length} {t('heroProgramsSuffix')}</strong>
              </div>
            </Link>
          </div>
          <div className="hero-offer-actions">
            <Link className="hero-offer-link hero-offer-link--primary" to="/price" id="heroOpenPrice">
              <span id="heroOpenPriceText">{t('viewPrice')}</span>
              <span aria-hidden="true">→</span>
            </Link>
            {waHref
              ?<a className="hero-offer-link hero-offer-link--secondary" href={waHref} id="heroWhatsapp" rel="noopener noreferrer" target="_blank">{t('heroWhatsapp')}</a>
              :<Link className="hero-offer-link hero-offer-link--secondary" to="/contacts" id="heroWhatsapp">{t('inquirePrice')}</Link>}
          </div>
          {data.settings?.phone&&<a className="hero-phone" href={phoneDestination}>
            <span className="hero-phone-icon" aria-hidden="true">☎</span>
            <span>
              <small id="heroPhoneLabel">{t('heroPhoneLabel')}</small>
              <strong>{data.settings.phone}</strong>
            </span>
          </a>}
        </div>
      </div>
    </section>

    <section id="courses" className="ref-section">
      <h2 className="title" id="coursesTitle">{t('programs')}</h2>
      {featured.length
        ?<div className="ref-cards">{featured.map(course=>
          <article className="ref-card" key={course.id}>
            <h3><Link to={'/courses/'+course.slug}>{local(course,'title')}</Link></h3>
            <p>{local(course,'description')}</p>
          </article>
        )}</div>
        :<Empty/>}
    </section>

    <section id="seminars" className="ref-section">
      <h2 className="title" id="seminarsTitle">{t('seminars')}</h2>
      {seminars.length
        ?<div className="ref-cards">{seminars.map(seminar=>
          <article className="ref-card seminar-card" key={seminar.id}>
            <h3>{local(seminar,'title')}</h3>
            <p>{local(seminar,'description')}</p>
            <button
              className="seminar-register-btn"
              type="button"
              onClick={()=>handleSeminarEnroll(seminar.id)}
            >
              {t('enroll')}
            </button>
          </article>
        )}</div>
        :<Empty/>}
    </section>

    <section id="about" className="ref-section">
      <PlatformDirections/>
    </section>

    <section id="register" className="ref-section">
      <h2 className="title" id="registerTitle">{t('enrollTitle')}</h2>
      <ApplicationForm data={data} preselectedId={selectedProgram} onCourseChange={setSelectedProgram}/>
    </section>

    <section id="contacts" className="ref-section">
      <h2 className="title" id="contactsTitle">{t('contacts')}</h2>
      <ContactsBlock data={data}/>
    </section>
  </>
}

const catalogAvailability=()=>visibleGroups()
export function Catalog({data,seminars=false}:{data:Data;seminars?:boolean}){
  const availability=useLoad(catalogAvailability,0)
  const {t,local}=useText()
  const [params]=useSearchParams()
  const [query,setQuery]=useState('')
  const [activeTab,setActiveTab]=useState(params.get('tab')||'')
  const [category,setCategory]=useState(params.get('category')||'')
  const [teacher,setTeacher]=useState('')
  const [format,setFormat]=useState('')
  const [sort,setSort]=useState('')
  const tabObj=data.tabs.find(item=>item.slug===activeTab||item.id===activeTab)
  const courses=data.courses.filter(c=>c.kind===(seminars?'seminar':'course')&&matches(query,local(c,'title'))
    &&(!tabObj||matchesTab(c,tabObj))
    &&(!category||c.category_id===category)&&(!teacher||c.teacherIds.includes(teacher))&&(!format||c.format===format))
  if(sort) courses.sort((a,b)=>sort==='asc'?minPrice(a)-minPrice(b):minPrice(b)-minPrice(a))
  return <><PageTitle title={t(seminars?'seminars':'programs')} description={t('browse')}/>
    <section className="wrap section">
      {!seminars&&data.tabs.length>0&&<div className="catalog-tabs" role="tablist" aria-label={t('tabs')}>
        <button type="button" role="tab" aria-selected={!tabObj} className={'catalog-tab'+(!tabObj?' active':'')} onClick={()=>setActiveTab('')}>{t('all')}</button>
        {data.tabs.map(tab=><button key={tab.id} type="button" role="tab" aria-selected={tabObj?.id===tab.id}
          className={'catalog-tab'+(tabObj?.id===tab.id?' active':'')} onClick={()=>setActiveTab(tab.slug)}>
          {local(tab,'title')}
        </button>)}
      </div>}
      <div className="filters catalog-filters">
      <label className="search"><span>{t('searchCourses')}</span><span className="search-wrap"><Search size={18}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('searchCourses')}/></span></label>
      <label>{t('category')}<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">{t('all')}</option>
        {data.categories.map(c=><option key={c.id} value={c.id}>{local(c,'name')}</option>)}</select></label>
      <label>{t('teacher')}<select value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">{t('all')}</option>
        {data.teachers.map(c=><option key={c.id} value={c.id}>{local(c,'name')}</option>)}</select></label>
      <label>{t('format')}<select value={format} onChange={e=>setFormat(e.target.value)}><option value="">{t('all')}</option>
        {formats.map(value=><option key={value} value={value}>{t(value)}</option>)}</select></label>
      <label>{t('sort')}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="">{t('choose')}</option>
        <option value="asc">{t('cheapest')}</option><option value="desc">{t('expensive')}</option></select></label>
    </div><CourseGrid courses={courses} data={data} seminars={seminars} availability={availability.data}/></section></>
}

export function CourseDetails({data}:{data:Data}){
  const {slug}=useParams()
  const {t,local}=useText()
  const c=data.courses.find(course=>course.slug===slug)
  if(!c) return <><PageTitle title={t('courses')}/><Empty/></>
  const category=data.categories.find(item=>item.id===c.category_id)
  return <CourseDetailContent course={c} data={data} category={category&&local(category,'name')}/>
}

function CourseDetailContent({course:c,data,category}:{course:Course;data:Data;category?:string}){
  const {t,local,locale}=useText()
  const signup=useCourseEnrollment(c.id)
  const staff=c.teacherIds.map(id=>data.teachers.find(item=>item.id===id)).filter((item):item is Teacher=>!!item)
  return <><PageTitle title={local(c,'title')} description={category}/>
    <div className="wrap section detail-grid"><article className="panel course-detail">{c.image&&<img className="about-image" src={c.image} alt=""/>}
      <h2>{t('description')}</h2><p className="preserve">{local(c,'description')}</p>
      {staff.length>0&&<><h2>{t('teachers')}</h2><ul className="plain-list">{staff.map((teacher,i)=><li key={teacher.id}>
        <Link to={'/teachers/'+teacher.id}>{local(teacher,'name')}</Link>{i===0&&' · '+t('lead')}</li>)}</ul></>}</article>
      <aside className="panel course-variants"><h2>{t('variants')}</h2><p><Laptop size={18}/>{t(c.format)}</p>
        <ul className="plain-list">{c.variants.map(v=><li className="row-between tariff" key={v.hours+'-'+v.price}><span>{v.hours} {t('hours')}</span><strong>{currency(v.price,locale)}</strong></li>)}</ul>
        {signup.data?.groups.length?<LinkButton to={'/registration?course='+c.id}>{t('enroll')}</LinkButton>:isDemo&&signup.data&&<LinkButton to={'/registration?course='+c.id}>{t('registration')}</LinkButton>}
      </aside>
    </div><CourseEnrollment course={c.id} enabled={!!data.settings?.applications_enabled}/></>
}

export function Price({data}:{data:Data}){
  const {t,local,locale}=useText()
  const [query,setQuery]=useState('')
  const [opened,setOpened]=useState<Record<string,boolean>>({})
  const groups=groupPrice(data.courses,data.categories,locale,query)
  function toggleAll(open:boolean){setOpened(Object.fromEntries(groups.map(group=>[group.category.id,open])))}
  return <><PageTitle title={t('price')} description={t('training')}/>
    <section className="wrap section price-content">
      <div className="price-tools">
        <label className="search"><span className="sr-only">{t('searchPrice')}</span><span className="search-wrap"><Search size={18}/>
          <input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={t('searchPrice')}/>
        </span></label>
        <div className="actions price-actions">
          <button className="button" onClick={()=>window.print()}><Printer size={17}/>{t('print')}</button>
          <Link className="button secondary" to="/contacts">{t('inquirePrice')}</Link>
          <button className="button secondary" onClick={()=>toggleAll(true)}>{t('expand')}</button>
          <button className="button secondary" onClick={()=>toggleAll(false)}>{t('collapse')}</button>
        </div>
      </div>
      {groups.length?groups.map(({category,courses},index)=>{
        const open=opened[category.id]??(index===0||!!query)
        const groupId='price-'+category.id
        return <article key={category.id} className="price-group">
          <h2><button className="price-title" aria-expanded={open} aria-controls={groupId}
            onClick={()=>setOpened(previous=>({...previous,[category.id]:!open}))}>
            <span>{local(category,'name')}</span><span className="count">{courses.length}</span><ChevronDown size={18}/></button></h2>
          <div id={groupId} className={'table-scroll price-table'+(open?'':' collapsed')}>
            <table><thead><tr><th>{t('program')}</th><th>{t('duration')}</th><th>{t('cost')}</th><th><span className="sr-only">{t('enroll')}</span></th></tr></thead>
              {courses.map(course=><tbody key={course.id}>{course.variants.map((variant,index)=>
                <tr key={variant.hours+'-'+variant.price}>
                  {index===0&&<th rowSpan={course.variants.length} scope="rowgroup"><Link to={'/courses/'+course.slug}>{local(course,'title')}</Link></th>}
                  <td>{variant.hours} {t('hours')}</td><td>{currency(variant.price,locale)}</td>
                  {index===0&&<td className="price-enroll" rowSpan={course.variants.length}><Link className="button" to={'/registration?course='+course.id}>{t('enroll')}</Link></td>}
                </tr>)}</tbody>)}
            </table>
          </div>
        </article>
      }):<Empty/>}
    </section></>
}

export function Teachers({data,detail=false}:{data:Data;detail?:boolean}){
  const {id}=useParams()
  const {t,local}=useText()
  const teacher=data.teachers.find(item=>item.id===id)
  if(detail) return teacher?<><PageTitle title={local(teacher,'name')} description={local(teacher,'position')}/>
    <section className="wrap section"><div className="teacher-detail"><Portrait key={teacher.photo} src={teacher.photo}/><div>
      <h2>{t('profile')}</h2><p>{local(teacher,'specialty')}</p><p className="preserve">{local(teacher,'bio')}</p></div></div>
      <SectionTitle title={t('courses')}/><CourseGrid courses={data.courses.filter(c=>c.teacherIds.includes(teacher.id))} data={data}/></section></>:<><PageTitle title={t('teachers')}/><Empty/></>
  return <><PageTitle title={t('teachers')} description={t('facultyCopy')}/><div className="wrap section">{data.teachers.length?
    <div className="cards">{data.teachers.map(teacher=><TeacherCard key={teacher.id} teacher={teacher} courses={data.courses}/>)}</div>:<Empty/>}</div></>
}

export function About({data,contacts=false}:{data:Data;contacts?:boolean}){
  const {t,local,locale}=useText()
  return <><PageTitle title={t(contacts?'contacts':'about')}/><section className="wrap section">
    {contacts?<ContactsBlock data={data}/>:<><PlatformDirections/>{data.settings&&<p className="preserve" style={{marginTop:28}}>{local(data.settings,'about')}</p>}</>}
    <a className="text-link external" href={locale==='kk'?official.replace('/ru/','/kk/'):official}>{t('official')} <ArrowRight size={17}/></a>
  </section></>
}

export function ApplicationForm({
  data,
  preselectedId='',
  onCourseChange,
}:{
  data:Data
  preselectedId?:string
  onCourseChange?:(id:string)=>void
}){
  const {t,local}=useText()
  const [params]=useSearchParams()
  const paramCourse=data.courses.find(c=>c.id===params.get('course'))?.id||''
  const selected=preselectedId||paramCourse
  const navigate=useNavigate()
  const [modal,setModal]=useState<'success'|'error'|'rateLimit'|null>(null)

  const {register,handleSubmit,reset,setValue,formState:{errors,isSubmitting}}=useForm<ApplicationInput>({
    resolver:zodResolver(applicationSchema),
    defaultValues:{
      first_name:'',
      last_name:'',
      phone:'',
      email:'',
      organization:'',
      course_id:selected,
      comment:'',
      website:'',
      consent:true,
    },
  })

  useEffect(()=>{
    if(selected){
      setValue('course_id',selected,{shouldValidate:false})
    }
  },[selected,setValue])

  useEffect(()=>{
    document.body.classList.toggle('modal-open',!!modal)
    return ()=>document.body.classList.remove('modal-open')
  },[modal])

  useEffect(()=>{
    if(!modal) return
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape') setModal(null)}
    document.addEventListener('keydown',onKey)
    return ()=>document.removeEventListener('keydown',onKey)
  },[modal])

  if(!data.settings?.applications_enabled) return <p className="notice">{t('disabled')}</p>
  if(data.courses.length===0) return <Empty/>

  const courses=data.courses.filter(c=>c.kind==='course')
  const seminars=data.courses.filter(c=>c.kind==='seminar')

  async function submit(values:ApplicationInput){
    try{
      if(!isDemo||(await visibleGroups(values.course_id)).length){navigate('/registration?course='+values.course_id);return}
      await submitApplication({...values,organization:values.organization||'',comment:values.comment||'',consent:true})
      reset({
        first_name:'',
        last_name:'',
        phone:'',
        email:'',
        organization:'',
        course_id:'',
        comment:'',
        website:'',
        consent:true,
      })
      onCourseChange?.('')
      setModal('success')
    }catch(e){
      setModal(e instanceof Error&&e.message.includes('rate_limited')?'rateLimit':'error')
    }
  }

  return <>
    <form className="ref-form" id="registerForm" noValidate onSubmit={handleSubmit(submit)}>
      <input
        id="firstName"
        type="text"
        autoComplete="given-name"
        placeholder={t('first_name')}
        aria-label={t('first_name')}
        aria-invalid={!!errors.first_name}
        {...register('first_name')}
      />
      {errors.first_name&&<small className="field-error">{t('invalid')}</small>}

      <input
        id="lastName"
        type="text"
        autoComplete="family-name"
        placeholder={t('last_name')}
        aria-label={t('last_name')}
        aria-invalid={!!errors.last_name}
        {...register('last_name')}
      />
      {errors.last_name&&<small className="field-error">{t('invalid')}</small>}

      <input
        id="phone"
        type="tel"
        autoComplete="tel"
        placeholder={t('phone')}
        aria-label={t('phone')}
        aria-invalid={!!errors.phone}
        {...register('phone')}
      />
      {errors.phone&&<small className="field-error">{t('invalid')}</small>}

      <input
        id="email"
        type="email"
        autoComplete="email"
        placeholder={t('email')}
        aria-label={t('email')}
        aria-invalid={!!errors.email}
        {...register('email')}
      />
      {errors.email&&<small className="field-error">{t('invalid')}</small>}

      <select
        id="course"
        aria-label={t('selectDefault')}
        aria-invalid={!!errors.course_id}
        {...register('course_id',{onChange:(e)=>onCourseChange?.(e.target.value)})}
      >
        <option value="">{t('selectDefault')}</option>
        {courses.map(c=><option key={c.id} value={c.id}>{stripLeadingEmoji(local(c,'title'))}</option>)}
        {seminars.length>0&&<optgroup label={t('seminars')}>
          {seminars.map(s=><option key={s.id} value={s.id}>{stripLeadingEmoji(local(s,'title'))}</option>)}
        </optgroup>}
      </select>
      {errors.course_id&&<small className="field-error">{t('invalid')}</small>}

      <label className="trap" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" {...register('website')}/></label>
      <input type="hidden" {...register('organization')}/>
      <input type="hidden" {...register('comment')}/>

      <button id="submitButton" type="submit" disabled={isSubmitting}>
        {t(isSubmitting?'sending':'registration')}
      </button>
    </form>

    <div
      className={'success-modal'+(modal?' open':'')+(modal==='error'||modal==='rateLimit'?' error':'')}
      id="successModal"
      aria-hidden={!modal}
    >
      <div className="success-modal__overlay" onClick={()=>setModal(null)}/>
      <div className="success-modal__content" role="dialog" aria-modal="true" aria-labelledby="successModalTitle">
        <div className="success-modal__icon">{modal==='error'||modal==='rateLimit'?'!':'✓'}</div>
        <h2 id="successModalTitle">
          {modal==='success'?t('successModalTitle'):t('errorModalTitle')}
        </h2>
        <p id="successModalText">
          {modal==='success'?t('successModalText'):modal==='rateLimit'?t('rateLimit'):t('errorModalText')}
        </p>
        <button className="success-modal__button" type="button" onClick={()=>setModal(null)}>
          {t('close')}
        </button>
      </div>
    </div>
  </>
}

export function Registration({data}:{data:Data}){
  const {t,local}=useText()
  const [params]=useSearchParams()
  const course=data.courses.find(c=>c.id===params.get('course'))
  return <><PageTitle title={t('enrollTitle')} description={course&&local(course,'title')}/>
    {course?<RegistrationCourse key={course.id} course={course} data={data}/>:<section className="wrap section form-page"><ApplicationForm data={data}/></section>}</>
}

function RegistrationCourse({course,data}:{course:Course;data:Data}){
  const state=useCourseEnrollment(course.id)
  if(state.pending||state.error) return <div className="wrap section"><Feedback pending={state.pending} error={state.error} retry={state.retry}/></div>
  return (!isDemo||state.data?.groups.length)?<CourseEnrollment course={course.id} enabled={!!data.settings?.applications_enabled}/>:<section className="wrap section form-page"><ApplicationForm data={data}/></section>
}
