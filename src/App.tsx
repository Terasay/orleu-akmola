import {useCallback,useEffect,useState} from 'react'
import {BookOpen,ClipboardList,GraduationCap,Layers,LayoutDashboard,LogOut,Settings as SettingsIcon,Shield,Tag,UserRound,Users} from 'lucide-react'
import {Link,NavLink,Navigate,Outlet,Route,Routes,useLocation} from 'react-router-dom'
import {Brand,Feedback,Language,PageTitle,ResetScroll} from './components/ui'
import {GroupsPage,LearningPage} from './pages/learning'
import {EnrollmentReceipt} from './components/Enrollment'
import {PublicGuide} from './components/PublicGuide'
import {useAuth,useLoad} from './hooks/usePortal'
import {readData} from './lib/api'
import {useText} from './lib/i18n'
import type {Data,Staff} from './lib/model'
import {About,Catalog,CourseDetails,Home,Price,Registration,Teachers} from './pages/public'
import {Applications,AuditLog,Categories,CourseEditor,CourseManager,Login,SettingsForm,TabManager,TeacherManager,Users as StaffUsers} from './pages/staff'

const nav=[
  ['home','/'],
  ['courses','/#courses'],
  ['seminars','/#seminars'],
  ['price','/price'],
  ['about','/#about'],
  ['registerNav','/#register'],
  ['contacts','/#contacts'],
] as const

