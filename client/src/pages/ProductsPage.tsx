import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Box,
  Edit3,
  GitCompare,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import type { Product } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';

export default function ProductsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [newStock, setNewStock] = useState<number>(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading } = useQuery({
    queryKey: ['products', debouncedSearch, category, lowStockOnly],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '50' });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (category !== 'all') params.set('category', category);
      if (lowStockOnly) params.set('maxStock', '20');
      return apiRequest<{ items: Product[] }>(`/products?${params.toString()}`);
    },
  });

  const { data: compareData, isFetching: comparing } = useQuery({
    queryKey: ['products-compare', selectedIds],
    queryFn: () =>
      apiRequest<{
        products: Array<Product & { revenue: number }>;
        summary: { averagePrice: number; highestRated: string; highestRevenue: string };
      }>(`/products/compare?ids=${selectedIds.join(',')}`),
    enabled: compareOpen && selectedIds.length >= 2,
  });

  const updateStockMutation = useMutation({
    mutationFn: ({ productId, stock }: { productId: string; stock: number }) =>
      apiRequest<{ product: Product; verification: { summary: string } }>(`/products/${productId}`, {
        method: 'PATCH',
        idempotencyKey: `stock-${productId}-${stock}-${Date.now()}`,
        body: JSON.stringify({ stock }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      addToast({
        variant: 'success',
        title: 'Inventory updated & verified',
        description: res.verification.summary,
      });
      setEditingProduct(null);
    },
    onError: (err) => {
      addToast({
        variant: 'error',
        title: 'Inventory update blocked',
        description: err instanceof ApiClientError ? err.message : 'Unable to update stock.',
      });
    },
  });

  const products = data?.items ?? [];
  const canWrite = hasPermission('product:write');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 5 ? [...prev, id] : prev
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Box className="h-5 w-5 text-blue-400" />
            Product &amp; Inventory Management
          </h1>
          <p className="text-xs text-slate-400">
            Search catalog, compare products side-by-side, and execute verified inventory updates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedIds.length >= 2 && (
            <Button variant="secondary" size="sm" onClick={() => setCompareOpen(true)}>
              <GitCompare className="h-3.5 w-3.5" />
              Compare Selected ({selectedIds.length})
            </Button>
          )}
          <Button
            variant={lowStockOnly ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setLowStockOnly((v) => !v)}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Low Stock (&lt;20)
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="flex-wrap">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search products by name, ID, or SKU..."
              className="pl-9"
            />
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All Categories</option>
            <option value="Hardware">Hardware</option>
            <option value="Security">Security</option>
            <option value="AI Modules">AI Modules</option>
            <option value="Cloud Infrastructure">Cloud Infrastructure</option>
            <option value="Analytics">Analytics</option>
          </Select>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-3 font-medium">Compare</th>
                    <th className="pb-3 font-medium">ID</th>
                    <th className="pb-3 font-medium">Product</th>
                    <th className="pb-3 font-medium">Category</th>
                    <th className="pb-3 font-medium text-right">Price</th>
                    <th className="pb-3 font-medium text-right">Stock</th>
                    <th className="pb-3 font-medium text-right">Rating</th>
                    <th className="pb-3 font-medium">Status</th>
                    <th className="pb-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {products.map((p) => (
                    <tr key={p.productId} className="hover:bg-slate-800/30">
                      <td className="py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(p.productId)}
                          onChange={() => toggleSelect(p.productId)}
                          className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-blue-600 cursor-pointer"
                          aria-label={`Select ${p.productId} for comparison`}
                        />
                      </td>
                      <td
                        onClick={() => navigate(`/products/${p.productId}`)}
                        className="py-3 font-mono text-blue-400 hover:underline cursor-pointer"
                      >
                        {p.productId}
                      </td>
                      <td
                        onClick={() => navigate(`/products/${p.productId}`)}
                        className="py-3 cursor-pointer"
                      >
                        <div className="font-medium text-slate-200">{p.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{p.sku}</div>
                      </td>
                      <td className="py-3 text-slate-400">{p.category}</td>
                      <td className="py-3 text-right font-mono text-slate-200">
                        {formatCurrency(p.price)}
                      </td>
                      <td className="py-3 text-right font-mono font-semibold text-slate-100">
                        {p.stock}
                      </td>
                      <td className="py-3 text-right font-mono text-amber-300">
                        <span className="inline-flex items-center gap-1">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          {p.rating}
                        </span>
                      </td>
                      <td className="py-3">
                        <Badge
                          variant={
                            p.status === 'active'
                              ? 'success'
                              : p.status === 'low_stock'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {p.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!canWrite}
                          title={
                            canWrite
                              ? 'Update inventory stock'
                              : 'Requires MANAGER or ADMIN role'
                          }
                          onClick={() => {
                            setEditingProduct(p);
                            setNewStock(p.stock);
                          }}
                        >
                          <Edit3 className="h-3 w-3" />
                          Stock
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Update Stock Modal */}
      <Modal
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title={`Update Inventory — ${editingProduct?.productId ?? ''}`}
        description="Updates MongoDB directly and performs post-write state verification."
      >
        {editingProduct && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-800 bg-[#080C17] p-3 text-xs">
              <div className="font-medium text-slate-200">{editingProduct.name}</div>
              <div className="mt-1 text-slate-400">Current Stock: {editingProduct.stock} units</div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                New Stock Quantity
              </label>
              <Input
                type="number"
                min={0}
                value={newStock}
                onChange={(e) => setNewStock(Number(e.target.value))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditingProduct(null)}>
                Cancel
              </Button>
              <Button
                loading={updateStockMutation.isPending}
                onClick={() =>
                  updateStockMutation.mutate({
                    productId: editingProduct.productId,
                    stock: newStock,
                  })
                }
              >
                <ShieldCheck className="h-4 w-4" />
                Save &amp; Verify
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Compare Modal */}
      <Modal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Product Comparison Matrix"
        className="max-w-3xl"
      >
        {comparing || !compareData ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-[#080C17] p-3">
                <div className="text-slate-400">Average Price</div>
                <div className="mt-1 font-mono text-base font-bold text-white">
                  {formatCurrency(compareData.summary.averagePrice)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080C17] p-3">
                <div className="text-slate-400">Highest Rated</div>
                <div className="mt-1 font-semibold text-amber-300">
                  {compareData.summary.highestRated}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#080C17] p-3">
                <div className="text-slate-400">Top Revenue</div>
                <div className="mt-1 font-semibold text-emerald-300">
                  {compareData.summary.highestRevenue}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2">Product</th>
                    <th className="py-2 text-right">Price</th>
                    <th className="py-2 text-right">Stock</th>
                    <th className="py-2 text-right">Rating</th>
                    <th className="py-2 text-right">Units Sold</th>
                    <th className="py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {compareData.products.map((p) => (
                    <tr key={p.productId}>
                      <td className="py-2.5 font-medium text-slate-200">{p.name}</td>
                      <td className="py-2.5 text-right font-mono">{formatCurrency(p.price)}</td>
                      <td className="py-2.5 text-right font-mono">{p.stock}</td>
                      <td className="py-2.5 text-right font-mono text-amber-300">{p.rating}</td>
                      <td className="py-2.5 text-right font-mono">{p.unitsSold}</td>
                      <td className="py-2.5 text-right font-mono text-emerald-400">
                        {formatCurrency(p.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
