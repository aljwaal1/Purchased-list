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

  function calendarReminder(time, now = new Date(), uid, selected = null) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
    const [hour, minute] = time.split(':').map(Number);
    // A missing spring-forward time must not turn every future reminder into
    // an event an hour later; start on the first real occurrence instead.
    let event = selected;
    for (let i = 0; !event && i < 3; i++) {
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

  function parseBackup(raw) {
    const invalid = () => { throw new Error('نسخة احتياطية غير صالحة.'); };
    if (typeof raw !== 'string' || raw.length > 2000000) return invalid();
    let data;
    try { data = JSON.parse(raw); } catch { return invalid(); }
    const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
    if (!record(data) || !Array.isArray(data.items) || data.items.length > 5000) return invalid();
    const settings = {}, filter = {};
    if (data.settings !== undefined && !record(data.settings)) return invalid();
    if (data.filter !== undefined && !record(data.filter)) return invalid();
    const cats = ['veg','fruit','meat','dairy','clean','med','bakery','other'];
    const ids = new Set();
    const items = data.items.map(item => {
      if (!record(item)) return invalid();
      const { id, created = id, name, qty, price = 0, priceKnown, cat = 'other', note = '', done = false } = item;
      if (!Number.isSafeInteger(id) || id < 1 || ids.has(id) || !Number.isSafeInteger(created) || created < 0 ||
          typeof name !== 'string' || !name.trim() || typeof note !== 'string' || typeof done !== 'boolean' ||
          !Number.isFinite(qty) || qty < 1 || !Number.isFinite(price) || price < 0 ||
          !Number.isFinite(qty * price) || !cats.includes(cat) ||
          (priceKnown !== undefined && (typeof priceKnown !== 'boolean' || (!priceKnown && price !== 0)))) return invalid();
      ids.add(id);
      return { id, created, name, qty, price, cat, note, done, ...(priceKnown===undefined?{}:{priceKnown}) };
    });
    if (!Number.isFinite(items.reduce((total,row)=>total+row.qty*row.price,0))) return invalid();
    const incoming = data.settings || {};
    const validSettings = {
      listName:s=>typeof s==='string' && !!s.trim(),
      currency:s=>['د.أ','ر.س','$','د.ع','﷼'].includes(s),
      sortMode:s=>['newest','category','price','name'].includes(s),
      reminderEnabled:s=>typeof s==='boolean',
      reminderTime:s=>typeof s==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s),
      lastReminderDate:s=>typeof s==='string' && /^(?:\d{4}-\d{2}-\d{2})?$/.test(s)
    };
    for (const [key,isValid] of Object.entries(validSettings)) {
      if (!(key in incoming)) continue;
      if (!isValid(incoming[key])) return invalid();
      settings[key] = incoming[key];
    }
    const incomingFilter=data.filter || {};
    if (['all','open','done'].includes(incomingFilter.status)) filter.status=incomingFilter.status;
    if (['all',...cats].includes(incomingFilter.category)) filter.category=incomingFilter.category;
    return { items, settings, filter };
  }

  function planBackupMerge(current, incoming, { currentCurrency, incomingCurrency, limit = 5000 } = {}) {
    // Compare the complete item content, not names alone: status, quantities,
    // pricing and notes are meaningful. Count matches so duplicates deliberately
    // present in a single backup are retained once, not multiplied on re-import.
    const key = item => JSON.stringify([item.name.normalize('NFC').trim(), item.qty, item.price,
      item.priceKnown !== false, item.cat, (item.note ?? '').normalize('NFC').trim(), item.done]);
    const remaining = new Map();
    for (const item of current) {
      const k = key(item);
      remaining.set(k, (remaining.get(k) || 0) + 1);
    }
    const ids = new Set(current.map(item => item.id));
    const reserved = new Set([...ids, ...incoming.map(item => item.id)]);
    const items = [...current];
    let skipped = 0, nextId = 1;
    for (const item of incoming) {
      const k = key(item), count = remaining.get(k) || 0;
      if (count) { remaining.set(k, count - 1); skipped++; continue; }
      if (item.price > 0 && currentCurrency && incomingCurrency !== currentCurrency)
        throw Error('لا يمكن دمج أسعار بعملة مختلفة أو غير مذكورة.');
      let id = item.id;
      if (ids.has(id)) {
        while (reserved.has(nextId)) nextId++;
        id = nextId++;
        reserved.add(id);
      }
      ids.add(id);
      items.push({ ...item, id });
      if (items.length > limit) throw Error('يتجاوز الدمج الحد الأقصى للأصناف.');
    }
    if (!Number.isFinite(items.reduce((sum,item)=>sum+item.qty*item.price,0)))
      throw Error('يتجاوز مبلغ الدمج الحد المدعوم.');
    return { items, added: items.length-current.length, skipped };
  }

  function checkout(items) {
    let pending = 0, unpriced = 0, amount = 0;
    for (const item of items) {
      if (item.done) continue;
      pending++;
      if (item.priceKnown === false) unpriced++;
      else amount += (Number(item.price) || 0) * (Number(item.qty) || 1);
    }
    return {pending, unpriced, amount};
  }

  const api = Object.freeze({ westernDigits, readNumber, dayKey, calendarReminder, parseBackup, planBackupMerge, checkout });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.shoppingQuality = api;
})(globalThis);
