import {z} from 'zod'

export type Locale = 'ru'|'kk'
export const formats = ['onsite','online','hybrid'] as const
export const publications = ['draft','published','archived'] as const
export const statuses = ['new','in_progress','confirmed','completed','rejected'] as const
export const kinds = ['course','seminar'] as const
export const tabFilterModes = ['custom','online','paid','free','seminar'] as const
export type TabFilterMode = typeof tabFilterModes[number]
export type CatalogTab = {id:string;slug:string;title_ru:string;title_kk:string;filter_mode:TabFilterMode;sort_order:number}
export type Status = typeof statuses[number]
export type Staff = {id:string; role:'admin'|'teacher'; email?:string; permissions?:string[]|null; password_change_required?:boolean; blocked?:boolean}
export type Category = {id:string;name_ru:string;name_kk:string}
export type Teacher = Category & {
  profile_id?:string|null; position_ru:string;position_kk:string; specialty_ru:string;specialty_kk:string;
  bio_ru:string;bio_kk:string;photo:string;published:boolean
}
export type Variant = {hours:number;price:number}
export type Course = {
  id:string;slug:string;title_ru:string;title_kk:string;description_ru:string;description_kk:string;
  category_id:string;tab_id?:string|null;kind:typeof kinds[number];format:typeof formats[number];status:typeof publications[number];
  image:string;featured:boolean;demo:boolean;variants:Variant[];teacherIds:string[]
}
export type Settings = {id:1;address_ru:string;address_kk:string;about_ru:string;about_kk:string;phone:string;email:string;applications_enabled:boolean}
export const applicationSchema = z.object({
  first_name:z.string().trim().min(1).max(80),last_name:z.string().trim().min(1).max(80),
  phone:z.string().trim().regex(/^[+0-9 ().-]{7,24}$/).refine(v=>/^\d{7,15}$/.test(v.replace(/\D/g,''))),
  email:z.email().max(160),organization:z.string().trim().max(200),course_id:z.uuid(),
  comment:z.string().max(1000),consent:z.boolean().refine(Boolean),website:z.string().max(200),
})
export type ApplicationInput = z.infer<typeof applicationSchema>
export type Application = Omit<ApplicationInput,'consent'|'website'> & {id:string;status:Status;created_at:string}
export type Audit = {id:number;actor_id:string;entity:string;operation:string;entity_id:string;created_at:string}
export type Data = {courses:Course[];categories:Category[];tabs:CatalogTab[];teachers:Teacher[];settings:Settings|null}
export const matches = (query:string,...fields:string[])=>{
  const needle = query.trim().normalize('NFC').toLowerCase()
  return fields.some(field=>field.normalize('NFC').toLowerCase().includes(needle))
}
export const minPrice = (course:Course)=> Math.min(...course.variants.map(v=>v.price))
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
