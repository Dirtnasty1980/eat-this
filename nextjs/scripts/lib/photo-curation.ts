/**
 * Pure helpers for importing Google Places photos: the fetch width and the
 * owner-photo test that decides which photos may become hero or gallery.
 * Kept free of network access so it is unit-testable.
 */

/**
 * Breite, mit der Fotos bei der Places Photo API abgeholt werden.
 *
 * Die 900px breite Bildspalte der Detailseite will auf einem 2x-Schirm 1800
 * Gerätepixel; unter 1200px ist ein Foto dafür zu klein. Die API gibt bis
 * 4800px her und rechnet pro Anfrage ab, nicht pro Pixel: Breiter zu ziehen
 * kostet beim Import nichts, nur Sanity-Speicher.
 *
 * Ändert nur, was neu importiert wird; Bestandsfotos bleiben so klein, wie sie
 * geholt wurden, und brauchen einen Nachimport.
 */
export const PLACES_PHOTO_MAX_WIDTH_PX = 2400;

// Full names only. A single shared word does not distinguish guests or branches.
const normalized = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFC')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, '');

export function isOwnerPhoto(
  displayName: string | null | undefined,
  restaurantName: string
): boolean {
  const name = normalized(restaurantName);
  return !!name && !!displayName && normalized(displayName) === name;
}

export function googleProfile(value?: string) {
  const url = value?.replace(/^\/\//, 'https://');
  return url && /^https:\/\/maps\.google\.com\/maps\/contrib\/\d+\/?$/.test(url) ? url : undefined;
}

type Candidate = {
  name: string;
  authorAttributions?: { displayName?: string; uri?: string }[];
};
export function ownerPhotos(place: { id: string; photos?: Candidate[] }, restaurantName: string) {
  if (!place.id) return [];
  return (place.photos ?? []).flatMap(({ name, authorAttributions }) => {
    if (
      !name?.startsWith('places/' + place.id + '/photos/') ||
      !/^places\/[\w-]+\/photos\/[\w-]+$/.test(name) ||
      authorAttributions?.length !== 1
    )
      return [];
    const { displayName, uri } = authorAttributions[0];
    const creditUrl = googleProfile(uri);
    if (!creditUrl || !displayName || !isOwnerPhoto(displayName, restaurantName)) return [];
    return [{ name, credit: 'Foto: ' + displayName, creditUrl }];
  });
}
