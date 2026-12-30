# Informe de WOFFY · versión 0.6

El MVP está construido y probado contra PostgreSQL real. **Todavía no se ha conectado a un proyecto de Supabase**, porque faltan las credenciales. Es el paso que queda antes de invitar a nadie.

## Novedades de la versión 0.6

- **Gatos en «Mis mascotas»**, con su propio formulario. Las mascotas, los servicios y las reservas anteriores siguen siendo de perro, sin cambios.
- **Cada servicio indica qué animales admite**, y puede tener una tarifa para gatos.
- **La reserva empieza por la mascota** y solo enseña los servicios que la admiten. El adiestramiento es solo para perros, también en la base de datos.
- **Filtro por mascota** en Explorar.
- **Barra inferior en móvil** para visitantes, clientes, profesionales y administración, también en la ficha del negocio.

## Novedades de la versión 0.5: MAPA WOFFY

- **Mapa** con peluquerías, veterinarios, adiestradores y tiendas de animales, filtros, agrupación de marcadores y lista sincronizada.
- **Buscador** por ciudad, barrio, código postal y nombre del negocio.
- **Fichas sin propietario**, que se pueden **reclamar**. Nadie obtiene una ficha sin revisión.
- **Proponer un negocio**, con detección de repetidos. Nada se publica solo.
- **Administración**: revisar propuestas y reclamaciones, y añadir, editar, verificar u ocultar negocios.
- **Web del negocio** y punto exacto en el mapa, también para los negocios registrados.
- **Preparado para importar**, con registro de cambios e incidencias. No se ha importado ningún negocio.

Reservas, calendario, perros y perfiles no han cambiado.

## Novedades de la versión 0.4

- **Ficha del perro ampliada:** peso, sexo, esterilización, tipo de pelo y carácter, todo opcional. La aplicación avisa de quién puede verla.
- **La ficha llega al negocio**, con la foto, en cada cita. Deja de verse si la cita se cancela.
- **Frase de presentación** de cada negocio, de hasta 140 caracteres.
- **Abierto o cerrado ahora**, según el horario, las vacaciones y las aperturas extra. No impide reservar.
- **Sin Canarias**, en la búsqueda y en el alta de negocios.

## Novedades de la versión 0.3

- **Citas a mano:** el negocio apunta las que llegan por teléfono, WhatsApp o en persona, y esa hora deja de ofrecerse.
- **Precio y duración por tamaño del perro:** opcional y siempre a criterio del negocio.
- **Más allá de Barcelona:** búsqueda por municipio, por distancia y "Cerca de mí". El barrio es opcional.

## 1. Funcionalidades implementadas

**Visitante**
- Búsqueda por ciudad, distancia, categoría, precio, valoración y fecha, con orden y filtros guardados en la URL.
- Ficha con servicios, precios, horario, fotos, contacto y reseñas.
- Estados vacíos preparados para empezar sin negocios.

**Cliente**
- Registro, acceso, recuperación de contraseña y cierre de sesión.
- Perros: añadir, editar, eliminar y foto privada.
- Reserva completa. Puede elegir hora sin cuenta y continuar tras registrarse.
- Detalle y cancelación de citas dentro del plazo del negocio.
- Reseñas, solo de citas completadas y una por cita.

**Profesional**
- Guía de puesta en marcha y publicación solo cuando el negocio está completo.
- Perfil, logotipo, portada y galería.
- Servicios: crear, editar, activar, desactivar y eliminar si no tienen reservas.
- Horario semanal con pausas, vacaciones, bloqueos y horas extra.
- Calendario por día, semana y lista.
- Reservas: ver cliente y perro, cancelar y marcar como completada.

**Toda la aplicación**: español y catalán, con el idioma guardado en el perfil.

## 2. Archivos y componentes

**Nuevos**
- `supabase/migrations/`: ocho migraciones.
- `src/components/map/`, `src/lib/map/`, `src/services/directory.ts` y páginas `MapPage`, `SuggestPage` y `AdminPage`.
- `src/services/`: `auth`, `customer`, `professional`, `media`, `errors`.
- `src/contexts/`: `AuthContext`, `ToastContext`.
- `src/components/professional/`: negocio, imágenes, horarios, excepciones y detalle de cita.
- `src/components/dogs/`, `forms/`, y `CustomerBookingCard`, `ReviewDialog`, `AreaGuard`, `ConfirmDialog`, `ImagePicker`.
- Páginas `HoursPage`, `ForgotPasswordPage` y `NewPasswordPage`.
- `tests/`: pruebas de base de datos y servidor local.

**Modificados**: cabecera, pie, inicio, búsqueda, ficha de negocio, diálogo de reserva, acceso, registro y todas las páginas privadas, que antes eran de solo lectura.

**Sustituidos**: el cálculo de disponibilidad y la búsqueda del navegador (`availability.ts`, `search.ts`, `demo/repository.ts`). Hacen lo mismo, pero ahora en la base de datos.

**Conservados**: marca, colores, componentes base, calendario de elección de hora y sistema de traducciones.

## 3. Base de datos

