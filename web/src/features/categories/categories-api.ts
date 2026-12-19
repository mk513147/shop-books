import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import type { Category, ProductSpecField } from '@/types/api';

export type CategoryStatus = 'active' | 'archived' | 'all';

export function useCategories(status: CategoryStatus = 'all', enabled = true) {
  return useQuery({
    queryKey: ['categories', status],
    queryFn: ({ signal }) =>
      apiRequest<{ categories: Category[] }>(`/categories?status=${status}`, { signal }).then((r) => r.categories),
    enabled,
  });
}

function useCategoryMutation<TVars>(fn: (vars: TVars) => Promise<{ category: Category }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      // Category names are part of supplier search and show on suppliers (not awaited).
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      return queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export const useCreateCategory = () =>
  useCategoryMutation((input: { name: string; description: string | null }) =>
    apiRequest('/categories', { method: 'POST', json: input }),
  );

export const useUpdateCategory = () =>
  useCategoryMutation(
    ({
      id,
      ...changes
    }: {
      id: string;
      name?: string;
      description?: string | null;
      isActive?: boolean;
      isProductUsable?: boolean;
      productSpecs?: ProductSpecField[];
    }) =>
      apiRequest(`/categories/${id}`, { method: 'PATCH', json: changes }),
  );
