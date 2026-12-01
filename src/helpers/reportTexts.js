// Qualitative report texts (general comments, comments per scope and featured
// observations) are stored per time period in `Reports.textsByTimePeriod`:
//
//   { diagnosis: { summary, descriptionByScope, observationsByCore, showInPdf? }, firstSemester: {...}, ... }
//
// Before that column existed a report had a single set of texts, so writing the second
// semester meant deleting the first. Those legacy texts are read as the first semester's
// until the report is saved in the new shape. The legacy columns are never written again,
// so they stay as a backup.

export const TIME_PERIOD_KEYS = ['diagnosis', 'firstSemester', 'secondSemester'];
export const LEGACY_TIME_PERIOD_KEY = 'firstSemester';

const isNonEmptyObject = (value) => (
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0
);

const hasLegacyTexts = (report) => (
  !!report?.summary?.trim() ||
  (isNonEmptyObject(report?.descriptionByScope) &&
    Object.values(report.descriptionByScope).some((text) => typeof text === 'string' && text.trim())) ||
  (isNonEmptyObject(report?.observationsByCore) &&
    Object.values(report.observationsByCore).some((ids) => Array.isArray(ids) && ids.length > 0))
);

// Returns the raw stored texts per time period, with observations as id arrays.
export const getStoredTextsByTimePeriod = (report) => {
  if (isNonEmptyObject(report?.textsByTimePeriod)) return report.textsByTimePeriod;
  if (!hasLegacyTexts(report)) return {};
  return {
    [LEGACY_TIME_PERIOD_KEY]: {
      summary: report.summary || '',
      descriptionByScope: report.descriptionByScope || {},
      observationsByCore: report.observationsByCore || {},
    },
  };
};

export const hasWrittenTexts = (texts) => !!texts && (
  !!texts.summary?.trim() ||
  Object.values(texts.descriptionByScope || {}).some((text) => typeof text === 'string' && text.trim()) ||
  Object.values(texts.observationsByCore || {}).some((items) => Array.isArray(items) && items.length > 0)
);

// A period's texts go in the PDF when the teacher ticked it. Until they choose, the
// texts of active periods are shown and the rest are not.
export const isShownInPdf = (texts, isActive) => (
  typeof texts?.showInPdf === 'boolean' ? texts.showInPdf : !!isActive
);

export const emptyTimePeriodTexts = (scopesObject) => ({
  summary: '',
  descriptionByScope: { ...scopesObject },
  observationsByCore: {},
});

// Only keep the known keys and the expected shape, so the API never stores junk.
export const sanitizeTextsByTimePeriod = (textsByTimePeriod) => {
  if (!textsByTimePeriod || typeof textsByTimePeriod !== 'object') return {};
  return TIME_PERIOD_KEYS.reduce((acc, key) => {
    const texts = textsByTimePeriod[key];
    if (!texts || typeof texts !== 'object') return acc;
    const descriptionByScope = {};
    Object.entries(texts.descriptionByScope || {}).forEach(([scope, text]) => {
      if (typeof text === 'string') descriptionByScope[scope] = text;
    });
    const observationsByCore = {};
    Object.entries(texts.observationsByCore || {}).forEach(([coreId, ids]) => {
      if (Array.isArray(ids)) observationsByCore[coreId] = ids.filter((id) => typeof id === 'string');
    });
    const sanitized = {
      summary: typeof texts.summary === 'string' ? texts.summary : '',
      descriptionByScope,
      observationsByCore,
    };
    if (typeof texts.showInPdf === 'boolean') sanitized.showInPdf = texts.showInPdf;
    return { ...acc, [key]: sanitized };
  }, {});
};
