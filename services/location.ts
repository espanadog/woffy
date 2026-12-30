import { AppError } from './errors';

export interface Position {
  lat: number;
  lng: number;
}

/**
 * Ubicación del dispositivo, solo cuando la persona lo pide.
 * Para buscar se redondea a 1 km aproximadamente. No se guarda ni aparece en la URL.
 */
export function getPosition(precise = false): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new AppError('location'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const digits = precise ? 5 : 2;
        resolve({ lat: Number(coords.latitude.toFixed(digits)), lng: Number(coords.longitude.toFixed(digits)) });
      },
      (e) => reject(new AppError(e.code === e.PERMISSION_DENIED ? 'locationDenied' : 'location')),
      { enableHighAccuracy: precise, timeout: 12_000, maximumAge: precise ? 0 : 300_000 },
    );
  });
}

/** Última posición de esta visita. Vive en memoria: al recargar se vuelve a pedir. */
let current: Position | null = null;
export const currentPosition = () => current;
export async function locate(): Promise<Position> {
  current = await getPosition();
  return current;
}
