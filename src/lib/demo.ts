import type {Course,Data,Teacher} from './model'

const id = (n:number)=> '00000000-0000-4000-8000-'+String(n).padStart(12,'0')
export const adminId=id(90)
export const teacherId=id(91)
export const coordinatorId=id(92)
const teachers:Teacher[]= Array.from({length:12},(_,i)=>{
  const number=String(i+1).padStart(2,'0')
  return {id:id(30+i),name_ru:'Преподаватель '+number,name_kk:number+'-оқытушы',
    position_ru:'Преподаватель',position_kk:'Оқытушы',specialty_ru:'',specialty_kk:'',bio_ru:'',bio_kk:'',photo:'',published:true}
})
teachers.push({id:id(50),profile_id:teacherId,name_ru:'Преподаватель 13',name_kk:'13-оқытушы',
  position_ru:'Преподаватель',position_kk:'Оқытушы',specialty_ru:'Методика обучения',specialty_kk:'Оқыту әдістемесі',
  bio_ru:'',bio_kk:'',photo:'',published:true})
const categories = [
  {id:id(1),name_ru:'Педагоги школ',name_kk:'Мектеп педагогтері'},
  {id:id(2),name_ru:'Дошкольное образование',name_kk:'Мектепке дейінгі білім'},
  {id:id(3),name_ru:'Руководители и методисты',name_kk:'Басшылар мен әдіскерлер'},
]
const items = [
  {
    slug:'preschool-environment',
    title_ru:'🏫 Организация предметно-пространственной среды дошкольной организации',
    title_kk:'🏫 Мектепке дейінгі ұйымның заттық кеңістіктік даму ортасын ұйымдастыру',
    description_ru:'Организация современной предметно-развивающей среды в дошкольной организации.',
    description_kk:'Мектепке дейінгі ұйымдағы заманауи заттық-дамытушы ортаны ұйымдастыру.',
    category_id:id(2),kind:'course',format:'onsite',
    variants:[{hours:40,price:10000},{hours:72,price:18000}],teacherIds:[],
  },
  {
    slug:'special-educational-needs',
    title_ru:'👶 Работа с детьми с особыми образовательными потребностями',
    title_kk:'👶 Ерекше білім беру қажеттіліктері бар балалармен жұмысты ұйымдастыру',
    description_ru:'Практические методы работы с детьми с особыми образовательными потребностями.',
    description_kk:'Ерекше білім беру қажеттіліктері бар балалармен жұмыс жүргізудің тиімді тәсілдері.',
    category_id:id(1),kind:'course',format:'hybrid',
    variants:[{hours:40,price:12000},{hours:80,price:22000}],teacherIds:[id(50)],
  },
  {
    slug:'inclusive-classroom',
    title_ru:'📚 Инклюзивное образование',
    title_kk:'📚 Инклюзивті білім беру',
    description_ru:'Формирование базовых компетенций педагогов инклюзивного образования.',
    description_kk:'Инклюзивті білім беруді іске асыратын педагогтердің базалық құзыреттерін қалыптастыру.',
    category_id:id(1),kind:'course',format:'hybrid',
    variants:[{hours:72,price:15000}],teacherIds:[],
  },
  {
    slug:'research-project-activity',
    title_ru:'🔬 Исследовательская и проектная деятельность',
    title_kk:'🔬 Зерттеушілік және жобалық іс-әрекеті',
    description_ru:'Развитие исследовательской и проектной деятельности учащихся начальной школы.',
    description_kk:'Бастауыш сынып оқушыларының зерттеушілік және жобалық қызметін дамыту.',
    category_id:id(1),kind:'course',format:'online',
    variants:[{hours:40,price:14000}],teacherIds:[],
  },
  {
    slug:'global-competencies',
    title_ru:'🌍 Глобальные компетенции',
    title_kk:'🌍 Жаһандық құзыреттер',
    description_ru:'Развитие глобальных компетенций и навыков XXI века.',
    description_kk:'XXI ғасыр дағдылары мен жаһандық құзыреттерді дамыту.',
    category_id:id(1),kind:'course',format:'online',
    variants:[{hours:40,price:14000}],teacherIds:[],
  },
  {
    slug:'english-innovative-tech',
    title_ru:'🇬🇧 Инновационные технологии в преподавании английского языка',
    title_kk:'🇬🇧 Ағылшын тілін оқытудағы инновациялық технологиялар',
    description_ru:'Современные технологии преподавания английского языка.',
    description_kk:'Ағылшын тілін оқытудың заманауи инновациялық технологиялары.',
    category_id:id(1),kind:'course',format:'online',
    variants:[{hours:72,price:18000}],teacherIds:[],
  },
  {
    slug:'effective-management',
    title_ru:'🎓 Эффективное управление современной образовательной организацией',
    title_kk:'🎓 Қазіргі заманғы білім беру ұйымын тиімді басқару',
    description_ru:'Современные подходы к управлению образовательными организациями.',
    description_kk:'Білім беру ұйымдарын тиімді басқарудың заманауи тәсілдері.',
    category_id:id(3),kind:'course',format:'onsite',
    variants:[{hours:72,price:20000}],teacherIds:[],
  },
  {
    slug:'scientific-project-seminar',
    title_ru:'🔬 Теория и практика написания научного проекта: от исследования до защиты',
    title_kk:'🔬 Ғылыми жоба жазудың теориясы мен практикасы: зерттеуден қорғауға дейін',
    description_ru:'Научный проект шаг за шагом: выбор темы, организация исследования, оформление работы и подготовка к защите.',
    description_kk:'Ғылыми жобаны кезең-кезеңімен әзірлеу: тақырып таңдау, зерттеуді ұйымдастыру, жұмысты рәсімдеу және қорғауға дайындалу.',
    category_id:id(1),kind:'seminar',format:'online',
    variants:[{hours:8,price:4000}],teacherIds:[],
  },
  {
    slug:'lesson-study-seminar',
    title_ru:'📘 Lesson Study: теория и практика применения',
    title_kk:'📘 Lesson Study: қолдану теориясы мен практикасы',
    description_ru:'Теория и практическое применение Lesson Study для совместного исследования урока и профессионального развития педагогов.',
    description_kk:'Сабақты бірлесіп зерттеуге және педагогтердің кәсіби дамуына арналған Lesson Study тәсілін теориялық және практикалық қолдану.',
    category_id:id(3),kind:'seminar',format:'hybrid',
    variants:[{hours:8,price:4000}],teacherIds:[],
  },
]
const courses = items.map((item,i):Course=>({
  ...item,
  kind:item.kind as Course['kind'],
  format:item.format as Course['format'],
  id:id(10+i),
  status:'published',
  featured:item.kind==='course',
  demo:true,
  image:'',
  payment_url:item.slug==='inclusive-classroom'?'https://beles.orleu.edu.kz/courses/course/80/':'',
}))
const tabs = [
  {id:id(70),slug:'online-courses',title_ru:'Онлайн-курсы',title_kk:'Онлайн-курстар',filter_mode:'online' as const,sort_order:1,visible:true},
  {id:id(71),slug:'paid-courses',title_ru:'Платные курсы',title_kk:'Ақылы курстар',filter_mode:'paid' as const,sort_order:2,visible:true},
]
export const demoData:Data = {
  courses,categories,tabs,teachers,settings:{
    id:1,
    address_ru:'г. Кокшетау, ул. Абая, 71',
    address_kk:'Көкшетау қ., Абай к-сі, 71',
    phone:'+7 (7162) 25-46-50',
    email:'akmola@example.test',
    applications_enabled:true,
    about_ru:'Институт профессионального развития по Акмолинской области — филиал Национального центра повышения квалификации «Өрлеу». Институт организует обучение и методическую поддержку педагогов региона.',
    about_kk:'Ақмола облысы бойынша Кәсіби даму институты — «Өрлеу» біліктілікті арттыру ұлттық орталығының филиалы. Институт өңір педагогтерін оқытуды және әдістемелік қолдауды ұйымдастырады.',
  },
}
