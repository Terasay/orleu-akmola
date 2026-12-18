import {readFile} from 'node:fs/promises'
import {strFromU8,unzipSync} from 'fflate'
import {expect,test,type Page} from '@playwright/test'
import {demoData} from '../../src/lib/demo'

const browserErrors=new WeakMap<Page,Error[]>()
test.beforeEach(async({page})=>{
  const errors:Error[]=[]
  browserErrors.set(page,errors)
  page.on('pageerror',error=>errors.push(error))
  // The map is the only third-party content on the portal.
  await page.route(/yandex\.kz/,route=>route.fulfill({contentType:'text/html',body:''}))
})
test.afterEach(({page})=>expect(browserErrors.get(page)).toEqual([]))

const title=(slug:string)=>demoData.courses.find(course=>course.slug===slug)!.title_ru
const card=(page:Page,slug:string)=>page.locator('.course-card').filter({hasText:title(slug)})
const section=(page:Page,name:string)=>page.locator('.sidebar').getByRole('link',{name,exact:true}).click()
async function enter(page:Page,button:string){
  await page.goto('/login')
  await page.getByRole('button',{name:button}).click()
  await expect(page.getByRole('heading',{level:1})).toBeVisible()
}
async function register(page:Page,email:string){
  await page.getByLabel('Фамилия',{exact:true}).fill('Синтетический')
  await page.getByLabel('Имя',{exact:true}).fill('Педагог')
  await page.getByLabel('Телефон',{exact:true}).fill('8 700 000 00 01')
  await page.getByLabel('Email',{exact:true}).fill(email)
  await page.getByLabel('Район / город',{exact:true}).fill('Учебный район')
  await page.getByLabel('Должность',{exact:true}).fill('Учитель')
  await page.getByRole('checkbox').check()
  await page.getByRole('button',{name:/Оплатить/}).click()
  await expect(page.getByRole('heading',{name:'Оплата курса',level:1})).toBeVisible()
}

test('catalog shows tabs, search, statuses and both languages without overflow',async({page})=>{
  await page.goto('/')
  await expect(page.getByRole('heading',{level:1})).toHaveText('Выберите свой курс')
  await expect(page.locator('.course-card')).toHaveCount(demoData.courses.filter(course=>course.status==='published').length)
  await expect(card(page,'inclusive-classroom').locator('.enrollment-state')).toHaveClass(/open/)
  await expect(card(page,'inclusive-classroom')).toContainText('с 01.02.2027 по 12.02.2027')
  await expect(card(page,'preschool-environment').locator('.enrollment-state')).toHaveText('Осталось мест: 3')
  await expect(card(page,'special-educational-needs').locator('.enrollment-state')).toHaveText('Набор закрыт')
  await expect(card(page,'special-educational-needs').getByRole('link',{name:'Следующий поток'})).toBeVisible()
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844})
    for(const path of ['/','/courses/special-educational-needs','/about','/price']){
      await page.goto(path)
      await expect(page.getByRole('heading',{level:1})).toBeVisible()
      // Transforms hide overflow while an animation runs.
      await page.evaluate(()=>Promise.all(document.getAnimations().filter(item=>item.effect?.getTiming().iterations!==Infinity).map(item=>item.finished.catch(()=>undefined))))
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),path+' '+width).toBe(width)
    }
  }
  await page.goto('/')
  await page.getByRole('searchbox').fill('инклюзив')
  await expect(card(page,'inclusive-classroom')).toBeVisible()
  await expect(card(page,'preschool-environment')).toHaveCount(0)
  await page.getByRole('searchbox').fill('')
  await page.getByRole('tab',{name:'Платные курсы'}).click()
  await expect(page).toHaveURL(/tab=paid-courses/)
  await page.getByRole('button',{name:'ҚАЗ'}).click()
  await expect(page.getByRole('heading',{level:1})).toHaveText('Курсыңызды таңдаңыз')
  await page.goto('/about')
  await expect(page.locator('html')).toHaveAttribute('lang','kk')
  await expect(page.getByRole('heading',{name:'Бізді қалай табуға болады'})).toBeVisible()
})

test('closed cohort leads to the paid next cohort',async({page})=>{
  await page.goto('/courses/special-educational-needs')
  const aside=page.locator('.course-aside')
  await expect(aside.getByText('Набор закрыт. Оплата недоступна.')).toBeVisible()
  await expect(aside.getByRole('link')).toHaveCount(0)
  await aside.getByRole('button',{name:'Следующий поток'}).click()
  await expect(aside.locator('.enrollment-state')).toHaveClass(/next/)
  await aside.getByRole('link',{name:'Записаться и оплатить'}).click()
  await register(page,'next@example.test')
})

