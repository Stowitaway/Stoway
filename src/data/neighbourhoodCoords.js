// Where the map opens before it fits to the listings (Munich, Marienplatz).
export const MAP_START_CENTER = [48.1374, 11.5755];

// The whole city of Munich as [[west, south], [east, north]]: the default
// view whenever every listing shown is inside it, so a handful of listings
// doesn't zoom the map onto one street.
export const MUNICH_BOUNDS = [[11.36, 48.06], [11.72, 48.25]];

export const LISBON_CENTER = [38.7223, -9.1393];

export const NEIGHBOURHOOD_COORDS = {
  Alfama: [38.7139, -9.1292],
  Baixa: [38.7092, -9.1364],
  Chiado: [38.7107, -9.1427],
  Belém: [38.697, -9.2033],
  Alcântara: [38.7053, -9.178],
  Graça: [38.7167, -9.13],
  "Príncipe Real": [38.715, -9.149],
  "Campo de Ourique": [38.7145, -9.165],
  "Parque das Nações": [38.768, -9.094],
  Areeiro: [38.742, -9.131],
  Benfica: [38.753, -9.208],
  Arroios: [38.728, -9.133],
  Santos: [38.7059, -9.1553],
  Estrela: [38.7128, -9.1622],
  Lapa: [38.7075, -9.165],
  Alvalade: [38.7515, -9.1436],
  Anjos: [38.7266, -9.135],
  "Santa Catarina": [38.7112, -9.147],
  "Bairro Alto": [38.7139, -9.146],
  Marvila: [38.745, -9.108],
  Beato: [38.737, -9.113],
  Ajuda: [38.706, -9.198],
};

function hashToInt(id) {
  const str = String(id);
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return hash;
}

// Deterministic small offset so listings in the same neighbourhood don't
// stack exactly on top of each other on the map.
export function jitterCoords([lat, lng], id) {
  const n = hashToInt(id);
  const seedA = (n * 9301 + 49297) % 233280;
  const seedB = (n * 33329 + 5237) % 233280;
  const offsetA = (seedA / 233280 - 0.5) * 0.012;
  const offsetB = (seedB / 233280 - 0.5) * 0.012;
  return [lat + offsetA, lng + offsetB];
}
