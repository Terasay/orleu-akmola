export type Locale = 'ru'|'kk'
export const formats = ['onsite','online','hybrid'] as const
export const publications = ['draft','published','archived'] as const
export const statuses = ['new','in_progress','confirmed','completed','rejected'] as const
export const kinds = ['course','seminar'] as const
export const tabFilterModes = ['custom','online','paid','free','seminar'] as const
export type TabFilterMode = typeof tabFilterModes[number]
export type CatalogTab = {id:string;slug:string;title_ru:string;title_kk:string;filter_mode:TabFilterMode;sort_order:number;visible:boolean}
export type Status = typeof statuses[number]
export const accessRights = ['courses','groups','payments','learners','attendance','reports','tabs','contacts'] as const
export type AccessRight = typeof accessRights[number]
export type Staff = {id:string; role:'admin'|'staff'|'teacher'; name?:string; email?:string; permissions?:string[]|null; password_change_required?:boolean; blocked?:boolean}
// Mirrors office_can and staff_can in PostgreSQL. The database makes the final decision.
export function allowed(staff:Staff,right:AccessRight) {
  if(staff.role==='admin') return true
  if(staff.role==='staff') return !!staff.permissions?.includes(right)
  const teacherRights:AccessRight[]=['courses','groups','learners','attendance','reports']
  return teacherRights.includes(right)&&(staff.permissions?.includes(right)??true)
}
export const corporateEmail = /^[a-z0-9._%+-]+@orleu\.edu\.kz$/i
export const officialPayment = /^https:\/\/(beles\.orleu\.edu\.kz\/courses\/course\/\d+|orleu\.edu\.kz\/(ru|kk|en)\/courses\/(?!pay\/?$)[A-Za-z0-9-]+)\/?$/
export type Category = {id:string;name_ru:string;name_kk:string}
export type Teacher = Category & {
  profile_id?:string|null; position_ru:string;position_kk:string; specialty_ru:string;specialty_kk:string;
  bio_ru:string;bio_kk:string;photo:string;published:boolean
}
export type Variant = {hours:number;price:number}
export type Course = {
  id:string;slug:string;title_ru:string;title_kk:string;description_ru:string;description_kk:string;
  category_id:string;tab_id?:string|null;kind:typeof kinds[number];format:typeof formats[number];status:typeof publications[number];
  image:string;payment_url:string;featured:boolean;demo:boolean;variants:Variant[];teacherIds:string[]
}
export type Settings = {id:1;address_ru:string;address_kk:string;about_ru:string;about_kk:string;phone:string;email:string;applications_enabled:boolean}
export type Application = {id:string;first_name:string;last_name:string;phone:string;email:string;organization:string;course_id:string;comment:string;status:Status;created_at:string}
export type Audit = {id:number;actor_id:string;entity:string;operation:string;entity_id:string;created_at:string}
export type Data = {courses:Course[];categories:Category[];tabs:CatalogTab[];teachers:Teacher[];settings:Settings|null}
export const matches = (query:string,...fields:string[])=>{
  const needle = query.trim().normalize('NFC').toLowerCase()
  return fields.some(field=>field.normalize('NFC').toLowerCase().includes(needle))
}
const searchable = (value:string)=>value.normalize('NFC').toLowerCase().replaceAll('ё','е')
export function matchesWords(query:string,...fields:string[]) {
  const text = searchable(fields.join(' '))
  return searchable(query).split(/\s+/).every(word=>text.includes(word))
}
const coverTopics:[string,RegExp][] = [
  ['bullying',/буллинг|травл|bullying|жәбірлеу/],
  ['robot',/робот|steam|stem/],
  ['incl',/инклю|особыми образоват|особые образоват|ерекше білім|дефектолог|логопед/],
  ['ai',/искусственн|жасанды интеллект|нейросет|(^|\s)(ai|ии|жи)($|\s)/],
  ['preschool',/дошколь|мектепке дейін|балабақша|детск\S* сад/],
  ['leadership',/лидер|управлен|басқар|көшбасш|директор/],
  ['literacy',/грамотност|сауат|финанс|қарж|чтени|оқылым|математ|методик|әдістем|lesson study|исследоват|научн/],
]
export const courseCover = (course:Pick<Course,'image'|'title_ru'|'title_kk'>)=>{
  if(course.image) return course.image
  const title = (course.title_ru+' '+course.title_kk).toLowerCase()
  return '/covers/'+(coverTopics.find(([,pattern])=>pattern.test(title))?.[0]??'digital')+'.jpg'
}
const latin:Record<string,string> = {а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ы:'y',э:'e',ю:'yu',я:'ya'}
export const slugify = (title:string)=>{
  const base = Array.from(title.toLowerCase()).map(char=>latin[char]??char).join('').replace(/[^a-z0-9]+/g,'-').slice(0,80).replace(/^-+|-+$/g,'')
  return (base||'course')+'-'+crypto.randomUUID().slice(0,4)
}
export const minPrice = (course:Course)=> Math.min(...course.variants.map(v=>v.price))
export const hoursAt = (course:Course,price:number)=>{
  const exact = course.variants.filter(v=>v.price===price)
  return [...new Set((exact.length?exact:course.variants).map(v=>v.hours))].join(' / ')
}
export function matchesTab(course:Course,tab:CatalogTab) {
  if(course.tab_id===tab.id) return true
  if(tab.filter_mode==='online') return course.format==='online'
  if(tab.filter_mode==='paid') return minPrice(course)>0
  if(tab.filter_mode==='free') return minPrice(course)===0
  if(tab.filter_mode==='seminar') return course.kind==='seminar'
  return false
}
export function groupPrice(courses:Course[],categories:Category[],locale:Locale,query:string) {
  return categories.map(category=>({category,courses:courses.filter(course=>course.category_id===category.id
    && matches(query,course['title_'+locale as 'title_ru'],category['name_'+locale as 'name_ru']))})).filter(group=>group.courses.length)
}
export const stripLeadingEmoji = (text:string)=>text.replace(/^[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u200D\s]+/u,'').trim()
export function applicationsCsv(rows:string[][]) {
  return '\uFEFF'+rows.map(row=>row.map(value=>{
    const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value) ? "'"+value : value
    return '"'+safe.replaceAll('"','""')+'"'
  }).join(';')).join('\r\n')
}
