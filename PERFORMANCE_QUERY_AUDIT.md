# Gramup2026 — Performance Query Audit

تاریخ: ۱۴۰۵/۰۹/۱۲  
دامنه: queryهای پرتکرار، index coverage، pagination، cache و N+1  
روش: static scan روی `routes/` و `utils/`، تطبیق query shape با schema indexها، بررسی تست‌های performance موجود و benchmark آفلاین cache. هیچ اتصال به production MongoDB، provider TON یا داده واقعی انجام نشد.

## ۱. شواهد عددی baseline

Static scan فعلی با regex محدود به call-siteهای Mongoose/chainهای query این شمارش را ثبت کرد:

| ناحیه | find | findOne | findOneAndUpdate | countDocuments | aggregate | sort | skip | limit |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `routes/` | 53 | 46 | 41 | 27 | 33 | 39 | 4 | 21 |
| `utils/` | 39 | 34 | 48 | 12 | 12 | 21 | 0 | 9 |

این شمارش شامل queryهای داخل transaction و helperهای persistence است و «تعداد request» نیست؛ برای مقایسه قبل/بعد refactor استفاده می‌شود.

### Cache microbenchmark

دستور benchmark:

```bash
node - <<'NODE'
const { createBoundedTtlCache } = require('./utils/boundedTtlCache');
const cache = createBoundedTtlCache({ maxEntries: 256, ttlMs: 60000, sweepEvery: 32 });
for (let i = 0; i < 256; i++) cache.set(`warm-${i}`, { value: i });
const operations = 100000;
const start = process.hrtime.bigint();
let hits = 0;
for (let i = 0; i < operations; i++) {
  if (cache.get(`warm-${i % 256}`)) hits++;
  cache.set(`write-${i % 256}`, i);
}
const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
console.log({ operations, hits, elapsedMs, opsPerSecond: Math.round(operations * 1000 / elapsedMs), finalEntries: cache.size });
NODE
```

Baseline این sandbox: `100000` عملیات در `111.421ms`، حدود `897498 ops/sec` و `finalEntries=256`. این benchmark فقط bounded cache را اندازه‌گیری می‌کند و latency Mongo/شبکه را ادعا نمی‌کند؛ برای regression محلی cache قابل تکرار است.

## ۲. وضعیت pagination و cache

### پوشش موجود و مناسب

- `/api/points/history` از cursor پایدار `(createdAt, _id)` استفاده می‌کند، limit را به حداکثر ۵۰ محدود می‌کند و legacy `before` را حفظ می‌کند.
- تاریخچه wallet و ledger با indexهای owner + createdAt پشتیبانی می‌شوند.
- `/api/admin/deposits`، `/api/admin/withdrawals` و admin logs page/limit دارند و سقف صفحه ۳۰۰ است.
- Team Boost claim حداکثر ۵۰ instance را در هر transaction پردازش می‌کند.
- mining و referral history limit دارند.
- referral backend cache و public payout cache TTL دارند؛ client read-model cache bounded و دارای TTL/size/byte cap است.
- `tests/walletPerformance.test.js`، `tests/referralPerformance.test.js`، `tests/boundedTtlCache.test.js` و `tests/productionReadModelCache.test.js` قراردادهای اصلی cache/index را نگه می‌دارند.

### موارد نیازمند اقدام بعدی

| اولویت | محل | مشاهده | ریسک | تصمیم فعلی |
|---|---|---|---|---|
| P1 | `routes/admin.js`، task submissions | `TaskCompletion.find(filter)` با sort و بدون page/limit | رشد لیست admin و memory/latency خطی | pagination مستقل با حفظ قرارداد UI در مرحله بعد |
| P1 | `routes/points.js`، public history | `Withdrawal.find({ status: 'paid' })` بدون limit؛ cache TTL دارد اما payload bounded نیست | payload و query با تعداد payoutها رشد می‌کند | تعیین window/limit و index `status + paidAt` با benchmark واقعی |
| P1 | `routes/referral.js` | `directRelationships` بدون limit و `$graphLookup` برای کل شبکه | network بزرگ باعث response و memory سنگین می‌شود | cursor/summary projection و depth/size cap در مرحله referral/read model |
| P2 | `routes/admin.js` search | regex غیر anchored روی wallet/username/telegramId | احتمال collection scan برای جستجوی آزاد | تصمیم بر اساس explain روی staging، نه افزودن index حدسی |
| P2 | `routes/admin.js` dashboard | چندین `countDocuments` و aggregate موازی برای یک view | فشار burst ادمین و تکرار محاسبات | read model/materialized summary بعد از baseline production |

