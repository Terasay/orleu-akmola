import {expect,test,type Page} from '@playwright/test'
import {demoData} from '../../src/lib/demo'

const browserErrors=new WeakMap<Page,Error[]>()
test.beforeEach(({page})=>{
  const errors:Error[]=[]
  browserErrors.set(page,errors)
  page.on('pageerror',error=>errors.push(error))
})
test.afterEach(({page})=>expect(browserErrors.get(page)).toEqual([]))

async function apply(page:Page,slug:string,first:string,email:string){
  await page.goto('/courses/'+slug)
  await page.getByRole('main').getByRole('link',{name:'Подать заявку'}).click()
  await expect(page.getByRole('heading',{name:'Запись на обучение',level:1})).toBeVisible()
  await expect(page.getByText('Демо',{exact:true})).toHaveCount(0)
  await page.getByLabel('Имя',{exact:true}).fill(first)
  await page.getByLabel('Фамилия',{exact:true}).fill('Тест')
  await page.getByLabel('Телефон',{exact:true}).fill('+7 700 000 00 01')
  await page.getByLabel('Email',{exact:true}).fill(email)
  await page.getByRole('button',{name:'Подать заявку'}).click()
  await expect(page.getByRole('dialog').getByRole('heading',{name:'Заявка успешно отправлена!'})).toBeVisible()
  await page.getByRole('dialog').getByRole('button',{name:'Закрыть'}).click()
}

test('reference home layout, seminar enrollment, price groups, colored language switcher and mobile drawer',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.addInitScript(data=>{
    if(sessionStorage.getItem('orleu-demo-v3')||sessionStorage.getItem('orleu-demo-v2')) return
    sessionStorage.setItem('orleu-demo-v2',JSON.stringify({
      ...data,applications:[],staff:[],audit:[],
      teachers:data.teachers.map(teacher=>teacher.profile_id
        ? {...teacher,name_ru:'Демо-преподаватель',name_kk:'Демо оқытушы'}:teacher),
    }))
  },demoData)
  await page.goto('/')
  await expect(page.getByRole('heading',{level:1})).toHaveText('НОВЫЕ КУРСЫ')
  await expect(page.locator('#heroLogo')).toBeVisible()
  await expect(page.locator('.hero-offer')).toBeVisible()

  const coursesTitle=page.getByRole('heading',{name:'Образовательные программы',exact:true})
  await expect(coursesTitle).toBeVisible()
  await expect(page.locator('#courses .ref-card')).toHaveCount(7)

  await expect(page.getByRole('heading',{name:'Семинары',exact:true})).toBeVisible()
  await expect(page.locator('#seminars .seminar-card')).toHaveCount(2)
  await expect(page.locator('#seminars .seminar-card h3').first()).toContainText('🔬')
  await expect(page.locator('#seminars .seminar-card h3').nth(1)).toContainText('📘')

  await expect(page.getByRole('heading',{name:'Направления платформы ORLEU',exact:true})).toBeVisible()
  await expect(page.locator('#about img')).toHaveAttribute('src','/images/about-photo.jpg')
  await expect(page.locator('#about .feature')).toHaveCount(4)

  // Clicking seminar button selects it in #register
  await page.locator('#seminars .seminar-register-btn').first().click()
  await expect(page.locator('#course')).toHaveValue(demoData.courses[7].id)

  // Colored language buttons
  const ruBtn=page.getByRole('button',{name:/RU/})
  const kzBtn=page.getByRole('button',{name:/KZ/})
  await expect(ruBtn).toHaveClass(/active/)
  await expect(ruBtn).toHaveCSS('background-color','rgb(245, 166, 35)')
  await expect(kzBtn).toHaveCSS('background-color','rgb(13, 71, 161)')

  // Guide dialog
  await page.getByRole('button',{name:'Гид по порталу'}).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button',{name:'Далее'}).click()
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('Образовательные программы')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()

  // Responsive check without horizontal overflow
  for(const width of [320,768,1920,390]){
    await page.setViewportSize({width,height:844})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  }

  // Mobile drawer + price page
  await page.getByRole('button',{name:'Открыть меню'}).click()
  await page.locator('#mobileMenu').getByRole('link',{name:'Прайс-лист'}).click()
  await expect(page).toHaveURL(/\/price$/)
  await page.getByRole('button',{name:'Свернуть всё'}).click()
  await expect(page.locator('.price-table:visible')).toHaveCount(0)
  await page.emulateMedia({media:'print'})
  await expect(page.locator('.price-table:visible')).toHaveCount(3)
  await page.emulateMedia({media:'screen'})
  await page.getByRole('button',{name:'Открыть все направления'}).click()
  await expect(page.locator('.price-table:visible')).toHaveCount(3)
  await page.getByRole('searchbox').fill('инклюзив')
  await expect(page.getByRole('table')).toHaveCount(1)

  // Switch to KZ and verify persistence
  await page.getByRole('button',{name:'Открыть меню'}).click()
  await page.locator('#mobileMenu').getByRole('button',{name:/KZ/}).click()
  await page.reload()
  await expect(page.getByRole('heading',{name:'Прайс-парақ',level:1})).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang','kk')
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'ӨРЛЕУ Платформа бағыттары',exact:true})).toBeVisible()
  await page.goto('/teachers')
  await expect(page.getByRole('heading',{name:'01-оқытушы'})).toBeVisible()
  await page.goto('/contacts')
  await expect(page.getByText('+7 (000) 000-00-00',{exact:true}).first()).toBeVisible()
  await expect(page.locator('a[href^="tel:"],a[href^="mailto:"]')).toHaveCount(0)
})

