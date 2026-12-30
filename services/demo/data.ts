/**
 * DATOS DE MUESTRA. Todo lo que hay en este archivo es ficticio.
 * Ningún negocio, persona, precio u horario es real. No hay reseñas a propósito.
 */
import arena from '@/assets/photos/arena.webp';
import chowBosque from '@/assets/photos/chow-bosque.webp';
import chowMusgo from '@/assets/photos/chow-musgo.webp';
import chowPuerta from '@/assets/photos/chow-puerta.webp';
import collieEstudio from '@/assets/photos/collie-estudio.webp';
import collieFlores from '@/assets/photos/collie-flores.webp';
import collieHojas from '@/assets/photos/collie-hojas.webp';
import corgiAmarillo from '@/assets/photos/corgi-amarillo.webp';
import corgiCachorro from '@/assets/photos/corgi-cachorro.webp';
import corgiFlor from '@/assets/photos/corgi-flor.webp';
import corgiParque from '@/assets/photos/corgi-parque.webp';
import corgiPerfil from '@/assets/photos/corgi-perfil.webp';
import corgiSonrisa from '@/assets/photos/corgi-sonrisa.webp';
import correrMar from '@/assets/photos/correr-mar.webp';
import lavanda from '@/assets/photos/lavanda.webp';
import retratoToller from '@/assets/photos/retrato-toller.webp';
import teckelLampara from '@/assets/photos/teckel-lampara.webp';
import teckelManta from '@/assets/photos/teckel-manta.webp';
import teckelVerde from '@/assets/photos/teckel-verde.webp';
import type { CategorySlug, OpeningInterval, PetSpecies } from '@/types/domain';

type SizeRow = [minutes: number, euros: number] | null;
/** `sizes`: perro pequeño, mediano y grande, y gato. null si no se atiende. Sin `species`, solo perros. */
type Row = [name: string, description: string, minutes: number, euros: number, sizes?: [SizeRow, SizeRow, SizeRow, SizeRow?] | null, species?: PetSpecies[]];

const week = (days: number[], ...ranges: [string, string][]): OpeningInterval[] =>
  days.flatMap((weekday) => ranges.map(([opensAt, closesAt]) => ({ weekday, opensAt, closesAt })));

export interface DemoBusiness {
  slug: string;
  tagline?: string;
  name: string;
  category: CategorySlug;
  area: { city: string; province: string; lat: number; lng: number; neighborhood: string; postalCode: string };
  description: string;
  photos: string[];
  services: Row[];
  hours: OpeningInterval[];
}

