export function notPermanentlyClosed(prefix = ''): string {
  return `${prefix}isOpen != false`;
}

/**
 * Map und Empfehlungen zeigen Spots, die weder dauerhaft (`isOpen: false`)
 * noch vorübergehend (`isClosed: true`) geschlossen sind.
 *
 * @param prefix Pfad zum Restaurant-Dokument, wenn der Filter nicht direkt auf
 *               ihm sitzt — z. B. `'restaurantRef->'` für ein Must Eat oder
 *               `'@->'` innerhalb einer Referenzliste. Leer für das Dokument
 *               selbst.
 */
export function liveRestaurant(prefix = ''): string {
  return `${notPermanentlyClosed(prefix)} && ${prefix}isClosed != true`;
}
