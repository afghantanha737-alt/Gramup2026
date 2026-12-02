'use strict';

/**
 * Returns the calendar date in UTC as YYYY-MM-DD.
 * The caller may choose the invalid-date sentinel to preserve legacy contracts.
 */
function utcDateKey(value, invalidValue = null) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : invalidValue;
}

module.exports = { utcDateKey };
