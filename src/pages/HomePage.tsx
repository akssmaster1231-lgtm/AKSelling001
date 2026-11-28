import { useState, useEffect, useMemo } from 'react';
import { ChevronRight, Gift, Calendar, Trophy, ShoppingBag, Zap, Sparkles } from 'lucide-react';
import { products as fallbackProducts, getAllCategories, fetchProducts, formatPrice, deduplicateProducts, DisplayDeduplicator, banners as defaultBanners } from '@/data';
import { subscribeProducts, getCachedProducts, subscribeCategories } from '@/firebase';
import { fetchBanners } from '@/banner-api';
import { useI18n } from '@/i18n';
import type { Product, Category, Banner } from '@/types';
import ProductCard, { ProductCardSkeleton } from '@/components/ProductCard';
import CategoryIcon from '@/components/CategoryIcon';
import FlashDropSection from '@/components/flash-drop/FlashDropSection';
import { CottonShowcaseBox, StreetwearShowcaseBox, PrintingShowcaseBox } from '@/components/FeaturedShowcaseBoxes';
import BannerCarousel from '@/components/BannerCarousel';
import UrgencyTimerBar from '@/components/UrgencyTimerBar';
import CustomApparelStudioModal from '@/components/custom-studio/CustomApparelStudioModal';

interface HomePageProps {
  searchQuery: string;
  onProductClick: (product: Product) => void;
  onCategoryClick: (categoryId: string) => void;
  onBuyNow?: (product: Product, size?: string, color?: string) => void;
  onNavigateDeals?: () => void;
  onBecomeSeller?: () => void;
  onOpenStreak?: () => void;
  onOpenSpinWheel?: () => void;
}

