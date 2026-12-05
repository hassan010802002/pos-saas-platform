import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Layers3, PackagePlus, RefreshCw, Search, PlusCircle, Tags } from 'lucide-react';
import { useAuth } from '../auth/auth-context';
import { useTenantWorkspace } from '../tenants/tenant-workspace-context';
import './catalog.css';

type Vertical = 'restaurant' | 'retail';
interface CatalogCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}
interface CatalogVariant {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  is_active: boolean;
}
interface CatalogProduct {
  id: string;
  name: string;
  description: string | null;
  sku: string | null;
  barcode: string | null;
  unit_code: string;
  track_inventory: boolean;
  is_active: boolean;
  catalog_product_variants?: CatalogVariant[];
  catalog_product_categories?: Array<{
    category: { id: string; name: string; slug: string } | null;
  }>;
}
interface ProductPage {
  items: CatalogProduct[];
  nextCursor: string | null;
}

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:3000/api/v1'
).replace(/\/$/, '');

function formatUnitCode(code: string): string {
  const units: Record<string, string> = {
    pcs: 'قطعة',
    piece: 'قطعة',
    kg: 'كجم',
    g: 'جم',
    l: 'لتر',
    ml: 'مل',
    box: 'صندوق',
    pack: 'عبوة',
  };
  return units[code.toLowerCase()] ?? code;
}

async function apiRequest<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    let message = 'تعذر تنفيذ العملية. راجع صلاحياتك واتصال الخادم.';
    if (typeof body === 'object' && body !== null && 'message' in body) {
      const value = (body as { message?: unknown }).message;
      if (typeof value === 'string') message = value;
      else if (Array.isArray(value) && value.every((item) => typeof item === 'string'))
        message = value.join('، ');
    }
    throw new Error(message);
  }
  return body as T;
}

