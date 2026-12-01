/* =========================================================
   POINTS REWARDS — PREMIUM TELEGRAM MINI APP
   File: public/js/app.js
   (نیازمند i18n.js — باید قبل از این فایل لود شود)
========================================================= */
"use strict";

/* ================= TELEGRAM WEB APP ================= */
const tg = window.Telegram?.WebApp || null;

// Display-only labels. Internal plan IDs and API routes remain VIP-compatible.
const MINER_DISPLAY_NAMES = Object.freeze({
  0: "Bronze Miner",
  1: "Silver Miner",
  2: "Gold Miner",
  3: "Platinum Miner",
  4: "Emerald Miner",
  5: "Sapphire Miner",
  6: "Ruby Miner",
  7: "Diamond Miner",
  8: "Obsidian Miner",
  9: "Crown Miner",
  10: "Imperial Miner"
});

function minerDisplayName(planNumber) {
  const key = Number(planNumber);
  return MINER_DISPLAY_NAMES[key] || `Miner ${Number.isFinite(key) ? key : ""}`.trim();
}

if (tg) {
  try {
    tg.ready();
    tg.expand();
    if (typeof tg.disableVerticalSwipes === "function") tg.disableVerticalSwipes();
    document.body.classList.add("telegram-mobile");
    if (tg.setHeaderColor) tg.setHeaderColor("#050609");
    if (tg.setBackgroundColor) tg.setBackgroundColor("#050609");
  } catch (error) {
    console.warn("Telegram WebApp initialization failed:", error);
  }
}

/* ================= GLOBAL STATE ================= */
const state = {
  activeTab: "home",
  language: "fa",
  user: null,
  referralMessageConsent: "unset",
  botReminderEnabled: true,
  soundEnabled: true,
  points: 0,
  gramBalance: 0,
  usdtBalance: 0,
  selectedWithdrawAsset: "GRAM",
  selectedDepositAsset: "GRAM",
  chainUsdtBalance: 0,
  rate: 0,
  gramRate: 0.0001,
  streak: 0,
  canCheckIn: false,
  dailyCheckinCycleDay: 1,
  dailyCheckinReward: 5,
  totalCheckins: 0,
  minWithdrawUsdt: 1,
  minWithdrawGram: 0.1,
  nextResetAt: 0,
  referralCode: "",
  shareLink: "",
  referralTelegramId: "",
  referralMiniAppConfigured: false,
  referralLevelRates: [],
  referralStats: null,
  referralTeam: [],
  referralLoading: false,
  referralDataLoaded: false,
  referralCacheUpdatedAt: 0,
  referralError: "",
  referralFilter: "all",
  invitedCount: 0,
  activeInvitedCount: 0,
  referralInitialRewardPoints: 0,
  gateActive: false,
  totalEarnedPoints: 0,
  level: null,
  withdrawalProgress: 0,
  withdrawalRemainingUsdt: 0,
  usdtUsdPrice: 0,
  invited: [],
  referralMinTasks: 2,
  referralTasks: [],
  referralSteps: [],
  referralStepRewardPoints: 10,
  taskSection: "daily",
  tasks: [],
  completions: [],
  tasksServerOffsetMs: 0,
  userDataLoadedAt: 0,
  tasksLoadedAt: 0,
  leaderboard: [],
  myRank: null,
  weeklyLeaderboard: [],
  weeklyMyRank: null,
  weeklyMyPoints: 0,
  weeklyLeaderboardMeta: null,
  weeklyServerOffsetMs: 0,
  vipPlans: [],
  vipSubscriptions: [],
  vip0Claimed: false,
  vipDataLoaded: false,
  vipLoading: false,
  vipError: "",
  vipServerOffsetMs: 0,
  vipMining: null,
  vipMiningLoading: false,
  vipMiningError: "",
  teamBoost: null,
  teamBoostLoading: false,
  teamBoostBusy: false,
  teamBoostError: "",
  mining: null,
  miningLoading: false,
  miningError: "",
  captchaA: 0,
  captchaB: 0,
  initialized: false,
  readModelCacheHydrated: false,
  readModelStale: false,
  readModelProfileConfirmed: false,
  readModelTasksConfirmed: false,
  financialDataConfirmed: false,
  membershipDataConfirmed: false,
  verifiedSessionUserId: ""
};
window.state = state;
const latestPostOpenedTaskIds = new Set();
const latestPostOpenedAt = new Map();
const latestPostOpeningTaskIds = new Set();
let dailyCheckinTimer = null;

// The browser bundle exports an already-created cache instance (the CommonJS
// factory is only for tests). Optional cache failure must never stop boot.
const readModelCache = window.GramupReadModelCache
  && ["read", "write", "activate", "deactivate"].every(method => typeof window.GramupReadModelCache[method] === "function")
  ? window.GramupReadModelCache
  : null;
window.gramupReadModelCache = readModelCache;

function updateReadModelFreshness() {
  state.readModelStale = !(state.readModelProfileConfirmed && state.readModelTasksConfirmed);
  document.body.classList.toggle("read-model-stale", state.readModelStale);
  document.body.dataset.readModelState = state.readModelStale ? "stale" : "fresh";
  const content = document.querySelector("#content");
  if (content) {
    content.dataset.readModelState = state.readModelStale ? "stale" : "fresh";
    content.setAttribute("aria-busy", state.readModelStale ? "true" : "false");
  }
  const protectedSelectors = [
    "#checkinBtn", "#submitWithdraw", "#submitExchange", "#depositVerifyButton", "#startMiningBtn", "#claimMiningBtn", "[data-mining-upgrade]",
    "[data-verify]", "[data-latest-post-open]", "[data-latest-post-check]",
    "[data-upload-screenshot]", "[data-referral-claim]"
  ].join(",");
  document.querySelectorAll(protectedSelectors).forEach(element => {
    if (state.readModelStale || !state.financialDataConfirmed || !state.membershipDataConfirmed) {
      element.disabled = true;
      element.setAttribute("aria-disabled", "true");
      element.dataset.readModelDisabled = "true";
    } else if (element.dataset.readModelDisabled === "true") {
      element.disabled = false;
      element.removeAttribute("aria-disabled");
      delete element.dataset.readModelDisabled;
    }
  });
}

function invalidateReadModelCache() {
  try { readModelCache?.deactivate(); } catch (error) { console.warn("Read-model cache invalidation failed:", error); }
  state.readModelCacheHydrated = false;
  state.readModelProfileConfirmed = false;
  state.readModelTasksConfirmed = false;
  state.financialDataConfirmed = false;
  state.membershipDataConfirmed = false;
  state.verifiedSessionUserId = "";
  state.mining = null;
  state.miningLoading = false;
  state.miningError = "";
  miningStatusPromise = null;
  stopMiningTicker();
  updateReadModelFreshness();
}
window.clearReadModelCacheOnLogout = invalidateReadModelCache;

function readModelActionAllowed() {
  if (!state.readModelStale && state.financialDataConfirmed && state.membershipDataConfirmed) return true;
  toast(t("read_model_refreshing"), "warning");
  updateReadModelFreshness();
  return false;
}
// A stale tasks read-model must not disable a claim for mining points already
// shown by the server-authoritative mining status.
function miningClaimActionAllowed() {
  if (state.financialDataConfirmed && state.membershipDataConfirmed) return true;
  toast(t("read_model_refreshing"), "warning");
  updateReadModelFreshness();
  return false;
}
function guardReadModelAction(event) {
  if (!state.readModelStale && state.financialDataConfirmed && state.membershipDataConfirmed) return;
  const target = event.target?.closest?.(
    "#checkinBtn,#submitWithdraw,#submitExchange,#depositVerifyButton,#startMiningBtn,#claimMiningBtn,[data-mining-upgrade],[data-verify],[data-latest-post-open],[data-latest-post-check],[data-upload-screenshot],[data-referral-claim]"
  );
  if (!target) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  toast(t("read_model_refreshing"), "warning");
}
document.addEventListener("click", guardReadModelAction, true);

/* ================= DOM HELPERS ================= */
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
function findByData(selector, key, value) {
  const expected = String(value ?? "");
  return $$(selector).find(element => element.dataset[key] === expected) || null;
}

/* ================= TELEGRAM INIT DATA ================= */
function getInitData() {
  return tg?.initData || "";
}
function getTelegramUser() {
  return tg?.initDataUnsafe?.user || null;
}

function getReferralStartParam() {
  const initDataStartParam = tg?.initDataUnsafe?.start_param;
  if (typeof initDataStartParam === "string" && initDataStartParam.trim()) return initDataStartParam.trim();
  try {
    const params = new URLSearchParams(window.location.search || "");
    return String(params.get("startapp") || params.get("start_param") || params.get("ref") || params.get("start") || "").trim();
  } catch {
    return "";
  }
}

const REFERRAL_CLIENT_CACHE_TTL_MS = 45 * 1000;
const REFERRAL_CLIENT_CACHE_KEY = "gramup_referral_cache_v1";
const REFERRAL_DEFAULT_BOT_USERNAME = "Gram_up_bot";

function getClientTelegramId() {
  const telegramId = getTelegramUser()?.id || state.user?.telegramId || state.user?.id;
  return String(telegramId || "").trim();
}

function buildInstantReferralLink() {
  const telegramId = getClientTelegramId();
  if (!/^\d{3,32}$/.test(telegramId)) return "";
  return `https://t.me/${REFERRAL_DEFAULT_BOT_USERNAME}?start=${encodeURIComponent(telegramId)}`;
}

function primeReferralLink() {
  const link = buildInstantReferralLink();
  if (!state.shareLink && link) {
    state.shareLink = link;
    state.referralTelegramId = getClientTelegramId();
    state.referralMiniAppConfigured = true;
  }
}

function readReferralClientCache() {
  try {
    const cacheKey = `${REFERRAL_CLIENT_CACHE_KEY}:${getClientTelegramId() || "anonymous"}`;
    const raw = localStorage.getItem(cacheKey);
    const cached = raw ? JSON.parse(raw) : null;
    if (!cached || typeof cached !== "object" || !cached.payload || Date.now() - Number(cached.savedAt) > REFERRAL_CLIENT_CACHE_TTL_MS) return null;
    return cached.payload;
  } catch {
    return null;
  }
}

function writeReferralClientCache(payload) {
  try {
    const cacheKey = `${REFERRAL_CLIENT_CACHE_KEY}:${getClientTelegramId() || "anonymous"}`;
    localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), payload }));
  } catch { /* optional cache */ }
}

/* ================= LOCAL STORAGE / THEME ================= */
const THEME_KEY = "miniAppTheme";
const THEME_PERSIST_KEY = "gramup_theme";

/*
 * Theme registry: add future themes here first. The renderer, persistence,
 * Telegram chrome color and Profile picker all derive from this single list.
 * Palette-specific CSS remains in css/theme-selector.css.
 */
const THEME_REGISTRY = Object.freeze({
  midnight: Object.freeze({ labelKey: "theme_midnight", icon: "🌙", chrome: "#050609", cssTheme: "midnight" }),
  aurora: Object.freeze({ labelKey: "theme_aurora", icon: "🌌", chrome: "#06151b", cssTheme: "aurora" }),
  pearl: Object.freeze({ labelKey: "theme_pearl", icon: "☀️", chrome: "#f8fafc", cssTheme: "light" }),
  silver: Object.freeze({ labelKey: "theme_silver", icon: "◈", chrome: "#d9dfe5", cssTheme: "silver" })
});
const VALID_THEMES = Object.freeze(Object.keys(THEME_REGISTRY));
function getTheme() {
  let saved = "";
  try { saved = localStorage.getItem(THEME_PERSIST_KEY) || localStorage.getItem(THEME_KEY) || ""; }
  catch { return "midnight"; }
  return VALID_THEMES.includes(saved) ? saved : "midnight";
}
function applyTheme(theme) {
  const selected = VALID_THEMES.includes(theme) ? theme : "midnight";
  const definition = THEME_REGISTRY[selected];
  // Keep the existing light selectors compatible with Pearl Light.
  document.documentElement.dataset.theme = definition.cssTheme;
  document.documentElement.dataset.themeName = selected;
  try {
    localStorage.setItem(THEME_PERSIST_KEY, selected);
    localStorage.setItem(THEME_KEY, selected);
  } catch { /* theme selection remains usable when storage is unavailable */ }
  try {
    if (tg && tg.setHeaderColor) tg.setHeaderColor(definition.chrome);
    if (tg && tg.setBackgroundColor) tg.setBackgroundColor(definition.chrome);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", definition.chrome);
  } catch (e) { /* ignore */ }
  updateThemeUI();
}
function selectTheme(theme) {
  if (!VALID_THEMES.includes(theme)) return;
  applyTheme(theme);
  haptic("selection");
  if (state.activeTab === "profile" && profileView === "menu") renderProfile();
}
function toggleTheme() {
  const current = getTheme();
  selectTheme(current === "midnight" ? "pearl" : "midnight");
}
function updateThemeUI() {
  const icon = $("#themeIcon");
  const label = $("#themeLabel");
  const toggle = $("#themeToggle");
  const theme = getTheme();
  const definition = THEME_REGISTRY[theme];
  if (icon) icon.textContent = definition.icon;
  if (label) label.textContent = t(definition.labelKey);
  if (toggle) toggle.setAttribute("aria-checked", theme === "pearl" || theme === "silver" ? "true" : "false");
  // Theme picker UI removed; saved theme preferences remain backward-compatible.
}
applyTheme(getTheme());
window.toggleTheme = toggleTheme;
window.selectTheme = selectTheme;

function isSoundEnabled() {
  try { return localStorage.getItem("gramup_sound") !== "false"; }
  catch { return state.soundEnabled !== false; }
}

function setProfileTheme(mode) {
  selectTheme(mode === "light" ? "pearl" : "midnight");
  renderProfile();
}

async function setBotReminder(enabled) {
  const next = Boolean(enabled);
  const previous = state.botReminderEnabled !== false;
  state.botReminderEnabled = next;
  updateProfileSettingsUI();
  try {
    await api("/api/auth/settings", { method: "PATCH", body: { botReminderEnabled: next } });
    toast(t("profile_settings_saved"), "success");
  } catch (error) {
    state.botReminderEnabled = previous;
    updateProfileSettingsUI();
    toast(translateServerMessage(error.code, error.message), "error");
  }
}

function setSound(enabled) {
  state.soundEnabled = Boolean(enabled);
  try { localStorage.setItem("gramup_sound", String(state.soundEnabled)); } catch { /* optional local preference */ }
  updateProfileSettingsUI();
}

let appAudioContext = null;
function playSound(type = "click") {
  if (!isSoundEnabled()) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    appAudioContext ||= new AudioContextClass();
    if (appAudioContext.state === "suspended") void appAudioContext.resume();
    const osc = appAudioContext.createOscillator();
    const gain = appAudioContext.createGain();
    osc.connect(gain);
    gain.connect(appAudioContext.destination);
    const now = appAudioContext.currentTime;
    const isClaim = type === "claim";
    osc.type = isClaim ? "sine" : "triangle";
    if (isClaim) {
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.09);
    } else {
      osc.frequency.setValueAtTime(600, now);
    }
    const duration = isClaim ? 0.28 : 0.06;
    gain.gain.setValueAtTime(isClaim ? 0.15 : 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.start(now);
    osc.stop(now + duration);
  } catch (error) {
    // Audio is optional; an unsupported or blocked context must never affect the app.
    console.debug("App sound unavailable:", error?.message || error);
  }
}
window.playSound = playSound;
document.addEventListener("click", event => {
  const button = event.target.closest?.("button, [role='button']");
  if (button && !button.disabled) playSound("click");
}, { passive: true });

function updateProfileSettingsUI() {
  const theme = getTheme();
  const active = {
    "profile-theme-dark": theme === "midnight" || theme === "aurora",
    "profile-theme-light": theme === "pearl" || theme === "silver",
    "profile-reminder-on": state.botReminderEnabled !== false,
    "profile-reminder-off": state.botReminderEnabled === false,
    "profile-sound-on": isSoundEnabled(),
    "profile-sound-off": !isSoundEnabled()
  };
  Object.entries(active).forEach(([id, selected]) => {
    const button = document.getElementById(id);
    if (!button) return;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  });
}
window.setProfileTheme = setProfileTheme;
window.setBotReminder = setBotReminder;
window.setSound = setSound;

/* ================= HAPTIC ================= */
function haptic(type = "light") {
  try {
    if (!tg?.HapticFeedback) return;
    if (type === "success") return tg.HapticFeedback.notificationOccurred("success");
    if (type === "error") return tg.HapticFeedback.notificationOccurred("error");
    if (type === "warning") return tg.HapticFeedback.notificationOccurred("warning");
    if (type === "selection") return tg.HapticFeedback.selectionChanged();
    tg.HapticFeedback.impactOccurred(type);
  } catch { /* ignore unsupported haptics */ }
}

/* ================= TOAST ================= */
let toastTimer = null;
function toast(message, type = "normal") {
  const el = $("#toast");
  if (!el) return;
  clearTimeout(toastTimer);
  el.textContent = message;
  el.classList.remove("show", "success", "error", "warning");
  if (type !== "normal") el.classList.add(type);
  requestAnimationFrame(() => el.classList.add("show"));
  toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}

/* ================= SAFE HTML ================= */
function escapeHTML(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/* ================= FORMATTERS ================= */
function formatPoints(value) {
  const amount = Number(value) || 0;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 }).format(Number(amount.toFixed(6)));
}
function formatCompactPoints(value) {
  const amount = Number(value) || 0;
  if (Math.abs(amount) < 10000) return formatPoints(amount);
  const sign = amount < 0 ? "-" : "";
  return `${sign}${Math.floor(Math.abs(amount) / 1000)}K`;
}
function formatNumber(value, decimals = 4) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: decimals }).format(Number(value) || 0);
}
function formatFixed(value, decimals = 3) {
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(value) || 0);
}
function truncateMiddle(str, head = 6, tail = 6) {
  const s = String(str || "");
  if (s.length <= head + tail + 3) return s;
  return `${s.slice(0, head)}…${s.slice(-tail)}`;
}
function getInitials(user) {
  const first = user?.first_name || user?.firstName || "";
  const last = user?.last_name || user?.lastName || "";
  const text = `${first} ${last}`.trim();
  if (!text) return "A";
  return text.split(/\s+/).map(item => item.charAt(0)).join("").slice(0, 2).toUpperCase();
}
function timeAgo(dateString) {
  const date = new Date(dateString);
  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return "•";
  const minutes = Math.floor(diffSeconds / 60);
  if (minutes < 60) return `${formatPoints(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${formatPoints(hours)}h`;
  const days = Math.floor(hours / 24);
  return `${formatPoints(days)}d`;
}
function formatExactDateTime(dateString) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "—";
  const locale = state.language === "en" ? "en-US" : state.language === "ps" ? "ps-AF" : "fa-IR";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  }).format(date);
}
const WALLET_HISTORY_FALLBACKS = {
  fa: {
    wallet_public_history_board_title: "تابلوی پرداخت‌ها",
    wallet_public_history_board_desc: "۵ برداشت اخیر کاربران که روی بلاک‌چین پرداخت شده‌اند. برای مشاهده در Tonviewer روی هر ردیف بزنید.",
    wallet_public_history_live: "زنده",
    wallet_public_history_empty: "هنوز پرداختی ثبت نشده است",
    wallet_view_all_button: "مشاهده صفحه عمومی پرداخت‌ها",
    wallet_proof_channel_button: "کانال عمومی تأیید پرداخت‌ها",
    history_received: "حقوق گرفت",
    transaction_status_on_chain: "تایید شد روی بلاکچین",
    history_time_just_now: "همین حالا",
    history_time_minutes_ago: "{n} دقیقه پیش",
    history_time_hours_ago: "{n} ساعت پیش"
  },
  ps: {
    wallet_public_history_board_title: "د تادیاتو تابلو",
    wallet_public_history_board_desc: "د کاروونکو ۵ وروستي برداشتونه چې په بلاکچین کې تادیه شوي دي. د Tonviewer لیدلو لپاره پر هره کرښه کلیک وکړئ.",
    wallet_public_history_live: "ژوندی",
    wallet_public_history_empty: "تر اوسه هېڅ تادیه نشته.",
    wallet_view_all_button: "د عامه تادیاتو پاڼه وګورئ",
    wallet_proof_channel_button: "د عامه تادیاتو د تایید کانال",
    history_received: "حقونه ترلاسه کړل",
    transaction_status_on_chain: "پر زنځیر تایید شوی",
    history_time_just_now: "همدا اوس",
    history_time_minutes_ago: "{n} دقیقې مخکې",
    history_time_hours_ago: "{n} ساعتونه مخکې"
  },
  en: {
    wallet_public_history_board_title: "Payout Board",
    wallet_public_history_board_desc: "The 5 latest user withdrawals paid on-chain. Tap any row to view it in Tonviewer.",
    wallet_public_history_live: "Live",
    wallet_public_history_empty: "No payments yet.",
    wallet_view_all_button: "View public payments page",
    wallet_proof_channel_button: "Public payment confirmation channel",
    history_received: "Received payout",
    transaction_status_on_chain: "Confirmed on-chain",
    history_time_just_now: "Just now",
    history_time_minutes_ago: "{n} minute(s) ago",
    history_time_hours_ago: "{n} hour(s) ago"
  }
};
function walletHistoryText(key, vars = {}) {
  const translated = t(key, vars);
  const unavailable = t("translation_unavailable");
  let fallback = WALLET_HISTORY_FALLBACKS[state.language]?.[key] || WALLET_HISTORY_FALLBACKS.fa[key] || key;
  Object.keys(vars).forEach(name => { fallback = fallback.replaceAll(`{${name}}`, vars[name]); });
  const isUnavailable = !translated
    || translated === unavailable
    || /translation unavailable|ترجمهٔ? این متن در دسترس نیست|ژباړه شتون نه لري/i.test(String(translated));
  if (!isUnavailable) return translated;
  return fallback;
}
function transactionTimeLabel(dateString) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "—";
  const diffMs = Date.now() - date.getTime();
  const locale = state.language === "en" ? "en-US" : state.language === "ps" ? "ps-AF" : "fa-IR";
  const count = value => new Intl.NumberFormat(locale).format(value);
  if (diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000) {
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return walletHistoryText("history_time_just_now");
    if (minutes < 60) return walletHistoryText("history_time_minutes_ago", { n: count(minutes) });
    return walletHistoryText("history_time_hours_ago", { n: count(Math.floor(minutes / 60)) });
  }
  return formatExactDateTime(dateString);
}

function pad2(n) { return String(n).padStart(2, "0"); }

/* ================= API ================= */
const pendingIdempotencyKeys = new Map();
function getPendingIdempotencyKey(scope) {
  const storageKey = `gramup:idempotency:${scope}`;
  try {
    let key = sessionStorage.getItem(storageKey);
    if (!key) {
      key = crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
    }
    return key;
  } catch {
    let key = pendingIdempotencyKeys.get(scope);
    if (!key) {
      key = crypto.randomUUID();
      pendingIdempotencyKeys.set(scope, key);
    }
    return key;
  }
}
function clearPendingIdempotencyKey(scope) {
  pendingIdempotencyKeys.delete(scope);
  try { sessionStorage.removeItem(`gramup:idempotency:${scope}`); } catch { /* storage may be unavailable */ }
}
function clearDefinitiveIdempotencyFailure(scope, error) {
  if (error?.status >= 400 && error.status < 500 && error.code !== "IDEMPOTENCY_DUPLICATE") {
    clearPendingIdempotencyKey(scope);
  }
}

async function api(url, options = {}) {
  const config = { ...options, headers: { ...(options.headers || {}) } };

  if (config.body && typeof config.body !== "string" && !(typeof FormData !== "undefined" && config.body instanceof FormData)) {
    config.headers["Content-Type"] = "application/json";
    config.body = JSON.stringify(config.body);
  }

  const initData = getInitData();
  if (initData) config.headers['X-Telegram-Init-Data'] = initData;

  // اگر سرور بیش از حد کند شد، درخواست قطع می‌شود تا صفحه برای همیشه خالی نماند.
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  config.signal = controller.signal;

  let response;
  try {
    response = await fetch(url, config);
  } catch (error) {
    const requestError = new Error(error.name === "AbortError" ? t("error_generic") : t("error_generic"));
    requestError.code = error.name === "AbortError" ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR';
    requestError.status = 0;
    throw requestError;
  } finally {
    clearTimeout(timeoutId);
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    // هر endpoint محافظت‌شده اگر عضویت اجباری را رد کند، صفحه‌ی عضویت اجباری باز می‌شود
    // (مثلاً وقتی کاربر وسط استفاده از یک کانال خارج شده باشد)
    if (data?.code === "MEMBERSHIP_REQUIRED" || data?.code === "MEMBERSHIP_UNAVAILABLE") {
      showMembershipGate({
        required: true,
        verified: false,
        unavailable: data.code === "MEMBERSHIP_UNAVAILABLE",
        channels: Array.isArray(data.channels) ? data.channels : []
      });
    }
    const authFailure = response.status === 401 || response.status === 403;
    if (authFailure) invalidateReadModelCache();
    const err = new Error(response.status === 401 ? t('auth_error') : response.status === 403 ? t('auth_forbidden') : (data?.message || t("error_generic")));
    err.code = data?.code || (response.status === 401 ? 'AUTH_REQUIRED' : response.status === 403 ? 'AUTH_FORBIDDEN' : null);
    err.status = response.status;
    err.authFailure = authFailure;
    throw err;
  }
  return data;
}
window.gramupApi = api;

/** Multipart upload helper with header-based Telegram authentication and cancellation timeout. */
async function apiUpload(url, formData) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  const initData = getInitData();
  const headers = initData ? { 'X-Telegram-Init-Data': initData } : {};
  let response;
  try {
    response = await fetch(url, { method: 'POST', body: formData, headers, signal: controller.signal });
  } catch (error) {
    const requestError = new Error(t('error_generic'));
    requestError.code = error.name === 'AbortError' ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR';
    requestError.status = 0;
    throw requestError;
  } finally { clearTimeout(timeoutId); }
  let data = null;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) {
    const err = new Error(response.status === 401 ? t('auth_error') : response.status === 403 ? t('auth_forbidden') : (data?.message || t('error_generic')));
    err.code = data?.code || (response.status === 401 ? 'AUTH_REQUIRED' : response.status === 403 ? 'AUTH_FORBIDDEN' : null);
    err.status = response.status;
    throw err;
  }
  return data;
}
/* ================= LOADING SKELETON ================= */
function showLoading() {
  const content = $("#content");
  if (!content) return;
  content.innerHTML = `
    <div class="loading" style="height:190px;margin-bottom:13px"></div>
    <div class="loading" style="height:95px;margin-bottom:13px"></div>
    <div class="loading" style="height:95px"></div>
  `;
}

/* ================= HEADER + STATIC TEXT ================= */
function upBalanceFromResponse(response, fallback = state.points) {
  const balance = Number(response?.upBalance ?? response?.points);
  return Number.isFinite(balance) ? balance : fallback;
}

function updateHeader() {
  const telegramUser = getTelegramUser();
  const user = state.user || telegramUser || {};
  const firstName = user.first_name || user.firstName || "";

  const avatar = $("#avatar");
  const idLine = $("#userIdLine");
  const upBalance = $("#headerUpBalanceValue");
  const upBalanceWrap = $("#headerUpBalance");

  if (upBalance) upBalance.textContent = formatPoints(state.points);
  if (upBalanceWrap) upBalanceWrap.setAttribute("aria-label", `${t("wallet_points_card_title")}: ${formatPoints(state.points)} UP`);

  if (avatar) {
    avatar.textContent = getInitials(user);
    if (user.photo_url) avatar.innerHTML = `<img src="${escapeHTML(user.photo_url)}" alt="">`;
  }
  const uid = user.id || user.telegramId || "";
  if (idLine) idLine.textContent = uid ? `ID ${uid}` : "";
}

function applyDirection() {
  const isLtr = state.language === "en";
  document.documentElement.dir = isLtr ? "ltr" : "rtl";
  document.documentElement.lang = state.language;
}

function applyStaticTranslations() {
  applyDirection();
  $$("#tabbar [data-tab]").forEach(button => {
    const label = button.querySelector(".tabLabel");
    if (label) label.textContent = t(`nav_${button.dataset.tab}`);
  });

  // متن‌های ثابت داخل index.html (راهنما، قوانین، حریم خصوصی، کپچا، مودال‌ها) با data-i18n ترجمه می‌شوند
  $$("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$("[data-i18n-html]").forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); }); // فقط رشته‌های داخلی خودمان (i18n.js)
  $$("[data-i18n-ph]").forEach(el => { el.setAttribute("placeholder", t(el.dataset.i18nPh)); });
  $$("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
  if (selectedWithdrawalAsset) updateWithdrawalAssetUI();
  const exchangeOverlay = $("#exchangeOverlay");
  if (exchangeOverlay && exchangeOverlay.style.display !== "none") updateExchangePreview();
  renderOnboardingStep();
  updateThemeUI();
  updateHeader();
}

/* ================= NAVIGATION ================= */
let countdownInterval = null;
let navigationListenersInstalled = false;

function setupNavigation() {
  if (navigationListenersInstalled) return;
  $$("#tabbar [data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      const tab = button.dataset.tab;
      if (!tab) return;
      haptic("selection");
      navigate(tab);
    });
  });
  navigationListenersInstalled = true;
  setupReferralTelegramBackButton();
}
function updateNavigation() {
  $$("#tabbar [data-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === state.activeTab);
  });
}
let navigationSequence = 0;
async function navigate(tab) {
  const requestId = ++navigationSequence;
  if (tab !== "profile") profileRenderSequence += 1;
  if (tab === "mine") tab = "vip";
  const validTabs = ["home", "tasks", "vip", "wallet", "profile"];
  if (!validTabs.includes(tab)) tab = "home";
  clearInterval(countdownInterval);
  if (tab !== "vip") stopVipMiningTicker();
  stopMiningTicker();
  state.activeTab = tab;
  syncReferralTelegramBackButton();
  updateNavigation();
  window.scrollTo({ top: 0, behavior: "smooth" });
  await renderCurrentTab(requestId);
  if (requestId !== navigationSequence || state.activeTab !== tab) return;
  syncReferralTelegramBackButton();
}
window.navigate = navigate;


/* ================= MANDATORY CHANNEL MEMBERSHIP GATE =================
   وضعیت عضویت هرگز در کلاینت ذخیره یا باور نمی‌شود؛ هر بار از سرور (که از خود تلگرام
   می‌پرسد) گرفته می‌شود. سرور علاوه بر این، همه‌ی APIهای محافظت‌شده را هم بلاک می‌کند. */
let gateData = null;
let gateBusy = false;
let lastGateCheckAt = 0;

function gateSafeUrl(url) {
  return /^https:\/\/(t|telegram)\.me\//i.test(String(url || "")) ? String(url) : "";
}

function gateOpenLink(url) {
  const safe = gateSafeUrl(url);
  if (!safe) return;
  try {
    if (tg && typeof tg.openTelegramLink === "function") { tg.openTelegramLink(safe); return; }
  } catch (e) { /* fallback below */ }
  window.open(safe, "_blank", "noopener");
}

const GATE_PLANE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.5 4.4 2.9 11.6c-.9.35-.9 1 0 1.3l4.7 1.5 1.8 5.5c.2.6.4.8.9.8s.6-.2.9-.5l2.3-2.2 4.6 3.4c.9.5 1.5.2 1.7-.8L23 5.8c.3-1.2-.4-1.8-1.5-1.4zM8.8 13.5l9.5-6c.4-.3.8-.1.5.2l-7.8 7.1-.3 3.3-1.9-4.6z"/></svg>';

function ensureGateElement() {
  let el = document.getElementById("membershipGate");
  if (!el) {
    el = document.createElement("div");
    el.id = "membershipGate";
    el.className = "gateOverlay";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    document.body.appendChild(el);
  }
  return el;
}

function gateMessage(data) {
  const channels = data.channels || [];
  const anyNotJoined = channels.some(c => c.state === "not_joined");
  const anyError = channels.some(c => c.state === "error");
  if (data.verified) return { type: "ok", text: t("gate_all_ok") };
  if (anyNotJoined) return { type: "warn", text: t("gate_missing") };
  if (data.unavailable || anyError) return { type: "error", text: anyError ? t("gate_config_error") : t("gate_unavailable") };
  return { type: "warn", text: t("gate_missing") };
}

function renderMembershipGate(override) {
  const el = ensureGateElement();
  const data = gateData || { channels: [] };
  const msg = override || gateMessage(data);
  const channels = data.channels || [];

  const cards = channels.map((c, i) => {
    const joined = c.state === "joined";
    const errored = c.state === "error";
    const pill = joined
      ? `<span class="gatePill gateOk">✓ ${t("gate_joined")}</span>`
      : errored
        ? `<span class="gatePill gateWarnPill">! ${t("gate_error")}</span>`
        : `<span class="gatePill gateBad">✕ ${t("gate_not_joined")}</span>`;
    const handle = c.username ? `@${escapeHTML(c.username)}` : "";
    const canJoin = !joined && gateSafeUrl(c.url);
    return `
      <div class="gateCard">
        <div class="gateCardTop">
          <div class="gateChIcon">${GATE_PLANE}</div>
          <div class="gateChInfo">
            <div class="gateChName">${escapeHTML(c.name)}</div>
            ${handle ? `<div class="gateChUser">${handle}</div>` : ""}
          </div>
          ${pill}
        </div>
        ${canJoin ? `<button type="button" class="gateJoinBtn" data-join="${i}">${GATE_PLANE}<span>${t("gate_join")}</span></button>` : ""}
      </div>`;
  }).join("");

  el.innerHTML = `
    <div class="gateInner">
      <div class="gateBrand">
        <img src="img/gramup-logo-cube-transparent.png" alt="Gramup">
        <div class="brandName">Gram<span>up</span></div>
      </div>
      <div class="gateHero">${GATE_PLANE}</div>
      <h1 class="gateTitle">${t("gate_title")}</h1>
      <p class="gateDesc">${t("gate_desc")}</p>
      <div class="gateList">${cards}</div>
      <div id="gateMsg" class="gateMsg gate-${msg.type}" role="status">${escapeHTML(msg.text)}</div>
      <button type="button" id="gateCheckBtn" class="gateCheckBtn">${gateBusy ? t("gate_checking") : (data.fetchFailed || data.unavailable ? t("gate_retry") : t("gate_check"))}</button>
    </div>`;

  el.querySelectorAll("[data-join]").forEach(btn => {
    btn.addEventListener("click", () => {
      haptic("selection");
      const channel = channels[Number(btn.dataset.join)];
      if (channel) gateOpenLink(channel.url); // فقط لینک را باز می‌کند؛ عضو حساب نمی‌شود
    });
  });
  const check = el.querySelector("#gateCheckBtn");
  if (check) {
    check.disabled = gateBusy;
    check.addEventListener("click", gateCheck);
  }
}

function showMembershipGate(data) {
  gateData = data;
  state.gateActive = true;
  document.body.classList.add("is-gated");
  try { if (tg && tg.BackButton && tg.BackButton.hide) tg.BackButton.hide(); } catch (e) { /* ignore */ }
  renderMembershipGate();
}

function hideMembershipGate() {
  state.gateActive = false;
  gateData = null;
  document.body.classList.remove("is-gated");
  const el = document.getElementById("membershipGate");
  if (el) el.remove();
}

function fetchMembership(fresh) {
  return fresh
    ? api("/api/required-channels/check-membership", { method: "POST", body: {} })
    : api("/api/required-channels");
}

/** true = اجازه‌ی ورود؛ false = صفحه‌ی عضویت اجباری نمایش داده شد */
async function enforceMembership() {
  lastGateCheckAt = Date.now();
  try {
    const data = await fetchMembership(false);
    if (data.verified) {
      state.membershipDataConfirmed = true;
      updateReadModelFreshness();
      if (state.gateActive) hideMembershipGate();
      return true;
    }
    state.membershipDataConfirmed = false;
    updateReadModelFreshness();
    showMembershipGate(data);
    return false;
  } catch (error) {
    // اگر نتوانستیم عضویت را بررسی کنیم، اجازه‌ی ورود نمی‌دهیم
    state.membershipDataConfirmed = false;
    updateReadModelFreshness();
    if (!state.gateActive) {
      showMembershipGate({ required: true, verified: false, unavailable: true, fetchFailed: true, channels: [] });
    }
    return false;
  }
}

async function gateCheck() {
  if (gateBusy) return;
  gateBusy = true;
  const btn = document.getElementById("gateCheckBtn");
  if (btn) { btn.disabled = true; btn.textContent = t("gate_checking"); }
  haptic("selection");

  try {
    const data = await fetchMembership(true);
    gateData = data;
    if (data.verified) {
      gateBusy = false;
      renderMembershipGate({ type: "ok", text: t("gate_all_ok") });
      const done = document.getElementById("gateCheckBtn");
      if (done) done.disabled = true;
      haptic("success");
      await new Promise(resolve => setTimeout(resolve, 700));
      hideMembershipGate();
      state.initialized = true;
      await navigate(state.activeTab || "home");
      return;
    }
    gateBusy = false;
    renderMembershipGate();
  } catch (error) {
    gateBusy = false;
    gateData = { ...(gateData || {}), channels: (gateData && gateData.channels) || [], unavailable: true, verified: false, fetchFailed: !(gateData && gateData.channels && gateData.channels.length) };
    renderMembershipGate({ type: "error", text: t("gate_unavailable") });
  } finally {
    gateBusy = false;
  }
}

// کاربر وقتی به برنامه برمی‌گردد (مثلاً بعد از رفتن به کانال یا بازگشت از پس‌زمینه) دوباره بررسی می‌شود
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !state.initialized || state.gateActive) return;
  if (Date.now() - lastGateCheckAt < 15000) return;
  enforceMembership();
  void refreshUserDataOnReturn();
});

/* ================= TERMS ================= */
function termsAccepted() {
  return localStorage.getItem("termsAccepted") === "1";
}
function showTerms() {
  const overlay = $("#termsOverlay");
  if (overlay) overlay.style.display = "flex";
}
function hideTerms() {
  const overlay = $("#termsOverlay");
  if (overlay) overlay.style.display = "none";
  localStorage.setItem("termsAccepted", "1");
  maybeShowOnboarding();
}
window.hideTerms = hideTerms;
window.showTerms = showTerms;

/* ================= PRIVACY POLICY ================= */
function showPrivacy() {
  const overlay = $("#privacyOverlay");
  if (overlay) overlay.style.display = "flex";
}
function hidePrivacy() {
  const overlay = $("#privacyOverlay");
  if (overlay) overlay.style.display = "none";
}
window.showPrivacy = showPrivacy;
window.hidePrivacy = hidePrivacy;

/* ================= ONBOARDING ================= */
const ONBOARDING_STEP_COUNT = 3;
let onboardingStep = 0;

function onboardingSeen() {
  const userId = state.user?.telegramId || state.user?.id || getTelegramUser()?.id;
  const key = userId ? `onboardingSeen:${String(userId)}` : "onboardingSeen";
  return localStorage.getItem(key) === "1";
}

function maybeShowOnboarding() {
  if (onboardingSeen()) return;
  onboardingStep = 0;
  const overlay = $("#onboardingOverlay");
  if (overlay) overlay.style.display = "flex";
  renderOnboardingStep();
}

