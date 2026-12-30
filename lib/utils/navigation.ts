/** Destino tras iniciar sesión. Solo rutas de WOFFY, para evitar redirecciones a otras webs. */
export function internalPath(value: string | null): string | null {
  return value && /^\/(?![/\\])/.test(value) ? value : null;
}
