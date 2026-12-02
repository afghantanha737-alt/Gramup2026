# Dead-Code Candidates — Static Evidence

این سند خروجی ارجاع‌سنجی static مرحله دوم فاز پاکسازی است. هیچ candidateای در این مرحله حذف نشده است؛ حذف فقط پس از تأیید owner/runtime، بررسی تاریخچه deploy و تست مربوطه مجاز است.

## Candidateهای با اطمینان بالاتر

| Candidate | Evidence فعلی | ریسک/تصمیم |
| --- | --- | --- |
| `utils/spinWinners.js` | در کد اجرایی و routeها import پیدا نشد؛ فقط از تست‌های Lucky Spin که `.disabled` هستند ارجاع دارد. | احتمالاً قابلیت retired است؛ قبل از حذف باید تأیید شود Spin عمومی واقعاً غیرفعال و داده تاریخی آن دیگر مصرف نمی‌شود. |
| `models/TelegramStarsPayment.js` | هیچ import یا route مصرف‌کننده در کد اجرایی پیدا نشد؛ فقط خود model export دارد. | احتمالاً مدل قابلیت retired است؛ قبل از حذف باید migration/index و داده production بررسی شود. |
| `utils/verifyTelegram.js` | import اجرایی پیدا نشد؛ wrapper سازگار با `telegramAuth` است و audit قدیمی آن را ذکر می‌کند. | candidate برای حذف یا canonicalization؛ چون نام آن در audit و مسیرهای قدیمی آمده، بدون بررسی history و release notes حذف نشود. |

## Candidateهای عملیاتی با ارجاع CLI یا asset

| Candidate | Evidence فعلی | تصمیم |
| --- | --- | --- |
| `scripts/migrate-lucky-spin-prize-pool.js` | import داخلی دارد اما package script مشخصی برای آن ثبت نشده است. | حذف نشود؛ migration دستی ممکن است برای recovery/rollback لازم باشد. ابتدا runbook و deploy history بررسی شود. |
| `scripts/migrate-gram-to-usdt.js` | package script `migrate:gram-to-usdt` دارد و به مدل‌های User/Deposit وصل است. | dead code محسوب نشود؛ operational migration است. |
| `scripts/migrate-vip-pricing.js` | package script `migrate:vip-pricing` دارد و catalog/policy را تغییر می‌دهد. | dead code محسوب نشود؛ operational migration است. |
| `public/js/maintenanceGate.js` | در `public/index.html` با script tag لود می‌شود، هرچند static import scan جاوااسکریپت آن را صفر نشان می‌دهد. | فعال است و نباید حذف شود. |

## False positives ثبت‌شده

فایل‌هایی که فقط با نام یا import مستقیم در JavaScript پیدا نمی‌شوند، الزاماً مرده نیستند: migrationهای CLI، مدل‌هایی که با registration/runtime model name مصرف می‌شوند، فایل‌های static که با HTML لود می‌شوند و utilityهایی که از طریق export chain یا dynamic path مصرف می‌شوند. به همین دلیل این مرحله فقط candidateسازی است.

## نتیجه مرحله

ارجاع‌سنجی static برای مسیرهای `utils/`، `routes/`، `models/`، `scripts/` و `public/js/` انجام شد. موارد بالا برای بررسی owner و حذف کنترل‌شده در مرحله بعد آماده‌اند؛ هیچ قابلیت، route، model یا dependency در این مرحله تغییر نکرده است.

## تصمیم حذف کنترل‌شده — ۱۴۰۵/۰۹/۱۱

- `PHASE1_4_FINAL_REPORT_FA.md` و `PHASE_1_11_FINAL_REPORT_FA.md` حذف شدند: هر دو گزارش تاریخیِ تکمیل‌شده بودند، در source/README/tests ارجاع نداشتند، و دومی به repository، commit و deploy قدیمی اشاره می‌کرد؛ مرجع وضعیت جاری اکنون `ROADMAP_STATUS.md` و inventoryهای پروژه است.
- owner evidence: هر دو فایل صرفاً مستندات root با آخرین تغییرات قدیمی بودند و هیچ runtime owner یا مصرف عملیاتی برای آن‌ها یافت نشد؛ حذف فقط از working tree انجام شد و قابلیت اجرایی تغییر نکرد.
- گزارش‌های `AUDIT_REPORT_2026-11-08.md`، `GRAMUP_PERFORMANCE_CLEANUP_REPORT_FA.md` و `TELEGRAM_BOT_TEST_REPORT_FA.md` به‌دلیل ارزش audit/diagnostic و ارتباط با تغییرات اخیر نگه داشته شدند.
- هیچ scriptی حذف نشد: cron، migration، audit و production verification یا در `package.json`/پنل/تست مصرف دارند یا برای recovery و عملیات دستی لازم‌اند.
