# DAVRA — Play together. Rise together. Rule your world.

DAVRA — Telegram Mini App: jamoaviy social gaming platforma. Har kuni 2 daqiqalik
**Brain Battle**, crew bilan **Social Battle**, **Arena** duel'lari (Social War),
jamoaviy **Crew**, haftalik reyting, oylik **mavsum va Dunyo xaritasi**, statistika,
yutuqlar va ochiq o'yinchi profillari.

## Tuzilma

```
backend/    FastAPI + PostgreSQL API, bot webhook, kontent va testlar
frontend/   React + Vite + Tailwind Telegram Mini App (Telegram WebApp SDK, PostHog)
render.yaml Render blueprint (backend)
frontend/vercel.json  Vercel rewrites (frontend)
```

## O'yin qoidalari

- **Brain Battle** — har kuni 5 savol, har biriga 15 soniya. To'g'ri javob +100 XP,
  qolgan har soniya uchun +3 XP. Bir kunda bitta urinish; vaqt serverda hisoblanadi,
  takroriy javob 409 qaytaradi, juda tez yechilgan urinishlar shubhali deb belgilanadi.
- **Social Battle** — crew a'zolari bir xil savolga javob beradi; javoblar kun oxirigacha
  (00:00, Asia/Tashkent) yashirin. Kamida 3 ishtirokchi bo'lsa, ko'pchilikni topganlar
  +100 XP oladi.
- **Crew** — 3–10 kishi, 8 belgili taklif kodi. Har kuni eng yaxshi 5 a'zo XPsi jamoa
  hisobiga qo'shiladi. Haftalik reyting dushanba–yakshanba; durangda ko'proq kun
  qatnashgan jamoa yuqorida. Jamoa almashsa, eski XP eski jamoada qoladi.
- **Duel (Arena)** — istalgan o'yinchini bugungi Brain Battle'ga chaqirish; raqib qabul
  qilgach ikkalasi o'ynaydi, ko'proq XP yig'gan yutadi (teng bo'lsa durang). Har
  ishtirokchiga +3 XP, g'olibga +8 XP (`xp_ledger`da bir marta yoziladi). Kun tugasa
  tugallanmagan duel `expired` bo'ladi; o'ynaganlar +3 XP oladi.
- **Mavsum / Dunyo xaritasi** — kalendar oyi. Crew mavsum XPsi kunlik crew hisoblari
  yig'indisi; o'rin o'zgarishi oldingi oy yakuniy jadvali bilan solishtiriladi.
- **Yutuqlar** — 8 ta (birinchi bellashuv, 10/50 to'g'ri javob, birinchi duel, duel
  g'alabasi, crew a'zoligi, 7 faol kun, 5-daraja).
- **XP → Level** — keyingi daraja uchun 100 × (L − 1)² XP. Umumiy XP = urinishlar XPsi +
  `xp_ledger` bonuslari.
- **Kontent** — 14 kunlik zaxira: 70 Brain (5 × 14 kun) va 14 Social savol
  (`backend/content/*.json`). Bo'sh bazada server birinchi ishga tushganda bugundan
  boshlab seed qiladi.

## API (`/api` prefiksi bilan)

