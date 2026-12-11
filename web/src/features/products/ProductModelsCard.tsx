import { Layers, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogActions } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { formatInr } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Product } from '@/types/api';
import { specSummary, unitSummary } from './product-display';
import { useLeaveProductGroup, useProductModels } from './products-api';

/**
 * The other models of this product (same group): each opens its own page. "Add another model"
 * copies what the models share into a new product form.
 */
export function ProductModelsCard({ product }: { product: Product }) {
  const grouped = Boolean(product.groupId);
  const models = useProductModels(product.id, grouped);
  const leave = useLeaveProductGroup();
  const toast = useToast();
  const [confirmLeave, setConfirmLeave] = useState(false);

  return (
    <Card data-testid="product-models">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Layers className="size-4" aria-hidden="true" /> Models
          </CardTitle>
          <CardDescription>
            {grouped
              ? 'Other models of this product. Each has its own price, barcode and suppliers.'
              : 'Sell this in other sizes, pages, colours or flavours? Add them as models of this product.'}
          </CardDescription>
        </div>
        <Link to={`/products/new?modelOf=${product.id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <Plus aria-hidden="true" /> Add another model
        </Link>
      </CardHeader>
      {grouped && (
        <CardContent className="space-y-3">
          {models.isPending && <p className="text-sm text-muted-foreground">Loading models…</p>}
          {models.isError && <p className="text-sm text-destructive">{errorMessage(models.error)}</p>}
          {models.isSuccess && (
            <ul className="divide-y rounded-lg border">
              {models.data.map((m) => {
                const current = m.id === product.id;
                const summary = [specSummary(m), unitSummary(m)].filter(Boolean).join(' · ') || m.name;
                return (
                  <li key={m.id} className={cn('flex items-center justify-between gap-3 px-3 py-2.5', current && 'bg-surface-muted/60')}>
                    <div className="min-w-0">
                      {current ? (
                        <p className="font-medium">
                          {summary} <Badge>This model</Badge>
                        </p>
                      ) : (
                        <Link to={`/products/${m.id}`} className="font-medium text-primary hover:underline">
                          {summary}
                        </Link>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {[m.barcode ? `Barcode ${m.barcode}` : null, m.sku ? `SKU ${m.sku}` : null, !m.isActive ? 'Deactivated' : null].filter(Boolean).join(' · ') || ' '}
                      </p>
                    </div>
                    <span className={cn('figure shrink-0 font-semibold', !m.isActive && 'text-muted-foreground')}>{formatInr(m.sellingPrice)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <Button variant="ghost" size="sm" onClick={() => setConfirmLeave(true)}>
            Take this model out of the group
          </Button>
        </CardContent>
      )}
      <Dialog
        open={confirmLeave}
        title="Take this model out of the group?"
        size="sm"
        onClose={() => setConfirmLeave(false)}
        dismissible={!leave.isPending}
        footer={
          <DialogActions>
            <Button variant="outline" disabled={leave.isPending} onClick={() => setConfirmLeave(false)}>
              Cancel
            </Button>
            <Button
              loading={leave.isPending}
              onClick={() =>
                leave.mutate(product.id, {
                  onSuccess: () => {
                    setConfirmLeave(false);
                    toast({ title: 'Taken out of the group', tone: 'success' });
                  },
                })
              }
            >
              Take it out
            </Button>
          </DialogActions>
        }
      >
        <p className="text-sm">It stays a product of its own with the same prices, barcode and suppliers; it is just no longer listed with the other models.</p>
        {leave.isError && (
          <p role="alert" className="callout callout-danger mt-3">
            {errorMessage(leave.error)}
          </p>
        )}
      </Dialog>
    </Card>
  );
}
