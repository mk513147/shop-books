import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Page, PageHeader } from '@/components/layout/PageHeader';
import { ErrorState, LoadingState } from '@/components/states';
import { useToast } from '@/components/ui/toast';
import { ProductForm } from '@/features/products/ProductForm';
import {
  forgetPurchasePrices,
  useCreateProduct,
  useCreateProductModels,
  useProduct,
  useProductCosts,
  useSetDefaultCost,
  useUpdateProduct,
} from '@/features/products/products-api';
import { productTitle } from '@/features/products/product-display';
import { newIdempotencyKey } from '@/lib/ids';
import { useQueryClient } from '@tanstack/react-query';

export function NewProductPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const create = useCreateProduct();
  const createModels = useCreateProductModels();
  // "Add another model" of an existing product: /products/new?modelOf=<id>.
  const [params] = useSearchParams();
  const modelOf = params.get('modelOf');
  const template = useProduct(modelOf ?? '', modelOf !== null);
  // One key per opened form: every retry of this form is the same request to the server.
  const [idempotencyKey] = useState(newIdempotencyKey);
  if (modelOf && template.isPending) return <LoadingState label="Loading product…" skeleton="detail" />;
  if (modelOf && template.isError) return <ErrorState title="Could not load the product to add a model to" error={template.error} />;
  const base = modelOf ? template.data : undefined;
  return (
    <Page width="medium">
      <PageHeader
        title={base ? `Add a model of ${productTitle(base)}` : 'Add product'}
        back={base ? { to: `/products/${base.id}`, label: 'Product' } : { to: '/products', label: 'Products' }}
      />
      <ProductForm
        template={base}
        submitLabel={base ? 'Save model' : 'Save product'}
        cancelTo={base ? `/products/${base.id}` : '/products'}
        onSubmitModels={async (results, confirmations) => {
          const created = await createModels.mutateAsync({
            groupWithProductId: base?.id ?? null,
            products: results.map(({ input, purchasePrice }) => ({ ...input, confirmations, ...(purchasePrice !== undefined ? { defaultPurchasePrice: purchasePrice } : {}) })),
            idempotencyKey,
          });
          const first = created[0]!;
          toast({
            title: created.length === 1 ? (base ? 'Model added' : 'Product added') : `${created.length} models added`,
            description: productTitle(first),
            tone: 'success',
          });
          navigate(`/products/${first.id}`, { replace: true });
        }}
        onSubmit={async ({ input, purchasePrice }, confirmations) => {
          const product = await create.mutateAsync({
            input: { ...input, confirmations, ...(purchasePrice !== undefined ? { defaultPurchasePrice: purchasePrice } : {}) },
            idempotencyKey,
          });
          toast({ title: 'Product added', description: productTitle(product), tone: 'success' });
          navigate(`/products/${product.id}`, { replace: true });
        }}
      />
    </Page>
  );
}

export function EditProductPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const product = useProduct(id);
  const update = useUpdateProduct();
  const setCost = useSetDefaultCost(id);
  const [costRevealed, setCostRevealed] = useState(false);
  const costs = useProductCosts(id, costRevealed, 'form');
  // Only the cost record's VERSION is kept (never the price): a change the user kept while hiding
  // the price can still be saved after the loaded price was forgotten.
  const [costVersion, setCostVersion] = useState<number | null>(null);
  const loadedVersion = costs.isSuccess ? costs.data.version : null;
  useEffect(() => {
    if (loadedVersion !== null) setCostVersion(loadedVersion);
  }, [loadedVersion]);
  const hidePurchasePrice = useCallback(() => setCostRevealed(false), []);
  // Forget once the cost query is switched off (removing an enabled query would refetch it).
  useEffect(() => {
    if (!costRevealed) forgetPurchasePrices(queryClient);
  }, [costRevealed, queryClient]);
  // Leaving the screen: forget any loaded price.
  useEffect(() => () => forgetPurchasePrices(queryClient), [queryClient]);

  if (product.isPending) return <LoadingState label="Loading product…" skeleton="detail" />;
  if (product.isError) return <ErrorState title="Could not load this product" error={product.error} />;
  const p = product.data;

  return (
    <Page width="medium">
      <PageHeader title={`Edit ${productTitle(p)}`} back={{ to: `/products/${p.id}`, label: 'Product' }} />
      <ProductForm
        // A fresh form when another version of the product is loaded after a save.
        key={p.id}
        product={p}
        submitLabel="Save changes"
        cancelTo={`/products/${p.id}`}
        initialPurchasePrice={costRevealed && costs.isSuccess ? costs.data.defaultPurchasePrice : undefined}
        purchasePriceLoading={costs.isFetching}
        purchasePriceError={costs.isError}
        onRevealPurchasePrice={() => setCostRevealed(true)}
        onHidePurchasePrice={hidePurchasePrice}
        onSubmit={async ({ input, purchasePrice }, confirmations) => {
          const saved = await update.mutateAsync({ id: p.id, version: p.version, ...input, confirmations });
          if (purchasePrice !== undefined) {
            if (costVersion === null) throw new Error('The purchase price could not be saved: show it again and retry.');
            await setCost.mutateAsync({ defaultPurchasePrice: purchasePrice, version: costVersion });
          }
          forgetPurchasePrices(queryClient);
          toast({ title: 'Product updated', description: productTitle(saved), tone: 'success' });
          navigate(`/products/${saved.id}`, { replace: true });
        }}
      />
    </Page>
  );
}
