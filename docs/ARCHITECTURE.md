# Проектирование Backstage Memory

Источник требований: УП 841.docx, разделы 4–6; три предоставленных референса. Жанр — мемори. Художественный ориентир — Nana, музыкальная культура и эстетика японских панк-журналов начала 2000-х. Коллаж содержит вымышленных музыкантов; оригинальные персонажи, кадры и музыка произведения не копируются.

## Архитектура
```mermaid
flowchart LR
  A[Браузер HTML CSS JS] -->|JSON HTTPS или HTTP локально| B[Express REST API]
  B --> C[JWT и проверка сессии]
  C --> D[(PostgreSQL)]
  B --> E[Серверная логика мемори]
  E --> D
  B --> F[Проверка роли администратора]
  F --> D
```
```mermaid
erDiagram
  USERS ||--o{ SESSIONS : owns
  USERS {
    integer id PK
    varchar login UK
    text password_hash
    text role
    boolean demo_admin
    jsonb game
    integer_array best
    integer wins
    integer losses
  }
  SESSIONS {
    uuid id PK
    integer user_id FK
    timestamptz expires
    boolean active
  }
```
Прогресс реализован в users: рекорды по уровням, победы, поражения и текущая партия в JSONB. Сервер скрывает значения неоткрытых карточек, проверяет версию партии под блокировкой строки FOR UPDATE; результат рассчитывается на сервере.

## Эскизы экранов
```
ГЛАВНАЯ                  ВХОД
[логотип] [навигация]    [пропуск ALL ACCESS]
BACKSTAGE | фотография  [логин]
MEMORY    | коллаж      [пароль]
[Начать] [Правила]      [Войти] [регистрация]
                        [штрихкод]

УРОВНИ                  ИГРА
[Soundcheck] [Backstage] [Showtime]
[6 пар]      [8 пар]     [10 пар]
[Пауза] [уровень] [ходы] [пары]
[★][★][★][★]   прогресс
[★][★][★][★]
[★][★][★][★]

РЕЗУЛЬТАТ              ПРОФИЛЬ                  АДМИН
[Билет, очки]          [Победы / поражения]     [Игрок | Прогресс | Сброс]
[Повтор] [Следующий]   [Рекорды, Топ-20]         [Подтвердить / отменить]
```

## API
| Метод и путь | Назначение | Успех |
|---|---|---|
| POST /api/auth/register | логин, пароль | 201 |
| POST /api/auth/login | access JWT и refresh cookie | 200 |
| POST /api/auth/refresh | обновление access по активной сессии | 200 |
| POST /api/auth/logout | отзывает сессию | 204 |
| GET /api/progress | профиль и текущая партия | 200 |
| GET /api/leaderboard | лучшие результаты | 200 |
| POST /api/games | level, id, version | 201 |
| POST /api/flips | index, id, version | 200 |
| GET /api/admin/users | список пользователей и прогресс, роль admin | 200 |
| POST /api/admin/reset | id, confirm: true, роль admin | 200 |

JWT HS256; access 10 мин, refresh 7 дней, серверная сессия действует максимум 7 дней. Refresh cookie HttpOnly, SameSite=Strict, Secure для HTTPS. Refresh не ротируется; это рекомендованная, но не обязательная в методичке возможность. База хранит ID сессии (jti), срок и активность. Запросы параметризованы. Пароли bcrypt.