function PublicLayout({auth}:{auth:ReturnType<typeof useAuth>}){
  const {t}=useText()
  const [open,setOpen]=useState(false)
  const location=useLocation()

  useEffect(()=>{
    document.body.classList.toggle('menu-open',open)
    return ()=>document.body.classList.remove('menu-open')
  },[open])

  useEffect(()=>{
    const onResize=()=>{if(window.innerWidth>960) setOpen(false)}
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape') setOpen(false)}
    window.addEventListener('resize',onResize)
    document.addEventListener('keydown',onKey)
    return ()=>{
      window.removeEventListener('resize',onResize)
      document.removeEventListener('keydown',onKey)
    }
  },[])

  function handleNavClick(to:string){
    setOpen(false)
    if(to==='/'&&location.pathname==='/'){
      window.scrollTo({top:0,behavior:'smooth'})
    }
  }

  function isActive(to:string){
    if(to==='/') return location.pathname==='/'&&!location.hash
    if(to.startsWith('/#')) return location.pathname==='/'&&location.hash===to.slice(1)
    return location.pathname===to
  }

  const account=auth.staff?.role==='admin'?'/admin':auth.staff?'/dashboard':null

  return <div className="public-shell">
    <a className="skip" href="#content">{t('skip')}</a>
    <header className="site-header">
      <nav className="header-nav" aria-label={t('menu')}>
        <Brand/>
        <button
          type="button"
          className="menu-toggle"
          id="menuToggle"
          aria-controls="mobileMenu"
          aria-expanded={open}
          aria-label={t('openMenu')}
          onClick={()=>setOpen(o=>!o)}
        >
          <span/><span/><span/>
        </button>
        <div className={'nav-panel'+(open?' open':'')} id="mobileMenu">
          <button type="button" className="menu-close" id="menuClose" aria-label={t('closeMenu')} onClick={()=>setOpen(false)}>×</button>
          <ul>
            {nav.map(([key,to])=><li key={key}>
              <Link to={to} className={isActive(to)?'active':''} onClick={()=>handleNavClick(to)}>{t(key)}</Link>
            </li>)}
            <li><Link to={account??'/login'} onClick={()=>setOpen(false)}>{t(account?'cabinet':'login')}</Link></li>
          </ul>
          <Language/>
        </div>
        <div className={'menu-overlay'+(open?' open':'')} id="menuOverlay" onClick={()=>setOpen(false)}/>
      </nav>
    </header>
    <main id="content"><Outlet/></main>
    <PublicGuide onToggleMenu={setOpen}/>
    <footer className="site-footer">
      <h2>{t('footerBrand')}</h2>
      <p id="footerText">{t('footerRights')}</p>
    </footer>
  </div>
}
const adminMenu=[
  ['overview','',LayoutDashboard],['courses','/courses',BookOpen],['cohorts','/groups',GraduationCap],['learners','/learners',Users],['reports','/reports',ClipboardList],['tabs','/tabs',Layers],['categories','/categories',Tag],['teachers','/teachers',GraduationCap],
  ['users','/users',Users],['applications','/applications',ClipboardList],['settings','/settings',SettingsIcon],['audit','/audit',Shield],
] as const
const teacherMenu=[['overview','',LayoutDashboard],['courses','/courses',BookOpen],['cohorts','/groups',GraduationCap],['learners','/learners',Users],['reports','/reports',ClipboardList],['applications','/applications',ClipboardList],['profile','/profile',UserRound]] as const
function StaffLayout({auth,role}:{auth:ReturnType<typeof useAuth>;role:Staff['role']}){
  const {t}=useText()
  const location=useLocation()
  if(auth.pending) return <div className="wrap section"><Feedback pending/></div>
  if(auth.inviteMode||auth.staff?.password_change_required||!auth.staff) return <Navigate to="/login" state={{from:location.pathname}} replace/>
  const base=role==='admin'?'/admin':'/dashboard'
  const right:Record<string,string>={courses:'courses',groups:'groups',learners:'learners',reports:'reports',applications:'learners'}
  const has=(key:string)=>role==='admin'||auth.staff?.permissions==null||!right[key]||auth.staff.permissions.includes(right[key])||(key==='learners'&&auth.staff.permissions.includes('attendance'))
  if(!has(location.pathname.split('/')[2]||'')) return <Navigate replace to={base}/>
  if(auth.staff.role!==role) return <Navigate replace to={role==='admin'?'/dashboard':'/admin'}/>
  return <div className="staff-shell">
    <div className="staff-grid"><aside className="sidebar"><Brand/><span className="sidebar-label">{t(role==='admin'?'admin':'cabinet')}</span>
      <nav aria-label={t('menu')}>{(role==='admin'?adminMenu:teacherMenu).filter(([,route])=>has(route.slice(1))).map(([key,route,Icon])=>
        <NavLink end={!route} key={key} to={base+route}><Icon size={18}/>{t(key)}</NavLink>)}</nav>
      <button className="button secondary" onClick={()=>void auth.logout()}><LogOut size={17}/>{t('logout')}</button>
    </aside><main className="staff-content"><Outlet/></main></div></div>
}
const blank:Data={courses:[],categories:[],tabs:[],teachers:[],settings:null}

