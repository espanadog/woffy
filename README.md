# WOFFY

Marketplace de servicios para perros en toda España. React, TypeScript, Vite, Tailwind CSS y Supabase.

El estado del proyecto, las pruebas y lo pendiente están en [INFORME.md](INFORME.md).

## Probar sin configurar nada

Necesitas Node.js 22 o posterior.

```bash
npm install
npm run demo
```

Abre una demostración con datos ficticios. Usa las migraciones reales sobre un PostgreSQL que corre dentro del navegador. Todo se borra al recargar.

## Conectar Supabase

1. Crea un proyecto en Supabase, en una región de la Unión Europea.
2. En **SQL Editor**, ejecuta los ocho archivos de `supabase/migrations/`, en orden y de uno en uno. No borran nada: si una tabla ya existe, la migración se detiene. Con la CLI de Supabase, el equivalente es `supabase link` y `supabase db push`.
3. En **Authentication > URL Configuration**, pon la dirección de tu web en *Site URL* y añade a *Redirect URLs*:
   - `http://localhost:5173/**`
   - `https://tu-dominio/**`
4. En **Authentication**, exige contraseñas de al menos 8 caracteres.
5. Copia `.env.example` como `.env.local` y rellena las dos variables.
6. Arranca con `npm run dev`.

No ejecutes `tests/local/bootstrap.sql` en Supabase: recrea piezas que Supabase ya trae.

| Variable | Para qué sirve |
| --- | --- |
| `VITE_SUPABASE_URL` | Dirección del proyecto |
| `VITE_SUPABASE_ANON_KEY` | Clave pública (`anon` o *publishable*). Es visible en el navegador y no da permisos por sí sola |
| `VITE_MAP_STYLE_URL` | Opcional. Proveedor del mapa. Vacía usa OpenFreeMap, sin clave |
| `VITE_DEMO` | `true` activa la demostración. Déjala vacía en producción |

La clave `service_role` no se usa en ningún sitio. No la pongas en el proyecto.

`VITE_ROUTER`, `VITE_DEMO_FS` y `WOFFY_BASE` solo se usan para incrustar la demostración en otra página.

## Publicar

`npm run build` genera `dist/`, una web estática. El hosting debe redirigir todas las rutas a `index.html` y permitir uso comercial.

## Pruebas

```bash
npm test
```

Sin base de datos se ejecutan solo las pruebas de utilidades. Para las de permisos, reservas y simultaneidad hace falta un PostgreSQL 16 o posterior, vacío y desechable:

```bash
createdb woffy
for f in tests/local/bootstrap.sql supabase/migrations/*.sql; do psql -d woffy -v ON_ERROR_STOP=1 -1 -f "$f"; done
TEST_DATABASE_URL=postgres://usuario@localhost/woffy npm test
```

## Estructura

- `supabase/migrations/`: tablas, permisos, funciones y almacenamiento.
- `src/services/`: todas las llamadas a Supabase. Las pantallas no lo usan directamente.
- `src/services/errors.ts`: traduce los códigos de error de la base de datos.
- `src/hooks/queries.ts`: carga, caché y guardado de datos.
- `src/contexts/`: sesión, idioma y avisos.
- `src/lib/i18n/`: textos. Si en catalán falta una clave, el proyecto no compila.
- `src/services/demo/`: solo para la demostración y las pruebas. No entra en producción.

## Cómo se evitan las reservas duplicadas

`create_booking` comprueba la hora y guarda la reserva en una sola transacción, con un bloqueo por negocio. Además, la restricción `bookings_no_overlap` hace que PostgreSQL rechace cualquier solape, venga de donde venga. Nadie puede escribir en la tabla `bookings` directamente.

## Ubicación y hora

- `src/assets/places.json` contiene los 8.044 municipios de España, sin Canarias. Se genera con `scripts/build-places.mjs` a partir de datos del INE y de GeoNames (CC BY 4.0). No se usa ningún servicio de mapas de pago.
- La distancia se mide al centro del municipio, salvo que el negocio marque su punto exacto.
- "Cerca de mí" usa la ubicación del dispositivo solo si la persona la comparte. Se redondea, no se guarda y no aparece en la URL.
- WOFFY no ofrece servicio en Canarias. El límite está en la lista de municipios y en dos restricciones de `businesses`. La hora local de cada negocio ya está preparada, por si se añaden más adelante.
- `get_business` devuelve si el negocio está abierto ahora y cuándo abre o cierra. Es solo informativo.

## MAPA WOFFY

El mapa usa MapLibre GL JS y se descarga solo al abrir `/mapa`.

**Proveedor.** Por defecto, OpenFreeMap: datos de OpenStreetMap, sin clave. Es un servicio sin garantías, así que hay dos salidas: cambiar de proveedor con `VITE_MAP_STYLE_URL`, y una base sencilla incluida (`src/assets/basemap.json`) que aparece sola si el proveedor falla. Si añades una política CSP al hosting, permite ese dominio en `connect-src` y `img-src`, y `blob:` en `worker-src`. La atribución de los datos es obligatoria: no la ocultes.

