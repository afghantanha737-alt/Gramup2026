# Gramup2026 — ROADMAP_STATUS

این فایل منبع وضعیت اجرای ارتقاهای معماری، کیفیت، امنیت و تجربه کاربری پروژه است. هر نشست جدید از اولین مورد `[ ]` ادامه می‌دهد و از بازاسکن کامل پروژه خودداری می‌کند.

## وضعیت کلی

- **Branch:** `main`
- **آخرین commit پایه:** پس از push این مرحله به‌روزرسانی می‌شود.
- **رویکرد:** تغییرات کوچک، قابل بازگشت، با تست قبل از commit و بدون عملیات واقعی TON Mainnet
- **قاعده تحویل:** هر مرحله فقط پس از تست مرتبط، بررسی diff و push موفق به `origin/main` به `[x]` تبدیل می‌شود.

## فاز ۰ — تثبیت baseline و جلوگیری از regression

- [x] ایجاد این فایل به‌عنوان مرجع پایدار جلسات بعدی.
- [x] ثبت regression guard در suite موجود برای markup، ترجمه‌های سه‌زبانه و cache-busting کارت‌های Miner/Team Boost.
- [x] اجرای syntax check و تست‌های مرتبط با Miner/Team Boost.
- [x] commit و push تغییرات آماده Team Boost پس از عبور از quality gate.

## فاز ۱ — پاکسازی کنترل‌شده کد و وابستگی‌ها

- [x] تهیه inventory مبتنی بر استفاده واقعی برای فایل‌ها، routeها، مدل‌ها، helperها، متغیرهای محیطی و dependencyها.
- [x] شناسایی کدهای مرده یا تکراری با ارجاع‌سنجی static و ثبت candidateها؛ حذف به تأیید runtime owner و تست اختصاصی موکول شد.
- [x] یکدست‌سازی helperهای تکراری validation، error mapping، formatting و پاسخ‌های API بدون تغییر قرارداد عمومی؛ در این مرحله دو پیاده‌سازی هم‌معنای ISO UTC در `utils/utcDateKey.js` متمرکز شد، با حفظ sentinelهای `null` و `''` و exportهای قبلی.
- [x] حذف تدریجی گزارش‌ها/اسکریپت‌های منسوخ فقط پس از ثبت دلیل، owner و نبود مصرف عملیاتی؛ دو گزارش phase تاریخی و بدون ارجاع حذف شد، اما همه scriptهای عملیاتی پس از بررسی owner/runtime حفظ شدند.

### ثبت اجرای ۱۴۰۵/۰۹/۱۱

- `referralEligibility` و `teamBoost` اکنون از helper مشترک ISO UTC استفاده می‌کنند؛ `dailyReminder` و `utils/utcDay.js` به‌دلیل قرارداد عددی متفاوت تغییر نکردند.
- تست‌های `dailyReminder`، `referralEligibility`، `teamBoost` و `utcDateKey`، به‌همراه `node --check` و `git diff --check` موفق شدند.
- دو گزارش تاریخی بدون مصرف عملیاتی حذف و تصمیم نگه‌داری scriptهای cron/migration/audit در `DEAD_CODE_CANDIDATES.md` ثبت شد.
- `npm test` در این نشست به regression نامرتبط موجود در `tests/vipRedesign.test.js` رسید: تست هنوز `style.css?v=miners_reference_20261201_2` را انتظار دارد، درحالی‌که `public/proof.html` مقدار `_3` دارد؛ چون این مرحله فقط پاکسازی گزارش‌هاست، mismatch تغییر داده نشد و برای مرحله تست/UX بعدی باقی ماند.

## فاز ۲ — رفع باگ‌ها و سخت‌سازی نقاط بحرانی