function renderOnboardingStep() {
  for (let i = 0; i < ONBOARDING_STEP_COUNT; i++) {
    const step = $(`#onboardingStep${i}`);
    const dot = $(`#onboardingDot${i}`);
    if (step) step.style.display = i === onboardingStep ? "block" : "none";
    if (dot) dot.classList.toggle("active", i === onboardingStep);
  }
  const nextBtn = $("#onboardingNextBtn");
  if (nextBtn) nextBtn.textContent = onboardingStep === ONBOARDING_STEP_COUNT - 1 ? t("ob_start") : t("ob_next");
}

function onboardingNext() {
  if (onboardingStep >= ONBOARDING_STEP_COUNT - 1) {
    finishOnboarding();
    return;
  }
  onboardingStep += 1;
  renderOnboardingStep();
}
window.onboardingNext = onboardingNext;

function finishOnboarding() {
  const overlay = $("#onboardingOverlay");
  if (overlay) overlay.style.display = "none";
  const userId = state.user?.telegramId || state.user?.id || getTelegramUser()?.id;
  const key = userId ? `onboardingSeen:${String(userId)}` : "onboardingSeen";
  localStorage.setItem(key, "1");
}

function skipOnboarding() {
  finishOnboarding();
}
window.skipOnboarding = skipOnboarding;
window.showOnboarding = () => {
  onboardingStep = 0;
  const overlay = $("#onboardingOverlay");
  if (overlay) overlay.style.display = "flex";
  renderOnboardingStep();
};

/* ================= CAPTCHA ================= */
function captchaPassed() {
  return localStorage.getItem("captchaPassed") === "1";
}
function createCaptcha() {
  state.captchaA = Math.floor(Math.random() * 8) + 2;
  state.captchaB = Math.floor(Math.random() * 8) + 1;
  const question = $("#captchaQuestion");
  const answer = $("#captchaAnswer");
  const error = $("#captchaError");
  if (question) question.textContent = `${state.captchaA} + ${state.captchaB} = ?`;
  if (answer) { answer.value = ""; answer.focus(); }
  if (error) error.textContent = "";
}
function showCaptcha() {
  const overlay = $("#captchaOverlay");
  if (!overlay) return;
  createCaptcha();
  overlay.style.display = "flex";
}
function hideCaptcha() {
  const overlay = $("#captchaOverlay");
  if (overlay) overlay.style.display = "none";
}
async function submitCaptcha() {
  const answer = $("#captchaAnswer");
  const error = $("#captchaError");
  if (!answer) return;
  const value = Number(answer.value);

  if (value !== state.captchaA + state.captchaB) {
    haptic("error");
    createCaptcha(); // سوال جدید می‌سازد و پیام خطا را پاک می‌کند؛ پس پیام باید بعد از آن نوشته شود
    if (error) error.textContent = t("captcha_wrong");
    return;
  }

  localStorage.setItem("captchaPassed", "1");
  hideCaptcha();
  haptic("success");
  await boot();
}
window.submitCaptcha = submitCaptcha;

/* ================= LANGUAGE ================= */
function showLanguageOverlay() {
  const overlay = $("#languageOverlay");
  if (overlay) overlay.style.display = "flex";
}
window.showLanguageOverlay = showLanguageOverlay;

function hideLanguageOverlay() {
  const overlay = $("#languageOverlay");
  if (overlay) overlay.style.display = "none";
}
window.hideLanguageOverlay = hideLanguageOverlay;

let languageSelectionSequence = 0;
let languageSelectionQueue = Promise.resolve();
async function selectLanguage(lang) {
  if (!["fa", "ps", "en"].includes(lang)) return;
  if (lang === state.language) { hideLanguageOverlay(); return; }
  const selectionId = ++languageSelectionSequence;

  const saveRequest = languageSelectionQueue.catch(() => {}).then(() =>
    api("/api/auth/language", { method: "PATCH", body: { language: lang } })
  );
  languageSelectionQueue = saveRequest.catch(() => {});
  try {
    await saveRequest;
  } catch (error) {
    console.warn("Failed to persist language:", error);
  }
  if (selectionId !== languageSelectionSequence) return;

  state.language = lang;
  localStorage.setItem("appLanguage", lang);
  hideLanguageOverlay();
  applyStaticTranslations();
  await renderCurrentTab();
}
window.selectLanguage = selectLanguage;

function showReferralMessageConsent(required = false) {
  const overlay = $("#referralMessageConsentOverlay");
  if (!overlay) return;
  overlay.dataset.required = required ? "true" : "false";
  const closeButton = $("#referralMessageConsentClose");
  if (closeButton) closeButton.style.display = required ? "none" : "";
  const status = $("#referralMessageConsentStatus");
  const stateKey = ["granted", "denied", "unset"].includes(state.referralMessageConsent)
    ? `referral_message_consent_${state.referralMessageConsent}` : "referral_message_consent_unset";
  if (status) status.textContent = t("referral_message_consent_status", { status: t(stateKey) });
  const feedback = $("#referralMessageConsentFeedback");
  if (feedback) feedback.textContent = "";
  overlay.style.display = "flex";
}
window.showReferralMessageConsent = showReferralMessageConsent;

function closeReferralMessageConsent() {
  const overlay = $("#referralMessageConsentOverlay");
  if (overlay?.dataset.required === "true") return;
  if (overlay) overlay.style.display = "none";
}
window.closeReferralMessageConsent = closeReferralMessageConsent;

async function setReferralMessageConsent(consent) {
  if (!["granted", "denied"].includes(consent)) return;
  const buttons = $$("#referralMessageConsentOverlay .referralConsentActions button");
  buttons.forEach(button => { button.disabled = true; });
  try {
    const data = await api("/api/auth/referral-message-consent", {
      method: "PATCH",
      body: { consent }
    });
    state.referralMessageConsent = data.consent;
    const overlay = $("#referralMessageConsentOverlay");
    if (overlay) overlay.style.display = "none";
  } catch (error) {
    const feedback = $("#referralMessageConsentFeedback");
    if (feedback) feedback.textContent = t("referral_message_consent_error");
  } finally {
    buttons.forEach(button => { button.disabled = false; });
  }
}
window.setReferralMessageConsent = setReferralMessageConsent;

/* ================= DATA LOADERS ================= */
function applyCachedReadModel(entry) {
  if (!entry || !state.verifiedSessionUserId || entry.userId !== state.verifiedSessionUserId) return false;
  const profile = entry.profile || {};
  state.points = Number(profile.upBalance ?? profile.points) || 0;
    state.usdtBalance = Number(profile.usdtBalance) || 0;
    state.gramBalance = Number(profile.gramBalance ?? profile.balances?.GRAM) || 0;
  state.rate = Number(profile.rate) || 0;
  state.gramRate = Number(profile.gramRate ?? profile.rates?.upToGram) || 0.0001;
  state.streak = Number(profile.streak) || 0;
  state.canCheckIn = Boolean(profile.canCheckIn);
  state.dailyCheckinCycleDay = Math.min(7, Math.max(1, Number(profile.dailyCheckinCycleDay) || 1));
  state.dailyCheckinReward = Number(profile.dailyCheckinReward) || DAILY_CHECKIN_REWARDS[state.dailyCheckinCycleDay - 1];
  state.totalCheckins = Number(profile.totalCheckins) || 0;
  const cachedMinWithdrawUsdt = Number(profile.minWithdrawUsdt);
  const cachedMinWithdrawGram = Number(profile.minWithdrawGram);
  state.minWithdrawUsdt = Number.isFinite(cachedMinWithdrawUsdt) && cachedMinWithdrawUsdt >= 0 ? cachedMinWithdrawUsdt : 1;
  state.minWithdrawGram = Number.isFinite(cachedMinWithdrawGram) && cachedMinWithdrawGram >= 0 ? cachedMinWithdrawGram : 0.1;
  state.nextResetAt = Number(profile.nextResetAt) || 0;
  state.totalEarnedPoints = Number(profile.totalEarnedPoints) || 0;
  state.level = profile.level || null;
  state.withdrawalProgress = Number(profile.withdrawalProgress) || 0;
  state.withdrawalRemainingUsdt = Number(profile.withdrawalRemainingUsdt) || 0;
  state.usdtUsdPrice = Number(profile.usdtUsdPrice) || 0;
  if (profile.firstName) state.user = { ...(state.user || {}), first_name: profile.firstName };
  const tasks = entry.tasks || {};
  state.tasks = Array.isArray(tasks.tasks) ? tasks.tasks : [];
  state.completions = Array.isArray(tasks.completions) ? tasks.completions : [];
  latestPostOpenedTaskIds.clear();
  latestPostOpenedAt.clear();
  (Array.isArray(tasks.latestPostStates) ? tasks.latestPostStates : []).forEach(item => {
    if (item?.task && item.openedAt) {
      latestPostOpenedTaskIds.add(String(item.task));
      const openedAt = new Date(item.openedAt).getTime();
      if (Number.isFinite(openedAt)) latestPostOpenedAt.set(String(item.task), openedAt);
    }
  });
  const serverNow = Number(tasks.serverNow);
  state.tasksServerOffsetMs = Number.isFinite(serverNow) && serverNow > 0 ? serverNow - Date.now() : 0;
  state.readModelCacheHydrated = true;
  state.readModelStale = true;
  state.readModelProfileConfirmed = false;
  state.readModelTasksConfirmed = false;
  state.financialDataConfirmed = false;
  updateHeader();
  updateReadModelFreshness();
  return true;
}

function persistReadModelCache() {
  if (!readModelCache || !state.verifiedSessionUserId) return;
  readModelCache.write(state.verifiedSessionUserId, {
    profile: {
      upBalance: state.points, points: state.points, gramBalance: state.gramBalance, usdtBalance: state.usdtBalance, rate: state.rate, gramRate: state.gramRate, streak: state.streak,
      canCheckIn: state.canCheckIn, dailyCheckinCycleDay: state.dailyCheckinCycleDay,
      dailyCheckinReward: state.dailyCheckinReward, totalCheckins: state.totalCheckins,
      minWithdrawUsdt: state.minWithdrawUsdt, minWithdrawGram: state.minWithdrawGram,
      nextResetAt: state.nextResetAt, totalEarnedPoints: state.totalEarnedPoints, level: state.level,
      withdrawalProgress: state.withdrawalProgress, withdrawalRemainingUsdt: state.withdrawalRemainingUsdt,
      usdtUsdPrice: state.usdtUsdPrice, firstName: state.user?.first_name || ""
    },
    tasks: {
      tasks: state.tasks, completions: state.completions,
      latestPostStates: Array.from(latestPostOpenedTaskIds).map(task => ({ task, openedAt: new Date(latestPostOpenedAt.get(task) || Date.now()).toISOString() })),
      serverNow: Date.now() + Number(state.tasksServerOffsetMs || 0)
    }
  });
}

async function hydrateReadModelAfterAuth() {
  const userId = String(state.user?.telegramId || state.user?.id || "").trim();
  if (!readModelCache || !userId) return false;
  if (state.verifiedSessionUserId && state.verifiedSessionUserId !== userId) invalidateReadModelCache();
  state.verifiedSessionUserId = userId;
  readModelCache.activate(userId);
  const entry = readModelCache.read(userId);
  return applyCachedReadModel(entry);
}

let readModelRefreshPromise = null;
async function refreshReadModelInBackground() {
  if (!state.verifiedSessionUserId || readModelRefreshPromise) return readModelRefreshPromise;
  readModelRefreshPromise = Promise.all([
    loadUserData({ force: true }),
    loadTasks({ force: true })
  ]).then(() => {
    persistReadModelCache();
    updateReadModelFreshness();
    rerenderActiveUserDataView();
  }).catch(error => {
    console.warn("Background read-model refresh failed:", error);
    updateReadModelFreshness();
  }).finally(() => { readModelRefreshPromise = null; });
  return readModelRefreshPromise;
}
window.refreshReadModelInBackground = refreshReadModelInBackground;

async function bootstrapAuth() {
  const ref = getReferralStartParam();
  const url = ref ? `/api/auth/me?ref=${encodeURIComponent(ref)}` : "/api/auth/me";

  try {
    const data = await api(url);
    const authUpBalance = Number(data?.upBalance ?? data?.points);
    if (Number.isFinite(authUpBalance)) state.points = authUpBalance;
    if (data?.usdtBalance != null && Number.isFinite(Number(data.usdtBalance))) state.usdtBalance = Number(data.usdtBalance);
    if (data?.gramBalance != null && Number.isFinite(Number(data.gramBalance))) state.gramBalance = Number(data.gramBalance);
    state.language = localStorage.getItem("appLanguage") || data.language || "fa";
    state.referralMessageConsent = ["granted", "denied", "unset"].includes(data.referralMessageConsent)
      ? data.referralMessageConsent : "unset";
    state.botReminderEnabled = data.botReminderEnabled !== false;
    state.soundEnabled = isSoundEnabled();
    state.user = { ...(state.user || {}), id: data.telegramId, telegramId: data.telegramId };
    if (data.firstName) state.user.first_name = data.firstName;
    if (!data.telegramId) throw Object.assign(new Error("Verified identity missing"), { authFailure: true, status: 401 });
    await hydrateReadModelAfterAuth();
  } catch (error) {
    console.warn("Bootstrap auth failed:", error);
    if (error?.authFailure || error?.status === 401 || error?.status === 403) invalidateReadModelCache();
    state.language = localStorage.getItem("appLanguage") || "fa";
  }
}

const CLIENT_DATA_TTL_MS = 15000;
let userDataRequestSequence = 0;
async function loadUserData({ force = false } = {}) {
  const requestId = ++userDataRequestSequence;
  if (!force && !state.readModelStale && state.userDataLoadedAt && Date.now() - state.userDataLoadedAt < CLIENT_DATA_TTL_MS) return;
  const data = await api("/api/points/me");
  if (requestId !== userDataRequestSequence) return;
  state.points = Number(data?.upBalance ?? data?.points) || 0;
  state.usdtBalance = Number(data?.usdtBalance) || 0;
  state.gramBalance = Number(data?.gramBalance ?? data?.balances?.GRAM) || 0;
  state.rate = Number(data?.rate) || 0;
  state.gramRate = Number(data?.gramRate ?? data?.rates?.upToGram) || 0.0001;
  state.streak = Number(data?.streak) || 0;
  state.canCheckIn = Boolean(data?.canCheckIn);
  state.dailyCheckinCycleDay = Math.min(7, Math.max(1, Number(data?.dailyCheckinCycleDay) || 1));
  state.dailyCheckinReward = Number(data?.dailyCheckinReward) || DAILY_CHECKIN_REWARDS[state.dailyCheckinCycleDay - 1];
  state.totalCheckins = Number(data?.totalCheckins) || 0;
  const minWithdrawUsdt = Number(data?.minWithdrawUsdt);
  const minWithdrawGram = Number(data?.minWithdrawGram);
  state.minWithdrawUsdt = Number.isFinite(minWithdrawUsdt) && minWithdrawUsdt >= 0 ? minWithdrawUsdt : 1;
  state.minWithdrawGram = Number.isFinite(minWithdrawGram) && minWithdrawGram >= 0 ? minWithdrawGram : 0.1;
  state.nextResetAt = Number(data?.nextResetAt) || 0;
  state.totalEarnedPoints = Number(data?.totalEarnedPoints) || 0;
  state.level = data?.level || null;
  state.withdrawalProgress = Number(data?.withdrawalProgress) || 0;
  state.withdrawalRemainingUsdt = Number(data?.withdrawalRemainingUsdt) || 0;
  state.usdtUsdPrice = Number(data?.usdtUsdPrice) || 0;
  state.userDataLoadedAt = Date.now();
  state.readModelProfileConfirmed = true;
  state.financialDataConfirmed = true;
  updateReadModelFreshness();
  if (data?.firstName) state.user = { ...(state.user || {}), first_name: data.firstName };
  persistReadModelCache();
  updateHeader();
}

function rerenderActiveUserDataView() {
  if (state.activeTab === "home") renderHome();
  else if (state.activeTab === "tasks") renderTasks();
  else if (state.activeTab === "wallet") renderWallet();
  else if (state.activeTab === "vip") {
    const content = $("#content");
    if (content) content.innerHTML = renderProfileVip();
    startVipCountdown();
    startVipMiningTicker();
    void loadVipMiningStatus({ force: true }).then(tickVipMiningConsole);
  } else if (state.activeTab === "profile") {
    void renderProfile();
  }
}

let lastUserDataReturnRefreshAt = 0;
let userDataReturnRefreshPromise = null;
async function refreshUserDataOnReturn() {
  if (document.visibilityState !== "visible" || !state.initialized || state.gateActive) return;
  const now = Date.now();
  if (now - lastUserDataReturnRefreshAt < CLIENT_DATA_TTL_MS) return;
  if (userDataReturnRefreshPromise) return userDataReturnRefreshPromise;
  lastUserDataReturnRefreshAt = now;
  userDataReturnRefreshPromise = (async () => {
    try {
      await loadUserData({ force: true });
      if (state.activeTab === "vip" || (state.activeTab === "profile" && profileView === "vip")) {
        await loadVipMiningStatus({ force: true });
      }
      rerenderActiveUserDataView();
    } catch (error) {
      // This is a read-only return refresh; keep the current view on network failure.
      console.warn("User data refresh on return failed:", error);
    } finally {
      userDataReturnRefreshPromise = null;
    }
  })();
  return userDataReturnRefreshPromise;
}
window.refreshUserDataOnReturn = refreshUserDataOnReturn;
window.addEventListener("focus", () => { void refreshUserDataOnReturn(); });
window.addEventListener("pageshow", () => { void refreshUserDataOnReturn(); });

let referralDataRequestSequence = 0;
function applyReferralPayload(data) {
  state.referralCode = data?.referralCode || state.referralCode || "";
  state.shareLink = data?.shareLink || state.shareLink || buildInstantReferralLink();
  state.referralTelegramId = getClientTelegramId();
  state.referralMiniAppConfigured = Boolean(data?.miniAppConfigured || state.shareLink);
  state.referralLevelRates = Array.isArray(data?.referralLevelRates) ? data.referralLevelRates.map(Number).filter(Number.isFinite) : [];
  state.referralStats = data?.referralStats && typeof data.referralStats === "object" ? data.referralStats : null;
  state.referralHistory = Array.isArray(data?.referralHistory) ? data.referralHistory : [];
  state.referralNetworkLevels = Array.isArray(data?.networkLevels) ? data.networkLevels : [];
  state.referralTeam = Array.isArray(data?.team) ? data.team : [];
  state.invitedCount = Number(data?.invitedCount) || 0;
  state.activeInvitedCount = Number(data?.activeInvitedCount) || 0;
  state.invited = Array.isArray(data?.invited) ? data.invited : [];
  state.referralMinTasks = Number(data?.referralMinTasks) || 2;
  state.referralInitialRewardPoints = Number(data?.referralInitialRewardPoints ?? data?.referralBonusPoints) || 0;
  state.referralTasks = Array.isArray(data?.referralTasks) ? data.referralTasks : [];
  state.referralSteps = Array.isArray(data?.referralSteps) ? data.referralSteps : [];
  state.referralStepRewardPoints = Number(data?.referralStepRewardPoints) || 10;
  state.referralDataLoaded = true;
}

async function loadReferralData({ force = false } = {}) {
  const requestId = ++referralDataRequestSequence;
  primeReferralLink();
  const cached = !force ? readReferralClientCache() : null;
  if (cached) {
    applyReferralPayload(cached);
    state.referralCacheUpdatedAt = Date.now();
  }
  if (!force && state.referralDataLoaded && cached) {
    state.referralLoading = false;
    if (state.activeTab === "profile" && profileView === "referral") renderProfile();
    return;
  }
  state.referralLoading = false;
  state.referralError = "";
  if (state.activeTab === "profile" && profileView === "referral") renderProfile();
  try {
    const data = await api("/api/referral/me");
    if (requestId !== referralDataRequestSequence) return;
    applyReferralPayload(data);
    state.referralCacheUpdatedAt = Date.now();
    writeReferralClientCache(data);
  } catch (error) {
    console.warn("Referral data failed:", error);
    if (requestId !== referralDataRequestSequence) return;
    if (!state.referralDataLoaded) state.referralError = error?.message || t("referral_load_error");
  } finally {
    if (requestId !== referralDataRequestSequence) return;
    state.referralLoading = false;
    if (state.activeTab === "profile" && profileView === "referral") renderProfile();
    else if (state.activeTab === "home") renderHome();
    else if (state.activeTab === "tasks") renderTasks();
  }
}

async function claimReferralTask(taskId) {
  if (!readModelActionAllowed()) return;
  const task = state.referralTasks.find(item => item.id === taskId);
  if (!task || task.status !== "claimable") return;

  const button = findByData("[data-referral-claim]", "referralClaim", taskId);
  if (button) {
    button.disabled = true;
    button.textContent = t("referral_claiming");
  }

  try {
    const data = await api("/api/referral/claim", { method: "POST", body: { taskId } });
    state.points = upBalanceFromResponse(data);
    updateHeader();
    state.invitedCount = Number(data?.invitedCount) || state.invitedCount;
    state.activeInvitedCount = Number(data?.activeInvitedCount) || state.activeInvitedCount;
    state.referralTasks = Array.isArray(data?.referralTasks) ? data.referralTasks : state.referralTasks;
    await loadReferralData({ force: true });
    haptic("success");
    toast(t("referral_claim_success", { n: formatPoints(task.rewardPoints) }), "success");
    if (state.activeTab === "tasks") renderTasks();
    else renderProfile();
  } catch (error) {
    if (button) {
      button.disabled = false;
      button.textContent = t("referral_claim_button");
    }
    haptic("error");
    toast(error.message || t("error_generic"), "error");
  }
}
window.claimReferralTask = claimReferralTask;

async function claimReferralStepReward(relationshipId, step) {
  if (!readModelActionAllowed()) return;
  try {
    const data = await api('/api/referral/claim', { method: 'POST', body: { relationshipId, step } });
    state.points = upBalanceFromResponse(data);
    updateHeader();
    await loadReferralData({ force: true });
    haptic('success');
    toast(t('referral_claim_success', { n: formatPoints(data.rewardPoints || 10) }), 'success');
  } catch (error) {
    haptic('error');
    toast(error.message || t('error_generic'), 'error');
  }
}
window.claimReferralStepReward = claimReferralStepReward;

function setTaskSection(section) {
  const next = ["daily", "vip", "invite"].includes(String(section)) ? String(section) : "daily";
  state.taskSection = next;
  if (next === "invite" && !state.referralDataLoaded && !state.referralLoading) void loadReferralData();
  renderTasks();
}
window.setTaskSection = setTaskSection;


let tasksRequestSequence = 0;
let tasksLoadError = null;
async function loadTasks({ force = false } = {}) {
  const requestId = ++tasksRequestSequence;
  if (!force && !state.readModelStale && state.tasksLoadedAt && Date.now() - state.tasksLoadedAt < CLIENT_DATA_TTL_MS) return state.tasks;
  try {
    const data = await api("/api/tasks");
    if (requestId !== tasksRequestSequence) return state.tasks;
    tasksLoadError = null;
    state.tasks = Array.isArray(data?.tasks) ? data.tasks : [];
    state.completions = Array.isArray(data?.completions) ? data.completions : [];
    latestPostOpenedTaskIds.clear();
    latestPostOpenedAt.clear();
    (Array.isArray(data?.latestPostStates) ? data.latestPostStates : []).forEach(item => {
      if (item?.task && item.openedAt) { latestPostOpenedTaskIds.add(String(item.task)); latestPostOpenedAt.set(String(item.task), Date.parse(item.openedAt)); }
    });
    const serverNow = Number(data?.serverNow);
    state.tasksServerOffsetMs = Number.isFinite(serverNow) ? serverNow - Date.now() : 0;
    state.tasksLoadedAt = Date.now();
    state.readModelTasksConfirmed = true;
    updateReadModelFreshness();
    persistReadModelCache();
    return state.tasks;
  } catch (error) {
    console.warn("Tasks failed:", error);
    if (requestId === tasksRequestSequence) tasksLoadError = error;
    return state.tasks;
  }
}

/* ================= TRANSACTION HISTORY (LEDGER) ================= */
let historyList = [];
let historyHasMore = false;
let historyLoaded = false;
let historyLoading = false;
let historyCursor = "";
let historyLoadError = null;
let historyRequestSequence = 0;

const LEDGER_TYPE_UI = {
  task: { icon: "✅" },
  checkin: { icon: "📅" },
  spin: { icon: "🎡" },
  referral_bonus: { icon: "👥" },
  referral_initial: { icon: "🎁" },
  referral_commission: { icon: "💸" },
  leaderboard_reward: { icon: "🏆" },
  exchange_out: { icon: "⇄" },
  exchange_in: { icon: "⇄" },
  withdraw: { icon: "➤" },
  deposit: { icon: "💎" },
  vip_purchase: { icon: "💎" },
  vip_daily_reward: { icon: "🎁" },
  vip_principal_return: { icon: "↩️" },
  admin_adjust: { icon: "🛠️" }
};

async function loadHistory(reset = true) {
  if (historyLoading && !reset) return false;
  const requestId = ++historyRequestSequence;
  historyLoading = true;
  historyLoadError = null;
  const cursor = reset ? "" : historyCursor;
  try {
    const suffix = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
    const data = await api(`/api/points/history?limit=30${suffix}`);
    if (requestId !== historyRequestSequence) return false;
    const items = Array.isArray(data?.history) ? data.history : [];
    historyList = reset ? items : historyList.concat(items);
    historyHasMore = Boolean(data?.hasMore);
    historyCursor = String(data?.nextCursor || "");
    historyLoaded = true;
    historyLoadError = null;
    return true;
  } catch (error) {
    console.warn("History failed:", error);
    if (requestId === historyRequestSequence) historyLoadError = error;
    return false;
  } finally {
    if (requestId === historyRequestSequence) historyLoading = false;
  }
}

async function loadMoreHistory() {
  const btn = $("#historyLoadMoreBtn");
  if (btn) { btn.disabled = true; btn.textContent = t("history_loading"); }
  await loadHistory(false);
  renderProfile();
}
window.loadMoreHistory = loadMoreHistory;
async function retryHistory() {
  await loadHistory(true);
  await renderProfile();
}
window.retryHistory = retryHistory;

let leaderboardLoadError = null;
let leaderboardRequestSequence = 0;
async function loadLeaderboard() {
  const requestId = ++leaderboardRequestSequence;
  try {
    const data = await api("/api/leaderboard/top");
    if (requestId !== leaderboardRequestSequence) return state.leaderboard;
    if (!Array.isArray(data?.top)) throw new Error("Invalid leaderboard response");
    leaderboardLoadError = null;
    state.leaderboard = Array.isArray(data?.top) ? data.top : [];
    state.myRank = data?.myRank ?? null;
    return state.leaderboard;
  } catch (error) {
    console.warn("Leaderboard failed:", error);
    if (requestId === leaderboardRequestSequence) leaderboardLoadError = error;
    return state.leaderboard;
  }
}

let weeklyLeaderboardLoadError = null;
let weeklyLeaderboardRequestSequence = 0;
async function loadWeeklyLeaderboard() {
  const requestId = ++weeklyLeaderboardRequestSequence;
  try {
    const data = await api("/api/leaderboard/weekly");
    if (requestId !== weeklyLeaderboardRequestSequence) return state.weeklyLeaderboard;
    if (!Array.isArray(data?.top)) throw new Error("Invalid weekly leaderboard response");
    weeklyLeaderboardLoadError = null;
    state.weeklyLeaderboard = Array.isArray(data?.top) ? data.top : [];
    state.weeklyMyRank = data?.myRank ?? null;
    state.weeklyMyPoints = Number(data?.myPoints) || 0;
    state.weeklyLeaderboardMeta = data || null;
    const serverNow = Number(data?.serverNow);
    state.weeklyServerOffsetMs = Number.isFinite(serverNow) ? serverNow - Date.now() : 0;
    return state.weeklyLeaderboard;
  } catch (error) {
    console.warn("Weekly leaderboard failed:", error);
    if (requestId === weeklyLeaderboardRequestSequence) weeklyLeaderboardLoadError = error;
    return state.weeklyLeaderboard;
  }
}

/* ================= HOME ================= */
function completionStatus(taskId) {
  const found = state.completions.find(c => String(c.task) === String(taskId));
  return found ? found.status : null;
}
function completionRecord(taskId) {
  return state.completions.find(c => String(c.task) === String(taskId)) || null;
}

function buildCompletionLookup(completions) {
  const lookup = new Map();
  for (const completion of Array.isArray(completions) ? completions : []) {
    if (!completion) continue;
    const key = String(completion.task);
    if (!lookup.has(key)) lookup.set(key, completion);
  }
  return lookup;
}

function renderHome() {
  const approvedTasks = state.completions.filter(c => c.status === "approved").length;
  const level = state.level || { badge: "🥉", name: "Bronze" };
  const withdrawalProgress = Math.min(100, Math.max(0, state.withdrawalProgress));

  const content = $("#content");
  content.innerHTML = `
    <section class="tbCard tbBalance">
      <div class="tbBalanceTop">
        <div class="tbBalanceInfo">
          <div class="tbLabel">${t("wallet_points_card_title")}</div>
          <div class="tbAmount"><img class="upTokenMark" src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"><span class="tbAmountNum">${formatPoints(state.points)}</span><span class="tbAmountUnit">UP</span></div>
          <div class="tbPills">
            <span class="tbPill tbPillPurple">${formatNumber(state.usdtBalance, 6)} USDT</span>
            <span class="tbPill tbPillOrange">${escapeHTML(level.badge)} ${escapeHTML(level.name)}</span>
          </div>
        </div>
        <div class="tbGemRing upTokenEmblem" aria-label="UP"><img src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></div>
      </div>
      <div class="tbActions">
        <button class="tbBtnPrimary" type="button" onclick="showWithdraw()"><span class="tbBtnIcon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></span>${t("tb_withdraw")}</button>
        <button class="tbBtnGhost" type="button" onclick="openHistory()"><span class="tbBtnIcon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7.5V12l3 2"/></svg></span>${t("tb_history")}</button>
      </div>
    </section>

    <section class="auroraQuickActions" aria-label="${t("section_quick_earn")}">
      <button class="auroraQuickAction auroraQuickDeposit" type="button" onclick="showDeposit()">
        <span class="auroraQuickIcon">＋</span><span>${t("wallet_deposit_button")}</span>
      </button>
      <button class="auroraQuickAction auroraQuickExchange" type="button" onclick="showExchange()">
        <span class="auroraQuickIcon">⇄</span><span>${t("wallet_exchange_button")}</span>
      </button>
      <button class="auroraQuickAction auroraQuickTasks" type="button" onclick="navigate('tasks')">
        <span class="auroraQuickIcon">✓</span><span>${t("tb_tasks")}</span>
      </button>
      <button class="auroraQuickAction auroraQuickReferral" type="button" onclick="openReferralHub()">
        <span class="auroraQuickIcon">↗</span><span>${t("menu_referral")}</span>
      </button>
    </section>
    <section class="auroraDailyCard">
      <div class="auroraDailyIcon">🔥</div>
      <div class="auroraDailyCopy">
        <strong>${t("earn_daily_title")}</strong>
        <span>${state.canCheckIn ? t("earn_daily_sub_available") : t("earn_daily_sub_done")}</span>
      </div>
      <button class="auroraInlineBtn" type="button" onclick="${state.canCheckIn ? "doCheckIn()" : "navigate('tasks')"}">${state.canCheckIn ? t("checkin_button") : t("tasks_title")}</button>
    </section>

    <div class="card" style="padding:14px 16px">
      <div class="cardHeader" style="margin-bottom:8px">
        <div class="cardTitle">${t("withdrawal_progress_title")}</div>
        <div class="badge info">${withdrawalProgress}%</div>
      </div>
      <div style="height:9px;background:var(--surface-3);border-radius:999px;overflow:hidden">
        <div style="height:100%;width:${withdrawalProgress}%;background:linear-gradient(90deg,var(--tb-blue),var(--primary));border-radius:999px"></div>
      </div>
      <div class="cardSubtitle" style="margin-top:8px">${t("withdrawal_progress_remaining", { n: formatNumber(state.withdrawalRemainingUsdt, 6) })}</div>
    </div>

    <div class="tbSectionHead">
      <h2 class="tbSectionTitle">${t("tb_your_progress")} <span class="tbSpark">✨</span></h2>
      <button class="tbLink" type="button" onclick="navigate('profile')">${t("tb_view_all")} <span class="tbLinkArrow">→</span></button>
    </div>

    <div class="tbStats">
      <div class="tbStat">
        <div class="tbStatIcon tbIconMint"><img class="tbStatLogo" src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></div>
        <div class="tbStatLabel tbColGreen">${t("tb_earned")}</div>
        <div class="tbStatValue">${formatCompactPoints(state.totalEarnedPoints)}</div>
      </div>
      <div class="tbStat">
        <div class="tbStatIcon tbIconOrange"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2A6.5 6.5 0 0 1 21.5 20"/></svg></div>
        <div class="tbStatLabel tbColOrange">${t("tb_referrals")}</div>
        <div class="tbStatValue">${formatPoints(state.invitedCount)}</div>
      </div>
      <div class="tbStat">
        <div class="tbStatIcon tbIconPurple"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17.5" rx="2.5"/><path d="M9 3.5h6v3H9z"/><path d="m9 13.5 2 2 4-4"/></svg></div>
        <div class="tbStatLabel tbColPurple">${t("tb_tasks")}</div>
        <div class="tbStatValue">${formatPoints(approvedTasks)}</div>
      </div>
    </div>

    <section class="auroraTaskPreview">
      <div class="auroraSectionHead">
        <div>
          <h2>${t("tasks_title")}</h2>
          <span>${formatPoints(approvedTasks)} / ${formatPoints(state.tasks.length)} ${t("task_btn_done")}</span>
        </div>
        <button type="button" onclick="navigate('tasks')">${t("tb_view_all")} <span>←</span></button>
      </div>
      <div class="auroraTaskPreviewList">
        ${state.tasks.slice(0, 2).map(task => {
          const status = completionStatus(task._id);
          const icon = taskIconMarkup(task);
          return `<button type="button" class="auroraPreviewTask" onclick="navigate('tasks')">
            <span class="auroraPreviewTaskIcon">${icon}</span>
            <span class="auroraPreviewTaskCopy"><strong>${escapeHTML(task.title)}</strong><small>${upRewardMarkup(task.reward)}</small></span>
            <span class="auroraPreviewStatus ${status === "approved" ? "done" : ""}">${status === "approved" ? "✓" : "→"}</span>
          </button>`;
        }).join("") || `<div class="auroraPreviewEmpty">${t("tasks_empty_desc")}</div>`}
      </div>
    </section>

  `;
}

/* ================= TASKS ================= */
function taskIconMarkup(task) {
  // Latest-post reaction tasks also target Telegram channel posts.
  const telegramTask = task?.verifyType === "telegram" || task?.verifyType === "latest_post" || task?.type === "channel" || task?.type === "group";
  if (telegramTask) return `<span class="taskBrandIcon taskBrandTelegram" aria-label="Telegram"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.4 4.6 18.2 20c-.2 1.1-.8 1.4-1.7.9l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.4-4.9 8.9-8c.4-.4-.1-.6-.6-.2L7 13.6l-4.7-1.5c-1-.3-1-1 .2-1.5L20.8 4c.8-.3 1.5.2.6.6Z"/></svg></span>`;
  return `<span class="taskBrandIcon taskBrandWeb" aria-label="Web"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.8 12h16.4M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5Z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></span>`;
}

