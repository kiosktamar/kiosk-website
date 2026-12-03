'use client';

import { useMemo, useState } from 'react';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  MoneyText,
  PageHeader,
  Skeleton,
} from '@/components/ui';
import { useMenu } from '@/lib/client/studentQueries';
import type { MenuCategoryDTO, MenuProductDTO } from '@/lib/contracts/api';
import { LOW_STOCK_THRESHOLD } from '@/lib/contracts/limits';
import { CustomizeModal } from './CustomizeModal';
import styles from './MenuView.module.css';

export function MenuView() {
  const { data, isLoading, isError, refetch } = useMenu();
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);

  const categories = useMemo(() => {
    if (!data) return [];
    return [...data.categories]
      .filter((c) => c.products.length > 0)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [data]);

  const activeCategory: MenuCategoryDTO | null = useMemo(() => {
    if (categories.length === 0) return null;
    if (selectedCategoryId !== null) {
      const found = categories.find((c) => c.id === selectedCategoryId);
      if (found) return found;
    }
    return categories[0];
  }, [categories, selectedCategoryId]);

  const modalSelection = (() => {
    if (selectedProductId === null || !data) return { product: null, category: null };
    for (const cat of data.categories) {
      const found = cat.products.find((p) => p.id === selectedProductId);
      if (found) return { product: found, category: cat };
    }
    return { product: null, category: null };
  })();

  const handleOpenProduct = (product: MenuProductDTO) => {
    if (!product.available) return;
    setSelectedProductId(product.id);
  };

  return (
    <>
      <PageHeader title="תפריט" />

      {isLoading ? (
        <Skeleton variant="card" count={4} />
      ) : isError ? (
        <ErrorState
          message="לא הצלחנו לטעון את התפריט. נסה שוב."
          onRetry={() => void refetch()}
        />
      ) : categories.length === 0 ? (
        <EmptyState title="אין פריטים זמינים בתפריט כרגע" />
      ) : (
        <>
          <div className={styles.tabs} role="tablist" aria-label="קטגוריות" data-testid="gridCategories">
            {categories.map((cat) => {
              const active = activeCategory?.id === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={[styles.tab, active ? styles.tabActive : ''].filter(Boolean).join(' ')}
                  onClick={() => setSelectedCategoryId(cat.id)}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          <div className={styles.grid} data-testid="gridProducts">
            {activeCategory?.products.map((product) => {
              const unavailable = !product.available;
              const lowStock =
                product.available &&
                product.stockStatus === 'LIMITED' &&
                product.stockCount !== null &&
                product.stockCount >= 1 &&
                product.stockCount <= LOW_STOCK_THRESHOLD;

              return (
                <button
                  key={product.id}
                  type="button"
                  aria-disabled={unavailable}
                  className={[
                    styles.productCard,
                    unavailable ? styles.productCardDisabled : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => handleOpenProduct(product)}
                >
                  <Card
                    className={[
                      styles.cardInner,
                      unavailable ? styles.cardDisabled : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <div className={styles.cardHeader}>
                      <h2 className={styles.productName}>{product.name}</h2>
                      <MoneyText agorot={product.priceAgorot} className={styles.price} />
                    </div>

                    {product.description ? (
                      <p className={styles.description}>{product.description}</p>
                    ) : null}

                    <div className={styles.badges}>
                      {unavailable ? <Badge tone="neutral">אזל</Badge> : null}
                      {lowStock ? (
                        <Badge tone="warning">נותרו {product.stockCount}</Badge>
                      ) : null}
                      {product.acceptsVoucher ? (
                        <Badge tone="info">ניתן לשלם בשובר</Badge>
                      ) : null}
                    </div>
                  </Card>
                </button>
              );
            })}
          </div>
        </>
      )}

      <CustomizeModal
        key={modalSelection.product ? `product-${modalSelection.product.id}` : 'closed'}
        open={selectedProductId !== null && modalSelection.product !== null}
        product={modalSelection.product}
        category={modalSelection.category}
        onClose={() => setSelectedProductId(null)}
      />
    </>
  );
}
