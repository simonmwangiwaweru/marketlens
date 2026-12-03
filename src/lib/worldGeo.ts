export interface LatLon {
  lat: number;
  lon: number;
}

// [lon, lat] closed-loop polygons for major continents & islands
// Used both for crisp 3D coastline strokes and regular lat-row stipple dot sampling.
export const WORLD_LAND_POLYGONS: Array<Array<[number, number]>> = [
  // North & Central America
  [
    [-168, 65], [-162, 70], [-140, 70], [-125, 71], [-108, 73], [-95, 74],
    [-82, 70], [-78, 63], [-64, 60], [-55, 52], [-60, 46], [-67, 45],
    [-70, 42], [-75, 38], [-76, 35], [-81, 31], [-80, 25], [-82, 27],
    [-85, 30], [-90, 29], [-97, 26], [-96, 19], [-90, 21], [-87, 21],
    [-88, 16], [-83, 15], [-83, 10], [-78, 8], [-80, 7], [-85, 10],
    [-92, 14], [-100, 17], [-105, 20], [-110, 24], [-114, 31], [-117, 32],
    [-122, 37], [-124, 42], [-124, 48], [-130, 54], [-138, 59], [-152, 60],
    [-162, 55], [-166, 60], [-168, 65],
  ],
  // Greenland
  [
    [-52, 60], [-43, 60], [-36, 65], [-22, 70], [-18, 77], [-24, 82],
    [-45, 83], [-65, 80], [-72, 77], [-58, 73], [-52, 68], [-52, 60],
  ],
  // South America
  [
    [-78, 9], [-72, 12], [-62, 10], [-52, 5], [-49, 0], [-35, -6],
    [-38, -13], [-40, -21], [-48, -26], [-53, -33], [-58, -38], [-65, -43],
    [-67, -50], [-69, -55], [-74, -53], [-74, -44], [-72, -35], [-71, -24],
    [-70, -18], [-77, -12], [-81, -5], [-79, 2], [-78, 9],
  ],
  // Great Britain & Ireland
  [
    [-6, 50], [-5, 54], [-6, 58], [-2, 58], [0, 53], [2, 52], [1, 51], [-6, 50],
  ],
  [
    [-10, 52], [-10, 55], [-6, 55], [-6, 52], [-10, 52],
  ],
  // Iceland
  [
    [-24, 64], [-22, 66], [-14, 66], [-14, 64], [-24, 64],
  ],
  // Europe & Eurasia mainland
  [
    [-9, 37], [-9, 43], [-2, 43], [-4, 48], [2, 51], [8, 54], [8, 57],
    [12, 56], [5, 60], [10, 64], [18, 69], [28, 71], [42, 68], [58, 70],
    [72, 73], [90, 76], [112, 75], [136, 72], [160, 70], [178, 66],
    [170, 61], [162, 55], [156, 51], [142, 54], [138, 46], [130, 42],
    [128, 35], [126, 38], [122, 40], [120, 35], [122, 31], [119, 25],
    [110, 21], [107, 17], [109, 12], [104, 10], [100, 13], [103, 2],
    [98, 8], [96, 16], [91, 22], [85, 20], [80, 13], [78, 8],
    [73, 15], [69, 23], [62, 25], [56, 26], [51, 29], [56, 22],
    [54, 17], [44, 13], [39, 21], [34, 28], [32, 31], [36, 36],
    [27, 36], [26, 41], [23, 38], [20, 40], [15, 38], [12, 42],
    [14, 45], [8, 44], [3, 42], [-5, 36], [-9, 37],
  ],
  // Africa
  [
    [-17, 15], [-16, 22], [-10, 31], [-6, 36], [10, 37], [12, 33],
    [25, 32], [32, 31], [35, 26], [42, 13], [51, 12], [46, 2],
    [40, -5], [40, -15], [35, -24], [28, -33], [18, -35], [15, -26],
    [12, -16], [12, -6], [9, 4], [2, 6], [-8, 5], [-14, 10], [-17, 15],
  ],
  // Madagascar
  [
    [44, -25], [44, -18], [49, -12], [50, -16], [47, -25], [44, -25],
  ],
  // Japan
  [
    [130, 32], [134, 34], [140, 36], [141, 41], [145, 44], [142, 45],
    [139, 40], [135, 36], [130, 34], [130, 32],
  ],
  // Sumatra & Java
  [
    [95, 5], [100, 2], [105, -5], [114, -8], [114, -9], [104, -7],
    [98, 0], [95, 5],
  ],
  // Borneo
  [
    [109, 1], [114, 4], [118, 6], [119, 1], [116, -3], [111, -3], [109, 1],
  ],
  // Philippines
  [
    [120, 18], [122, 18], [126, 8], [122, 6], [120, 14], [120, 18],
  ],
  // New Guinea
  [
    [132, -2], [141, -3], [150, -10], [145, -9], [136, -5], [132, -2],
  ],
  // Australia
  [
    [114, -22], [122, -17], [130, -12], [136, -12], [137, -15], [142, -11],
    [146, -18], [153, -26], [151, -34], [147, -38], [139, -36], [132, -32],
    [122, -34], [115, -34], [113, -27], [114, -22],
  ],
  // New Zealand
  [
    [167, -46], [172, -43], [178, -38], [175, -35], [171, -41], [166, -46], [167, -46],
  ],
];

