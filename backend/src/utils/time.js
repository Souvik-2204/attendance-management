import { config } from '../config/env.js';

/**
 * Returns authoritative backend server date/time parts formatted in APP_TIMEZONE.
 * Never trusts client/mobile device clocks.
 */
export function getServerNowParts(date = new Date(), timeZone = config.appTimezone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  const workDate = `${parts.year}-${parts.month}-${parts.day}`;
  const month = `${parts.year}-${parts.month}`;
  const time = `${parts.hour}:${parts.minute}:${parts.second}`;
  const dateTime = `${workDate} ${time}`;

  return {
    workDate,
    month,
    time,
    dateTime,
    year: Number(parts.year),
    monthNumber: Number(parts.month),
    dayNumber: Number(parts.day),
    isoUtc: date.toISOString(),
  };
}

/**
 * Computes total hours between two MySQL DATETIME strings ('YYYY-MM-DD HH:mm:ss').
 */
export function computeHoursBetween(punchInStr, punchOutStr) {
  if (!punchInStr || !punchOutStr) return null;
  const start = new Date(punchInStr.replace(' ', 'T') + 'Z');
  const end = new Date(punchOutStr.replace(' ', 'T') + 'Z');
  const diffMs = end.getTime() - start.getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return null;
  return Number((diffMs / 3600000).toFixed(2));
}

/**
 * Validates and returns days count evaluated in a YYYY-MM month relative to server today.
 * Past months evaluate all days in the month; current month evaluates days up to today;
 * future months evaluate 0 days.
 */
export function getEvaluatedDaysInMonth(monthStr, serverNow = getServerNowParts()) {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) {
    throw new Error('Invalid month format. Expected YYYY-MM');
  }
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (month < 1 || month > 12) {
    throw new Error('Invalid month value');
  }

  const totalDaysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const currentMonthStr = serverNow.month;

  if (monthStr < currentMonthStr) {
    return { totalDaysInMonth, evaluatedDays: totalDaysInMonth };
  }
  if (monthStr > currentMonthStr) {
    return { totalDaysInMonth, evaluatedDays: 0 };
  }
  return { totalDaysInMonth, evaluatedDays: serverNow.dayNumber };
}
