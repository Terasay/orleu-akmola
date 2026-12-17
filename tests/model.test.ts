import {describe,expect,it} from 'vitest'
import {demoData} from '../src/lib/demo'
import {applicationSchema,applicationsCsv,groupPrice,matchesTab,stripLeadingEmoji} from '../src/lib/model'
const fixture={first_name:' Демо ',last_name:'Слушатель',phone:'+7 (700) 000-00-01',email:'demo@example.test',
  organization:'',course_id:demoData.courses[0].id,comment:'',consent:true,website:''}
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
  it('requires consent, an actual phone number shape and course UUID',()=>{
    expect(applicationSchema.parse(fixture).first_name).toBe('Демо')
    for(const values of [{consent:false},{phone:'-------'},{course_id:'no'}]){
      expect(applicationSchema.safeParse({...fixture,...values}).success).toBe(false)
    }
  })
  it('quotes CSV and neutralizes spreadsheet formula prefixes',()=>{
    expect(applicationsCsv([['ФИО',' =1+1','a"b','строка\nстрока']])).toBe("\uFEFF\"ФИО\";\"' =1+1\";\"a\"\"b\";\"строка\nстрока\"")
  })
})
