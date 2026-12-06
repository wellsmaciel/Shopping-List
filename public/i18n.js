// Interface Language: applies a flat key -> text dictionary to the DOM.
// Elements carry their key in data-i18n (text) or data-i18n-attr="attr:key;attr:key".
const i18n = (() => {
  const STORAGE_KEY = 'language';
  const LANGUAGES = ['en', 'ga', 'pt-BR', 'es'];
  let dictionary = {};
  let numberFormat = new Intl.NumberFormat('en');
  let latestRequest = 0;

  function readSaved() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return LANGUAGES.includes(saved) ? saved : undefined;
    } catch (error) {
      return undefined;
    }
  }

  function detectLanguage() {
    for (const tag of navigator.languages ?? []) {
      const base = tag.toLowerCase().split('-')[0];
      const language = LANGUAGES.find((supported) => supported.split('-')[0] === base);
      if (language) return language;
    }
    return 'en';
  }

  function save(language) {
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch (error) {
      // Storage unavailable: the app still works, the choice just is not remembered.
    }
  }

  function t(key) {
    return dictionary[key] !== undefined ? dictionary[key] : key;
  }

  function formatNumber(value) {
    return numberFormat.format(value);
  }

  function apply(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      el.dataset.i18nAttr.split(';').forEach((pair) => {
        const [attr, key] = pair.split(':');
        if (attr && key) el.setAttribute(attr.trim(), t(key.trim()));
      });
    });
    root.querySelectorAll('[data-i18n-number]').forEach((el) => {
      el.textContent = formatNumber(Number(el.dataset.i18nNumber));
    });
    document.title = t('page.title');
  }

  async function setLanguage(language, { remember = true } = {}) {
    const request = ++latestRequest;
    let nextDictionary;
    try {
      const response = await fetch(`/i18n/${language}.json`);
      if (!response.ok) throw new Error(`Could not load language file (${response.status})`);
      nextDictionary = await response.json();
    } catch (error) {
      if (request === latestRequest) throw error;
      return;
    }

    if (request !== latestRequest) return;
    dictionary = nextDictionary;
    numberFormat = new Intl.NumberFormat(language);
    document.documentElement.lang = language;
    apply();
    if (remember) save(language);
  }

  async function init() {
    const language = readSaved() ?? detectLanguage();
    await setLanguage(language, { remember: false }).catch((error) => console.error('Error:', error));
  }

  return { t, formatNumber, apply, setLanguage, init };
})();