export default function App(){
  const {t}=useText()
  const location=useLocation()
  const auth=useAuth()
  const {staff}=auth
  const [revision,setRevision]=useState(0)
  const refresh=()=>setRevision(r=>r+1)
  const staffRoute=/^\/(?:admin|dashboard)(?:\/|$)/.test(location.pathname)
  const fetchPublic=useCallback(()=>readData(),[])
  const fetchStaff=useCallback(()=>staff&&staffRoute?readData(staff):Promise.resolve(blank),[staff,staffRoute])
  const pub=useLoad(fetchPublic,revision)
  const priv=useLoad(fetchStaff,revision,staffRoute?staff?.id:null)
  const data=pub.data||blank
  const staffData=priv.data||blank
  const publicPage=(page:React.ReactNode)=>pub.data?<>{pub.error&&<div className="wrap"><Feedback error retry={pub.retry}/></div>}{page}</>:<div className="wrap section"><Feedback pending={pub.pending} error={pub.error} retry={pub.retry}/></div>
  const staffPage=(page:React.ReactNode)=>priv.pending&&!priv.data||priv.error?
    <Feedback pending={priv.pending} error={priv.error} retry={priv.retry}/>:page
  return <><ResetScroll/><Routes>
    <Route element={<PublicLayout auth={auth}/>}>
      <Route index element={publicPage(<Home data={data}/>)}/>
      <Route path="courses" element={publicPage(<Catalog key={location.search} data={data}/>)}/>
      <Route path="courses/:slug" element={publicPage(<CourseDetails data={data}/>)}/>
      <Route path="seminars" element={publicPage(<Catalog key="seminars" data={data} seminars/>)}/>
      <Route path="price" element={publicPage(<Price data={data}/>)}/>
      <Route path="teachers" element={publicPage(<Teachers data={data}/>)}/>
      <Route path="teachers/:id" element={publicPage(<Teachers data={data} detail/>)}/>
      <Route path="about" element={publicPage(<About data={data}/>)}/>
      <Route path="contacts" element={publicPage(<About data={data} contacts/>)}/>
      <Route path="enrollment/:id" element={<EnrollmentReceipt/>}/>
      <Route path="registration" element={publicPage(<Registration data={data}/>)}/>
      <Route path="login" element={<Login auth={auth}/>}/>
      <Route path="*" element={<PageTitle title={'404 · '+t('empty')}/>}/>
    </Route>
    <Route path="admin" element={<StaffLayout auth={auth} role="admin"/>}>
      <Route index element={staffPage(<Applications data={staffData} admin overview/>)}/>
      <Route path="courses" element={staffPage(<CourseManager data={staffData} refresh={refresh}/>)}/>
      <Route path="groups" element={staff&&staffPage(<GroupsPage data={staffData} staff={staff}/>)}/>
      <Route path="learners" element={staff&&staffPage(<LearningPage key="admin-learners" data={staffData} staff={staff}/>)}/>
      <Route path="reports" element={staff&&staffPage(<LearningPage key="admin-reports" data={staffData} staff={staff} report/>)}/>
      <Route path="courses/new" element={staffPage(<CourseEditor key="new" data={staffData} refresh={refresh}/>)}/>
      <Route path="courses/:id/edit" element={staffPage(<CourseEditor key={location.pathname} data={staffData} refresh={refresh}/>)}/>
      <Route path="tabs" element={staffPage(<TabManager data={staffData} refresh={refresh}/>)}/>
      <Route path="categories" element={staffPage(<Categories data={staffData} refresh={refresh}/>)}/>
      <Route path="teachers" element={staffPage(<TeacherManager data={staffData} refresh={refresh}/>)}/>
      <Route path="users" element={staffPage(<StaffUsers data={staffData} refresh={refresh}/>)}/>
      <Route path="applications" element={staffPage(<Applications data={staffData} admin/>)}/>
      <Route path="settings" element={staffPage(<SettingsForm data={staffData} refresh={refresh}/>)}/>
      <Route path="audit" element={<AuditLog/>}/>
      <Route path="*" element={<Navigate to="/admin" replace/>}/>
    </Route>
    <Route path="dashboard" element={<StaffLayout auth={auth} role="teacher"/>}>
      <Route index element={staffPage(<Applications data={staffData} admin={false} overview/>)}/>
      <Route path="courses" element={staffPage(<CourseManager data={staffData} refresh={refresh} teacher/>)}/>
      <Route path="applications" element={staffPage(<Applications data={staffData} admin={false}/>)}/>
      <Route path="groups" element={staff&&staffPage(<GroupsPage data={staffData} staff={staff}/>)}/>
      <Route path="learners" element={staff&&staffPage(<LearningPage key="staff-learners" data={staffData} staff={staff}/>)}/>
      <Route path="reports" element={staff&&staffPage(<LearningPage key="staff-reports" data={staffData} staff={staff} report/>)}/>
      <Route path="profile" element={staff&&staffPage(<TeacherManager data={staffData} refresh={refresh} staff={staff}/>)}/>
      <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
    </Route>
  </Routes></>
}