- [x] audit مسیرهای مالی GRAM/USDT/UP: validation، idempotency، ledger، rollback، finality و error handling؛ مسیرهای Deposit/Withdrawal/Exchange/Ledger/TON verification بررسی و validation نهایی Deposit سخت‌گیرانه شد.
- [x] audit احراز هویت Telegram/Wallet، کنترل دسترسی Admin، membership gate و rate limiting؛ Telegram/mobile auth، AdminSession، membership fail-closed و limiterهای حساس بررسی شدند و login ادمین سخت‌سازی شد.
- [x] audit ورودی‌های frontend/admin، خروجی‌های HTML، مسیرهای upload و جلوگیری از XSS/تزریق؛ escape/sanitization موجود بررسی و upload تصویری admin با MIME و magic bytes سخت‌سازی شد.
- [x] حذف allowlist محدود wallet در TON Connect؛ اتصال اکنون از modal رسمی و catalog کامل walletهای سازگار استفاده می‌کند، درحالی‌که TON Proof، TON Mainnet (`-239`)، migration session و server-side address/proof binding حفظ شده‌اند.
- [x] افزودن تست edge-case برای retry، timeout، duplicate request، stale state و provider failure.

### ثبت اجرای audit مالی — ۱۴۰۵/۰۹/۱۱

- `creditVerifiedDeposit` اکنون مبلغ صفر، منفی یا غیرمتناهی را پیش از transaction رد می‌کند و token خارج از `GRAM/USDT` را پیش از هر balance/ledger/admin write رد می‌کند.
- idempotency، journal append-only، rollback و finality در مسیرهای موجود با تست‌های متمرکز بررسی شدند؛ هیچ عملیات واقعی TON یا تغییر production انجام نشد.
- تست‌های `depositFinance`، `financialAudit`، `financialMutationGuards`، `exchangeAmounts`، `tonDeposit`، `tonUsdt`، `tonPayoutVerification`، `depositProof`، `depositReconciler` و `conversionWithdrawalReferralGate` موفق شدند؛ `node --check` و `git diff --check` نیز موفق بودند.
- اجرای `npm test` با همان regression قبلی در `tests/vipRedesign.test.js` متوقف شد: انتظار نسخه `style.css?v=miners_reference_20261201_2` با مقدار موجود `_3` هم‌خوان نیست؛ در تست‌های مالی هیچ failure جدیدی مشاهده نشد.

### ثبت اجرای audit احراز هویت و دسترسی — ۱۴۰۵/۰۹/۱۱

- `POST /api/admin/login` اکنون قبل از اعتبارسنجی کلید، limiter اختصاصی fail-closed با سقف ۱۰ درخواست در دقیقه برای هر IP دارد؛ قرارداد پاسخ login تغییر نکرد.
- Telegram initData (HMAC، age/replay، duplicate fields)، mobile Bearer session، AdminSession hash/expiry، membership gate و rate limit حساس بررسی شدند؛ membership و خطای store همچنان fail-closed هستند.
- تست‌های `adminLoginRateLimit`، `productionSecurity`، `securityPhase2`، `membership`، `telegramInitDataAuth`، `telegramAuthConcurrency`، `mobileAuthConcurrency`، `telegramBlocked` و `maintenanceAccess` موفق شدند؛ syntax و `git diff --check` نیز موفق بودند.
- اجرای کامل `npm test` همچنان فقط با regression قبلی `tests/vipRedesign.test.js` متوقف می‌شود (`miners_reference_20261201_2` در تست در برابر `_3` در asset)؛ در مسیرهای امنیتی این مرحله failure جدیدی وجود نداشت.

### ثبت اجرای audit ورودی و خروجی — ۱۴۰۵/۰۹/۱۱

- broadcast ادمین اکنون قبل از ساخت job، JPEG/PNG/WebP را هم از نظر MIME مجاز و هم امضای باینری بررسی می‌کند؛ MIME spoofing و ارسال buffer غیرتصویری رد می‌شود.
- escape خروجی‌های dynamic frontend، sanitization متن Telegram، اعتبارسنجی URL و مسیرهای تصویر submission بررسی شدند؛ قراردادهای موجود تغییر نکردند.
- تست‌های `uploadValidation`، `adminBroadcastFormatting`، `adminLoginRateLimit`، `productionSecurity` و `securityPhase2` موفق شدند؛ syntax و `git diff --check` نیز موفق بودند.
- اجرای کامل `npm test` همچنان در همان `tests/vipRedesign.test.js` به‌دلیل انتظار cache-busting قدیمی `_2` در برابر asset فعلی `_3` متوقف شد؛ این audit failure جدیدی ایجاد نکرد.