| Migración | Contenido |
| --- | --- |
| `..._schema.sql` | 10 tablas, restricciones, índices y triggers |
| `..._security.sql` | Permisos mínimos y RLS en todas las tablas |
| `..._functions.sql` | Disponibilidad, búsqueda, reservas y reseñas |
| `..._storage.sql` | Fotos de negocios (públicas) y de perros (privadas) |
| `..._spain_sizes_manual.sql` | Ubicación, precios por tamaño, citas a mano y zona horaria |
| `..._dog_file_tagline_open.sql` | Ficha del perro, frase de presentación, estado abierto o cerrado y zona de servicio |
| `..._directory_map.sql` | Mapa, tiendas, fichas sin propietario, propuestas, reclamaciones e importaciones |
| `..._cats.sql` | Gatos, animales admitidos por servicio y categoría, y tipo de animal en cada cita |

Diferencias con el esquema propuesto:
- `business_hours` admite varias filas por día para representar pausas. Un día sin filas está cerrado, así que `is_closed` no hace falta.
- `availability_exceptions` incluye `is_available`, para abrir horas extra.
- `bookings` guarda copia del nombre del servicio, del perro y del plazo de cancelación, además del precio.
- Las imágenes se guardan como ruta (`logo_path`) y no como URL, para que nadie enlace archivos externos.
- `business_photos` es una tabla nueva para la galería.
- El estado `pending` existe, pero ningún flujo lo usa.

## 4. Variables de entorno

`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y, de forma opcional, `VITE_MAP_STYLE_URL`. Están en `.env.example` y se explican en el README.

## 5. Configuración pendiente

1. Crear el proyecto de Supabase y ejecutar las migraciones.
2. Configurar las direcciones de retorno del acceso.
3. Conectar un proveedor de correo (SMTP) propio. El de Supabase es solo para pruebas y no sirve para el registro público.
4. Dominio y hosting.
5. Revisión legal de privacidad, condiciones y cookies. Faltan el responsable del tratamiento y los plazos de conservación.
6. Correo de contacto real en la página de contacto.

## 6. Pruebas realizadas

| Prueba | Resultado |
| --- | --- |
| 52 pruebas de base de datos: permisos, reservas, precios, ubicación, archivos, mapa, gatos | Todas pasan |
| Migración de gatos sobre datos ya existentes | Mascotas, servicios y reservas idénticos |
| 12 comprobaciones de gatos y barra inferior en navegador, de 320 a 1440 px | Todas pasan |
| 18 comprobaciones del mapa en navegador, con marcadores en sus coordenadas | Todas pasan |
| Mapa con 100.000 negocios de prueba | Una ciudad en menos de 10 ms; toda España, en unos 0,2 s |
| 25 reservas simultáneas de la misma hora | Solo se guarda una |
| 10 reservas simultáneas de horas que se cruzan | Ningún solape |
| 12 intentos simultáneos, web y a mano, sobre la misma hora | Solo se guarda uno |
| Romper las protecciones a propósito | Las pruebas lo detectan |
| Recorrido completo de profesional y cliente en navegador | Pasa |
| Todas las áreas en 4 tamaños (360 a 1440 px) y 2 idiomas | Sin desbordes ni errores |

Las pruebas usan PostgreSQL 16 real y un servidor local que imita la API de Supabase. Los permisos los decide la base de datos con las migraciones reales, pero **no se ha probado el servicio de Supabase**: hay que repetir el recorrido al conectarlo. Tampoco se ha probado en teléfonos físicos. **El mapa con calles no se ha visto funcionando**: el entorno de pruebas no tiene acceso a OpenFreeMap. Se comprobó con respuestas imitadas de ese servicio.

## 7. Limitaciones conocidas

- La portada y el nombre «Peluquería canina» siguen hablando solo de perros. Es una decisión de marca pendiente.
- Los servicios no admiten gatos hasta que cada negocio lo marca.
- El buscador del mapa no encuentra calles. El punto exacto de cada negocio se marca a mano.
- No hay aviso por correo cuando se aprueba o rechaza una reclamación o una propuesta.
- Al aprobar una reclamación, la comprobación la hace una persona del equipo por teléfono o correo.
- Dentro de una misma ciudad, la distancia solo es fiable si el negocio ha marcado su punto exacto.
- La búsqueda muestra 200 negocios como máximo. Con más, hará falta paginar.
- Las citas a mano no se editan: se cancelan y se apuntan de nuevo.
- El negocio guarda datos de personas sin cuenta al apuntar citas. Hay que contemplarlo en los textos legales.
- WOFFY no envía avisos por correo al reservar o cancelar. El negocio debe entrar al panel para ver sus citas.
- El negocio marca cada cita como completada a mano. Hasta entonces, el cliente no puede opinar.
- Bloquear un día no cancela las citas que ya existían. La aplicación avisa de cuántas hay.
- Borrar una cuenta se hace desde el panel de Supabase. Sus citas futuras se cancelan solas, y sus fotos hay que borrarlas aparte. Un profesional con reservas no se puede borrar directamente.
- Un profesional malintencionado podría crear una cuenta de cliente y opinar sobre sí mismo. Hará falta moderación.
- Los negocios registrados se publican sin verificación previa. Solo llevan distintivo los que el equipo marca como verificados.
- La cancelación solo tiene un plazo; no hay penalizaciones.

## 8. Qué necesita más trabajo

**Antes de abrir al público**
1. Correos de confirmación y cancelación.
2. Que cada persona pueda borrar su cuenta desde la aplicación.
3. Mapa del sitio e imagen para compartir, cuando exista el dominio.

**Después**
1. Revisar reseñas desde Administración, que hoy solo gestiona negocios.
2. Posibilidad de responder o denunciar una reseña.
3. Fotografías propias de peluquería, veterinaria y adiestramiento.
