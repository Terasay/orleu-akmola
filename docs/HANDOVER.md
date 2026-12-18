# Запуск на своей базе

Код готов к работе. Заказчику нужны свои аккаунты [Supabase](https://supabase.com/dashboard) (база и вход) и [Cloudflare](https://dash.cloudflare.com/) (сайт), а также [Node.js LTS](https://nodejs.org/). Нынешний сайт работает на тестовой базе разработчика. Вводить в неё данные настоящих слушателей не нужно.

## 1. База

Создайте проект в Supabase и сохраните пароль базы. Скачайте этот репозиторий и откройте PowerShell в его папке. `PROJECT_REF` — код проекта из адреса страницы Supabase, `YOUR_SITE` — имя будущего сайта.

```powershell
npm ci
npx supabase login
npx supabase link --project-ref PROJECT_REF
npx supabase db push --remote --include-seed
npx supabase secrets set PORTAL_ORIGINS=https://YOUR_SITE.pages.dev PORTAL_PUBLIC_URL=https://YOUR_SITE.pages.dev
npx supabase functions deploy enrollment staff-access invite-teacher --no-verify-jwt --use-api --remote
```

`--include-seed` загружает стартовые курсы и условные карточки преподавателей и включает запись. Для пустого каталога уберите этот параметр. Загружайте стартовые данные только в новую базу.

## 2. Вход и почта

В Supabase откройте **Authentication**:

1. **URL Configuration**: Site URL `https://YOUR_SITE.pages.dev`, в Redirect URLs добавьте `https://YOUR_SITE.pages.dev/login`.
2. **Sign In / Providers**: выключите регистрацию новых пользователей.
3. **Emails → SMTP Settings**: укажите почту организации. Для Gmail нужен пароль приложения.
4. **Users → Add user**: создайте главного администратора с надёжным паролем и подтверждённой почтой, скопируйте его UUID.

В **SQL Editor** выполните:

```sql
insert into public.profiles (id, role) values ('UUID_АДМИНИСТРАТОРА', 'admin');
```

## 3. Сайт

В Cloudflare создайте проект Pages с именем `YOUR_SITE` и подключите свою копию репозитория. Команда сборки `npm run build`, папка `dist`. Переменные:

| Переменная | Значение |
|---|---|
| `NODE_VERSION` | `22.16.0` |
| `VITE_PORTAL_MODE` | `supabase` |
| `VITE_SUPABASE_URL` | URL проекта Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable key проекта |

Ключи `secret` и `service_role` сюда не вставляйте. После изменения переменных пересоберите сайт.

## 4. Наполнение

Войдите на `/login` и заполните разделы по [памятке администратора](ADMIN.md): контакты и адрес, преподаватели, цены курсов, ссылки на оплату, потоки и ссылки на WhatsApp-группы.

До приёма настоящих заявок согласуйте место хранения персональных данных: закон РК требует хранить их на территории Казахстана. Подробности о проверке и обновлении — в [документации запуска](ENROLLMENT.md).
