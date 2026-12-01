'use strict';

/**
 * متن‌های پیام‌های ربات (نه رابط کاربری وب) — با توجه به زبان انتخابی هر کاربر (user.language).
 * جدا از public/js/i18n.js نگه داشته شده چون این‌ها روی سرور اجرا می‌شوند، نه در مرورگر.
 */
const MESSAGES = {
  welcome: {
    fa: name => `سلام ${name} 👋\nبه Gramup خوش آمدی!\nبا انجام تسک‌ها، دعوت دوستان و ورود روزانه، UP جمع کن و به USDT تبدیلش کن.`,
    ps: name => `سلام ${name} 👋\nGramup ته ښه راغلاست!\nد دندو ترسره کولو، ملګرو بلنې او ورځني ننوتلو سره UP راټول کړئ او USDT ته یې بدل کړئ.`,
    en: name => `Hi ${name} 👋\nWelcome to Gramup!\nComplete tasks, invite friends and check in daily to earn UP and convert it to USDT.`
  },
  taskNew: {
    fa: (title, reward, sponsorName) => `🎯 ${sponsorName ? 'تسک اسپانسری جدید' : 'تسک جدید'} اضافه شد!\n\n${title}${sponsorName ? `\nاسپانسر: ${sponsorName}` : ''}\nپاداش: ${reward} UP\n\nهمین حالا از تب «تسک‌ها» انجامش بده.`,
    ps: (title, reward, sponsorName) => `🎯 ${sponsorName ? 'نوې سپانسر شوې دنده' : 'نوې دنده'} اضافه شوه!\n\n${title}${sponsorName ? `\nاسپانسر: ${sponsorName}` : ''}\nپاداش: ${reward} UP\n\nاوس مهال یې د «دندې» ټب څخه ترسره کړئ.`,
    en: (title, reward, sponsorName) => `🎯 ${sponsorName ? 'New sponsored task' : 'New task'} added!\n\n${title}${sponsorName ? `\nSponsor: ${sponsorName}` : ''}\nReward: ${reward} UP\n\nDo it now from the Tasks tab.`
  },
  withdrawalApproved: {
    fa: (amount, token, txHash) => `✅ برداشت شما تایید و پرداخت شد!\n\nمبلغ: ${amount} ${token}\nTxID: ${txHash}\n\nمی‌تونی تراکنش رو تو تاریخچه‌ی کیف‌پولت هم ببینی.`,
    ps: (amount, token, txHash) => `✅ ستاسو ایستل تایید او تادیه شو!\n\nمقدار: ${amount} ${token}\nTxID: ${txHash}\n\nتاسو دا ټرانزکشن د خپل والټ تاریخچه کې هم لیدلی شئ.`,
    en: (amount, token, txHash) => `✅ Your withdrawal was approved and paid!\n\nAmount: ${amount} ${token}\nTxID: ${txHash}\n\nYou can also see it in your wallet history.`
  },
  withdrawalRejected: {
    fa: reason => `❌ درخواست برداشت شما رد شد و USDT به موجودی حسابت برگشت.${reason ? `\nدلیل: ${reason}` : ''}`,
    ps: reason => `❌ ستاسو د ایستلو غوښتنه رد شوه او USDT ستاسو حساب ته بیرته ورغلل.${reason ? `\nدلیل: ${reason}` : ''}`,
    en: reason => `❌ Your withdrawal request was rejected and the USDT was refunded to your balance.${reason ? `\nReason: ${reason}` : ''}`
  },
  withdrawalSubmitted: {
    fa: (amount, token) => `💰 درخواست برداشت شما ثبت شد.\n\nمبلغ: ${amount} ${token}\nوضعیت: در انتظار بررسی\n\nدرخواست شما برای بررسی دستی ارسال شده است.`,
    ps: (amount, token) => `💰 ستاسو د ایستلو غوښتنه ثبت شوه.\n\nمقدار: ${amount} ${token}\nوضعیت: د کتنې په تمه\n\nستاسو غوښتنه د لاسي کتنې لپاره لیږل شوې.`,
    en: (amount, token) => `💰 Your withdrawal request was submitted.\n\nAmount: ${amount} ${token}\nStatus: Pending review\n\nYour request has been sent for manual review.`
  },
  withdrawalStatusApproved: {
    fa: amount => `✅ درخواست برداشت شما تأیید شد.\n\nمبلغ: ${amount}\n\nدرخواست شما برای پرداخت تأیید شده است.`,
    ps: amount => `✅ ستاسو د ایستلو غوښتنه تایید شوه.\n\nمقدار: ${amount}\n\nستاسو غوښتنه د تادیې لپاره تایید شوې ده.`,
    en: amount => `✅ Your withdrawal request was approved.\n\nAmount: ${amount}\n\nYour request has been approved for payment.`
  },
  withdrawalStatusProcessing: {
    fa: amount => `⏳ پرداخت برداشت شما در حال پردازش است.\n\nمبلغ: ${amount}\n\nپس از تکمیل پرداخت، وضعیت درخواست شما به‌روزرسانی خواهد شد.`,
    ps: amount => `⏳ ستاسو د ایستلو تادیه پروسس کیږي.\n\nمقدار: ${amount}\n\nد تادیې له بشپړیدو وروسته، ستاسو د غوښتنې حالت به تازه شي.`,
    en: amount => `⏳ Your withdrawal payment is being processed.\n\nAmount: ${amount}\n\nYour request status will update once payment is complete.`
  },
  withdrawalStatusCancelled: {
    fa: (amount, reason) => `⚠️ درخواست برداشت شما لغو شد.\n\nمبلغ: ${amount}${reason ? `\nدلیل: ${reason}` : ''}\n\nUSDT به موجودی حسابت برگشت.`,
    ps: (amount, reason) => `⚠️ ستاسو د ایستلو غوښتنه لغوه شوه.\n\nمقدار: ${amount}${reason ? `\nدلیل: ${reason}` : ''}\n\nUSDT ستاسو حساب ته بیرته ورغلل.`,
    en: (amount, reason) => `⚠️ Your withdrawal request was cancelled.\n\nAmount: ${amount}${reason ? `\nReason: ${reason}` : ''}\n\nThe USDT was refunded to your balance.`
  },
  referralBonus: {
    fa: (name, points, balance) => `🎉 تبریک! ${name} تسک‌های لازم رو تکمیل کرد و ${points} UP پاداش دعوت به حسابت اضافه شد.\nموجودی فعلی: ${balance} UP.`,
    ps: (name, points, balance) => `🎉 مبارک شه! ${name} اړینې دندې بشپړې کړې او ${points} UP د بلنې ګټه ستاسو حساب ته اضافه شوه.\nاوسنی بیلانس: ${balance} UP.`,
    en: (name, points, balance) => `🎉 Congrats! ${name} completed the required tasks and you earned ${points} UP as a referral bonus.\nCurrent UP balance: ${balance} UP.`
  },
  referralInitial: {
    fa: (name, points, level = 1, commission = 10, registeredAt = new Date(), rates = [10, 5, 3, 1]) => {
      const [l1 = 10, l2 = 5, l3 = 3, l4 = 1] = Array.isArray(rates) ? rates : [];
      return `🎉 تبریک! همین حالا ${points} UP پاداش دعوت دریافت کردی.

یک عضو جدید، ${name}، با لینک دعوت شما به Gramup پیوست.
از این پس ${commission}٪ از درآمدهای واجد شرایط استخراج او به‌صورت دائمی به حساب شما واریز می‌شود.

برای افزایش درآمد، دوستان بیشتری را دعوت کنید! 🚀`;
    },
    ps: (name, points, level = 1, commission = 10, registeredAt = new Date(), rates = [10, 5, 3, 1]) => {
      const [l1 = 10, l2 = 5, l3 = 3, l4 = 1] = Array.isArray(rates) ? rates : [];
      return `🎉 نوې بلنه ثبت شوه! تاسو ${points} UP د بلنې انعام ترلاسه کړ.

نوی غړی، ${name}، ستاسو د بلنې له لارې Gramup ته راغی.
له دې وروسته به تاسو د هغه د وړ کان‌کیندنې له عاید څخه تل ${commission}٪ ترلاسه کوئ.

د کمېسیون نرخونه: L1 ${l1}٪، L2 ${l2}٪، L3 ${l3}٪ او L4+ ${l4}٪.

د خپل عاید د زیاتولو لپاره نور ملګري راوبلئ! 🚀`;
    },
    en: (name, points, level = 1, commission = 10, registeredAt = new Date(), rates = [10, 5, 3, 1]) => {
      const [l1 = 10, l2 = 5, l3 = 3, l4 = 1] = Array.isArray(rates) ? rates : [];
      return `🎉 Congratulations! You just received ${points} UP as a referral reward.\n\nA new member, ${name}, joined Gramup through your referral link.\nFrom now on, you will permanently receive ${commission}% of their eligible mining income.\n\nEffective rates: L1 ${l1}%, L2 ${l2}%, L3 ${l3}%, and L4+ ${l4}%.\n\nInvite more friends to grow your income! 🚀`;
    },
    ar: (name, points, level = 1, commission = 10, registeredAt = new Date(), rates = [10, 5, 3, 1]) => {
      const [l1 = 10, l2 = 5, l3 = 3, l4 = 1] = Array.isArray(rates) ? rates : [];
      return `🎉 تم تسجيل دعوة جديدة! انضم ${name} إلى Gramup وتمت إضافة ${points} UP إلى حسابك.\nمستوى الإحالة: ${level} (Level ${level}) — نسبة هذه العلاقة: ${commission}%\nنسب العمولات الفعلية: L1 ${l1}%، L2 ${l2}%، L3 ${l3}%، وL4 والمستويات الأعمق ${l4}%.\nمصدر الدخل المؤهل: الأرباح الأصلية من المهام المعتمدة وتسجيل الدخول اليومي ومكافآت لوحة المتصدرين فقط؛ مكافآت وعمولات الإحالة والدوران والتحويلات والسحوبات وتعديلات الإدارة مستثناة.\nتاريخ التسجيل: ${formatKabulDateTime(registeredAt, 'en')}`;
    }
  },
  referralStepOne: {
    fa: (fullName, username, telegramId, points = 10) => `✅ یک دوست جدید با لینک دعوت شما ربات را استارت کرد! 🎉

👤 نام: ${fullName}
🔗 یوزرنیم: ${username}
🆔 آیدی تلگرام: ${telegramId}

📌 مرحله ۱ از ۳ تکمیل شد (استارت ربات)
🎁 +${Number(points).toLocaleString('fa-AF')} UP برای شما آزاد شد و به حسابتان واریز شد!

برای ادامه رشد تیم و دریافت تا ۳۰ UP، از دوستتان بخواهید کیف پول را متصل کند و ماینر رایگان را فعال و Claim کند.`,
    ps: (fullName, username, telegramId, points = 10) => `✅ یو نوي ملګري ستاسو د بلنې له لینک سره روباټ Start کړ! 🎉

👤 نوم: ${fullName}
🔗 یوزرنیم: ${username}
🆔 د ټیلیګرام ID: ${telegramId}

📌 ۱ له ۳ پړاو بشپړ شو (د روباټ Start)
🎁 +${points} UP ستاسو لپاره آزاد او حساب ته مو اضافه شول!

د ټیم د لا ودې او تر ۳۰ UP ترلاسه کولو لپاره، له خپل ملګري وغواړئ Wallet وصل کړي، وړیا Miner فعال کړي او Claim وکړي.`,
    en: (fullName, username, telegramId, points = 10) => `✅ A new friend started the bot using your referral link! 🎉

👤 Name: ${fullName}
🔗 Username: ${username}
🆔 Telegram ID: ${telegramId}

📌 Step 1 of 3 completed (Bot start)
🎁 +${points} UP was unlocked and credited to your account!

To keep growing your team and receive up to 30 UP, ask your friend to connect a wallet, activate the Free Miner, and make a Claim.`
  },
  referralWelcome: {
    fa: fullName => `سلام ${fullName || 'دوست عزیز'} عزیز! به ربات رسمی Gramup خوش آمدید 🎉

شما با دعوت یکی از دوستانتان وارد این مسیر شدید. برای شروع سریع و استفاده کامل از برنامه، کافی است این ۳ قدم ساده را انجام دهید:

1️⃣ وارد مینی‌اپ شوید و ربات را فعال نگه دارید.
2️⃣ کیف پول خود را متصل کنید.
3️⃣ ماینر رایگان (Free Miner) را فعال کنید و اولین Claim خود را انجام دهید.

🚀 همین الان مینی‌اپ را باز کنید و شروع کنید!`,
    ps: fullName => `سلام ${fullName || 'ملګري'}! د Gramup رسمي روباټ ته ښه راغلاست 🎉

تاسو د یوه ملګري په بلنه دې لارې ته راغلي یاست. د چټک پیل لپاره دا ۳ ساده ګامونه بشپړ کړئ:

1️⃣ Mini App پرانیزئ او روباټ فعال وساتئ.
2️⃣ خپل Wallet وصل کړئ.
3️⃣ وړیا Miner فعال کړئ او لومړی Claim ترسره کړئ.

🚀 همدا اوس Mini App پرانیزئ او پیل وکړئ!`,
    en: fullName => `Hello ${fullName || 'dear friend'}! Welcome to the official Gramup bot 🎉

You joined through a friend's invitation. To get started and use the app fully, complete these 3 simple steps:

1️⃣ Open the Mini App and keep the bot active.
2️⃣ Connect your wallet.
3️⃣ Activate the Free Miner and make your first Claim.

🚀 Open the Mini App now and get started!`
  },
  referralStepTwo: (function () {
    const render = (fullName, username, telegramId, language) => language === 'en'
      ? `🔗 Your invited friend connected a wallet! ✅\n\n👤 Name: ${fullName}\n🔗 Username: ${username}\n🆔 Telegram ID: ${telegramId}\n\n📌 Step 2 of 3 completed (Wallet connection)\n🎁 +10 UP is now unlocked and ready to Claim in Friends. (Total so far: 20 of 30 UP)\n\nOnly one step remains; when your friend activates the Free Miner and makes the first Claim, this referral becomes active.`
      : language === 'ps'
        ? `🔗 ستاسو بلل شوي ملګري Wallet وصل کړ! ✅\n\n👤 نوم: ${fullName}\n🔗 یوزرنیم: ${username}\n🆔 د ټیلیګرام ID: ${telegramId}\n\n📌 ۲ له ۳ پړاو بشپړ شو (د Wallet اتصال)\n🎁 +۱۰ UP آزاد او په Friends کې Claim ته چمتو شول. (تر اوسه: ۲۰ له ۳۰ UP)\n\nیوازې یو پړاو پاتې دی؛ د وړیا Miner په فعالولو او لومړي Claim سره دا Referral فعالېږي.`
        : `🔗 دوست دعوت‌شده شما کیف پول خود را متصل کرد! ✅\n\n👤 نام: ${fullName}\n🔗 یوزرنیم: ${username}\n🆔 آیدی تلگرام: ${telegramId}\n\n📌 مرحله ۲ از ۳ تکمیل شد (اتصال کیف پول)\n🎁 +۱۰ UP دیگر برای شما آزاد شد و در بخش دوستان آماده Claim است. (مجموع تا اینجا: ۲۰ از ۳۰ UP)\n\nفقط یک مرحله باقی مانده؛ با فعال‌سازی ماینر رایگان و اولین Claim توسط دوستتان، این زیرمجموعه به عنوان «ریفرال فعال» ثبت می‌شود.`;
    return {
      fa: (...args) => render(...args, 'fa'),
      ps: (...args) => render(...args, 'ps'),
      en: (...args) => render(...args, 'en')
    };
  }()),
  referralStepThree: (function () {
    const render = (fullName, username, telegramId, language) => language === 'en'
      ? `🏆 Congratulations! Your friend activated the Free Miner and made the first Claim! 🎉\n\n👤 Name: ${fullName}\n🔗 Username: ${username}\n🆔 Telegram ID: ${telegramId}\n\n📌 Step 3 of 3 completed (Free Miner + first Claim)\n🎁 The final +10 UP is unlocked and ready to Claim in Friends. (Total: 30 of 30 UP)\n⭐ This user is now registered as an active referral in your team!\n\nKeep inviting friends to grow your team and rewards.`
      : language === 'ps'
        ? `🏆 مبارک شه! ستاسو ملګري وړیا Miner فعال کړ او لومړی Claim یې ترسره کړ! 🎉\n\n👤 نوم: ${fullName}\n🔗 یوزرنیم: ${username}\n🆔 د ټیلیګرام ID: ${telegramId}\n\n📌 ۳ له ۳ پړاو بشپړ شو (وړیا Miner + لومړی Claim)\n🎁 وروستی +۱۰ UP آزاد او په Friends کې Claim ته چمتو شول. (ټول: ۳۰ له ۳۰ UP)\n⭐ دا کاروونکی اوس ستاسو په ټیم کې د فعال Referral په توګه ثبت شو!\n\nد ټیم او انعامونو د لویولو لپاره نورو ملګرو ته بلنه ورکړئ.`
        : `🏆 تبریک! دوست شما ماینر رایگان را فعال کرد و اولین Claim را انجام داد! 🎉\n\n👤 نام: ${fullName}\n🔗 یوزرنیم: ${username}\n🆔 آیدی تلگرام: ${telegramId}\n\n📌 مرحله ۳ از ۳ تکمیل شد (ماینر رایگان + اولین Claim)\n🎁 +۱۰ UP پایانی برای شما آزاد شد و در بخش دوستان آماده Claim است. (مجموع: ۳۰ از ۳۰ UP)\n⭐ این کاربر اکنون به عنوان «ریفرال فعال» در تیم شما ثبت شد!\n\nبه دعوت دوستان ادامه دهید تا تیم و پاداش‌های خود را بزرگ‌تر کنید.`;
    return {
      fa: (...args) => render(...args, 'fa'),
      ps: (...args) => render(...args, 'ps'),
      en: (...args) => render(...args, 'en')
    };
  }()),
  referralCommissionEarned: {
    fa: (points, level, rate) => `کمیسیون دعوت به موجودی شما اضافه شد: ${points} UP.\nسطح دعوت: ${level} — نرخ: ${rate}٪.\nاین کمیسیون فقط از درآمد اصلی واجد شرایط محاسبه شده است.`,
    ps: (points, level, rate) => `د بلنې کمېسیون ستاسو بیلانس ته زیات شو: ${points} UP.\nد بلنې کچه: ${level} — نرخ: ${rate}٪.\nدا کمېسیون یوازې له وړ اصلي عاید څخه محاسبه شوی دی.`,
    en: (points, level, rate) => `Referral commission added: ${points} UP.\nReferral level: ${level} — rate: ${rate}%.\nThis commission was calculated only from eligible original earnings.`
  },
  dailyStreakExpiryWarning: {
    fa: (day, points, streak) => `کمتر از یک ساعت تا پایان روز UTC باقی مانده است.\nپاداش ورود روزانه امروز ${points} UP است (روز ${day} چرخه).\nبا ثبت دستی ورود، استریک ${streak} روزهٔ خود را حفظ کنید. این پیام هیچ پاداشی را خودکار ثبت نمی‌کند.`,
    ps: (day, points, streak) => `د UTC ورځې تر پای ته له یو ساعت څخه کم وخت پاتې دی.\nستاسو د نن ورځې د ننوتلو انعام ${points} UP دی (د دورې ${day}مه ورځ).\nپه لاسي ننوتلو خپل ${streak} ورځنی سټریک وساتئ. دا پیغام په خپله هېڅ انعام نه ثبتوي.`,
    en: (day, points, streak) => `Less than one hour remains before the UTC day resets.\nToday's daily check-in reward is ${points} UP (cycle day ${day}).\nClaim manually to keep your ${streak}-day streak. This message never claims a reward automatically.`
  },
  dailyCheckinReady: {
    fa: (day, points, streak) => `⏰ پاداش ورود روزانه آماده است.\nامروز روز ${day} چرخهٔ شماست و با ثبت ورود ${points} UP دریافت می‌کنید.\nاستریک فعلی: ${streak} روز.`,
    ps: (day, points, streak) => `⏰ ستاسو د ورځني ننوتلو انعام چمتو دی.\nنن ستاسو د دورې ${day} ورځ ده او د ننوتلو په ثبتولو ${points} UP ترلاسه کوئ.\nاوسنی سټریک: ${streak} ورځې.`,
    en: (day, points, streak) => `⏰ Your daily check-in reward is ready.\nToday is Day ${day} of your cycle and checking in will award ${points} UP.\nCurrent streak: ${streak} days.`
  },
  dailyReminder: {
    fa: () => `⏰ یادت نره امروز وارد Gramup بشی و پاداش روزانه‌ت رو بگیری!\nاستریکت رو از دست نده — پاداش‌های هفت‌روزه‌ات را کامل کن.`,
    ps: () => `⏰ مه هېروئ چې نن Gramup ته ننوځئ او خپله ورځنۍ ګټه ترلاسه کړئ!\nخپل پرله‌پسې ورځې مه ورکوئ — د اوو ورځو د انعام پړاو بشپړ کړئ.`,
    en: () => `⏰ Don't forget to check in on Gramup today and claim your daily reward!\nKeep your streak alive — complete the seven-day reward cycle.`
  },
  dailyReminderPersonalized: {
    fa: (day, points, streak) => `⏰ یادآوری Daily Check\nامروز روز ${day} چرخه شماست و با ورود امروز ${points} UP دریافت می‌کنید.\nاستریک فعلی شما: ${streak} روز. همین حالا وارد Gramup شوید و پاداش‌تان را بگیرید.`,
    ps: (day, points, streak) => `⏰ د ورځني Check یادونه\nنن ستاسو د دورې ${day} ورځ ده او د ننوتلو سره ${points} UP ترلاسه کوئ.\nستاسو اوسنی سټریک: ${streak} ورځې. همدا اوس Gramup ته ننوځئ او خپله ګټه واخلئ.`,
    en: (day, points, streak) => `⏰ Daily Check reminder\nToday is Day ${day} of your cycle and you can claim ${points} UP by checking in.\nYour current streak: ${streak} days. Open Gramup now and claim your reward.`
  },
  leaderboardReward: {
    fa: (rank, points, week) => `🏆 تبریک! شما رتبه ${rank} لیدربورد هفتگی را کسب کردید.\n\n${points} UP جایزه هفته ${week} به حسابتان اضافه شد.`,
    ps: (rank, points, week) => `🏆 مبارک شه! تاسو د اونیز غوره لیست ${rank} مقام ترلاسه کړ.\n\n${points} UP د ${week} اونۍ جایزه ستاسو حساب ته اضافه شوه.`,
    en: (rank, points, week) => `🏆 Congratulations! You finished #${rank} on the weekly leaderboard.\n\n${points} UP for week ${week} were added to your account.`
  },
  weeklyChallengeStart: {
    fa: () => '🎯 Weekly Challenge شروع شد!\n\nچالش هفتگی جدید آغاز شده است.\nهمین حالا وارد شوید و برای کسب رتبه و جایزه تلاش کنید.',
    ps: () => '🎯 Weekly Challenge پیل شو!\n\nنوی اوونیزه ننګونه پیل شوې ده.\nهمدا اوس داخل شئ او د مقام او پاداش لپاره هڅه وکړئ.',
    en: () => '🎯 Weekly Challenge has started!\n\nA new weekly challenge is now live.\nJoin now and compete for the leaderboard rewards.'
  }
};

function formatKabulDateTime(value, language = 'en') {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const locale = language === 'fa' ? 'fa-AF' : language === 'ps' ? 'ps-AF' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Kabul', dateStyle: 'medium', timeStyle: 'short', hour12: false
  }).format(date);
}

function botText(key, lang, ...args) {
  const set = MESSAGES[key];
  if (!set) return '';
  const fn = set[lang] || set.fa;
  return fn(...args);
}

module.exports = { botText };
