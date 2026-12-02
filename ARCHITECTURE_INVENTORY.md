# Gramup2026 — Architecture Inventory

این inventory در مرحله نخست فاز پاکسازی با بررسی static ارجاع‌ها، mountهای Express، ساختار فایل‌ها، package manifest و suite تست تهیه شده است. این سند «حذف» انجام نمی‌دهد؛ فقط مبنای تصمیم‌های بعدی است تا هیچ فایل یا dependency صرفاً بر اساس نام حذف نشود.

## نقشه اجرایی فعلی

`server.js` نقطه ورود Express و bootstrap است. routeهای اصلی زیر `/api` mount شده‌اند: `auth`، `app-info`، `points`، `tasks`، `referral`، `leaderboard`، `maintenance`، `membership`، `onboarding`، `mobile-auth`، `mining`، `team-boost`، `squads`، `ton-proof`، `ston`، `telegram` و `ad-orders`. routeهای `admin` و `ad-orders-admin` نیز از مسیرهای مدیریتی mount می‌شوند. health/readiness در `/healthz`، `/readyz`، `/api/health` و `/api/ready` قرار دارند.

## لایه‌های داده و منطق

پوشه `models/` شامل مدل‌های User، Balance/Points Ledger، Transaction، Deposit، Withdrawal، wallet/proof، referral، task، VIP، Team Boost، notification، admin session/log و مدل‌های campaign است. منطق domain عمدتاً در `utils/` قرار دارد؛ زیرسیستم‌های مالی/شبکه شامل `ledger`، `financialAudit`، `transactionJournal`، `depositFinance`، `withdrawalFinance`، `tonNativeDepositVerify`، `tonUsdt`، `tonVerify`، `exchangeAmounts` و `mongoTransaction` هستند. زیرسیستم‌های دسترسی و امنیت شامل `unifiedAuth`، `telegramAuth`، `adminSession`، `apiSecurity`، `sharedRateLimit`، `membership` و `verifyTelegram` هستند.

در وضعیت فعلی، پوشه‌های `middleware/` و `services/` فایل مستقیمی ندارند؛ این یک observation برای بررسی معماری در مراحل بعدی است، نه مجوز حذف یا جابه‌جایی.

## Frontend

`public/index.html` shell اصلی Mini App است و `public/js/app.js` renderer و orchestration اصلی UI را نگه می‌دارد. فایل‌های مستقل frontend عبارت‌اند از `i18n.js`، `walletConnect.js`، `readModelCache.js`، `maintenanceGate.js`، `gamification.js` و `spinCelebration.js`. CSS به `style.css`، `referral-steps.css`، `theme-selector.css` و `public-info.css` تفکیک شده است. `proof.html` صفحه proof مستقل است.

## اسکریپت‌های عملیاتی

`scripts/` شامل cron روزانه، `verify-production.js`، migrationهای referral/VIP/GRAM-to-USDT و audit entitlement است. migrationها و اسکریپت‌های production قبل از هر تصمیم حذف باید از نظر runbook، deploy history و environment usage بررسی شوند.

## تست و quality surface

دستور `npm test` همه فایل‌های `tests/*.test.js` را به‌ترتیب shell اجرا می‌کند و با اولین failure متوقف می‌شود. suite فعال، قراردادهای route و مدل، مالی و ledger، احراز هویت و membership، referral، wallet/TON، VIP/mining، admin، frontend markup، i18n و notification را پوشش می‌دهد. فایل‌های `.test.js.disabled` عمداً در quality gate فعلی اجرا نمی‌شوند و در فاز تست جامع باید جداگانه تعیین تکلیف شوند.

برای Team Boost، `tests/teamBoost.test.js` قرارداد domain/API را پوشش می‌دهد و `tests/teamBoostUi.test.js` قرارداد UI سه‌زبانه، سه stat، visual تیم‌سازی و cache-busting را نگه می‌دارد.

## Dependency baseline

`package.json` وابستگی‌های runtime را روی Express، Mongo/Mongoose، body-parser، CORS، dotenv، multer، TON SDK و STON.fi API تعریف می‌کند. `package-lock.json` منبع نصب reproducible است. در این مرحله هیچ dependency حذف نشد، چون inventory usage و مالکیت runtime آن باید با import graph و deploy/runtime evidence تکمیل شود.

شمارش فعلی ساختار شامل ۱۹ route، ۴۱ model، ۹۸ utility، ۸ script، ۱۴۲ تست فعال و ۹ تست disabled است. static import scan، مصرف مستقیم را برای `express` در ۲۷ فایل، `mongoose` در ۶۵ فایل، `dotenv` در ۶ فایل، `@ton/ton` در ۵ فایل، `multer` در ۳ فایل، `cors` و `@ston-fi/api` هرکدام در یک فایل نشان می‌دهد؛ `body-parser` در این scan import مستقیمی ندارد و فقط به‌عنوان candidate بررسی بعدی ثبت می‌شود، نه حذف فوری.

متغیرهای محیطی ارجاع‌شده در کد عبارت‌اند از: `ADMIN_KEY`، `ADMIN_TELEGRAM_IDS`، `ALLOWED_ORIGINS`، `ALLOW_LEGACY_ADMIN_KEY`، `ALLOW_TEST_MAINTENANCE`، `APP_ENV`، `APP_URL`، `BIO_LINK_ALLOWED_USERNAMES`، `BOT_TOKEN`، `BOT_USERNAME`، `COMMUNITY_CHANNEL_URL`، `COMMUNITY_CHANNEL_USERNAME`، `DAILY_CHECKIN_NOTIFICATION_HOUR_UTC`، `GRAMUP_QA_MONGO_URI`، `INIT_DATA_MAX_AGE`، `MEMBERSHIP_CACHE_TTL_SECONDS`، `MINI_APP_PUBLIC_URL`، `MINI_APP_SHORT_NAME`، `MINI_APP_URL`، `MONGO_MAX_POOL_SIZE`، `MONGO_MIN_POOL_SIZE`، `MONGO_URI`، `NODE_ENV`، `PAYOUT_CHANNEL_ID`، `PAYOUT_CHANNEL_URL`، `PAYOUT_TOTAL_BASE_USDT`، `PAYOUT_WITHDRAWAL_IMAGE_PATH`، `PORT`، `PUBLIC_CHANNEL_URL`، `REFERRAL_LINK_SECRET`، `REFERRAL_MIN_ACTIVE_DAYS`، `REFERRAL_MIN_TASKS`، `REFERRAL_RISK_SECRET`، `REFERRAL_WAIT_DAYS`، `STON_API_URL`، `TELEGRAM_WEBHOOK_SECRET`، `TONCENTER_API_KEY`، `TON_DEPOSIT_ADDRESS`، `TON_PROOF_DOMAIN`، `USDT_APP_PUBLIC_URL` و `WELCOME_IMAGE_PATH`.

## مواردی که برای مرحله بعد اولویت دارند

۱. ساخت import graph واقعی برای `routes/`، `models/` و `utils/` و تطبیق آن با فایل‌های inventory.

۲. بررسی اسکریپت‌ها و فایل‌های `.disabled` با evidence اجرایی، نه صرفاً نام فایل.

۳. بررسی dependencyهای مستقیم package.json با importهای واقعی و تفکیک dependency runtime از ابزار migration/test.

۴. شناسایی helperهای تکراری در validation، error mapping و response formatting؛ هیچ حذف تا قبل از test/owner evidence انجام نشود.