| Metod | Yo'l | Tavsif |
| --- | --- | --- |
| GET | `/api/app/config` | Ilova sozlamalari (bot username, dev_auth, avatarlar) |
| POST | `/api/auth/telegram` | Telegram `init_data` (yoki dev rejimda `dev_user`) bilan kirish |
| GET | `/api/me` | Profil, XP, level |
| PATCH | `/api/me` | Ism, avatar, onboarded |
| DELETE | `/api/me` | Akkauntni o'chirish |
| GET | `/api/me/history` | O'yin tarixi |
| GET | `/api/challenges/today` | Bugungi Brain va Social challenge'lar |
| POST | `/api/attempts` | Urinishni boshlash (201; takror → 409 `already_attempted`) |
| POST | `/api/attempts/{id}/answers` | Javob yuborish (`option: null` — vaqt tugadi) |
| GET | `/api/attempts/{id}` | Urinish natijasi / davom ettirish holati |
| GET | `/api/crews/me` | Mening crew'im va a'zolar |
| POST | `/api/crews` | Crew tuzish (201) |
| POST | `/api/crews/join` | Kod bilan qo'shilish |
| POST | `/api/crews/leave` | Crew'dan chiqish |
| GET | `/api/leaderboard?week=YYYY-MM-DD` | Haftalik reyting (ISO hafta yoki dushanba sanasi) |
| GET | `/api/seasons/current` | Joriy mavsum, crew jadvali va o'rin o'zgarishi |
| POST | `/api/duels` | Duel chaqiruvi (`{opponent_id}`) (201) |
| GET | `/api/duels` | Duel'lar: bugun, kiruvchi, chiquvchi, faol, tarix, statistika |
| GET | `/api/duels/{id}` | Duel tafsiloti (ishtirokchilarga) |
| POST | `/api/duels/{id}/accept` | Duelni qabul qilish (faqat raqib) |
| POST | `/api/duels/{id}/decline` | Duelni rad etish (faqat raqib) |
| GET | `/api/users/search?q=` | O'yinchilarni ism/username bo'yicha izlash |
| GET | `/api/users/{id}` | Ochiq profil: statistika va yutuqlar |
| POST | `/api/reports` | Shikoyat (201) |
| GET | `/api/admin/summary` | Admin: umumiy statistika |
| GET | `/api/admin/reports?status=open` | Admin: shikoyatlar |
| POST | `/api/admin/reports/{id}` | Admin: `resolved` / `dismissed` |
| GET | `/api/admin/flagged` | Admin: shubhali urinishlar |
| POST | `/api/telegram/webhook` | Telegram bot webhook |
| GET | `/health` | Health check |

## Lokal ishga tushirish

Talablar: Python 3.11+, [uv](https://docs.astral.sh/uv/), Node 20+, PostgreSQL.

```bash
# 1) PostgreSQL (misol)
createdb -p 5433 davra

# 2) Backend
cd backend
cp .env.example .env            # DATABASE_URL ni o'zingiznikiga moslang
uv sync
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 3) Frontend (yangi terminal)
cd frontend
npm install
npm run dev                     # http://localhost:3000, /api → 127.0.0.1:8000
```

`ALLOW_DEV_AUTH=1` bo'lganda Telegram'siz sinash mumkin: brauzerda `http://localhost:3000/`
oching (default dev foydalanuvchi `1`). Boshqa foydalanuvchi uchun
`/?dev_id=2&dev_name=Ism`, taklif kodini sinash uchun `/?dev_id=2&startapp=KOD`.

Foydali skriptlar:

```bash
cd backend
uv run python seed_content.py --start 2026-01-01 --days 14 --dry-run   # kontentni tekshirish
uv run python seed_content.py --start 2026-01-01                        # kontentni seed qilish
```

## Bot sozlash (Vault: `DAVRA_API`)

Bot tokeni Vault'da **`DAVRA_API`** nomi bilan saqlanadi (backend `DAVRA_API`,
`DAVRA_BOT_TOKEN`, `DAVAR_API` va boshqa nomlarni ham qabul qiladi). Token hech qachon
faylga yozilmaydi yoki logga chiqmaydi.

```bash
cd backend
uv run python bot_setup.py me                          # bot ma'lumotlari
uv run python bot_setup.py setup \
  --web-app-url https://<frontend-domen> \
  --webhook-url https://<backend-domen>/api/telegram/webhook
# buyruqlar (/start /app /help), menyu tugmasi (web_app) va webhook o'rnatiladi;
# chiqqan webhook secret'ini Render'da TELEGRAM_WEBHOOK_SECRET ga qo'ying
```

## Hozirgi deploy (jonli)

