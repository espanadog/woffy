import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useI18n } from '@/contexts/I18nContext';
import * as customer from '@/services/customer';
import { toAppError } from '@/services/errors';
import { signedUrls } from '@/services/media';
import * as marketplace from '@/services/marketplace';
import * as professional from '@/services/professional';
import type { SearchParams, Tariff } from '@/types/domain';

// ---------------------------------------------------------------- Público
export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: marketplace.listCategories, staleTime: Infinity });

/** Las que admiten reserva: portada, buscador y Explorar. El mapa usa todas. */
export function useBookableCategories() {
  const query = useCategories();
  return { ...query, data: useMemo(() => query.data?.filter((c) => c.bookable), [query.data]) };
}

export const useNeighborhoods = (city = '', province = '') =>
  useQuery({
    queryKey: ['neighborhoods', city, province],
    queryFn: () => marketplace.listNeighborhoods(city, province),
    enabled: city !== '',
  });

export const useBusinessSearch = (params: SearchParams, enabled = true) =>
  useQuery({
    enabled,
    queryKey: ['businesses', params],
    queryFn: () => marketplace.searchBusinesses(params),
    placeholderData: keepPreviousData,
  });

export const useBusiness = (slug: string) =>
  useQuery({
    queryKey: ['business', slug],
    queryFn: () => marketplace.getBusiness(slug),
    // Mantiene al día "Abierto ahora" sin recargar.
    refetchInterval: 60_000,
  });

export const useAvailableDays = (serviceId: string, size: Tariff | null, from: string, to: string) =>
  useQuery({
    queryKey: ['available-days', serviceId, size, from, to],
    queryFn: () => marketplace.getAvailableDays(serviceId, size, from, to),
    staleTime: 15_000,
  });

export const useSlots = (serviceId: string, size: Tariff | null, date: string | null) =>
  useQuery({
    queryKey: ['slots', serviceId, size, date],
    queryFn: () => marketplace.getSlots(serviceId, size, date ?? ''),
    enabled: date !== null,
    // Las horas libres cambian: siempre se piden de nuevo.
    staleTime: 0,
  });

// ------------------------------------------------------------ Áreas privadas
export const useDogs = () => {
  const { profile } = useAuth();
  return useQuery({ queryKey: ['dogs'], queryFn: customer.listDogs, enabled: profile?.role === 'customer', staleTime: 30 * 60_000 });
};

export const useMyBookings = () =>
  useQuery({ queryKey: ['my-bookings'], queryFn: customer.listMyBookings, staleTime: 10_000 });

export const useMyBusiness = () => {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['my-business'],
    queryFn: () => professional.getMyBusiness(profile?.id ?? ''),
    enabled: profile?.role === 'professional',
  });
};

export const useBusinessBookings = () =>
  useQuery({
    queryKey: ['business-bookings'],
    queryFn: professional.listBusinessBookings,
    staleTime: 10_000,
    refetchInterval: 60_000,
  });

/** Foto privada de un perro, para el negocio que lo atiende. */
export const useDogPhoto = (path: string | null) =>
  useQuery({
    queryKey: ['dog-photo', path],
    queryFn: async () => (await signedUrls([path ?? ''])).get(path ?? '') ?? null,
    enabled: path !== null,
    staleTime: 30 * 60_000,
  });

/**
 * Guarda un cambio, avisa del resultado y refresca los datos.
 * Tras un cambio se invalida todo menos las categorías: es sencillo y evita pantallas desfasadas.
 */
export function useSave<Input, Output>(
  save: (input: Input) => Promise<Output>,
  { success, onSuccess, onError }: { success?: string; onSuccess?: (output: Output) => void; onError?: (code: string) => void } = {},
) {
  const client = useQueryClient();
  const { t } = useI18n();
  const toast = useToast();
  return useMutation({
    mutationFn: save,
    onSuccess: async (output) => {
      await client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'categories' });
      if (success) toast(success);
      onSuccess?.(output);
    },
    onError: (e) => {
      const { code } = toAppError(e);
      toast(t.app.errors[code], 'error');
      onError?.(code);
    },
  });
}
