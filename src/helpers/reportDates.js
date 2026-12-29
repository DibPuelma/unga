// Some classrooms have cutoff dates stored with a two-digit year typed by hand
// (e.g. "0026-12-30" instead of "2026-12-30").
export function repairReportDate(date) {
  return typeof date === 'string' ? date.replace(/^00([2-9]\d)-/, '20$1-') : date;
}

export function repairTimePeriods(timePeriods) {
  return Object.fromEntries(
    Object.entries(timePeriods).map(([key, data]) => [key, { ...data, date: repairReportDate(data.date) }])
  );
}
