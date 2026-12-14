function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validHours(hours: unknown): boolean {
  if (hours === 'closed') return true;
  if (typeof hours !== 'string') return false;

  let previousEnd = '';
  for (const range of hours.split(/,\s*/)) {
    const match = /^((?:[01]\d|2[0-3]):[0-5]\d)[–-]((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(range);
    if (!match) return false;
    const [, start, end] = match;
    if (start < previousEnd || start === end) return false;
    // Ein Zeitfenster über Mitternacht ist das letzte des Öffnungstags.
    previousEnd = end < start ? '24:00' : end;
  }
  return true;
}

/** Sanity und App verwenden dieselben Regeln für datierte Ausnahmen. */
export function validateSpecialHours(items: unknown): true | string {
  if (items == null) return true;
  if (!Array.isArray(items)) return 'Sonderöffnungszeiten müssen eine Liste sein.';

  const dates: { from: string; through: string }[] = [];
  for (const [index, item] of items.entries()) {
    const from = item?.from;
    const through = item?.through ?? from;
    if (!validDate(from) || !validDate(through) || through < from) {
      return `Eintrag ${index + 1} braucht einen gültigen Tag oder einen aufsteigenden Zeitraum.`;
    }
    if (!validHours(item.hours)) {
      return `Bitte für ${from} „closed“ oder aufsteigende, überschneidungsfreie Zeiten wie 12:00–15:00, 18:00–01:00 eintragen.`;
    }
    if (dates.some((other) => from <= other.through && through >= other.from)) {
      return `Der Zeitraum ab ${from} überschneidet sich mit einem anderen Eintrag.`;
    }
    dates.push({ from, through });
  }
  return true;
}
