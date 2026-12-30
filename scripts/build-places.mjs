/**
 * Genera src/assets/places.json: los municipios de España, salvo Canarias, con coordenadas y población.
 * Solo hace falta repetirlo si cambia la lista oficial:
 *   npm i --no-save spanish-cities-info all-the-cities && node scripts/build-places.mjs
 *
 * Fuentes: INE (nombres y provincias) y GeoNames, CC BY 4.0 (centro urbano y población).
 * El centro del término municipal puede quedar lejos del pueblo; por eso se prefiere el de GeoNames.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = process.env.PLACES_MODULES ?? 'node_modules';
const municipalities = JSON.parse(readFileSync(`${root}/spanish-cities-info/dist/data/cities.json`, 'utf8'));
const geonames = require(`${process.cwd()}/${root}/all-the-cities`).filter((c) => c.country === 'ES');

const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** "Alicante/Alacant" se busca por las dos formas. */
const forms = (name) => [name, ...name.split(/\s*[/]\s*/)].map(plain);
const km = (a, b, c, d) => Math.hypot((a - c) * 111, (b - d) * 111 * Math.cos((a * Math.PI) / 180));

/** Nombres oficiales con doble forma, que la fuente abrevia. */
const renamed = { Alacant: 'Alicante/Alacant', Elx: 'Elche/Elx', Donostia: 'Donostia/San Sebastián' };
const provinceNames = { Alacant: 'Alicante/Alacant', Castelló: 'Castellón/Castelló', València: 'Valencia/València', Araba: 'Araba/Álava' };
/** Otras formas por las que la gente busca un municipio. */
const aliases = {
  'Vitoria-Gasteiz': ['Vitoria', 'Gasteiz / Vitoria'], Getxo: ['Algorta'], Sagunt: ['Sagunto'],
  Alcoi: ['Alcoy'], 'Sant Vicent del Raspeig': ['San Vicente del Raspeig', 'San Vicent del Raspeig'],
  'Arganda del Rey': ['Arganda'], Eivissa: ['Ibiza'], Langreo: ['Sama'], Borriana: ['Burriana'], 'la Vila Joiosa': ['Villajoyosa'],
  Xàbia: ['Jávea'], 'Ciutadella de Menorca': ['Ciudadela', 'Ciutadella'], Crevillent: ['Crevillente'], Alboraia: ['Alboraya'],
  Arrasate: ['Mondragón', 'Arrasate / Mondragón'], "Sant Joan d'Alacant": ['San Juan de Alicante'], 'Riba-roja de Túria': ['Ribarroja del Turia'],
  Arahal: ['El Arahal'], Laudio: ['Llodio', 'Laudio / Llodio'], Burlada: ['Burlata'], Palma: ['Palma de Mallorca'], Girona: ['Gerona'],
  Lleida: ['Lérida'], 'A Coruña': ['La Coruña'], Ourense: ['Orense'], 'Castelló de la Plana': ['Castellón de la Plana'], Maó: ['Mahón'],
  Calp: ['Calpe'], Pamplona: ['Iruña'], 'Gernika-Lumo': ['Guernica'], Hondarribia: ['Fuenterrabía'], 'Vila-real': ['Villarreal'], Xàtiva: ['Játiva'],
  'Vélez-Málaga': ['Torre del Mar'], Marbella: ['San Pedro de Alcántara'],
};

const byName = new Map();
for (const c of geonames)
  for (const key of new Set([c.name, ...(c.altName ? [c.altName] : [])].flatMap(forms))) byName.set(key, [...(byName.get(key) ?? []), c]);

let matched = 0;
/** WOFFY no ofrece servicio en Canarias por ahora. La base de datos aplica el mismo límite. */
const excluded = ['Las Palmas', 'Santa Cruz de Tenerife'];
const provinces = Object.keys(municipalities).filter((p) => !excluded.includes(p)).sort((a, b) => a.localeCompare(b, 'es'));
const places = [];
provinces.forEach((province, p) => {
  for (const [source, code, lat, lng] of municipalities[province]) {
    const name = renamed[source] ?? source;
    const known = aliases[source] ?? [];
    const closest = (keys) =>
      keys
        .flatMap((f) => byName.get(f) ?? [])
        .filter((c) => km(lat, lng, c.loc.coordinates[1], c.loc.coordinates[0]) < 25)
        .sort((a, b) => b.population - a.population)[0];
    // Primero el nombre propio; si no aparece, sus otras formas.
    const best = closest(forms(name)) ?? closest(known.flatMap(forms));
    if (best) matched += 1;
    const [x, y] = best ? best.loc.coordinates : [lng, lat];
    places.push([name, p, +y.toFixed(3), +x.toFixed(3), best?.population ?? 0, code.slice(0, 2), known.filter((k) => !k.includes('/')).join('|')]);
  }
});
// Las poblaciones grandes primero: así las sugerencias salen ya ordenadas.
places.sort((a, b) => b[4] - a[4] || a[0].localeCompare(b[0], 'es'));
const codes = provinces.map((_, p) => places.find((x) => x[1] === p)[5]);
writeFileSync('src/assets/places.json', JSON.stringify({ provinces: provinces.map((n, i) => [provinceNames[n] ?? n, codes[i]]), places: places.map((x) => (x[6] ? [...x.slice(0, 4), x[6]] : x.slice(0, 4))) }));
console.log(places.length, 'municipios;', matched, 'con centro urbano de GeoNames');
for (const n of Object.keys(aliases)) if (!places.some((x) => x[0] === n)) console.warn('Sin municipio para el alias:', n);