این موارد به‌عنوان candidate ثبت شدند و در این مرحله رفتار API تغییر نکرده است.

## ۳. تطبیق query و index

### پوشش خوب

- `User`: leaderboard با `{ isBanned: 1, points: -1 }`، referral با `{ referredBy: 1, ... }` و broadcast با `{ isBanned: 1, telegramBlockedAt: 1 }` پشتیبانی می‌شود.
- `PointsLedger`: user history، referral history و mining history به‌ترتیب با indexهای user/createdAt و user/currency/type/createdAt پوشش دارند.
- `Deposit`: owner history و reconciler با indexهای user/status/createdAt و asset/status/retry-time/createdAt پوشش دارند.
- `Withdrawal`: private user history با `{ user: 1, createdAt: -1 }` و tx hash با partial unique index پوشش دارد.
- `TaskCompletion`: lookup user/task و user/status/createdAt موجود است.
- `ReferralRelationship` و `TeamBoostQualification`: referrer/status/qualification lookupهای اصلی index دارند.

### index candidateهای قابل اندازه‌گیری

1. `Withdrawal` در queryهای admin/Telegram/public اغلب با `status` و sort زمانی خوانده می‌شود، اما compound index متناسب با `status + paidAt/createdAt` در schema وجود ندارد.
2. `TaskCompletion` admin submission بر اساس `proofMimeType + status` و `submittedAt` فیلتر/sort می‌شود، اما index compound متناظر وجود ندارد.
3. `Deposit` admin list بر اساس `assetType + status` و sort `createdAt` است؛ index موجود retry worker را هم‌زمان پوشش می‌دهد، اما explain staging باید تعیین کند index دوم ارزش هزینه write را دارد یا نه.

هیچ‌کدام بدون `explain('executionStats')` روی staging و اندازه‌گیری selectivity به production اضافه نشده‌اند.

## ۴. N+1 و loopهای حساس

- Admin listها از `populate` استفاده می‌کنند و در call-siteهای بررسی‌شده N+1 صریح برای user/task مشاهده نشد.
- Referral source ledgerها با `$in` batch می‌شوند، نه query داخل loop.
- Team Boost claim داخل transaction برای هر instance یک compare-and-set و ledger write دارد؛ این loop عمداً bounded به ۵۰ است و atomicity را حفظ می‌کند. تبدیل آن به bulk write بدون حفظ fencing/ledger در این مرحله مجاز نیست.
- Referral graph از `$graphLookup` استفاده می‌کند و N+1 application-level ندارد، اما هزینه آن با عمق/تعداد descendantها رشد می‌کند؛ این همان P1 read-model candidate است.
- Admin dashboard چند aggregate مستقل دارد؛ N+1 نیست، اما burst query fan-out است و باید با request-level timing در محیط staging اندازه‌گیری شود.

## ۵. معیار ادامه کار

قبل از هر index یا pagination production change، در staging با dataset نماینده این موارد اندازه‌گیری شود:

- `executionStats.totalDocsExamined / nReturned`
- `executionStats.totalKeysExamined / nReturned`
- p50/p95/p99 latency برای admin list، public payout، points history و referral view
- response bytes و تعداد documentهای materialized
- query count در هر request و cache hit/miss ratio

هدف اولیه: queryهای list با نسبت `docsExamined/nReturned` پایین، response page bounded، و حذف growth نامحدود payload؛ عدد target نهایی باید پس از baseline واقعی staging تعیین شود.

## ۶. نتیجه مرحله

- query/index/pagination/cache inventory با شمارش قابل تکرار انجام شد.
- پوشش فعلی و candidateهای واقعی ثبت شدند.
- benchmark آفلاین bounded cache ثبت شد.
- به‌دلیل نبود staging dataset و ممنوعیت عملیات production، index حدسی یا refactor query انجام نشد.
- candidateهای P1 مرحله بعدی برای performance optimization هستند؛ این سند جایگزین `explain` روی داده واقعی نیست.
