/**
 * Genera los datos del buscador del mapa y su base sencilla:
 *   src/assets/postal.json   códigos postales con su punto aproximado
 *   src/assets/areas.json    barrios y distritos con su centro
 *   src/assets/basemap.json  contornos de provincias y países vecinos
 *
 * Uso: node scripts/build-map-data.mjs <carpeta>
 * La carpeta necesita ES.txt (códigos postales de GeoNames), madrid.geojson (barrios) y node_modules con
 * all-the-cities, es-atlas, world-atlas, topojson-client y topojson-simplify.
 *
 * Fuentes: GeoNames (CC BY 4.0), Ayuntamiento de Madrid, IGN de España mediante es-atlas y Natural Earth (dominio público).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? '.');
const require = createRequire(`${dir}/x.js`);
const topojson = { ...require('topojson-client'), ...require('topojson-simplify') };
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const round = (n, d) => Number(n.toFixed(d));
/** WOFFY no ofrece servicio en Canarias por ahora. */
const excluded = /^(35|38)/;

// ------------------------------------------------------------ Códigos postales
const codes = new Map();
for (const line of readFileSync(`${dir}/ES.txt`, 'utf8').split('\n')) {
  const f = line.split('\t');
  if (!f[1] || excluded.test(f[1])) continue;
  codes.set(f[1], [...(codes.get(f[1]) ?? []), [Number(f[9]), Number(f[10])]]);
}
const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const postal = Object.fromEntries(
  [...codes].sort().map(([code, points]) => [code, [round(median(points.map((p) => p[0])), 3), round(median(points.map((p) => p[1])), 3)]]),
);
writeFileSync('src/assets/postal.json', JSON.stringify(postal));

// ---------------------------------------------------------------------- Barrios
const { provinces, places } = read('src/assets/places.json');
const cities = places.slice(0, 400).map(([name, p, lat, lng]) => ({ name, province: provinces[p][0], lat, lng }));
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos((a.lat * Math.PI) / 180));
const areas = new Map();
const add = (name, city, lat, lng) => {
  const key = `${plain(name)}|${city.name}`;
  if (!areas.has(key)) areas.set(key, [name, city.name, city.province, round(lat, 3), round(lng, 3)]);
};
const madrid = cities.find((c) => c.name === 'Madrid');
/** Nombres que la gente usa y el callejero oficial no recoge así. */
const known = { Embajadores: ['Lavapiés'], Universidad: ['Malasaña'], Justicia: ['Chueca'] };
for (const { properties, geometry } of read(`${dir}/madrid.geojson`).features) {
  const points = geometry.coordinates.flat(geometry.type === 'MultiPolygon' ? 2 : 1);
  const mid = (i) => (Math.min(...points.map((p) => p[i])) + Math.max(...points.map((p) => p[i]))) / 2;
  for (const name of [properties.name, ...(known[properties.name] ?? [])]) add(name, madrid, mid(1), mid(0));
}
for (const c of require('all-the-cities')) {
  if (c.country !== 'ES' || c.featureCode !== 'PPLX' || ['City Center', 'Algorta'].includes(c.name)) continue;
  const [lng, lat] = c.loc.coordinates;
  if (lat < 35) continue;
  // Las primeras son las más pobladas: evita asignar un barrio de Barcelona a l'Hospitalet.
  const city = cities.slice(0, 60).filter((x) => km(x, { lat, lng }) < 14).sort((a, b) => cities.indexOf(a) - cities.indexOf(b))[0];
  if (city) add(c.name, city, lat, lng);
}
writeFileSync('src/assets/areas.json', JSON.stringify([...areas.values()]));

// ------------------------------------------------------------------- Mapa base
const box = [-24, 28.9, 16, 53];
/** Los puntos lejanos se llevan al borde: fuera de la zona visible da igual su forma. */
const clamp = ([x, y]) => [round(Math.min(Math.max(x, box[0]), box[2]), 3), round(Math.min(Math.max(y, box[1]), box[3]), 3)];
const tidy = (ring) => ring.map(clamp).filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
const polygons = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const multi = (g, minPoints) => ({ type: 'MultiPolygon', coordinates: polygons(g).map((p) => p.map(tidy).filter((r) => r.length > minPoints)).filter((p) => p.length) });
const shrink = (topology, quantile) => {
  const ready = topojson.presimplify(topology);
  return topojson.simplify(ready, topojson.quantile(ready, quantile));
};

const spain = shrink(read(`${dir}/node_modules/es-atlas/es/provinces.json`), 0.35);
const own = spain.objects.provinces.geometries.filter((g) => !excluded.test(String(g.id).padStart(2, '0')));
const world = shrink(read(`${dir}/node_modules/world-atlas/countries-10m.json`), 0.55);
const neighbours = ['Portugal', 'France', 'Andorra', 'Morocco', 'Algeria', 'Italy', 'Switzerland', 'United Kingdom', 'Ireland', 'Belgium', 'Germany', 'Luxembourg', 'Netherlands', 'Tunisia'];
const feature = (kind, geometry) => ({ type: 'Feature', properties: { kind }, geometry });
const basemap = {
  type: 'FeatureCollection',
  features: [
    ...world.objects.countries.geometries.filter((g) => neighbours.includes(g.properties.name)).map((g) => feature('other', multi(topojson.feature(world, g).geometry, 4))),
    feature('spain', multi(topojson.merge(spain, own), 3)),
    feature('border', {
      type: 'MultiLineString',
      coordinates: topojson.mesh(spain, { type: 'GeometryCollection', geometries: own }, (a, b) => a !== b).coordinates.map(tidy).filter((l) => l.length > 1),
    }),
  ],
};
writeFileSync('src/assets/basemap.json', JSON.stringify(basemap));
console.log(Object.keys(postal).length, 'códigos postales;', areas.size, 'barrios y distritos');