export const demoBusinesses: DemoBusiness[] = [
  {
    slug: 'bruma-peluqueria-canina',
    tagline: 'Una cita cada vez, para que ningún perro tenga que esperar.',
    name: 'Bruma',
    category: 'peluqueria',
    area: { city: 'Barcelona', province: 'Barcelona', lat: 41.402, lng: 2.157, neighborhood: 'Gràcia', postalCode: '08012' },
    description:
      'Peluquería pequeña y tranquila, con una sola cita a la vez. Trabajamos sin prisas con perros nerviosos y mantos largos.',
    photos: [chowPuerta, chowMusgo, chowBosque],
    services: [
      ['Baño y cepillado', 'Champú según el tipo de pelo, secado y cepillado.', 60, 22, [[60, 22], [60, 28], [90, 38], [60, 30]], ['dog', 'cat']],
      ['Corte completo', 'Baño, corte a tijera o máquina y repaso de uñas.', 90, 38, [[90, 38], [120, 48], [150, 65]]],
      ['Deslanado', 'Para perros con subpelo, en época de muda.', 90, 42],
      ['Corte de uñas', 'Sin necesidad de baño.', 30, 10, null, ['dog', 'cat']],
    ],
    hours: week([2, 3, 4, 5, 6], ['09:30', '14:00'], ['16:00', '19:30']),
  },
  {
    slug: 'clinica-roure',
    tagline: 'Te explicamos cada paso antes de darlo.',
    name: 'Clínica Roure',
    category: 'veterinario',
    area: { city: 'Madrid', province: 'Madrid', lat: 40.433, lng: -3.698, neighborhood: 'Chamberí', postalCode: '28010' },
    description:
      'Medicina preventiva y consulta general para perros de todas las edades. Explicamos cada paso antes de empezar.',
    photos: [collieEstudio, collieFlores],
    services: [
      ['Consulta general', 'Exploración y orientación sobre los siguientes pasos.', 30, 38, null, ['dog', 'cat']],
      ['Vacunación', 'Revisión previa y vacuna. La pauta la decide el veterinario.', 30, 32],
      ['Revisión anual', 'Exploración completa y plan preventivo.', 60, 55],
    ],
    hours: week([1, 2, 3, 4, 5], ['09:00', '13:30'], ['16:00', '20:00']),
  },
  {
    slug: 'pas-a-pas-educacion',
    tagline: 'Educamos en la calle, donde de verdad hace falta.',
    name: 'Pas a Pas',
    category: 'adiestramiento',
    area: { city: 'València', province: 'Valencia/València', lat: 39.47, lng: -0.377, neighborhood: 'Russafa', postalCode: '46006' },
    description:
      'Educación canina en positivo, en la calle y en el parque. Sesiones individuales para aprender juntos.',
    photos: [correrMar, retratoToller, lavanda],
    services: [
      ['Primera sesión', 'Conocemos a tu perro y definimos un plan.', 60, 45],
      ['Paseo sin tirones', 'Trabajo práctico con correa en tu barrio.', 60, 40],
      ['Llamada y autocontrol', 'Ejercicios en espacio abierto.', 90, 55],
    ],
    hours: week([1, 2, 3, 4, 5, 6], ['10:00', '14:00'], ['17:00', '20:00']),
  },
  {
    slug: 'taller-del-pelo',
    tagline: 'Cortes cómodos para perros con vida de perro.',
    name: 'Taller del Pelo',
    category: 'peluqueria',
    area: { city: 'Madrid', province: 'Madrid', lat: 40.411, lng: -3.702, neighborhood: 'Lavapiés', postalCode: '28012' },
    description: 'Cortes prácticos y fáciles de mantener en casa. Especial atención a razas pequeñas.',
    photos: [teckelManta, teckelVerde, teckelLampara],
    services: [
      ['Baño exprés', 'Lavado y secado para perros pequeños y medianos.', 45, 22],
      ['Baño y corte', 'Corte cómodo para el día a día.', 75, 32, [[75, 32], [90, 38], null]],
      ['Higiene básica', 'Uñas, almohadillas y zona ocular.', 30, 15],
    ],
    hours: week([1, 2, 3, 4, 5], ['10:00', '19:00']),
  },
  {
    slug: 'veterinaria-marina',
    tagline: 'Tu clínica de barrio, con tiempo para tus dudas.',
    name: 'Veterinaria Marina',
    category: 'veterinario',
    area: { city: 'Málaga', province: 'Málaga', lat: 36.72, lng: -4.42, neighborhood: 'El Palo', postalCode: '29017' },
    description: 'Clínica de barrio con cita previa. Reservamos tiempo suficiente para resolver tus dudas.',
    photos: [corgiFlor, corgiSonrisa],
    services: [
      ['Consulta general', 'Exploración y recomendaciones.', 30, 35],
      ['Primera visita de cachorro', 'Revisión, calendario preventivo y consejos.', 45, 40],
      ['Limpieza dental: valoración', 'Exploración previa y presupuesto.', 30, 25],
    ],
    hours: week([1, 2, 3, 4, 5], ['09:30', '19:30']).concat(week([6], ['10:00', '13:30'])),
  },
  {
    slug: 'escola-cadells',
    tagline: 'Los primeros meses marcan la diferencia. Te acompañamos.',
    name: 'Escola de Cadells',
    category: 'adiestramiento',
    area: { city: 'Sabadell', province: 'Barcelona', lat: 41.546, lng: 2.105, neighborhood: '', postalCode: '08201' },
    description: 'Acompañamos los primeros meses de tu cachorro: descanso, mordida, socialización y rutinas.',
    photos: [corgiCachorro, corgiAmarillo],
    services: [
      ['Sesión de cachorros', 'Individual, para perros de hasta seis meses.', 60, 35],
      ['Pack de bienvenida', 'Visita inicial y plan para las primeras semanas.', 90, 60],
    ],
    hours: week([2, 3, 4, 5], ['16:00', '20:00']).concat(week([6, 7], ['10:00', '14:00'])),
  },
  {
    slug: 'can-pinzell',
    tagline: 'Tijera, calma y mucho cariño.',
    name: 'Can Pinzell',
    category: 'peluqueria',
    area: { city: 'Terrassa', province: 'Barcelona', lat: 41.563, lng: 2.013, neighborhood: '', postalCode: '08221' },
    description: 'Baño, cepillado y cortes a tijera. Puedes quedarte durante la sesión si tu perro lo prefiere.',
    photos: [corgiPerfil, corgiParque],
    services: [
      ['Baño y cepillado', 'Incluye secado a mano.', 60, 26],
      ['Peluquería para gatos', 'Cepillado y corte, con calma y sin otros animales cerca.', 60, 34, null, ['cat']],
      ['Corte a tijera', 'Acabado natural según la raza.', 120, 52],
    ],
    hours: week([2, 3, 4, 5, 6], ['09:00', '17:00']),
  },
  {
    slug: 'atento-adiestramiento',
    tagline: 'Para perros con energía de sobra.',
    name: 'Atento',
    category: 'adiestramiento',
    area: { city: 'Bilbao', province: 'Bizkaia', lat: 43.272, lng: -2.948, neighborhood: 'Deusto', postalCode: '48014' },
    description: 'Trabajo de atención y convivencia para perros activos. Sesiones al aire libre.',
    photos: [collieHojas, arena],
    services: [
      ['Valoración inicial', 'Observamos a tu perro en su entorno.', 60, 50],
      ['Sesión individual', 'Objetivos concretos y ejercicios para casa.', 60, 45],
    ],
    hours: week([3, 4, 5, 6, 7], ['09:00', '14:00']),
  },
  {
    slug: 'consulta-encants',
    name: 'Consulta Encants',
    category: 'veterinario',
    area: { city: 'Sevilla', province: 'Sevilla', lat: 37.382, lng: -6.007, neighborhood: 'Triana', postalCode: '41010' },
    description: 'Consulta veterinaria para revisiones y seguimiento. Aún estamos preparando nuestras fotografías.',
    photos: [],
    services: [
      ['Consulta general', 'Exploración y recomendaciones.', 30, 30],
      ['Seguimiento', 'Visita breve para comprobar la evolución.', 30, 20],
    ],
    hours: week([1, 3, 5], ['10:00', '14:00'], ['16:30', '19:30']),
  },
];