function safeTaskHttpUrl(value) {
  const text = String(value ?? "").trim();
  if (!text || text.length > 2048) return "";
  try {
    const url = new URL(text);
    if (!["https:", "http:"].includes(url.protocol) || !url.hostname || url.username || url.password) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function openTaskLinkOnly(url) {
  const safeUrl = safeTaskHttpUrl(url);
  if (!safeUrl) return;
  if (tg?.openLink) tg.openLink(safeUrl);
  else window.open(safeUrl, "_blank", "noopener,noreferrer");
}

function publicProofUrl() {
  const language = ["fa", "ps", "en"].includes(state.language) ? state.language : "fa";
  const url = new URL("/proof.html", location.origin);
  url.searchParams.set("lang", language);
  return url.toString();
}
window.openTaskLinkOnly = openTaskLinkOnly;

document.addEventListener("click", event => {
  const referralButton = event.target?.closest?.("[data-referral-claim]");
  if (referralButton) {
    event.preventDefault();
    void claimReferralTask(referralButton.dataset.referralClaim);
    return;
  }
  const latestPostCheckButton = event.target?.closest?.("[data-latest-post-check]");
  if (latestPostCheckButton) {
    event.preventDefault();
    void verifyLatestPostTask(latestPostCheckButton.dataset.latestPostCheck);
    return;
  }
  const verifyButton = event.target?.closest?.("[data-verify]");
  if (verifyButton) {
    event.preventDefault();
    void verifyTelegramTask(verifyButton.dataset.verify);
    return;
  }
  const screenshotButton = event.target?.closest?.("[data-upload-screenshot]");
  if (screenshotButton) {
    event.preventDefault();
    chooseScreenshotFile(screenshotButton.dataset.uploadScreenshot);
    return;
  }
  const withdrawalButton = event.target?.closest?.("[data-withdrawal-id]");
  if (withdrawalButton) {
    event.preventDefault();
    void openWithdrawalDetail(withdrawalButton.dataset.withdrawalId);
    return;
  }
  const button = event.target?.closest?.("[data-task-open-url]");
  if (!button) return;
  event.preventDefault();
  const url = button.dataset.taskOpenUrl;
  const taskId = button.dataset.latestPostOpen;
  if (taskId) void openLatestPostTask(url, taskId);
  else openTaskLinkOnly(url);
});

function renderAdvertiserCard() {
  const q = [500, 1000, 2500, 5000];
  return `<section class="adMarketplaceEntry card">
    <div class="adEntryIcon">✦</div><div class="adEntryCopy"><span class="eyebrow">${t("ad_marketplace_eyebrow")}</span><h3>${t("ad_marketplace_title")}</h3><p>${t("ad_marketplace_subtitle")}</p></div>
    <button type="button" class="adEntryButton" data-ad-open>${t("ad_start_button")}</button>
  </section>
  <div class="adModal" data-ad-modal hidden><div class="adModalBackdrop" data-ad-close></div><section class="adSheet" role="dialog" aria-modal="true" aria-labelledby="adSheetTitle">
    <header class="adSheetHeader"><div><span class="eyebrow">${t("ad_marketplace_eyebrow")}</span><h3 id="adSheetTitle">${t("ad_marketplace_title")}</h3></div><button type="button" class="adClose" data-ad-close>×</button></header>
    <div class="adTabs"><button type="button" class="adTab active" data-ad-tab="new">${t("ad_new_order")}</button><button type="button" class="adTab" data-ad-tab="orders">${t("ad_my_orders")}</button></div>
    <div class="adPanel" data-ad-panel="new"><div class="adTypeGrid"><button type="button" class="adType active" data-ad-type="channel"><strong>◉ ${t("ad_type_channel")}</strong><small>${t("ad_type_channel_hint")}</small></button><button type="button" class="adType" data-ad-type="link"><strong>↗ ${t("ad_type_link")}</strong><small>${t("ad_type_link_hint")}</small></button></div>
      <div class="adFields"><input data-ad-title maxlength="120" placeholder="${escapeHTML(t("ad_title_ph"))}"><textarea data-ad-description maxlength="500" placeholder="${escapeHTML(t("ad_description_ph"))}"></textarea><input data-ad-url type="url" placeholder="https://t.me/your_channel"></div>
      <div class="adChannelFields"><input data-ad-chat type="text" placeholder="${escapeHTML(t("ad_chat_ph"))}"><div class="adBotRow"><button type="button" class="adSecondary" data-ad-add-bot>${t("ad_add_bot")}</button><button type="button" class="adCheck pending" data-ad-bot-check>${t("ad_check_bot")}</button></div><div class="adCheckMessage" data-ad-bot-message></div></div>
      <label class="adLabel">${t("ad_languages")}</label><div class="adChips" data-ad-languages>${["FA","EN","AR","RU","TR","ALL"].map(x=>`<button type="button" data-ad-language="${x}">${x}</button>`).join("")}</div>
      <label class="adToggle"><input type="checkbox" data-ad-premium><span class="adSwitch"></span><span>${t("ad_premium_only")} <small>+${t("ad_premium_fee")}</small></span></label>
      <label class="adLabel">${t("ad_quantity")}</label><div class="adQuantity"><div class="adChips" data-ad-quantity>${q.map((x,i)=>`<button type="button" data-ad-quantity-value="${x}" class="${i===0?"active":""}">${x.toLocaleString()}</button>`).join("")}</div><input data-ad-count type="number" min="1" step="1" value="500" placeholder="${t("ad_custom_quantity")}"></div>
      <div class="adSummary"><div><span>${t("ad_cost_per_action")}</span><b data-ad-cost>—</b></div><div><span>${t("ad_player_reward")}</span><b data-ad-reward>—</b></div><div><span>${t("ad_total_payable")}</span><b data-ad-total>—</b></div><div><span>${t("ad_your_balance")}</span><b data-ad-balance>${Number(state.usdtBalance || 0).toFixed(3)} USDT</b></div></div>
      <div class="adPaymentChoices"><button type="button" class="adPayment active" data-ad-payment="usdt_balance">${t("ad_pay_usdt")}</button><button type="button" class="adPayment" data-ad-payment="ton_mainnet">${t("ad_pay_ton")}</button></div>
      <p class="adNotice">${t("ad_review_notice")}</p><div class="adPaused" data-ad-paused hidden>${t("ad_marketplace_paused")}</div><button type="button" class="primaryBtn adSubmit" data-ad-submit>${t("ad_submit")}</button><div class="adMessage" data-ad-message role="status"></div>
    </div></div>
    <div class="adPanel" data-ad-panel="orders" hidden><div class="adOrdersList" data-ad-orders><div class="adEmpty">${t("ad_orders_loading")}</div></div></div>
  </section></div>`;
}

function calculateAdPreview(root) {
  const count = Math.max(1, Math.floor(Number(root?.querySelector("[data-ad-count]")?.value) || 500));
  const languageCount = root?.querySelectorAll("[data-ad-language].active")?.length || 0;
  const premium = root?.querySelector("[data-ad-premium]")?.checked;
  const type = root?.querySelector("[data-ad-type].active")?.dataset.adType;
  const config = root?._adConfig || {};
  const usd = Number(config.basePriceUsdPerUser || 0) + (type === "channel" ? Number(config.channelSurchargeUsdPerUser || 0) : 0) + (languageCount ? Number(config.languageSurchargeUsdPerUser || 0) : 0) + (premium ? Number(config.premiumSurchargeUsdPerUser || 0) : 0);
  const usdtUsdPrice = Number(config.usdtUsdPrice || 0);
  const cost = usdtUsdPrice > 0 ? usd / usdtUsdPrice : 0;
  const reward = Number(config.playerRewardUp || 0);
  const set = (selector, text) => { const el = root?.querySelector(selector); if (el) el.textContent = text; };
  set("[data-ad-cost]", cost > 0 ? `${cost.toFixed(3)} USDT` : "—"); set("[data-ad-reward]", reward > 0 ? `${reward} UP` : "—"); set("[data-ad-total]", cost > 0 ? `${(cost * count).toFixed(3)} USDT` : "—");
  return { count, cost, reward };
}
async function loadAdConfig(modal) {
  try {
    const result = await api("/api/ad-orders/config");
    const config = result.config || {};
    const sheet = modal?.querySelector(".adSheet");
    if (!sheet) return;
    sheet._adConfig = config;
    const min = Number(config.minUsers || 50); const max = Number(config.maxUsers || 50000);
    const count = sheet.querySelector("[data-ad-count]"); if (count) { count.min = String(min); count.max = String(max); if (Number(count.value) < min) count.value = String(min); }
    sheet.querySelectorAll("[data-ad-quantity-value]").forEach(button => { const value = Number(button.dataset.adQuantityValue); button.disabled = value < min || value > max; });
    const paused = sheet.querySelector("[data-ad-paused]"); const submit = sheet.querySelector("[data-ad-submit]");
    if (paused) paused.hidden = config.enabled !== false; if (submit) submit.disabled = config.enabled === false;
    calculateAdPreview(sheet);
  } catch (error) { const message = modal?.querySelector("[data-ad-message]"); if (message) message.textContent = error.message || t("error_generic"); }
}
async function loadAdOrders(root) {
  const target = root?.querySelector("[data-ad-orders]"); if (!target) return;
  try { const result = await api("/api/ad-orders"); const orders = result.orders || []; target.innerHTML = orders.length ? orders.map(order => { const progress = Math.min(100, Math.round((Number(order.completionsApproved || 0) / Math.max(1, Number(order.completionsRequested || 1))) * 100)); return `<article class="adOrder"><div class="adOrderTop"><strong>${escapeHTML(order.title || "Campaign")}</strong><span class="adStatus adStatus-${escapeHTML(order.status || "pending_review")}">${escapeHTML(order.status || "pending_review")}</span></div><div class="adProgress"><i style="width:${progress}%"></i></div><small>${Number(order.completionsApproved || 0).toLocaleString()} / ${Number(order.completionsRequested || 0).toLocaleString()} · ${progress}%</small></article>`; }).join("") : `<div class="adEmpty">${t("ad_orders_empty")}</div>`; } catch (error) { target.innerHTML = `<div class="adEmpty">${escapeHTML(error.message || t("error_generic"))}</div>`; }
}
async function submitAdCampaign(button) {
  const root = button.closest(".adSheet"); const value = selector => root?.querySelector(selector)?.value || ""; const message = root?.querySelector("[data-ad-message]"); button.disabled = true;
  try { const preview = calculateAdPreview(root); if (!root._adConfig?.enabled) throw new Error(t("ad_marketplace_paused")); if (!(preview.cost > 0) || !(preview.reward > 0)) throw new Error(t("ad_pricing_unavailable")); const body = { title: value("[data-ad-title]"), description: value("[data-ad-description]"), destinationUrl: value("[data-ad-url]"), telegramChatId: value("[data-ad-chat]"), rewardUp: preview.reward, completionsRequested: preview.count, priceUsdtPerCompletion: preview.cost, targetLanguage: root.querySelector("[data-ad-language].active")?.dataset.adLanguage || "ALL", premiumOnly: root.querySelector("[data-ad-premium]")?.checked === true, verificationType: root.querySelector("[data-ad-type=channel].active") ? "telegram" : "latest_post" }; const payment = root.querySelector("[data-ad-payment].active")?.dataset.adPayment || "usdt_balance"; if (payment === "ton_mainnet") { const created = await api("/api/ad-orders/ton-intents", { method: "POST", body }); if (!window.gramupWallet?.sendTonTransaction) throw new Error(t("ad_wallet_required")); await window.gramupWallet.sendTonTransaction(created.transaction); let verified; for (let attempt = 0; attempt < 12; attempt += 1) { await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 3000 : 5000)); verified = await api(`/api/ad-orders/${encodeURIComponent(created.intent.id)}/ton-verify`, { method: "POST", body: {} }); if (verified.status === "confirmed") break; } if (verified?.status !== "confirmed") throw new Error(t("ad_payment_pending")); if (message) message.textContent = verified.message || t("ad_submitted"); } else { const result = await api("/api/ad-orders", { method: "POST", body }); if (message) message.textContent = result.message || t("ad_submitted"); } root.querySelectorAll("input,textarea").forEach(input => { if (input.type !== "checkbox") input.value = ""; }); } catch (error) { if (message) message.textContent = error.message || t("error_generic"); } finally { button.disabled = false; }
}
window.submitAdCampaign = submitAdCampaign;

document.addEventListener("click", event => {
  const open = event.target?.closest?.("[data-ad-open]"); if (open) { const modal = document.querySelector("[data-ad-modal]"); if (modal) { modal.hidden = false; void loadAdConfig(modal); } return; }
  if (event.target?.closest?.("[data-ad-close]")) { const modal = event.target.closest("[data-ad-modal]"); if (modal) modal.hidden = true; return; }
  const tab = event.target?.closest?.("[data-ad-tab]"); if (tab) { const modal = tab.closest("[data-ad-modal]"); modal?.querySelectorAll("[data-ad-tab]").forEach(x => x.classList.toggle("active", x === tab)); modal?.querySelectorAll("[data-ad-panel]").forEach(x => x.hidden = x.dataset.adPanel !== tab.dataset.adTab); if (tab.dataset.adTab === "orders") void loadAdOrders(modal); return; }
  const type = event.target?.closest?.("[data-ad-type]"); if (type) { const root = type.closest(".adSheet"); root.querySelectorAll("[data-ad-type]").forEach(x => x.classList.toggle("active", x === type)); root.querySelector(".adChannelFields").hidden = type.dataset.adType !== "channel"; return; }
  const lang = event.target?.closest?.("[data-ad-language]"); if (lang) { lang.classList.toggle("active"); calculateAdPreview(lang.closest(".adSheet")); return; }
  const qty = event.target?.closest?.("[data-ad-quantity-value]"); if (qty) { const root = qty.closest(".adSheet"); root.querySelectorAll("[data-ad-quantity-value]").forEach(x => x.classList.toggle("active", x === qty)); root.querySelector("[data-ad-count]").value = qty.dataset.adQuantityValue; calculateAdPreview(root); return; }
  const payment = event.target?.closest?.("[data-ad-payment]"); if (payment) { payment.closest(".adSheet").querySelectorAll("[data-ad-payment]").forEach(x => x.classList.toggle("active", x === payment)); return; }
  const submit = event.target?.closest?.("[data-ad-submit]"); if (submit) { event.preventDefault(); void submitAdCampaign(submit); return; }
  const check = event.target?.closest?.("[data-ad-bot-check]"); if (check) { const root = check.closest(".adSheet"); const chatId = root.querySelector("[data-ad-chat]")?.value || ""; void api(`/api/ad-orders/bot-check?chatId=${encodeURIComponent(chatId)}`).then(result => { const el = root.querySelector("[data-ad-bot-message]"); if (el) { el.textContent = result.message; el.className = `adCheckMessage ${result.isAdmin ? "ok" : "bad"}`; } }).catch(error => { const el = root.querySelector("[data-ad-bot-message]"); if (el) { el.textContent = error.message || t("error_generic"); el.className = "adCheckMessage bad"; } }); }
});
document.addEventListener("input", event => { if (event.target.matches?.("[data-ad-count]")) calculateAdPreview(event.target.closest(".adSheet")); });

async function openLatestPostTask(url, taskId) {
  if (!readModelActionAllowed()) return;
  const id = String(taskId || "");
  if (!id || !url || latestPostOpeningTaskIds.has(id)) return;

  latestPostOpeningTaskIds.add(id);
  const button = findByData("[data-latest-post-open]", "latestPostOpen", id);
  if (button) button.disabled = true;
  const openRequest = api(`/api/tasks/${encodeURIComponent(id)}/engagement/open`, { method: "POST" });

  // Open the Telegram link in the original user gesture so Telegram/WebView does not block it.
  try { openTaskLinkOnly(url); } catch (error) { console.warn("Latest Post link could not be opened:", error); }

  try {
    const result = await openRequest;
    latestPostOpenedTaskIds.add(id);
    latestPostOpenedAt.set(id, Date.now() + Number(state.tasksServerOffsetMs || 0));
    delete taskHints[id];
    const serverNow = Number(result.serverNow);
    if (Number.isFinite(serverNow)) state.tasksServerOffsetMs = serverNow - Date.now();
    await loadTasks({ force: true });
    if (state.activeTab === "tasks") renderTasks();
  } catch (error) {
    latestPostOpenedTaskIds.delete(id);
    latestPostOpenedAt.delete(id);
    taskHints[id] = { type: "error", message: translateServerMessage(error.code, error.message) };
    haptic("error");
    toast(taskHints[id].message, error.code === "TASK_COOLDOWN_ACTIVE" ? "warning" : "error");
    await loadTasks({ force: true });
    if (state.activeTab === "tasks") renderTasks();
  } finally {
    latestPostOpeningTaskIds.delete(id);
  }
}
window.openLatestPostTask = openLatestPostTask;

async function refreshLatestPostTasksOnReturn() {
  if (document.visibilityState !== "visible" || !state.initialized || state.gateActive ||
      !latestPostOpenedTaskIds.size || state.activeTab !== "tasks") return;
  await loadTasks({ force: true });
  renderTasks();
}
document.addEventListener("visibilitychange", refreshLatestPostTasksOnReturn);
window.addEventListener("pageshow", refreshLatestPostTasksOnReturn);

function chooseScreenshotFile(taskId) {
  findByData('input[data-screenshot-task]', 'screenshotTask', taskId)?.click();
}
window.chooseScreenshotFile = chooseScreenshotFile;

document.addEventListener("change", event => {
  const input = event.target?.closest?.("input[data-screenshot-task]");
  if (!input) return;
  void submitScreenshotTask(input.dataset.screenshotTask, input.files?.[0], input);
});

async function submitScreenshotTask(taskId, file, input) {
  if (!readModelActionAllowed()) return;
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    toast(t("task_submission_too_large"), "error");
    if (input) input.value = "";
    return;
  }
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    toast(t("task_submission_invalid_image"), "error");
    if (input) input.value = "";
    return;
  }

  const button = findByData("[data-upload-screenshot]", "uploadScreenshot", taskId);
  const previousText = button?.textContent || "";
  if (button) { button.disabled = true; button.textContent = t("task_action_uploading"); }
  try {
    const formData = new FormData();
    formData.append("screenshot", file, file.name || "screenshot");
    const result = await api(`/api/tasks/${encodeURIComponent(taskId)}/submission`, { method: "POST", body: formData });
    haptic("success");
    toast(result.message || t("task_submission_pending"), "success");
    await loadTasks({ force: true });
    renderTasks();
  } catch (error) {
    haptic("error");
    toast(error.message || t("error_generic"), "error");
    if (button) { button.disabled = false; button.textContent = previousText || `📸 ${t("task_action_upload")}`; }
  } finally {
    if (input) input.value = "";
  }
}
window.submitScreenshotTask = submitScreenshotTask;

// صفحه‌ی عمومی «تاریخچه‌ی پرداخت‌ها» — بدون نیاز به لاگین، لینک‌های Tonviewer، برای اثبات پرداخت واقعی
function openProofPage() {
  haptic("selection");
  openTaskLinkOnly(publicProofUrl());
}
window.openProofPage = openProofPage;

function openPayoutChannel() {
  haptic("selection");
  openTaskLinkOnly("https://t.me/GramUpPayouts");
}
window.openPayoutChannel = openPayoutChannel;

/**
 * راهنمای پایدار زیر هر تسک، بعد از تلاش ناموفق برای تایید — کلید taskId.
 * بر خلاف toast (که بعد از ۲.۸ ثانیه محو می‌شود)، این راهنما تا اقدام بعدی
 * کاربر (یا موفقیت تسک) روی صفحه باقی می‌ماند، تا واقعاً بداند چه کاری
 * باید انجام بدهد، نه فقط اینکه «رد شد».
 */
const taskHints = {};

/** تسک‌های تلگرامی: بررسی خودکار عضویت با API ربات */
async function verifyTelegramTask(taskId) {
  if (!readModelActionAllowed()) return;
  const button = findByData("[data-verify]", "verify", taskId);
  if (button) { button.disabled = true; button.textContent = t("task_action_verifying"); }

  try {
    const result = await api(`/api/tasks/${encodeURIComponent(taskId)}/claim`, { method: "POST" });
    haptic("success");
    toast(result.message, "success");
    delete taskHints[taskId];
    state.points = upBalanceFromResponse(result);
    await loadTasks({ force: true });
    updateHeader();
    renderTasks();
  } catch (error) {
    haptic("error");
    const task = state.tasks.find(item => String(item._id) === String(taskId));

    if (error.code === "NOT_JOINED") {
      toast(t("toast_verify_needs_join"), "warning");
      taskHints[taskId] = {
        type: "warning",
        message: task && task.url ? t("task_hint_not_joined_with_link") : t("task_hint_not_joined_no_link")
      };
    } else if (error.code === "VERIFY_CONFIG_ERROR") {
      // خطای واقعی تنظیمات (chatId اشتباه، ربات بدون دسترسی و ...) — پیام دقیق را نشان بده
      toast(error.message, "error");
      taskHints[taskId] = { type: "error", message: `${error.message} ${t("task_hint_config_error_suffix")}` };
    } else {
      const message = translateServerMessage(error.code, error.message);
      toast(message, "error");
      taskHints[taskId] = { type: "error", message };
    }
    if (button) { button.disabled = false; button.textContent = t("task_action_verify"); }
    renderTasks();
  }
}
window.verifyTelegramTask = verifyTelegramTask;

async function verifyLatestPostTask(taskId) {
  if (!readModelActionAllowed()) return;
  const button = findByData("[data-latest-post-check]", "latestPostCheck", taskId);
  if (button) {
    button.disabled = true;
    button.dataset.taskState = "VERIFYING";
    button.textContent = t("task_action_verifying");
  }
  try {
    const result = await api(`/api/tasks/${encodeURIComponent(taskId)}/engagement/check`, { method: "POST" });
    latestPostOpenedTaskIds.delete(String(taskId));
    latestPostOpenedAt.delete(String(taskId));
    delete taskHints[taskId];
    state.points = upBalanceFromResponse(result);
    const serverNow = Number(result.serverNow);
    if (Number.isFinite(serverNow)) state.tasksServerOffsetMs = serverNow - Date.now();
    haptic("success");
    toast(t("task_latest_post_reward", { n: formatPoints(result.reward) }), "success");
    await loadTasks({ force: true });
    updateHeader();
    renderTasks();
  } catch (error) {
    haptic("error");
    const message = translateServerMessage(error.code, error.message);
    taskHints[taskId] = { type: "error", message };
    toast(message, error.code === "TASK_COOLDOWN_ACTIVE" ? "warning" : "error");
    await loadTasks({ force: true });
    renderTasks();
  }
}
window.verifyLatestPostTask = verifyLatestPostTask;

