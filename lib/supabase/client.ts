import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Demostración en memoria, con datos ficticios. Se decide al compilar. */
export const isDemo = import.meta.env.VITE_DEMO === 'true';
export const isConfigured = isDemo || Boolean(url && anonKey);

export const supabase =
  import.meta.env.VITE_DEMO === 'true'
    ? createClient('https://demo.invalid', 'demo', {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: {
          // Se descarga solo en la demostración: no forma parte de la versión de producción.
          fetch: async (input, init) =>
            (await import('@/services/demo/backend')).demoFetch(new Request(input, init)),
        },
      })
    : createClient(url || 'https://sin-configurar.invalid', anonKey || 'sin-configurar');
