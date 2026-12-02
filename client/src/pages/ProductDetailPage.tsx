import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Star } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import type { Product } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: product, isLoading, error } = useQuery({
    queryKey: ['product', id],
    queryFn: () => apiRequest<Product & { revenue: number }>(`/products/${id}`),
    enabled: Boolean(id),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  if (error || !product) {
    return (
      <Card>
        <CardContent className="p-6 text-center space-y-3">
          <p className="text-sm text-rose-300">Product &lsquo;{id}&rsquo; could not be found.</p>
          <Button variant="secondary" onClick={() => navigate('/products')}>
            Back to Catalog
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => navigate('/products')}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Button>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm text-blue-400">{product.productId}</span>
            <Badge
              variant={
                product.status === 'active'
                  ? 'success'
                  : product.status === 'low_stock'
                    ? 'warning'
                    : 'danger'
              }
            >
              {product.status}
            </Badge>
          </div>
          <h1 className="text-xl font-bold text-white">{product.name}</h1>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-400">Unit Price</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">
              {formatCurrency(product.price)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-400">Stock Available</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">{product.stock} units</div>
            <div className="mt-1 text-[11px] text-slate-500">
              Reorder threshold: {product.reorderThreshold}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-400">Total Revenue</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
              {formatCurrency(product.revenue)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">{product.unitsSold} units sold</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-400">Customer Rating</div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-bold text-amber-300">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
              {product.rating}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Product Specifications</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-slate-300">
          <p>{product.description}</p>
          <div className="grid gap-2 pt-2 sm:grid-cols-3 text-slate-400">
            <div>
              Category: <strong className="text-slate-200">{product.category}</strong>
            </div>
            <div>
              SKU: <strong className="font-mono text-slate-200">{product.sku}</strong>
            </div>
            <div>
              Last Updated: <strong className="text-slate-200">{formatDateTime(product.updatedAt)}</strong>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
