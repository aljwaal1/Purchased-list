(() => {
  'use strict';
  const instructions = 'افتح ملف .ics وأضف الموعد يدويًا، ثم فعّل تنبيهات التقويم على الآيفون. إذا لم يظهر خيار الإضافة، افتح الملف كمرفق في تطبيق البريد.';
  function date(value, time, now = new Date()) {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
    const chosen = new Date(value + 'T' + time + ':00');
    const two = n => String(n).padStart(2, '0');
    const wall = [chosen.getFullYear(), two(chosen.getMonth() + 1), two(chosen.getDate())].join('-') +
      'T' + two(chosen.getHours()) + ':' + two(chosen.getMinutes());
    return wall === value + 'T' + time && chosen > now ? chosen : false;
  }
  async function deliver(contents, filename, status, downloadOnly = false) {
    const show = message => { status.hidden = false; status.textContent = message; };
    if (!contents) { show('اختر تاريخًا ووقتًا صالحين في المستقبل.'); return; }
    const blob = new Blob([contents], {type:'text/calendar'});
    if (!downloadOnly && typeof File === 'function' && typeof navigator.share === 'function') {
      let data = {files:[new File([blob], filename, {type:'text/calendar'})]};
      let supported = false;
      try { supported = typeof navigator.canShare === 'function' && navigator.canShare(data); } catch (_) {}
      if (supported) {
        try {
          await navigator.share(data);
          show('لم يُضف الموعد تلقائيًا. إن لم يظهر خيار التقويم في قائمة المشاركة، استخدم «تنزيل ملف التقويم». ' + instructions);
        } catch (error) {
          show(error?.name === 'AbortError' ? 'أُلغيت المشاركة ولم يُنزّل أي ملف.' : 'تعذّرت المشاركة. استخدم «تنزيل ملف التقويم».');
        }
        return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    try {
      a.click();
      show('ملف التذكير جاهز. ' + instructions);
    } catch (_) {
      show('تعذّر بدء تنزيل ملف التقويم. حاول مرة أخرى.');
    } finally {
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }
  globalThis.iphoneCalendarReminder = {date, deliver};
})();
