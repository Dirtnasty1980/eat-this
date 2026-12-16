// Der öffentliche Karten- und
// Restaurantinhalt lässt sich ohne das Auth-SDK rendern.
export async function loadDb() {
  const { getDb } = await import('./config');
  return getDb();
}
