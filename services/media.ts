import { supabase } from '@/lib/supabase/client';
import { AppError, unwrap } from './errors';

export type Bucket = 'business-media' | 'dog-photos';

const MAX_SIDE = 1600;

/** Reduce la imagen antes de subirla. Al redibujarla también se pierde la ubicación GPS de la foto. */
async function prepare(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new AppError('imageType');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new AppError('imageType');
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new AppError('imageType');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84));
  if (!blob) throw new AppError('imageType');
  return blob;
}

/** Sube una imagen a la carpeta del usuario y devuelve su ruta. */
export async function uploadImage(bucket: Bucket, userId: string, file: File): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.jpg`;
  unwrap(await supabase.storage.from(bucket).upload(path, await prepare(file), { contentType: 'image/jpeg', cacheControl: '31536000' }));
  return path;
}

/** Limpieza sin bloquear: si falla, solo queda un archivo sin usar. */
export async function removeImage(bucket: Bucket, path: string | null) {
  if (path) await supabase.storage.from(bucket).remove([path]).catch(() => undefined);
}

export function publicUrl(path: string | null): string | null {
  if (!path) return null;
  if (import.meta.env.VITE_DEMO === 'true') return window.woffyDemoMedia?.('business-media', path) ?? null;
  return supabase.storage.from('business-media').getPublicUrl(path).data.publicUrl;
}

/** Enlaces temporales para las fotos privadas de los perros. */
export async function signedUrls(paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data } = await supabase.storage.from('dog-photos').createSignedUrls(paths, 3600);
  return new Map(
    (data ?? []).flatMap((d) => {
      if (!d.path || !d.signedUrl) return [];
      const url = import.meta.env.VITE_DEMO === 'true' ? window.woffyDemoMedia?.('dog-photos', d.path) : d.signedUrl;
      return url ? [[d.path, url] as [string, string]] : [];
    }),
  );
}

declare global {
  interface Window {
    /** Solo existe en la demostración, donde los archivos viven en memoria. */
    woffyDemoMedia?: (bucket: Bucket, path: string) => string | null;
  }
}