let latestPostCooldownTimer = null;
function formatCountdown(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(remainingSeconds)}`;
}

function startLatestPostCooldownCountdown() {
  clearInterval(latestPostCooldownTimer);
  const buttons = Array.from(document.querySelectorAll("[data-latest-post-cooldown], [data-latest-post-wait], [data-bio-link-cooldown]"));
  if (!buttons.length) return;

  const tick = () => {
    const now = Date.now() + state.tasksServerOffsetMs;
    let refreshAfterCooldown = false;
    let refreshAfterWait = false;
    buttons.forEach(button => {
      const remaining = button.dataset.latestPostWait === "true"
        ? Number(button.dataset.openedAt || 0) + 10000 - now
        : Date.parse(button.dataset.until || "") - now;
      if (remaining > 0) {
        button.textContent = button.dataset.bioLinkCooldown === "true"
          ? t("task_latest_post_available_in", { time: formatCountdown(remaining) })
          : button.dataset.latestPostWait === "true"
          ? t("task_latest_post_check_in", { time: formatCountdown(remaining) })
          : t("task_latest_post_available_in", { time: formatCountdown(remaining) });
        return;
      }
      const waitingForCheck = button.dataset.latestPostWait === "true";
      button.disabled = false;
      button.dataset.taskState = "AVAILABLE";
      button.textContent = button.dataset.bioLinkCooldown === "true" ? t("bio_link_task_verify") : waitingForCheck ? t("task_action_claim") : t("task_action_start");
      if (waitingForCheck) {
        // Re-render the same task immediately so the button gets the Claim
        // click handler and data attribute; no page/tab refresh is required.
        refreshAfterWait = true;
      } else if (button.dataset.refreshed !== "true") {
        button.dataset.refreshed = "true";
        refreshAfterCooldown = true;
      }
    });
    if (refreshAfterWait && state.activeTab === "tasks") {
      renderTasks();
      return;
    }
    if (refreshAfterCooldown) {
      loadTasks({ force: true }).then(() => {
        if (state.activeTab === "tasks") renderTasks();
      });
    }
    if (!document.querySelector("[data-latest-post-cooldown], [data-latest-post-wait], [data-bio-link-cooldown]")) {
      clearInterval(latestPostCooldownTimer);
      latestPostCooldownTimer = null;
    }
  };
  tick();
  latestPostCooldownTimer = setInterval(tick, 1000);
}

const DAILY_CHECKIN_REWARDS = Object.freeze([5, 7, 9, 11, 13, 14, 15]);
function dailyCycleDay() {
  const streak = Math.floor(Number(state.streak) || 0);
  return streak > 0 ? ((streak - 1) % DAILY_CHECKIN_REWARDS.length) + 1 : 0;
}
function stopDailyCheckinCountdown() {
  if (dailyCheckinTimer) clearInterval(dailyCheckinTimer);
  dailyCheckinTimer = null;
}
async function startDailyCheckinCountdown() {
  stopDailyCheckinCountdown();
  const countdown = document.querySelector("[data-daily-checkin-countdown]");
  if (!countdown || state.canCheckIn || !Number(state.nextResetAt)) return;
  const tick = async () => {
    const remaining = Number(state.nextResetAt) - Date.now();
    if (remaining > 0) {
      countdown.textContent = t("checkin_next_available_in", { time: formatCountdown(remaining) });
      return;
    }
    stopDailyCheckinCountdown();
    countdown.textContent = t("checkin_refreshing");
    try { await loadUserData({ force: true }); }
    finally { if (state.activeTab === "tasks") renderTasks(); }
  };
  await tick();
  if (document.querySelector("[data-daily-checkin-countdown]")) dailyCheckinTimer = setInterval(tick, 1000);
}
function renderDailyCheckinCard() {
  const currentDay = Math.min(7, Math.max(1, Number(state.dailyCheckinCycleDay) || (state.canCheckIn ? (dailyCycleDay() % 7) + 1 : dailyCycleDay() || 1)));
  const claimedDays = state.canCheckIn ? currentDay - 1 : currentDay;
  const todayReward = Number(state.dailyCheckinReward) || DAILY_CHECKIN_REWARDS[currentDay - 1];
  const dayCells = DAILY_CHECKIN_REWARDS.map((reward, index) => {
    const day = index + 1;
    const claimed = day < currentDay || (day === currentDay && !state.canCheckIn);
    const today = day === currentDay && state.canCheckIn;
    const locked = day > currentDay;
    const stateLabel = claimed ? t("daily_state_claimed") : today ? t("daily_state_today") : t("daily_state_locked");
    const dayLabel = day === 7 ? t("daily_day_seven_plus") : t("day_label", { n: day });
    const rewardLabel = `+${formatPoints(reward)} UP`;
    return `<div class="dailyCheckDay ${claimed ? "is-complete is-claimed" : ""} ${today ? "is-current is-today" : ""} ${locked ? "is-locked" : ""}" aria-label="${escapeHTML(`${dayLabel}: ${stateLabel}, ${rewardLabel}`)}">
      <span class="dailyCheckDayNumber">${claimed ? "✓" : day === 7 ? "7+" : day}</span>
      <strong>${escapeHTML(dayLabel)}</strong>
      <span class="dailyCheckReward" aria-label="${rewardLabel}"><span>${rewardLabel}</span><img src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></span>
      <small class="dailyCheckState">${escapeHTML(stateLabel)}</small>
    </div>`;
  }).join("");
  return `<section class="card dailyCheckCard" aria-labelledby="dailyCheckTitle">
    <div class="dailyCheckHeader"><div><span class="tasksOverline">${t("daily_title")}</span><h2 id="dailyCheckTitle">${t("daily_check_title")}</h2></div><span class="tbPill tbPillOrange tbPillSm">${formatPoints(claimedDays)} / 7</span></div>
    <p class="dailyCheckSubtitle">${state.canCheckIn ? t("daily_check_available") : t("daily_check_completed")}</p>
    <div class="dailyCheckGrid">${dayCells}</div>
    <div class="dailyCheckFooter"><span>${t("daily_check_today_reward", { n: formatPoints(todayReward) })}</span><button id="checkinBtn" class="primaryBtn" type="button" ${state.canCheckIn ? "" : "disabled"} onclick="doCheckIn()">${state.canCheckIn ? t("checkin_button") : t("checkin_done_button")}</button></div>
    <div class="dailyCheckCountdown" data-daily-checkin-countdown>${state.canCheckIn ? "" : t("checkin_next_available_in", { time: formatCountdown(Math.max(0, Number(state.nextResetAt) - Date.now())) })}</div>
  </section>`;
}
async function doCheckIn() {
  if (!readModelActionAllowed()) return;
  const button = document.querySelector("#checkinBtn");
  if (button) { button.disabled = true; button.textContent = t("checkin_processing"); }
  try {
    const result = await api("/api/points/checkin", { method: "POST" });
    state.points = upBalanceFromResponse(result);
    state.streak = Number(result.streak) || state.streak;
    state.dailyCheckinCycleDay = Math.min(7, Math.max(1, Number(result.dailyCheckinCycleDay ?? result.cycleDay) || state.dailyCheckinCycleDay));
    state.dailyCheckinReward = Number(result.dailyCheckinReward ?? result.earned) || state.dailyCheckinReward;
    state.canCheckIn = false;
    state.totalCheckins += 1;
    state.nextResetAt = Number(result.nextResetAt) || state.nextResetAt;
    updateHeader();
    haptic("success");
    toast(`+${formatPoints(result.earned)} ${t("points_unit")} 🎉`, "success");
    rerenderActiveUserDataView();
    try {
      await loadUserData({ force: true });
    } catch (refreshError) {
      // The check-in was accepted; a read-model refresh failure must not undo it.
      console.warn("Check-in read-model refresh failed:", refreshError);
    }
    rerenderActiveUserDataView();
  } catch (error) {
    if (error?.code === "ALREADY_CHECKED_IN") {
      try {
        await loadUserData({ force: true });
        rerenderActiveUserDataView();
      } catch (refreshError) {
        // The server already owns the claim; retain the current view if refresh is unavailable.
        console.warn("Already-checked-in read-model refresh failed:", refreshError);
      }
      haptic("warning");
      toast(translateServerMessage(error.code, error.message), "warning");
      if (button) {
        button.disabled = true;
        button.textContent = t("checkin_done_button");
      }
      return;
    }
    haptic("error");
    toast(translateServerMessage(error.code, error.message), "error");
    if (button) { button.disabled = false; button.textContent = t("checkin_button"); }
  }
}
window.doCheckIn = doCheckIn;
function renderTasks() {
  stopDailyCheckinCountdown();
  const content = $("#content");
  const taskSection = ["daily", "vip", "invite"].includes(state.taskSection) ? state.taskSection : "daily";
  const isInviteSection = taskSection === "invite";
  const visibleTasks = isInviteSection
    ? []
    : state.tasks.filter(task => taskSection === "vip" ? task.taskKind === "vip_activation" : task.taskKind !== "vip_activation");
  const referralHtml = isInviteSection ? renderReferralRewardTasks() : "";
  const dailyCheckinHtml = taskSection === "daily" ? renderDailyCheckinCard() : "";
  const taskErrorHtml = tasksLoadError ? `<div class="card" role="status"><div class="emptyDesc">${t("tasks_load_error")}</div><button class="secondaryBtn" type="button" onclick="retryTasks()">${t("retry_button")}</button></div>` : "";
  const sectionTabs = `
    <div class="taskCategoryTabs taskSectionTabs" role="tablist" aria-label="${escapeHTML(t("tasks_title"))}">
      <button type="button" role="tab" aria-selected="${taskSection === "daily"}" class="taskCategoryTab ${taskSection === "daily" ? "active" : ""}" onclick="setTaskSection('daily')">☀️ ${t("daily_title")}</button>
      <button type="button" role="tab" aria-selected="${taskSection === "vip"}" class="taskCategoryTab ${taskSection === "vip" ? "active" : ""}" onclick="setTaskSection('vip')">💎 ${t("vip_title")}</button>
      <button type="button" role="tab" aria-selected="${taskSection === "invite"}" class="taskCategoryTab ${taskSection === "invite" ? "active" : ""}" onclick="setTaskSection('invite')">👥 ${t("menu_referral")}</button>
    </div>`;

  if (!state.tasks.length && tasksLoadError && !isInviteSection) {
    content.innerHTML = `<div class="sectionHeader"><h2 class="sectionTitle">${t("tasks_title")}</h2></div>${sectionTabs}${taskErrorHtml}`;
    return;
  }
  const inviteHasContent = isInviteSection && state.referralTasks.length > 0;
  if ((!isInviteSection && visibleTasks.length === 0) || (isInviteSection && !inviteHasContent)) {
    clearInterval(latestPostCooldownTimer);
    latestPostCooldownTimer = null;
    content.innerHTML = `
      <div class="sectionHeader"><h2 class="sectionTitle">${t("tasks_title")}</h2></div>
      ${sectionTabs}
      ${dailyCheckinHtml}
      ${taskErrorHtml}
      ${referralHtml}
      <div class="card emptyState">
        <div class="emptyIcon">🗂️</div>
        <div class="emptyTitle">${t("tasks_empty_title")}</div>
        <div class="emptyDesc">${t("tasks_empty_desc")}</div>
      </div>
    `;
    return;
  }

  if (isInviteSection) {
    clearInterval(latestPostCooldownTimer);
    latestPostCooldownTimer = null;
    content.innerHTML = `
      <div class="sectionHeader"><h2 class="sectionTitle">${t("tasks_title")}</h2></div>
      ${sectionTabs}
      ${referralHtml}
    `;
    return;
  }

  const completionByTask = buildCompletionLookup(state.completions);
  const taskCompletionRecord = taskId => completionByTask.get(String(taskId)) || null;
  const taskCompletionStatus = taskId => {
    const completion = taskCompletionRecord(taskId);
    return completion ? completion.status : null;
  };
  const doneCount = visibleTasks.filter(task => taskCompletionStatus(task._id) === "approved").length;
  const taskProgress = visibleTasks.length ? Math.round((doneCount / visibleTasks.length) * 100) : 0;

  content.innerHTML = `
    <section class="tasksOverview">
      <div class="tasksOverviewTop"><div><h1>${t("tasks_title")}</h1></div><strong>${taskProgress}%</strong></div>
      <div class="tasksProgressTrack"><i style="width:${taskProgress}%"></i></div>
      <div class="tasksOverviewMeta"><span>${formatPoints(doneCount)} / ${formatPoints(visibleTasks.length)} ${t("task_btn_done")}</span><span>${t("tb_points_chip", { n: formatPoints(state.points) })}</span></div>
    </section>
    ${sectionTabs}
    ${taskSection === "daily" ? renderAdvertiserCard() : ""}
    ${dailyCheckinHtml}
    ${taskErrorHtml}
    ${referralHtml}
    <div class="taskList">
      ${visibleTasks.map(task => {
        const status = taskCompletionStatus(task._id);
        const icon = taskIconMarkup(task);
        const taskTitle = task.taskKind === "bio_link" ? t("bio_link_task_title") : task.title;
        const taskDescription = task.taskKind === "bio_link" ? t("bio_link_task_desc") : task.description;
        const safeUrl = safeTaskHttpUrl(task.url).replaceAll("'", "\\'");
        let actionHtml;

        if (task.taskKind === "vip_activation") {
          actionHtml = status === "approved"
            ? `<button class="taskAction done" disabled>${t("task_btn_done")}</button>`
            : `<button class="taskAction pending" disabled>🔒 Mining ${formatPoints(task.vipPlanNumber)}</button>`;
        } else if (task.taskKind === "bio_link") {
          const completion = taskCompletionRecord(task._id);
          const nextAvailableAt = completion?.nextAvailableAt ? new Date(completion.nextAvailableAt) : null;
          const remaining = nextAvailableAt && Number.isFinite(nextAvailableAt.getTime())
            ? nextAvailableAt.getTime() - (Date.now() + state.tasksServerOffsetMs)
            : 0;
          actionHtml = remaining > 0
            ? `<button class="taskAction pending" data-task-state="COOLDOWN" data-bio-link-cooldown="true" data-until="${escapeHTML(nextAvailableAt.toISOString())}" disabled>${t("task_latest_post_available_in", { time: formatCountdown(remaining) })}</button>`
            : `<button type="button" class="taskAction" data-verify="${escapeHTML(task._id)}">${t("bio_link_task_verify")}</button>`;
        } else if (task.verifyType === "latest_post") {
          const completion = taskCompletionRecord(task._id);
          const nextAvailableAt = completion?.nextAvailableAt ? new Date(completion.nextAvailableAt) : null;
          const remaining = nextAvailableAt && Number.isFinite(nextAvailableAt.getTime())
            ? nextAvailableAt.getTime() - (Date.now() + state.tasksServerOffsetMs)
            : 0;
          const openedAtMs = latestPostOpenedAt.get(String(task._id));
          const openWaitRemaining = openedAtMs ? openedAtMs + 10000 - (Date.now() + state.tasksServerOffsetMs) : 0;
          const waitingForCheck = latestPostOpenedTaskIds.has(String(task._id)) && openWaitRemaining <= 0;
          const openButton = !waitingForCheck && remaining <= 0 && safeUrl
            ? `<button class="taskAction" data-latest-post-open="${escapeHTML(task._id)}" data-task-open-url="${escapeHTML(safeUrl)}" style="background:var(--surface-3);color:var(--text)">${t("task_action_start")}</button>`
            : "";
          let actionButton = "";
          if (remaining > 0) {
            actionButton = `<button class="taskAction pending" data-task-state="COOLDOWN" data-latest-post-cooldown data-task-id="${escapeHTML(task._id)}" data-until="${escapeHTML(nextAvailableAt.toISOString())}" disabled>${t("task_latest_post_available_in", { time: formatCountdown(remaining) })}</button>`;
          } else if (waitingForCheck) {
            actionButton = `<button type="button" class="taskAction" data-task-state="WAITING_FOR_CHECK" data-latest-post-check="${escapeHTML(task._id)}">${t("task_action_claim")}</button>`;
          } else if (latestPostOpenedTaskIds.has(String(task._id)) && openWaitRemaining > 0) {
            actionButton = `<button class="taskAction pending" data-latest-post-wait="true" data-opened-at="${escapeHTML(String(openedAtMs))}" disabled>${t("task_latest_post_check_in", { time: formatCountdown(openWaitRemaining) })}</button>`;
          } else {
            actionButton = openButton;
          }
          // One compact control: Start becomes the 10-second wait,
          // then Check, and later the recurring cooldown countdown.
          actionHtml = `<div class="taskActionSlot">${actionButton}</div>`;
        } else if (status === "approved") {
          actionHtml = `<button class="taskAction done" disabled>${t("task_btn_done")}</button>`;
        } else if (status === "pending") {
          actionHtml = `<button class="taskAction pending" disabled>${t("task_btn_pending")}</button>`;
        } else if (task.verifyType === "manual") {
          const rejectedRecord = status === "rejected" ? taskCompletionRecord(task._id) : null;
          const rejectedNote = rejectedRecord?.adminNote
            ? `<div class="taskHint error" style="flex-basis:100%">${escapeHTML(rejectedRecord.adminNote)}</div>`
            : status === "rejected" ? `<div class="taskHint error" style="flex-basis:100%">${t("task_submission_rejected")}</div>` : "";
          actionHtml = `
            <div style="display:flex;flex-direction:column;gap:6px;align-items:stretch">
              ${safeUrl ? `<button class="taskAction" data-task-open-url="${escapeHTML(safeUrl)}" style="background:var(--surface-3);color:var(--text)">${t("task_action_open")}</button>` : ""}
              <input class="hidden" data-screenshot-task="${escapeHTML(task._id)}" type="file" accept="image/jpeg,image/png,image/webp">
              <button type="button" class="taskAction" data-upload-screenshot="${escapeHTML(task._id)}">📸 ${t("task_action_upload")}</button>
            </div>${rejectedNote}`;
        } else {
          actionHtml = `
            <div style="display:flex;flex-direction:column;gap:6px;align-items:stretch">
              ${safeUrl ? `<button class="taskAction" data-task-open-url="${escapeHTML(safeUrl)}" style="background:var(--surface-3);color:var(--text)">${t("task_action_open")}</button>` : ""}
              <button type="button" class="taskAction" data-verify="${escapeHTML(task._id)}">${t("task_action_verify")}</button>
            </div>`;
        }

        const hint = status === "todo" || task.verifyType === "latest_post" ? taskHints[task._id] : null;

        return `
        <div class="taskItem" style="flex-wrap:wrap">
          <div class="taskIcon">${icon}</div>
          <div class="taskBody">
            <div class="taskTitle">${task.isSpecialOfDay ? `<span class="sponsoredTag">⭐ ${t("special_task_badge")}</span> ` : ""}${task.isSponsored ? `<span class="sponsoredTag">${t("task_sponsored_tag")}</span> ` : ""}${escapeHTML(taskTitle)}</div>
            ${taskDescription ? `<div class="taskDesc">${escapeHTML(taskDescription)}</div>` : ""}
            ${task.verifyType === "latest_post" ? `<div class="taskDesc">${t("task_latest_post_open_hint")}</div>` : ""}
            ${task.isSpecialOfDay && task.expiresAt ? `<div class="taskDesc" style="color:var(--warning)">⏳ ${t("special_task_deadline", { date: new Date(task.expiresAt).toLocaleString(state.language === "en" ? "en-US" : "fa-IR") })}</div>` : ""}
            <div class="taskReward">${upRewardMarkup(task.reward)}</div>
          </div>
          ${actionHtml}
          ${hint ? `<div class="taskHint ${hint.type}" style="flex-basis:100%">${escapeHTML(hint.message)}</div>` : ""}
        </div>`;
      }).join("")}
    </div>
  `;
  startLatestPostCooldownCountdown();
  if (taskSection === "daily") void startDailyCheckinCountdown();
}

async function retryTasks() { await loadTasks({ force: true }); if (state.activeTab === "tasks") renderTasks(); else if (state.activeTab === "home") renderHome(); }
window.retryTasks = retryTasks;

/* ================= WALLET ================= */
let selectedWithdrawalAsset = "";
const WITHDRAWAL_ASSETS = Object.freeze({
  gram: Object.freeze({ token: "GRAM", balanceField: "gramBalance", minimum: 0.1, decimals: 9 }),
  usdt: Object.freeze({ token: "USDT", balanceField: "usdtBalance", minimum: 1, decimals: 6 })
});
function withdrawalAssetInfo(asset = selectedWithdrawalAsset) {
  return WITHDRAWAL_ASSETS[String(asset || "").toLowerCase()] || null;
}
function withdrawalAssetBalance(info) {
  const value = Number(state[info?.balanceField]);
  return Number.isFinite(value) ? value : 0;
}
function withdrawalMinimum(info) {
  const configured = info?.token === "GRAM" ? Number(state.minWithdrawGram) : Number(state.minWithdrawUsdt);
  return Number.isFinite(configured) && configured >= 0 ? configured : (info?.minimum ?? 0);
}
function updateWithdrawalAssetUI() {
  const info = withdrawalAssetInfo();
  if (!info) return;
  const selectedLabel = $("#withdrawSelectedAsset");
  const amountLabel = $("#withdrawAmountLabel");
  const amountInput = $("#withdrawPoints");
  const minimumText = $("#withdrawMinimumText");
  const minimum = withdrawalMinimum(info);
  if (selectedLabel) selectedLabel.textContent = t("withdraw_selected_asset", { asset: info.token });
  if (amountLabel) amountLabel.textContent = t("withdraw_amount_label", { asset: info.token });
  if (amountInput) {
    amountInput.step = `0.${"0".repeat(Math.max(info.decimals - 1, 0))}1`;
    amountInput.min = (1 / (10 ** info.decimals)).toString();
  }
  if (minimumText) minimumText.textContent = t("withdraw_min_note", { n: formatNumber(minimum, info.decimals), asset: info.token });
}
function showWithdraw() {
  if (!readModelActionAllowed()) return;
  selectedWithdrawalAsset = "";
  const overlay = $("#withdrawOverlay");
  const assetStep = $("#withdrawAssetStep");
  const formStep = $("#withdrawFormStep");
  const continueButton = $("#continueWithdraw");
  const assetError = $("#withdrawAssetError");
  const amountInput = $("#withdrawPoints");
  const addressInput = $("#withdrawAddress");
  const error = $("#withdrawError");
  if (assetStep) assetStep.style.display = "";
  if (formStep) formStep.style.display = "none";
  if (continueButton) continueButton.disabled = true;
  if (assetError) assetError.textContent = "";
  if (amountInput) amountInput.value = "";
  if (addressInput) addressInput.value = "";
  if (error) error.textContent = "";
  document.querySelectorAll("[data-withdraw-balance]").forEach(balanceLabel => {
    const info = withdrawalAssetInfo(balanceLabel.dataset.withdrawBalance);
    if (info) balanceLabel.textContent = t("withdraw_asset_balance", { n: formatNumber(withdrawalAssetBalance(info), info.decimals), asset: info.token });
  });
  document.querySelectorAll("[data-withdraw-asset]").forEach(option => {
    option.classList.remove("is-selected");
    option.setAttribute("aria-pressed", "false");
  });
  if (overlay) overlay.style.display = "flex";
}
window.showWithdraw = showWithdraw;

function selectWithdrawalAsset(asset) {
  if (!withdrawalAssetInfo(asset)) return;
  selectedWithdrawalAsset = String(asset).toLowerCase();
  document.querySelectorAll("[data-withdraw-asset]").forEach(option => {
    const selected = option.dataset.withdrawAsset === asset;
    option.classList.toggle("is-selected", selected);
    option.setAttribute("aria-pressed", selected ? "true" : "false");
  });
  const continueButton = $("#continueWithdraw");
  if (continueButton) continueButton.disabled = false;
  const assetError = $("#withdrawAssetError");
  if (assetError) assetError.textContent = "";
  updateWithdrawalAssetUI();
}
window.selectWithdrawalAsset = selectWithdrawalAsset;

function continueWithdrawalToForm() {
  if (!readModelActionAllowed()) return;
  const assetError = $("#withdrawAssetError");
  const info = withdrawalAssetInfo();
  if (!info) {
    if (assetError) assetError.textContent = t("error_generic");
    return;
  }
  const minimum = withdrawalMinimum(info);
  if (withdrawalAssetBalance(info) < minimum) {
    if (assetError) assetError.textContent = t("withdraw_min_note", { n: formatNumber(minimum, info.decimals), asset: info.token });
    return;
  }
  if (!window.gramupWallet?.isConnected()) {
    if (assetError) assetError.textContent = t("wallet_connect_required");
    void window.gramupWallet?.connect();
    return;
  }
  const assetStep = $("#withdrawAssetStep");
  const formStep = $("#withdrawFormStep");
  const addressInput = $("#withdrawAddress");
  const error = $("#withdrawError");
  if (assetStep) assetStep.style.display = "none";
  if (formStep) formStep.style.display = "";
  if (addressInput) addressInput.value = window.gramupWallet.getAddress();
  if (error) error.textContent = "";
  $("#withdrawPoints")?.focus();
}
window.continueWithdrawalToForm = continueWithdrawalToForm;

function backToWithdrawalAssetSelection() {
  const assetStep = $("#withdrawAssetStep");
  const formStep = $("#withdrawFormStep");
  if (assetStep) assetStep.style.display = "";
  if (formStep) formStep.style.display = "none";
  const error = $("#withdrawError");
  if (error) error.textContent = "";
}
window.backToWithdrawalAssetSelection = backToWithdrawalAssetSelection;

function hideWithdraw() {
  const overlay = $("#withdrawOverlay");
  if (overlay) overlay.style.display = "none";
  selectedWithdrawalAsset = "";
}
window.hideWithdraw = hideWithdraw;

async function submitWithdraw() {
  if (!readModelActionAllowed()) return;
  const info = withdrawalAssetInfo();
  if (!info) {
    backToWithdrawalAssetSelection();
    return;
  }
  const amountInput = $("#withdrawPoints");
  const addressInput = $("#withdrawAddress");
  const error = $("#withdrawError");
  const button = $("#submitWithdraw");

  const amount = Number(amountInput?.value);
  const address = String(window.gramupWallet?.getAddress?.() || addressInput?.value || "").trim();

  if (!Number.isFinite(amount) || amount <= 0 || Number(amount.toFixed(info.decimals)) !== amount) {
    if (error) error.textContent = t("error_generic");
    return;
  }
  const minimum = withdrawalMinimum(info);
  if (amount < minimum) {
    if (error) error.textContent = t("withdraw_min_note", { n: formatNumber(minimum, info.decimals), asset: info.token });
    return;
  }
  if (!window.gramupWallet?.isConnected() || !window.gramupWallet?.isProofVerified?.() || address.length < 6) {
    if (error) error.textContent = t("error_generic");
    return;
  }

  if (button) button.disabled = true;
  try {
    const result = await window.gramupWallet.requestWithdrawal(amount, getPendingIdempotencyKey("withdraw"), info.token);
    clearPendingIdempotencyKey("withdraw");
    const nextBalance = Number(result?.[info.balanceField]);
    if (Number.isFinite(nextBalance)) state[info.balanceField] = nextBalance;
    haptic("success");
    toast(result.message, "success");
    hideWithdraw();
    updateHeader();
    renderWallet();
  } catch (err) {
    clearDefinitiveIdempotencyFailure("withdraw", err);
    if (error) error.textContent = translateServerMessage(err.code, err.message);
    haptic("error");
  } finally {
    if (button) button.disabled = false;
  }
}
window.submitWithdraw = submitWithdraw;

/* ---- Swap: GRAM <-> UP <-> USDT ---- */
let exchangeDirection = "points_to_usdt"; // legacy direction name kept for compatibility
let exchangeFromAsset = "UP";
let exchangeToAsset = "USDT";
const UP_PER_USDT = 10000;
const EXCHANGE_ASSETS = ["UP", "GRAM", "USDT"];
let stonRates = null;
let stonQuote = null;
let stonQuoteTimer = null;
let stonRatesPromise = null;
let stonRatesFetchedAt = 0;
const STON_MARKET_RATE_TTL_MS = 15000;
function isStonPair() { return (exchangeFromAsset === "GRAM" && exchangeToAsset === "USDT") || (exchangeFromAsset === "USDT" && exchangeToAsset === "GRAM"); }
function isUpGramPair() { return (exchangeFromAsset === "UP" && exchangeToAsset === "GRAM") || (exchangeFromAsset === "GRAM" && exchangeToAsset === "UP"); }
function isUpToGramPair() { return exchangeFromAsset === "UP" && exchangeToAsset === "GRAM"; }
function usesStonRates() { return isStonPair() || isUpGramPair(); }
function renderStonMarket() {
  const panel = $("#stonMarketPanel");
  if (!panel) return;
  panel.style.display = usesStonRates() ? "block" : "none";
  if (!stonRates || !usesStonRates()) return;
  const gram = Number(stonRates.assets?.GRAM?.priceUsd) || 0;
  const usdt = Number(stonRates.assets?.USDT?.priceUsd) || 0;
  const upUsd = 1 / UP_PER_USDT;
  $("#stonMarketPrices").textContent = isUpGramPair()
    ? `${t("ston_price_gram")}: $${gram.toFixed(6)} · ${t("ston_price_up")}: $${upUsd.toFixed(4)}`
    : `${t("ston_price_gram")}: $${gram.toFixed(6)} · ${t("ston_price_usdt")}: $${usdt.toFixed(6)}`;
  const direct = isUpGramPair() ? (exchangeFromAsset === "UP" ? upUsd / gram : gram / upUsd)
    : exchangeFromAsset === "GRAM" ? stonRates.gramUsdt : stonRates.usdtGram;
  const precision = isUpGramPair() ? (exchangeFromAsset === "UP" ? 9 : 2) : exchangeFromAsset === "GRAM" ? 6 : 4;
  $("#stonDirectRate").textContent = `${t("ston_direct_rate")}: 1 ${exchangeFromAsset} ≈ ${Number(direct || 0).toFixed(precision)} ${exchangeToAsset}`;
}
async function refreshStonRates() {
  if (stonRatesPromise) return stonRatesPromise;
  stonRatesPromise = api("/api/ston/rates", { cache: "no-store" }).then(result => { stonRates = result; stonRatesFetchedAt = Date.now(); renderStonMarket(); if (isUpGramPair()) updateExchangePreview(); return result; }).catch(error => { stonRates = null; stonRatesFetchedAt = 0; renderStonMarket(); if (isUpGramPair()) updateExchangePreview(); const status = $("#stonQuoteStatus"); if (status) status.textContent = translateServerMessage(error.code, error.message); throw error; }).finally(() => { stonRatesPromise = null; });
  return stonRatesPromise;
}
async function refreshStonQuote() {
  if (!isStonPair()) { stonQuote = null; $("#stonQuoteStatus") && ($("#stonQuoteStatus").textContent = ""); $("#exchangeQuoteExpiry") && ($("#exchangeQuoteExpiry").textContent = ""); return; }
  const amount = parseLocalizedExchangeAmount($("#exchangePoints")?.value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > getExchangeAvailableBalance()) { stonQuote = null; return; }
  try {
    const quote = await api("/api/ston/quote", { method: "POST", body: { from: exchangeFromAsset, to: exchangeToAsset, amount: normalizeLocalizedExchangeAmount($("#exchangePoints").value) } });
    stonQuote = quote;
    const expiry = new Date(quote.expiresAt).toLocaleTimeString(state.language === "en" ? "en-US" : "fa-IR");
    $("#stonQuoteStatus").textContent = `${t("ston_quote_live")}: ${formatNumber(Number(quote.receivedAmount), exchangeToAsset === "GRAM" ? 9 : 6)} ${exchangeToAsset}`;
    $("#exchangeQuoteExpiry").textContent = `${t("ston_quote_expires")}: ${expiry}`;
    $("#exchangePreview").textContent = `${t(exchangeToAsset === "GRAM" ? "exchange_result_label_gram" : "exchange_result_label")}: ${formatNumber(Number(quote.receivedAmount), exchangeToAsset === "GRAM" ? 9 : 6)} ${exchangeToAsset}`;
  } catch (error) { stonQuote = null; const status = $("#stonQuoteStatus"); if (status) status.textContent = translateServerMessage(error.code, error.message); }
}
function scheduleStonQuote() { clearTimeout(stonQuoteTimer); stonQuoteTimer = setTimeout(() => void refreshStonQuote(), 350); }
function normalizeExchangeAssetClient(value) {
  const asset = String(value || "").toUpperCase();
  return EXCHANGE_ASSETS.includes(asset) ? asset : null;
}
function normalizeLocalizedExchangeAmount(value) {
  let normalized = String(value ?? "").trim()
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/٫/g, ".")
    .replace(/[٬\s\u00a0\u202f]/g, "");
  const commaSeparators = normalized.match(/[,،]/g) || [];
  if (!normalized.includes(".") && commaSeparators.length === 1) normalized = normalized.replace(/[,،]/, ".");
  else normalized = normalized.replace(/[,،]/g, "");
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) ? normalized : null;
}
function parseLocalizedExchangeAmount(value) {
  const normalized = normalizeLocalizedExchangeAmount(value);
  return normalized == null ? NaN : Number(normalized);
}
function calculateUpToGramClient(upAmount, gramPriceUsd) {
  const amount = Number(upAmount);
  const price = Number(gramPriceUsd);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isFinite(price) || price <= 0) return 0;
  return Math.floor(amount * (1 / UP_PER_USDT) / price * 1e9) / 1e9;
}
function calculateGramToUpClient(gramAmount, gramPriceUsd) {
  const amount = Number(gramAmount);
  const price = Number(gramPriceUsd);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(price) || price <= 0) return 0;
  const upAmount = amount * price * UP_PER_USDT;
  return Number.isFinite(upAmount) && upAmount > 0 ? Math.floor(upAmount) : 0;
}
function setExchangePair(from, to, { reset = true } = {}) {
  const nextFrom = normalizeExchangeAssetClient(from) || "UP";
  const nextTo = normalizeExchangeAssetClient(to) || (nextFrom === "UP" ? "USDT" : "UP");
  exchangeFromAsset = nextFrom;
  exchangeToAsset = nextTo === nextFrom ? (nextFrom === "UP" ? "USDT" : "UP") : nextTo;
  exchangeDirection = `${exchangeFromAsset === "UP" ? "points" : exchangeFromAsset.toLowerCase()}_to_${exchangeToAsset === "UP" ? "points" : exchangeToAsset.toLowerCase()}`;
  const fromSelect = $("#exchangeFromAsset");
  const toSelect = $("#exchangeToAsset");
  if (fromSelect) fromSelect.value = exchangeFromAsset;
  if (toSelect) toSelect.value = exchangeToAsset;
  const btnPTG = $("#exchangeDirPTG");
  const btnGTP = $("#exchangeDirGTP");
  if (btnPTG) btnPTG.classList.toggle("active", exchangeFromAsset === "UP" && exchangeToAsset === "USDT");
  if (btnGTP) btnGTP.classList.toggle("active", exchangeFromAsset === "USDT" && exchangeToAsset === "UP");
  const label = $("#exchangeAmountLabel");
  const input = $("#exchangePoints");
  const title = $("#exchangeTitle");
  const sourceKey = exchangeFromAsset === "UP" ? "exchange_points_label" : exchangeFromAsset === "GRAM" ? "exchange_gram_label" : "exchange_usdt_label";
  const placeholderKey = exchangeFromAsset === "UP" ? "exchange_points_ph" : "withdraw_amount_ph";
  const titleKey = exchangeFromAsset === "UP" && exchangeToAsset === "USDT" ? "exchange_modal_title"
    : exchangeFromAsset === "USDT" && exchangeToAsset === "UP" ? "exchange_modal_title_reverse" : "exchange_modal_title_generic";
  if (label) { label.dataset.i18n = sourceKey; label.textContent = t(sourceKey); }
  if (input) { input.dataset.i18nPh = placeholderKey; input.setAttribute("placeholder", t(placeholderKey)); }
  if (title) { title.dataset.i18n = titleKey; title.textContent = t(titleKey, { from: exchangeFromAsset, to: exchangeToAsset }); }
  if (reset && input) input.value = "";
  const error = $("#exchangeError");
  if (error) error.textContent = "";
  updateExchangeQuickButtons();
  renderStonMarket();
  updateExchangePreview();
  if (usesStonRates()) { void refreshStonRates().then(() => { if (isStonPair()) void refreshStonQuote(); else if (isUpGramPair()) updateExchangePreview(); }).catch(() => {}); }
}
function showExchange() {
  if (!readModelActionAllowed()) return;
  if (state.points <= 0 && state.gramBalance <= 0 && state.usdtBalance <= 0) {
    toast(t("error_generic"), "warning");
    return;
  }
  const overlay = $("#exchangeOverlay");
  const input = $("#exchangePoints");
  const error = $("#exchangeError");
  if (input) input.value = "";
  if (error) error.textContent = "";
  setExchangePair("UP", "USDT", { reset: false });
  void refreshStonRates().catch(() => {});
  if (overlay) overlay.style.display = "flex";
}
window.showExchange = showExchange;
function hideExchange() { const overlay = $("#exchangeOverlay"); if (overlay) overlay.style.display = "none"; }
window.hideExchange = hideExchange;
function setExchangeDirection(direction) {
  const legacy = { points_to_usdt: ["UP", "USDT"], usdt_to_points: ["USDT", "UP"], points_to_gram: ["UP", "GRAM"], gram_to_points: ["GRAM", "UP"] };
  const pair = legacy[direction] || String(direction || "").split("_to_");
  setExchangePair(pair[0] === "points" ? "UP" : pair[0], pair[1] === "points" ? "UP" : pair[1]);
}
window.setExchangeDirection = setExchangeDirection;
function setExchangePairFromUI() { setExchangePair($("#exchangeFromAsset")?.value, $("#exchangeToAsset")?.value); }
window.setExchangePairFromUI = setExchangePairFromUI;
function getExchangeAvailableBalance() {
  if (exchangeFromAsset === "UP") return Math.max(0, Number(state.points) || 0);
  if (exchangeFromAsset === "GRAM") return Math.max(0, Number(state.gramBalance) || 0);
  const internalBalance = Math.max(0, Number(state.usdtBalance) || 0);
  const wallet = window.gramupWallet;
  let verifiedWallet = false;
  try { verifiedWallet = Boolean(wallet?.isConnected?.() && wallet?.isProofVerified?.()); } catch { verifiedWallet = false; }
  return verifiedWallet ? Math.max(internalBalance, Number(state.chainUsdtBalance) || 0) : internalBalance;
}
function exchangeAmountToUpClient(amount, asset) {
  if (asset === "UP") return Math.floor(amount);
  if (asset === "GRAM") return Math.floor(amount / (Number(state.gramRate) || 0.0001));
  return Math.floor(amount * UP_PER_USDT);
}
function exchangeAmountFromUpClient(upAmount, asset) {
  if (asset === "UP") return Math.floor(upAmount);
  if (asset === "GRAM") return Number((upAmount * (Number(state.gramRate) || 0.0001)).toFixed(9));
  return Number((upAmount / UP_PER_USDT).toFixed(6));
}
function isExchangeAmountValid(value) { const amount = parseLocalizedExchangeAmount(value); return Number.isFinite(amount) && amount > 0 && amount <= getExchangeAvailableBalance(); }
function updateExchangeQuickButtons() {
  const available = getExchangeAvailableBalance();
  document.querySelectorAll("#exchangeQuickAmounts .exchangeQuickBtn").forEach(button => { button.disabled = available <= 0; button.setAttribute("aria-disabled", available <= 0 ? "true" : "false"); });
}
function setExchangeAmountPercent(percent) {
  const input = $("#exchangePoints"); if (!input) return;
  const ratio = Math.min(100, Math.max(0, Number(percent) || 0)) / 100;
  const precision = exchangeFromAsset === "UP" ? 3 : 9;
  const factor = 10 ** precision;
  const amount = Math.floor(getExchangeAvailableBalance() * ratio * factor) / factor;
  input.value = amount.toFixed(precision);
  const error = $("#exchangeError"); if (error) error.textContent = "";
  updateExchangePreview();
}
window.setExchangeAmountPercent = setExchangeAmountPercent;
function updateExchangePreview() {
  const input = $("#exchangePoints"); const preview = $("#exchangePreview"); if (!input || !preview) return;
  const rawAmount = String(input.value ?? "").trim(); const parsedAmount = parseLocalizedExchangeAmount(rawAmount); const amount = Number.isFinite(parsedAmount) ? parsedAmount : 0; const error = $("#exchangeError");
  if (!rawAmount) { if (error) error.textContent = ""; }
  else if (!Number.isFinite(parsedAmount) || amount <= 0) { if (error) error.textContent = translateServerMessage("INVALID_AMOUNT"); }
  else if (amount > getExchangeAvailableBalance()) { if (error) error.textContent = translateServerMessage("EXCHANGE_INSUFFICIENT_BALANCE"); }
  else if (error) error.textContent = "";
  if (isStonPair()) { renderStonMarket(); scheduleStonQuote(); return; }
  if (isUpGramPair()) {
    renderStonMarket();
    const gramPriceUsd = Number(stonRates?.assets?.GRAM?.priceUsd) || 0;
    if (!(gramPriceUsd > 0) || Date.now() - stonRatesFetchedAt > STON_MARKET_RATE_TTL_MS) {
      preview.textContent = t("ston_rate_loading");
      if (!stonRatesPromise) void refreshStonRates().then(updateExchangePreview).catch(() => {});
      return;
    }
    const receiveUp = exchangeFromAsset === "GRAM";
    const received = receiveUp ? calculateGramToUpClient(amount, gramPriceUsd) : calculateUpToGramClient(amount, gramPriceUsd);
    const targetAsset = receiveUp ? "UP" : "GRAM";
    const labelKey = receiveUp ? "exchange_result_label_points" : "exchange_result_label_gram";
    preview.textContent = `${t(labelKey)}: ${formatNumber(received, receiveUp ? 0 : 9)} ${targetAsset}`;
    return;
  }
  const upAmount = exchangeAmountToUpClient(amount, exchangeFromAsset);
  const received = exchangeAmountFromUpClient(upAmount, exchangeToAsset);
  const decimals = exchangeToAsset === "UP" ? 0 : exchangeToAsset === "GRAM" ? 9 : 6;
  const labelKey = exchangeToAsset === "UP" ? "exchange_result_label_points" : exchangeToAsset === "GRAM" ? "exchange_result_label_gram" : "exchange_result_label";
  preview.textContent = `${t(labelKey, { token: exchangeToAsset })}: ${formatNumber(received, decimals)} ${exchangeToAsset}`;
}
window.updateExchangePreview = updateExchangePreview;
async function submitExchange() {
  if (!readModelActionAllowed()) return;
  const input = $("#exchangePoints"); const error = $("#exchangeError"); const button = $("#submitExchange");
  const normalizedAmount = normalizeLocalizedExchangeAmount(input?.value);
  const amount = normalizedAmount == null ? NaN : Number(normalizedAmount);
  if (!Number.isFinite(amount) || amount <= 0) { if (error) error.textContent = translateServerMessage("INVALID_AMOUNT"); return; }
  if (amount > getExchangeAvailableBalance() || !isExchangeAmountValid(amount)) { if (error) error.textContent = translateServerMessage("EXCHANGE_INSUFFICIENT_BALANCE"); return; }
  if (button) button.disabled = true;
  const idempotencyScope = `exchange_${exchangeFromAsset.toLowerCase()}_to_${exchangeToAsset.toLowerCase()}`;
  try {
    const result = await api("/api/points/exchange", { method: "POST", headers: { "Idempotency-Key": getPendingIdempotencyKey(idempotencyScope) }, body: { from: exchangeFromAsset, to: exchangeToAsset, amount: normalizedAmount } });
    clearPendingIdempotencyKey(idempotencyScope);
    state.points = upBalanceFromResponse(result);
    if (result.usdtBalance != null) state.usdtBalance = Number(result.usdtBalance) ?? state.usdtBalance;
    if (result.gramBalance != null) state.gramBalance = Number(result.gramBalance) ?? state.gramBalance;
    haptic("success"); toast(result.message || t("wallet_exchange_success", { n: formatPoints(result.pointsGained || 0) }), "success"); hideExchange(); updateHeader(); renderWallet();
  } catch (err) { clearDefinitiveIdempotencyFailure(idempotencyScope, err); if (error) error.textContent = translateServerMessage(err.code, err.message); haptic("error"); }
  finally { if (button) button.disabled = false; }
}
window.submitExchange = submitExchange;

/* ---- TON Mainnet TON USDT Jetton deposit ---- */
let currentDeposit = null;
let depositPanelLoading = false;
let depositSubmissionBusy = false;
const DEPOSIT_BOC_CACHE_PREFIX = "gramup:deposit-boc:";

function cacheDepositBoc(depositId, boc) {
  if (!depositId || typeof boc !== "string" || !boc || boc.length > 20000) return;
  try { localStorage.setItem(`${DEPOSIT_BOC_CACHE_PREFIX}${depositId}`, JSON.stringify({ boc, savedAt: Date.now() })); } catch { /* storage may be unavailable */ }
}
function cachedDepositBoc(depositId) {
  if (!depositId) return "";
  try {
    const key = `${DEPOSIT_BOC_CACHE_PREFIX}${depositId}`;
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if (!saved || typeof saved.boc !== "string" || Date.now() - Number(saved.savedAt) > 7 * 24 * 60 * 60 * 1000) {
      localStorage.removeItem(key);
      return "";
    }
    return saved.boc.length <= 20000 ? saved.boc : "";
  } catch { return ""; }
}
function clearCachedDepositBoc(depositId) {
  if (!depositId) return;
  try { localStorage.removeItem(`${DEPOSIT_BOC_CACHE_PREFIX}${depositId}`); } catch { /* storage may be unavailable */ }
}
function syncDepositVerifyButton() {
  const button = $("#depositVerifyButton");
  if (!button) return;
  const terminal = ["confirmed", "rejected", "cancelled"].includes(currentDeposit?.status);
  const hasSignedRequest = Boolean(currentDeposit && (currentDeposit.status === "verifying" || currentDeposit.hasSubmittedBoc || cachedDepositBoc(currentDeposit._id)));
  const labelKey = hasSignedRequest ? "deposit_check_status_button" : "deposit_send_button";
  button.dataset.i18n = labelKey;
  button.textContent = t(labelKey);
  button.disabled = depositSubmissionBusy || terminal;
}

async function copyDepositValue(targetId) {
  const target = document.getElementById(targetId);
  const value = target && "value" in target ? String(target.value) : String(target?.textContent || "");
  if (!value.trim()) {
    toast(t("deposit_copy_empty"), "error");
    return;
  }

  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      copied = true;
    }
  } catch {
    // Telegram WebView and some mobile browsers may reject Clipboard API access.
  }
  if (!copied) copied = fallbackCopyDepositValue(value);

  if (copied) {
    haptic("success");
    toast(t("deposit_copy_success"), "success");
  } else {
    haptic("error");
    toast(t("deposit_copy_failed"), "error");
  }
}

function fallbackCopyDepositValue(value) {
  const temporary = document.createElement("textarea");
  temporary.value = value;
  temporary.readOnly = true;
  temporary.setAttribute("aria-hidden", "true");
  temporary.style.position = "fixed";
  temporary.style.top = "0";
  temporary.style.left = "0";
  temporary.style.opacity = "0";
  temporary.style.fontSize = "16px";
  document.body.appendChild(temporary);
  let copied = false;
  try {
    temporary.focus({ preventScroll: true });
    temporary.select();
    temporary.setSelectionRange(0, temporary.value.length);
    copied = document.execCommand("copy") === true;
  } catch {
    copied = false;
  } finally {
    temporary.remove();
  }
  return copied;
}

function handleDepositCopyClick(event) {
  const button = event.target?.closest?.("[data-copy-target]");
  if (!button || !document.getElementById("depositOverlay")?.contains(button)) return;
  event.preventDefault();
  void copyDepositValue(button.dataset.copyTarget);
}

document.addEventListener("click", handleDepositCopyClick);

function setDepositActionMessage(message, type = "normal") {
  const box = $("#depositActionMessage");
  if (!box) return;
  box.textContent = message || "";
  box.style.color = type === "success" ? "var(--success)" : type === "error" ? "var(--danger)" : "var(--text-soft)";
}

function renderDepositHistory(deposits) {
  const container = $("#depositHistoryList");
  if (!container) return;
  if (depositHistoryError) {
    container.innerHTML = `<div class="small" role="status" style="opacity:.9">${escapeHTML(t("history_load_error"))} <button type="button" class="secondaryBtn" onclick="retryDepositHistory()">${t("retry_button")}</button></div>`;
    return;
  }
  const list = Array.isArray(deposits) ? deposits.slice(0, 5) : [];
  if (!list.length) {
    container.innerHTML = `<div class="small" style="opacity:.75">${escapeHTML(t("history_empty"))}</div>`;
    return;
  }
  container.innerHTML = `
    <div class="small" style="font-weight:700;margin-bottom:6px">${escapeHTML(t("deposit_history_title"))}</div>
    ${list.map(item => {
      const statusKey = item.status === "confirmed" ? "deposit_status_confirmed" : item.status === "rejected" || item.status === "cancelled" ? "deposit_status_rejected" : item.status === "verifying" ? "deposit_status_verifying" : "deposit_status_pending";
      const token = String(item.token || item.asset || "USDT").toUpperCase();
      const amount = item.amount == null ? t("deposit_pending_amount") : `${formatNumber(item.amount, token === "GRAM" ? 9 : 6)} ${token}`;
      return `<div style="padding:8px 0;border-top:1px solid var(--line);font-size:12px">
        <div style="display:flex;justify-content:space-between;gap:8px"><b class="historyAmountWithIcon">${assetTokenIconMarkup(token)}<span>${escapeHTML(amount)}</span></b><span>${escapeHTML(t(statusKey))}</span></div>
        ${item.txHash ? `<div dir="ltr" style="text-align:start;opacity:.75;margin-top:3px">${escapeHTML(truncateMiddle(item.txHash, 8, 8))}</div>` : ""}
        <div style="opacity:.65;margin-top:3px">${escapeHTML(timeAgo(item.verifiedAt || item.createdAt))}</div>
      </div>`;
    }).join("")}`;
}

let depositHistoryError = null;
async function refreshDepositHistory() {
  try {
    const data = await api("/api/points/deposits");
    if (!Array.isArray(data?.deposits)) throw new Error('Invalid deposit history response');
    depositHistoryError = null;
    renderDepositHistory(data.deposits);
    return data.deposits;
  } catch (error) {
    depositHistoryError = error;
    renderDepositHistory([]);
    throw error;
  }
}
async function retryDepositHistory() { try { await refreshDepositHistory(); } catch {} }
window.retryDepositHistory = retryDepositHistory;

function showDeposit() {
  if (!readModelActionAllowed()) return;
  const overlay = $("#depositOverlay");
  const panel = $("#depositPanel");
  const disabled = $("#depositDisabledMessage");
  const message = $("#depositMessage");
  if (overlay) { overlay.style.display = "flex"; overlay.setAttribute("aria-busy", "true"); }
  if (panel) panel.style.display = "none";
  const selection = $("#depositAssetSelection");
  if (selection) selection.style.display = "none";
  if (disabled) disabled.style.display = "block";
  if (message) message.textContent = t("history_loading");
  const submitButton = $("#depositVerifyButton");
  if (submitButton) submitButton.disabled = true;
  setDepositActionMessage("");
  void loadDepositPanel();
}
window.showDeposit = showDeposit;

let depositConfig = null;
function depositMinimumForAsset(asset, deposit = currentDeposit) {
  const token = String(asset || "GRAM").toUpperCase() === "USDT" ? "USDT" : "GRAM";
  const value = deposit?.token === token && deposit?.minimumDeposit != null
    ? deposit.minimumDeposit
    : token === "GRAM" ? depositConfig?.minimumDepositGram ?? 0.1 : depositConfig?.minimumDepositUsdt ?? 0;
  return { token, value: Number(value) || 0 };
}
function depositAddressForAsset(asset, deposit = currentDeposit) {
  const token = String(asset || "GRAM").toUpperCase() === "USDT" ? "USDT" : "GRAM";
  if (deposit?.token === token && deposit?.depositWalletAddress) return deposit.depositWalletAddress;
  return token === "USDT" ? (depositConfig?.depositWalletAddressUsdt || depositConfig?.depositWalletAddress || "") : (depositConfig?.depositWalletAddressGram || "");
}

function updateDepositAssetUI() {
  document.querySelectorAll("[data-deposit-asset]").forEach(button => button.classList.toggle("active", button.dataset.depositAsset === state.selectedDepositAsset));
  const label = $("[for=depositAmount]");
  if (label) label.textContent = t("deposit_amount_label", { token: state.selectedDepositAsset });
  const selectedLabel = $("#depositSelectedAssetLabel");
  if (selectedLabel) selectedLabel.textContent = state.selectedDepositAsset;
  const minimum = $("#depositMinimumText");
  if (minimum) {
    const { token, value } = depositMinimumForAsset(state.selectedDepositAsset);
    minimum.textContent = t("deposit_minimum", { amount: formatNumber(value, token === "GRAM" ? 9 : 6), token });
  }
  const amount = $("#depositAmount");
  if (amount) {
    const decimals = state.selectedDepositAsset === "GRAM" ? 9 : 6;
    amount.step = `0.${"0".repeat(decimals - 1)}1`;
    amount.min = (1 / (10 ** decimals)).toString();
  }
  const address = $("#depositWalletAddress");
  if (address) address.value = depositAddressForAsset(state.selectedDepositAsset);
}

function selectDepositAsset(asset) {
  state.selectedDepositAsset = String(asset || "GRAM").toUpperCase() === "USDT" ? "USDT" : "GRAM";
  updateDepositAssetUI();
}
window.selectDepositAsset = selectDepositAsset;

function showDepositAssetSelection() {
  const selection = $("#depositAssetSelection");
  const panel = $("#depositPanel");
  if (selection) selection.style.display = "block";
  if (panel) panel.style.display = "none";
  setDepositActionMessage("");
}
window.showDepositAssetSelection = showDepositAssetSelection;

function openDepositAsset(asset) {
  const token = String(asset || "GRAM").toUpperCase() === "USDT" ? "USDT" : "GRAM";
  const configured = depositConfig?.assets?.find(item => item.token === token);
  if (!depositConfig?.enabled || configured?.enabled === false) return;
  selectDepositAsset(asset);
  const selection = $("#depositAssetSelection");
  const panel = $("#depositPanel");
  if (selection) selection.style.display = "none";
  if (panel) panel.style.display = "block";
}
window.openDepositAsset = openDepositAsset;

async function loadDepositPanel() {
  if (depositPanelLoading) return;
  depositPanelLoading = true;
  const overlay = $("#depositOverlay");
  const panel = $("#depositPanel");
  const selection = $("#depositAssetSelection");
  const disabled = $("#depositDisabledMessage");
  const message = $("#depositMessage");
  const button = $("#depositVerifyButton");
  try {
    // Fetch both resources together. History is useful but should not delay the
    // form once the deposit configuration is available.
    const historyPromise = refreshDepositHistory().catch(() => null);
    const configData = await api("/api/points/deposit/config");

    if (!configData?.enabled) {
      if (panel) panel.style.display = "none";
      if (selection) selection.style.display = "none";
      if (disabled) disabled.style.display = "block";
      if (message) message.textContent = t("deposit_coming_soon");
      return;
    }

    depositConfig = configData;
    if (panel) panel.style.display = "none";
    if (selection) selection.style.display = "block";
    if (disabled) disabled.style.display = "none";
    const address = $("#depositWalletAddress");
    const reference = $("#depositReference");
    const amount = $("#depositAmount");
    const minimum = $("#depositMinimumText");
    if (address) address.value = depositAddressForAsset(state.selectedDepositAsset);
    if (reference) reference.textContent = t("deposit_reference_auto");
    selectDepositAsset(state.selectedDepositAsset);
    if (minimum) updateDepositAssetUI();
    if (button) button.disabled = true;

    // The form is visible now; finish optional history lookup and restore an
    // existing invoice before enabling submission.
    const deposits = await historyPromise;
    const pending = deposits?.find(item => item.status === "pending" || item.status === "verifying");
    currentDeposit = pending || null;
    if (address) address.value = depositAddressForAsset(state.selectedDepositAsset, currentDeposit);
    if (reference) reference.textContent = currentDeposit?.reference || t("deposit_reference_auto");
    if (amount && currentDeposit?.requestedAmount != null) amount.value = currentDeposit.requestedAmount;
    if (currentDeposit?.token) selectDepositAsset(currentDeposit.token);
    if (minimum) updateDepositAssetUI();
    syncDepositVerifyButton();
  } catch (error) {
    if (panel) panel.style.display = "none";
    if (disabled) disabled.style.display = "block";
    if (message) message.textContent = translateServerMessage(error.code, error.message);
  } finally {
    depositPanelLoading = false;
    if (overlay) overlay.setAttribute("aria-busy", "false");
  }
}

async function submitUsdtDeposit() {
  if (!readModelActionAllowed()) return;
  const input = $("#depositAmount");
  const amount = Number(input?.value || 0);
  if (depositSubmissionBusy) return;
  const savedBoc = cachedDepositBoc(currentDeposit?._id);
  const retryExisting = Boolean(currentDeposit
    && ["pending", "verifying"].includes(currentDeposit.status)
    && (currentDeposit.status === "verifying" || currentDeposit.hasSubmittedBoc || savedBoc));
  const { token, value: minimum } = depositMinimumForAsset(state.selectedDepositAsset);
  if (!retryExisting && (!Number.isFinite(amount) || amount <= 0 || amount < minimum)) {
    setDepositActionMessage(t("deposit_invalid_amount_message", { amount: formatNumber(minimum, token === "GRAM" ? 9 : 6), token }), "error");
    return;
  }
  depositSubmissionBusy = true;
  syncDepositVerifyButton();
  setDepositActionMessage(t("history_loading"));
  try {
    if (!retryExisting && !window.gramupWallet?.isProofVerified?.()) {
      throw Object.assign(new Error(t("wallet_proof_required_for_deposit")), { code: "WALLET_PROOF_REQUIRED" });
    }
    const created = retryExisting
      ? { deposit: currentDeposit, boc: savedBoc }
      : await window.gramupWallet.requestDeposit(amount, state.selectedDepositAsset || "GRAM");
    currentDeposit = created?.deposit;
    if (!currentDeposit?._id || (!retryExisting && !created?.transaction)) throw new Error(t("deposit_transaction_unavailable"));
    if (created?.boc) cacheDepositBoc(currentDeposit._id, created.boc);
    const verificationBoc = created?.boc || cachedDepositBoc(currentDeposit._id);
    syncDepositVerifyButton();
    setDepositActionMessage(t(retryExisting ? "deposit_checking_message" : "deposit_sent_waiting"), "normal");
    let result = null;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 5000));
      try {
        result = verificationBoc
          ? await window.gramupWallet.verifyDeposit(currentDeposit._id, { boc: verificationBoc })
          : await window.gramupWallet.verifyDeposit(currentDeposit._id);
        if (result?.status) currentDeposit = { ...currentDeposit, ...(result.deposit || {}), status: result.status };
        syncDepositVerifyButton();
        if (result?.status === "confirmed") break;
      } catch (error) {
        const retryableTonVerification = error.code === "TON_TRANSACTION_NOT_INDEXED"
          || error.code === "TON_PROVIDER_UNAVAILABLE"
          || error.code === "TON_PROVIDER_TIMEOUT"
          || error.status === 202
          || error.status === 503;
        if (!retryableTonVerification) throw error;
      }
    }
    if (result?.status === "confirmed") {
      clearCachedDepositBoc(currentDeposit?._id);
      currentDeposit = { ...currentDeposit, ...(result.deposit || {}), status: "confirmed" };
      window.gramupWallet?.setOperation?.("deposit", "confirmed");
      const balance = Number(result.balance ?? result.usdtBalance ?? result.gramBalance);
      if (Number.isFinite(balance)) {
        if ((result.token || state.selectedDepositAsset) === "GRAM") state.gramBalance = balance;
        else state.usdtBalance = balance;
      }
      const confirmedToken = result.token || state.selectedDepositAsset;
      const confirmedMessage = t("deposit_confirmed_message", { amount: formatNumber(result.amount, confirmedToken === "GRAM" ? 9 : 6), token: confirmedToken });
      setDepositActionMessage(confirmedMessage, "success");
      toast(confirmedMessage, "success");
      haptic("success");
      updateHeader();
      if (state.activeTab === "wallet") renderWallet();
      await refreshDepositHistory();
      syncDepositVerifyButton();
    } else {
      setDepositActionMessage(t("deposit_pending_message"), "normal");
      haptic("warning");
      const deposits = await refreshDepositHistory();
      const refreshed = deposits.find(item => item._id === currentDeposit?._id);
      if (refreshed) currentDeposit = refreshed;
      if (["confirmed", "rejected", "cancelled"].includes(currentDeposit?.status)) {
        clearCachedDepositBoc(currentDeposit._id);
        if (currentDeposit.status !== "confirmed") currentDeposit = null;
      }
      syncDepositVerifyButton();
    }
  } catch (error) {
    if (!currentDeposit && error?.deposit) currentDeposit = error.deposit;
    window.gramupWallet?.setOperation?.("deposit", "error", error);
    setDepositActionMessage(translateServerMessage(error.code, error.message), "error");
    haptic("error");
    let deposits = [];
    try { deposits = await refreshDepositHistory(); } catch { deposits = []; }
    const refreshed = deposits.find(item => item._id === currentDeposit?._id);
    if (refreshed) currentDeposit = refreshed;
    if (["rejected", "cancelled"].includes(currentDeposit?.status)) {
      clearCachedDepositBoc(currentDeposit._id);
      currentDeposit = null;
    }
  } finally {
    depositSubmissionBusy = false;
    syncDepositVerifyButton();
  }
}
window.submitUsdtDeposit = submitUsdtDeposit;

function hideDeposit() {
  const overlay = $("#depositOverlay");
  if (overlay) overlay.style.display = "none";
}
window.hideDeposit = hideDeposit;

let walletHistory = [];
let walletHistoryError = null;
let walletHistorySequence = 0;
let walletHistoryLoaded = false;
let walletHistoryFetchedAt = 0;
async function loadWalletHistory({ force = false } = {}) {
  if (!force && walletHistoryLoaded && Date.now() - walletHistoryFetchedAt < CLIENT_DATA_TTL_MS) return walletHistory;
  const requestId = ++walletHistorySequence;
  try {
    const data = await api("/api/points/withdrawals");
    if (requestId !== walletHistorySequence) return;
    if (!Array.isArray(data?.withdrawals)) throw new Error("Invalid withdrawals response");
    walletHistory = data.withdrawals;
    walletHistoryError = null;
    walletHistoryLoaded = true;
    walletHistoryFetchedAt = Date.now();
  } catch (error) {
    console.warn("Withdrawals failed:", error);
    if (requestId === walletHistorySequence && !walletHistoryLoaded) walletHistoryError = error;
  }
}

const WITHDRAW_STATUS_UI = {
  pending: { cls: "warning" }, approved: { cls: "info" }, processing: { cls: "info" },
  paid: { cls: "success" }, rejected: { cls: "danger" }, cancelled: { cls: "danger" }
};

let publicHistory = [];
let publicHistoryError = null;
let publicHistorySequence = 0;
let publicHistoryLoaded = false;
let publicHistoryFetchedAt = 0;
async function loadPublicHistory({ force = false } = {}) {
  if (!force && publicHistoryLoaded && Date.now() - publicHistoryFetchedAt < CLIENT_DATA_TTL_MS) return publicHistory;
  const requestId = ++publicHistorySequence;
  try {
    const data = await api("/api/points/public-history");
    if (requestId !== publicHistorySequence) return;
    if (!Array.isArray(data?.history)) throw new Error("Invalid public history response");
    publicHistory = data.history;
    publicHistoryError = null;
    publicHistoryLoaded = true;
    publicHistoryFetchedAt = Date.now();
  } catch (error) {
    console.warn("Public history failed:", error);
    if (requestId === publicHistorySequence && !publicHistoryLoaded) publicHistoryError = error;
  }
}

function renderWalletHistoryList() {
  const list = $("#withdrawHistoryList");
  if (!list) return;
  if (walletHistoryError && !walletHistoryLoaded) {
    list.innerHTML = `<div class="emptyState" style="padding:20px 0"><div class="emptyDesc">${t("history_load_error")}</div><button class="secondaryBtn" type="button" onclick="retryWalletHistory()">${t("retry_button")}</button></div>`;
    return;
  }
  if (!walletHistoryLoaded) {
    list.innerHTML = `<div class="loading" style="height:60px"></div>`;
    return;
  }
  if (walletHistory.length === 0) {
    list.innerHTML = `<div class="emptyState" style="padding:20px 0"><div class="emptyDesc">${t("wallet_history_empty")}</div></div>`;
    return;
  }
  list.innerHTML = walletHistory.map(item => {
    const statusInfo = WITHDRAW_STATUS_UI[item.status] || { cls: "" };
    return `
      <button type="button" class="historyItem historyItemBtn" data-withdrawal-id="${escapeHTML(item._id)}">
        <div>
          <div class="historyAmount historyAmountWithIcon">${assetTokenIconMarkup(item.token)}<span>${formatNumber(item.cryptoAmount, String(item.token || "USDT").toUpperCase() === "GRAM" ? 9 : 6)} ${escapeHTML(item.token || "USDT")}</span></div>
          <div class="historyMeta">${transactionTimeLabel(item.createdAt)}</div>
          ${item.status === "paid" && item.txHash ? `
            <div class="historyTxRow">
              <span class="verifiedTick">${item.verified ? "✅" : "⚠️"}</span>
              <span>${escapeHTML(truncateMiddle(item.txHash))}</span>
            </div>` : ""}
        </div>
        <div class="badge ${statusInfo.cls}">${t(`withdraw_status_${item.status}`)}</div>
      </button>`;
  }).join("");
}

function renderPublicHistoryList() {
  const list = $("#publicHistoryList");
  if (!list) return;
  if (publicHistoryError && !publicHistoryLoaded) {
    list.innerHTML = `<div class="emptyState" style="padding:20px 0"><div class="emptyDesc">${t("history_load_error")}</div><button class="secondaryBtn" type="button" onclick="retryWalletHistory()">${t("retry_button")}</button></div>`;
    return;
  }
  if (!publicHistoryLoaded) {
    list.innerHTML = `<div class="loading" style="height:60px"></div>`;
    return;
  }
  if (publicHistory.length === 0) {
    list.innerHTML = `<div class="emptyState" style="padding:20px 0"><div class="emptyDesc">${t("wallet_public_history_empty")}</div></div>`;
    return;
  }
  list.innerHTML = publicHistory.slice(0, 5).map(item => {
    const explorer = item.txHash
      ? `<a class="publicTxExplorer" href="https://tonviewer.com/transaction/${encodeURIComponent(item.txHash)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHTML(t("history_view_explorer"))}" title="${escapeHTML(t("history_view_explorer"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-8 8M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg></a>`
      : `<span class="publicTxExplorer is-unavailable" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M14 5h5v5M19 5l-8 8M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg></span>`;
    return `
      <article class="publicTxCard">
        <div class="publicTxIdentity">
          <div class="publicTxUser"><span class="publicTxFlow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 18 18 6M9 6h9v9"/></svg></span><strong>${escapeHTML(item.userName || "User***")} <em>${escapeHTML(walletHistoryText("history_received"))}</em></strong></div>
          <div class="publicTxMeta" dir="ltr"><time class="publicTxDate" dir="${state.language === "en" ? "ltr" : "rtl"}" datetime="${escapeHTML(item.date || "")}">${escapeHTML(transactionTimeLabel(item.date))}</time> <span class="publicTxStatus" dir="${state.language === "en" ? "ltr" : "rtl"}">${escapeHTML(walletHistoryText("transaction_status_on_chain"))}</span></div>
        </div>
        <div class="publicTxPayment"><div class="publicTxAmount">${assetTokenIconMarkup(item.token)}<strong>${formatNumber(item.amount, String(item.token || "USDT").toUpperCase() === "GRAM" ? 9 : 6)}</strong><span>${escapeHTML(item.token || "USDT")}</span></div>${explorer}</div>
      </article>`;
  }).join("");
}