export interface DemoPet {
  name: string;
  species?: PetSpecies;
  breed: string;
  size?: string;
  photo?: string;
  notes?: string | null;
  weight?: number;
  sex?: string;
  neutered?: boolean | null;
  coat?: string;
  withDogs?: string;
  withPeople?: string;
}

export const demoDogs: DemoPet[] = [
  { name: 'Nuca', breed: 'Teckel de pelo largo', size: 'small', photo: teckelVerde, notes: 'Le da miedo el secador. Con un premio se tranquiliza.', weight: 7.5, sex: 'female', neutered: true, coat: 'long', withDogs: 'yes', withPeople: 'sometimes' },
  { name: 'Roc', breed: 'Retriever de Nueva Escocia', size: 'medium', photo: retratoToller, notes: null, weight: 19, sex: 'male', neutered: null, coat: 'long', withDogs: 'yes', withPeople: 'yes' },
  { name: 'Mixa', species: 'cat', breed: 'Europeo común', notes: 'Prefiere el transportín tapado.', weight: 4.2, sex: 'female', neutered: true, coat: 'short', withDogs: 'sometimes', withPeople: 'no' },
];

/** Otros clientes ficticios, para que la agenda del panel profesional tenga citas. */
export const demoClients = [
  ['Marc Vidal', 'Trufa', 'Caniche', 6.4, 'curly', 'Tranquila. Prefiere que no le toquen las patas.'],
  ['Irene Soto', 'Kobi', 'Shiba', 10.2, 'medium', null],
  ['Jordi Mas', 'Lluna', 'Mestizo', 14, 'short', 'Es adoptada y desconfía al principio.'],
  ['Carmen Ruiz', 'Max', 'Schnauzer', 8.1, 'wire', null],
  ['Pol Gil', 'Duna', 'Labrador', 28.5, 'short', 'Tira mucho de la correa.'],
  ['Aina Font', 'Bimba', 'Bichón', 5.3, 'curly', null],
] as const;