### ثبت ارتقای wallet connection — ۱۴۰۵/۰۹/۱۲

- picker دستی چهار wallet و پنهان‌سازی گزینه `Choose another wallet` حذف شد؛ `connect()` پس از تنظیم TON Proof مستقیماً `state.ui.openModal()` را فراخوانی می‌کند.
- تست‌های `walletConnectUi` و `walletConnectionStage1` برای catalog کامل TON Connect به‌روزرسانی و موفق شدند؛ TON Proof gate، Mainnet enforcement و binding سروری همچنان تست می‌شوند.

### ثبت تست‌های edge-case و resilience — ۱۴۰۵/۰۹/۱۲

- `stage2Hardening` و `depositReconciler` سناریوهای duplicate/idempotency، retry پس از failure، race همزمان، stale fencing و عدم credit تکراری را پوشش می‌دهند.
- `tonPayoutVerification` برای timeout و provider-unavailable در TON و USDT assertion مستقیم دارد؛ خطاها fail-closed و با code قابل retry باقی می‌مانند.
- تست‌های متمرکز، syntax check و `git diff --check` موفق شدند؛ هیچ provider زنده یا عملیات Mainnet استفاده نشد.
- `npm test` همچنان فقط در regression قبلی `tests/vipRedesign.test.js` متوقف می‌شود: تست نسخه `_2` را انتظار دارد، درحالی‌که `public/proof.html` نسخه `_3` دارد؛ این مرحله آن mismatch نامرتبط را تغییر نداد.

### ثبت dependency و ownership map — ۱۴۰۵/۰۹/۱۲

- سند `ARCHITECTURE_DEPENDENCY_OWNERSHIP.md` ساخته شد و مرزهای `server.js`، routeها، domain utilityها، modelها و providerهای Mongo/TON/Telegram/STON.fi را ثبت می‌کند.
- hotspotهای coupling شناسایی شدند: `User`، `unifiedAuth`، `membership`، `ledger`، `Settings` و `mongoTransaction`؛ این شناسایی بدون refactor یا حذف انجام شد.
- وضعیت فعلی بدون service layer مستقل ثبت شد و قواعد dependency هدف برای extraction تدریجی Deposit/Withdrawal، Wallet/Proof و Referral تعیین شد.

### ثبت query/index/cache audit — ۱۴۰۵/۰۹/۱۲

- گزارش `PERFORMANCE_QUERY_AUDIT.md` ساخته شد؛ static scan تعداد call-siteهای query، index coverage، pagination، cache و N+1 candidateها را ثبت کرد.
- benchmark آفلاین bounded cache برای ۱۰۰٬۰۰۰ عملیات حدود ۸۹۷٬۴۹۸ ops/sec در همین sandbox ثبت شد؛ این عدد latency Mongo یا production را ادعا نمی‌کند.
- سه candidate P1 برای staging benchmark ثبت شد: admin task submissions بدون limit، public payout بدون limit، و referral graph/direct relationships بدون cap. به‌علت نبود staging dataset، index یا refactor حدسی انجام نشد.
- تست‌های `walletPerformance`، `referralPerformance`، `boundedTtlCache` و `productionReadModelCache` موفق شدند.

## فاز ۳ — معماری، عملکرد و داده

- [x] ترسیم dependency و ownership برای route/service/model و تعیین مرزهای لایه‌ای.
- [x] بررسی queryهای پرتکرار، indexها، pagination، cache و الگوی N+1 با داده و benchmark قابل اندازه‌گیری.
- [x] استانداردسازی logging، correlation/idempotency key و health/readiness بدون افشای secret یا داده حساس.
- [x] کاهش coupling frontend بزرگ vanilla JS با استخراج تدریجی renderer/helperهای مستقل و تست‌پذیر.

