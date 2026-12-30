// React hängt seinen Fiber an den Knoten, sobald es ihn übernommen hat.
export const hasHydratedNode = (nodes: Element[]) =>
  nodes.some(el => Object.keys(el).some(key => key.startsWith('__reactFiber')));
