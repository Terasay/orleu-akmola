import {describe,expect,it,vi} from 'vitest'
import {demoData} from '../src/lib/demo'
import {courseGroups,indicator,normalizeInvite,normalizePhone,type Availability} from '../src/lib/enrollment'
import {applicationsCsv,corporateEmail,groupPrice,matchesTab,matchesWords,officialPayment,slugify,stripLeadingEmoji} from '../src/lib/model'
// The API module reads the sign-in fragment from the address bar on load.
vi.hoisted(()=>vi.stubGlobal('window',{location:{hash:''}}))
const group=(id:string,enrollment:Availability['enrollment'],available:number):Availability=>({id,course_id:'course',teacher_id:null,self_paced:false,
  name:id,price:1000,capacity:25,starts_on:null,ends_on:null,enrollment,available})
describe('public catalog and application',()=>{
  it('groups by audience and matches the selected language',()=>{
    expect(groupPrice(demoData.courses,demoData.categories,'kk','мектеп педагогтері')[0].courses).toHaveLength(6)
    expect(groupPrice(demoData.courses,demoData.categories,'ru','особыми образовательными')[0].courses[0].variants).toHaveLength(2)
    expect(groupPrice(demoData.courses,demoData.categories,'kk','особыми образовательными')).toEqual([])
    expect(stripLeadingEmoji('🔬 Теория и практика')).toBe('Теория и практика')
    expect(matchesTab(demoData.courses[0],demoData.tabs[1])).toBe(true)
    expect(matchesTab(demoData.courses[0],demoData.tabs[0])).toBe(false)
    expect(matchesTab(demoData.courses[3],demoData.tabs[0])).toBe(true)
  })
  it('shows the current cohort and offers the next one only when payment is unavailable',()=>{
    expect([group('1','open',20),group('1','open',3),group('1','open',0),group('1','closed',9),group('1','next',9),undefined].map(indicator))
      .toEqual(['open','few','closed','closed','next','closed'])
    const full=courseGroups([group('1','open',0),group('2','next',25)],'course')
    expect([full.current?.id,full.next?.id]).toEqual(['1','2'])
    expect(courseGroups([group('1','open',5),group('2','next',25)],'course').next).toBeUndefined()
  })
  it('normalizes staff input and accepts only official payment pages',()=>{
    expect(['8 (700) 000-00-01','+7 700 000 00 01','7000000001','123'].map(normalizePhone)).toEqual(['77000000001','77000000001','77000000001',''])
    expect(normalizeInvite(' https://chat.whatsapp.com/MockInvite1234?mode=ac_t ')).toBe('https://chat.whatsapp.com/MockInvite1234')
    expect(officialPayment.test('https://beles.orleu.edu.kz/courses/course/79/')).toBe(true)
    expect(['https://beles.orleu.edu.kz.example.test/courses/course/79/','http://orleu.edu.kz/ru/courses/x','https://orleu.edu.kz/ru/courses/pay/'].filter(url=>officialPayment.test(url))).toEqual([])
    expect(corporateEmail.test('demo@orleu.edu.kz')).toBe(true)
    expect(corporateEmail.test('demo@orleu.edu.kz.example.test')).toBe(false)
    expect(slugify('Цифровая әдістеме 2')).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(matchesWords('инклюзив класс','Инклюзивный класс')).toBe(true)
  })
  it('quotes CSV and neutralizes spreadsheet formula prefixes',()=>{
    expect(applicationsCsv([['ФИО',' =1+1','a"b','строка\nстрока']])).toBe("\uFEFF\"ФИО\";\"' =1+1\";\"a\"\"b\";\"строка\nстрока\"")
  })
})