### ثبت logging/correlation/health hardening — ۱۴۰۵/۰۹/۱۲

- `utils/logger.js` به‌عنوان logger ساختاریافته اضافه شد؛ فیلدهای حساس redaction می‌شوند و خطاها بدون stack/secret خام serialize می‌شوند.
- `utils/metrics.js` اکنون correlation ID ورودی را با الگوی محدود قبول می‌کند، برای مقدار نامعتبر UUID جدید می‌سازد و completion هر request را با method/path/status/latency ثبت می‌کند.
- `Idempotency-Key` هرگز خام log نمی‌شود؛ فقط hash کوتاه و غیرقابل‌استفاده برای replay در telemetry ثبت می‌شود.
- پاسخ‌های `/healthz`، `/readyz`، `/api/health` و `/api/ready` request ID غیرحساس دارند و readiness همچنان fail-closed و بدون secret باقی مانده است.
- تست‌های `structuredLogging`، `opsMetrics`، `productionHealth`، `idempotency` و `routeMounts` و syntax/diff check موفق شدند.
- `npm test` فقط به regression شناخته‌شده قبلی `tests/vipRedesign.test.js` رسید (انتظار cache-busting نسخه `_2` در برابر asset فعلی `_3`)؛ failure جدید مرتبط با این مرحله مشاهده نشد.

### ثبت frontend formatter extraction — ۱۴۰۵/۰۹/۱۲

- formatterهای pure شامل escape HTML، قالب‌بندی عدد/مبلغ، initials، زمان نسبی و تاریخ از `public/js/app.js` به `public/js/uiFormatters.js` منتقل شدند.
- wrapperهای هم‌نام داخل `app.js` حفظ شدند تا rendererهای موجود، templateها و قراردادهای عمومی frontend تغییر نکنند؛ module قبل از `app.js` با cache-busting مستقل بارگذاری می‌شود.
- تست unit/contract جدید `tests/uiFormatters.test.js` اضافه شد و تست‌های wallet history، profile stats، wallet performance، navigation، read-model cache و identifier safety موفق شدند.
- `npm test` همچنان فقط به mismatch قدیمی `tests/vipRedesign.test.js` برای `style.css` نسخه `_2` در برابر asset فعلی `_3` می‌رسد؛ failure جدیدی در extraction مشاهده نشد.

## فاز ۴ — UX و چندزبانه‌سازی حرفه‌ای

- [x] inventory کامل کلیدهای ترجمه و جلوگیری از fallback خام یا متن انگلیسی در fa/ps.
- [x] استانداردسازی loading/empty/error/success state در Wallet، Miner، Referral و Admin.
- [x] بررسی responsive/accessibility در Profile hub: keyboard focus، aria، contrast پایه، RTL/LTR و responsive action rows.
- [ ] ایجاد قرارداد visual regression سبک برای کامپوننت‌های حساس بدون اتکا به تست‌های شکننده.

### ثبت inventory ترجمه و fallback safety — ۱۴۰۵/۰۹/۱۳

- catalogهای `fa/ps/en` با **۷۰۵ کلید** و placeholderهای هم‌تراز inventory و contract-test شدند؛ **۴۷۹** مصرف UI نیز بررسی شد.
- **۴۳ کد خطای server/wallet** در `ERROR_CODE_MAP` دارای پیام کاربرمحور برای هر سه locale هستند؛ `translation_unavailable` نیز دیگر متن فنیِ «ترجمه در دسترس نیست» را نمایش نمی‌دهد.
- مسیرهای خطای TON Connect، proof، deposit، withdrawal و swap در `walletConnect.js` از `localizedError` عبور می‌کنند؛ نمایش مستقیم `error.message` و fallback انگلیسی خام در state خطا باقی نماند.
- تست‌های `i18nCatalog`، `i18nFallbackSafety`، `withdrawalAssetSelection`، `walletTransactionHistory`، `walletConnectUi`، `walletConnectionStage1`، `profileStatsTranslation` و `frontendDailyReferralRegression` موفق شدند؛ syntax check و `git diff --check` نیز موفق بودند.

