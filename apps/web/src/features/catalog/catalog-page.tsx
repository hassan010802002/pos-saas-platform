import { useEffect, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Boxes,
  Layers3,
  PackagePlus,
  RefreshCw,
  Search,
  PlusCircle,
  Tags,
  Pencil,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/auth-context';
import { useTenantWorkspace } from '../tenants/tenant-workspace-context';
import { useLocale } from '../../lib/locale';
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
interface CategoryPage {
  items: CatalogCategory[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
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
  const { t, direction, locale } = useLocale();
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
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productDraft, setProductDraft] = useState({
    name: '',
    description: '',
    sku: '',
    barcode: '',
    unitCode: 'pcs',
    trackInventory: true,
    isActive: true,
    categoryIds: [] as string[],
  });
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryDraft, setCategoryDraft] = useState({ name: '', slug: '', isActive: true });
  const [productPageIndex, setProductPageIndex] = useState(0);
  const [categoryPage, setCategoryPage] = useState(1);
  const [activeSection, setActiveSection] = useState<
    'products' | 'categories' | 'add-product' | 'add-category'
  >('products');
  const [toast, setToast] = useState<string | null>(null);
  const accessToken = session?.access_token;
  const canManage =
    ['owner', 'admin', 'manager'].includes(current.role) &&
    ['trialing', 'active'].includes(current.tenant.status);
  const basePath = `/tenants/${encodeURIComponent(tenantId)}/catalog`;
  const categoriesKey = ['catalog', 'categories', tenantId, vertical, categoryPage] as const;
  const productsKey = ['catalog', 'products', tenantId, vertical, debouncedSearch] as const;

  useEffect(() => {
    if (!toast) return;
    const timeoutId = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  useEffect(() => {
    setProductPageIndex(0);
  }, [debouncedSearch, vertical]);

  useEffect(() => {
    setCategoryPage(1);
  }, [tenantId, vertical]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timeoutId);
  }, [search]);

  useEffect(() => {
    if (!enabledVerticals.includes(vertical)) setVertical(enabledVerticals[0] ?? 'restaurant');
  }, [current.tenant.id, enabledVerticals, vertical]);

  useEffect(() => {
    if (!canManage && (activeSection === 'add-product' || activeSection === 'add-category')) {
      setActiveSection('products');
    }
  }, [activeSection, canManage]);

  useEffect(() => {
    setSelectedCategoryIds([]);
  }, [tenantId, vertical]);

  const categoriesQuery = useQuery({
    queryKey: categoriesKey,
    enabled: Boolean(accessToken),
    placeholderData: (previous) => previous,
    queryFn: () =>
      apiRequest<CategoryPage>(
        `${basePath}/categories?vertical=${vertical}&includeInactive=true&page=${categoryPage}&limit=25`,
        accessToken!,
      ),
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
      setToast(t('تمت إضافة الفئة.'));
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
      setToast(t('تمت إضافة المنتج.'));
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'products', tenantId],
      });
    },
  });

  const updateProduct = useMutation({
    mutationFn: ({ productId, draft }: { productId: string; draft: typeof productDraft }) =>
      apiRequest<CatalogProduct>(`${basePath}/products/${productId}`, accessToken!, {
        method: 'PATCH',
        body: JSON.stringify({
          name: draft.name.trim(),
          description: draft.description.trim() || null,
          sku: draft.sku.trim() || null,
          barcode: draft.barcode.trim() || null,
          unitCode: draft.unitCode.trim() || 'pcs',
          trackInventory: draft.trackInventory,
          isActive: draft.isActive,
          categoryIds: draft.categoryIds,
        }),
      }),
    onSuccess: async () => {
      setEditingProductId(null);
      setToast(t('تم حفظ تعديلات المنتج'));
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'products', tenantId] });
    },
  });

  const updateCategory = useMutation({
    mutationFn: ({ categoryId, draft }: { categoryId: string; draft: typeof categoryDraft }) =>
      apiRequest<CatalogCategory>(`${basePath}/categories/${categoryId}`, accessToken!, {
        method: 'PATCH',
        body: JSON.stringify({
          name: draft.name.trim(),
          slug: draft.slug.trim().toLowerCase(),
          isActive: draft.isActive,
        }),
      }),
    onSuccess: async () => {
      setEditingCategoryId(null);
      setToast(t('تم حفظ تعديلات الفئة'));
      await queryClient.invalidateQueries({ queryKey: categoriesKey });
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'products', tenantId] });
    },
  });

  const productPages = productsQuery.data?.pages ?? [];
  const products = productPages[productPageIndex]?.items ?? [];
  const categories = categoriesQuery.data?.items ?? [];

  function beginProductEdit(product: CatalogProduct) {
    setEditingProductId(product.id);
    setProductDraft({
      name: product.name,
      description: product.description ?? '',
      sku: product.sku ?? '',
      barcode: product.barcode ?? '',
      unitCode: product.unit_code,
      trackInventory: product.track_inventory,
      isActive: product.is_active,
      categoryIds: (product.catalog_product_categories ?? []).flatMap((item) =>
        item.category ? [item.category.id] : [],
      ),
    });
  }

  function beginCategoryEdit(category: CatalogCategory) {
    setEditingCategoryId(category.id);
    setCategoryDraft({ name: category.name, slug: category.slug, isActive: category.is_active });
  }

  function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canManage && accessToken) createCategory.mutate();
  }

  function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canManage && accessToken) createProduct.mutate();
  }

  return (
    <section className="catalog-page" dir={direction}>
      {toast && (
        <p className="catalog-toast" role="status" aria-live="polite">
          {t(toast)}
        </p>
      )}
      <header className="catalog-heading">
        <div>
          <span className="catalog-eyebrow">{t('مساحة العمل / الكتالوج')}</span>
          <h1>{t('المنتجات والكتالوج')}</h1>
          <p>{t('أضف المنتجات ونظّمها في تصنيفات واضحة، مع اختيار نوع النشاط.')}</p>
        </div>
        <label className="catalog-vertical-select">
          <span>{t('نوع النشاط')}</span>
          <select
            value={vertical}
            onChange={(event) => setVertical(event.target.value as Vertical)}
          >
            {enabledVerticals.map((item) => (
              <option value={item} key={item}>
                {item === 'restaurant' ? t('مطاعم') : t('متاجر')}
              </option>
            ))}
          </select>
        </label>
      </header>

      {!canManage && (
        <p className="catalog-notice">
          {t('يمكنك استعراض البيانات، لكن إضافة المنتجات والتصنيفات متاحة للمالك والمدير فقط.')}
        </p>
      )}

      <nav
        className="catalog-workspace-tabs"
        role="tablist"
        aria-label={t('أقسام الكتالوج')}
        onKeyDown={(event) => {
          const tabs = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'),
          );
          const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
          if (currentIndex < 0) return;

          let nextIndex: number | null = null;
          if (event.key === 'Home') nextIndex = 0;
          else if (event.key === 'End') nextIndex = tabs.length - 1;
          else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            const step = (event.key === 'ArrowRight') === (direction === 'rtl') ? -1 : 1;
            nextIndex = (currentIndex + step + tabs.length) % tabs.length;
          }
          if (nextIndex !== null) {
            event.preventDefault();
            tabs[nextIndex]?.focus();
            tabs[nextIndex]?.click();
          }
        }}
      >
        <button
          type="button"
          role="tab"
          id="catalog-tab-products"
          aria-controls="catalog-content-panel"
          tabIndex={activeSection === 'products' ? 0 : -1}
          aria-selected={activeSection === 'products'}
          onClick={() => setActiveSection('products')}
        >
          <Boxes size={16} /> {t('المنتجات')}
        </button>
        <button
          type="button"
          role="tab"
          id="catalog-tab-categories"
          aria-controls="catalog-content-panel"
          tabIndex={activeSection === 'categories' ? 0 : -1}
          aria-selected={activeSection === 'categories'}
          onClick={() => setActiveSection('categories')}
        >
          <Tags size={16} /> {t('الفئات')}
        </button>
        {canManage && (
          <>
            <button
              type="button"
              role="tab"
              id="catalog-tab-add-product"
              aria-controls="catalog-content-panel"
              tabIndex={activeSection === 'add-product' ? 0 : -1}
              aria-selected={activeSection === 'add-product'}
              onClick={() => setActiveSection('add-product')}
            >
              <PlusCircle size={16} /> {t('إضافة منتج')}
            </button>
            <button
              type="button"
              role="tab"
              id="catalog-tab-add-category"
              aria-controls="catalog-content-panel"
              tabIndex={activeSection === 'add-category' ? 0 : -1}
              aria-selected={activeSection === 'add-category'}
              onClick={() => setActiveSection('add-category')}
            >
              <Layers3 size={16} /> {t('إضافة فئة')}
            </button>
          </>
        )}
      </nav>

      <div
        className="catalog-content"
        id="catalog-content-panel"
        role="tabpanel"
        aria-labelledby={`catalog-tab-${activeSection}`}
        tabIndex={0}
      >
        {activeSection === 'products' && (
          <div className="catalog-single-column">
            <article className="catalog-panel">
              <div className="catalog-panel-heading">
                <div className="catalog-panel-icon">
                  <Boxes size={19} />
                </div>
                <div>
                  <h2>{t('المنتجات')}</h2>
                  <p>
                    {new Intl.NumberFormat(locale === 'ar' ? 'ar-EG' : 'en-US').format(
                      products.length,
                    )}{' '}
                    {t('منتج في الصفحة الحالية')}
                  </p>
                </div>
              </div>
              <label className="catalog-search">
                <Search size={17} />
                <span className="sr-only">{t('البحث عن منتج')}</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={t('ابحث باسم المنتج أو الكود...')}
                />
              </label>

              {productsQuery.isPending && (
                <p className="catalog-empty">{t('جارٍ تحميل المنتجات...')}</p>
              )}
              {productsQuery.isError && (
                <div className="catalog-error catalog-query-error" role="alert">
                  <span>{t(productsQuery.error.message)}</span>
                  <button
                    className="catalog-secondary-button"
                    type="button"
                    onClick={() =>
                      void (productsQuery.isFetchNextPageError
                        ? productsQuery.fetchNextPage()
                        : productsQuery.refetch())
                    }
                    disabled={productsQuery.isFetching}
                  >
                    {productsQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                  </button>
                </div>
              )}
              {!productsQuery.isPending && !productsQuery.isError && products.length === 0 && (
                <p className="catalog-empty">
                  {t('لا توجد منتجات مضافة لهذا النشاط حتى الآن. أضف أول منتج من النموذج.')}
                </p>
              )}
              {products.length > 0 && (
                <div className="catalog-product-list">
                  {products.map((product) => (
                    <div className="catalog-product-entry" key={product.id}>
                      <article className="catalog-product-row">
                        <div className="catalog-product-thumb">
                          <PackagePlus size={20} />
                        </div>
                        <div className="catalog-product-copy">
                          <strong>{product.name}</strong>
                          <span>
                            {product.sku
                              ? `${t('كود المنتج')}: ${product.sku}`
                              : t('بدون كود منتج')}
                            {product.barcode ? ` · ${product.barcode}` : ''}
                          </span>
                          <small>
                            {product.catalog_product_variants?.length ?? 0} {t('أنواع إضافية')} ·{' '}
                            {t('وحدة القياس')}: {t(formatUnitCode(product.unit_code))}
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
                          {product.is_active ? t('نشط') : t('غير نشط')}
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            className="catalog-edit-button"
                            onClick={() =>
                              editingProductId === product.id
                                ? setEditingProductId(null)
                                : beginProductEdit(product)
                            }
                          >
                            <Pencil size={14} />{' '}
                            {editingProductId === product.id ? t('إغلاق') : t('تعديل')}
                          </button>
                        )}
                      </article>
                      {editingProductId === product.id && (
                        <form
                          className="catalog-inline-editor"
                          onSubmit={(event) => {
                            event.preventDefault();
                            updateProduct.mutate({ productId: product.id, draft: productDraft });
                          }}
                        >
                          <div className="catalog-inline-editor-heading">
                            <strong>
                              {t('تعديل المنتج:')} {product.name}
                            </strong>
                            <button
                              type="button"
                              className="catalog-icon-button"
                              aria-label={t('إغلاق التعديل')}
                              onClick={() => setEditingProductId(null)}
                            >
                              <X size={16} />
                            </button>
                          </div>
                          <div className="catalog-edit-grid">
                            <label>
                              {t('اسم المنتج')}
                              <input
                                required
                                maxLength={180}
                                value={productDraft.name}
                                onChange={(e) =>
                                  setProductDraft((v) => ({ ...v, name: e.target.value }))
                                }
                              />
                            </label>
                            <label>
                              {t('وصف المنتج')}
                              <textarea
                                maxLength={4000}
                                value={productDraft.description}
                                onChange={(e) =>
                                  setProductDraft((v) => ({ ...v, description: e.target.value }))
                                }
                              />
                            </label>
                            <label>
                              {t('كود المنتج')}
                              <input
                                maxLength={80}
                                dir="ltr"
                                value={productDraft.sku}
                                onChange={(e) =>
                                  setProductDraft((v) => ({
                                    ...v,
                                    sku: e.target.value.toUpperCase(),
                                  }))
                                }
                              />
                            </label>
                            <label>
                              {t('الباركود')}
                              <input
                                maxLength={80}
                                dir="ltr"
                                value={productDraft.barcode}
                                onChange={(e) =>
                                  setProductDraft((v) => ({ ...v, barcode: e.target.value }))
                                }
                              />
                            </label>
                            <label>
                              {t('وحدة القياس')}
                              <input
                                required
                                maxLength={16}
                                pattern="[A-Za-z0-9._-]+"
                                dir="ltr"
                                value={productDraft.unitCode}
                                onChange={(e) =>
                                  setProductDraft((v) => ({ ...v, unitCode: e.target.value }))
                                }
                              />
                            </label>
                          </div>
                          <fieldset className="catalog-category-picker">
                            <legend>{t('الفئات المرتبط بها المنتج')}</legend>
                            <p className="catalog-field-hint">
                              {t('يمكن ربط المنتج بأكثر من فئة في نفس الوقت.')}
                            </p>
                            {categories.map((category) => (
                              <label className="catalog-checkbox" key={category.id}>
                                <input
                                  type="checkbox"
                                  checked={productDraft.categoryIds.includes(category.id)}
                                  disabled={
                                    !category.is_active &&
                                    !productDraft.categoryIds.includes(category.id)
                                  }
                                  onChange={(event) =>
                                    setProductDraft((v) => ({
                                      ...v,
                                      categoryIds: event.target.checked
                                        ? [...v.categoryIds, category.id]
                                        : v.categoryIds.filter((id) => id !== category.id),
                                    }))
                                  }
                                />
                                {category.name}
                              </label>
                            ))}
                          </fieldset>
                          <div className="catalog-edit-toggles">
                            <label className="catalog-checkbox">
                              <input
                                type="checkbox"
                                checked={productDraft.trackInventory}
                                onChange={(e) =>
                                  setProductDraft((v) => ({
                                    ...v,
                                    trackInventory: e.target.checked,
                                  }))
                                }
                              />
                              {t('تتبع الكمية بالمخزون')}
                            </label>
                            <label className="catalog-checkbox">
                              <input
                                type="checkbox"
                                checked={productDraft.isActive}
                                onChange={(e) =>
                                  setProductDraft((v) => ({ ...v, isActive: e.target.checked }))
                                }
                              />
                              {t('المنتج نشط')}
                            </label>
                          </div>
                          {updateProduct.isError && (
                            <p className="catalog-error" role="alert">
                              {t(updateProduct.error.message)}
                            </p>
                          )}
                          <button
                            className="catalog-primary-button"
                            type="submit"
                            disabled={updateProduct.isPending}
                          >
                            {updateProduct.isPending
                              ? t('جارٍ حفظ التعديلات...')
                              : t('حفظ تعديلات المنتج')}
                          </button>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <div className="catalog-pagination" aria-label={t('التنقل بين صفحات المنتجات')}>
                <button
                  type="button"
                  onClick={() => setProductPageIndex((page) => Math.max(0, page - 1))}
                  disabled={productPageIndex === 0}
                >
                  {t('السابق')}
                </button>
                <span>
                  {t('صفحة')} {productPageIndex + 1} · {t('عدد النتائج في الصفحة')}{' '}
                  {products.length}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    if (productPageIndex + 1 < productPages.length)
                      setProductPageIndex((page) => page + 1);
                    else if (productsQuery.hasNextPage) {
                      const result = await productsQuery.fetchNextPage();
                      if (
                        !result.isError &&
                        (result.data?.pages.length ?? 0) > productPageIndex + 1
                      ) {
                        setProductPageIndex((page) => page + 1);
                      }
                    }
                  }}
                  disabled={
                    (!productsQuery.hasNextPage && productPageIndex >= productPages.length - 1) ||
                    productsQuery.isFetchingNextPage
                  }
                >
                  {productsQuery.isFetchingNextPage
                    ? t('جارٍ التحميل...')
                    : productsQuery.isFetchNextPageError
                      ? t('إعادة المحاولة')
                      : t('التالي')}
                </button>
              </div>
              {productsQuery.isRefetching && (
                <span className="catalog-refresh">
                  <RefreshCw size={13} />
                  {t('تحديث البيانات')}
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
                  <h2>{t('الفئات')}</h2>
                  <p>{t('تنظيم المنتجات حسب نوع النشاط')}</p>
                </div>
              </div>
              {categoriesQuery.isPending && (
                <p className="catalog-empty">{t('جارٍ تحميل التصنيفات...')}</p>
              )}
              {categoriesQuery.isError && (
                <div className="catalog-error catalog-query-error" role="alert">
                  <span>{t(categoriesQuery.error.message)}</span>
                  <button
                    className="catalog-secondary-button"
                    type="button"
                    onClick={() => void categoriesQuery.refetch()}
                    disabled={categoriesQuery.isFetching}
                  >
                    {categoriesQuery.isFetching ? t('جارٍ التحميل...') : t('إعادة المحاولة')}
                  </button>
                </div>
              )}
              {!categoriesQuery.isPending &&
                !categoriesQuery.isError &&
                categories.length === 0 && (
                  <p className="catalog-empty">{t('لا توجد تصنيفات مضافة بعد.')}</p>
                )}
              {!!categories.length && (
                <>
                  <div className="catalog-category-list">
                    {categories.map((category) => (
                      <div className="catalog-category-entry" key={category.id}>
                        <div className="catalog-category-row">
                          <strong>{category.name}</strong>
                          <span>{category.slug}</span>
                          <span
                            className={
                              category.is_active
                                ? 'catalog-status active'
                                : 'catalog-status inactive'
                            }
                          >
                            {category.is_active ? t('نشط') : t('غير نشط')}
                          </span>
                          {canManage && (
                            <button
                              type="button"
                              className="catalog-edit-button"
                              onClick={() => {
                                if (editingCategoryId === category.id) setEditingCategoryId(null);
                                else beginCategoryEdit(category);
                              }}
                            >
                              <Pencil size={14} />{' '}
                              {editingCategoryId === category.id ? t('إغلاق') : t('تعديل')}
                            </button>
                          )}
                        </div>
                        {canManage && editingCategoryId === category.id && (
                          <form
                            className="catalog-inline-editor"
                            onSubmit={(event) => {
                              event.preventDefault();
                              updateCategory.mutate({
                                categoryId: category.id,
                                draft: categoryDraft,
                              });
                            }}
                          >
                            <div className="catalog-edit-grid">
                              <label>
                                {t('اسم الفئة')}
                                <input
                                  required
                                  maxLength={120}
                                  value={categoryDraft.name}
                                  onChange={(e) =>
                                    setCategoryDraft((v) => ({ ...v, name: e.target.value }))
                                  }
                                />
                              </label>
                              <label>
                                {t('كود الفئة')}
                                <input
                                  required
                                  maxLength={120}
                                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                                  dir="ltr"
                                  value={categoryDraft.slug}
                                  onChange={(e) =>
                                    setCategoryDraft((v) => ({
                                      ...v,
                                      slug: e.target.value.toLowerCase(),
                                    }))
                                  }
                                />
                              </label>
                            </div>
                            <label className="catalog-checkbox">
                              <input
                                type="checkbox"
                                checked={categoryDraft.isActive}
                                onChange={(e) =>
                                  setCategoryDraft((v) => ({ ...v, isActive: e.target.checked }))
                                }
                              />
                              {t('الفئة نشطة')}
                            </label>
                            {updateCategory.isError && (
                              <p className="catalog-error" role="alert">
                                {t(updateCategory.error.message)}
                              </p>
                            )}
                            <button
                              className="catalog-primary-button"
                              type="submit"
                              disabled={updateCategory.isPending}
                            >
                              {updateCategory.isPending
                                ? t('جارٍ الحفظ...')
                                : t('حفظ تعديلات الفئة')}
                            </button>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="catalog-pagination" aria-label={t('التنقل بين صفحات الفئات')}>
                    <button
                      type="button"
                      onClick={() => setCategoryPage((page) => Math.max(1, page - 1))}
                      disabled={categoryPage <= 1 || categoriesQuery.isFetching}
                    >
                      {t('السابق')}
                    </button>
                    <span>
                      {t('صفحة')} {categoriesQuery.data?.page ?? categoryPage} /{' '}
                      {categoriesQuery.data?.totalPages ?? 1} · {t('إجمالي الفئات')}:{' '}
                      {categoriesQuery.data?.total ?? 0}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (categoriesQuery.isError) void categoriesQuery.refetch();
                        else setCategoryPage((page) => page + 1);
                      }}
                      disabled={
                        categoriesQuery.isFetching ||
                        (!categoriesQuery.isError &&
                          categoryPage >= (categoriesQuery.data?.totalPages ?? 1))
                      }
                    >
                      {categoriesQuery.isError ? t('إعادة المحاولة') : t('التالي')}
                    </button>
                  </div>
                </>
              )}
            </article>
          </div>
        )}
        {canManage && activeSection === 'add-product' && (
          <div className="catalog-single-column">
            <article className="catalog-panel">
              <div className="catalog-panel-heading">
                <div>
                  <h2>{t('إضافة منتج')}</h2>
                  <p>{t('إنشاء سجل منتج جديد')}</p>
                </div>
              </div>
              <form className="catalog-form" onSubmit={submitProduct}>
                <label htmlFor="catalog-product-name">{t('اسم المنتج')}</label>
                <input
                  id="catalog-product-name"
                  required
                  minLength={1}
                  maxLength={180}
                  value={productName}
                  onChange={(event) => setProductName(event.target.value)}
                />
                <label htmlFor="catalog-product-sku">
                  {t('كود المنتج')} <span>{t('اختياري')}</span>
                </label>
                <input
                  id="catalog-product-sku"
                  maxLength={80}
                  value={productSku}
                  onChange={(event) => setProductSku(event.target.value.toUpperCase())}
                  dir="ltr"
                />
                <label htmlFor="catalog-product-barcode">
                  الباركود <span>{t('اختياري')}</span>
                </label>
                <input
                  id="catalog-product-barcode"
                  maxLength={80}
                  value={productBarcode}
                  onChange={(event) => setProductBarcode(event.target.value)}
                  dir="ltr"
                />
                {categories.length > 0 && (
                  <fieldset className="catalog-category-picker">
                    <legend>{t('الفئات')}</legend>
                    {categories
                      .filter((category) => category.is_active)
                      .map((category) => (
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
                  {t('تتبع الكمية بالمخزون')}
                </label>
                {createProduct.isError && (
                  <p className="catalog-error" role="alert">
                    {t(createProduct.error.message)}
                  </p>
                )}
                {createProduct.isSuccess && (
                  <p className="catalog-success" role="status">
                    {t('تمت إضافة المنتج.')}
                  </p>
                )}
                <button
                  className="catalog-primary-button"
                  type="submit"
                  disabled={createProduct.isPending}
                >
                  {createProduct.isPending ? t('جارٍ الحفظ...') : t('حفظ المنتج')}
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
                  <h2>{t('إضافة فئة')}</h2>
                  <p>{t('أنشئ تصنيفًا لتنظيم الكتالوج')}</p>
                </div>
              </div>
              <form className="catalog-form" onSubmit={submitCategory}>
                <label htmlFor="catalog-category-name">{t('اسم الفئة')}</label>
                <input
                  id="catalog-category-name"
                  required
                  minLength={1}
                  maxLength={120}
                  value={categoryName}
                  onChange={(event) => setCategoryName(event.target.value)}
                />
                <label htmlFor="catalog-category-slug">{t('كود الفئة')}</label>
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
                  {t('اكتب أحرفًا إنجليزية صغيرة وأرقامًا، واستخدم الشرطة للفصل بين الكلمات.')}
                </small>
                {createCategory.isError && (
                  <p className="catalog-error" role="alert">
                    {t(createCategory.error.message)}
                  </p>
                )}
                {createCategory.isSuccess && (
                  <p className="catalog-success" role="status">
                    {t('تمت إضافة الفئة.')}
                  </p>
                )}
                <button
                  className="catalog-primary-button"
                  type="submit"
                  disabled={createCategory.isPending}
                >
                  {createCategory.isPending ? t('جارٍ الحفظ...') : t('حفظ التصنيف')}
                </button>
              </form>
            </article>
          </div>
        )}
      </div>
    </section>
  );
}