export function CatalogPage() {
  const { session } = useAuth();
  const { current } = useTenantWorkspace();
  const queryClient = useQueryClient();
  const tenantId = current.tenant.id;
  const enabledVerticals = current.tenant.enabled_verticals as Vertical[];
  const [vertical, setVertical] = useState<Vertical>(enabledVerticals[0] ?? 'restaurant');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [productName, setProductName] = useState('');
  const [productSku, setProductSku] = useState('');
  const [productBarcode, setProductBarcode] = useState('');
  const [trackInventory, setTrackInventory] = useState(true);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [activeSection, setActiveSection] = useState<'products' | 'categories' | 'add-product' | 'add-category'>('products');
  const accessToken = session?.access_token;
  const canManage =
    ['owner', 'admin', 'manager'].includes(current.role) &&
    ['trialing', 'active'].includes(current.tenant.status);
  const basePath = `/tenants/${encodeURIComponent(tenantId)}/catalog`;
  const categoriesKey = ['catalog', 'categories', tenantId, vertical] as const;
  const productsKey = ['catalog', 'products', tenantId, vertical, debouncedSearch] as const;

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timeoutId);
  }, [search]);

  useEffect(() => {
    if (!enabledVerticals.includes(vertical)) setVertical(enabledVerticals[0] ?? 'restaurant');
  }, [current.tenant.id, enabledVerticals, vertical]);

  useEffect(() => {
    setSelectedCategoryIds([]);
  }, [tenantId, vertical]);

  const categoriesQuery = useQuery({
    queryKey: categoriesKey,
    enabled: Boolean(accessToken),
    queryFn: () =>
      apiRequest<CatalogCategory[]>(`${basePath}/categories?vertical=${vertical}`, accessToken!),
  });

  const productsQuery = useInfiniteQuery({
    queryKey: productsKey,
    enabled: Boolean(accessToken),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ vertical, limit: '40' });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (pageParam) params.set('cursor', pageParam);
      return apiRequest<ProductPage>(`${basePath}/products?${params.toString()}`, accessToken!);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const createCategory = useMutation({
    mutationFn: () =>
      apiRequest<CatalogCategory>(`${basePath}/categories`, accessToken!, {
        method: 'POST',
        body: JSON.stringify({
          vertical,
          name: categoryName.trim(),
          slug: categorySlug.trim().toLowerCase(),
        }),
      }),
    onSuccess: async () => {
      setCategoryName('');
      setCategorySlug('');
      await queryClient.invalidateQueries({ queryKey: categoriesKey });
    },
  });

  const createProduct = useMutation({
    mutationFn: () =>
      apiRequest<CatalogProduct>(`${basePath}/products`, accessToken!, {
        method: 'POST',
        body: JSON.stringify({
          vertical,
          name: productName.trim(),
          sku: productSku.trim() || undefined,
          barcode: productBarcode.trim() || undefined,
          trackInventory,
          categoryIds: selectedCategoryIds,
        }),
      }),
    onSuccess: async () => {
      setProductName('');
      setProductSku('');
      setProductBarcode('');
      setTrackInventory(true);
      setSelectedCategoryIds([]);
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'products', tenantId],
      });
    },
  });

  const products = useMemo(
    () => productsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [productsQuery.data],
  );

  function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canManage && accessToken) createCategory.mutate();
  }

  function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canManage && accessToken) createProduct.mutate();
  }

  return (
    <section className="catalog-page" dir="rtl">
      <header className="catalog-heading">
        <div>
          <span className="catalog-eyebrow">مساحة العمل / الكتالوج</span>
          <h1>المنتجات والكتالوج</h1>
          <p>أضف المنتجات ونظّمها في تصنيفات واضحة، مع اختيار نوع النشاط.</p>
        </div>
        <label className="catalog-vertical-select">
          <span>نوع النشاط</span>
          <select
            value={vertical}
            onChange={(event) => setVertical(event.target.value as Vertical)}
          >
            {enabledVerticals.map((item) => (
              <option value={item} key={item}>
                {item === 'restaurant' ? 'مطاعم' : 'متاجر'}
              </option>
            ))}
          </select>
        </label>
      </header>

      {!canManage && (
        <p className="catalog-notice">
          يمكنك استعراض البيانات، لكن إضافة المنتجات والتصنيفات متاحة للمالك والمدير فقط.
        </p>
      )}

            <nav className="catalog-workspace-tabs" role="tablist" aria-label="أقسام الكتالوج">
        <button type="button" role="tab" aria-selected={activeSection === 'products'} onClick={() => setActiveSection('products')}>
          <Boxes size={16} /> المنتجات
        </button>
        <button type="button" role="tab" aria-selected={activeSection === 'categories'} onClick={() => setActiveSection('categories')}>
          <Tags size={16} /> التصنيفات
        </button>
        {canManage && (
          <>
            <button type="button" role="tab" aria-selected={activeSection === 'add-product'} onClick={() => setActiveSection('add-product')}>
              <PlusCircle size={16} /> إضافة منتج
            </button>
            <button type="button" role="tab" aria-selected={activeSection === 'add-category'} onClick={() => setActiveSection('add-category')}>
              <Layers3 size={16} /> إضافة تصنيف
            </button>
          </>
        )}
      </nav>

      <div className="catalog-content">
        {activeSection === 'products' && (
          <div className="catalog-single-column">
<article className="catalog-panel">
            <div className="catalog-panel-heading">
              <div className="catalog-panel-icon">
                <Boxes size={19} />
              </div>
              <div>
                <h2>المنتجات</h2>
                <p>{products.length} منتج في الصفحة الحالية</p>
              </div>
            </div>
            <label className="catalog-search">
              <Search size={17} />
              <span className="sr-only">البحث عن منتج</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث باسم المنتج أو الكود..."
              />
            </label>

            {productsQuery.isPending && <p className="catalog-empty">جارٍ تحميل المنتجات...</p>}
            {productsQuery.isError && (
              <p className="catalog-error" role="alert">
                {productsQuery.error.message}
              </p>
            )}
            {!productsQuery.isPending && !productsQuery.isError && products.length === 0 && (
              <p className="catalog-empty">
                لا توجد منتجات مضافة لهذا النشاط حتى الآن. أضف أول منتج من النموذج.
              </p>
            )}
            {products.length > 0 && (
              <div className="catalog-product-list">
                {products.map((product) => (
                  <article className="catalog-product-row" key={product.id}>
                    <div className="catalog-product-thumb">
                      <PackagePlus size={20} />
                    </div>
                    <div className="catalog-product-copy">
                      <strong>{product.name}</strong>
                      <span>
                        {product.sku ? `كود المنتج: ${product.sku}` : 'بدون كود منتج'}
                        {product.barcode ? ` · ${product.barcode}` : ''}
                      </span>
                      <small>
                        {product.catalog_product_variants?.length ?? 0} نوع إضافي · وحدة القياس:{' '}
                        {formatUnitCode(product.unit_code)}
                      </small>
                      {!!product.catalog_product_categories?.length && (
                        <span className="catalog-product-categories">
                          {product.catalog_product_categories
                            .flatMap((item) => (item.category ? [item.category.name] : []))
                            .join('، ')}
                        </span>
                      )}
                    </div>
                    <span
                      className={
                        product.is_active ? 'catalog-status active' : 'catalog-status inactive'
                      }
                    >
                      {product.is_active ? 'نشط' : 'غير نشط'}
                    </span>
                  </article>
                ))}
              </div>
            )}
            {productsQuery.hasNextPage && (
              <button
                className="catalog-secondary-button catalog-load-more"
                type="button"
                disabled={productsQuery.isFetchingNextPage}
                onClick={() => void productsQuery.fetchNextPage()}
              >
                {productsQuery.isFetchingNextPage ? 'جارٍ التحميل...' : 'تحميل المزيد'}
              </button>
            )}
            {productsQuery.isRefetching && (
              <span className="catalog-refresh">
                <RefreshCw size={13} /> تحديث البيانات
              </span>
            )}
          </article>
          </div>
        )}
        {activeSection === 'categories' && (
          <div className="catalog-single-column">
<article className="catalog-panel">
            <div className="catalog-panel-heading">
              <div className="catalog-panel-icon">
                <Layers3 size={19} />
              </div>
              <div>
                <h2>التصنيفات</h2>
                <p>تنظيم المنتجات حسب نوع النشاط</p>
              </div>
            </div>
            {categoriesQuery.isPending && <p className="catalog-empty">جارٍ تحميل التصنيفات...</p>}
            {categoriesQuery.isError && (
              <p className="catalog-error" role="alert">
                {categoriesQuery.error.message}
              </p>
            )}
            {!categoriesQuery.isPending &&
              !categoriesQuery.isError &&
              categoriesQuery.data?.length === 0 && (
                <p className="catalog-empty">لا توجد تصنيفات مضافة بعد.</p>
              )}
            {!!categoriesQuery.data?.length && (
              <div className="catalog-category-list">
                {categoriesQuery.data.map((category) => (
                  <div className="catalog-category-row" key={category.id}>
                    <strong>{category.name}</strong>
                    <span>{category.slug}</span>
                  </div>
                ))}
              </div>
            )}
          </article>
          </div>
        )}
        {canManage && activeSection === 'add-product' && (
          <div className="catalog-single-column">
<article className="catalog-panel">
              <div className="catalog-panel-heading">
                <div>
                  <h2>إضافة منتج</h2>
                  <p>إنشاء سجل منتج جديد</p>
                </div>
              </div>
              <form className="catalog-form" onSubmit={submitProduct}>
                <label htmlFor="catalog-product-name">اسم المنتج</label>
                <input
                  id="catalog-product-name"
                  required
                  minLength={1}
                  maxLength={180}
                  value={productName}
                  onChange={(event) => setProductName(event.target.value)}
                />
                <label htmlFor="catalog-product-sku">
                  كود المنتج <span>اختياري</span>
                </label>
                <input
                  id="catalog-product-sku"
                  maxLength={80}
                  value={productSku}
                  onChange={(event) => setProductSku(event.target.value.toUpperCase())}
                  dir="ltr"
                />
                <label htmlFor="catalog-product-barcode">
                  الباركود <span>اختياري</span>
                </label>
                <input
                  id="catalog-product-barcode"
                  maxLength={80}
                  value={productBarcode}
                  onChange={(event) => setProductBarcode(event.target.value)}
                  dir="ltr"
                />
                {categoriesQuery.data && categoriesQuery.data.length > 0 && (
                  <fieldset className="catalog-category-picker">
                    <legend>التصنيفات</legend>
                    {categoriesQuery.data.map((category) => (
                      <label className="catalog-checkbox" key={category.id}>
                        <input
                          type="checkbox"
                          checked={selectedCategoryIds.includes(category.id)}
                          onChange={(event) =>
                            setSelectedCategoryIds((current) =>
                              event.target.checked
                                ? [...current, category.id]
                                : current.filter((id) => id !== category.id),
                            )
                          }
                        />
                        {category.name}
                      </label>
                    ))}
                  </fieldset>
                )}
                <label className="catalog-checkbox">
                  <input
                    type="checkbox"
                    checked={trackInventory}
                    onChange={(event) => setTrackInventory(event.target.checked)}
                  />{' '}
                  تتبع الكمية بالمخزون
                </label>
                {createProduct.isError && (
                  <p className="catalog-error" role="alert">
                    {createProduct.error.message}
                  </p>
                )}
                {createProduct.isSuccess && (
                  <p className="catalog-success" role="status">
                    تمت إضافة المنتج.
                  </p>
                )}
                <button
                  className="catalog-primary-button"
                  type="submit"
                  disabled={createProduct.isPending}
                >
                  {createProduct.isPending ? 'جارٍ الحفظ...' : 'حفظ المنتج'}
                </button>
              </form>
            </article>
          </div>
        )}
        {canManage && activeSection === 'add-category' && (
          <div className="catalog-single-column">
<article className="catalog-panel">
              <div className="catalog-panel-heading">
                <div>
                  <h2>إضافة تصنيف</h2>
                  <p>أنشئ تصنيفًا لتنظيم الكتالوج</p>
                </div>
              </div>
              <form className="catalog-form" onSubmit={submitCategory}>
                <label htmlFor="catalog-category-name">اسم التصنيف</label>
                <input
                  id="catalog-category-name"
                  required
                  minLength={1}
                  maxLength={120}
                  value={categoryName}
                  onChange={(event) => setCategoryName(event.target.value)}
                />
                <label htmlFor="catalog-category-slug">كود التصنيف</label>
                <input
                  id="catalog-category-slug"
                  required
                  maxLength={120}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={categorySlug}
                  onChange={(event) => setCategorySlug(event.target.value.toLowerCase())}
                  dir="ltr"
                  placeholder="hot-drinks"
                />
                <small className="catalog-field-hint">
                  اكتب أحرفًا إنجليزية صغيرة وأرقامًا، واستخدم الشرطة للفصل بين الكلمات.
                </small>
                {createCategory.isError && (
                  <p className="catalog-error" role="alert">
                    {createCategory.error.message}
                  </p>
                )}
                {createCategory.isSuccess && (
                  <p className="catalog-success" role="status">
                    تمت إضافة التصنيف.
                  </p>
                )}
                <button
                  className="catalog-primary-button"
                  type="submit"
                  disabled={createCategory.isPending}
                >
                  {createCategory.isPending ? 'جارٍ الحفظ...' : 'حفظ التصنيف'}
                </button>
              </form>
            </article>
          </div>
        )}
      </div>

    </section>
  );
}