export interface DemoListing {
  name: string;
  category: CategorySlug;
  city: string;
  province: string;
  neighborhood: string;
  postalCode: string;
  lat: number;
  lng: number;
  exact?: boolean;
  verified?: boolean;
  description?: string;
}

/** Fichas del mapa sin propietario. También son ficticias: no hay teléfonos ni webs a propósito. */
export const demoListings: DemoListing[] = [
  { name: 'La Tienda de Greta', category: 'tienda', city: 'Barcelona', province: 'Barcelona', neighborhood: 'Sant Antoni', postalCode: '08015', lat: 41.3792, lng: 2.1602, exact: true, verified: true, description: 'Alimentación, camas y juguetes para perros.' },
  { name: 'Pinso i Companyia', category: 'tienda', city: 'Barcelona', province: 'Barcelona', neighborhood: 'el Clot', postalCode: '08026', lat: 41.4098, lng: 2.1887, exact: true },
  { name: 'Veterinaria del Parc', category: 'veterinario', city: 'Barcelona', province: 'Barcelona', neighborhood: 'Sants', postalCode: '08014', lat: 41.3757, lng: 2.1378, exact: true },
  { name: 'Estilo Canino Horta', category: 'peluqueria', city: 'Barcelona', province: 'Barcelona', neighborhood: 'Horta', postalCode: '08031', lat: 41.4298, lng: 2.1611, exact: true },
  { name: 'Collar y Correa', category: 'tienda', city: 'Madrid', province: 'Madrid', neighborhood: 'Malasaña', postalCode: '28004', lat: 40.4262, lng: -3.7045, exact: true, description: 'Accesorios para el paseo y comida a granel.' },
  { name: 'Huella Norte', category: 'adiestramiento', city: 'Madrid', province: 'Madrid', neighborhood: 'Retiro', postalCode: '28009', lat: 40.4189, lng: -3.6741, exact: true },
  { name: 'Clínica Olmo', category: 'veterinario', city: 'Madrid', province: 'Madrid', neighborhood: 'Carabanchel', postalCode: '28025', lat: 40.3853, lng: -3.7374, exact: true },
  { name: 'El Hueso Azul', category: 'tienda', city: 'València', province: 'Valencia/València', neighborhood: 'Benimaclet', postalCode: '46020', lat: 39.4853, lng: -0.3589, exact: true },
  { name: 'Mundo Pelaje', category: 'peluqueria', city: 'Zaragoza', province: 'Zaragoza', neighborhood: 'Delicias', postalCode: '50010', lat: 41.6501, lng: -0.9081, exact: true },
  { name: 'Pata a Pata', category: 'tienda', city: 'Sevilla', province: 'Sevilla', neighborhood: 'Triana', postalCode: '41010', lat: 37.3826, lng: -6.0061, exact: true },
  { name: 'Veterinaria da Ría', category: 'veterinario', city: 'A Coruña', province: 'A Coruña', neighborhood: '', postalCode: '15001', lat: 43.372, lng: -8.396 },
  { name: 'Ca Nostra Mascotes', category: 'tienda', city: 'Palma', province: 'Illes Balears', neighborhood: '', postalCode: '07001', lat: 39.569, lng: 2.65 },
  { name: 'Educan Vega', category: 'adiestramiento', city: 'Granada', province: 'Granada', neighborhood: '', postalCode: '18001', lat: 37.178, lng: -3.601 },
  { name: 'Tijeras y Rabos', category: 'peluqueria', city: 'Murcia', province: 'Murcia', neighborhood: '', postalCode: '30001', lat: 37.987, lng: -1.13 },
];