### ثبت استانداردسازی async state — ۱۴۰۵/۰۹/۱۳

- renderer مشترک `renderAsyncState` برای Wallet و `renderAdminState` برای پنل Admin اضافه شد؛ وضعیت‌های `loading`، `empty`، `error` و `success` با `data-state`، `aria-live` و retry قابل مشاهده‌اند.
- history و chain balance در Wallet، پنل Miner و صفحه Referral اکنون state صریح دارند؛ Referral پیش از درخواست API واقعاً loading می‌شود و خطای قبلی نمایش محتوای ناقص در ابتدای بارگذاری رفع شد.
- loaderهای اصلی Admin برای آمار، تعهدات، لاگ‌ها، تسک‌ها، برداشت‌ها و واریزها به قرارداد یکسان loading/empty/error/success منتقل شدند.
- تست جدید `frontendStateContracts.test.js` به‌همراه تست‌های Wallet، Miner، Referral، navigation و Admin موفق شد؛ syntax check و `git diff --check` نیز موفق بودند.

### ثبت performance asset/cache ماینر — ۱۴۰۵/۰۹/۱۴

- artworkهای تصویری Silver، Gold، Platinum، Ultimate، Pro و Team Boost به‌طور کامل حذف شدند؛ مجموع حذف‌شده حدود **۱۰.۷۵ MiB** است.
- renderer کارت‌های Miner به fallbackهای سبک CSS/SVG منتقل شد؛ منطق plan، قیمت، خرید، activation و claim دست‌نخورده ماند و هیچ لوگوی عمومی Gramup/GRAM/USDT/Wallet حذف نشد.
- تست contract `tests/minerAssetPerformance.test.js` اکنون خالی‌بودن directory artwork، نبود reference تصویری و وجود fallbackهای سبک را پوشش می‌دهد؛ تست‌های `vipProCards` و `vipRedesign` نیز موفق شدند.
- `node --check` برای `app.js` و `server.js` و `git diff --check` موفق شدند. اجرای full `npm test` پیش‌تر به assertion قدیمی و نامرتبط `tests/upBalanceCompatibility.test.js` می‌رسد که formatter inline قدیمی را انتظار دارد؛ این failure از حذف artwork نیست.

### ثبت accessibility و RTL/LTR در Profile hub — ۱۴۰۶/۱۰/۱۱

- آیتم‌های قابل‌کلیک منوی Profile از `div` به `button` semantic منتقل شدند؛ focus keyboard با `:focus-visible` مشخص است و فلش‌ها بر اساس زبان جهت درست دارند.
- پنل تنظیمات Profile اکنون برای انگلیسی `ltr` و برای فارسی/پشتو `rtl` رندر می‌شود؛ منطق داده و navigation تغییر نکرد.
- تست‌های `profileStatsTranslation`، `profileSettings`، `profileFeatureRemoval`، syntax check و `git diff --check` موفق شدند؛ تست Profile اکنون حذف دسته‌های غیرمرتبط را نیز پوشش می‌دهد.

## فاز ۵ — مجموعه تست جامع بین‌المللی

- [ ] سازمان‌دهی تست‌ها به Unit، Contract، Integration و Scenario با naming و fixture استاندارد.
- [ ] افزودن test matrix برای نقش‌های User/Admin، localeهای fa/ps/en و شبکه/دارایی‌های GRAM/USDT/UP.
- [ ] افزودن تست‌های واقعی جریان کاربر/ادمین با providerهای mock/fake و بدون side effect روی Mainnet.
- [ ] افزودن quality gate قابل اجرای CI: syntax، lint/static checks، focused tests و full regression.

## خروجی هر نشست

در پایان هر نشست باید مورد انجام‌شده، evidence تست، commit/push و اولین مورد باقی‌مانده برای «ادامه بده» ثبت شود.
