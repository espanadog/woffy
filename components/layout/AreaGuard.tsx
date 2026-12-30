import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { homeFor, useAuth } from '@/contexts/AuthContext';
import type { Role } from '@/types/domain';

/**
 * Lleva a cada persona a su área. Es comodidad, no seguridad:
 * quien decide qué datos se leen o cambian es el RLS de la base de datos.
 */
export function AreaGuard({ role, children }: { role: Role; children: ReactNode }) {
  const { status, profile, reloadProfile, justSignedOut } = useAuth();
  const location = useLocation();

  if (status === 'loading')
    return (
      <div className="wrap grid gap-5 py-10">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-64" />
      </div>
    );
  if (status === 'error')
    return (
      <div className="wrap py-16">
        <ErrorState onRetry={() => void reloadProfile()} />
      </div>
    );
  if (!profile && justSignedOut()) return <Navigate to="/" replace />;
  if (!profile) return <Navigate to={`/acceder?volver=${encodeURIComponent(location.pathname)}`} replace />;
  if (profile.role !== role) return <Navigate to={homeFor(profile)} replace />;
  return children;
}
