/*
 * Sprachkatalog (Anzeige-Name auf Deutsch + englischer Name für den Prompt).
 * Wird im Hintergrundskript, im Content-Script und in den UI-Seiten geladen.
 */
var YTLT_LANGUAGES = [
  { code: 'de', de: 'Deutsch', en: 'German' },
  { code: 'en', de: 'Englisch', en: 'English' },
  { code: 'es', de: 'Spanisch', en: 'Spanish' },
  { code: 'fr', de: 'Französisch', en: 'French' },
  { code: 'it', de: 'Italienisch', en: 'Italian' },
  { code: 'pt', de: 'Portugiesisch', en: 'Portuguese' },
  { code: 'nl', de: 'Niederländisch', en: 'Dutch' },
  { code: 'pl', de: 'Polnisch', en: 'Polish' },
  { code: 'ru', de: 'Russisch', en: 'Russian' },
  { code: 'uk', de: 'Ukrainisch', en: 'Ukrainian' },
  { code: 'tr', de: 'Türkisch', en: 'Turkish' },
  { code: 'ar', de: 'Arabisch', en: 'Arabic' },
  { code: 'fa', de: 'Persisch', en: 'Persian' },
  { code: 'he', de: 'Hebräisch', en: 'Hebrew' },
  { code: 'hi', de: 'Hindi', en: 'Hindi' },
  { code: 'bn', de: 'Bengalisch', en: 'Bengali' },
  { code: 'ur', de: 'Urdu', en: 'Urdu' },
  { code: 'ta', de: 'Tamil', en: 'Tamil' },
  { code: 'ja', de: 'Japanisch', en: 'Japanese' },
  { code: 'ko', de: 'Koreanisch', en: 'Korean' },
  { code: 'zh-CN', de: 'Chinesisch (vereinfacht)', en: 'Simplified Chinese' },
  { code: 'zh-TW', de: 'Chinesisch (traditionell)', en: 'Traditional Chinese' },
  { code: 'vi', de: 'Vietnamesisch', en: 'Vietnamese' },
  { code: 'th', de: 'Thailändisch', en: 'Thai' },
  { code: 'id', de: 'Indonesisch', en: 'Indonesian' },
  { code: 'ms', de: 'Malaiisch', en: 'Malay' },
  { code: 'fil', de: 'Filipino', en: 'Filipino' },
  { code: 'sv', de: 'Schwedisch', en: 'Swedish' },
  { code: 'no', de: 'Norwegisch', en: 'Norwegian' },
  { code: 'da', de: 'Dänisch', en: 'Danish' },
  { code: 'fi', de: 'Finnisch', en: 'Finnish' },
  { code: 'is', de: 'Isländisch', en: 'Icelandic' },
  { code: 'cs', de: 'Tschechisch', en: 'Czech' },
  { code: 'sk', de: 'Slowakisch', en: 'Slovak' },
  { code: 'hu', de: 'Ungarisch', en: 'Hungarian' },
  { code: 'ro', de: 'Rumänisch', en: 'Romanian' },
  { code: 'bg', de: 'Bulgarisch', en: 'Bulgarian' },
  { code: 'el', de: 'Griechisch', en: 'Greek' },
  { code: 'sr', de: 'Serbisch', en: 'Serbian' },
  { code: 'hr', de: 'Kroatisch', en: 'Croatian' },
  { code: 'sl', de: 'Slowenisch', en: 'Slovenian' },
  { code: 'lt', de: 'Litauisch', en: 'Lithuanian' },
  { code: 'lv', de: 'Lettisch', en: 'Latvian' },
  { code: 'et', de: 'Estnisch', en: 'Estonian' },
  { code: 'ca', de: 'Katalanisch', en: 'Catalan' },
  { code: 'sq', de: 'Albanisch', en: 'Albanian' },
  { code: 'mk', de: 'Mazedonisch', en: 'Macedonian' },
  { code: 'az', de: 'Aserbaidschanisch', en: 'Azerbaijani' },
  { code: 'kk', de: 'Kasachisch', en: 'Kazakh' },
  { code: 'sw', de: 'Swahili', en: 'Swahili' }
];

var YTLT_AUTO = { code: 'auto', de: 'Automatisch erkennen', en: 'auto-detect' };

/** Englischer Sprachname für Prompts. */
function ytltLangNameEn(code) {
  if (!code || code === 'auto') return null;
  var hit = YTLT_LANGUAGES.find(function (l) {
    return l.code === code || l.code.toLowerCase() === String(code).toLowerCase();
  });
  return hit ? hit.en : String(code);
}

/** Deutscher Anzeigename. */
function ytltLangNameDe(code) {
  if (!code || code === 'auto') return YTLT_AUTO.de;
  var hit = YTLT_LANGUAGES.find(function (l) {
    return l.code === code;
  });
  return hit ? hit.de : String(code);
}

var YTLT_DISPLAY_NAMES = {};

/**
 * Anzeigename in der aktuellen Oberflächensprache (settings.uiLanguage).
 * Nutzt Intl.DisplayNames und fällt auf den deutschen Katalog zurück.
 */
function ytltLangName(code) {
  if (!code || code === 'auto') {
    return typeof YTLTI18n !== 'undefined' ? YTLTI18n.t('label.autoDetect') : YTLT_AUTO.de;
  }
  var locale = typeof YTLTI18n !== 'undefined' ? YTLTI18n.getLocale() : 'de';
  if (!Object.prototype.hasOwnProperty.call(YTLT_DISPLAY_NAMES, locale)) {
    try {
      YTLT_DISPLAY_NAMES[locale] = new Intl.DisplayNames([locale], { type: 'language' });
    } catch (err) {
      YTLT_DISPLAY_NAMES[locale] = null;
    }
  }
  var names = YTLT_DISPLAY_NAMES[locale];
  if (names) {
    try {
      var label = names.of(code);
      if (label) return label;
    } catch (err) {
      /* unbekannter Code – unten weiter */
    }
  }
  return ytltLangNameDe(code);
}
