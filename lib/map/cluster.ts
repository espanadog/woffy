import type { Point } from '@/types/domain';

export interface Cluster<T extends Point> extends Point {
  key: string;
  items: T[];
}

/** Posición en píxeles del mapa completo (Web Mercator, teselas de 512). */
export function toPixels({ lat, lng }: Point, zoom: number): [number, number] {
  const size = 512 * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
}

/**
 * Junta los negocios que se taparían entre sí. El seleccionado va siempre aparte, para no perderlo de vista.
 * El servidor envía como mucho unos cientos, así que comparar con los grupos ya hechos es suficiente.
 */
export function clusterItems<T extends Point & { id: string }>(items: T[], zoom: number, selectedId?: string): Cluster<T>[] {
  // El agrupado se calcula por niveles enteros para que no parpadee al hacer zoom.
  const level = Math.floor(zoom);
  const radius = level >= 16 ? 30 : 48;
  const groups: { x: number; y: number; items: T[] }[] = [];
  for (const item of items) {
    const [x, y] = toPixels(item, level);
    const near = item.id !== selectedId && groups.find((g) => g.items[0]!.id !== selectedId && Math.hypot(g.x - x, g.y - y) < radius);
    if (near) near.items.push(item);
    else groups.push({ x, y, items: [item] });
  }
  const mean = (list: T[], key: 'lat' | 'lng') => list.reduce((sum, i) => sum + i[key], 0) / list.length;
  return groups.map((g) => ({ key: g.items.map((i) => i.id).join(), items: g.items, lat: mean(g.items, 'lat'), lng: mean(g.items, 'lng') }));
}
