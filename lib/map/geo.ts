import type { Point } from '@/types/domain';

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Península, Baleares, Ceuta y Melilla. */
export const SPAIN: Bounds = { west: -9.4, south: 35.2, east: 4.4, north: 43.9 };

export const distanceKm = (a: Point, b: Point) =>
  Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 111.2 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180));

export const contains = (b: Bounds, p: Point) => p.lng >= b.west && p.lng <= b.east && p.lat >= b.south && p.lat <= b.north;

export const centerOf = (b: Bounds): Point => ({ lat: (b.south + b.north) / 2, lng: (b.west + b.east) / 2 });

/**
 * Amplía la zona visible hasta una cuadrícula fija. Los desplazamientos cortos caen en la misma
 * celda, así que se reutiliza la respuesta anterior en lugar de volver a consultar.
 */
export function snapBounds(b: Bounds): Bounds {
  const step = 2 ** Math.ceil(Math.log2(Math.max(b.east - b.west, b.north - b.south, 0.002) / 4));
  const down = (n: number) => Math.floor(n / step) * step;
  const up = (n: number) => Math.ceil(n / step) * step;
  const round = (n: number) => Number(n.toFixed(6));
  return { west: round(down(b.west)), south: round(down(b.south)), east: round(up(b.east)), north: round(up(b.north)) };
}

/** Zona equivalente a un nivel de zoom, para cuando no se puede dibujar el mapa. */
export function boundsAround({ lat, lng }: Point, zoom: number): Bounds {
  const half = 180 / 2 ** zoom;
  return { west: lng - half, east: lng + half, south: lat - half * 0.75, north: lat + half * 0.75 };
}
