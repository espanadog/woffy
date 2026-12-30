import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { snapBounds, type Bounds } from '@/lib/map/geo';
import * as directory from '@/services/directory';

/** Pide solo los negocios de la zona visible, algo ampliada para reutilizar la respuesta al desplazarse. */
export function useMapBusinesses(view: Bounds | null, categories: string[]) {
  const area = view && snapBounds(view);
  return useQuery({
    queryKey: ['map', area, [...categories].sort()],
    queryFn: () => directory.mapBusinesses(area!, categories),
    enabled: area !== null,
    placeholderData: keepPreviousData,
    staleTime: 2 * 60_000,
  });
}

export const usePendingClaim = (businessId: string) => {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['pending-claim', businessId],
    queryFn: () => directory.hasPendingClaim(businessId),
    enabled: profile?.role === 'professional' && businessId !== '',
  });
};

export const useAdminOverview = () => useQuery({ queryKey: ['admin', 'overview'], queryFn: directory.adminOverview, staleTime: 10_000 });

export const useAdminBusinesses = (text: string, page: number) =>
  useQuery({ queryKey: ['admin', 'businesses', text, page], queryFn: () => directory.adminListBusinesses(text, page), placeholderData: keepPreviousData, staleTime: 10_000 });
