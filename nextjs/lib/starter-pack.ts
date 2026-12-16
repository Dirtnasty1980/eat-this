/**
 * Das Starter Pack: was eine Anmeldung wert ist.
 *
 * Die Karte liegt für jeden ganz da; ein Konto bringt Must-Eat-Karten.
 */

/** Pro Konto gehören 20 zusätzliche Karten ins Starter Pack. */
export const STARTER_PACK_CARDS = 20;

/** Die Doc-ID des Entitlements — sie IST der Riegel: ein `create()` auf einen
 *  belegten Pfad schlägt fehl, und genau das heißt „schon bekommen". */
export const STARTER_PACK_DOC_ID = 'starter';

/** Reihenfolge der Ebenen im Album: links, rechts, vorne. Wie im offenen Pack
 *  liegt links von der ersten Karte die letzte der Ziehung. */
export function starterCover(cards: string[], front = 0): (string | null)[] {
  const count = cards.length;
  const i = cards[front] ? front : 0;
  return [
    count > 2 ? cards[(i + count - 1) % count] : null,
    count > 1 ? cards[(i + 1) % count] : null,
    cards[i] ?? null,
  ];
}

/**
 * Welche Karten überhaupt zu verschenken sind.
 *
 * Nicht der ganze Stapel: was ohnehin für jeden offen liegt (das öffentliche
 * Schaufenster), ist kein Geschenk. Wer es trotzdem
 * mitgäbe, verteilte ein Fünftel des Packs an Karten, die der Beschenkte schon
 * sieht — und das Pack fühlte sich kleiner an, als es ist.
 */
export function starterPackPool(
  allMustEatIds: string[],
  alreadyHas: ReadonlySet<string>
): string[] {
  return [...new Set(allMustEatIds)].filter((id) => !alreadyHas.has(id));
}

/**
 * Bei der ersten Starter-Vergabe steht die gültige, noch verdeckte Wunschkarte
 * an erster Stelle. Die restlichen Karten kommen aus der Ziehung. Der Pool
 * enthält nur Karten, die das Konto noch nicht aufgedeckt hat.
 */
export function placeWantedFirst(drawn: string[], pool: string[], wanted: string | null): string[] {
  if (!wanted || !pool.includes(wanted)) return drawn;
  const rest = drawn.filter((id) => id !== wanted);
  return [wanted, ...rest].slice(0, drawn.length || 1);
}