test('only a confirmed payment adds the learner and opens WhatsApp',async({page})=>{
  await page.goto('/courses/inclusive-classroom')
  await page.getByRole('link',{name:'Записаться и оплатить'}).click()
  await register(page,'paid@example.test')
  const order=page.url()
  await expect(page.getByRole('link',{name:'WhatsApp-группа потока'})).toHaveCount(0)

  await enter(page,'Войти как администратор')
  await section(page,'Участники')
  await expect(page.getByText('Данные не найдены')).toBeVisible()
  await section(page,'Потоки')
  await page.getByRole('row').filter({hasText:title('inclusive-classroom')}).getByRole('button',{name:'Редактировать'}).click()
  await page.getByLabel('WhatsApp-группа потока').fill('https://chat.whatsapp.com/MockInvite1234?mode=copy')
  await page.getByRole('button',{name:'Сохранить'}).click()
  await expect(page.getByRole('status')).toBeVisible()
  await section(page,'Подтверждение оплат')
  await page.getByLabel(/Номер чека или заказа/).fill('TEST-100')
  await page.getByRole('button',{name:'Подтвердить оплату'}).click()
  await expect(page.getByLabel(/Номер чека или заказа/)).toHaveCount(0)
  await section(page,'Участники')
  await page.getByLabel(/Статус обучения ·/).selectOption('started')
  await expect(page.getByLabel(/Статус обучения ·/)).toHaveValue('started')
  await section(page,'Отчёты')
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Скачать Excel'}).click()
  const file=await download
  expect(file.suggestedFilename()).toBe('orleu-report.xlsx')
  const sheet=strFromU8(unzipSync(await readFile(await file.path()))['xl/worksheets/sheet1.xml'])
  expect(sheet).toContain('Синтетический Педагог')
  expect(sheet).toContain('TEST-100')

  await page.goto(order)
  await expect(page.getByRole('heading',{name:'Вы успешно записались!'})).toBeVisible()
  await expect(page.getByRole('link',{name:'WhatsApp-группа потока'})).toHaveAttribute('href','https://chat.whatsapp.com/MockInvite1234')
})

test('last seat closes the cohort and the next one is offered',async({page})=>{
  for(const n of [1,2]){
    await page.goto('/courses/global-competencies')
    await page.getByRole('link',{name:'Записаться и оплатить'}).click()
    await register(page,'seat'+n+'@example.test')
  }
  await page.goto('/')
  await expect(card(page,'global-competencies').locator('.enrollment-state')).toHaveText('Набор закрыт')
  await card(page,'global-competencies').getByRole('link',{name:'Следующий поток'}).click()
  await expect(page.locator('.course-aside').getByRole('link',{name:'Записаться и оплатить'})).toBeVisible()
})

test('administrator manages tabs, courses and contacts; other roles see only their sections',async({page})=>{
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
  await enter(page,'Войти как администратор')
  await section(page,'Вкладки каталога')
  await page.getByRole('button',{name:'Добавить'}).click()
  await page.getByLabel('Название (RU)').fill('Интенсивы')
  await page.getByLabel('Название (KZ)').fill('Интенсивтер')
  await page.getByRole('button',{name:'Сохранить'}).click()
  await expect(page.getByRole('rowheader',{name:'Интенсивы'})).toBeVisible()
  await section(page,'Курсы')
  await page.getByRole('link',{name:'Добавить'}).click()
  await page.getByLabel('Название (RU)').fill('Демонстрация в браузере')
  await page.getByLabel('Название (KZ)').fill('Браузердегі демонстрация')
  await page.getByLabel('Категория слушателей').selectOption({label:'Педагоги школ'})
  await page.getByRole('combobox',{name:'Статус',exact:true}).selectOption('published')
  await page.getByRole('button',{name:'Сохранить'}).click()
  await expect(page.getByRole('rowheader',{name:'Демонстрация в браузере'})).toBeVisible()
  await section(page,'Контакты')
  await page.getByRole('button',{name:'Добавить'}).click()
  await page.getByLabel('ФИО').fill('Демо Контакт')
  await page.getByLabel(/WhatsApp/).fill('+7 700 000 00 02')
  await page.getByLabel('Должность (RU)').fill('Методист')
  await page.getByLabel('Должность (KZ)').fill('Әдіскер')
  await page.getByRole('button',{name:'Сохранить'}).click()
  await expect(page.getByRole('rowheader',{name:/Демо Контакт/})).toBeVisible()
  await page.getByRole('button',{name:'Выйти'}).click()
  await page.goto('/')
  await expect(page.getByRole('tab',{name:'Интенсивы'})).toBeVisible()
  await page.getByRole('searchbox').fill('демонстрация')
  await expect(page.locator('.course-card')).toHaveCount(1)
  await expect(page.locator('.contact-card').filter({hasText:'Демо Контакт'}).getByRole('link',{name:'WhatsApp'})).toHaveAttribute('href','https://wa.me/77000000002')

  await enter(page,'Войти как сотрудник')
  await expect(page.locator('.sidebar').getByRole('link',{name:'Подтверждение оплат'})).toBeVisible()
  await page.goto('/admin/users')
  await expect(page).toHaveURL(/\/admin$/)
  await page.getByRole('button',{name:'Выйти'}).click()
  await enter(page,'Войти как преподаватель')
  await expect(page.locator('.sidebar').getByRole('link',{name:'Подтверждение оплат'})).toHaveCount(0)
  await page.goto('/admin/payments')
  await expect(page).toHaveURL(/\/dashboard$/)
})
