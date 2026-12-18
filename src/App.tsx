import {useCallback,useState} from 'react'
import {BookOpen,ChartColumn,ClipboardList,CreditCard,GraduationCap,KeyRound,Layers,LayoutDashboard,LogOut,Phone,Settings as SettingsIcon,Shield,Tag,UserRound,Users,type LucideIcon} from 'lucide-react'
import {Link,NavLink,Navigate,Outlet,Route,Routes,useLocation} from 'react-router-dom'
import {Brand,Feedback,Language,PageTitle,ResetScroll} from './components/ui'
import {ContactsPage,GroupsPage,LearningPage,Overview,PaymentsPage} from './pages/learning'
import {EnrollmentReceipt,RegistrationPage} from './components/Enrollment'
import {useAuth,useLoad} from './hooks/usePortal'
import {isDemo,readData} from './lib/api'
import {remember} from './lib/cache'
import {visibleGroups} from './lib/enrollment'
import {useText} from './lib/i18n'
import {allowed,type AccessRight,type Data} from './lib/model'
import {About,Catalog,CourseDetails,LegacyRegistration,Price,Teachers,instagram} from './pages/public'
import {Applications,AuditLog,Categories,CourseEditor,CourseManager,Login,PasswordPage,SettingsForm,TabManager,TeacherManager,Users as StaffUsers} from './pages/staff'

