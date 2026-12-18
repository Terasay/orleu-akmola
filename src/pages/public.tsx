import {useCallback,useState} from 'react'
import {ArrowLeft,ArrowRight,ChevronDown,MapPin,Phone,Printer,Search} from 'lucide-react'
import {Link,Navigate,useParams,useSearchParams} from 'react-router-dom'
import {ContactValue,Empty,Feedback,PageTitle,Portrait,SectionTitle} from '../components/ui'
import {CohortStatus,Contacts,CourseAside,Row,TrainerCard,usePeriod,useTrainer} from '../components/Enrollment'
import {courseGroups,indicator,payable,visibleGroups,type Availability} from '../lib/enrollment'
import {useLoad} from '../hooks/usePortal'
import {currency,useText} from '../lib/i18n'
import {courseCover,groupPrice,hoursAt,matchesTab,matchesWords,minPrice,type Course,type Data,type Teacher} from '../lib/model'

const official='https://orleu.edu.kz/ru/about/branches/akmola'
export const instagram='https://www.instagram.com/orleu_akmola/'
const map={
  embed:'https://yandex.kz/map-widget/v1/?ol=biz&oid=165607017938',
  yandex:'https://yandex.kz/maps/org/orleu/165607017938/',
  twoGis:'https://2gis.kz/kokshetau/search/'+encodeURIComponent('Кокшетау, Абая 71'),
}

function CourseCard({course,data,availability}:{course:Course;data:Data;availability?:Availability[]}){
  const {t,local}=useText()
  const period=usePeriod()
  const {current,next}=courseGroups(availability??[],course.id)
  const details='/courses/'+course.slug
  const price=current?.price??minPrice(course)
  const closed=!!availability&&(!current||!payable(current))
  return <article className="course-card">
    <div className="card-art"><img src={courseCover(course)} alt="" loading="lazy"/>{availability&&<CohortStatus group={current}/>}</div>
    <div className="card-body">
      <h3><Link to={details}>{local(course,'title')}</Link></h3>
      <TrainerCard course={course} group={current} data={data}/>
      <div><Row label={t('duration')}>{hoursAt(course,price)} {t('hours')}</Row><Row label={t('period')}>{period(current)}</Row>
        {current&&<Row label={t('freeSeats')}>{current.available} / {current.capacity}</Row>}</div>
      {current&&<div className={'seat-bar '+indicator(current)} aria-hidden="true"><i style={{width:100*(1-current.available/current.capacity)+'%'}}/></div>}
      <div className="card-footer"><span className="muted">{t('cost')}</span><strong className="price">{currency(price)}</strong>
        <div className="actions"><Link className={'button'+(closed?' secondary':'')} to={details} aria-label={t('details')+': '+local(course,'title')}>{t('details')}</Link>
          {next&&<Link className="button violet" to={details+'?group='+next.id}>{t('nextCohort')}</Link>}</div></div>
    </div>
  </article>
}
function CourseGrid({courses,data,availability}:{courses:Course[];data:Data;availability?:Availability[]}){
  return courses.length?<div className="cards">{courses.map(course=><CourseCard course={course} data={data} availability={availability} key={course.id}/>)}</div>:<Empty/>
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

const allGroups=()=>visibleGroups()
export function Catalog({data,seminars=false}:{data:Data;seminars?:boolean}){
  const availability=useLoad(allGroups,0)
  const {t,local}=useText()
  const trainer=useTrainer(data)
  const [params,setParams]=useSearchParams()
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  const tabs=seminars?[]:data.tabs.filter(tab=>tab.visible)
  const active=tabs.find(tab=>tab.slug===params.get('tab'))
  const programs=data.courses.filter(course=>!seminars||course.kind==='seminar')
  const courses=programs.filter(course=>{
    const {current}=courseGroups(availability.data??[],course.id)
    return (!active||matchesTab(course,active))&&(!status||indicator(current)===status)
      &&matchesWords(query,course.title_ru,course.title_kk,course.description_ru,course.description_kk,trainer(course,current).name)
  })
  return <div className="wrap page">
    <section className="catalog-heading"><div><p className="eyebrow">{t('catalog')}</p><h1>{t(seminars?'seminars':'chooseCourse')}</h1>
      <p>{t('training')} · {t('programs')}: {programs.length}</p></div>
      <ol className="catalog-hint">{['hintCourse','hintData','hintPayment'].map((key,i)=><li key={key}><span>{i+1}</span>{t(key)}</li>)}</ol></section>
    {tabs.length>0&&<div className="catalog-tabs" role="tablist" aria-label={t('tabs')}>
      {[undefined,...tabs].map(tab=><button key={tab?.id??'all'} type="button" role="tab" aria-selected={active===tab} className={'catalog-tab'+(active===tab?' active':'')}
        onClick={()=>setParams(tab?{tab:tab.slug}:{},{replace:true})}>{tab?local(tab,'title'):t('allCourses')}</button>)}
    </div>}
    <div className="filters catalog-filters">
      <label className="search"><span>{t('searchCourses')}</span><span className="search-wrap"><Search size={18}/>
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('searchHint')}/></span></label>
      <label>{t('status')}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t('all')}</option>
        {['open','few','closed','next'].map(value=><option key={value} value={value}>{t('cohort_'+value)}</option>)}</select></label>
    </div>
    <p className="result-count" role="status">{t('found')}: {courses.length}</p>
    {availability.error&&<Feedback error retry={availability.retry}/>}
    <CourseGrid courses={courses} data={data} availability={availability.data}/>
    <Contacts/>
  </div>
}

