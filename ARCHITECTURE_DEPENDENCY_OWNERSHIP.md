# Gramup2026 — Dependency & Ownership Map

تاریخ بررسی: ۱۴۰۵/۰۹/۱۲  
دامنه: route / service-domain utility / model / infrastructure  
روش: static import scan، بررسی mountهای `server.js` و تطبیق با `ARCHITECTURE_INVENTORY.md`. این سند نقشه وضع موجود و مرزهای تصمیم‌گیری است؛ refactor یا جابه‌جایی کد در این مرحله انجام نشده است.

## ۱. مرزهای لایه‌ای فعلی

```mermaid
flowchart TD
  Browser[Telegram Mini App / Admin UI]
  Bootstrap[server.js\nconfig + middleware + mounts]
  Routes[Express routes\nHTTP auth / validation / orchestration]
  Domain[utils domain modules\nfinancial, referral, VIP, TON, auth]
  Models[Mongoose models\npersistence + indexes]
  Infra[MongoDB / Telegram / TON providers / STON.fi]

  Browser --> Bootstrap
  Bootstrap --> Routes
  Routes --> Domain
  Routes --> Models
  Domain --> Models
  Domain --> Infra
  Routes --> Infra
```

### واقعیت مهم

پروژه در حال حاضر service layer مستقل ندارد؛ `services/` و `middleware/` فایل اجرایی ندارند. بنابراین بسیاری از routeها هم‌زمان نقش controller، application service و بخشی از domain orchestration را دارند. این وضعیت فعلاً قراردادی موجود است و نباید با انتقال گسترده فایل‌ها بدون تست و migration تغییر کند.

## ۲. ownership پیشنهادی و مسئولیت‌های فعلی

