-- Replace the original fixture values on existing installations. Keep custom values.
update public.site_settings set
  address_ru=case when md5(address_ru)='4613e9c57ed4a8c7a5396ca164743cd9' then 'Адрес будет указан позже' else address_ru end,
  address_kk=case when md5(address_kk)='fb825af9c84a232e513b250fdc9f2ec3' then 'Мекенжай кейін көрсетіледі' else address_kk end,
  phone=case when md5(phone)='2b5f962fa1f35363d1f7ea361c345c6a' then '+7 (000) 000-00-00' else phone end,
  email=case when md5(email)='c7e375432f40a7b49b2d01fbd3946093' then 'akmola@example.test' else email end
where id=1;

update public.teachers as teacher set
  name_ru=case when md5(teacher.name_ru)=fixture.name_ru_hash then 'Преподаватель '||fixture.number else teacher.name_ru end,
  name_kk=case when md5(teacher.name_kk)=fixture.name_kk_hash then fixture.number||'-оқытушы' else teacher.name_kk end,
  position_ru=case when md5(teacher.name_ru)=fixture.name_ru_hash then 'Преподаватель' else teacher.position_ru end,
  position_kk=case when md5(teacher.name_kk)=fixture.name_kk_hash then 'Оқытушы' else teacher.position_kk end,
  photo=case when teacher.photo=fixture.photo then '' else teacher.photo end
from (values
  ('00000000-0000-4000-8000-000000000030'::uuid, '9dfc8d70d137a38272b20fbc60f315d1', '9dfc8d70d137a38272b20fbc60f315d1', '01', '/images/teachers/1.jpg'),
  ('00000000-0000-4000-8000-000000000031'::uuid, '04435d9f523b72892504356d4554ca22', '04435d9f523b72892504356d4554ca22', '02', '/images/teachers/2.jpg'),
  ('00000000-0000-4000-8000-000000000032'::uuid, '426ee0cbe1882ea59f888be1c27c9a0a', '426ee0cbe1882ea59f888be1c27c9a0a', '03', '/images/teachers/3.jpg'),
  ('00000000-0000-4000-8000-000000000033'::uuid, '11f11e03ce0f58fa38a8787ee1bc2c9b', '11f11e03ce0f58fa38a8787ee1bc2c9b', '04', '/images/teachers/4.jpg'),
  ('00000000-0000-4000-8000-000000000034'::uuid, 'df62b057a393df8bb15acc0eecc7b705', 'df62b057a393df8bb15acc0eecc7b705', '05', '/images/teachers/5.jpg'),
  ('00000000-0000-4000-8000-000000000035'::uuid, '7a963ff8dca52513da9e8a4c741232a0', '7a963ff8dca52513da9e8a4c741232a0', '06', '/images/teachers/6.jpg'),
  ('00000000-0000-4000-8000-000000000036'::uuid, 'ff151740baa2ff74a304a42e86be7e4d', 'ff151740baa2ff74a304a42e86be7e4d', '07', '/images/teachers/7.jpg'),
  ('00000000-0000-4000-8000-000000000037'::uuid, '9efc74b488a338aa04e6a1c7489d774e', '9efc74b488a338aa04e6a1c7489d774e', '08', '/images/teachers/8.jpg'),
  ('00000000-0000-4000-8000-000000000038'::uuid, 'a9e98b1cbac04e865299d95bc0c042de', 'a9e98b1cbac04e865299d95bc0c042de', '09', '/images/teachers/9.jpg'),
  ('00000000-0000-4000-8000-000000000039'::uuid, '826a427cceaa36da8284fe83fa47a513', '826a427cceaa36da8284fe83fa47a513', '10', '/images/teachers/10.jpg'),
  ('00000000-0000-4000-8000-000000000040'::uuid, '50895cf31ec4c857184a11a64b557770', '50895cf31ec4c857184a11a64b557770', '11', '/images/teachers/11.jpg'),
  ('00000000-0000-4000-8000-000000000041'::uuid, '18c5a28e01c2da2cfe8e7b70a9a2a107', '18c5a28e01c2da2cfe8e7b70a9a2a107', '12', '/images/teachers/12.jpg')
) as fixture(id,name_ru_hash,name_kk_hash,number,photo)
where teacher.id=fixture.id;
