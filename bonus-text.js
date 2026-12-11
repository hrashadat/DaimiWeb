(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DaimiBonusText = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const LANGUAGES = ['az', 'ru', 'en'];

  function parse(value) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(LANGUAGES.map(language => [language, String(value[language] || '').trim()]));
    }
    const text = typeof value === 'string' ? value.trim() : '';
    if (text.startsWith('{')) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return Object.fromEntries(LANGUAGES.map(language => [language, String(parsed[language] || '').trim()]));
        }
      } catch {}
    }
    return { az: text, ru: '', en: '' };
  }

  function serialize(value) {
    const localized = parse(value);
    return JSON.stringify(localized);
  }

  function get(value, language = 'az', fallback = '') {
    const localized = parse(value);
    return localized[language] || localized.az || localized.en || localized.ru || fallback;
  }

  function validate(value, maximum, required = false) {
    if (typeof value !== 'string') return { valid: false, value: '' };
    const source = value.trim();
    let localized;
    if (source.startsWith('{')) {
      try {
        localized = JSON.parse(source);
      } catch {
        return { valid: false, value: '' };
      }
      if (!localized || typeof localized !== 'object' || Array.isArray(localized)) return { valid: false, value: '' };
      if (Object.keys(localized).some(key => !LANGUAGES.includes(key))) return { valid: false, value: '' };
    } else {
      localized = { az: source, ru: '', en: '' };
    }
    const normalized = parse(localized);
    const values = Object.values(normalized);
    const hasText = values.some(text => text.length > 0);
    const valid = (!required || hasText) && values.every(text => Array.from(text).length <= maximum);
    return { valid, value: JSON.stringify(normalized), localized: normalized, hasText };
  }

  return { LANGUAGES, parse, serialize, get, validate };
});