const TB_ICONS = {
  coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9.3c-.4-.9-1.4-1.4-2.5-1.4-1.4 0-2.5.8-2.5 1.9 0 2.6 5 1.4 5 4.2 0 1.1-1.1 1.9-2.5 1.9-1.1 0-2.1-.5-2.5-1.4M12 6.5v1.4M12 16.1v1.4"/></svg>',
  gem: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#2f9bf0"/><path d="M20 24h24l6 8-18 20L14 32z" fill="#fff"/><path d="M32 30v10M27 35h10" stroke="#2f9bf0" stroke-width="3" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  exchange: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4 3 8l4 4M3 8h15M17 20l4-4-4-4M21 16H6"/></svg>',
  out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>'
};

let walletRenderSequence = 0;
async function loadWalletChainBalance(renderRequestId = walletRenderSequence) {
  const value = document.getElementById('walletChainBalanceValue');
  const meta = document.getElementById('walletChainBalanceMeta');
  if (!value || !meta) return;
  value.textContent = t('wallet_chain_balance_loading');
  meta.textContent = t('deposit_network_ton_mainnet');
  try {
    const result = await api('/api/points/wallet/chain-balance');
    if (renderRequestId !== walletRenderSequence || state.activeTab !== 'wallet') return;
    state.chainUsdtBalance = Math.max(0, Number(result.balance) || 0);
    value.innerHTML = `<span class="usdtBalanceUnit">${usdtTokenIconMarkup()}${formatNumber(result.balance, 6)} USDT</span>`;
    meta.textContent = t('wallet_chain_balance_title');
  } catch (error) {
    if (renderRequestId !== walletRenderSequence || state.activeTab !== 'wallet') return;
    value.textContent = t('wallet_chain_balance_unavailable');
    meta.textContent = error?.code === 'WALLET_NOT_CONNECTED' ? t('wallet_connected_withdraw_hint') : t('deposit_network_ton_mainnet');
  }
}
window.refreshWalletChainBalance = () => loadWalletChainBalance(walletRenderSequence);
window.onGramupWalletChange = () => {
  if (state.activeTab === 'wallet') void loadWalletChainBalance(walletRenderSequence);
};
function renderWallet() {
  const renderRequestId = ++walletRenderSequence;
  const content = $("#content");

  content.innerHTML = `
    <section class="walletOverview">
      <div class="walletOverviewTop"><div><span class="walletOverline">${t("wallet_title")}</span><h1>${t("wallet_balance_title")}</h1></div><span class="walletLivePill">● ${t("wallet_rate_label", { rate: formatNumber(state.rate, 6) })}</span></div>
      <div class="walletOverviewValue"><img class="upTokenMark upTokenMarkWallet" src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"><strong>${formatPoints(state.points)}</strong><span>UP</span></div>
      <div class="walletOverviewBottom"><span>${t("wallet_estimated_value")}</span><b>${state.usdtUsdPrice > 0 ? `≈ $${formatFixed(state.points * state.rate * state.usdtUsdPrice, 3)}` : "—"}</b></div>
    </section>
    <div id="tonWalletConnection" aria-live="polite"></div>
    <section class="walletChainBalance" aria-live="polite">
      <div><span class="walletChainBalanceLabel">${t("wallet_chain_balance_title")}</span><strong id="walletChainBalanceValue">${t("wallet_chain_balance_loading")}</strong><small id="walletChainBalanceMeta">${t("deposit_network_ton_mainnet")}</small></div>
      <button type="button" class="walletChainRefresh" onclick="refreshWalletChainBalance()">↻ ${t("wallet_chain_balance_refresh")}</button>
    </section>

    <div class="tbWalletGrid">
      <div class="tbWalletCard">
        <div class="tbWalletIcon tbTokenLogoSurface"><img class="upTokenMark upTokenMarkWallet" src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></div>
        <div class="tbStatLabel tbColOrange">${t("wallet_points_card_title")}</div>
        <div class="tbWalletValue">${formatPoints(state.points)}</div>
      </div>
      <div class="tbWalletCard">
        <div class="tbWalletIcon tbTokenLogoSurface">${usdtTokenIconMarkup()}</div>
        <div class="tbStatLabel tbColBlue">${t("wallet_usdt_card_title")}</div>
        <div class="tbWalletValue usdtBalanceUnit">${formatNumber(state.usdtBalance, 6)} USDT</div>
      </div>
      <div class="tbWalletCard">
        <div class="tbWalletIcon tbGramWalletIcon">${gramTokenIconMarkup()}</div>
        <div class="tbStatLabel tbColBlue">GRAM</div>
        <div class="tbWalletValue">${formatNumber(state.gramBalance, 9)} GRAM</div>
      </div>
    </div>

    <div class="tbWalletActions">
      <button class="tbAct" type="button" onclick="showDeposit()">
        <span class="tbActIcon">${TB_ICONS.plus}</span>
        <span>${t("wallet_deposit_button")}</span>
      </button>
      <button class="tbAct" type="button" onclick="showExchange()">
        <span class="tbActIcon">${TB_ICONS.exchange}</span>
        <span>${t("wallet_exchange_button")}</span>
      </button>
      <button class="tbAct tbActPrimary" type="button" onclick="showWithdraw()">
        <span class="tbActIcon">${TB_ICONS.out}</span>
        <span>${t("wallet_withdraw_button")}</span>
      </button>
    </div>

    <div class="card">
      <p style="font-size:11px;margin-bottom:0">${t("wallet_rate_label", { rate: formatNumber(state.rate, 6) })} • ${t("wallet_min_withdraw_note", { n: formatNumber(withdrawalMinimum(WITHDRAWAL_ASSETS.usdt), 6) })}</p>
    </div>

    <div class="card" id="withdrawHistoryCard">
      <div class="cardHeader"><div class="cardTitle">${t("wallet_history_title")}</div></div>
      <div id="withdrawHistoryList">
        <div class="loading" style="height:60px"></div>
      </div>
    </div>

    <div class="card payoutBoardCard" id="publicHistoryCard">
      <div class="payoutBoardHeader">
        <div><h2 class="payoutBoardTitle">${t("wallet_public_history_board_title")}</h2><p class="payoutBoardDesc">${t("wallet_public_history_board_desc")}</p></div>
        <span class="payoutBoardLive"><i aria-hidden="true"></i>${t("wallet_public_history_live")}</span>
      </div>
      <div class="payoutBoardList" id="publicHistoryList">
        <div class="loading" style="height:60px"></div>
      </div>
      <div class="payoutBoardActions">
        <button type="button" class="payoutBoardCta" onclick="openPublicPayments()"><svg class="payoutBoardCtaLeading" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M9 5h10v10"/></svg><span>${walletHistoryText("wallet_view_all_button")}</span><i class="payoutBoardCtaTrailing" aria-hidden="true"></i></button>
        <button type="button" class="payoutBoardCta" onclick="openPayoutChannel()"><svg class="payoutBoardCtaLeading" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M9 5h10v10"/></svg><span>${t("wallet_proof_channel_button")}</span><svg class="payoutBoardCtaTrailing payoutBoardMegaphone" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11v2a2 2 0 0 0 2 2h2l8 5V4l-8 5H5a2 2 0 0 0-2 2Zm4 4 1 5h3l-1.5-4.5M18 9.5a4 4 0 0 1 0 5M20.5 7a7.5 7.5 0 0 1 0 10"/></svg></button>
      </div>
    </div>
  `;

  window.gramupWallet?.mount("tonWalletConnection");
  if (typeof window.initGramupWalletConnect === "function") {
    void window.initGramupWalletConnect().catch(error => console.warn("Wallet connect initialization failed:", error));
  }
  void loadWalletChainBalance(renderRequestId);

  // Keep the previous result visible on tab switches; both requests revalidate in the background.
  renderWalletHistoryList();
  renderPublicHistoryList();
  void loadWalletHistory().then(() => {
    if (renderRequestId === walletRenderSequence && state.activeTab === "wallet") renderWalletHistoryList();
  });
  void loadPublicHistory().then(() => {
    if (renderRequestId === walletRenderSequence && state.activeTab === "wallet") renderPublicHistoryList();
  });
}

async function retryWalletHistory() {
  walletHistoryFetchedAt = 0;
  publicHistoryFetchedAt = 0;
  renderWallet();
}
window.retryWalletHistory = retryWalletHistory;

/* ================= WITHDRAWAL DETAIL (Timeline) =================
   Overlay مثل withdraw/exchange پویا ساخته می‌شود (چیزی به index.html اضافه نشده) */
function ensureWithdrawalDetailOverlay() {
  let el = document.getElementById("withdrawalDetailOverlay");
  if (!el) {
    el = document.createElement("div");
    el.id = "withdrawalDetailOverlay";
    el.className = "overlay";
    el.style.display = "none";
    document.body.appendChild(el);
  }
  return el;
}

let withdrawalDetailRequestSequence = 0;
function closeWithdrawalDetail() {
  withdrawalDetailRequestSequence += 1;
  const el = document.getElementById("withdrawalDetailOverlay");
  if (el) el.style.display = "none";
}
window.closeWithdrawalDetail = closeWithdrawalDetail;

async function openWithdrawalDetail(id) {
  const requestId = ++withdrawalDetailRequestSequence;
  const el = ensureWithdrawalDetailOverlay();
  el.style.display = "flex";
  el.innerHTML = `<div class="modalBox withdrawBox" role="dialog" aria-modal="true"><div class="loading" style="height:120px"></div></div>`;

  try {
    const data = await api(`/api/points/withdrawals/${encodeURIComponent(id)}`);
    if (requestId !== withdrawalDetailRequestSequence || el.style.display === "none") return;
    const w = data.withdrawal;
    const statusInfo = WITHDRAW_STATUS_UI[w.status] || { cls: "" };
    const showReason = (w.status === "rejected" || w.status === "cancelled") && w.adminNote;

    el.innerHTML = `
      <div class="modalBox withdrawBox" role="dialog" aria-modal="true" aria-labelledby="wdDetailTitle">
        <div class="modalHeader">
          <div>
            <span class="modalEyebrow">${t("withdrawal_detail_eyebrow")}</span>
            <h3 id="wdDetailTitle">${t("withdrawal_detail_title")}</h3>
          </div>
          <button class="closeBtn" type="button" onclick="closeWithdrawalDetail()" aria-label="${t("common_close")}">×</button>
        </div>
        <div class="withdrawBody">
          <div class="flexBetween" style="margin-bottom:12px">
            <span class="historyAmount historyAmountWithIcon" style="font-size:20px">${assetTokenIconMarkup(w.token)}<span>${formatNumber(w.cryptoAmount, String(w.token || "USDT").toUpperCase() === "GRAM" ? 9 : 6)} ${escapeHTML(w.token || "USDT")}</span></span>
            <span class="badge ${statusInfo.cls}">${t(`withdraw_status_${w.status}`)}</span>
          </div>
          <div class="publicTxRow"><span>${t("history_to_label")}</span><span>${escapeHTML(w.address)}</span></div>
          ${w.txHash ? `<div class="publicTxRow"><span>${t("history_txid_label")}</span><span>${escapeHTML(truncateMiddle(w.txHash))}</span></div>` : ""}
          ${w.txHash ? `<a class="explorerLink" href="#" onclick="openTaskLinkOnly('https://tonviewer.com/transaction/${encodeURIComponent(w.txHash)}');return false;">🔗 ${t("history_view_explorer")}</a>` : ""}
          ${showReason ? `<p class="captchaErr" style="margin-top:10px">${t("withdrawal_detail_reason_label")}: ${escapeHTML(w.adminNote)}</p>` : ""}

          <div class="fieldLabel" style="margin-top:16px">${t("withdrawal_detail_timeline_title")}</div>
          <div class="wdTimeline">
            ${(w.timeline || []).map(step => `
              <div class="wdStep">
                <div class="wdStepDot"></div>
                <div>
                  <div class="wdStepLabel">${t(`withdraw_status_${step.status}`)}</div>
                  <div class="wdStepDate">${new Date(step.at).toLocaleString(state.language === "en" ? "en-US" : "fa-IR")}</div>
                  ${step.note ? `<div class="wdStepNote">${escapeHTML(step.note)}</div>` : ""}
                </div>
              </div>`).join("")}
          </div>
        </div>
      </div>`;
  } catch (error) {
    if (requestId !== withdrawalDetailRequestSequence || el.style.display === "none") return;
    el.innerHTML = `<div class="modalBox withdrawBox"><div class="emptyState"><div class="emptyDesc">${escapeHTML(error.message)}</div></div>
      <button type="button" class="secondaryBtn" style="width:100%;margin-top:12px" onclick="closeWithdrawalDetail()">${t("common_close")}</button></div>`;
  }
}
window.openWithdrawalDetail = openWithdrawalDetail;

/* ================= PROFILE ================= */
function copyReferralLink() {
  const link = state.shareLink;
  if (!link) return toast(t("referral_link_unavailable"), "error");

  const finish = () => {
    haptic("success");
    toast(t("referral_copied"), "success");
  };

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(link).then(finish).catch(() => fallbackCopy(link, finish));
  } else {
    fallbackCopy(link, finish);
  }
}
window.copyReferralLink = copyReferralLink;

function fallbackCopy(text, onDone) {
  const temp = document.createElement("textarea");
  temp.value = text;
  temp.style.position = "fixed";
  temp.style.opacity = "0";
  document.body.appendChild(temp);
  temp.select();
  try { document.execCommand("copy"); onDone?.(); } catch { /* ignore */ }
  document.body.removeChild(temp);
}

function shareReferralLink() {
  const link = state.shareLink;
  if (!link) return toast(t("referral_link_unavailable"), "error");
  const text = t("referral_share_message", { n: formatPoints(state.referralInitialRewardPoints) });
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
  } else if (navigator.share) {
    navigator.share({ text, url: link }).catch(() => {});
  } else {
    copyReferralLink();
  }
}
window.shareReferralLink = shareReferralLink;

let profileView = "menu"; // menu | referral | leaderboard | about | history
let pendingProfileView = null;
let referralPreviousProfileView = "menu";
let referralBackButtonHandlerBound = false;
let referralEntryTransitionPending = false;

function syncReferralTelegramBackButton() {
  const backButton = tg?.BackButton;
  if (!backButton) return;

  const shouldShow = !state.gateActive && state.activeTab === "profile" && profileView === "referral";
  try {
    if (shouldShow && typeof backButton.show === "function") backButton.show();
    else if (!shouldShow && typeof backButton.hide === "function") backButton.hide();
  } catch (error) {
    console.warn("Telegram Referral BackButton update failed:", error);
  }
}

function returnFromReferral() {
  if (state.activeTab !== "profile" || profileView !== "referral") {
    syncReferralTelegramBackButton();
    return;
  }
  setProfileView(referralPreviousProfileView || "menu");
}

function setupReferralTelegramBackButton() {
  const backButton = tg?.BackButton;
  if (!backButton) return;

  if (!referralBackButtonHandlerBound) {
    try {
      if (typeof backButton.onClick === "function") {
        backButton.onClick(returnFromReferral);
      } else if (typeof tg.onEvent === "function") {
        tg.onEvent("backButtonClicked", returnFromReferral);
      } else {
        return;
      }
      referralBackButtonHandlerBound = true;
    } catch (error) {
      console.warn("Telegram Referral BackButton listener failed:", error);
      return;
    }
  }
  syncReferralTelegramBackButton();
}

function openHistory() {
  pendingProfileView = "history";
  navigate("profile");
}
window.openHistory = openHistory;

function openPublicPayments() {
  window.location.assign(publicProofUrl());
}
window.openPublicPayments = openPublicPayments;

function openReferralHub() {
  pendingProfileView = "referral";
  navigate("profile");
}
window.openReferralHub = openReferralHub;

function setProfileView(view) {
  if (view === "referral" && profileView !== "referral") {
    referralPreviousProfileView = profileView || "menu";
    referralEntryTransitionPending = true;
  } else if (view !== "referral") {
    referralEntryTransitionPending = false;
  }
  profileView = view;
  if (view === "vip") state.vipDataLoaded = false;
  if (view === "referral") {
    state.referralFilter = "all";
    void loadReferralData();
  }
  renderProfile();
  syncReferralTelegramBackButton();
}
window.setProfileView = setProfileView;

// ورود مستقیم به همان نمای Weekly Leaderboard موجود؛ سیستم داده یا رتبه‌بندی جداگانه‌ای ساخته نمی‌شود.
function openWeeklyCompetition() {
  leaderboardMode = "weekly";
  profileView = "leaderboard";
  renderProfile();
}
window.openWeeklyCompetition = openWeeklyCompetition;

function tokenIconMarkup() {
  return '<img class="upTokenIcon" src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true">';
}
function usdtTokenIconMarkup() {
  return '<img class="usdtTokenIcon" src="img/ton-usdt-logo.png" alt="" aria-hidden="true">';
}

function gramTokenIconMarkup() {
  return '<img class="gramTokenIcon" src="img/gram-token-logo.png" alt="" aria-hidden="true">';
}
function assetTokenIconMarkup(asset) {
  return String(asset || "USDT").toUpperCase() === "GRAM" ? gramTokenIconMarkup() : usdtTokenIconMarkup();
}
function upRewardMarkup(value, showSign = true) {
  const amount = `${showSign ? "+" : ""}${formatPoints(value)} UP`;
  return `<span class="upAmountWithLogo" aria-label="${amount}">${tokenIconMarkup()}<span>${amount}</span></span>`;
}
function tokenAmount(value) {
  return `<strong>${formatPoints(value)}</strong><small class="profilePulseUnit">${tokenIconMarkup()}<span>UP</span></small>`;
}

function renderProfileMenu() {
  const telegramUser = getTelegramUser();
  const user = state.user || telegramUser || {};
  const firstName = user.first_name || user.firstName || "";
  const langNames = { fa: t("language_fa"), ps: t("language_ps"), en: t("language_en") };
  const level = state.level || { badge: "🥉", name: "Bronze" };

  return `
    <section class="profileOverviewCard">
      <div class="profileAvatarLg">
        ${user.photo_url ? `<img src="${escapeHTML(user.photo_url)}" alt="">` : escapeHTML(getInitials(user))}
      </div>
      <div class="profileHeadInfo">
        <div class="profileNameLg">${escapeHTML(firstName)}</div>
        <div class="tbPills">
          <span class="tbPill tbPillPurple tbPillSm">${t("tb_points_chip", { n: formatCompactPoints(state.points) })}</span>
          <span class="tbPill tbPillOrange tbPillSm">${formatPoints(state.invitedCount)} ${t("tb_referrals")}</span>
          <span class="tbPill tbPillGreen tbPillSm">${escapeHTML(level.badge)} ${escapeHTML(level.name)}</span>
        </div>
      </div>
      <div class="profileBalanceMini"><span>${t("wallet_usdt_card_title")}</span><strong>${formatNumber(state.usdtBalance, 3)} <small>USDT</small></strong></div>
    </section>

    <section class="profilePulseGrid" aria-label="${escapeHTML(t("tb_your_progress"))}">
      <div><strong>${formatCompactPoints(state.points)}</strong><small class="profilePulseUnit">${tokenIconMarkup()}<span>UP</span></small><span class="profilePulseLabel">${t("profile_available_balance")}</span></div>
      <div><strong>${formatNumber(state.invitedCount)}</strong><span class="profilePulseLabel">${t("referral_kpi_direct")}</span></div>
      <div><strong>${formatCompactPoints(state.totalEarnedPoints)}</strong><small class="profilePulseUnit">${tokenIconMarkup()}<span>UP</span></small><span class="profilePulseLabel">${t("profile_earned_label")}</span></div>
    </section>
    <div class="card profileMenuPanel">
      <div class="profileMenuLabel">${t("menu_referral")}</div>
      <div class="profileList">
        <div class="profileItem" onclick="setProfileView('referral')">
          <div class="profileIcon profileIconReferral">↗</div>
          <div class="profileText">${t("menu_referral")}</div>
          <span class="profileItemHint">${t("referral_kpi_network")}</span>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="setProfileView('leaderboard')">
          <div class="profileIcon">🏆</div>
          <div class="profileText">${t("menu_leaderboard")}</div>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="openWeeklyCompetition()">
          <div class="profileIcon">🏆</div>
          <div class="profileText">${t("menu_weekly_competition")}</div>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="setProfileView('history')">
          <div class="profileIcon">🧾</div>
          <div class="profileText">${t("menu_history")}</div>
          <div class="profileChevron">‹</div>
        </div>
      </div>
    </div>
    <div class="card profileMenuPanel profileSettingsPanel">
      <div class="profileMenuLabel">${t("menu_about")}</div>
      <div class="profileList">
        <div class="profileItem" onclick="setProfileView('about')">
          <div class="profileIcon">ℹ️</div>
          <div class="profileText">${t("menu_about")}</div>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="showTerms()">
          <div class="profileIcon">📜</div>
          <div class="profileText">${t("menu_terms")}</div>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="showPrivacy()">
          <div class="profileIcon">🔒</div>
          <div class="profileText">${t("menu_privacy")}</div>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="showReferralMessageConsent(false)">
          <div class="profileIcon">✉️</div>
          <div class="profileText">${t("menu_referral_message_consent")}</div>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="showOnboarding()">
          <div class="profileIcon">✨</div>
          <div class="profileText">${t("menu_onboarding")}</div>
          <div class="profileChevron">‹</div>
        </div>
        <div class="profileItem" onclick="showLanguageOverlay()">
          <div class="profileIcon">🌐</div>
          <div class="profileText">${t("menu_language")} — ${langNames[state.language]}</div>
          <div class="profileChevron">‹</div>
        </div>
      </div>
    </div>

    <section class="card profileCommunityPanel" aria-labelledby="profileCommunityTitle">
      <div class="profileMenuLabel" id="profileCommunityTitle">Community</div>
      <div class="profileCommunityRows">
        <a class="profileCommunityRow" data-profile-channel="community" href="https://t.me/GramupOfficialChannel" target="_blank" rel="noopener noreferrer" aria-label="Community channel">
          <span class="profileCommunityIcon profileCommunityIcon--megaphone" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 10v4h4l10 4V6L7 10H3Z" />
              <path d="m7 14 2 5h3l-2-4" />
              <path d="M20 9.5a3 3 0 0 1 0 5" />
            </svg>
          </span>
          <span class="profileCommunityText">Community channel</span>
          <span class="profileCommunityChevron" aria-hidden="true">›</span>
        </a>
        <a class="profileCommunityRow" data-profile-channel="payment" href="https://t.me/GramUpPayouts" target="_blank" rel="noopener noreferrer" aria-label="Payment channel">
          <span class="profileCommunityIcon profileCommunityIcon--payment" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2.75" y="6.5" width="18.5" height="13" rx="3" />
              <path d="M5.5 6.5V5A2.25 2.25 0 0 1 7.75 2.75h9" />
              <path d="M21.25 10h-5.5a2.5 2.5 0 0 0 0 5h5.5" />
              <path d="M17.25 12.5h.01" />
            </svg>
          </span>
          <span class="profileCommunityText">Payment channel</span>
          <span class="profileCommunityChevron" aria-hidden="true">›</span>
        </a>
      </div>
    </section>

    <section class="card profileSettingsPanel profilePreferencesPanel" aria-labelledby="profilePreferencesTitle" dir="rtl">
      <div class="profileMenuLabel" id="profilePreferencesTitle">${t("appSettings")}</div>
      <div class="profileSettingGroup">
        <div class="profileSettingTitle">${t("appearance")}</div>
        <div class="profileSettingOptions">
          <button type="button" class="profileOptionButton" id="profile-theme-dark" onclick="setProfileTheme('dark')" aria-pressed="false">
            <span class="profileOptionIcon">🌙</span><span>${t("darkMode")}</span><span class="profileOptionCheck">✓</span>
          </button>
          <button type="button" class="profileOptionButton" id="profile-theme-light" onclick="setProfileTheme('light')" aria-pressed="false">
            <span class="profileOptionIcon">☀️</span><span>${t("lightMode")}</span><span class="profileOptionCheck">✓</span>
          </button>
        </div>
      </div>
      <div class="profileSettingGroup">
        <div class="profileSettingTitle">${t("botReminders")}</div>
        <div class="profileSettingOptions">
          <button type="button" class="profileOptionButton" id="profile-reminder-on" onclick="setBotReminder(true)" aria-pressed="false">
            <span class="profileOptionIcon">🔔</span><span>${t("reminderOn")}</span><span class="profileOptionCheck">✓</span>
          </button>
          <button type="button" class="profileOptionButton" id="profile-reminder-off" onclick="setBotReminder(false)" aria-pressed="false">
            <span class="profileOptionIcon">🔕</span><span>${t("reminderOff")}</span><span class="profileOptionCheck">✓</span>
          </button>
        </div>
        <p class="profileSettingDescription">${t("botReminderDesc")}</p>
      </div>
      <div class="profileSettingGroup">
        <div class="profileSettingTitle">${t("sounds")}</div>
        <div class="profileSettingOptions">
          <button type="button" class="profileOptionButton" id="profile-sound-on" onclick="setSound(true)" aria-pressed="false">
            <span class="profileOptionIcon">🔊</span><span>${t("soundOn")}</span><span class="profileOptionCheck">✓</span>
          </button>
          <button type="button" class="profileOptionButton" id="profile-sound-off" onclick="setSound(false)" aria-pressed="false">
            <span class="profileOptionIcon">🔇</span><span>${t("soundOff")}</span><span class="profileOptionCheck">✓</span>
          </button>
        </div>
      </div>
    </section>

  `;
}

function renderProfileAbout() {
  return `
    <div class="profileAboutView">
    <div class="sectionHeader">
      <button class="sectionMore" type="button" onclick="setProfileView('menu')">${t("referral_back")}</button>
      <h2 class="sectionTitle">${t("about_title")}</h2>
      <span></span>
    </div>

    <div class="card">
      <div class="cardHeader">
        <div class="cardTitle">${t("about_what_title")}</div>
      </div>
      <p class="cardSubtitle" style="line-height:1.9">${t("about_what_desc")}</p>
    </div>

    <div class="card">
      <div class="cardHeader">
        <div class="cardTitle">${t("about_earn_title")}</div>
      </div>
      <p class="cardSubtitle" style="line-height:1.9">${t("about_earn_desc")}</p>
    </div>


    <div class="card">
      <div class="cardHeader">
        <div class="cardTitle">${t("about_proof_title")}</div>
      </div>
      <p class="cardSubtitle" style="line-height:1.9;margin-bottom:12px">${t("about_proof_desc")}</p>
      <button type="button" class="secondaryBtn" style="width:100%" onclick="openProofPage()">${t("about_proof_button")}</button>
    </div>
    </div>
  `;
}

function renderReferralStepProgress() {
  const relations = Array.isArray(state.referralSteps) ? state.referralSteps : [];
  const counts = [1, 2, 3].map(step => relations.filter(relation => relation.steps?.find(item => item.step === step)?.completed).length);
  const labels = [t('referral_step_start'), t('referral_step_wallet'), t('referral_step_miner')];
  const icons = ['↗', '◈', '⚡'];
  const cards = [1, 2, 3].map((step, index) => {
    const completed = counts[index];
    const claimable = relations.reduce((sum, relation) => sum + (relation.steps?.find(item => item.step === step)?.claimable ? 1 : 0), 0);
    const total = relations.length;
    const percent = total ? Math.round(completed / total * 100) : 0;
    const claimButtons = relations.flatMap(relation => {
      const item = relation.steps?.find(candidate => candidate.step === step);
      return item?.claimable ? [`<button type="button" class="referralStepClaim" onclick="claimReferralStepReward('${escapeHTML(relation.relationshipId)}', ${step})">${t('referral_claim_button')} +${state.referralStepRewardPoints} UP</button>`] : [];
    }).join('');
    return `<article class="referralStepCard ${completed === total && total ? 'is-complete' : ''}">
      <div class="referralStepTop"><span class="referralStepIcon">${icons[index]}</span><span class="referralStepReward">+${state.referralStepRewardPoints} UP</span></div>
      <h3>${labels[index]}</h3><p>${t('referral_step_progress', { current: completed, total })}</p>
      <div class="referralStepBar"><i style="width:${percent}%"></i></div><small>${percent}% · ${claimable ? `${claimable} ${t('referral_step_claimable')}` : t('referral_step_waiting')}</small>
      ${claimButtons ? `<div class="referralStepClaims">${claimButtons}</div>` : ''}
    </article>`;
  }).join('');
  return `<section class="rf-panel referralStepsPanel" aria-labelledby="referralStepsTitle">
    <div class="rf-section-heading"><div><span class="rf-overline">${t('referral_steps_eyebrow')}</span><h2 id="referralStepsTitle">${t('referral_steps_title')}</h2></div><strong class="referralTotalReward">30 UP</strong></div>
    <p class="rf-panel-note">${t('referral_steps_subtitle')}</p><div class="referralStepsGrid">${cards}</div>
  </section>`;
}

function renderReferralRewardTasks() {
  if (!state.referralTasks.length) return "";

  const items = state.referralTasks.map(task => {
    const progress = Math.min(100, Math.round((task.invitedCount / task.requiredInvites) * 100));
    let action = "";
    if (task.status === "claimed") {
      action = `<button class="taskAction done" type="button" disabled>${t("referral_task_claimed")}</button>`;
    } else if (task.status === "claimable") {
      action = `<button class="taskAction" type="button" data-referral-claim="${escapeHTML(task.id)}">${t("referral_claim_button")}</button>`;
    }

    return `
      <div class="taskItem referralTaskItem" style="margin-bottom:12px">
        <div class="taskIcon">👥</div>
        <div class="taskBody">
          <div class="taskTitle">${t("referral_task_invite", { n: formatPoints(task.requiredInvites) })}</div>
          <div class="taskDesc" style="display:flex;align-items:center;gap:9px">
            <span>${formatPoints(task.requiredInvites)}</span>
            <span style="display:inline-block;width:18px;height:1px;background:var(--text-muted);opacity:.7"></span>
            <span>${formatPoints(task.invitedCount)} ${t("referral_active_label")}</span>
          </div>
          <div class="taskReward">${upRewardMarkup(task.rewardPoints)}</div>
          <div style="height:6px;background:var(--surface-3);border-radius:999px;overflow:hidden;margin-top:8px">
            <div style="height:100%;width:${progress}%;background:linear-gradient(90deg,var(--primary),var(--primary-2));border-radius:999px;transition:width .3s ease"></div>
          </div>
        </div>
        ${action}
      </div>`;
  }).join("");

  // عنوان بخش خارج از کارت‌هاست؛ هر milestone خودش یک کارت مستقل است
  // تا دقیقاً با کارت‌های تسک کانال Telegram هم‌ساختار باشد.
  return `
    <section class="referralMilestonesSection" aria-labelledby="referralMilestonesTitle">
      <div class="cardHeader referralMilestonesHeader">
        <div class="cardTitle" id="referralMilestonesTitle">${t("referral_milestones_title")}</div>
      </div>
      <div class="referralMilestonesList">${items}</div>
    </section>`;
}