function PublicLayout({auth}:{auth:ReturnType<typeof useAuth>}){
  const {t}=useText()
  const {pathname}=useLocation()
  const account=auth.staff?(auth.staff.role==='teacher'?'/dashboard':'/admin'):'/login'
  return <div className="public-shell">
    <a className="skip" href="#content">{t('skip')}</a>
    <header className="site-header"><nav className="wrap header-nav" aria-label={t('menu')}>
      <Brand/>
      <div className="header-actions"><NavLink className="button secondary" to="/about">{t('about')}</NavLink><Language/>
        <Link className="button secondary" to={account}>{t('staffPanel')}</Link></div>
    </nav></header>
    {isDemo&&<div className="demo-strip">{t('demoStrip')}</div>}
    <main id="content"><div className="page-enter" key={pathname}><Outlet/></div></main>
    <footer className="site-footer"><p>{t('footerText')}</p>
      <div className="actions"><Link to="/about">{t('aboutAddress')}</Link><Link to="/price">{t('price')}</Link><Link to="/teachers">{t('teachers')}</Link>
        <a href={instagram} target="_blank" rel="noreferrer">Instagram · @orleu_akmola</a></div></footer>
  </div>
}
type MenuItem=[key:string,route:string,icon:LucideIcon,rights:AccessRight[]|'admin'|null]
const menu:MenuItem[]=[
  ['overview','',LayoutDashboard,null],['courses','/courses',BookOpen,['courses']],['cohorts','/groups',GraduationCap,['groups']],
  ['payments','/payments',CreditCard,['payments']],['learners','/learners',Users,['learners','attendance']],['reports','/reports',ChartColumn,['reports']],
  ['tabs','/tabs',Layers,['tabs']],['categories','/categories',Tag,['courses']],['contactsMenu','/contacts',Phone,['contacts']],['teachers','/teachers',UserRound,'admin'],
  ['users','/users',Users,'admin'],['settings','/settings',SettingsIcon,'admin'],['audit','/audit',Shield,'admin'],['applications','/applications',ClipboardList,['learners']],
]
const teacherRoutes=['','/courses','/groups','/learners','/reports','/applications']
function StaffLayout({auth,office=false}:{auth:ReturnType<typeof useAuth>;office?:boolean}){
  const {t}=useText()
  const location=useLocation()
  const {staff}=auth
  if(auth.pending) return <div className="wrap section"><Feedback pending/></div>
  if(auth.inviteMode||staff?.password_change_required||!staff) return <Navigate to="/login" replace/>
  if((staff.role!=='teacher')!==office) return <Navigate replace to={office?'/dashboard':'/admin'}/>
  const base=office?'/admin':'/dashboard'
  const items=menu.filter(([,route,,rights])=>(office||teacherRoutes.includes(route))
    &&(!rights||staff.role==='admin'||(rights!=='admin'&&rights.some(right=>allowed(staff,right)))))
  const section=location.pathname.split('/')[2]
  if(section&&menu.some(([,route])=>route==='/'+section)&&!items.some(([,route])=>route==='/'+section)) return <Navigate replace to={base}/>
  return <div className="staff-shell">
    <div className="staff-grid"><aside className="sidebar"><Brand/><span className="sidebar-label">{staff.name||t(office?'admin':'cabinet')}</span>
      <nav aria-label={t('menu')}>{items.map(([key,route,Icon])=><NavLink end={!route} key={key} to={base+route}><Icon size={18}/>{t(key)}</NavLink>)}
        {!office&&<NavLink to="/dashboard/profile"><UserRound size={18}/>{t('profile')}</NavLink>}
        <NavLink to={base+'/password'}><KeyRound size={18}/>{t('changePassword')}</NavLink></nav>
      <button className="button secondary" onClick={()=>void auth.logout()}><LogOut size={17}/>{t('logout')}</button>
    </aside><main className="staff-content"><div className="page-enter" key={location.pathname}><Outlet/></div></main></div></div>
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
  // Cohorts are loaded together with courses so that cards appear complete.
  const fetchPublic=useCallback(async()=>{
    const [data]=await Promise.all([readData(),visibleGroups().then(groups=>remember('public:groups',groups),()=>undefined)])
    return data
  },[])
  const fetchStaff=useCallback(()=>staff&&staffRoute?readData(staff):Promise.resolve(blank),[staff,staffRoute])
  const pub=useLoad(fetchPublic,revision,'public:data')
  const priv=useLoad(fetchStaff,revision,staffRoute&&staff?'data':null)
  const data=pub.data||blank
  const staffData=priv.data||blank
  const publicPage=(page:React.ReactNode)=>pub.data?<>{pub.error&&<div className="wrap"><Feedback error retry={pub.retry}/></div>}{page}</>:<div className="wrap section"><Feedback pending={pub.pending} error={pub.error} retry={pub.retry}/></div>
  const staffPage=(page:React.ReactNode)=>priv.data?<>{priv.error&&<Feedback error retry={priv.retry}/>}{page}</>:
    <Feedback pending={priv.pending} error={priv.error} retry={priv.retry}/>
  return <><ResetScroll/><Routes>
    <Route element={<PublicLayout auth={auth}/>}>
      <Route index element={publicPage(<Catalog key="all" data={data}/>)}/>
      <Route path="courses" element={publicPage(<Catalog key="all" data={data}/>)}/>
      <Route path="courses/:slug" element={publicPage(<CourseDetails data={data}/>)}/>
      <Route path="seminars" element={publicPage(<Catalog key="seminars" data={data} seminars/>)}/>
      <Route path="price" element={publicPage(<Price data={data}/>)}/>
      <Route path="teachers" element={publicPage(<Teachers data={data}/>)}/>
      <Route path="teachers/:id" element={publicPage(<Teachers data={data} detail/>)}/>
      <Route path="about" element={publicPage(<About data={data}/>)}/>
      <Route path="contacts" element={publicPage(<About data={data}/>)}/>
      <Route path="enrollment/:id" element={<EnrollmentReceipt/>}/>
      <Route path="registration" element={publicPage(<LegacyRegistration data={data}/>)}/>
      <Route path="registration/:group" element={publicPage(<RegistrationPage data={data}/>)}/>
      <Route path="login" element={<Login auth={auth}/>}/>
      <Route path="*" element={<PageTitle title={'404 · '+t('empty')}/>}/>
    </Route>
    <Route path="admin" element={<StaffLayout auth={auth} office/>}>
      <Route index element={staff&&staffPage(<Overview data={staffData} staff={staff}/>)}/>
      <Route path="password" element={<PasswordPage/>}/>
      <Route path="payments" element={staffPage(<PaymentsPage data={staffData}/>)}/>
      <Route path="contacts" element={staffPage(<ContactsPage data={staffData}/>)}/>
      <Route path="courses" element={staffPage(<CourseManager data={staffData} refresh={refresh}/>)}/>
      <Route path="groups" element={staff&&staffPage(<GroupsPage data={staffData} staff={staff}/>)}/>
      <Route path="learners" element={staff&&staffPage(<LearningPage key="admin-learners" data={staffData} staff={staff}/>)}/>
      <Route path="reports" element={staff&&staffPage(<LearningPage key="admin-reports" data={staffData} staff={staff} report/>)}/>
      <Route path="courses/new" element={staffPage(<CourseEditor key="new" data={staffData} refresh={refresh}/>)}/>
      <Route path="courses/:id/edit" element={staffPage(<CourseEditor key={location.pathname} data={staffData} refresh={refresh}/>)}/>
      <Route path="tabs" element={staffPage(<TabManager data={staffData} refresh={refresh}/>)}/>
      <Route path="categories" element={staffPage(<Categories data={staffData} refresh={refresh}/>)}/>
      <Route path="teachers" element={staffPage(<TeacherManager data={staffData} refresh={refresh}/>)}/>
      <Route path="users" element={staff&&staffPage(<StaffUsers data={staffData} refresh={refresh} staff={staff}/>)}/>
      <Route path="applications" element={staffPage(<Applications data={staffData} office/>)}/>
      <Route path="settings" element={staffPage(<SettingsForm data={staffData} refresh={refresh}/>)}/>
      <Route path="audit" element={<AuditLog/>}/>
      <Route path="*" element={<Navigate to="/admin" replace/>}/>
    </Route>
    <Route path="dashboard" element={<StaffLayout auth={auth}/>}>
      <Route index element={staff&&staffPage(<Overview data={staffData} staff={staff}/>)}/>
      <Route path="password" element={<PasswordPage/>}/>
      <Route path="courses" element={staffPage(<CourseManager data={staffData} refresh={refresh} teacher/>)}/>
      <Route path="applications" element={staffPage(<Applications data={staffData} office={false}/>)}/>
      <Route path="groups" element={staff&&staffPage(<GroupsPage data={staffData} staff={staff}/>)}/>
      <Route path="learners" element={staff&&staffPage(<LearningPage key="staff-learners" data={staffData} staff={staff}/>)}/>
      <Route path="reports" element={staff&&staffPage(<LearningPage key="staff-reports" data={staffData} staff={staff} report/>)}/>
      <Route path="profile" element={staff&&staffPage(<TeacherManager data={staffData} refresh={refresh} staff={staff}/>)}/>
      <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
    </Route>
  </Routes></>
}