test('admin publishes a program and teacher can handle only an assigned application',async({page})=>{
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('button',{name:'Войти как администратор'}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Вкладки каталога',exact:true}).click()
  await page.getByRole('button',{name:'Добавить'}).click()
  await page.getByLabel('Название (RU)').fill('Интенсивы')
  await page.getByLabel('Название (KZ)').fill('Интенсивтер')
  await page.getByLabel('Короткий адрес').fill('intensives')
  await page.getByRole('button',{name:'Сохранить'}).click()
  await expect(page.getByRole('rowheader',{name:'Интенсивы'})).toBeVisible()
  await page.getByRole('button',{name:'Вверх Интенсивы'}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Курсы',exact:true}).click()
  await page.getByRole('link',{name:'Добавить'}).click()
  await page.getByLabel('Название (RU)').fill('Демонстрация в браузере')
  await page.getByLabel('Название (KZ)').fill('Браузердегі демонстрация')
  await page.getByLabel('Короткий адрес').fill('browser-demo')
  await page.getByLabel('Категория слушателей').selectOption({label:'Педагоги школ'})
  await page.getByRole('combobox',{name:'Статус',exact:true}).selectOption('published')
  await page.getByRole('checkbox',{name:'Преподаватель 13'}).check()
  await page.getByRole('button',{name:'Сохранить'}).click()
  await expect(page.getByRole('rowheader',{name:'Демонстрация в браузере'})).toBeVisible()
  await page.getByRole('button',{name:'Выйти'}).click()
  await page.goto('/courses')
  await expect(page.getByRole('tab',{name:'Онлайн-курсы'})).toBeVisible()
  await expect(page.getByRole('tab',{name:'Платные курсы'})).toBeVisible()
  await expect(page.getByRole('tab',{name:'Интенсивы'})).toBeVisible()
  await page.getByRole('searchbox').fill('демонстрация')
  await expect(page.getByRole('heading',{name:'Демонстрация в браузере'})).toBeVisible()
  await page.goto('/price')
  await page.getByRole('searchbox').fill('демонстрация')
  await expect(page.getByRole('link',{name:'Демонстрация в браузере'})).toBeVisible()
  await apply(page,'browser-demo','Своя','owned@example.test')
  await apply(page,'inclusive-classroom','Чужая','other@example.test')
  await page.goto('/login')
  await page.getByRole('button',{name:'Войти как преподаватель'}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Курсы',exact:true}).click()
  await expect(page.getByRole('rowheader',{name:'Демонстрация в браузере'})).toBeVisible()
  await page.getByRole('navigation').getByRole('link',{name:'Заявки',exact:true}).click()
  await expect(page.getByRole('rowheader',{name:'Своя Тест'})).toBeVisible()
  await expect(page.getByRole('rowheader',{name:'Чужая Тест'})).toHaveCount(0)
  await page.getByLabel('Статус · Своя Тест').selectOption('confirmed')
  await expect(page.getByLabel('Статус · Своя Тест')).toHaveValue('confirmed')
  await page.getByRole('button',{name:'Выйти'}).click()
  await page.getByRole('button',{name:'Войти как администратор'}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Заявки',exact:true}).click()
  await expect(page.getByRole('rowheader',{name:'Чужая Тест'})).toBeVisible()
  await expect(page.getByLabel('Статус · Своя Тест')).toHaveValue('confirmed')
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Экспорт CSV'}).click()
  expect((await download).suggestedFilename()).toBe('applications.csv')
  await page.getByRole('navigation').getByRole('link',{name:'Курсы',exact:true}).click()
  page.once('dialog',dialog=>dialog.accept())
  await page.getByRole('button',{name:'Удалить Демонстрация в браузере'}).click()
  await expect(page.getByRole('row').filter({hasText:'Демонстрация в браузере'})).toContainText('Архив')
  await page.goto('/courses/browser-demo')
  await expect(page.getByText('Данные не найдены',{exact:true})).toBeVisible()
  await page.goto('/admin/applications')
  await expect(page.getByRole('rowheader',{name:'Своя Тест'})).toBeVisible()
})

test('direct enrollment, capacity, waitlist and Excel report',async({page})=>{
  async function book(email:string,wait=false){
    await page.goto('/registration?course='+demoData.courses.find(c=>c.slug==='preschool-environment')!.id)
    const text=wait?'Предварительная запись':'Записаться'
    await page.getByRole('button',{name:text,exact:true}).click()
    await page.getByLabel('Имя и фамилия',{exact:true}).fill('Вымышленный педагог')
    await page.getByLabel('Район / город',{exact:true}).fill('Учебный район')
    await page.getByLabel('Телефон',{exact:true}).fill('+77000000001')
    await page.getByLabel('Email',{exact:true}).fill(email)
    await page.getByRole('checkbox').check()
    await page.locator('.enrollment-form').getByRole('button',{name:text}).click()
  }
  for(let n=0;n<3;n++){
    await book('test'+n+'@example.test')
    await expect(page.getByRole('heading',{name:'Вы зачислены в группу'})).toBeVisible()
  }
  await book('queue@example.test',true)
  await expect(page.getByRole('heading',{name:'Вы в списке предварительной записи'})).toBeVisible()
  await page.goto('/login')
  await page.getByRole('button',{name:'Войти как администратор'}).click()
  await page.getByRole('navigation').getByRole('link',{name:'Отчёты',exact:true}).click()
  await expect(page.getByText('Зарегистрировались',{exact:true})).toBeVisible()
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Скачать Excel'}).click()
  expect((await download).suggestedFilename()).toBe('orleu-report.xlsx')
})