| ناحیه | owner عملیاتی فعلی | مسئولیت مجاز | وابستگی‌های اصلی | مرز/محدودیت |
|---|---|---|---|---|
| Bootstrap و زیرساخت HTTP | `server.js` | config، middleware عمومی، health/readiness، mount routeها، error boundary | `metrics`, `sharedRateLimit`, `mongoTransaction`, `healthStatus` | نباید منطق domain یا mutation مالی داشته باشد |
| احراز هویت کاربر | `routes/auth.js`, `routes/mobileAuth.js`, `utils/unifiedAuth.js`, `utils/telegramAuth.js`, `utils/mobileAuth.js` | ساخت/اعتبارسنجی session، Telegram init data، mobile challenge | `User`, `MobileSession`, `OnboardingChallenge`, `referralRisk` | route نباید proof مالی یا ledger را دور بزند |
| membership و maintenance | `routes/membership.js`, `utils/membership.js`, `routes/maintenance.js`, `utils/maintenance.js` | gate دسترسی و وضعیت maintenance | `RequiredChannel`, تنظیمات | fail-closed در خطای provider/store |
| wallet و TON Proof | `routes/tonProof.js`, `routes/points.js`, `utils/tonProof.js`, `public/js/walletConnect.js` | challenge، امضای proof، binding آدرس/شبکه، session migration | `TonProofChallenge`, `User`, TON Connect | شبکه `-239`، proof و تطبیق آدرس الزامی است؛ routeهای مالی owner نهایی اعتبار مالی‌اند |
| Deposit و verification شبکه | `routes/points.js`, `routes/admin.js`, `utils/depositProof.js`, `utils/depositFinance.js`, `utils/depositReconciler.js`, `utils/tonNativeDepositVerify.js`, `utils/tonUsdt.js` | intent، نگهداری BOC، verification native/Jetton، finality، credit اتمیک | `Deposit`, `PointsLedger`, `Transaction`, TON providers | provider نباید مستقیماً balance را تغییر دهد؛ credit فقط از `depositFinance` و با fencing/transaction |
| Withdrawal و payout | `routes/points.js`, `routes/admin.js`, `utils/withdrawalFinance.js`, `utils/tonVerify.js`, `utils/payoutChannel.js` | درخواست، idempotency، admin approval، verification، payout notification | `Withdrawal`, `User`, `PointsLedger`, `Transaction`, Telegram | آدرس فقط از wallet binding معتبر؛ Tx hash و مبلغ/دارایی باید verify شوند |
| Ledger و mutation مالی | `utils/ledger.js`, `utils/transactionJournal.js`, `utils/financialAudit.js`, `utils/mongoTransaction.js` | append-only journal، atomic balance/ledger/transaction، rollback | `PointsLedger`, `Transaction`, `BalanceAudit` | هیچ route نباید mutation مالی موازی و بدون ledger بسازد |
| Exchange / STON | `routes/points.js`, `routes/stonFi.js`, `utils/exchangeAmounts.js`, `utils/tonUsdt.js` | quote، نرخ live، swap intent و conversion guards | `UsdtSwapIntent`, `Settings`, STON.fi/TON provider | نرخ stale یا provider failure نباید به credit معتبر تبدیل شود |
| Referral و Team Boost | `routes/referral.js`, `routes/teamBoost.js`, `utils/referral*`, `utils/teamBoost.js`, بخشی از `mining/points/tonProof` | eligibility، step reward، active referral، qualification، miner accrual | `ReferralRelationship`, `ReferralRewardClaim`, `TeamBoostQualification`, `TeamBoostMiner`, `User` | step reward و qualification باید idempotent و transaction-bound بمانند |
| Tasks و onboarding | `routes/tasks.js`, `routes/onboarding.js`, `utils/task*`, `utils/officialBotTask.js` | task lifecycle، submission، capacity، onboarding challenge | `Task`, `TaskCompletion`, `TaskSubmissionBulkJob`, `OnboardingChallenge` | reward فقط پس از validation و ledger مسیر خود انجام شود |
| VIP و mining | `routes/mining.js`, `routes/points.js`, `utils/vip*`, `utils/vipReserve.js` | subscription، accrual، claim، reserve settlement | `VipPlan`, `VipSubscription`, `VipReserve`, `VipSettlementOperation`, `PointsLedger` | claimها از idempotency و reserve عبور کنند |
| Telegram integration | `routes/telegramWebhook.js`, `utils/bot.js`, `utils/telegram*`, `utils/webhookDedup.js` | webhook claim/fencing، پیام، notification، admin conversation | `TelegramWebhookUpdate`, `NotificationDelivery`, `TelegramAdminConversation` | provider failure نباید side effect جعلی یا duplicate notification بسازد |
| Admin control plane | `routes/admin.js`, `routes/adOrdersAdmin.js`, `utils/admin*`, `utils/uploadValidation.js` | authorization، settings، moderation، reports، approval | session، audit/log، تمام domain models حسب operation | admin route orchestrator است؛ عملیات حساس باید helper domain و audit داشته باشد |
| Read models و cache | `utils/referralView.js`, `utils/vipAdminReadModel.js`, `utils/readModelCache.js` و routeهای read | projection، bounded cache، pagination | domain models | cache هرگز source of truth یا authorization boundary نیست |

## ۳. Route mount map

مسیرهای ثبت‌شده در `server.js`:

| Prefix | Route owner | دامنه |
|---|---|---|
| `/api/auth` | `routes/auth.js` | Telegram/user bootstrap و referral link |
| `/api/onboarding` | `routes/onboarding.js` | onboarding challenge |
| `/api/required-channels` | `routes/membership.js` | membership |
| `/api/app-info` | `routes/appInfo.js` | public configuration |
| `/api/tasks` | `routes/tasks.js` | task/submission |
| `/api/ad-orders` | `routes/adOrders.js` | sponsored orders |
| `/api/ton-proof` | `routes/tonProof.js` | TON Proof |
| `/api/points` | `routes/points.js` | wallet، deposit، withdrawal، exchange، claim |
| `/api/ston` | `routes/stonFi.js` | STON.fi quote/swap support |
| `/api/referral` | `routes/referral.js` | referral view/reward |
| `/api/squads` | `routes/squads.js` | squad membership |
| `/api/leaderboard` | `routes/leaderboard.js` | leaderboard/settlement |
| `/api/mining` | `routes/mining.js` | VIP mining |
| `/api/team-boost` | `routes/teamBoost.js` | Team Boost |
| `/api/mobile-auth` | `routes/mobileAuth.js` | mobile challenge/session |
| `/api/admin` | `routes/admin.js` | admin control plane |
| `/api/admin/ad-orders` | `routes/adOrdersAdmin.js` | admin ad moderation |
| `/api/maintenance` | `routes/maintenance.js` | maintenance access |
| `/api/telegram` | `routes/telegramWebhook.js` | Telegram webhook |