function renderTeamCommissionCard() {
  if (!state.referralLevelRates.length) return "";
  const rows = state.referralLevelRates.map((rate, index) => `
    <div class="flexBetween" style="padding:10px 12px;border:1px solid var(--line);border-radius:13px;background:var(--surface-2);margin-top:8px">
      <span style="font-weight:700">${t("referral_level_label", { n: index + 1 })}</span>
      <span class="badge gold">${formatNumber(rate)}%</span>
    </div>`).join("");
  return `
    <div class="card">
      <div class="cardHeader"><div class="cardTitle">💰 ${t("referral_team_commission_title")}</div></div>
      <p class="cardSubtitle" style="line-height:1.8">${t("referral_team_commission_desc")}</p>
      ${rows}
    </div>`;
}

function renderReferralStatsCard() {
  const stats = state.referralStats;
  if (!stats) return "";
  const levelRows = state.referralLevelRates.map((_, index) => `
    <div class="card" style="margin:0;padding:12px;background:var(--surface-2)">
      <div class="cardSubtitle">${t("referral_level_label", { n: index + 1 })}</div>
      <div style="font-size:18px;font-weight:850;margin-top:5px">${formatNumber(Number(stats.levelCounts?.[String(index + 1)]) || 0)}</div>
    </div>`).join("");
  return `
    <div class="card">
      <div class="cardHeader"><div class="cardTitle">${t("referral_stats_title")}</div></div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:10px">
        <div class="card" style="margin:0;padding:12px;background:var(--surface-2)"><div class="cardSubtitle">${t("referral_total_count")}</div><div style="font-size:18px;font-weight:850;margin-top:5px">${formatNumber(Number(stats.totalReferrals) || 0)}</div></div>
        <div class="card" style="margin:0;padding:12px;background:var(--surface-2)"><div class="cardSubtitle">${t("referral_active_count")}</div><div style="font-size:18px;font-weight:850;margin-top:5px">${formatNumber(Number(stats.activeReferrals) || 0)}</div></div>
        ${levelRows}
        <div class="card" style="margin:0;padding:12px;background:var(--surface-2)"><div class="cardSubtitle">${t("referral_total_invite_rewards")}</div><div style="font-size:17px;font-weight:850;margin-top:5px">${upRewardMarkup(Number(stats.totalInviteRewardsPoints) || 0, false)}</div></div>
        <div class="card" style="margin:0;padding:12px;background:var(--surface-2)"><div class="cardSubtitle">${t("referral_total_team_commission")}</div><div style="font-size:17px;font-weight:850;margin-top:5px">${upRewardMarkup(Number(stats.totalTeamCommissionPoints) || 0, false)}</div></div>
      </div>
    </div>`;
}

function setReferralLevelFilter(value) {
  const filter = String(value);
  if (filter !== "all") {
    const level = Number(filter);
    if (!Number.isInteger(level) || level < 1 || level > state.referralLevelRates.length) return;
  }
  state.referralFilter = filter;
  renderProfile();
}
window.setReferralLevelFilter = setReferralLevelFilter;

function retryReferralData() {
  state.referralError = "";
  void loadReferralData({ force: true });
  renderProfile();
}
window.retryReferralData = retryReferralData;

function formatReferralJoinDate(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  const locale = state.language === "en" ? "en-US" : state.language === "ps" ? "ps-AF" : "fa-IR";
  return date.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
}

function renderReferralPageHeader() {
  return `
    <header class="referralHeading">
      <div class="referralHeadingIcon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none"><path d="M15.5 19.5v-1.3a3.2 3.2 0 0 0-3.2-3.2H6.7a3.2 3.2 0 0 0-3.2 3.2v1.3M9.5 11.5a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2ZM19 8v6M16 11h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      <div class="referralHeadingText">
        <span class="rf-overline">${t("referral_eyebrow")}</span>
        <h1 class="referralPageTitle">${t("referral_hub_title")}</h1>
        <p class="referralPageSubtitle">${t("referral_hub_subtitle")}</p>
      </div>
    </header>`;
}

function renderProfileReferral() {
  const header = renderReferralPageHeader();
  if (state.referralLoading) {
    return `<div class="referralPage">${header}<div class="referralLoadingCard" role="status"><span class="referralSpinner"></span><span>${t("referral_loading")}</span></div></div>`;
  }
  if (state.referralError) {
    return `<div class="referralPage">${header}<div class="referralErrorCard" role="alert"><span class="referralErrorIcon">!</span><p>${t("referral_load_error")}</p><button type="button" class="referralRetryBtn" onclick="retryReferralData()">${t("referral_retry")}</button></div></div>`;
  }

  const stats = state.referralStats || {};
  const totalEarnings = Math.max(0, Number(stats.totalReferralEarningsPoints) || 0);
  const monthlyEarnings = Math.max(0, Number(stats.thisMonthReferralEarningsPoints) || 0);
  const directCount = Math.max(0, Number(stats.totalReferrals) || 0);
  const activeCount = Math.max(0, Number(stats.activeReferrals) || 0);
  const networkSize = Math.max(0, Number(stats.totalNetwork) || 0);
  const currentLevel = Math.max(0, Number(stats.currentReferralLevel) || 0);
  const rawNetwork = Array.isArray(state.referralNetworkLevels) ? state.referralNetworkLevels : [];
  const configuredRates = Array.isArray(state.referralLevelRates) ? state.referralLevelRates : [];
  const buckets = [
    { key: "1", label: t("referral_level_label", { n: 1 }), min: 1, max: 1 },
    { key: "2", label: t("referral_level_label", { n: 2 }), min: 2, max: 2 },
    { key: "3", label: t("referral_level_label", { n: 3 }), min: 3, max: 3 },
    { key: "4plus", label: t("referral_level_4_plus"), min: 4, max: Infinity }
  ].map(bucket => {
    const rows = rawNetwork.filter(row => Number(row.level) >= bucket.min && Number(row.level) <= bucket.max);
    const configuredRateValues = bucket.key === "4plus"
      ? configuredRates.slice(3)
      : [configuredRates[bucket.min - 1]];
    const rateValues = configuredRateValues.filter(Number.isFinite);
    return {
      ...bucket,
      members: rows.reduce((sum, row) => sum + (Number(row.members) || 0), 0),
      active: rows.reduce((sum, row) => sum + (Number(row.activeMembers) || 0), 0),
      earned: rows.reduce((sum, row) => sum + (Number(row.commissionPoints) || 0), 0),
      rate: rateValues[0] ?? null,
      rateLabel: rateValues.length ? `${rateValues.map(value => formatNumber(value)).join(" / ")}%` : "—"
    };
  });
  const maxMembers = Math.max(1, ...buckets.map(row => row.members));
  const levelCards = buckets.map((row, index) => `
    <article class="rf-level-card rf-level-${Math.min(index + 1, 4)}">
      <div class="rf-level-top"><span>${escapeHTML(row.label)}</span><strong>${row.rateLabel}</strong></div>
      <small class="rf-level-desc">${t(`referral_level_relationship_${row.key}`)}</small>
      <div class="rf-level-bar"><i style="width:${Math.min(100, row.members / maxMembers * 100)}%"></i></div>
      <div class="rf-level-foot"><span>${formatNumber(row.active)} / ${formatNumber(row.members)} ${t("referral_active_short")}</span><b>${upRewardMarkup(row.earned)}</b></div>
    </article>`).join("");

  const history = (Array.isArray(state.referralHistory) ? state.referralHistory : []).slice(0, 20);
  const historyRows = history.map(item => {
    const kindKey = item.kind === "commission" ? "referral_history_commission"
      : item.kind === "milestone" ? "referral_history_milestone"
        : item.kind === "welcome" ? "referral_history_welcome"
        : "referral_history_direct_invite";
    const title = t(kindKey);
    const sourceLabel = item.kind === "commission" ? t(`referral_source_${item.source || "other"}`) : "";
    const meta = [];
    if (item.kind === "commission") {
      meta.push(t("referral_history_level_rate", { level: formatPoints(item.level || 0), rate: formatNumber(Number(item.rate) || 0) }));
      meta.push(t("referral_history_source_earned", { source: sourceLabel, points: formatPoints(Number(item.sourceEarnedPoints) || 0) }));
    }
    meta.push(formatReferralJoinDate(item.date));
    return `
      <li class="rf-history-row" key="${escapeHTML(item.id || "")}">
        <span class="rf-history-icon" aria-hidden="true">${item.kind === "commission" ? "↗" : item.kind === "milestone" ? "✦" : "＋"}</span>
        <span class="rf-history-main"><strong>${escapeHTML(title)}</strong><small>${escapeHTML(meta.join(" · "))}</small></span>
        <b class="rf-history-points">${upRewardMarkup(Number(item.points) || 0)}</b>
      </li>`;
  }).join("");
  const currentLevelLabel = currentLevel > 0 ? t("referral_level_label", { n: formatPoints(currentLevel) }) : "—";
  const rewardPoints = Number(state.referralInitialRewardPoints);
  const rewardDisplay = Number.isFinite(rewardPoints) && rewardPoints > 0
    ? formatPoints(rewardPoints)
    : t("referral_reward_unconfigured");

  return `
    <div class="referralPage referralDashboard">
      ${header}

      <section class="rf-hero" aria-labelledby="rfHeroTitle">
        <div class="rf-hero-orbit" aria-hidden="true"></div>
        <div class="rf-hero-top"><span class="rf-overline">${t("referral_hero_eyebrow")}</span><span class="rf-hero-badge">${t("referral_reward_direct_badge", { n: rewardDisplay })}</span></div>
        <h2 class="rf-hero-title" id="rfHeroTitle">${t("referral_total_earnings_title")}</h2>
        <div class="rf-hero-total"><img class="rf-hero-coin" src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"><strong>${formatPoints(totalEarnings)}</strong><span>UP</span></div>
        <div class="rf-hero-bottom"><span>${t("referral_this_month")}</span><strong>${upRewardMarkup(monthlyEarnings)}</strong></div>
      </section>

      <section class="rf-kpi-grid" aria-label="${escapeHTML(t("referral_stats_title"))}">
        <article class="rf-kpi"><span class="rf-kpi-icon">♙</span><strong>${formatNumber(directCount)}</strong><small>${t("referral_kpi_direct")}</small></article>
        <article class="rf-kpi rf-kpi-active"><span class="rf-kpi-icon">●</span><strong>${formatNumber(activeCount)}</strong><small>${t("referral_kpi_active")}</small></article>
        <article class="rf-kpi"><span class="rf-kpi-icon">⌘</span><strong>${formatNumber(networkSize)}</strong><small>${t("referral_kpi_network")}</small></article>
        <article class="rf-kpi rf-kpi-level"><span class="rf-kpi-icon">✧</span><strong>${escapeHTML(currentLevelLabel)}</strong><small>${t("referral_kpi_level")}</small></article>
      </section>

      <section class="rf-panel rf-link-panel" aria-labelledby="rfLinkTitle">
        <div class="rf-panel-heading"><span class="rf-panel-symbol">↗</span><div><span class="rf-overline">${t("referral_link_eyebrow")}</span><h2 id="rfLinkTitle">${t("referral_link_title_new")}</h2></div></div>
        <div class="rf-link-box" dir="ltr"><span aria-hidden="true">⌁</span><b title="${escapeHTML(state.shareLink || "")}">${escapeHTML(state.shareLink || "—")}</b></div>
        <div class="referralLinkActions rf-link-actions">
          <button type="button" class="referralCopyBtn" onclick="copyReferralLink()" ${state.shareLink ? "" : "disabled"}>▢ ${t("referral_copy_button")}</button>
          <button type="button" class="referralShareBtn" onclick="shareReferralLink()" ${state.shareLink ? "" : "disabled"}>↗ ${t("referral_share_button")}</button>
        </div>
        <p class="rf-panel-note">${state.referralMiniAppConfigured ? t("referral_link_note") : t("referral_link_config_missing")}</p>
      </section>

      ${renderReferralStepProgress()}
      <section class="rf-panel" aria-labelledby="rfLevelsTitle">
        <div class="rf-section-heading"><div><span class="rf-overline">${t("referral_rates_eyebrow")}</span><h2 id="rfLevelsTitle">${t("referral_levels_title")}</h2></div><span class="rf-section-glyph">◎</span></div>
        <div class="rf-level-grid">${levelCards}</div>
        <p class="rf-panel-note">${t("referral_eligible_earnings_note")}</p>
      </section>

      <section class="rf-panel" aria-labelledby="rfNetworkTitle">
        <div class="rf-section-heading"><div><span class="rf-overline">${t("referral_network_eyebrow")}</span><h2 id="rfNetworkTitle">${t("referral_network_title")}</h2></div><span class="rf-network-total">${formatNumber(networkSize)}</span></div>
        <div class="rf-network-list">${buckets.map(row => `
          <div class="rf-network-row"><span class="rf-network-level">${escapeHTML(row.label)}</span><span class="rf-network-count">${formatNumber(row.members)} <small>${t("referral_members_label")}</small></span><span class="rf-network-active">${formatNumber(row.active)} ${t("referral_active_short")}</span></div>`).join("")}</div>
        <p class="rf-panel-note">${t("referral_network_privacy_note")}</p>
      </section>

      <section class="rf-panel rf-how-panel" aria-labelledby="rfHowTitle">
        <div class="rf-section-heading"><div><span class="rf-overline">${t("referral_how_eyebrow")}</span><h2 id="rfHowTitle">${t("referral_how_title")}</h2></div><span class="rf-section-glyph">✦</span></div>
        <ol class="rf-how-list">
          <li><span>01</span><p>${t("referral_how_step_1")}</p></li>
          <li><span>02</span><p>${t("referral_how_step_2", { n: rewardDisplay })}</p></li>
          <li><span>03</span><p>${t("referral_how_step_3")}</p></li>
          <li><span>04</span><p>${t("referral_how_step_4")}</p></li>
        </ol>
      </section>

      <section class="rf-panel" aria-labelledby="rfHistoryTitle">
        <div class="rf-section-heading"><div><span class="rf-overline">${t("referral_history_eyebrow")}</span><h2 id="rfHistoryTitle">${t("referral_history_title")}</h2></div><span class="rf-section-glyph">◷</span></div>
        ${historyRows ? `<ul class="rf-history-list">${historyRows}</ul>` : `<div class="rf-empty-history">${t("referral_history_empty")}</div>`}
      </section>

      ${renderReferralRewardTasks()}
    </div>`;
}

let leaderboardMode = "all";
function setLeaderboardMode(mode) {
  leaderboardMode = mode === "weekly" ? "weekly" : "all";
  renderProfile();
}
window.setLeaderboardMode = setLeaderboardMode;

let weeklyCountdownTimer = null;
let weeklyRolloverLoading = false;

function stopWeeklyCompetitionCountdown() {
  if (weeklyCountdownTimer) clearInterval(weeklyCountdownTimer);
  weeklyCountdownTimer = null;
}

function formatWeeklyCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

function renderWeeklyCompetitionBanner() {
  const prizes = Array.isArray(state.weeklyLeaderboardMeta?.prizes)
    ? state.weeklyLeaderboardMeta.prizes.slice(0, 3)
    : [500, 250, 100];
  return `
    <div class="weeklyCompetitionBanner">
      <div class="weeklyCompetitionTitle">🏆 ${t("weekly_competition_title")}</div>
      <div class="weeklyCompetitionDescription">${t("weekly_competition_description")}</div>
      <div class="weeklyCompetitionRewardsTitle">🎁 ${t("weekly_rewards_title")}</div>
      <div class="weeklyCompetitionRewards">
        <span>🥇 ${t("weekly_reward_first", { n: formatPoints(prizes[0] || 0) })}</span>
        <span>🥈 ${t("weekly_reward_second", { n: formatPoints(prizes[1] || 0) })}</span>
        <span>🥉 ${t("weekly_reward_third", { n: formatPoints(prizes[2] || 0) })}</span>
      </div>
      <div class="weeklyCompetitionCountdownLabel">⏳ ${t("weekly_competition_ends_in")}</div>
      <div id="weeklyCompetitionCountdown" class="weeklyCompetitionCountdown">${t("weekly_competition_calculating")}</div>
      <div class="weeklyCompetitionDescription" style="margin-top:10px">📌 ${t("weekly_competition_rules")}</div>
      <div class="weeklyCompetitionDescription" style="margin-top:5px">🎁 ${t("weekly_competition_auto_payment")}</div>
    </div>
  `;
}

async function startWeeklyCompetitionCountdown() {
  stopWeeklyCompetitionCountdown();
  if (leaderboardMode !== "weekly") return;

  const countdown = document.getElementById("weeklyCompetitionCountdown");
  const endAt = new Date(state.weeklyLeaderboardMeta?.weekEnd || 0).getTime();
  if (!countdown || !Number.isFinite(endAt) || endAt <= 0) return;

  const tick = async () => {
    const remaining = endAt - (Date.now() + Number(state.weeklyServerOffsetMs || 0));
    if (remaining <= 0) {
      countdown.textContent = t("weekly_competition_refreshing");
      stopWeeklyCompetitionCountdown();
      if (weeklyRolloverLoading) return;
      weeklyRolloverLoading = true;
      try {
        await loadWeeklyLeaderboard();
        if (profileView === "leaderboard" && leaderboardMode === "weekly") {
          const content = $("#content");
          if (content) {
            content.innerHTML = renderProfileLeaderboard();
            startWeeklyCompetitionCountdown();
          }
        }
      } finally {
        weeklyRolloverLoading = false;
      }
      return;
    }
    countdown.textContent = formatWeeklyCountdown(remaining);
  };

  await tick();
  if (!weeklyCountdownTimer && document.getElementById("weeklyCompetitionCountdown")) {
    weeklyCountdownTimer = setInterval(tick, 1000);
  }
}

async function retryLeaderboard() { if (leaderboardMode === "weekly") await loadWeeklyLeaderboard(); else await loadLeaderboard(); if (state.activeTab === "profile" && profileView === "leaderboard") renderProfile(); }
window.retryLeaderboard = retryLeaderboard;

function renderProfileLeaderboard() {
  const weekly = leaderboardMode === "weekly";
  const list = weekly ? state.weeklyLeaderboard : state.leaderboard;
  const myRank = weekly ? state.weeklyMyRank : state.myRank;
  const loadError = weekly ? weeklyLeaderboardLoadError : leaderboardLoadError;
  const errorHtml = loadError ? `<div class="card" role="status"><div class="emptyDesc">${t("error_generic")}</div><button class="secondaryBtn" type="button" onclick="retryLeaderboard()">${t("retry_button")}</button></div>` : "";
  const rows = list.map((person, index) => {
    const rank = index + 1;
    const rankClass = rank === 1 ? "top1" : rank === 2 ? "top2" : rank === 3 ? "top3" : "";
    const isMe = Boolean(person.isMe);
    return `
      <div class="leaderboardItem ${isMe ? "me" : ""}">
        <div class="rankBadge ${rankClass}">${formatPoints(rank)}</div>
        <div class="leaderName">${escapeHTML(person.firstName || person.username || "—")}</div>
        <div class="leaderPoints">${formatPoints(person.points)}<small class="leaderPointUnit">${tokenIconMarkup()}UP</small>${weekly && person.prizePoints ? `<small class="leaderPrize">${upRewardMarkup(person.prizePoints)}</small>` : ""}</div>
      </div>`;
  }).join("");

  return `
    <div class="profileLeaderboardView">
    <div class="sectionHeader">
      <button class="sectionMore" type="button" onclick="setProfileView('menu')">${t("referral_back")}</button>
      <h2 class="sectionTitle">${weekly ? t("weekly_leaderboard_title") : t("leaderboard_title")}</h2>
      <span></span>
    </div>

    <div class="card" style="display:flex;gap:8px;padding:8px">
      <button class="${!weekly ? "primaryBtn" : "secondaryBtn"}" type="button" style="min-height:40px;padding:8px" onclick="setLeaderboardMode('all')">${t("leaderboard_all_time")}</button>
      <button class="${weekly ? "primaryBtn" : "secondaryBtn"}" type="button" style="min-height:40px;padding:8px" onclick="setLeaderboardMode('weekly')">${t("leaderboard_weekly")}</button>
    </div>
    ${weekly ? renderWeeklyCompetitionBanner() : ""}
    ${errorHtml}
    ${myRank ? `
      <div class="card" style="text-align:center">
        <div class="cardSubtitle">${t("leaderboard_rank_label")}</div>
        <div style="font-size:24px;font-weight:900;margin-top:4px">#${formatPoints(myRank)}</div>
        ${weekly ? `<div class="cardSubtitle">${upRewardMarkup(state.weeklyMyPoints, false)}</div>` : ""}
      </div>` : ""
    }

    ${list.length === 0 && !loadError
      ? `<div class="card emptyState"><div class="emptyDesc">${t("leaderboard_empty")}</div></div>`
      : rows
    }
  `;
}

function renderProfileHistory() {
  const rows = historyList.map(item => {
    const isPendingDeposit = item.type === "deposit" && item.status === "pending";
    const isPositive = item.type === "deposit" ? item.status === "confirmed" : Number(item.amount) >= 0;
    const unit = item.tokenSymbol || (item.currency === "usdt" ? "USDT" : t("points_unit"));
    const amountValue = item.currency === "usdt" ? formatNumber(item.amount, 9) : formatPoints(item.amount);
    const amountText = isPendingDeposit
      ? t("deposit_pending_amount")
      : `${isPositive ? "+" : ""}${amountValue}`;
    const amountUnit = isPendingDeposit ? "" : item.currency === "usdt"
      ? `<span class="ledgerUnit usdtAmountUnit">${usdtTokenIconMarkup()}${escapeHTML(unit)}</span>`
      : `<span class="ledgerUnit">${escapeHTML(unit)}${tokenIconMarkup()}</span>`;
    const icon = (LEDGER_TYPE_UI[item.type] || {}).icon || "🔸";
    const desc = item.description || t(`history_type_${item.type}`);
    const referralMeta = item.type === "referral_commission"
      ? `${t("history_referral_level", { n: item.referralLevel || "—" })} · ${Number(item.commissionRatePercent || 0)}%`
      : item.type === "referral_initial" ? t("history_referral_initial") : "";
    const transactionMeta = item.transactionId ? `${t("history_txid_label")} ${truncateMiddle(item.transactionId, 5, 5)}` : "";
    const depositStatusMeta = item.type === "deposit"
      ? t(item.status === "confirmed" ? "history_status_confirmed" : item.status === "rejected" ? "history_status_rejected" : "history_status_pending")
      : "";
    const earningMeta = item.earningTransactionId ? `${t("history_source_earning")} ${truncateMiddle(item.earningTransactionId, 5, 5)}` : "";
    const referralUsersMeta = item.sourceUserId || item.recipientUserId
      ? `${t("history_source_user")} ${truncateMiddle(String(item.sourceUserId || "—"), 5, 5)} · ${t("history_recipient_user")} ${truncateMiddle(String(item.recipientUserId || "—"), 5, 5)}`
      : "";

    return `
      <div class="ledgerRow">
        <div class="ledgerIcon">${icon}</div>
        <div class="ledgerBody">
          <div class="ledgerDesc">${escapeHTML(desc)}</div>
          <div class="historyMeta">${timeAgo(item.transactionAt || item.verifiedAt || item.createdAt)}${depositStatusMeta ? ` · ${escapeHTML(depositStatusMeta)}` : ""}${referralMeta ? ` · ${escapeHTML(referralMeta)}` : ""}${transactionMeta ? ` · ${escapeHTML(transactionMeta)}` : ""}${earningMeta ? ` · ${escapeHTML(earningMeta)}` : ""}${referralUsersMeta ? ` · ${escapeHTML(referralUsersMeta)}` : ""}</div>
        </div>
        <div class="ledgerAmount ${isPendingDeposit ? "" : isPositive ? "positive" : "negative"}">${escapeHTML(amountText)}${amountUnit}</div>
      </div>`;
  }).join("");

  return `
    <div class="profileHistoryView">
    <div class="sectionHeader">
      <button class="sectionMore" type="button" onclick="setProfileView('menu')">${t("referral_back")}</button>
      <h2 class="sectionTitle">${t("history_page_title")}</h2>
      <span></span>
    </div>

    <div class="card" style="padding:0">
      ${historyLoadError
        ? `<div class="emptyState"><div class="emptyIcon">⚠️</div><div class="emptyDesc">${t("history_load_error")}</div><button class="secondaryBtn" type="button" onclick="retryHistory()">${t("retry_button")}</button></div>`
        : historyList.length === 0
          ? `<div class="emptyState"><div class="emptyIcon">🧾</div><div class="emptyDesc">${t("history_empty")}</div></div>`
        : rows
      }
    </div>

    ${historyLoadError && historyList.length ? `<div class="emptyDesc" role="alert">${t("history_load_error")} <button class="secondaryBtn" type="button" onclick="loadMoreHistory()">${t("retry_button")}</button></div>` : ""}
    ${historyHasMore ? `<button class="loadMoreBtn" id="historyLoadMoreBtn" type="button" onclick="loadMoreHistory()">${t("history_load_more")}</button>` : ""}
    </div>
  `;
}

async function loadVipPlans() {
  if (state.vipLoading) return false;
  state.vipLoading = true;
  state.vipError = "";
  try {
    const data = await api("/api/points/vip/plans");
    state.vipPlans = Array.isArray(data?.plans) ? data.plans : [];
    state.vipSubscriptions = Array.isArray(data?.subscriptions) ? data.subscriptions : [];
    state.vip0Claimed = data?.vip0Claimed === true;
    if (data?.upBalance != null || data?.points != null) state.points = upBalanceFromResponse(data, 0);
    const serverNow = Date.parse(data?.serverNow || "");
    state.vipServerOffsetMs = Number.isFinite(serverNow) ? serverNow - Date.now() : 0;
    state.vipDataLoaded = true;
    return true;
  } catch (error) {
    console.warn("VIP plans failed:", error);
    state.vipError = translateServerMessage(error.code, error.message) || t("vip_error");
    state.vipDataLoaded = false;
    return false;
  } finally {
    state.vipLoading = false;
  }
}

function formatVipCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return days > 0
    ? `${days}d ${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

let vipCountdownTimer = null;
let vipCountdownRefreshPending = false;
const vipPurchasingPlanNumbers = new Set();
let vipSelectedCategory = "starter";
let vipSubscriptionFilter = "active";
let vipMiningStatusPromise = null;
let vipMiningTickerTimer = null;
let vipMiningSyncTimer = null;
let vipMiningClaimBusy = false;

function setVipPlanCategory(category) {
  if (!["starter", "pro", "ultimate"].includes(category)) return;
  vipSelectedCategory = category;
  if ((state.activeTab === "profile" && profileView === "vip") || state.activeTab === "vip") {
    const content = $("#content");
    if (content) content.innerHTML = renderProfileVip();
    startVipCountdown();
  }
}
window.setVipPlanCategory = setVipPlanCategory;

function setVipSubscriptionFilter(filter) {
  if (!["active", "expired"].includes(filter)) return;
  vipSubscriptionFilter = filter;
  if ((state.activeTab === "profile" && profileView === "vip") || state.activeTab === "vip") {
    const content = $("#content");
    if (content) content.innerHTML = renderProfileVip();
    startVipCountdown();
  }
}
window.setVipSubscriptionFilter = setVipSubscriptionFilter;

function isVipMiningHubVisible() {
  return state.activeTab === "vip" || (state.activeTab === "profile" && profileView === "vip");
}

async function loadVipMiningStatus({ force = false } = {}) {
  if (vipMiningStatusPromise && !force) return vipMiningStatusPromise;
  state.vipMiningLoading = true;
  state.vipMiningError = "";
  const request = (async () => {
    try {
      const data = await api("/api/mining/status");
      const mining = data?.vipMining || data?.mining;
      if (!mining || !Array.isArray(mining.activeMiners)) throw new Error(t("vip_mining_error"));
      state.vipMining = mining;
      const serverNow = Date.parse(mining.serverNow || "");
      if (Number.isFinite(serverNow)) state.vipServerOffsetMs = serverNow - Date.now();
      return true;
    } catch (error) {
      state.vipMiningError = translateServerMessage(error.code, error.message) || t("vip_mining_error");
      console.warn("VIP mining status failed:", error);
      return false;
    } finally {
      state.vipMiningLoading = false;
    }
  })();
  let sharedRequest;
  sharedRequest = request.finally(() => {
    if (vipMiningStatusPromise === sharedRequest) vipMiningStatusPromise = null;
  });
  vipMiningStatusPromise = sharedRequest;
  return sharedRequest;
}

async function loadTeamBoostStatus() {
  state.teamBoostLoading = true;
  state.teamBoostError = "";
  try {
    const data = await api("/api/team-boost/status");
    state.teamBoost = data?.teamBoost || null;
    return true;
  } catch (error) {
    state.teamBoostError = translateServerMessage(error.code, error.message) || t("team_boost_error", {}, "Team Boost Miner status unavailable.");
    return false;
  } finally {
    state.teamBoostLoading = false;
  }
}

async function activateTeamBoost() {
  if (state.teamBoostBusy || !state.teamBoost?.availableActivations) return;
  state.teamBoostBusy = true;
  try {
    await api("/api/team-boost/activate", { method: "POST", body: { count: state.teamBoost.availableActivations } });
    await loadTeamBoostStatus();
  } catch (error) {
    state.teamBoostError = translateServerMessage(error.code, error.message) || error.message || t("team_boost_error");
  } finally {
    state.teamBoostBusy = false;
    if (isVipMiningHubVisible()) { const content = $("#content"); if (content) content.innerHTML = renderProfileVip(); }
  }
}
window.activateTeamBoost = activateTeamBoost;

async function claimTeamBoost() {
  if (state.teamBoostBusy) return;
  state.teamBoostBusy = true;
  try {
    await api("/api/team-boost/claim", { method: "POST", body: {} });
    await Promise.all([loadTeamBoostStatus(), loadUserData({ force: true })]);
  } catch (error) {
    state.teamBoostError = translateServerMessage(error.code, error.message) || error.message || t("team_boost_error");
  } finally {
    state.teamBoostBusy = false;
    if (isVipMiningHubVisible()) { const content = $("#content"); if (content) content.innerHTML = renderProfileVip(); }
  }
}
window.claimTeamBoost = claimTeamBoost;

function formatTeamBoostCountdown(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(total / 86400)}d ${String(Math.floor((total % 86400) / 3600)).padStart(2, "0")}h ${String(Math.floor((total % 3600) / 60)).padStart(2, "0")}m`;
}

function vipMiningLiveValues(nowMs = Date.now() + Number(state.vipServerOffsetMs || 0)) {
  const mining = state.vipMining || {};
  const cycle = mining.cycle || {};
  if (cycle.status === 'idle' || cycle.status === 'active' || cycle.status === 'ready') {
    const dailyRate = Math.max(0, Number(cycle.dailyRate) || 0);
    const serverNowMs = Date.parse(cycle.serverNow || mining.serverNow || '') || nowMs;
    const cycleStartMs = Date.parse(cycle.cycleStartedAt || '') || serverNowMs;
    const cycleEndMs = Date.parse(cycle.cycleEndsAt || '') || serverNowMs;
    const cycleDurationSeconds = Math.max(1, (cycleEndMs - cycleStartMs) / 1000);
    const elapsedSeconds = Math.max(0, Math.min(cycleDurationSeconds, (nowMs - cycleStartMs) / 1000));
    const serverElapsedSeconds = Math.max(0, Math.min(cycleDurationSeconds, (serverNowMs - cycleStartMs) / 1000));
    const perSecondRate = Number(cycle.perSecondRate) || dailyRate * 0.25 / cycleDurationSeconds;
    const targetPoints = Math.max(0, Number(cycle.cycleTargetPoints) || dailyRate * 0.25);
    const baseAccrued = Math.max(0, Number(cycle.accruedPoints) || 0);
    const serverAccrued = Math.min(targetPoints, baseAccrued);
    const accrued = Math.min(targetPoints, Math.max(0, serverAccrued + perSecondRate * (elapsedSeconds - serverElapsedSeconds)));
    const remainingSeconds = Math.max(0, (cycleEndMs - nowMs) / 1000);
    const cycleStatus = cycle.status === 'idle' ? 'idle' : remainingSeconds <= 0 ? 'ready' : 'active';
    return {
      accrued: Number(accrued.toFixed(6)),
      activeMinerCount: Number(cycle.activeMinerCount) || 0,
      dailyRate,
      hourlyRate: dailyRate / 24,
      perSecondRate,
      cycleStatus,
      remainingSeconds,
      cycleProgressPercent: Math.min(100, Math.max(0, elapsedSeconds / cycleDurationSeconds * 100)),
      cycleEndsAt: cycle.cycleEndsAt || null
    };
  }
  const serverNow = Date.parse(mining.serverNow || "");
  const statusTime = Number.isFinite(serverNow) ? serverNow : nowMs;
  const activeMiners = Array.isArray(mining.activeMiners) ? mining.activeMiners : [];
  let accrued = Math.max(0, Number(mining.pendingCompletedPoints) || 0);
  let dailyRate = 0;
  let activeMinerCount = 0;
  for (const miner of activeMiners) {
    const endAt = Date.parse(miner.endAt || "");
    if (!Number.isFinite(endAt) || nowMs >= endAt) continue;
    const rate = Math.max(0, Number(miner.dailyRate) || 0);
    const nextAccrualAt = Date.parse(miner.nextAccrualAt || "");
    const tickerStart = Number.isFinite(nextAccrualAt) ? Math.max(statusTime, nextAccrualAt) : statusTime;
    const liveSeconds = Math.max(0, (Math.min(nowMs, endAt) - tickerStart) / 1000);
    accrued += Math.max(0, Number(miner.accruedPoints) || 0) + rate * liveSeconds / 86400;
    dailyRate += rate;
    activeMinerCount += 1;
  }
  return {
    accrued: Number(accrued.toFixed(6)),
    activeMinerCount,
    dailyRate,
    hourlyRate: dailyRate / 24,
    perSecondRate: dailyRate / 86400
  };
}

function vipMinerRemainingValues(miner, nowMs = Date.now() + Number(state.vipServerOffsetMs || 0)) {
  const startAt = Date.parse(miner?.startAt || "");
  const endAt = Date.parse(miner?.endAt || "");
  const durationMs = Number.isFinite(startAt) && Number.isFinite(endAt) ? Math.max(0, endAt - startAt) : 0;
  if (!durationMs) {
    return {
      daysRemaining: Math.max(0, Number(miner?.daysRemaining) || 0),
      remainingPercent: Math.max(0, Math.min(100, Number(miner?.remainingPercent) || 0))
    };
  }
  const remainingMs = Math.max(0, Math.min(durationMs, endAt - nowMs));
  return {
    daysRemaining: Math.ceil(remainingMs / 86400000),
    remainingPercent: Math.max(0, Math.min(100, Math.round(remainingMs / durationMs * 100)))
  };
}

function tickVipMiningConsole() {
  if (!isVipMiningHubVisible() || !state.vipMining) return;
  const live = vipMiningLiveValues();
  const earned = document.querySelector("[data-vip-mining-earned]");
  const count = document.querySelector("[data-vip-miner-count]");
  const daily = document.querySelector("[data-vip-mining-daily]");
  const hourly = document.querySelector("[data-vip-mining-hourly]");
  const perSecond = document.querySelector("[data-vip-mining-second]");
  const cycleCountdown = document.querySelector("[data-vip-mining-cycle-countdown]");
  const cycleStatus = document.querySelector("[data-vip-mining-cycle-status]");
  const claimAmount = document.querySelector("[data-vip-mining-claim-amount]");
  const claimButton = document.querySelector("[data-vip-mining-claim]");
  const ring = document.querySelector("[data-vip-mining-ring]");
  if (earned) earned.textContent = formatNumber(live.accrued, 6);
  if (count) count.textContent = formatNumber(live.activeMinerCount);
  if (daily) daily.textContent = `+${formatNumber(live.dailyRate, 2)} UP/day`;
  if (hourly) hourly.textContent = `+${formatNumber(live.hourlyRate, 4)} UP/hr`;
  if (perSecond) perSecond.textContent = `+${formatNumber(live.perSecondRate, 6)} UP/s`;
  if (cycleCountdown) cycleCountdown.textContent = live.cycleStatus === "idle" ? "--:--:--" : t("vip_mining_claim_wait", { time: formatMiningDuration(live.remainingSeconds) }, `Claim in ${formatMiningDuration(live.remainingSeconds)}`);
  if (cycleStatus) cycleStatus.textContent = live.cycleStatus === "ready" ? t("vip_mining_cycle_ready", {}, "Ready to claim") : live.cycleStatus === "active" ? t("vip_mining_cycle_active", {}, "Mining in progress") : t("vip_mining_cycle_idle", {}, "Start a new cycle");
  if (claimAmount) claimAmount.textContent = live.cycleStatus === "ready"
    ? `${formatNumber(live.accrued, 6)} UP`
    : t("vip_mining_claim_wait", { time: formatMiningDuration(live.remainingSeconds) }, "Claim when ready");
  if (claimButton) claimButton.disabled = vipMiningClaimBusy || live.cycleStatus !== "ready" || live.accrued <= 0 || state.readModelStale || !state.financialDataConfirmed || !state.membershipDataConfirmed;
  if (ring) {
    ring.style.setProperty("--vip-progress", `${live.cycleProgressPercent}%`);
    ring.setAttribute("aria-valuenow", String(Math.round(live.cycleProgressPercent)));
    ring.setAttribute("aria-valuetext", t("vip_mining_progress_accessible", { n: formatNumber(live.cycleProgressPercent) }));
  }

  document.querySelectorAll("[data-vip-miner-progress]").forEach(fill => {
    const row = fill.closest("[data-vip-miner-row]");
    if (!row) return;
    const remaining = vipMinerRemainingValues(row.dataset);
    const track = row.querySelector("[role='progressbar']");
    const percent = row.querySelector("[data-vip-miner-percent]");
    const days = row.querySelector("[data-vip-miner-days]");
    fill.style.width = `${remaining.remainingPercent}%`;
    if (track) {
      track.setAttribute("aria-valuenow", String(remaining.remainingPercent));
      track.setAttribute("aria-valuetext", t("vip_mining_remaining_accessible", {
        percent: formatNumber(remaining.remainingPercent),
        days: formatNumber(remaining.daysRemaining)
      }));
    }
    if (percent) percent.textContent = t("vip_mining_remaining_percent", { n: formatNumber(remaining.remainingPercent) });
    if (days) days.textContent = t("vip_mining_remaining_days", { n: formatNumber(remaining.daysRemaining) });
  });
}

function stopVipMiningTicker() {
  if (vipMiningTickerTimer) {
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(vipMiningTickerTimer);
    else clearTimeout(vipMiningTickerTimer);
  }
  if (vipMiningSyncTimer) clearInterval(vipMiningSyncTimer);
  vipMiningTickerTimer = null;
  vipMiningSyncTimer = null;
}

