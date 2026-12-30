/**
 * Mapa base. Por defecto, OpenFreeMap: datos de OpenStreetMap, sin clave y con uso comercial permitido.
 * VITE_MAP_STYLE_URL permite cambiar de proveedor (MapTiler, Stadia, uno propio…) sin tocar el código.
 * Si el proveedor no responde, se dibuja una base sencilla incluida en WOFFY y los negocios siguen visibles.
 */
import { AttributionControl, Map as MapLibre, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { loadPlaces } from '@/lib/places';
import type { Point } from '@/types/domain';
import type { Bounds } from './geo';
import { loadAreas } from './search';

setWorkerUrl(new URL(workerUrl, document.baseURI).href);

const STYLE_URL: string = import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron';
/** "simple" fuerza la base incluida, sin pedir nada a otros servidores. */
export const simpleOnly = STYLE_URL === 'simple';

const colors = { sea: '#cfe0dc', land: '#f7f7f2', other: '#e9ece2', green: '#dfe9da', wood: '#d6e4d3', town: '#efefe6', building: '#e7e6db', line: '#c3cdbf', label: '#3f4a42' };

/** Colores de WOFFY sobre cualquier estilo con el esquema OpenMapTiles, y nombres en su idioma local. */
export function withBrandColors(style: StyleSpecification): StyleSpecification {
  const fills: Record<string, string> = { water: colors.sea, park: colors.green, landcover: colors.wood, landuse: colors.town, building: colors.building };
  const localName = ['case', ['has', 'name:nonlatin'], ['coalesce', ['get', 'name:latin'], ['get', 'name']], ['get', 'name']];
  const layers = style.layers.map((layer) => {
    const source = 'source-layer' in layer ? (layer['source-layer'] ?? '') : '';
    if (layer.type === 'background') return { ...layer, paint: { ...layer.paint, 'background-color': colors.land } };
    if (layer.type === 'fill' && fills[source]) return { ...layer, paint: { ...layer.paint, 'fill-color': fills[source], ...(source === 'building' && { 'fill-outline-color': '#dad9cc' }) } };
    if (layer.type === 'line' && source === 'waterway') return { ...layer, paint: { ...layer.paint, 'line-color': colors.sea } };
    if (layer.type === 'symbol' && ['place', 'water_name', 'waterway', 'transportation_name'].includes(source) && JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name'))
      return {
        ...layer,
        layout: { ...layer.layout, 'text-field': localName },
        ...(source === 'place' && { paint: { ...layer.paint, 'text-color': colors.label } }),
      };
    return layer;
  });
  return { ...style, layers: layers as StyleSpecification['layers'] };
}

const blank: StyleSpecification = { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': colors.sea } }] };

/** Contornos y nombres incluidos en la aplicación. Sin `glyphs`, MapLibre dibuja el texto con las fuentes del dispositivo. */
async function simpleStyle(): Promise<StyleSpecification> {
  const [{ default: shapes }, places, areas] = await Promise.all([import('@/assets/basemap.json'), loadPlaces(), loadAreas()]);
  const label = (name: string, { lat, lng }: Point, rank: number) => ({
    type: 'Feature' as const,
    properties: { name, rank },
    geometry: { type: 'Point' as const, coordinates: [lng, lat] },
  });
  const kind = (value: string) => ['==', ['get', 'kind'], value];
  const text = { 'text-font': ['sans-serif'], 'text-field': ['get', 'name'], 'text-max-width': 8, 'text-padding': 6, 'symbol-sort-key': ['get', 'rank'] };
  const halo = { 'text-halo-color': colors.land, 'text-halo-width': 1.6 };
  return {
    version: 8,
    sources: {
      shapes: { type: 'geojson', data: shapes, attribution: 'IGN de España, Natural Earth, GeoNames' },
      places: { type: 'geojson', data: { type: 'FeatureCollection', features: places.slice(0, 3500).map((p, i) => label(p.name.split('/')[0]!, p, i)) } },
      areas: { type: 'geojson', data: { type: 'FeatureCollection', features: areas.map((a, i) => label(a.name, a, i)) } },
    },
    layers: [
      blank.layers[0]!,
      { id: 'other', type: 'fill', source: 'shapes', filter: kind('other'), paint: { 'fill-color': colors.other } },
      { id: 'spain', type: 'fill', source: 'shapes', filter: kind('spain'), paint: { 'fill-color': colors.land } },
      { id: 'coast', type: 'line', source: 'shapes', filter: kind('spain'), paint: { 'line-color': '#a9bdb2', 'line-width': 1.2 } },
      { id: 'border', type: 'line', source: 'shapes', filter: kind('border'), paint: { 'line-color': colors.line, 'line-width': 1 } },
      { id: 'areas', type: 'symbol', source: 'areas', minzoom: 11.5, layout: { ...text, 'text-size': 13 }, paint: { ...halo, 'text-color': '#6b756d' } },
      {
        id: 'places',
        type: 'symbol',
        source: 'places',
        filter: ['<', ['get', 'rank'], ['step', ['zoom'], 14, 5.2, 45, 6.5, 150, 8, 700, 9, 3500]],
        layout: { ...text, 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11.5, 8, 14, 12, 17] },
        paint: { ...halo, 'text-color': colors.label },
      },
    ],
  } as unknown as StyleSpecification;
}

interface Options {
  container: HTMLElement;
  view: { center: Point; zoom: number } | Bounds;
  label: string;
  /** Avisa de si se ve el mapa completo o la base sencilla. */
  onBase?: (base: 'full' | 'simple') => void;
}

export interface BaseMap {
  map: MapLibre;
  /** Vuelve a intentarlo con el proveedor. */
  retry: () => void;
  destroy: () => void;
}

/** Lanza un error si el navegador no admite WebGL. */
export function createMap({ container, view, label, onBase }: Options): BaseMap {
  let alive = true;
  let simple = false;
  let gotTile = false;
  const map = new MapLibre({
    container,
    style: blank,
    ...('zoom' in view
      ? { center: [view.center.lng, view.center.lat] as [number, number], zoom: view.zoom }
      : { bounds: [view.west, view.south, view.east, view.north] as [number, number, number, number], fitBoundsOptions: { padding: 12 } }),
    minZoom: 3.4,
    maxZoom: 18.5,
    maxBounds: [-22, 30, 14, 51.5],
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false,
    locale: { 'Map.Title': label },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // La atribución de los datos es obligatoria: siempre queda visible.
  map.addControl(new AttributionControl({ compact: false }), 'bottom-right');

  const useSimple = () => {
    if (!alive || simple) return;
    simple = true;
    simpleStyle().then(
      (style) => {
        if (!alive) return;
        map.setStyle(style, { diff: false });
        onBase?.('simple');
      },
      () => onBase?.('simple'),
    );
  };
  const useProvider = async () => {
    simple = false;
    gotTile = false;
    try {
      const response = await fetch(STYLE_URL, { signal: AbortSignal.timeout(7000) });
      if (!response.ok) throw new Error(String(response.status));
      const style = withBrandColors((await response.json()) as StyleSpecification);
      if (!alive || simple) return;
      map.setStyle(style, { diff: false });
      onBase?.('full');
    } catch {
      useSimple();
    }
  };
  map.on('sourcedata', (e) => {
    if ('tile' in e && e.tile && !simple) gotTile = true;
  });
  // Si el proveedor no llega a servir ni una tesela, se cambia a la base incluida. Los fallos sueltos se ignoran.
  map.on('error', (e) => {
    if ('sourceId' in e && !gotTile && !simple) useSimple();
  });
  if (simpleOnly) useSimple();
  else void useProvider();

  return {
    map,
    retry: () => void useProvider(),
    destroy: () => {
      alive = false;
      map.remove();
    },
  };
}