## ۴. Dependency hotspots و ریسک coupling

Static scan روی routeها نشان می‌دهد این dependencyها بیشترین مصرف مستقیم را دارند:

- `utils/asyncHandler`: ۱۹ route؛ candidate مناسب برای مرز shared HTTP adapter.
- `models/User`: ۱۴ route؛ source of truth گسترده برای auth، balance، referral و eligibility.
- `utils/unifiedAuth`: ۱۳ route؛ مرز اصلی user authentication.
- `utils/membership`: ۱۱ route؛ cross-cutting access gate.
- `utils/apiSecurity`: ۱۰ route؛ cross-cutting rate limiting/validation.
- `utils/ledger`: ۸ route؛ حساس‌ترین مرز mutation مالی.
- `models/Settings`: ۸ route؛ configuration coupling بالا.
- `utils/mongoTransaction`: ۷ route؛ مرز atomicity.

این اعداد به‌تنهایی مجوز refactor نیستند. هر extraction آینده باید ابتدا contract test، owner مشخص و بررسی transaction boundary داشته باشد.

## ۵. قواعد dependency برای مراحل بعد

1. `routes/*` باید ورودی HTTP را parse/validate کند، authorization را اعمال کند و orchestration انجام دهد؛ منطق قابل‌استفاده مجدد domain باید در `utils/*` یا service جدید قرار بگیرد.
2. `models/*` فقط schema/index/persistence contract هستند؛ model نباید به route، `public/` یا provider خارجی وابسته شود.
3. `utils/*` نباید به `public/` یا `routes/*` وابسته شود. helperهای domain می‌توانند model و provider را از طریق dependency injection دریافت کنند.
4. providerهای TON، Telegram و STON.fi باید از balance/ledger mutation جدا بمانند؛ پاسخ provider به‌تنهایی مجوز credit نیست.
5. تمام financial writes باید از transaction boundary، ledger/journal و idempotency/fencing لازم عبور کنند.
6. frontend (`public/js`) فقط از API contract استفاده کند؛ نباید secret، مدل Mongoose یا provider credential را بداند.
7. admin route می‌تواند readهای cross-domain داشته باشد، اما هر mutation باید owner domain، audit و authorization خودش را حفظ کند.

## ۶. مرزهای پیشنهادی برای معماری هدف، بدون اجرای refactor فعلی

در مراحل بعدی، extraction باید به‌صورت تدریجی و domain-first انجام شود:

```text
routes/
  HTTP adapters + auth + response mapping
services/
  application orchestration و transaction boundary هر domain
utils/
  pure/domain helpers و provider adapters
models/
  persistence schemas/indexes
```

اولویت candidateها برای extraction، به‌ترتیب ریسک و coupling:

1. financial application services برای Deposit/Withdrawal/Exchange؛
2. auth/wallet application service برای binding و proof؛
3. referral/team-boost application service؛
4. admin read models و notification orchestration؛
5. frontend API client و state/renderer modules.

این اولویت‌بندی فقط نقشه راه است. در این مرحله هیچ فایل route یا model جابه‌جا نشده و قرارداد API حفظ شده است.

## ۷. روش نگه‌داری نقشه

- هر route جدید باید در جدول mount و owner domain ثبت شود.
- هر service جدید باید dependencyهای مجاز و transaction owner داشته باشد.
- حذف یا جابه‌جایی model/utility فقط پس از static reference scan، focused tests و deploy/runtime evidence انجام شود.
- برای تغییرات مالی، ابتدا contract test و failure-mode test اضافه شود؛ سپس refactor کوچک و قابل rollback انجام گیرد.