export function CourseDetails({data}:{data:Data}){
  const {slug}=useParams()
  const course=data.courses.find(item=>item.slug===slug)
  return course?<CourseContent key={course.id} course={course} data={data}/>:<div className="wrap page"><Empty/></div>
}
function CourseContent({course,data}:{course:Course;data:Data}){
  const {t,local}=useText()
  const period=usePeriod()
  const [params,setParams]=useSearchParams()
  const load=useCallback(()=>visibleGroups(course.id),[course.id])
  const state=useLoad(load,0,course.id)
  const groups=state.data??[]
  const selected=groups.find(group=>group.id===params.get('group'))??courseGroups(groups,course.id).current
  return <div className="wrap page stack">
    <Link className="text-link" to="/"><ArrowLeft size={17}/>{t('allCourses')}</Link>
    <div className="checkout"><article className="panel course-detail"><img className="cover" src={courseCover(course)} alt=""/>
      <h1>{local(course,'title')}</h1>
      <div className="chips">{selected&&<span>{t('cohort')} № {selected.name}</span>}<span>{hoursAt(course,selected?.price??minPrice(course))} {t('hours')}</span><span>{t(course.format)}</span></div>
      <TrainerCard course={course} group={selected} data={data}/>
      <h2>{t('aboutCourse')}</h2><p className="preserve">{local(course,'description')}</p>
      <h2>{t('conditions')}</h2><Row label={t('period')}>{period(selected)}</Row>
      {selected&&<Row label={t('freeSeats')}>{selected.available} / {selected.capacity}</Row>}
    </article>
    {state.data?<CourseAside course={course} groups={groups} data={data} selected={selected} select={id=>setParams({group:id},{replace:true})}/>:
      <aside><Feedback pending={state.pending} error={state.error} retry={state.retry}/></aside>}</div>
    <Contacts course={course.id}/>
  </div>
}
export function LegacyRegistration({data}:{data:Data}){
  const [params]=useSearchParams()
  const course=data.courses.find(item=>item.id===params.get('course'))
  return <Navigate replace to={course?'/courses/'+course.slug:'/'}/>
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
                  <td>{variant.hours} {t('hours')}</td><td>{currency(variant.price)}</td>
                  {index===0&&<td className="price-enroll" rowSpan={course.variants.length}><Link className="button" to={'/courses/'+course.slug}>{t('enroll')}</Link></td>}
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
  const availability=useLoad(allGroups,0)
  const teacher=data.teachers.find(item=>item.id===id)
  if(detail) return teacher?<><PageTitle title={local(teacher,'name')} description={local(teacher,'position')}/>
    <section className="wrap section"><div className="teacher-detail"><Portrait key={teacher.photo} src={teacher.photo}/><div>
      <h2>{t('profile')}</h2><p>{local(teacher,'specialty')}</p><p className="preserve">{local(teacher,'bio')}</p></div></div>
      <SectionTitle title={t('courses')}/><CourseGrid courses={data.courses.filter(c=>c.teacherIds.includes(teacher.id))} data={data} availability={availability.data}/></section></>:<><PageTitle title={t('teachers')}/><Empty/></>
  return <><PageTitle title={t('teachers')} description={t('facultyCopy')}/><div className="wrap section">{data.teachers.length?
    <div className="cards">{data.teachers.map(teacher=><TeacherCard key={teacher.id} teacher={teacher} courses={data.courses}/>)}</div>:<Empty/>}</div></>
}

export function About({data}:{data:Data}){
  const {t,local,locale}=useText()
  const settings=data.settings
  return <div className="wrap page stack">
    <Link className="text-link" to="/"><ArrowLeft size={17}/>{t('allCourses')}</Link>
    <div className="about-grid"><section className="panel stack">
      <img className="about-logo" src="/images/orleu-logo.png" alt="ORLEU" width="96"/>
      <h1>{t('aboutTitle')}</h1>
      {settings&&<><p className="preserve">{local(settings,'about')}</p>
        <div className="about-phone"><Phone size={20}/><div><small>{t('branchPhone')}</small><ContactValue kind="phone" value={settings.phone}/></div></div>
        <p>{t('email')}: <ContactValue kind="email" value={settings.email}/></p></>}
      <div className="actions"><a className="button secondary" href={instagram} target="_blank" rel="noreferrer">Instagram · @orleu_akmola</a>
        <a className="button secondary" href={locale==='kk'?official.replace('/ru/','/kk/'):official} target="_blank" rel="noreferrer">{t('official')}</a></div>
    </section><section className="panel stack">
      <h2>{t('findUs')}</h2>{settings&&<p><MapPin className="inline-icon" size={18}/>{local(settings,'address')}</p>}
      <iframe className="map" src={map.embed} title={t('mapTitle')} loading="lazy" referrerPolicy="no-referrer"/>
      <div className="actions"><a className="button secondary" href={map.twoGis} target="_blank" rel="noreferrer">{t('open2gis')}</a>
        <a className="button secondary" href={map.yandex} target="_blank" rel="noreferrer">{t('openYandex')}</a></div>
    </section></div>
    <Contacts/>
  </div>
}