**Buscador.** Ciudades, barrios y códigos postales salen de archivos propios (`places.json`, `areas.json`, `postal.json`), generados con `scripts/build-map-data.mjs`. No se llama a ningún geocodificador, así que no hay coste ni límite. No traduce una dirección a un punto: el punto exacto se marca en el mapa. Hay barrios de Madrid, Barcelona, Zaragoza, Palma y Burgos; en las demás ciudades se encuentran por el barrio escrito en cada ficha. Si hace falta buscar por calle, CartoCiudad (IGN) es la opción a estudiar.

**Consultas.** `map_businesses` devuelve solo la zona visible. Con más de 300 negocios responde con grupos y su recuento. `find_businesses` busca por nombre, barrio y código postal.

**Fichas.** Todo está en `businesses`. Una ficha sin `owner_id` es informativa: la crea el equipo, una propuesta aprobada o una importación.

| Campo | Significado |
| --- | --- |
| `source`, `source_url`, `external_id` | De dónde salió la ficha |
| `imported_at`, `last_checked_at` | Cuándo se importó y se comprobó |
| `claim_status` | `unclaimed` sin propietario, `registered` creada por él, `claimed` reclamada y comprobada |
| `verification_status` | `verified` solo si lo marca el equipo. Se retira si el propietario cambia nombre, dirección o categoría |
| `status` | `published` equivale a activo; `draft`, a oculto |

**Primer administrador.** Regístrate en WOFFY y ejecuta en el SQL Editor:

```sql
update public.profiles set role = 'admin' where email = 'tu-correo@ejemplo.com';
```

Al volver a entrar verás **Administración** (`/admin`): propuestas, reclamaciones y alta, edición, verificación y ocultación de negocios. Usa una cuenta solo para esto.

**Añadir una categoría.** Una fila en `categories` con su color y su icono (`scissors`, `stethoscope`, `graduation`, `store`, `paw`). Con `bookable = false` aparece en el mapa y no en Explorar.

**Importación futura.** `import_businesses` recibe lotes de hasta 500 filas, solo de un administrador. Actualiza por `external_id`, no duplica, no toca fichas con propietario y anota todo en `import_runs` e `import_events`. Con datos de OpenStreetMap hay que cumplir la licencia ODbL, que incluye atribución y condiciones para las bases de datos derivadas. No se debe extraer información de Google Maps ni de directorios privados.

## Precios, horarios y citas a mano

- Los precios, duraciones y horarios los decide siempre cada negocio.
- Un servicio puede tener un precio y una duración por tamaño de perro (`service_sizes`). Si el negocio cambia el precio mientras alguien reserva, la reserva no se confirma sin avisar.
- `create_manual_booking` guarda las citas que llegan por teléfono, WhatsApp o en persona. Pueden ir fuera del horario, pero nunca solaparse con otra.

## Perros y gatos

- Las mascotas están en la tabla `dogs`, con `species` (`dog` o `cat`). La tabla conserva su nombre para no tocar relaciones, permisos ni reservas.
- `services.species` indica qué animales admite cada servicio. Por defecto, solo perros: admitir gatos lo decide cada negocio.
- `categories.species` indica qué permite cada categoría. El adiestramiento es solo para perros. Lo impiden tres disparadores, al guardar el servicio, al cambiar de categoría y al crear la cita, así que no depende de la pantalla.
- Con precio según la mascota, `service_sizes` guarda una tarifa por tamaño de perro y otra para gatos (`cat`).
- `bookings.dog_species` guarda una copia del tipo de animal, para que el historial no cambie.

## Navegación en móvil

`MobileNav` es la barra inferior. Aparece por debajo de 1024 px, el mismo corte que usa el resto del diseño. Su altura está en `--bottom-bar` (`src/index.css`), que vale 0 en escritorio e incluye la zona segura del dispositivo. Cualquier botón fijo nuevo debe apoyarse en `bottom-(--bottom-bar)`.

## Ficha de la mascota

Todo es opcional salvo el nombre y, en los perros, el tamaño, del que dependen algunos precios. La ven, con su foto, solo los negocios donde esa mascota tiene una cita sin cancelar. Lo decide la base de datos, no la pantalla.

## Datos abiertos

GeoNames (CC BY 4.0), INE, Ayuntamiento de Madrid (barrios, mediante click_that_hood), IGN de España (mediante es-atlas) y Natural Earth.

## Fotografías

Las de la interfaz son de Unsplash (uso comercial permitido), de @alvannee, @lukasz_rawa, @macrz, @o5ky y @marslady. Se obtuvieron del conjunto público `google/dreambooth`, que documenta su origen.