function startVipMiningTicker() {
  stopVipMiningTicker();
  if (!isVipMiningHubVisible()) return;
  const animate = () => {
    if (!isVipMiningHubVisible() || !state.vipMining) {
      vipMiningTickerTimer = null;
      return;
    }
    tickVipMiningConsole();
    vipMiningTickerTimer = typeof requestAnimationFrame === "function"
      ? requestAnimationFrame(animate)
      : setTimeout(animate, 250);
  };
  animate();
  vipMiningSyncTimer = setInterval(() => {
    void loadVipMiningStatus({ force: true }).then(tickVipMiningConsole);
  }, 60000);
}

async function retryVipMiningStatus() {
  await loadVipMiningStatus({ force: true });
  if (!isVipMiningHubVisible()) return;
  const content = $("#content");
  if (content) content.innerHTML = renderProfileVip();
  startVipCountdown();
  startVipMiningTicker();
}
window.retryVipMiningStatus = retryVipMiningStatus;

function stopVipCountdown() {
  if (vipCountdownTimer) clearInterval(vipCountdownTimer);
  vipCountdownTimer = null;
  vipCountdownRefreshPending = false;
}

async function tickVipCountdowns() {
  if ((state.activeTab !== "profile" && state.activeTab !== "vip") || (state.activeTab === "profile" && profileView !== "vip")) return;
  let shouldRefresh = false;
  document.querySelectorAll("[data-vip-countdown]").forEach(element => {
    const target = Date.parse(element.dataset.vipCountdown || "");
    if (!Number.isFinite(target)) return;
    const remaining = target - (Date.now() + Number(state.vipServerOffsetMs || 0));
    if (remaining <= 0) {
      element.textContent = "00:00:00";
      shouldRefresh = true;
    } else {
      element.textContent = formatVipCountdown(remaining);
    }
  });
  if (!shouldRefresh || vipCountdownRefreshPending) return;
  vipCountdownRefreshPending = true;
  const loaded = await loadVipPlans();
  vipCountdownRefreshPending = false;
  if (loaded && ((state.activeTab === "profile" && profileView === "vip") || state.activeTab === "vip")) {
    const content = $("#content");
    if (content) content.innerHTML = renderProfileVip();
    startVipCountdown();
  }
}

function startVipCountdown() {
  stopVipCountdown();
  if ((state.activeTab !== "profile" && state.activeTab !== "vip") || (state.activeTab === "profile" && profileView !== "vip")) return;
  void tickVipCountdowns();
  vipCountdownTimer = setInterval(tickVipCountdowns, 1000);
}

function renderVipMiningConsole() {
  if (!state.vipMining) {
    const message = state.vipMiningLoading ? t("vip_mining_loading") : escapeHTML(state.vipMiningError || t("vip_mining_error"));
    return `<section class="vipMiningConsole vipMiningConsole--empty" role="status" aria-live="polite"><div class="vipMiningHeader"><img class="vipMiningEmblem" src="img/gramup-logo-cube-transparent.png" alt="Gramup UP"><div><span class="vipMiningKicker">USDTUP MINERS</span><h2>${t("vip_mining_title")}</h2></div></div><p>${message}</p>${state.vipMiningLoading ? "" : `<button class="vipMiningRetry" type="button" onclick="retryVipMiningStatus()">${t("vip_mining_retry")}</button>`}</section>`;
  }
  const mining = state.vipMining;
  const live = vipMiningLiveValues();
  const cycle = mining.cycle || {};
  const miners = (mining.activeMiners || []).map(miner => {
    const remaining = vipMinerRemainingValues(miner);
    const minerName = miner.displayName || minerDisplayName(miner.planNumber);
    const remainingText = t("vip_mining_remaining_accessible", {
      percent: formatNumber(remaining.remainingPercent),
      days: formatNumber(remaining.daysRemaining)
    });
    return `
    <article class="vipMiningMinerRow" data-vip-miner-row data-start-at="${escapeHTML(miner.startAt || "")}" data-end-at="${escapeHTML(miner.endAt || "")}" data-days-remaining="${remaining.daysRemaining}" data-remaining-percent="${remaining.remainingPercent}">
      <div class="vipMiningMinerTop"><span class="vipMiningMinerMark"><img src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></span><span class="vipMiningMinerName">${minerName}</span></div>
      <div class="vipMiningMinerRates"><span>+${formatNumber(miner.dailyRate, 2)} UP/day</span><span>+${formatNumber((Number(miner.dailyRate) || 0) / 86400, 6)} UP/s</span></div>
      <div class="vipMiningProgressMeta"><span data-vip-miner-percent>${t("vip_mining_remaining_percent", { n: formatNumber(remaining.remainingPercent) })}</span><span>${t("vip_mining_duration", { n: formatPoints(miner.durationDays) })}</span><span data-vip-miner-days>${t("vip_mining_remaining_days", { n: formatNumber(remaining.daysRemaining) })}</span></div>
      <div class="vipMiningProgressTrack" role="progressbar" aria-label="${escapeHTML(remainingText)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${remaining.remainingPercent}" aria-valuetext="${escapeHTML(remainingText)}"><span class="vipMiningProgressFill" data-vip-miner-progress style="width:${remaining.remainingPercent}%"></span></div>
    </article>`;
  }).join("");
  const noMiners = live.activeMinerCount === 0;
  const cycleLabel = live.cycleStatus === "ready"
    ? t("vip_mining_cycle_ready", {}, "Ready to claim")
    : live.cycleStatus === "active"
      ? t("vip_mining_cycle_active", {}, "Mining in progress")
      : t("vip_mining_cycle_idle", {}, "Start a new cycle");
  const cycleTime = live.cycleStatus === "idle" ? "--:--:--" : formatMiningDuration(live.remainingSeconds);
  const claimMarkup = live.cycleStatus === "idle"
    ? `<button class="vipMiningClaim vipMiningClaim--primary" type="button" data-vip-mining-start onclick="startVipMining()" ${state.readModelStale || !state.financialDataConfirmed || !state.membershipDataConfirmed ? "disabled" : ""}><span>${t("vip_mining_start", {}, "Start Mining")}</span><b>06:00:00</b></button>`
    : `<button class="vipMiningClaim ${live.cycleStatus === "ready" ? "vipMiningClaim--ready" : ""}" type="button" data-vip-mining-claim onclick="claimVipMining()" ${vipMiningClaimBusy || live.cycleStatus !== "ready" || live.accrued <= 0 || state.readModelStale || !state.financialDataConfirmed || !state.membershipDataConfirmed ? "disabled" : ""}><span>${vipMiningClaimBusy ? t("vip_mining_claiming") : live.cycleStatus === "ready" ? t("vip_mining_claim_restart", {}, "Claim & Restart Mining") : t("vip_mining_claim", {}, "Claim UP")}</span><b data-vip-mining-claim-amount>${live.cycleStatus === "ready" ? `${formatNumber(live.accrued, 6)} UP` : t("vip_mining_claim_wait", { time: cycleTime }, `Claim in ${cycleTime}`)}</b></button>`;
  return `<section class="vipMiningConsole vipMiningConsole--focused" aria-label="${escapeHTML(t("vip_mining_title"))}">
    <div class="vipMiningBalance"><span>${t("vip_mining_balance", {}, "Balance")}</span><strong>${formatNumber(state.points, 2)} <em>UP</em></strong><b>⚡ ${formatNumber(live.hourlyRate, 2)} UP ${t("vip_mining_per_hour", {}, "per hour")}</b></div>
    <div class="vipMiningCore">
      <div class="vipMiningRing" data-vip-mining-ring role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(live.cycleProgressPercent)}" aria-valuetext="${escapeHTML(t("vip_mining_progress_accessible", { n: formatNumber(live.cycleProgressPercent) }))}" style="--vip-progress:${live.cycleProgressPercent}%">
        <div class="vipMiningOrb"><img src="img/gramup-logo-cube-transparent.png" alt="Gramup UP"></div>
        <div class="vipMiningCoreStatus"><i aria-hidden="true"></i><span data-vip-mining-cycle-status>${cycleLabel}</span></div>
      </div>
    </div>
    <div class="vipMiningEarned"><span>${t("vip_mining_mined_so_far", {}, "Mined so far")}</span><strong><b data-vip-mining-earned>${formatNumber(live.accrued, 6)}</b>+ <em>UP</em></strong></div>
    <div class="vipMiningClaimWrap">${claimMarkup}<small>${live.cycleStatus === "ready" ? t("vip_mining_claim_ready", {}, "Claim your mined UP") : `<span data-vip-mining-cycle-countdown>${t("vip_mining_claim_wait", { time: cycleTime }, `Claim in ${cycleTime}`)}</span>`}</small></div>
    <div class="vipMiningCompactStats"><span><b data-vip-miner-count>${formatNumber(live.activeMinerCount)}</b> ${t("vip_mining_active_miners")}</span><span><b data-vip-mining-daily>+${formatNumber(live.dailyRate, 2)} UP/day</b></span><span><b data-vip-mining-second>+${formatNumber(live.perSecondRate, 6)} UP/s</b></span></div>
    <h3 class="vipMiningSectionTitle">${t("vip_mining_active_miners")}</h3>
    ${noMiners ? `<div class="vipMiningEmpty">${t("vip_mining_empty")}</div>` : `<div class="vipMiningMinerList">${miners}</div>`}
    <p class="vipMiningFootnote">${t("vip_mining_precision_note")}</p>
  </section>`;
}

function vipSubscriptionArchiveState(subscription, nowMs = Date.now() + Number(state.vipServerOffsetMs || 0)) {
  const status = String(subscription?.status || "").toLowerCase();
  const startAt = Date.parse(subscription?.startAt || "");
  const endAt = Date.parse(subscription?.endAt || "");
  if (!Number.isFinite(startAt) || !Number.isFinite(endAt)) return "review";

  const reserveLiability = Math.max(0, Number(subscription?.reserveLiabilityPoints) || 0);
  const reservePaid = Math.max(0, Number(subscription?.reservePaidPoints) || 0);
  const rewardTotal = Math.max(0, Number(subscription?.totalRewardPoints) || 0);
  const rewardPaid = Math.max(0, Number(subscription?.claimedRewardPoints) || 0)
    + Math.max(0, Number(subscription?.miningPaidPoints) || 0);
  const outstanding = reserveLiability > 0
    ? Math.max(0, reserveLiability - reservePaid)
    : Math.max(0, rewardTotal - rewardPaid);

  if (status === "completed" && endAt > nowMs && outstanding > 0.01) return "review";
  const claimsComplete = Number(subscription?.totalClaims) > 0
    && Number(subscription?.claimsCompleted) >= Number(subscription.totalClaims);
  const reserveComplete = reserveLiability > 0 && reservePaid >= reserveLiability - 0.01;
  if (["completed", "cancelled"].includes(status) || endAt <= nowMs || claimsComplete || reserveComplete) return "ended";
  return null;
}

function renderVipExpiredPlans(subscriptions = []) {
  const nowMs = Date.now() + Number(state.vipServerOffsetMs || 0);
  const pastPlans = (Array.isArray(subscriptions) ? subscriptions : [])
    .map(subscription => ({ subscription, archiveState: vipSubscriptionArchiveState(subscription, nowMs) }))
    .filter(item => item.archiveState)
    .sort((a, b) => Date.parse(b.subscription.purchasedAt || b.subscription.startAt || "")
      - Date.parse(a.subscription.purchasedAt || a.subscription.startAt || ""));
  const cards = pastPlans.map(({ subscription, archiveState }) => {
    const purchasedAtMs = Date.parse(subscription.purchasedAt || subscription.startAt || "");
    const purchasedDate = Number.isFinite(purchasedAtMs)
      ? new Date(purchasedAtMs).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
      : t("vip_date_unavailable");
    const purchasedIso = Number.isFinite(purchasedAtMs) ? new Date(purchasedAtMs).toISOString() : "";
    const planTitle = subscription.displayName || minerDisplayName(subscription.planNumber);
    const durationDays = Math.max(0, Number(subscription.durationDays) || 0);
    return `<article class="vipExpiredPlan" data-vip-expired-plan="${escapeHTML(subscription.id || "")}">
      <div class="vipExpiredPlanTop"><h4>${escapeHTML(planTitle)}</h4><span class="vipExpiredPlanBadge ${archiveState === "review" ? "vipExpiredPlanBadge--review" : ""}">${t(archiveState === "review" ? "vip_plan_needs_review" : "vip_plan_ended")}</span></div>
      <div class="vipExpiredPlanMeta"><div><span>${t("vip_purchased_on")}</span><time ${purchasedIso ? `datetime="${purchasedIso}"` : ""}>${escapeHTML(purchasedDate)}</time></div><div><span>${t("vip_total_duration")}</span><b>${durationDays ? t("vip_plan_duration_value", { n: formatPoints(durationDays) }) : t("vip_date_unavailable")}</b></div></div>
    </article>`;
  }).join("");

  return `<section class="vipExpiredPlans" aria-label="${escapeHTML(t("vip_expired_plans_title"))}">
    <header class="vipExpiredPlansHeading"><h3>${t("vip_expired_plans_title")}</h3><span>${formatPoints(pastPlans.length)}</span></header>
    ${cards ? `<div class="vipExpiredPlansList">${cards}</div>` : `<p class="vipExpiredPlansEmpty">${t("vip_expired_plans_empty")}</p>`}
  </section>`;
}