- Backend (Render, free): https://davra-api.onrender.com (`/health`)
- Frontend / Mini App (Vercel): https://frontend-six-rho-88.vercel.app
- Bot: @Davraga_bot — webhook `/api/telegram/webhook`, menyu tugmasi Mini App'ga ulangan
- Repo: https://github.com/Mr-Ali-web/davra (public — Render ommaviy repo'dan o'qiydi)
- Baza: Render ish maydonidagi `namuna-bot-db` instansiyasida alohida `davra` bazasi.
  Render bepul tarifida bitta ish maydoniga bitta bepul Postgres beriladi, shu sababli
  DAVRA o'z bazasini shu instansiyada yaratadi: start buyrug'i avval `python bootstrap_db.py`
  ni bajaradi (baza yo'q bo'lsa `DB_ADMIN_URL` orqali `CREATE DATABASE davra`), keyin
  `uvicorn` ko'tariladi. Render bepul Postgres 30 kundan keyin tugaydi
  (`namuna-bot-db` 2026-12-23 da yaratilgan). Bepul web service 15 daqiqa bo'sh turgach
  uxlaydi, keyingi birinchi so'rov ~1 daqiqa kutadi.

## Deploy (bepul tariflar)

1. **Baza** — Render Postgres yoki Supabase. `DATABASE_URL` ni backend'ga bering
   (`postgres://` avtomatik `postgresql+psycopg://` ga o'giriladi). Mavjud instansiyada
   yangi baza kerak bo'lsa: `DB_ADMIN_URL` (o'sha instansiyaning mavjud bazasiga ulanish)
   qo'yiladi — `bootstrap_db.py` start paytida bazani yaratadi.
2. **Backend (Render)** — repo'dagi `render.yaml` Blueprint sifatida ulanadi yoki qo'lda:
   Root Directory `backend`, Build `pip install -r requirements.txt`,
   Start `python bootstrap_db.py && uvicorn app.main:app --host 0.0.0.0 --port $PORT`,
   Health `/health`, `PYTHON_VERSION=3.11.11`.
   Environment: `DATABASE_URL`, `DAVRA_API` (Vault'dan), `SESSION_SECRET`,
   `ADMIN_TELEGRAM_IDS`, `BOT_USERNAME`, `WEB_APP_URL`, `TELEGRAM_WEBHOOK_SECRET`,
   `CORS_ORIGINS=https://<frontend-domen>`, `APP_ENV=production`, `ALLOW_DEV_AUTH=0`.
   Jadvallar va bugungi kontent birinchi ishga tushishda avtomatik yaratiladi.
3. **Frontend (Vercel)** — Root Directory `frontend` (framework: Vite),
   Build `npm run build`, Output `dist`. Environment:
   `VITE_API_URL=https://<backend-domen>`, `VITE_BOT_USERNAME=Davraga_bot`,
   ixtiyoriy `VITE_POSTHOG_KEY` va `VITE_POSTHOG_HOST`.
4. Bot menyu tugmasini Mini App URL'ga (`bot_setup.py setup --web-app-url ...`) ulang.

## Hujjatlar

- `docs/PRD.md` — mahsulot talablari va MVP chegarasi
- `docs/ARCHITECTURE.md` — arxitektura, modellar, API va duel/mavsum mantiqi
- `docs/DESIGN_SYSTEM.md` — dizayn tizimi va ekranlar
- `docs/BUSINESS.md` — biznes model va o'sish ko'rsatkichlari
- `docs/ROADMAP.md` — hozir / keyingi / 2027 rejalari

## Testlar va tekshiruvlar

```bash
cd backend && uv run pytest          # 25 test: auth, crews, brain, social/leaderboard, duels, mavsum, profillar, reports/admin
cd frontend && npm run build         # tsc --noEmit && vite build
```

Testlar `TEST_DATABASE_URL` (default `postgresql+psycopg://postgres@127.0.0.1:5433/davra_test`)
bazasidan foydalanadi va har test oldidan jadvallarni tozalaydi.
