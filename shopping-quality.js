(function (global) {
  function westernDigits(value) {
    return String(value).replace(/[٠-٩۰-۹]/g, digit => {
      const point = digit.charCodeAt(0);
      return String(point >= 0x6f0 ? point - 0x6f0 : point - 0x660);
    });
  }

  function readNumber(value, { minimum = 0, empty } = {}) {
    let number = westernDigits(value).trim().replaceAll('٫', '.');
    if (number === '') return empty ?? null;
    if (/^\d{1,3}(?:٬\d{3})+(?:\.\d+)?$/.test(number)) {
      number = number.replaceAll('٬', '');
    } else if (/^\d{1,3}(?:,\d{3})+\.\d+$/.test(number)) {
      number = number.replaceAll(',', '');
    } else if (/^\d+,\d+$/.test(number) && !/^\d{1,3},\d{3}$/.test(number)) {
      number = number.replace(',', '.');
    }
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(number)) return null;
    const n = Number(number);
    return Number.isFinite(n) && n >= minimum ? n : null;
  }

  const pad = n => String(n).padStart(2, '0');
  function dayKey(date) {
    return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
  }

  function calendarReminder(time, now = new Date(), uid) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    const [hour, minute] = time.split(':').map(Number);
    // A missing spring-forward time must not turn every future reminder into
    // an event an hour later; start on the first real occurrence instead.
    let event;
    for (let i = 0; i < 3; i++) {
      const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour, minute, 0, 0);
      if (candidate > now && candidate.getHours() === hour && candidate.getMinutes() === minute) {
        event = candidate;
        break;
      }
    }
    if (!event) return null;
    uid ??= global.crypto?.randomUUID?.() ?? now.getTime() + '-' + Math.random().toString(36).slice(2);
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ExplApp//Shopping Reminder//AR',
      'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:' + uid + '@explapp-shopping',
      'DTSTAMP:' + now.toISOString().replace(/[-:]|\.\d{3}/g, ''),
      'DTSTART:' + dayKey(event).replaceAll('-', '') + 'T' + pad(event.getHours()) + pad(event.getMinutes()) + '00',
      'DURATION:PT5M', 'RRULE:FREQ=DAILY', 'SUMMARY:تذكير بمراجعة المشتريات',
      'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:راجع قائمة المشتريات',
      'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''
    ].join('\r\n');
  }

  const api = Object.freeze({ westernDigits, readNumber, dayKey, calendarReminder });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.shoppingQuality = api;
})(globalThis);
