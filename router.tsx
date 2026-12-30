import type { ComponentType } from 'react';
import {
  createBrowserRouter,
  createMemoryRouter,
  Outlet,
  ScrollRestoration,
  type RouteObject,
} from 'react-router';
import PublicLayout from '@/components/layout/PublicLayout';
import { ConfigMissing } from '@/components/layout/ConfigMissing';
import { RouteError } from '@/components/layout/RouteError';
import { isConfigured } from '@/lib/supabase/client';

/** Cada página se descarga solo cuando se visita. */
const page = (load: () => Promise<{ default: ComponentType }>): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load()).default }),
});

function Root() {
  if (!isConfigured) return <ConfigMissing />;
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

const routes: RouteObject[] = [
  {
    element: <Root />,
    errorElement: <RouteError />,
    HydrateFallback: () => null,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { index: true, ...page(() => import('@/pages/public/HomePage')) },
          { path: 'buscar', ...page(() => import('@/pages/public/SearchPage')) },
          { path: 'mapa', ...page(() => import('@/pages/public/MapPage')) },
          { path: 'proponer-negocio', ...page(() => import('@/pages/public/SuggestPage')) },
          { path: 'admin', ...page(() => import('@/pages/admin/AdminPage')) },
          { path: 'negocio/:slug', ...page(() => import('@/pages/public/BusinessPage')) },
          { path: 'profesionales', ...page(() => import('@/pages/public/ForProfessionalsPage')) },
          { path: 'acceder', ...page(() => import('@/pages/auth/LoginPage')) },
          { path: 'registro', ...page(() => import('@/pages/auth/RegisterPage')) },
          { path: 'recuperar', ...page(() => import('@/pages/auth/ForgotPasswordPage')) },
          { path: 'nueva-contrasena', ...page(() => import('@/pages/auth/NewPasswordPage')) },
          ...['sobre', 'contacto', 'privacidad', 'condiciones', 'cookies'].map((path) => ({
            path,
            ...page(() => import('@/pages/public/TextPage')),
          })),
          { path: '*', ...page(() => import('@/pages/public/NotFoundPage')) },
        ],
      },
      {
        path: 'cuenta',
        ...page(() => import('@/components/layout/CustomerLayout')),
        children: [
          { index: true, ...page(() => import('@/pages/customer/CustomerHomePage')) },
          { path: 'reservas', ...page(() => import('@/pages/customer/CustomerBookingsPage')) },
          { path: 'perros', ...page(() => import('@/pages/customer/DogsPage')) },
          { path: 'perfil', ...page(() => import('@/pages/customer/ProfilePage')) },
        ],
      },
      {
        path: 'pro',
        ...page(() => import('@/components/layout/ProfessionalLayout')),
        children: [
          { index: true, ...page(() => import('@/pages/professional/DashboardPage')) },
          { path: 'negocio', ...page(() => import('@/pages/professional/MyBusinessPage')) },
          { path: 'servicios', ...page(() => import('@/pages/professional/ServicesPage')) },
          { path: 'horarios', ...page(() => import('@/pages/professional/HoursPage')) },
          { path: 'calendario', ...page(() => import('@/pages/professional/CalendarPage')) },
          { path: 'reservas', ...page(() => import('@/pages/professional/ProBookingsPage')) },
          { path: 'clientes', ...page(() => import('@/pages/professional/ClientsPage')) },
          { path: 'configuracion', ...page(() => import('@/pages/professional/SettingsPage')) },
        ],
      },
    ],
  },
];

// La vista previa incrustada no controla la barra de direcciones: ahí la ruta vive en memoria.
export const router =
  import.meta.env.VITE_ROUTER === 'memory' ? createMemoryRouter(routes) : createBrowserRouter(routes);