export const COUNTRY_COORDS: Record<string, LatLon> = {
  kenya: { lat: -1.29, lon: 36.82 },
  uganda: { lat: 0.35, lon: 32.58 },
  tanzania: { lat: -6.79, lon: 39.21 },
  ethiopia: { lat: 9.03, lon: 38.74 },
  rwanda: { lat: -1.94, lon: 30.06 },
  nigeria: { lat: 9.08, lon: 8.68 },
  ghana: { lat: 5.6, lon: -0.19 },
  "south africa": { lat: -25.75, lon: 28.19 },
  egypt: { lat: 30.04, lon: 31.24 },
  morocco: { lat: 33.97, lon: -6.85 },
  "united arab emirates": { lat: 24.45, lon: 54.38 },
  uae: { lat: 24.45, lon: 54.38 },
  dubai: { lat: 25.2, lon: 55.27 },
  "saudi arabia": { lat: 24.71, lon: 46.67 },
  qatar: { lat: 25.29, lon: 51.53 },
  oman: { lat: 23.59, lon: 58.38 },
  netherlands: { lat: 52.37, lon: 4.9 },
  holland: { lat: 52.37, lon: 4.9 },
  germany: { lat: 52.52, lon: 13.4 },
  "united kingdom": { lat: 51.51, lon: -0.13 },
  uk: { lat: 51.51, lon: -0.13 },
  france: { lat: 48.86, lon: 2.35 },
  italy: { lat: 41.9, lon: 12.5 },
  spain: { lat: 40.42, lon: -3.7 },
  belgium: { lat: 50.85, lon: 4.35 },
  switzerland: { lat: 46.95, lon: 7.45 },
  poland: { lat: 52.23, lon: 21.01 },
  turkey: { lat: 39.93, lon: 32.86 },
  "united states": { lat: 38.91, lon: -77.04 },
  usa: { lat: 38.91, lon: -77.04 },
  canada: { lat: 45.42, lon: -75.7 },
  brazil: { lat: -15.79, lon: -47.88 },
  mexico: { lat: 19.43, lon: -99.13 },
  japan: { lat: 35.68, lon: 139.69 },
  china: { lat: 39.9, lon: 116.41 },
  india: { lat: 28.61, lon: 77.21 },
  singapore: { lat: 1.35, lon: 103.82 },
  "south korea": { lat: 37.57, lon: 126.98 },
  korea: { lat: 37.57, lon: 126.98 },
  australia: { lat: -35.28, lon: 149.13 },
  vietnam: { lat: 21.03, lon: 105.85 },
  thailand: { lat: 13.76, lon: 100.5 },
  indonesia: { lat: -6.21, lon: 106.85 },
  malaysia: { lat: 3.14, lon: 101.69 },
};

export function resolveCountryCoords(name: string, fallbackOffset: number): LatLon {
  const key = name.trim().toLowerCase();
  if (key && COUNTRY_COORDS[key]) return COUNTRY_COORDS[key];
  for (const [k, coords] of Object.entries(COUNTRY_COORDS)) {
    if (key.includes(k) || k.includes(key)) return coords;
  }
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) % 360;
  }
  return {
    lat: ((hash + fallbackOffset) % 70) - 25,
    lon: ((hash * 2 + fallbackOffset) % 240) - 90,
  };
}

export function haversineKm(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sLat = Math.sin(dLat / 2);
  const sLon = Math.sin(dLon / 2);
  const h =
    sLat * sLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sLon * sLon;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

function pointInRing(lon: number, lat: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isLandLatLon(lat: number, lon: number): boolean {
  for (let i = 0; i < WORLD_LAND_POLYGONS.length; i++) {
    if (pointInRing(lon, lat, WORLD_LAND_POLYGONS[i])) return true;
  }
  return false;
}

export function latLonToSphereXYZ(
  latDeg: number,
  lonDeg: number,
  radius: number
): [number, number, number] {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return [x, y, z];
}

// Generate dense lat-row stipple matrix of world continents matching wireframe globe aesthetic
export function generateLandStipplePoints(
  radius: number,
  latStep = 1.9
): Float32Array {
  const coords: number[] = [];
  for (let lat = -58; lat <= 82; lat += latStep) {
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const lonStep = latStep / cosLat;
    for (let lon = -180; lon < 180; lon += lonStep) {
      if (isLandLatLon(lat, lon)) {
        const [x, y, z] = latLonToSphereXYZ(lat, lon, radius);
        coords.push(x, y, z);
      }
    }
  }
  return new Float32Array(coords);
}
