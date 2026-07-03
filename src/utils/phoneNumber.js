// اعتبارسنجی و نرمال‌سازی شماره موبایل ایرانی
// فرمت‌های ورودی قابل‌قبول: 09121234567 | 9121234567 | +989121234567 | 00989121234567
// خروجی همیشه فرمت +98912xxxxxxx

function normalizeIranianPhoneNumber(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return null;

  const digitsOnly = rawInput.replace(/\D/g, '');

  let core = null;

  if (digitsOnly.startsWith('0098') && digitsOnly.length === 14) {
    core = digitsOnly.slice(4);
  } else if (digitsOnly.startsWith('98') && digitsOnly.length === 12) {
    core = digitsOnly.slice(2);
  } else if (digitsOnly.startsWith('0') && digitsOnly.length === 11) {
    core = digitsOnly.slice(1);
  } else if (digitsOnly.length === 10) {
    core = digitsOnly;
  }

  if (!core || !/^9\d{9}$/.test(core)) {
    return null;
  }

  return `+98${core}`;
}

module.exports = { normalizeIranianPhoneNumber };