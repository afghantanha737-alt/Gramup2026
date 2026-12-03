(function exposeUiFormatters(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GramupUIFormatters = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function createUiFormatters() {
  function formatPoints(value) {
    const amount = Number(value) || 0;
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(Number(amount.toFixed(6)));
  }

  function formatCompactPoints(value) {
    const amount = Number(value) || 0;
    if (Math.abs(amount) < 10000) return formatPoints(amount);
    const sign = amount < 0 ? '-' : '';
    return `${sign}${Math.floor(Math.abs(amount) / 1000)}K`;
  }

  function formatNumber(value, decimals = 4) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: decimals }).format(Number(value) || 0);
  }

  function formatFixed(value, decimals = 3) {
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Number(value) || 0);
  }

  function truncateMiddle(str, head = 6, tail = 6) {
    const value = String(str || '');
    if (value.length <= head + tail + 3) return value;
    return `${value.slice(0, head)}…${value.slice(-tail)}`;
  }

  function getInitials(user) {
    const first = user?.first_name || user?.firstName || '';
    const last = user?.last_name || user?.lastName || '';
    const text = `${first} ${last}`.trim();
    if (!text) return 'A';
    return text.split(/\s+/).map(item => item.charAt(0)).join('').slice(0, 2).toUpperCase();
  }

  function timeAgo(dateString, nowMs = Date.now()) {
    const date = new Date(dateString);
    const diffSeconds = Math.floor((nowMs - date.getTime()) / 1000);
    if (diffSeconds < 60) return '•';
    const minutes = Math.floor(diffSeconds / 60);
    if (minutes < 60) return `${formatPoints(minutes)}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${formatPoints(hours)}h`;
    return `${formatPoints(Math.floor(hours / 24))}d`;
  }

  function formatExactDateTime(dateString, language = 'fa') {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '—';
    const locale = language === 'en' ? 'en-US' : language === 'ps' ? 'ps-AF' : 'fa-IR';
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).format(date);
  }

  function escapeHTML(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  return Object.freeze({
    escapeHTML,
    formatPoints,
    formatCompactPoints,
    formatNumber,
    formatFixed,
    truncateMiddle,
    getInitials,
    timeAgo,
    formatExactDateTime
  });
});