export default function HomePage({
  searchQuery,
  onProductClick,
  onCategoryClick,
  onBuyNow,
  onNavigateDeals,
  onBecomeSeller,
  onOpenStreak,
  onOpenSpinWheel,
}: HomePageProps) {
  const { t } = useI18n();
  const [dbProducts, setDbProducts] = useState<Product[]>(() => getCachedProducts());
  const [activeCategories, setActiveCategories] = useState<Category[]>(() => getAllCategories());
  const [loading, setLoading] = useState(() => getCachedProducts().length === 0);
  const [bannersList, setBannersList] = useState<Banner[]>(() => defaultBanners);
  const [showCustomStudio, setShowCustomStudio] = useState(false);

  useEffect(() => {
    let isMounted = true;

    // 0. Fetch high-quality promotional banners & posters
    fetchBanners().then((res) => {
      if (isMounted && res.length > 0) setBannersList(res);
    });
    const handleBannersUpdate = () => {
      fetchBanners().then((res) => {
        if (isMounted && res.length > 0) setBannersList(res);
      });
    };
    window.addEventListener('akselling_banners_updated', handleBannersUpdate);

    // 1. Initial async fetch
    fetchProducts().then(prods => {
      if (isMounted) {
        setDbProducts(prods);
        setLoading(false);
      }
    });

    // 2. Real-time Firestore subscriptions
    const unsubProducts = subscribeProducts((remoteProducts) => {
      if (isMounted) {
        setDbProducts(remoteProducts);
        setLoading(false);
      }
    });

    const unsubCategories = subscribeCategories(() => {
      if (isMounted) {
        setActiveCategories(getAllCategories());
      }
    });

    // 3. Local events fallback for immediate 0ms local reflection
    const handleProductsUpdate = (e: Event) => {
      if (!isMounted) return;
      const custom = e as CustomEvent<{ products?: Product[] }>;
      if (custom.detail?.products && custom.detail.products.length > 0) {
        setDbProducts(custom.detail.products);
      } else {
        const cached = getCachedProducts();
        if (cached.length > 0) setDbProducts(cached);
      }
    };

    const handleUpdate = () => {
      setActiveCategories(getAllCategories());
    };

    window.addEventListener('akselling_products_updated', handleProductsUpdate);
    window.addEventListener('akselling_categories_updated', handleUpdate);

    const safetyTimer = setTimeout(() => {
      if (isMounted) setLoading(false);
    }, 400);

    return () => {
      isMounted = false;
      clearTimeout(safetyTimer);
      unsubProducts();
      unsubCategories();
      window.removeEventListener('akselling_products_updated', handleProductsUpdate);
      window.removeEventListener('akselling_categories_updated', handleUpdate);
      window.removeEventListener('akselling_banners_updated', handleBannersUpdate);
    };
  }, []);

  const rawProducts = dbProducts.length > 0 ? dbProducts : getCachedProducts();
  const allProducts = useMemo(() => deduplicateProducts(rawProducts.length > 0 ? rawProducts : fallbackProducts), [rawProducts]);

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return allProducts;
    const q = searchQuery.toLowerCase();
    return allProducts.filter(
      p =>
        p.title.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description?.toLowerCase().includes(q) ||
        (Array.isArray(p.tags) && p.tags.some(t => t.toLowerCase().includes(q))) ||
        (Array.isArray(p.keywords) && p.keywords.some(k => k.toLowerCase().includes(q)))
    );
  }, [searchQuery, allProducts]);

  const {
    flashDropProducts,
    cottonShowcaseProducts,
    freshDropsProducts,
    trendingProducts,
    streetwearShowcaseProducts,
    printingShowcaseProducts,
    categoryShelves,
    exploreCatalogProducts,
  } = useMemo(() => {
    if (allProducts.length === 0) {
      return {
        flashDropProducts: [],
        cottonShowcaseProducts: [],
        freshDropsProducts: [],
        trendingProducts: [],
        streetwearShowcaseProducts: [],
        printingShowcaseProducts: [],
        categoryShelves: [],
        exploreCatalogProducts: [],
      };
    }

    const dedup = new DisplayDeduplicator();
    const totalCount = allProducts.length;

    // Small catalog (1-3 items): display cleanly in a single box on one line without splitting
    if (totalCount <= 3) {
      const singleLineItems = dedup.filterAndMark(allProducts);
      return {
        flashDropProducts: [],
        cottonShowcaseProducts: [],
        freshDropsProducts: singleLineItems,
        trendingProducts: [],
        streetwearShowcaseProducts: [],
        printingShowcaseProducts: [],
        categoryShelves: [],
        exploreCatalogProducts: [],
      };
    }

    // Balanced box limit so all uploaded products spread cleanly across themed boxes without repeating
    const perBoxLimit = totalCount <= 8 ? 2 : totalCount <= 16 ? 3 : totalCount <= 24 ? 4 : 6;

    // 1. Flash Drop (Highest discount deals first)
    const flashPool = [...allProducts]
      .filter(p => (p.discount && p.discount >= 20) || p.price <= 599)
      .sort((a, b) => (b.discount || 0) - (a.discount || 0));
    const flash = dedup.filterAndMark(flashPool, perBoxLimit);

    // 2. Pure 180 GSM Bio-Wash Cotton Showcase (Remaining unique cotton products)
    const cottonPool = allProducts.filter(p =>
      p.fabric?.toLowerCase().includes('cotton') ||
      p.fabric?.toLowerCase().includes('180') ||
      p.title?.toLowerCase().includes('cotton') ||
      p.tags?.some(t => t.toLowerCase().includes('cotton'))
    );
    const cotton = dedup.filterAndMark(cottonPool, perBoxLimit);

    // 3. Streetwear Luxe • Heavy 240+ GSM Showcase (Remaining unique streetwear/oversized products)
    const streetwearPool = allProducts.filter(p =>
      p.title?.toLowerCase().includes('oversized') ||
      p.title?.toLowerCase().includes('heavy') ||
      p.fitType?.toLowerCase().includes('oversized') ||
      p.description?.toLowerCase().includes('streetwear') ||
      p.category?.toLowerCase() === 'apparel-manufacturing'
    );
    const streetwear = dedup.filterAndMark(streetwearPool, perBoxLimit);

    // 4. Factory DTF & Screen Printing Hub (Remaining unique print/graphic products)
    const printPool = allProducts.filter(p =>
      Boolean(p.printDesign) ||
      p.title?.toLowerCase().includes('print') ||
      p.title?.toLowerCase().includes('graphic') ||
      p.description?.toLowerCase().includes('dtf') ||
      p.tags?.some(t => t.toLowerCase().includes('print') || t.toLowerCase().includes('dtf') || t.toLowerCase().includes('graphic'))
    );
    const printing = dedup.filterAndMark(printPool, perBoxLimit);

    // 5. Fresh Drops & New Arrivals (Remaining newest products)
    const freshReversed = [...allProducts].reverse();
    const fresh = dedup.filterAndMark(freshReversed, perBoxLimit);

    // 6. Trending Products (Remaining top-rated/popular products)
    const sortedPool = [...allProducts].sort((a, b) => (b.ratingCount || 0) - (a.ratingCount || 0));
    const trending = dedup.filterAndMark(sortedPool, perBoxLimit);

    // 7. Category Shelves (Strictly matching unassigned products only, no padding)
    const shelves: { category: Category; products: Product[] }[] = [];
    for (const cat of activeCategories) {
      if (cat.id === 'all') continue;
      const catMatches = allProducts.filter(p => {
        const pCat = (p.category || '').toLowerCase().trim();
        const cId = cat.id.toLowerCase().trim();
        const cName = cat.name.toLowerCase().trim();
        return (
          pCat === cId ||
          pCat === cName ||
          (cId === 'fashion' && (pCat === 'apparel-manufacturing' || pCat === 'fashion' || pCat.includes('apparel'))) ||
          (cId === 'apparel-manufacturing' && (pCat === 'fashion' || pCat === 'apparel-manufacturing' || pCat.includes('apparel')))
        );
      });

      const shelfProds = dedup.filterAndMark(catMatches, perBoxLimit);
      if (shelfProds.length > 0) {
        shelves.push({
          category: cat,
          products: shelfProds,
        });
      }
    }

    // 8. Best of AKSelling - Guarantee every single remaining uploaded product appears in a box
    const exploreList = dedup.filterAndMark(allProducts);

    return {
      flashDropProducts: flash,
      cottonShowcaseProducts: cotton,
      freshDropsProducts: fresh,
      trendingProducts: trending,
      streetwearShowcaseProducts: streetwear,
      printingShowcaseProducts: printing,
      categoryShelves: shelves,
      exploreCatalogProducts: exploreList,
    };
  }, [allProducts, activeCategories]);

  const minPrice = useMemo(() => {
    return allProducts.length > 0 ? Math.min(...allProducts.map(p => p.price)) : 0;
  }, [allProducts]);

  if (loading) {
    return (
      <div className="pb-4 w-full overflow-x-hidden">
        {/* AI Sales Master Shopkeeper Counter Skeleton */}
        <div className="px-3 pt-3">
          <div className="w-full aspect-[16/9] sm:aspect-[2.1/1] bg-slate-900 rounded-2xl animate-pulse border border-amber-400/20" />
        </div>

        {/* Categories Skeleton */}
        <div className="mt-4 px-3">
          <div className="bg-white rounded-xl p-3 flex gap-3 overflow-hidden shadow-card">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex flex-col items-center gap-1.5 shrink-0 w-16 animate-pulse">
                <div className="w-14 h-14 rounded-full bg-gray-200" />
                <div className="w-10 h-2 bg-gray-200 rounded" />
              </div>
            ))}
          </div>
        </div>

        {/* Products Grid Skeleton */}
        <div className="mt-4 px-3">
          <div className="flex items-center justify-between mb-2">
            <div className="w-36 h-5 bg-gray-200 rounded animate-pulse" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 sm:gap-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <ProductCardSkeleton key={i} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const handleBannerClick = (banner: Banner) => {
    // 1. If banner explicitly links to a specific product
    if (banner.productId) {
      const targetProd = allProducts.find(p => p.id === banner.productId);
      if (targetProd) {
        onProductClick(targetProd);
        return;
      }
    }

    // 2. If banner links to a category
    if (banner.targetCategory) {
      onCategoryClick(banner.targetCategory);
      return;
    }

    // 3. Fallback matching based on banner content keywords
    const titleLower = (banner.title + ' ' + banner.subtitle).toLowerCase();
    
    // Check for Cotton collection
    if (titleLower.includes('cotton') || titleLower.includes('180 gsm')) {
      const cotton = allProducts.find(p => 
        p.fabric?.toLowerCase().includes('cotton') || 
        p.title.toLowerCase().includes('cotton')
      );
      if (cotton) {
        onProductClick(cotton);
        return;
      }
    }

    // Check for Streetwear / Combo
    if (titleLower.includes('streetwear') || titleLower.includes('combo') || titleLower.includes('oversized')) {
      const streetwear = allProducts.find(p => 
        p.fitType?.toLowerCase().includes('oversized') || 
        p.title.toLowerCase().includes('oversized')
      );
      if (streetwear) {
        onProductClick(streetwear);
        return;
      }
    }

    // Check for Flash / Deals
    if (titleLower.includes('flash') || titleLower.includes('sale') || titleLower.includes('discount') || titleLower.includes('drop')) {
      if (flashDropProducts.length > 0) {
        onProductClick(flashDropProducts[0]);
        return;
      }
      if (onNavigateDeals) {
        onNavigateDeals();
        return;
      }
    }

    // 4. Default: Open the first featured product or deals
    if (allProducts.length > 0) {
      onProductClick(allProducts[0]);
    } else if (onNavigateDeals) {
      onNavigateDeals();
    }
  };

  return (
    <div className="pb-4 w-full overflow-x-hidden touch-scroll-container">
      {/* High-Quality Promotional Banners & Posters (Official AKSelling Carousel) */}
      <div className="px-3 pt-3">
        <BannerCarousel banners={bannersList} onBannerClick={handleBannerClick} />
        {/* Flipkart-Style Mega Discount Urgency Timer Strip */}
        <div className="mt-2 rounded-xl overflow-hidden shadow-2xs border border-amber-300">
          <UrgencyTimerBar variant="banner" />
        </div>
      </div>

      {/* Interactive Quick Rewards Hub */}
      <div className="mt-2.5 px-3">
        <div className="grid grid-cols-2 gap-2">
          {/* Roz Check-In */}
          <button
            type="button"
            onClick={onOpenStreak}
            className="bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/20 border border-amber-400/40 rounded-xl p-2.5 flex items-center gap-2.5 shadow-2xs hover:bg-amber-500/20 active:scale-95 transition-all cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shadow-xs shrink-0">
              <Calendar size={16} />
            </div>
            <div className="text-left min-w-0">
              <span className="text-[11px] font-black text-slate-900 block leading-tight truncate">Roz Check-In</span>
              <span className="text-[10px] font-bold text-amber-700">₹5+ Daily Coins</span>
            </div>
          </button>

          {/* Spin & Win */}
          <button
            type="button"
            onClick={onOpenSpinWheel}
            className="bg-gradient-to-r from-purple-500/15 via-pink-500/10 to-indigo-500/20 border border-purple-400/40 rounded-xl p-2.5 flex items-center gap-2.5 shadow-2xs hover:bg-purple-500/20 active:scale-95 transition-all cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Trophy size={16} />
            </div>
            <div className="text-left min-w-0">
              <span className="text-[11px] font-black text-slate-900 block leading-tight truncate">Spin & Win</span>
              <span className="text-[10px] font-bold text-purple-700">Win Up to ₹200</span>
            </div>
          </button>
        </div>
      </div>

      {/* Custom Text & 50+ Fonts Studio + Virtual Try-On Banner */}
      <div className="mt-3 px-3">
        <div
          onClick={() => setShowCustomStudio(true)}
          className="bg-gradient-to-r from-slate-950 via-[#1b365d] to-slate-900 rounded-2xl p-3.5 text-white shadow-md border border-amber-400/40 flex items-center justify-between gap-3 cursor-pointer hover:border-amber-400/80 transition-all active:scale-[0.99] group relative overflow-hidden"
        >
          <div className="flex items-center gap-3 min-w-0 z-10">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center font-black shadow-md shrink-0 group-hover:scale-105 transition-transform">
              <Sparkles size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs sm:text-sm font-black tracking-tight text-white uppercase">
                  Custom Apparel & 50+ Fonts Studio
                </span>
                <span className="bg-amber-400 text-slate-950 text-[9px] font-black px-1.5 py-0.2 rounded-full">
                  300 DPI DTF
                </span>
              </div>
              <p className="text-[11px] text-blue-200 mt-0.5 truncate">
                Type your name in stylish cursive/streetwear • 📸 Try on your selfie live
              </p>
            </div>
          </div>
          <button
            type="button"
            className="bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 text-slate-950 font-black text-xs px-3.5 py-2 rounded-xl shadow-md shrink-0 z-10 transition-transform group-hover:translate-x-0.5 cursor-pointer flex items-center gap-1"
          >
            <span>Open Studio</span>
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="mt-3 px-3">
        <div className="bg-white rounded-xl shadow-card p-3">
          <div className="flex gap-3 overflow-x-auto no-scrollbar horizontal-shelf-row">
            {activeCategories.map(cat => (
              <button
                key={cat.id}
                onClick={() => onCategoryClick(cat.id)}
                className="flex flex-col items-center gap-1.5 shrink-0 w-16 group cursor-pointer"
              >
                <div
                  className="w-14 h-14 rounded-full flex items-center justify-center transition-transform group-hover:scale-110"
                  style={{ backgroundColor: cat.color + '15' }}
                >
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-white"
                    style={{ backgroundColor: cat.color }}
                  >
                    <CategoryIcon name={cat.icon} />
                  </div>
                </div>
                <span className="text-[11px] font-medium text-gray-700 text-center leading-tight">
                  {cat.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Limited Midnight 1-Hour Flash Drop Shelf */}
      {!searchQuery.trim() && (
        <>
          {flashDropProducts.length > 0 && (
            <FlashDropSection
              products={flashDropProducts}
              onProductClick={onProductClick}
              onNavigateDeals={onNavigateDeals || (() => onCategoryClick('all'))}
            />
          )}

          {/* TOP SECTION: Pure 180 GSM Bio-Wash Cotton Collection */}
          {cottonShowcaseProducts.length > 0 && (
            <div className="mt-4 px-3">
              <CottonShowcaseBox
                products={cottonShowcaseProducts}
                onProductClick={onProductClick}
              />
            </div>
          )}
        </>
      )}

      {searchQuery.trim() ? (
        <section className="mt-4 px-3">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm sm:text-base font-bold text-gray-800 truncate">
              Results for "<span className="text-[#1b365d]">{searchQuery}</span>" ({filteredProducts.length})
            </h2>
          </div>
          {filteredProducts.length === 0 ? (
            <div className="bg-white rounded-xl shadow-card p-8 text-center">
              <p className="text-gray-500 text-sm">No products found for "{searchQuery}"</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {filteredProducts.map(p => (
                <ProductCard key={p.id} product={p} onClick={() => onProductClick(p)} />
              ))}
            </div>
          )}
        </section>
      ) : allProducts.length === 0 ? (
        <div className="mt-4 px-3 space-y-4">
          <div className="bg-white rounded-xl shadow-card p-6 text-center">
            <div className="w-14 h-14 bg-flipkart-50 rounded-full flex items-center justify-center mx-auto mb-3 text-flipkart-600">
              <ShoppingBag size={26} />
            </div>
            <h3 className="text-base font-bold text-gray-900">AKSelling Factory Direct</h3>
            <p className="text-xs text-gray-500 mt-1.5 max-w-xs mx-auto leading-relaxed">
              100% Pure Combed Bio-Wash Cotton Streetwear & Heavyweight Tees. Direct customer shipping with Flat ₹30 delivery.
            </p>
            <button
              onClick={() => onCategoryClick('all')}
              className="mt-4 inline-flex items-center gap-2 bg-flipkart-500 text-white font-bold text-xs px-6 py-2.5 rounded-xl hover:bg-flipkart-600 transition-colors shadow-xs cursor-pointer"
            >
              Explore Collections →
            </button>
          </div>

          <div
            onClick={() => {
              if (onNavigateDeals) onNavigateDeals();
              else onCategoryClick('all');
            }}
            className="bg-gradient-to-r from-[#1b365d] to-amber-600 rounded-xl p-4 flex items-center gap-3 shadow-card cursor-pointer hover:opacity-95 transition-opacity"
          >
            <div className="bg-white/20 rounded-full p-2 shrink-0 text-amber-300">
              <ShoppingBag size={24} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white font-bold text-sm">Direct Customer Orders</p>
              <p className="text-white/80 text-xs truncate">Buy directly from factory with Flat ₹30 delivery & COD</p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (onNavigateDeals) onNavigateDeals();
                else onCategoryClick('all');
              }}
              className="bg-amber-400 text-slate-950 text-xs font-bold px-4 py-2 rounded-full shadow-xs hover:bg-amber-300 active:scale-95 transition-all shrink-0 cursor-pointer"
              id="home-buy-customer-btn"
            >
              Shop Now
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Fresh Drops & New Arrivals (Latest Uploaded Products from AKSelling) */}
          {freshDropsProducts.length > 0 && (
            <section className="mt-4 px-3" id="home-fresh-drops">
              <div className="bg-white rounded-xl shadow-card overflow-hidden border border-slate-200/80">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-gradient-to-r from-amber-500/10 via-rose-500/10 to-transparent">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center shadow-xs">
                      🔥
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm sm:text-base font-black text-slate-900 leading-tight">
                          Fresh Drops & New Arrivals
                        </h2>
                        <span className="bg-rose-600 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                          NEW
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium">Direct factory prints & fresh stock ({freshDropsProducts.length} items)</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => (onNavigateDeals ? onNavigateDeals() : onCategoryClick('all'))}
                    className="flex items-center text-xs font-bold text-[#1b365d] hover:text-amber-600 transition-colors cursor-pointer"
                  >
                    See all <ChevronRight size={14} />
                  </button>
                </div>
                <div className="flex gap-3 overflow-x-auto no-scrollbar horizontal-shelf-row p-3">
                  {freshDropsProducts.map(p => (
                    <div key={`new-drop-${p.id}`} className="shrink-0 w-36 sm:w-44">
                      <ProductCard product={p} onClick={() => onProductClick(p)} />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Trending Products Carousel */}
          {trendingProducts.length > 0 && (
            <section className="mt-4 px-3" id="home-trending-now">
              <div className="bg-white rounded-xl shadow-card overflow-hidden border border-slate-200/80">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/60">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/60">
                      <Gift size={18} />
                    </div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">{t('trendingNow')}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => (onNavigateDeals ? onNavigateDeals() : onCategoryClick('all'))}
                    className="flex items-center text-xs font-bold text-[#1b365d] hover:text-amber-600 transition-colors cursor-pointer"
                  >
                    See all <ChevronRight size={14} />
                  </button>
                </div>
                <div className="flex gap-3 overflow-x-auto no-scrollbar horizontal-shelf-row p-3">
                  {trendingProducts.map(p => (
                    <div key={`trending-${p.id}`} className="shrink-0 w-36 sm:w-44">
                      <ProductCard product={p} onClick={() => onProductClick(p)} />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* MIDDLE SECTION: Streetwear Luxe • Heavy 240+ GSM Drop Shoulder */}
          {streetwearShowcaseProducts.length > 0 && (
            <div className="mt-4 px-3">
              <StreetwearShowcaseBox
                products={streetwearShowcaseProducts}
                onProductClick={onProductClick}
              />
            </div>
          )}

          {/* Dynamic Category & Catalogue Shelves (Smooth Horizontal Feeds) */}
          {categoryShelves.map(shelf => (
            <section key={`shelf-${shelf.category.id}`} className="mt-4 px-3" id={`home-shelf-${shelf.category.id}`}>
              <div className="bg-white rounded-xl shadow-card overflow-hidden border border-gray-100">
                <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-slate-50/60">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 shadow-2xs"
                      style={{ backgroundColor: shelf.category.color || '#2874f0' }}
                    >
                      <CategoryIcon name={shelf.category.icon} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm sm:text-base font-bold text-gray-800 leading-tight">
                          {shelf.category.name}
                        </h2>
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-gray-100 text-gray-600">
                          {shelf.products.length} {shelf.products.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500">Popular picks in {shelf.category.name}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCategoryClick(shelf.category.id)}
                    className="flex items-center text-xs font-bold text-[#1b365d] hover:text-amber-600 transition-colors cursor-pointer"
                  >
                    See all <ChevronRight size={14} />
                  </button>
                </div>

                <div className="flex gap-3 overflow-x-auto no-scrollbar horizontal-shelf-row p-3">
                  {shelf.products.map(p => (
                    <div key={`shelf-${shelf.category.id}-${p.id}`} className="shrink-0 w-36 sm:w-44">
                      <ProductCard product={p} onClick={() => onProductClick(p)} />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ))}

          {/* BOTTOM SECTION: Factory DTF & Screen Printing Hub */}
          {printingShowcaseProducts.length > 0 && (
            <div className="mt-4 px-3">
              <PrintingShowcaseBox
                products={printingShowcaseProducts}
                onProductClick={onProductClick}
              />
            </div>
          )}

          {/* Full Catalog / Best of AKSelling - Remaining Unshown Products */}
          {exploreCatalogProducts.length > 0 && (
            <section className="mt-4 px-3" id="home-explore-all">
              <div className="bg-white rounded-xl shadow-card overflow-hidden border border-slate-200/80">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/60">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-[#1b365d] to-slate-800 text-amber-400 font-black text-xs flex items-center justify-center shadow-xs border border-amber-500/30">
                      AK
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                          {t('bestOf')} AKSelling
                        </h2>
                        <span className="bg-[#1b365d]/10 text-[#1b365d] text-[10px] font-black px-1.5 py-0.5 rounded border border-[#1b365d]/20">
                          CATALOG PICKS
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium">Browse verified catalog ({exploreCatalogProducts.length} items)</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCategoryClick('all')}
                    className="flex items-center text-xs font-bold text-[#1b365d] hover:text-amber-600 transition-colors cursor-pointer"
                  >
                    View All <ChevronRight size={14} />
                  </button>
                </div>
                <div className="flex gap-3 overflow-x-auto no-scrollbar horizontal-shelf-row p-3">
                  {exploreCatalogProducts.map(p => (
                    <div key={`all-grid-${p.id}`} className="shrink-0 w-36 sm:w-44">
                      <ProductCard product={p} onClick={() => onProductClick(p)} />
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Direct Factory Shopping Card for Customers */}
          <div className="mt-4 px-3">
            <div
              onClick={() => {
                if (onNavigateDeals) {
                  onNavigateDeals();
                } else {
                  onCategoryClick('all');
                }
              }}
              className="bg-gradient-to-r from-slate-900 via-[#1b365d] to-amber-600 rounded-xl p-4 flex items-center gap-3 shadow-card cursor-pointer hover:opacity-95 transition-opacity border border-slate-700/60 group"
            >
              <div className="bg-amber-400/20 border border-amber-400/30 rounded-full p-2.5 shrink-0 text-amber-400 group-hover:scale-105 transition-transform">
                <ShoppingBag size={22} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-white font-black text-sm">Direct Factory Purchase</span>
                  <span className="bg-amber-400 text-slate-950 text-[10px] font-black px-1.5 py-0.2 rounded shadow-xs">
                    100% COTTON
                  </span>
                </div>
                <p className="text-amber-100/90 text-xs mt-0.5 truncate">
                  Seedha factory se khareedo • Flat ₹30 All-India Delivery & COD
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onNavigateDeals) {
                    onNavigateDeals();
                  } else {
                    onCategoryClick('all');
                  }
                }}
                className="bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 text-xs font-black px-4 py-2 rounded-full shadow-md hover:from-amber-300 hover:to-amber-400 active:scale-95 transition-all shrink-0 cursor-pointer flex items-center gap-1"
                id="home-buy-factory-btn"
              >
                <Zap size={13} className="fill-slate-950 text-slate-950" />
                <span>Khareedo Abhi</span>
              </button>
            </div>

            {/* Subtle optional supplier registration link */}
            {onBecomeSeller && (
              <div className="text-center mt-2.5">
                <button
                  type="button"
                  onClick={onBecomeSeller}
                  className="text-[11px] text-slate-400 hover:text-slate-600 font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Are you a clothing manufacturer?</span>
                  <span className="underline font-bold text-amber-600">Register as Supplier →</span>
                </button>
              </div>
            )}
          </div>

          {minPrice > 0 && (
            <div className="mt-4 px-3">
              <div className="bg-white rounded-xl shadow-card border border-slate-200/80 p-4 text-center">
                <p className="text-xs text-slate-400 font-medium mb-1">Top deals starting from</p>
                <p className="text-2xl font-black text-[#1b365d]">
                  {formatPrice(minPrice)}
                </p>
                <p className="text-xs text-slate-500 mt-1 font-medium">Shop verified collections on AKSelling</p>
              </div>
            </div>
          )}
        </>
      )}

      {/* Custom Apparel Print & Virtual Try-On Studio Modal */}
      {showCustomStudio && (
        <CustomApparelStudioModal
          isOpen={showCustomStudio}
          onClose={() => setShowCustomStudio(false)}
          onBuyCustomTshirt={(customProd) => {
            if (onBuyNow) {
              onBuyNow(customProd, 'L', customProd.colors?.[0] || 'Jet Black (180 GSM)');
            } else {
              onProductClick(customProd);
            }
          }}
        />
      )}
    </div>
  );
}