function renderTeamBoostCard() {
  const data = state.teamBoost;
  if (!data) return `<section class="teamBoostCard"><h3>${t("team_boost_title", {}, "Team Boost Miner")}</h3><p>${escapeHTML(state.teamBoostLoading ? t("team_boost_loading", {}, "Loading…") : state.teamBoostError || t("team_boost_unavailable", {}, "Unavailable"))}</p></section>`;
  const instances = Array.isArray(data.instances) ? data.instances : [];
  const active = instances.filter(item => item.status === "active");
  const ready = active.reduce((sum, item) => sum + (Number(item.accruedTokens) || 0), 0);
  const row = data.qualifications?.find(item => !item.isQualified) || data.qualifications?.[0];
  const checks = row ? [row.channelJoined, row.walletConnected, row.freeMinerActivatedCount >= 1 && row.claimedCount >= 1] : [];
  const labels = ["team_boost_check_channel", "team_boost_check_wallet", "team_boost_check_free_claim"];
  return `<section class="teamBoostCard" aria-label="${escapeHTML(t("team_boost_title", {}, "Team Boost Miner"))}">
    <div class="teamBoostHeader"><div class="teamBoostIdentity"><span class="teamBoostMark" aria-hidden="true">⛏</span><div><span class="teamBoostKicker">TEAM BOOST</span><h3>${t("team_boost_title", {}, "Team Boost Miner")}</h3></div></div><strong>+30 UP/day</strong></div>
    <p class="teamBoostSub">${t("team_boost_subtitle", {}, "Qualify 10 successful referrals to activate a 10-day miner.")}</p>
    <div class="teamBoostProgress"><span>${t("team_boost_progress", { x: data.progressToNext || 0, n: data.progressTotal || 10 }, `${data.progressToNext || 0}/${data.progressTotal || 10} qualified referrals`)}</span><b>${data.availableActivations || 0} ${t("team_boost_ready", {}, "ready")}</b></div>
    ${row ? `<div class="teamBoostChecks">${checks.map((ok, index) => `<span class="${ok ? "isDone" : ""}">${ok ? "✓" : "○"} ${t(labels[index], {}, ["Official channel", "2 active tasks", "Free Miner", "Mining claim", "3 active days"][index])}</span>`).join("")}</div>` : ""}
    <div class="teamBoostInstances">${active.length ? active.map(item => `<div><span>#${escapeHTML(String(item.id).slice(-6))}</span><b>${formatNumber(item.accruedTokens || 0, 6)} / 300 UP</b><small>${formatTeamBoostCountdown(item.remainingSeconds)}</small></div>`).join("") : `<p>${t("team_boost_no_instances", {}, "No active Team Boost miners yet.")}</p>`}</div>
    <div class="teamBoostActions">${data.availableActivations ? `<button type="button" class="teamBoostButton" onclick="activateTeamBoost()" ${state.teamBoostBusy ? "disabled" : ""}>${t("team_boost_activate", {}, "Activate miner")}</button>` : ""}${ready > 0 ? `<button type="button" class="teamBoostButton teamBoostButton--claim" onclick="claimTeamBoost()" ${state.teamBoostBusy ? "disabled" : ""}>${t("team_boost_claim", {}, "Collect")} ${formatNumber(ready, 6)} UP</button>` : ""}</div>
  </section>`;
}

function renderProfileVip() {
  const plans = state.vipPlans || [];
  const subscriptions = state.vipSubscriptions || [];
  const getPlanCategory = planNumber => Number(planNumber) <= 3 ? "starter" : Number(planNumber) <= 7 ? "pro" : "ultimate";
  const visiblePlans = plans.filter(plan => getPlanCategory(plan.planNumber) === vipSelectedCategory)
    .sort((left, right) => Number(left.planNumber) - Number(right.planNumber));
  const themeByPlan = { 0: "cyan", 1: "bronze", 2: "silver", 3: "gold", 4: "neon", 5: "cyan", 6: "sapphire", 7: "emerald", 8: "ruby", 9: "emerald", 10: "ultimate" };
  const iconByPlan = { 0: "⛏", 1: "◈", 2: "✦", 3: "♛", 4: "✦", 5: "⬡", 6: "✧", 7: "◆", 8: "♦", 9: "⬦", 10: "♛" };
  const proArtworkByPlan = { 4: "vip-pro-neon-crystal.webp", 5: "vip-pro-platinum-crystal.webp", 6: "vip-pro-sapphire-crystal.webp", 7: "vip-pro-emerald-crystal.webp" };
  const proCardThemeByPlan = { 4: "neon", 5: "platinum", 6: "sapphire", 7: "emerald" };
  const planCards = visiblePlans.map(plan => {
    const planNumber = Number(plan.planNumber);
    const planName = String(plan.displayName || minerDisplayName(plan.planNumber));
    const normalizedPlanName = planName.toLowerCase();
    const isFreeVip0 = planNumber === 0;
    const freeSubscription = isFreeVip0 ? subscriptions.find(subscription => Number(subscription.planNumber) === 0) : null;
    const freeClaimed = isFreeVip0 && (state.vip0Claimed || Boolean(freeSubscription));
    const freeActive = isFreeVip0 && freeSubscription?.status === "active";
    const freeDaysRemaining = Math.max(0, Number(freeSubscription?.daysRemaining) || 0);
    const available = plan.enabled === true && plan.comingSoon !== true && (!isFreeVip0 || !freeClaimed);
    const canAfford = isFreeVip0 || Number(state.points) >= Number(plan.pricePoints);
    const neededPoints = Math.max(0, Number(plan.pricePoints) - (Number(state.points) || 0));
    const isOwned = isFreeVip0 ? freeActive : subscriptions.some(subscription => Number(subscription.planNumber) === planNumber && subscription.status === "active");
    const theme = normalizedPlanName.includes("silver") ? "silver"
      : normalizedPlanName.includes("gold") ? "gold"
        : normalizedPlanName.includes("platinum") ? "ultimate"
          : themeByPlan[planNumber] || "sapphire";
    const isUltimate = planNumber >= 8;
    const ultimateMinerType = planNumber === 8 ? "obsidian" : planNumber === 9 ? "crown" : "imperial";
    const ultimateMinerArtworkByType = { obsidian: "img/miners/obsidian-miner-original.webp", crown: "img/miners/crown-miner-original.webp", imperial: "img/miners/ultimate-imperial-reference.webp" };
    const ultimateMinerIcon = planNumber === 8
      ? '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="m7 6 18 18M9 24 24 9"/><path d="m4 8 10 10M18 14l10 10"/></svg>'
      : '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 11 9 7l7 3 7-3 5 4-3 12H7L4 11Z"/><path d="m9 7 7 13L23 7M4 11h24M8 27h16"/></svg>';
    const ultimateMinerBadgeIcon = planNumber === 8
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M7 19 19 7"/><path d="m3 7 8 8M13 11l8 8"/></svg>'
      : planNumber === 9
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 8 4 3 5-6 5 6 4-3-2 11H5L3 8Zm3 14h12"/></svg>'
        : iconByPlan[planNumber] || "✦";
    const ultimateClass = isUltimate ? " vipPlanCard--ultimate" : "";
    const spotlightClass = [3, 6, 10].includes(planNumber) ? ` vipPlanCard--spotlight vipPlanCard--spotlight-${planNumber}` : "";
    const statusKey = isFreeVip0
      ? freeActive ? "vip0_active_remaining" : freeClaimed ? "vip0_claimed" : available ? "vip0_free" : "vip0_unavailable"
      : plan.comingSoon ? "vip_status_coming_soon"
      : !available ? "vip_status_inactive"
        : isOwned ? "vip_status_owned"
          : planNumber === 3 ? "vip_badge_popular"
            : planNumber === 6 ? "vip_badge_recommended"
              : planNumber === 10 ? "vip_badge_best_value" : "";
    const statusLabel = isFreeVip0 && freeActive
      ? t(statusKey, { n: formatPoints(freeDaysRemaining) })
      : statusKey ? t(statusKey) : "";
    const statusClass = (isOwned || (isFreeVip0 && freeClaimed)) ? "vipPlanBadge--owned"
      : planNumber === 3 ? "vipPlanBadge--popular"
        : planNumber === 6 ? "vipPlanBadge--recommended"
          : planNumber === 10 ? "vipPlanBadge--best-value" : "vipPlanBadge--status";
    const buttonLabel = isFreeVip0
      ? freeActive ? t("vip0_active_remaining", { n: formatPoints(freeDaysRemaining) }) : freeClaimed ? t("vip0_claimed") : available ? t("vip0_activate") : t("vip0_unavailable")
      : plan.comingSoon ? t("vip_status_coming_soon")
        : available ? (canAfford ? t("vip_buy") : t("vip_need_more_points", { n: formatPoints(neededPoints) }))
          : t("vip_status_inactive");
    const dailyAveragePoints = isFreeVip0
      ? Number(freeSubscription?.miningDailyRate ?? freeSubscription?.dailyRewardAveragePoints ?? plan.dailyMiningRatePoints ?? plan.miningDailyRate ?? 0)
      : plan.dailyRewardAveragePoints || (Number(plan.pricePoints) * Number(plan.monthlyRewardPercent) / 100 / Number(plan.durationDays));
    const displayedDurationDays = isFreeVip0 ? Number(freeSubscription?.durationDays ?? plan.durationDays) : Number(plan.durationDays);
    const isNewVipPolicy = plan.policyVersion === "v2_100d";
    const dailyTotalPayoutPoints = Number(plan.dailyTotalPayoutPoints || 0);
    const miningDailyRate = isFreeVip0 ? dailyAveragePoints : Number(plan.miningDailyRate ?? plan.dailyTotalPayoutPoints ?? dailyAveragePoints) || 0;
    const isProPlan = !isFreeVip0 && getPlanCategory(planNumber) === "pro";
    const dailyIncomePoints = miningDailyRate;
    const totalRewardPoints = Number(isNewVipPolicy ? plan.totalReceivedPoints : plan.totalRewardPoints) || 0;
    const isPurchasing = vipPurchasingPlanNumbers.has(planNumber);
    const artwork = normalizedPlanName.includes("bronze") ? "img/miners/bronze-miner.webp"
      : normalizedPlanName.includes("silver") ? "img/miners/silver-miner.png"
      : normalizedPlanName.includes("gold") ? "img/miners/gold-miner.png"
        : normalizedPlanName.includes("platinum") ? "img/miners/platinum-miner.png" : "";
    if (isProPlan) {
      const proArtwork = proArtworkByPlan[planNumber] || proArtworkByPlan[4];
      const proTheme = normalizedPlanName.includes("platinum") ? "platinum"
        : normalizedPlanName.includes("sapphire") ? "sapphire"
          : normalizedPlanName.includes("emerald") ? "emerald"
            : proCardThemeByPlan[planNumber] || "neon";
      const proStateLabel = (isOwned || !available) && statusKey ? statusLabel : "";
      const proTitleParts = planName.match(/^(.*?)\s+(Miner)$/i);
      const proTitleMarkup = proTitleParts
        ? `${escapeHTML(proTitleParts[1])} <span class="vipProMinerTitleType">${escapeHTML(proTitleParts[2])}</span>`
        : escapeHTML(planName);
      const proBadgeIcon = planNumber === 5
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 7 5 4 4-7 4 7 5-4-2 12H5L3 7Zm2 14h14"/></svg>'
        : planNumber === 4
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5L12 2Z"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14l3 4-10 10L2 11l3-4Zm0 0 7 14 7-14M2 11h20M9 7l3 4 3-4Z"/></svg>';
      return `
      <article class="vipPlanCard vipProMinerCard vipPlanCard--${theme} vipProMinerCard--${proTheme}" data-vip-plan="${planNumber}" data-pro-miner="${planNumber}">
        <div class="vipPlanGlow" aria-hidden="true"></div>
        <div class="vipProMinerHeader">
          <div class="vipPlanTitleWrap"><span class="vipPlanMark" aria-hidden="true">${proBadgeIcon}</span><div class="vipProMinerTitle">${proTitleMarkup}</div></div>
          ${proStateLabel ? `<span class="vipPlanBadge ${statusClass}">${proStateLabel}</span>` : ""}
        </div>
        <div class="vipProMinerBody">
          <div class="vipProMinerArtwork"><img src="img/${proArtwork}" alt="" loading="lazy" decoding="async"><span class="vipProMinerOrbit" aria-hidden="true"></span></div>
          <div class="vipProMinerStats">
            <div class="vipProMinerStat"><span class="vipProMinerStatIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 3v3m10-3v3M4 9h16M5 5h14v15H5z"/></svg></span><span>${t("vip_plan_duration_label")}</span><b>${t("vip_plan_duration_value", { n: formatPoints(displayedDurationDays) })}</b></div>
            <div class="vipProMinerStat"><span class="vipProMinerStatIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm-9 5 9 5 9-5m-9 5v10"/></svg></span><span>${t("vip_daily_total_label")}</span><b>${upRewardMarkup(dailyIncomePoints, false)}</b></div>
            <div class="vipProMinerStat"><span class="vipProMinerStatIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m6 3 12 0 4 6-10 12L2 9l4-6Zm-4 6h20M6 3l6 6 6-6"/></svg></span><span>${t("vip_plan_cost_label")}</span><b>${upRewardMarkup(plan.pricePoints, false)}</b></div>
          </div>
        </div>
        <div class="vipProMinerRate" role="img" aria-label="${t("vip_mining_package_rate")}: +${formatNumber(miningDailyRate, 2)} UP/day, +${formatNumber(miningDailyRate / 86400, 6)} UP/s">
          <span class="vipProMinerBolt" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M13.2 1.8 4.6 13h6.1l-.7 9.2L19.4 10h-6.2l1.1-8.2Z"/></svg></span>
          <b class="vipProMinerRateDaily">+${formatNumber(miningDailyRate, 2)} UP/day</b>
          <small class="vipProMinerRateSecond">+${formatNumber(miningDailyRate / 86400, 6)} UP/s</small>
          <span class="vipProMinerRateCaption"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20V4M3 20h18M6 16l4-5 3 3 5-8"/><path d="M14 6h4v4"/></svg><span>${t("vip_mining_package_rate")}</span></span>
        </div>
        <button type="button" class="vipPlanButton vipProMinerButton ${available ? (canAfford ? "vipPlanButton--primary" : "vipPlanButton--insufficient") : "vipPlanButton--secondary"}" ${available && canAfford && !isPurchasing ? "" : "disabled"} onclick="purchaseVipPlan(${planNumber})"><span class="vipProMinerButtonText">${isPurchasing ? t("vip_buying") : buttonLabel}</span><span class="vipProMinerArrow" aria-hidden="true">›</span></button>
      </article>`;
    }
    return `
      <article class="vipPlanCard vipPlanCard--${theme}${ultimateClass}${spotlightClass}" data-vip-plan="${planNumber}">
        <div class="vipPlanGlow" aria-hidden="true"></div>
        <div class="vipPlanHero">
          <div class="vipPlanVisual${isUltimate ? ` ultimateMinerVisual ultimateMinerVisual--${ultimateMinerType}` : ""}" aria-hidden="true">
            ${isUltimate ? `<img class="ultimateMinerArtwork" src="${ultimateMinerArtworkByType[ultimateMinerType]}" alt="" loading="lazy" decoding="async"><span class="ultimateMinerArtifact ultimateMinerArtifact--${ultimateMinerType}">${ultimateMinerIcon}</span>` : artwork ? `<img class="vipPlanArtwork" src="${artwork}" alt="">` : `<span class="vipPlanFallbackArt">${iconByPlan[planNumber] || "✦"}</span>`}
          </div>
          <div class="vipPlanHeroContent">
            <div class="vipPlanTopline">
              <div class="vipPlanTitleWrap${isUltimate ? " vipUltimateTitleWrap" : ""}"><span class="vipPlanMark" aria-hidden="true">${isUltimate ? ultimateMinerBadgeIcon : iconByPlan[planNumber] || "✦"}</span><div class="vipPlanTitle">${escapeHTML(planName)}</div></div>
              ${statusKey ? `<span class="vipPlanBadge ${statusClass}">${statusLabel}</span>` : ""}
            </div>
            <div class="vipPlanStats">
              <div class="vipPlanStat"><span>${t("vip_plan_cost_label")}</span><b>${isFreeVip0 ? t("vip0_free") : upRewardMarkup(plan.pricePoints, false)}</b></div>
              <div class="vipPlanStat"><span>${isFreeVip0 ? t("vip0_daily_rate_label") : t(isNewVipPolicy ? "vip_daily_total_label" : "vip_plan_profit_label")}</span><b>${isFreeVip0 ? upRewardMarkup(miningDailyRate, false) : isNewVipPolicy ? upRewardMarkup(dailyTotalPayoutPoints, false) : `${formatNumber(plan.monthlyRewardPercent, 2)}%`}</b></div>
              <div class="vipPlanStat"><span>${t("vip_plan_duration_label")}</span><b>${t("vip_plan_duration_value", { n: formatPoints(displayedDurationDays) })}</b></div>
            </div>
          </div>
        </div>
        <div class="vipPlanInfo">
          ${isFreeVip0 ? "" : `<div class="vipPlanMiningRate${isUltimate ? ` vipUltimateMiningRate vipUltimateMiningRate--${ultimateMinerType}` : ""}"><span>${t("vip_mining_package_rate")}</span><b>+${formatNumber(miningDailyRate, 2)} UP/day <small>+${formatNumber(miningDailyRate / 86400, 6)} UP/s</small></b></div>`}
          ${isNewVipPolicy || isFreeVip0 ? "" : `<div class="vipPlanDaily">${t("vip_daily_average", { n: formatPoints(dailyAveragePoints) })}</div>`}
          <button type="button" class="vipPlanButton ${available ? (canAfford ? "vipPlanButton--primary" : "vipPlanButton--insufficient") : "vipPlanButton--secondary"}" ${available && canAfford && !isPurchasing ? "" : "disabled"} onclick="${isFreeVip0 ? "activateVip0FreePlan()" : `purchaseVipPlan(${planNumber})`}">${isPurchasing ? (isFreeVip0 ? t("vip0_activating") : t("vip_buying")) : buttonLabel}${isUltimate ? '<span class="vipPlanArrow" aria-hidden="true">›</span>' : ""}</button>
        </div>
      </article>${isFreeVip0 ? renderTeamBoostCard() : ""}`;
  }).join("");

  const vipCatalogMarkup = `
    <section class="vipCatalog" aria-label="${t("vip_catalog_title")}">
      <div class="vipCatalogHeading"><h3>${t("vip_catalog_title")}</h3><p>${t("vip_intro")}</p></div>
      <div class="vipPlanTabs" role="tablist" aria-label="${t("vip_tier_tabs_label")}">
        <button type="button" class="vipTierTab" role="tab" aria-selected="${vipSelectedCategory === "starter"}" aria-controls="vipPlanGrid" onclick="setVipPlanCategory('starter')"><span>${t("vip_tier_starter")}</span><small>0–3</small></button>
        <button type="button" class="vipTierTab" role="tab" aria-selected="${vipSelectedCategory === "pro"}" aria-controls="vipPlanGrid" onclick="setVipPlanCategory('pro')"><span>${t("vip_tier_pro")}</span><small>4–7</small></button>
        <button type="button" class="vipTierTab" role="tab" aria-selected="${vipSelectedCategory === "ultimate"}" aria-controls="vipPlanGrid" onclick="setVipPlanCategory('ultimate')"><span>${t("vip_tier_ultimate")}</span><small>8–10</small></button>
      </div>
      <div class="vipPlanList" id="vipPlanGrid" role="tabpanel" aria-live="polite">${state.vipError ? `<div class="card"><div class="emptyDesc">${escapeHTML(state.vipError)}</div><button type="button" class="secondaryBtn" onclick="retryVipPlans()">${t("vip_retry")}</button></div>` : plans.length ? (planCards || `<div class="vipEmptyTier">${t("vip_category_empty")}</div>`) : `<div class="card"><div class="emptyDesc">${t("vip_empty_plans")}</div></div>`}</div>
    </section>`;

  return `
    <style>
      .vipRedesign{--vip-ink:#f7f7ff;--vip-muted:#a8aec2;--vip-line:rgba(255,255,255,.1);margin:0 -2px;padding:10px 0 26px;background:radial-gradient(circle at 85% 0%,rgba(34,211,238,.12),transparent 31%),radial-gradient(circle at 5% 28%,rgba(124,58,237,.13),transparent 28%),linear-gradient(180deg,rgba(7,12,24,.28),transparent 70%);color:var(--vip-ink)}
      .vipHero{position:relative;isolation:isolate;overflow:hidden;padding:19px;margin:0 0 20px;border:1px solid rgba(112,218,255,.24);border-radius:24px;background:radial-gradient(circle at 92% 15%,rgba(34,211,238,.2),transparent 34%),linear-gradient(140deg,rgba(18,66,99,.72),rgba(13,19,37,.96) 65%);box-shadow:0 18px 42px rgba(3,16,35,.3)}.vipHero:after{position:absolute;z-index:-1;content:"";width:170px;height:170px;right:-96px;bottom:-120px;border:1px solid rgba(103,232,249,.22);border-radius:50%;box-shadow:0 0 0 20px rgba(103,232,249,.035),0 0 0 42px rgba(103,232,249,.025)}.vipHeroTop{display:flex;align-items:center;justify-content:space-between;gap:12px}.vipHeroKicker{display:block;color:#91a5bd;font-size:10px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase}.vipBalanceLabel{margin-top:7px;color:#d4e3f3;font-size:14px;font-weight:700}.vipHeroIcon{display:grid;place-items:center;width:42px;height:42px;border:1px solid rgba(103,232,249,.2);border-radius:15px;background:rgba(34,211,238,.1);color:#67e8f9;font-size:23px}.vipBalanceValue{display:flex;align-items:baseline;gap:8px;margin:9px 0 16px;direction:ltr}.vipBalanceValue strong{font-size:clamp(30px,8vw,43px);font-weight:950;letter-spacing:-1.3px;line-height:1.1;font-variant-numeric:tabular-nums}.vipBalanceValue span{color:#67e8f9;font-size:14px;font-weight:800}.vipHeroBottom{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:13px;border-top:1px solid rgba(255,255,255,.1)}.vipDailySummary span{display:block;color:var(--vip-muted);font-size:10px}.vipDailySummary b{display:block;margin-top:4px;color:#a5f3fc;font-size:14px}.vipHeroButton{flex:0 0 auto;min-height:39px;padding:9px 14px;border:1px solid rgba(103,232,249,.22);border-radius:13px;background:rgba(34,211,238,.12);color:#cffafe;font-size:12px;font-weight:850}
      .vipCatalog{margin-top:18px}.vipCatalogHeading{margin:0 4px 12px}.vipCatalogHeading h3{margin:0;color:var(--vip-ink);font-size:17px;font-weight:900}.vipCatalogHeading p{margin:5px 0 0;color:var(--vip-muted);font-size:11px;line-height:1.6}
      .vipPlanTabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:0 0 12px;padding:5px;border:1px solid rgba(255,255,255,.08);border-radius:17px;background:rgba(4,10,22,.58)}.vipTierTab{min-width:0;padding:9px 5px;border:1px solid transparent;border-radius:12px;background:transparent;color:#9da8bc;text-align:center;transition:background .18s ease,border-color .18s ease,color .18s ease}.vipTierTab span{display:block;font-size:11px;font-weight:850}.vipTierTab small{display:block;margin-top:3px;color:inherit;font-size:9px;opacity:.8}.vipTierTab[aria-selected="true"]{border-color:rgba(103,232,249,.27);background:linear-gradient(135deg,rgba(34,211,238,.18),rgba(59,130,246,.12));color:#dffaff;box-shadow:0 5px 16px rgba(34,211,238,.09)}
      .vipPlanCard,.vipSubscriptionCard{position:relative;isolation:isolate;overflow:hidden;margin:11px 0;padding:17px;border:1px solid var(--vip-line);border-radius:22px;background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(12,17,30,.94) 60%);box-shadow:0 14px 32px rgba(0,0,0,.22)}.vipPlanGlow{position:absolute;z-index:-1;width:170px;height:170px;right:-88px;top:-104px;border-radius:50%;filter:blur(4px);opacity:.75}.vipPlanCard--bronze{border-color:rgba(205,127,50,.4)}.vipPlanCard--bronze .vipPlanGlow{background:rgba(180,83,9,.35)}.vipPlanCard--silver{border-color:rgba(203,213,225,.35)}.vipPlanCard--silver .vipPlanGlow{background:rgba(148,163,184,.27)}.vipPlanCard--gold{border-color:rgba(250,204,21,.46);background:linear-gradient(145deg,rgba(120,72,12,.25),rgba(20,19,27,.94) 62%)}.vipPlanCard--gold .vipPlanGlow{background:rgba(234,179,8,.4)}.vipPlanCard--neon{border-color:rgba(59,130,246,.52);background:linear-gradient(145deg,rgba(30,64,175,.2),rgba(12,17,30,.95) 63%)}.vipPlanCard--neon .vipPlanGlow{background:rgba(37,99,235,.43)}.vipPlanCard--cyan{border-color:rgba(34,211,238,.48);background:linear-gradient(145deg,rgba(8,145,178,.2),rgba(12,17,30,.95) 63%)}.vipPlanCard--cyan .vipPlanGlow{background:rgba(6,182,212,.4)}.vipPlanCard--sapphire{border-color:rgba(96,165,250,.48);background:linear-gradient(145deg,rgba(29,78,216,.23),rgba(12,17,30,.95) 63%)}.vipPlanCard--sapphire .vipPlanGlow{background:rgba(59,130,246,.43)}.vipPlanCard--emerald{border-color:rgba(52,211,153,.42);background:linear-gradient(145deg,rgba(5,150,105,.2),rgba(12,17,30,.95) 63%)}.vipPlanCard--emerald .vipPlanGlow{background:rgba(16,185,129,.4)}.vipPlanCard--ruby{border-color:rgba(251,113,133,.45);background:linear-gradient(145deg,rgba(190,24,93,.18),rgba(12,17,30,.95) 63%)}.vipPlanCard--ruby .vipPlanGlow{background:rgba(244,63,94,.38)}.vipPlanCard--ultimate{border:1px solid transparent;background:linear-gradient(145deg,rgba(53,29,75,.97),rgba(12,17,30,.98) 65%) padding-box,linear-gradient(130deg,#facc15,#a855f7,#f9a8d4,#facc15) border-box;box-shadow:0 0 28px rgba(168,85,247,.2),0 14px 32px rgba(0,0,0,.25)}.vipPlanCard--ultimate .vipPlanGlow{background:rgba(168,85,247,.52)}
      .vipPlanTopline{display:flex;align-items:center;justify-content:space-between;gap:9px;margin-bottom:15px}.vipPlanTitleWrap{display:flex;align-items:center;gap:9px;min-width:0}.vipPlanMark{display:grid;place-items:center;width:36px;height:36px;flex:0 0 36px;border:1px solid rgba(255,255,255,.09);border-radius:13px;background:rgba(255,255,255,.055);color:#dbeafe;font-size:19px}.vipPlanCard--bronze .vipPlanMark{color:#fdba74;background:rgba(180,83,9,.2)}.vipPlanCard--silver .vipPlanMark{color:#e2e8f0;background:rgba(148,163,184,.2)}.vipPlanCard--gold .vipPlanMark{color:#fde68a;background:rgba(234,179,8,.2)}.vipPlanCard--neon .vipPlanMark,.vipPlanCard--sapphire .vipPlanMark{color:#93c5fd;background:rgba(37,99,235,.16)}.vipPlanCard--cyan .vipPlanMark{color:#67e8f9;background:rgba(6,182,212,.15)}.vipPlanCard--emerald .vipPlanMark{color:#6ee7b7;background:rgba(16,185,129,.14)}.vipPlanCard--ruby .vipPlanMark{color:#fda4af;background:rgba(244,63,94,.14)}.vipPlanCard--ultimate .vipPlanMark{color:#f5d0fe;background:linear-gradient(135deg,rgba(250,204,21,.2),rgba(168,85,247,.25))}.vipPlanTitle{font-size:15px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.vipPlanBadge{flex:0 0 auto;padding:6px 9px;border:1px solid rgba(255,255,255,.09);border-radius:999px;background:rgba(255,255,255,.055);color:#c5cfdd;font-size:9px;font-weight:850;line-height:1.2}.vipPlanBadge--owned{border-color:rgba(74,222,128,.25);background:rgba(34,197,94,.11);color:#86efac}.vipPlanBadge--popular{border-color:rgba(250,204,21,.24);background:rgba(234,179,8,.1);color:#fde68a}.vipPlanBadge--recommended{border-color:rgba(103,232,249,.24);background:rgba(34,211,238,.1);color:#a5f3fc}.vipPlanBadge--best-value{border-color:rgba(216,180,254,.27);background:rgba(168,85,247,.13);color:#e9d5ff}.vipPlanBadge--status{color:#b4bfd0}
      .vipPlanStats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-bottom:10px}.vipPlanStat{min-width:0;padding:10px 7px;border:1px solid rgba(255,255,255,.075);border-radius:14px;background:rgba(0,0,0,.18);text-align:center}.vipPlanStat span{display:block;min-height:27px;color:var(--vip-muted);font-size:9px;line-height:1.45}.vipPlanStat b{display:block;margin-top:4px;color:#fff;font-size:13px;font-variant-numeric:tabular-nums;direction:ltr}.vipPlanReward{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 12px;border:1px solid rgba(255,255,255,.055);border-radius:14px;background:rgba(139,92,246,.09);color:#c2c7d4;font-size:11px}.vipPlanReward b{color:#e9d5ff;font-size:14px;font-variant-numeric:tabular-nums;direction:ltr}.vipPlanDaily{margin-top:9px;color:var(--vip-muted);font-size:10px}.vipPlanButton{width:100%;min-height:45px;margin-top:14px;padding:11px 13px;border:1px solid transparent;border-radius:14px;font-size:12px;font-weight:900;transition:transform .18s ease,box-shadow .18s ease,opacity .18s ease}.vipPlanButton:not(:disabled):active{transform:scale(.985)}.vipPlanButton--primary{color:#fff;background:linear-gradient(135deg,#4f8cff,#7c3aed);box-shadow:0 9px 22px rgba(59,130,246,.2)}.vipPlanButton--insufficient{border-color:rgba(148,163,184,.17);background:rgba(71,85,105,.18);color:#b5c1d2;opacity:1!important}.vipPlanButton--secondary{border-color:rgba(167,139,250,.18);background:rgba(139,92,246,.08);color:#c4b5fd}.vipPlanButton:disabled{cursor:not-allowed;box-shadow:none}.vipPlanList>.vipEmptyTier{padding:18px 12px;border:1px dashed rgba(255,255,255,.13);border-radius:16px;color:var(--vip-muted);font-size:12px;text-align:center}.vipSubscriptionGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.vipSubscriptionGrid>div{padding:9px;border-radius:12px;background:rgba(0,0,0,.14);color:var(--vip-muted);font-size:10px;line-height:1.6}.vipSubscriptionCard button{width:100%;margin-top:12px}.vipPlanCard .badge,.vipSubscriptionCard .badge{flex:0 0 auto}
      .vipTierTab:focus-visible,.vipHeroButton:focus-visible,.vipPlanButton:focus-visible{outline:2px solid #67e8f9;outline-offset:2px}
      @media (max-width:420px){.vipPlanCard,.vipSubscriptionCard{padding:14px;border-radius:20px}.vipPlanStats{gap:5px}.vipPlanStat{padding:8px 4px}.vipPlanStat span{font-size:8px}.vipPlanStat b{font-size:11px}.vipPlanTitle{font-size:14px}.vipPlanTopline{gap:6px}.vipPlanBadge{padding:5px 7px;font-size:8px}.vipSubscriptionGrid{gap:6px}.vipHero{padding:16px}.vipBalanceValue strong{font-size:34px}}
    </style>
    <div class="vipRedesign">
    ${renderVipMiningConsole()}
    ${vipCatalogMarkup}
    ${renderVipExpiredPlans(subscriptions)}
    </div>
  `;
}

function retryVipPlans() {
  state.vipDataLoaded = false;
  state.vipError = "";
  void (state.activeTab === "vip" ? renderVipTab() : renderProfile());
}
window.retryVipPlans = retryVipPlans;

function confirmVipPurchase(message) {
  if (tg && typeof tg.showConfirm === "function") {
    return new Promise(resolve => tg.showConfirm(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

async function purchaseVipPlan(planNumber) {
  const plan = state.vipPlans.find(item => Number(item.planNumber) === Number(planNumber));
  if (!plan || plan.enabled !== true || plan.comingSoon === true) return;
  if (vipPurchasingPlanNumbers.has(Number(plan.planNumber))) return;
  if (Number(state.points) < Number(plan.pricePoints)) return toast(t("vip_balance", { n: formatPoints(state.points) }), "error");
  vipPurchasingPlanNumbers.add(Number(plan.planNumber));
  if ((state.activeTab === "profile" && profileView === "vip") || state.activeTab === "vip") {
    const content = $("#content");
    if (content) content.innerHTML = renderProfileVip();
  }
  const scope = `vip_purchase_${plan.planNumber}`;
  try {
    const confirmed = await confirmVipPurchase(t("vip_buy_confirm", { name: plan.displayName || minerDisplayName(plan.planNumber), price: formatPoints(plan.pricePoints) }));
    if (!confirmed) return;
    const result = await api("/api/points/vip/purchase", {
      method: "POST",
      headers: { "Idempotency-Key": getPendingIdempotencyKey(scope) },
      body: { planNumber: Number(plan.planNumber) }
    });
    clearPendingIdempotencyKey(scope);
    state.points = upBalanceFromResponse(result);
    updateHeader();
    state.vipDataLoaded = false;
    await Promise.all([loadVipPlans(), loadVipMiningStatus({ force: true })]);
    await renderProfile();
    toast(t("vip_buy_success"), "success");
  } catch (error) {
    clearDefinitiveIdempotencyFailure(scope, error);
    toast(translateServerMessage(error.code, error.message), "error");
  } finally {
    vipPurchasingPlanNumbers.delete(Number(plan.planNumber));
    if ((state.activeTab === "profile" && profileView === "vip") || state.activeTab === "vip") await renderProfile();
  }
}
window.purchaseVipPlan = purchaseVipPlan;

async function activateVip0FreePlan() {
  const plan = (state.vipPlans || []).find(item => Number(item.planNumber) === 0);
  const alreadyHasVip0 = state.vip0Claimed || (state.vipSubscriptions || []).some(item => Number(item.planNumber) === 0);
  if (!plan || plan.enabled !== true || plan.comingSoon === true || alreadyHasVip0 || vipPurchasingPlanNumbers.has(0)) return;
  vipPurchasingPlanNumbers.add(0);
  if (isVipMiningHubVisible()) {
    const content = $("#content");
    if (content) content.innerHTML = renderProfileVip();
  }
  const scope = "vip0_claim";
  try {
    const result = await api("/api/points/vip/free/claim", {
      method: "POST",
      headers: { "Idempotency-Key": getPendingIdempotencyKey(scope) },
      body: { planNumber: 0 }
    });
    clearPendingIdempotencyKey(scope);
    state.points = upBalanceFromResponse(result);
    state.vip0Claimed = true;
    updateHeader();
    state.vipDataLoaded = false;
    await Promise.all([loadVipPlans(), loadVipMiningStatus({ force: true })]);
    await renderProfile();
    toast(t("vip0_activation_success"), "success");
  } catch (error) {
    clearDefinitiveIdempotencyFailure(scope, error);
    if (error.code === "VIP0_ALREADY_CLAIMED") {
      state.vipDataLoaded = false;
      await loadVipPlans();
    }
    toast(translateServerMessage(error.code, error.message), "error");
  } finally {
    vipPurchasingPlanNumbers.delete(0);
    if (isVipMiningHubVisible()) await renderProfile();
  }
}
window.activateVip0FreePlan = activateVip0FreePlan;

async function startVipMining() {
  if (!readModelActionAllowed() || vipMiningClaimBusy) return;
  const button = document.querySelector('[data-vip-mining-start]');
  if (button) { button.disabled = true; button.textContent = t("vip_mining_starting", {}, "Starting..."); }
  try {
    const result = await api("/api/mining/start", { method: "POST", body: {} });
    state.vipMining = { ...(state.vipMining || {}), ...(result.mining || {}), cycle: result.cycle || result.mining?.cycle };
    await loadVipMiningStatus({ force: true });
    if (isVipMiningHubVisible()) {
      const content = $("#content");
      if (content) content.innerHTML = renderProfileVip();
      startVipCountdown();
      startVipMiningTicker();
    }
    toast(t("vip_mining_started", {}, "6-hour mining cycle started."), "success");
  } catch (error) {
    toast(translateServerMessage(error.code, error.message), "error");
    if (button) button.disabled = false;
  }
}
window.startVipMining = startVipMining;

async function claimVipMining() {
  if (!readModelActionAllowed() || vipMiningClaimBusy) return;
  if (vipMiningLiveValues().cycleStatus !== "ready" || vipMiningLiveValues().accrued <= 0) return;

  vipMiningClaimBusy = true;
  tickVipMiningConsole();
  const scope = "vip_mining_claim";
  try {
    const result = await api("/api/mining/claim", {
      method: "POST",
      body: {},
      headers: { "Idempotency-Key": getPendingIdempotencyKey(scope) }
    });
    clearPendingIdempotencyKey(scope);
    state.points = upBalanceFromResponse(result);
    if (result.vipMining || result.mining) state.vipMining = result.vipMining || result.mining;
    updateHeader();
    playSound("claim");
    toast(t("vip_mining_claim_success", { n: formatNumber(result.claimedPoints, 6) }), "success");
    try {
      await Promise.all([loadUserData({ force: true }), loadVipMiningStatus({ force: true })]);
    } catch (error) {
      console.warn("VIP mining wallet refresh failed:", error);
    }
    if (isVipMiningHubVisible()) {
      const content = $("#content");
      if (content) content.innerHTML = renderProfileVip();
      startVipCountdown();
      startVipMiningTicker();
    }
  } catch (error) {
    toast(translateServerMessage(error.code, error.message), "error");
  } finally {
    vipMiningClaimBusy = false;
    tickVipMiningConsole();
  }
}
window.claimVipMining = claimVipMining;



let profileRenderSequence = 0;
async function renderProfile() {
  const renderRequestId = ++profileRenderSequence;
  const isCurrentProfileRender = () => renderRequestId === profileRenderSequence
    && (state.activeTab === "profile" || (state.activeTab === "vip" && profileView === "vip"));
  const content = $("#content");
  if (profileView !== "leaderboard" || leaderboardMode !== "weekly") stopWeeklyCompetitionCountdown();
  if (profileView !== "vip") {
    stopVipCountdown();
    stopVipMiningTicker();
  }
  if (profileView === "leaderboard" && state.leaderboard.length === 0) {
    content.innerHTML = `<div class="loading" style="height:300px"></div>`;
    await loadLeaderboard();
    if (!isCurrentProfileRender()) return;
  }
  if (profileView === "leaderboard" && leaderboardMode === "weekly" && !state.weeklyLeaderboardMeta) {
    content.innerHTML = `<div class="loading" style="height:300px"></div>`;
    await loadWeeklyLeaderboard();
    if (!isCurrentProfileRender()) return;
  }
  if (profileView === "history" && !historyLoaded && !historyLoadError && !historyLoading) {
    content.innerHTML = `<div class="loading" style="height:300px"></div>`;
    await loadHistory(true);
    if (!isCurrentProfileRender()) return;
  }
  if (profileView === "vip" && ((!state.vipDataLoaded && !state.vipLoading) || (!state.vipMining && !state.vipMiningLoading) || (!state.teamBoost && !state.teamBoostLoading))) {
    content.innerHTML = `<div class="loading" style="height:300px"></div>`;
    await Promise.all([
      !state.vipDataLoaded && !state.vipLoading ? loadVipPlans() : Promise.resolve(true),
      !state.vipMining && !state.vipMiningLoading ? loadVipMiningStatus() : Promise.resolve(true),
      !state.teamBoost && !state.teamBoostLoading ? loadTeamBoostStatus() : Promise.resolve(true)
    ]);
    if (!isCurrentProfileRender()) return;
  }
  if (profileView === "referral") {
    content.innerHTML = renderProfileReferral();
    if (referralEntryTransitionPending && !state.referralLoading) {
      content.querySelector(".referralPage")?.classList.add("referralPageEntering");
      referralEntryTransitionPending = false;
    }
  } else if (profileView === "leaderboard") {
    content.innerHTML = renderProfileLeaderboard();
    if (leaderboardMode === "weekly") startWeeklyCompetitionCountdown();
  } else if (profileView === "about") {
    content.innerHTML = renderProfileAbout();
  } else if (profileView === "history") {
    content.innerHTML = renderProfileHistory();
  } else if (profileView === "vip") {
    content.innerHTML = renderProfileVip();
    startVipCountdown();
    startVipMiningTicker();
  } else {
    content.innerHTML = renderProfileMenu();
    updateProfileSettingsUI();
    hydrateProfileCommunityLinks(content);
  }
}

const DEFAULT_PROFILE_CHANNEL_LINKS = Object.freeze({
  communityChannelUrl: "https://t.me/GramupOfficialChannel",
  paymentChannelUrl: "https://t.me/GramUpPayouts"
});
let profilePublicChannelLinks = null;
let profilePublicChannelLinksRequest = null;

function normalizeProfileExternalLink(value, fallback) {
  try {
    const url = new URL(String(value || ""));
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return fallback;
    return url.toString();
  } catch {
    return fallback;
  }
}

function loadProfilePublicChannelLinks() {
  if (profilePublicChannelLinks) return Promise.resolve(profilePublicChannelLinks);
  if (profilePublicChannelLinksRequest) return profilePublicChannelLinksRequest;

  profilePublicChannelLinksRequest = fetch("/api/app-info", {
    headers: { accept: "application/json" },
    cache: "no-store"
  }).then(async response => {
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?.success) return null;
    profilePublicChannelLinks = {
      communityChannelUrl: normalizeProfileExternalLink(data.communityChannelUrl, DEFAULT_PROFILE_CHANNEL_LINKS.communityChannelUrl),
      paymentChannelUrl: normalizeProfileExternalLink(data.paymentChannelUrl, DEFAULT_PROFILE_CHANNEL_LINKS.paymentChannelUrl)
    };
    return profilePublicChannelLinks;
  }).catch(() => null).finally(() => {
    profilePublicChannelLinksRequest = null;
  });
  return profilePublicChannelLinksRequest;
}

function hydrateProfileCommunityLinks(content) {
  void loadProfilePublicChannelLinks().then(links => {
    if (!links || !content?.isConnected) return;
    const communityLink = content.querySelector('[data-profile-channel="community"]');
    const paymentLink = content.querySelector('[data-profile-channel="payment"]');
    if (communityLink) communityLink.href = links.communityChannelUrl;
    if (paymentLink) paymentLink.href = links.paymentChannelUrl;
  });
}

let miningStatusPromise = null;
async function loadMiningStatus({ force = false } = {}) {
  if (miningStatusPromise && !force) return miningStatusPromise;
  state.miningLoading = true;
  state.miningError = "";
  const request = (async () => {
    try {
      const data = await api("/api/mining/status");
      if (!data?.mining) throw new Error(t("mining_load_error"));
      const history = Array.isArray(data.history) ? data.history : Array.isArray(data.mining.history) ? data.mining.history : [];
      state.mining = { ...data.mining, history };
      return true;
    } catch (error) {
      state.miningError = error?.message || t("mining_load_error");
      console.warn("Mining status load failed:", error);
      return false;
    } finally {
      state.miningLoading = false;
    }
  })();
  let sharedRequest;
  sharedRequest = request.finally(() => {
    if (miningStatusPromise === sharedRequest) miningStatusPromise = null;
  });
  miningStatusPromise = sharedRequest;
  return sharedRequest;
}
let miningTickerTimer = null;

function miningLiveValues() {
  const mining = state.mining || {};
  const maxPoints = Math.max(1, Number(mining.maxStoragePoints) || 1);
  const serverNow = Date.parse(mining.serverNow || "");
  const tickSeconds = mining.isStarted && Number.isFinite(serverNow) ? Math.max(0, (Date.now() - serverNow) / 1000) : 0;
  const basePoints = Math.max(0, Number(mining.accumulatedPointsExact ?? mining.accumulatedPoints) || 0);
  const baseRatePerHour = Math.max(0, Number(mining.baseRatePerHour || mining.effectiveRatePerHour) || 0);
  const boostRemainingSeconds = Math.max(0, Number(mining.boostRemainingSeconds) || 0);
  const boostedSeconds = mining.isStarted && mining.isBoosted ? Math.min(tickSeconds, boostRemainingSeconds) : 0;
  const normalSeconds = mining.isStarted ? Math.max(0, tickSeconds - boostedSeconds) : 0;
  const producedPoints = (boostedSeconds * baseRatePerHour * 2 + normalSeconds * baseRatePerHour) / 3600;
  const points = Math.min(maxPoints, basePoints + producedPoints);
  const isBoosted = Boolean(mining.isBoosted && tickSeconds < boostRemainingSeconds);
  const effectiveRatePerHour = isBoosted ? baseRatePerHour * 2 : baseRatePerHour;
  const elapsedSeconds = Math.max(0, Number(mining.elapsedSeconds) || 0) + tickSeconds;
  const storageSeconds = Math.max(0, Number(mining.storageFullSeconds) || Number(mining.maxStorageHours) * 3600 || 0);
  const remainingSeconds = mining.isStarted ? Math.max(0, storageSeconds - elapsedSeconds) : storageSeconds;
  return { points, percent: Math.min(100, Math.max(0, points / maxPoints * 100)), remainingSeconds, full: points >= maxPoints, effectiveRatePerHour, isBoosted, multiplier: isBoosted ? 2 : 1 };
}

function formatMiningDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const remainingSeconds = value % 60;
  return [hours, minutes, remainingSeconds].map(part => String(part).padStart(2, "0")).join(":");
}

function renderMiningHistory() {
  const history = Array.isArray(state.mining?.history) ? state.mining.history : [];
  if (!history.length) return `<div class="mineHistoryEmpty">${t("mining_history_empty")}</div>`;
  return `<div class="mineHistoryList">${history.map(item => {
    const amount = Math.max(0, Number(item.amount) || 0);
    return `<div class="mineHistoryRow"><span class="mineHistoryIcon"><img src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></span><span class="mineHistoryCopy"><strong>${escapeHTML(item.description || t("mining_claim_success"))}</strong><small>${escapeHTML(timeAgo(item.createdAt))}</small></span><b>+${formatPoints(amount)} UP</b></div>`;
  }).join("")}</div>`;
}

function renderMiningPanel() {
  if (!state.mining) {
    return `<section class="mineConsole mineConsole--empty" aria-live="polite"><div class="mineEmptySpinner" aria-hidden="true"></div><h2 class="mineTitle">${t("mining_title")}</h2><p>${state.miningLoading ? t("mining_loading") : escapeHTML(state.miningError || t("mining_load_error"))}</p>${state.miningLoading ? "" : `<button class="secondaryBtn" type="button" onclick="retryMiningStatus()">${t("mining_retry")}</button>`}</section>`;
  }

  const mining = state.mining;
  const live = miningLiveValues();
  const isStarted = Boolean(mining.isStarted);
  const isReady = isStarted && (live.points >= 1 || mining.isStorageFull);
  const multiplier = live.multiplier;
  const currentLevel = Number(mining.level) || 1;
  const rigs = Array.isArray(mining.rigs) && mining.rigs.length
    ? mining.rigs
    : [{ level: currentLevel, name: mining.rigName || t("mining_tier"), ratePerHour: mining.baseRatePerHour, upgradeCost: 0 }, ...(mining.nextRigUpgrade ? [{ ...mining.nextRigUpgrade, upgradeCost: mining.nextRigUpgrade.cost }] : [])];
  const rigCards = rigs.map(rig => {
    const level = Number(rig.level) || 1;
    const current = level === currentLevel;
    const owned = level < currentLevel || rig.owned === true;
    const next = level === currentLevel + 1;
    const statusKey = current ? "mining_state_current" : owned ? "mining_state_owned" : "mining_state_locked";
    const rate = Number(rig.ratePerHour) || 0;
    const cost = Number(rig.upgradeCost ?? rig.cost) || 0;
    const canUpgrade = next && mining.nextRigUpgrade && Number(state.points) >= Number(mining.nextRigUpgrade.cost || 0);
    return `<article class="minerTrainCard ${current ? "is-current" : owned ? "is-owned" : "is-locked"}"><div class="minerTrainIcon"><img src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></div><div class="minerTrainCopy"><strong class="minerTrainTitle">${escapeHTML(rig.name || `${t("mining_tier")} ${level}`)}</strong><span class="minerTrainMeta">+${formatPoints(rate)} UP/hr</span></div><span class="minerTrainState">${t(statusKey)}</span>${next && mining.nextRigUpgrade ? `<button class="mineCardUpgrade" type="button" data-mining-upgrade="rig" ${canUpgrade ? "" : "disabled"} onclick="upgradeMining('rig')">${t("mining_upgrade_btn", { cost: formatPoints(cost) })}</button>` : ""}</article>`;
  }).join("");
  const nextRigCost = Number(mining.nextRigUpgrade?.cost) || 0;
  const canBoost = Boolean(mining.nextRigUpgrade && Number(state.points) >= nextRigCost);
  const nextStorageCost = Number(mining.nextStorageUpgrade?.cost) || 0;
  const canUpgradeStorage = Boolean(mining.nextStorageUpgrade && Number(state.points) >= nextStorageCost);
  const progress = Math.min(100, Math.max(0, Number(live.percent) || 0));

  return `<div class="mineConsole">
    <header class="mineHeader"><div class="mineEmblem"><img src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"><span aria-hidden="true">⛏</span></div><div class="mineHeading"><span class="mineEyebrow">USDTUP MINER</span><h1 class="mineTitle">${t("mining_title")}</h1><p class="mineSubtitle">${t("mining_subtitle")}</p></div><span class="mineActiveBadge ${isStarted ? "is-active" : "is-idle"}"><i aria-hidden="true"></i>${isStarted ? t("mining_status_active") : t("mining_status_idle")}</span></header>
    <section class="mineSessionCard">
      <div class="mineBalanceLine"><span>${t("mining_accumulated")}</span><span class="mineLiveAmount"><strong data-mine-earned>${formatNumber(live.points, 1)}</strong><span>UP</span><img src="img/gramup-logo-cube-transparent.png" alt="" aria-hidden="true"></span></div>
      <div class="mineProgressMeta"><span>${t("mining_progress")}</span><strong data-mine-progress-label>${progress.toFixed(1)}%</strong></div>
      <div class="mineProgressTrack" role="progressbar" aria-label="${escapeHTML(t("mining_progress"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.toFixed(1)}"><span class="mineProgressFill" data-mine-progress style="width:${progress.toFixed(2)}%"></span></div>
      <div class="mineTimerRow"><span>${t("mining_ready_in")}</span><strong data-mine-countdown>${isStarted ? formatMiningDuration(live.remainingSeconds) : t("mining_timer_unstarted")}</strong></div>
      <div class="mineActions">${!isStarted
        ? `<button id="startMiningBtn" class="primaryBtn minePrimaryBtn" type="button" onclick="startMining()">${t("mining_start_btn")}</button>`
        : `<button id="claimMiningBtn" class="primaryBtn minePrimaryBtn" type="button" ${isReady ? "" : "disabled"} onclick="claimMining()">${isReady ? t("mining_claim_btn") : t("mining_waiting")}</button>`}
        <button class="mineBoostBtn" type="button" data-mining-upgrade="rig" ${canBoost ? "" : "disabled"} onclick="upgradeMining('rig')">${t("mining_boost_btn")}${mining.nextRigUpgrade ? ` · ${formatPoints(nextRigCost)} UP` : ""}</button>
      </div>
    </section>
    <div class="mineMetrics"><article class="mineMetricCard"><span>${t("mining_speed")}</span><strong data-mine-speed>+${formatPoints(live.effectiveRatePerHour || mining.baseRatePerHour)} UP/hr</strong><small data-mine-multiplier>${t("mining_multiplier", { n: multiplier })}${live.isBoosted ? ` · ${t("mining_boost_active")}` : ""}</small></article><article class="mineMetricCard"><span>${t("mining_tier")}</span><strong>${escapeHTML(mining.rigName || `${t("mining_tier")} ${currentLevel}`)}</strong><small>${t("mining_rank", { n: currentLevel })}</small></article></div>
    <section class="minerTrainSection"><div class="mineSectionHeading"><h2>${t("mining_rigs_title")}</h2><span>${rigs.length}</span></div><div class="minerTrainScroller">${rigCards}</div></section>
    <section class="mineStorageCard"><div><span>${t("mining_storage_title")}</span><strong data-mine-storage-balance>${formatNumber(live.points, 1)} / ${formatPoints(mining.maxStoragePoints)} UP</strong><small>${formatMiningDuration(Number(mining.maxStorageHours) * 3600)} ${t("mining_storage_capacity")}</small></div>${mining.nextStorageUpgrade ? `<button type="button" class="secondaryBtn" data-mining-upgrade="storage" ${canUpgradeStorage ? "" : "disabled"} onclick="upgradeMining('storage')">${t("mining_storage_upgrade", { cost: formatPoints(nextStorageCost) })}</button>` : `<span class="mineActiveBadge">${t("mining_state_current")}</span>`}</section>
    <section class="mineHistorySection"><div class="mineSectionHeading"><h2>${t("mining_history_title")}</h2></div>${renderMiningHistory()}</section>
  </div>`;
}

function startMiningTicker() {
  if (miningTickerTimer) clearInterval(miningTickerTimer);
  miningTickerTimer = null;
  const tick = () => {
    if (state.activeTab !== "mine" || !state.mining) return;
    const live = miningLiveValues();
    const earned = document.querySelector("[data-mine-earned]");
    const fill = document.querySelector("[data-mine-progress]");
    const label = document.querySelector("[data-mine-progress-label]");
    const countdown = document.querySelector("[data-mine-countdown]");
    const storageBalance = document.querySelector("[data-mine-storage-balance]");
    const speed = document.querySelector("[data-mine-speed]");
    const multiplier = document.querySelector("[data-mine-multiplier]");
    if (earned) earned.textContent = formatNumber(live.points, 1);
    if (fill) fill.style.width = `${live.percent.toFixed(2)}%`;
    if (label) label.textContent = `${live.percent.toFixed(1)}%`;
    if (fill?.parentElement) fill.parentElement.setAttribute("aria-valuenow", live.percent.toFixed(1));
    if (countdown && state.mining.isStarted) countdown.textContent = formatMiningDuration(live.remainingSeconds);
    if (storageBalance) storageBalance.textContent = `${formatNumber(live.points, 1)} / ${formatPoints(state.mining.maxStoragePoints)} UP`;
    if (speed) speed.textContent = `+${formatPoints(live.effectiveRatePerHour)} UP/hr`;
    if (multiplier) multiplier.textContent = `${t("mining_multiplier", { n: live.multiplier })}${live.isBoosted ? ` · ${t("mining_boost_active")}` : ""}`;
    const claimButton = document.querySelector("#claimMiningBtn");
    if (claimButton) {
      claimButton.disabled = live.points < 1 || state.readModelStale || !state.financialDataConfirmed || !state.membershipDataConfirmed;
      claimButton.textContent = live.points >= 1 ? t("mining_claim_btn") : t("mining_waiting");
    }
  };
  tick();
  if (document.querySelector(".mineConsole")) miningTickerTimer = setInterval(tick, 1000);
}
function stopMiningTicker() {
  if (miningTickerTimer) clearInterval(miningTickerTimer);
  miningTickerTimer = null;
}
async function renderMiningTab() {
  const renderRequestId = navigationSequence;
  const content = $("#content");
  if (!content) return;
  const statusRequest = loadMiningStatus();
  content.innerHTML = `<div class="minePage">${renderMiningPanel()}</div>`;
  await statusRequest;
  if (renderRequestId !== navigationSequence || state.activeTab !== "mine") return;
  content.innerHTML = `<div class="minePage">${renderMiningPanel()}</div>`;
  startMiningTicker();
}
async function retryMiningStatus() {
  const content = $("#content");
  const renderRequestId = navigationSequence;
  const statusRequest = loadMiningStatus({ force: true });
  if (content && !state.mining) content.innerHTML = `<div class="minePage">${renderMiningPanel()}</div>`;
  await statusRequest;
  if (renderRequestId === navigationSequence && state.activeTab === "mine" && content) {
    content.innerHTML = `<div class="minePage">${renderMiningPanel()}</div>`;
    startMiningTicker();
  }
}
async function startMining() {
  if (!readModelActionAllowed()) return;
  const button = $("#startMiningBtn");
  if (button) button.disabled = true;
  try {
    const result = await api("/api/mining/start", { method: "POST", body: {} });
    state.mining = result.mining ? { ...result.mining, history: state.mining?.history || [] } : state.mining;
    toast(t("mining_started_success"), "success");
    await loadMiningStatus({ force: true });
    if (state.activeTab === "mine") {
      const content = $("#content");
      if (content) content.innerHTML = `<div class="minePage">${renderMiningPanel()}</div>`;
      startMiningTicker();
    }
  } catch (error) {
    toast(translateServerMessage(error.code, error.message), "error");
    if (button) button.disabled = false;
  }
}
async function claimMining() {
  if (!readModelActionAllowed()) return;
  const button = $("#claimMiningBtn");
  if (button) { button.disabled = true; button.textContent = t("checkin_processing"); }
  const scope = "mining_claim";
  try {
    const result = await api("/api/mining/claim", {
      method: "POST", body: {}, headers: { "Idempotency-Key": getPendingIdempotencyKey(scope) }
    });
    clearPendingIdempotencyKey(scope);
    state.points = upBalanceFromResponse(result);
    if (result.mining) state.mining = { ...result.mining, history: state.mining?.history || [] };
    updateHeader();
    toast(`+${formatPoints(result.claimedPoints)} UP`, "success");
    try { await loadUserData({ force: true }); } catch (error) { console.warn("Mining profile refresh failed:", error); }
    await loadMiningStatus({ force: true });
    if (state.activeTab === "mine") {
      const content = $("#content");
      if (content) content.innerHTML = `<div class="minePage">${renderMiningPanel()}</div>`;
      startMiningTicker();
    }
  } catch (error) {
    toast(translateServerMessage(error.code, error.message), "error");
    if (button) button.disabled = false;
  }
}
async function upgradeMining(type) {
  if (!readModelActionAllowed()) return;
  if (!['rig', 'storage'].includes(type)) return;
  const upgrade = type === "rig" ? state.mining?.nextRigUpgrade : state.mining?.nextStorageUpgrade;
  if (!upgrade) return;
  const cost = Number(upgrade.cost) || 0;
  if (Number(state.points) < cost) { toast(t("mining_insufficient_balance"), "warning"); return; }
  const accepted = await confirmVipPurchase(t("mining_upgrade_confirm", { name: upgrade.name || t(type === "rig" ? "mining_tier" : "mining_storage_title"), cost: formatPoints(cost) }));
  if (!accepted) return;
  const scope = `mining_upgrade_${type}`;
  try {
    const result = await api("/api/mining/upgrade", {
      method: "POST", body: { type }, headers: { "Idempotency-Key": getPendingIdempotencyKey(scope) }
    });
    clearPendingIdempotencyKey(scope);
    state.points = upBalanceFromResponse(result);
    if (result.mining) state.mining = { ...result.mining, history: state.mining?.history || [] };
    updateHeader();
    toast(result.message || t("mining_upgrade_success"), "success");
    try { await loadUserData({ force: true }); } catch (error) { console.warn("Mining upgrade profile refresh failed:", error); }
    await loadMiningStatus({ force: true });
    if (state.activeTab === "mine") {
      const content = $("#content");
      if (content) content.innerHTML = `<div class="minePage">${renderMiningPanel()}</div>`;
      startMiningTicker();
    }
  } catch (error) {
    toast(translateServerMessage(error.code, error.message), "error");
  }
}
window.retryMiningStatus = retryMiningStatus;
window.startMining = startMining;
window.claimMining = claimMining;
window.upgradeMining = upgradeMining;

async function renderVipTab() {
  const renderRequestId = navigationSequence;
  profileView = "vip";
  if ((!state.vipDataLoaded && !state.vipLoading) || (!state.vipMining && !state.vipMiningLoading)) {
    $("#content").innerHTML = `<div class="loading" style="height:300px"></div>`;
    await Promise.all([
      !state.vipDataLoaded && !state.vipLoading ? loadVipPlans() : Promise.resolve(true),
      !state.vipMining && !state.vipMiningLoading ? loadVipMiningStatus() : Promise.resolve(true),
      !state.teamBoost && !state.teamBoostLoading ? loadTeamBoostStatus() : Promise.resolve(true)
    ]);
  }
  if (renderRequestId !== navigationSequence || state.activeTab !== "vip") return;
  $("#content").innerHTML = renderProfileVip();
  startVipCountdown();
  startVipMiningTicker();
}

/* ================= TAB DISPATCH ================= */
function hasWarmTabCache(tab) {
  if (tab === "home" || tab === "tasks") return Boolean(state.userDataLoadedAt && state.tasksLoadedAt);
  if (tab === "wallet") return Boolean(state.userDataLoadedAt || walletHistoryLoaded || publicHistoryLoaded);
  if (tab === "profile") return Boolean(state.userDataLoadedAt);
  if (tab === "vip") return Boolean(state.vipDataLoaded || state.vipMining);
  return false;
}

async function renderCurrentTab(requestId = navigationSequence) {
  const tab = state.activeTab;
  const isCurrentRender = () => requestId === navigationSequence && state.activeTab === tab;
  const warmTab = hasWarmTabCache(tab);
  if (!warmTab) showLoading();
  const cachedReadModelAvailable = state.readModelCacheHydrated && state.readModelStale;
  try {
    if (tab === "home") {
      if (cachedReadModelAvailable || warmTab) {
        renderHome();
        void refreshReadModelInBackground();
      } else {
        await Promise.all([loadUserData(), loadTasks()]);
        if (!isCurrentRender()) return;
        renderHome();
      }
      if (!state.referralDataLoaded && !state.referralLoading) {
        window.setTimeout(() => {
          if (state.activeTab === "home") void loadReferralData();
        }, 2500);
      }
    } else if (tab === "tasks") {
      if (cachedReadModelAvailable || warmTab) {
        renderTasks();
        void refreshReadModelInBackground();
      } else {
        await Promise.all([loadTasks(), loadUserData()]);
        if (!isCurrentRender()) return;
        renderTasks();
      }
    } else if (tab === "vip") {
      if (cachedReadModelAvailable || warmTab) {
        void renderVipTab();
        void refreshReadModelInBackground();
      } else {
        await loadUserData();
        if (!isCurrentRender()) return;
        await renderVipTab();
      }
    } else if (tab === "wallet") {
      if (cachedReadModelAvailable || warmTab) {
        renderWallet();
        void refreshReadModelInBackground();
      } else {
        await loadUserData();
        if (!isCurrentRender()) return;
        renderWallet();
      }
    } else if (tab === "profile") {
      profileView = pendingProfileView || "menu";
      pendingProfileView = null;
      if (cachedReadModelAvailable || warmTab) {
        await renderProfile();
        void refreshReadModelInBackground();
      } else {
        await loadUserData();
        if (!isCurrentRender()) return;
        await renderProfile();
      }
      if (!isCurrentRender()) return;
      if (profileView === "referral") void loadReferralData();
    }
    updateReadModelFreshness();
  } catch (error) {
    if (!isCurrentRender()) return;
    console.error("Render tab failed:", error);
    if (state.gateActive) return; // صفحه‌ی عضویت اجباری باز است؛ خطا رویش نوشته نشود
    $("#content").innerHTML = `
      <div class="card emptyState">
        <div class="emptyIcon">⚠️</div>
        <div class="emptyTitle">${t("error_title")}</div>
        <div class="emptyDesc">${escapeHTML(error.message || t("error_generic"))}</div>
        <button class="secondaryBtn" style="margin-top:14px" onclick="renderCurrentTab()">${t("retry_button")}</button>
      </div>
    `;
  }
}

/* ================= BOOT ================= */
async function boot() {
  if (state.initialized) return;

  setupNavigation();
  updateNavigation();
  // قبل از احراز هویت و بررسی عضویت نیز باید کاربر وضعیت قابل‌مشاهده داشته باشد.
  showLoading();

  const telegramUser = getTelegramUser();
  if (telegramUser) state.user = telegramUser;

  if (!captchaPassed()) {
    updateHeader();
    showCaptcha();
    return;
  }

  await bootstrapAuth();
  applyStaticTranslations();

  if (!termsAccepted()) {
    showTerms();
  } else {
    maybeShowOnboarding();
  }

  state.initialized = true;

  // Auth is verified, but membership/financial data are not yet confirmed.
  // Paint only the cached read model; all protected controls remain disabled.
  if (state.readModelCacheHydrated) {
    state.activeTab = "home";
    renderHome();
    updateReadModelFreshness();
  }

  // عضویت اجباری: هر بار که مینی‌اپ باز می‌شود، عضویت «فعلی» کاربر از تلگرام بررسی می‌شود
  const allowed = await enforceMembership();
  if (!allowed) return;

  await navigate("home");
  if (state.referralMessageConsent === "unset") showReferralMessageConsent(true);
}

document.addEventListener("DOMContentLoaded", () => {
  boot();
});
