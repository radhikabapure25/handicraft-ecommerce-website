import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Box,
  Heart,
  MapPin,
  MessageCircle,
  Search,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { IMG_HERO_HAMPER, STUDIO_WORKSHOPS } from '../domain/catalog';
import { formatInr } from '../domain/commerce';
import { PincodeChecker } from './PincodeChecker';
import {
  HandDrawnHeadlineUnderline,
  ScrollBotanicalDivider,
} from './HandDrawnArt';
import type {
  FulfillmentType,
  PinCodeServiceability,
  Product,
  ProductCategory,
  ProductOccasion,
  StorePolicy,
} from '../domain/types';
import { getProductDeliveryDateLabel } from '../domain/commerce';
import { calculateSaturdayDiscountInr, type SaturdayOfferStatus } from '../domain/saturdayOffers';

interface BoutiqueStorefrontProps {
  products: Product[];
  recentlyViewedProducts: Product[];
  storePolicy: StorePolicy;
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  saturdayOffer: SaturdayOfferStatus;
  searchQuery: string;
  selectedCategory: 'All' | ProductCategory;
  selectedStudio: string | null;
  searchRevision: number;
  onSearchQueryChange: (value: string) => void;
  onSelectCategory: (category: 'All' | ProductCategory) => void;
  onSelectStudio: (studioName: string | null) => void;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onNotifyMe: (productId: string) => void;
  onOpenGiftBoxStudio: () => void;
  onOpenOfferPage: () => void;
  onOpenCorporatePage: () => void;
  onOpenArtisanMap: () => void;
  onOpenConcierge: () => void;
}

const CATEGORIES: Array<{ id: 'All' | ProductCategory; label: string }> = [
  { id: 'All', label: 'All Gifts' },
  { id: 'Bouquets', label: 'Flowers & Bouquets' },
  { id: 'Crochet', label: 'Crochet & Charms' },
  { id: 'Ceramics & Candles', label: 'Mugs & Candles' },
  { id: 'Hampers', label: 'Gift Boxes' },
  { id: 'Keepsakes', label: 'Photo Frames' },
];

const CUSTOMER_STORIES = [
  {
    quote:
      'Entering my PIN code gave me the exact date the satin roses would reach my sister in Pune. They arrived uncrushed and still look fresh on her desk months later.',
    name: 'Meena Sharma',
    place: 'Pune · Satin Rose Bouquet',
  },
  {
    quote:
      'I ordered two Crochet Daisy Keychains—one engraved for my daughter and one for my niece. Both arrived in muslin pouches with crisp wooden tags.',
    name: 'Rahul Verma',
    place: 'Lucknow · 2 Custom Keychains',
  },
  {
    quote:
      'Previewing how the mug, candle, and flowers fit inside the 3D lavender box made picking a Mother’s Day gift effortless. My mother still keeps the box on her dresser.',
    name: 'Kavya Iyer',
    place: 'Chennai · Custom 3D Gift Box',
  },
];

const springReveal = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring' as const, stiffness: 130, damping: 22 },
  },
};

export function BoutiqueStorefront({
  products,
  recentlyViewedProducts,
  storePolicy,
  pincode,
  pinInfo,
  saturdayOffer,
  searchQuery,
  selectedCategory,
  selectedStudio,
  searchRevision,
  onSearchQueryChange,
  onSelectCategory,
  onSelectStudio,
  onPincodeChecked,
  onSelectProduct,
  onQuickAdd,
  wishlistIds,
  onToggleWishlist,
  onNotifyMe,
  onOpenGiftBoxStudio,
  onOpenOfferPage,
  onOpenCorporatePage,
  onOpenArtisanMap,
  onOpenConcierge,
}: BoutiqueStorefrontProps) {
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'ALL' | FulfillmentType>('ALL');
  const [customizableOnly, setCustomizableOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'BESTSELLERS' | 'PRICE_ASC' | 'PRICE_DESC' | 'FASTEST' | 'RATING'>('BESTSELLERS');
  const [priceFilter, setPriceFilter] = useState<'ALL' | 'UNDER_500' | '500_1499' | '1500_PLUS'>('ALL');
  const [occasionFilter, setOccasionFilter] = useState<ProductOccasion | 'ALL'>('ALL');
  const [shipsFilter, setShipsFilter] = useState<'ALL' | '1_DAY' | '2_4_DAYS' | '5_PLUS'>('ALL');
  const [cityFilter, setCityFilter] = useState('ALL');
  const [appliedSearchRevision, setAppliedSearchRevision] = useState(searchRevision);
  const [notifyStatus, setNotifyStatus] = useState<string | null>(null);

  useEffect(() => {
    if (appliedSearchRevision !== searchRevision) {
      setAppliedSearchRevision(searchRevision);
      setFulfillmentFilter('ALL');
      setCustomizableOnly(false);
      setSortBy('BESTSELLERS');
    }
  }, [appliedSearchRevision, searchRevision]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const searchTokens = q.split(/\s+/).filter(Boolean);
    const filtered = products.filter((p) => {
      if (!p.active) return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (selectedStudio && p.sellerName !== selectedStudio) return false;
      if (fulfillmentFilter !== 'ALL' && p.fulfillmentType !== fulfillmentFilter) return false;
      if (customizableOnly && !p.isCustomizable) return false;
      const price = p.variants[0]?.priceInr ?? 0;
      if (priceFilter === 'UNDER_500' && price >= 500) return false;
      if (priceFilter === '500_1499' && (price < 500 || price > 1499)) return false;
      if (priceFilter === '1500_PLUS' && price < 1500) return false;
      if (occasionFilter !== 'ALL' && !p.occasions?.includes(occasionFilter)) return false;
      if (cityFilter !== 'ALL' && (p.originCity ?? p.vendorDetails?.city) !== cityFilter) return false;
      if (shipsFilter === '1_DAY' && (
        p.fulfillmentType !== 'READY_TO_SHIP'
        || !pinInfo?.serviceable
        || pinInfo.pincode !== pincode
        || p.craftingLeadDays + pinInfo.transitDays > 1
      )) return false;
      if (shipsFilter === '2_4_DAYS' && (p.craftingLeadDays < 2 || p.craftingLeadDays > 4)) return false;
      if (shipsFilter === '5_PLUS' && p.craftingLeadDays < 5) return false;
      if (q) {
        const searchText = [
          p.title, p.subtitle, p.description, p.category, p.sellerName,
          p.originCity, p.vendorDetails?.studioName, p.vendorDetails?.city,
          ...(p.tags ?? []), ...(p.occasions ?? []), ...(p.materials ?? []),
        ].filter(Boolean).join(' ').toLowerCase();
        const under500Query = /under\s*₹?\s*500|below\s*₹?\s*500/.test(q);
        if (under500Query ? price >= 500 : !searchText.includes(q) && !searchTokens.every((token) => searchText.includes(token))) return false;
      }
      return true;
    });
    if (sortBy === 'PRICE_DESC') return filtered.sort((a, b) => (b.variants[0]?.priceInr ?? 0) - (a.variants[0]?.priceInr ?? 0));
    if (sortBy === 'PRICE_ASC') return filtered.sort((a, b) => (a.variants[0]?.priceInr ?? 0) - (b.variants[0]?.priceInr ?? 0));
    if (sortBy === 'FASTEST') return filtered.sort((a, b) => a.craftingLeadDays + (pinInfo?.transitDays ?? 0) - b.craftingLeadDays - (pinInfo?.transitDays ?? 0));
    if (sortBy === 'RATING') return filtered.sort((a, b) => b.rating - a.rating);
    return filtered.sort((a, b) => b.reviewCount * b.rating - a.reviewCount * a.rating);
  }, [products, selectedCategory, selectedStudio, fulfillmentFilter, searchQuery, customizableOnly, sortBy, priceFilter, occasionFilter, shipsFilter, cityFilter, pincode, pinInfo]);

  const isDefaultBrowse = !searchQuery.trim() && selectedCategory === 'All' && !selectedStudio
    && fulfillmentFilter === 'ALL' && !customizableOnly && priceFilter === 'ALL'
    && occasionFilter === 'ALL' && shipsFilter === 'ALL' && cityFilter === 'ALL';
  const activeProducts = products.filter((product) => product.active);
  const bestsellers = [...activeProducts].sort((a, b) => b.reviewCount * b.rating - a.reviewCount * a.rating).slice(0, 4);
  const kochiProducts = activeProducts.filter((product) => (product.originCity ?? product.vendorDetails?.city) === 'Kochi').slice(0, 4);
  const under500Products = activeProducts.filter((product) => (product.variants[0]?.priceInr ?? Infinity) < 500).slice(0, 4);
  const starterBoxProducts = ['satin_bouquet', 'ceramic_mug', 'crochet_daisy']
    .map((modelType) => activeProducts.find((product) => product.giftBoxEligible && product.model3DType === modelType))
    .filter((product): product is Product => Boolean(product));
  const starterBoxPrice = starterBoxProducts.reduce(
    (sum, product) => sum + (product.variants[0]?.priceInr ?? 0),
    0,
  );
  const activeFilter = priceFilter !== 'ALL'
    ? ({ UNDER_500: 'Under ₹500', '500_1499': '₹500–₹1,499', '1500_PLUS': '₹1,500+' } as const)[priceFilter]
    : occasionFilter !== 'ALL'
      ? occasionFilter
      : shipsFilter !== 'ALL'
        ? ({ '1_DAY': '1 Day (Ready)', '2_4_DAYS': '2–4 Days', '5_PLUS': '5+ Days' } as const)[shipsFilter]
        : cityFilter !== 'ALL'
          ? cityFilter
          : customizableOnly
            ? 'Customizable'
            : fulfillmentFilter !== 'ALL'
              ? fulfillmentFilter === 'READY_TO_SHIP' ? 'Ready to Ship' : 'Made to Order'
              : null;

  const viewCollection = (collection: 'BESTSELLERS' | 'KOCHI' | 'UNDER_500') => {
    onSearchQueryChange('');
    onSelectCategory('All');
    onSelectStudio(null);
    setFulfillmentFilter('ALL');
    setCustomizableOnly(false);
    setOccasionFilter('ALL');
    setShipsFilter('ALL');
    setCityFilter(collection === 'KOCHI' ? 'Kochi' : 'ALL');
    setPriceFilter(collection === 'UNDER_500' ? 'UNDER_500' : 'ALL');
    setSortBy(collection === 'BESTSELLERS' ? 'BESTSELLERS' : 'PRICE_ASC');
    window.setTimeout(() => document.getElementById('product-grid')?.scrollIntoView({ behavior: 'smooth' }), 0);
  };

  return (
    <div className="bg-[#FBF9FD] dark:bg-[#100D18] transition-colors duration-300">
      {/* Section 1: Editorial 2-Column Storefront Hero */}
      <section className="max-w-7xl mx-auto px-6 pt-8 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 120, damping: 22 }}
            className="lg:col-span-6 flex flex-col justify-between bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-8 lg:p-10"
          >
            <div>
              <p className="text-xs font-medium tracking-wide text-[#5E43A6] dark:text-[#B89FF6] mb-3.5">
                Handcrafted in Jaipur · Kochi · Bengaluru · Udaipur
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-[1.12] text-balance mb-3">
                Thoughtful gifts{' '}
                <span className="relative inline-block text-[#5E43A6] dark:text-[#C4AEFA]">
                  made by hand
                  <HandDrawnHeadlineUnderline className="absolute -bottom-3 left-0 text-[#5E43A6] dark:text-[#B89FF6]" />
                </span>
                , delivered across India.
              </h1>
              <p className="text-base text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed max-w-xl mt-5 mb-7">
                Everlasting silk satin blooms, wheel-thrown stoneware, cotton crochet charms, and
                bespoke keepsake boxes—with transparent studio crafting times and exact arrival
                dates.
              </p>

              <div className="flex flex-wrap items-center gap-3 mb-8">
                <a
                  href="#catalog"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors whitespace-nowrap shrink-0"
                >
                  Shop Collection
                  <ArrowRight className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={onOpenGiftBoxStudio}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#211B2E] dark:text-[#F5F1FC] bg-[#F3EFFA] dark:bg-[#261F38] rounded-lg hover:bg-[#E9E2F8] dark:hover:bg-[#32294A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Box className="w-4 h-4 text-[#5E43A6] dark:text-[#C4AEFA]" />
                  Build 3D Gift Box
                </button>
              </div>
            </div>

            <div className="pt-5 border-t border-[#E5DEF0] dark:border-[#2E2642]">
              <p className="text-xs font-medium text-[#5A5268] dark:text-[#C7BDD9] mb-2">
                Check exact delivery date by 6-digit Indian PIN code
              </p>
              <PincodeChecker
                pincode={pincode}
                pinInfo={pinInfo}
                onPincodeChecked={onPincodeChecked}
                craftingLeadDays={1}
                compact
              />
              <div className="mt-4 flex flex-wrap gap-2" aria-label="Popular searches">
                {['lavender candle', 'gift for mom', 'wedding shagun', 'under ₹500'].map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => onSearchQueryChange(term)}
                    className="rounded-full border border-[#E5DEF0] bg-white px-3 py-1.5 text-xs font-medium text-[#5E43A6] hover:bg-[#F3EFFA] dark:border-[#3A3054] dark:bg-[#171224] dark:text-[#C4AEFA] dark:hover:bg-[#241D35]"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#E5DEF0] dark:border-[#2E2642] bg-[#F3EFFA] dark:bg-[#1E182E] min-h-[380px] group"
          >
            <img
              src={IMG_HERO_HAMPER}
              alt="Open lavender linen keepsake gift box filled with hand-folded satin roses, speckled stoneware mug, and soy candle"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:h-full transition-transform duration-700 ease-out group-hover:scale-[1.03]"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#140F21]/88 via-[#140F21]/45 to-transparent p-6 sm:p-8 text-white">
              <p className="text-xs text-white/85 mb-1">
                Custom Lavender Keepsake Box · Satin Roses, Stoneware &amp; Soy Wax
              </p>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <p className="font-display text-2xl font-medium">
                  Curated by you, packed safely by hand.
                </p>
                <button
                  type="button"
                  onClick={onOpenOfferPage}
                  className="text-sm font-medium text-white underline underline-offset-4 hover:text-[#E9E2F8] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View Saturday Deals →
                </button>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Payment and delivery details are explicitly qualified by eligibility. */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-5">
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">✓ COD on eligible PINs · UPI available</p>
            <p className="mt-0.5 text-xs text-[#5A5268] dark:text-[#BFB5D4]">Availability confirmed for your address</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">✓ Free insured shipping ₹{storePolicy.freeShippingThresholdInr.toLocaleString('en-IN')}+</p>
            <p className="mt-0.5 text-xs text-[#5A5268] dark:text-[#BFB5D4]">Shipping threshold applies to eligible orders</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">✓ Complimentary Gift Wrap</p>
            <p className="mt-0.5 text-xs text-[#5A5268] dark:text-[#BFB5D4]">Gift-ready packaging at no extra charge</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">✓ Direct from Verified Artisans</p>
            <p className="mt-0.5 text-xs text-[#5A5268] dark:text-[#BFB5D4]">Small-batch Indian studio-made gifts</p>
          </div>
        </div>
      </section>

      {/* Section 2: Curated Handmade Collection — Immediately Below Hero */}
      <section id="catalog" className="max-w-7xl mx-auto px-6 pt-10 pb-16 scroll-mt-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-7">
          <div>
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1">
              Studio Collection
            </p>
            <h2 className="font-display text-3xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
              Handmade gifts, ready to personalize
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5A5268] dark:text-[#B0A4C7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="catalog-search" className="sr-only">
                Search catalog
              </label>
              <input
                id="catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Search bouquets, mugs, frames…"
                className="pl-9 pr-3 py-2 text-sm bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg text-[#211B2E] dark:text-[#F5F1FC] placeholder:text-[#8E859E] dark:placeholder:text-[#8D81A8] focus:outline-none focus:border-[#5E43A6] dark:focus:border-[#A98EF0] w-64"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#F3EFFA] dark:bg-[#1E182E] rounded-lg border border-[#E5DEF0] dark:border-[#32294A]">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#5A5268] dark:text-[#B0A4C7] ml-2 mr-1" />
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'READY_TO_SHIP', label: pinInfo?.serviceable && pinInfo.pincode === pincode && pinInfo.transitDays <= 1 ? 'Ready to Ship (1d)' : 'Ready to Ship' },
                  { id: 'MADE_TO_ORDER', label: 'Made to Order' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFulfillmentFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    fulfillmentFilter === tab.id
                      ? 'bg-white dark:bg-[#5E43A6] text-[#211B2E] dark:text-white shadow-xs'
                      : 'text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {isDefaultBrowse && (
          <div className="mb-8 grid gap-5">
            {[
              { title: 'Bestsellers', products: bestsellers, action: () => viewCollection('BESTSELLERS') },
              { title: 'New from Kochi & Artisan Studios', products: kochiProducts, action: () => viewCollection('KOCHI') },
              { title: 'Under ₹500', products: under500Products, action: () => viewCollection('UNDER_500') },
            ].map((section) => (
              <section key={section.title} className="rounded-xl border border-[#E5DEF0] bg-white p-4 dark:border-[#2E2642] dark:bg-[#1A1527]">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="font-display text-xl font-semibold">{section.title}</h3>
                  <button type="button" onClick={section.action} className="shrink-0 text-xs font-semibold text-[#5E43A6] hover:underline dark:text-[#C4AEFA]">View All →</button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {section.products.map((product) => (
                    <button key={product.id} type="button" onClick={() => onSelectProduct(product)} className="min-w-0 rounded-lg border border-[#E5DEF0] p-2 text-left hover:border-[#5E43A6] dark:border-[#32294A] dark:hover:border-[#5E43A6]">
                      <img src={product.imageUrl} alt="" className="mb-2 aspect-square w-full rounded-md object-cover" />
                      <span className="block line-clamp-2 min-h-10 text-xs font-semibold">{product.title}</span>
                      <span className="mt-1 block text-xs text-[#5E43A6] dark:text-[#C4AEFA]">{formatInr(product.variants[0]?.priceInr ?? 0)}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            <div className="grid gap-4 md:grid-cols-2">
              <button type="button" onClick={onOpenGiftBoxStudio} className="rounded-xl border border-[#D8C8F3] bg-gradient-to-br from-[#F3EFFA] to-white p-5 text-left shadow-sm transition hover:border-[#5E43A6] hover:shadow-md dark:border-[#433563] dark:from-[#241D35] dark:to-[#1A1527]">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#5E43A6] dark:text-[#C4AEFA]">Made by you</span>
                <span className="mt-1 block font-display text-xl font-semibold">Build a Custom 3D Gift Box →</span>
                <span className="mt-2 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                  {starterBoxProducts.length === 3
                    ? `Live 3-piece starter selection: ${formatInr(starterBoxPrice)}`
                    : 'Choose eligible artisan gifts and see your box total update live.'}
                </span>
              </button>
              <button type="button" onClick={onOpenCorporatePage} className="rounded-xl border border-[#E5DEF0] bg-white p-5 text-left shadow-sm transition hover:border-[#5E43A6] hover:shadow-md dark:border-[#32294A] dark:bg-[#1A1527]">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#5E43A6] dark:text-[#C4AEFA]">For your celebration or team</span>
                <span className="mt-1 block font-display text-xl font-semibold">Corporate &amp; Wedding Bulk Gifting →</span>
                <span className="mt-2 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">Request a volume quote from 10 boxes; published discounted tiers begin at 25.</span>
              </button>
            </div>
          </div>
        )}

        <div className="sticky top-16 z-20 mb-4 space-y-3 rounded-xl border border-[#E5DEF0] bg-white/95 px-4 py-3 shadow-sm backdrop-blur dark:border-[#2E2642] dark:bg-[#1A1527]/95">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium">
              Sort by
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} className="rounded-md border border-[#E5DEF0] bg-white px-2.5 py-2 text-xs dark:border-[#3A3054] dark:bg-[#130F1F]">
                <option value="BESTSELLERS">Bestsellers</option>
                <option value="PRICE_ASC">Price: Low to High</option>
                <option value="PRICE_DESC">Price: High to Low</option>
                <option value="FASTEST">Fastest Delivery</option>
                <option value="RATING">Top Rated</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium">
              Price
              <select value={priceFilter} onChange={(event) => setPriceFilter(event.target.value as typeof priceFilter)} className="rounded-md border border-[#E5DEF0] bg-white px-2.5 py-2 text-xs dark:border-[#3A3054] dark:bg-[#130F1F]">
                <option value="ALL">All prices</option><option value="UNDER_500">Under ₹500</option><option value="500_1499">₹500 – ₹1,499</option><option value="1500_PLUS">₹1,500+</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium">
              Occasion
              <select value={occasionFilter} onChange={(event) => setOccasionFilter(event.target.value as ProductOccasion | 'ALL')} className="rounded-md border border-[#E5DEF0] bg-white px-2.5 py-2 text-xs dark:border-[#3A3054] dark:bg-[#130F1F]">
                <option value="ALL">All occasions</option>{(['Birthday', 'Anniversary', 'Wedding', "Mother's Day", 'Festive', 'Housewarming'] as ProductOccasion[]).map((occasion) => <option key={occasion} value={occasion}>{occasion}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium">
              Ships in
              <select value={shipsFilter} onChange={(event) => setShipsFilter(event.target.value as typeof shipsFilter)} className="rounded-md border border-[#E5DEF0] bg-white px-2.5 py-2 text-xs dark:border-[#3A3054] dark:bg-[#130F1F]">
                <option value="ALL">All</option><option value="1_DAY">1 Day (Ready)</option><option value="2_4_DAYS">2–4 Days</option><option value="5_PLUS">5+ Days</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium">
              City
              <select value={cityFilter} onChange={(event) => setCityFilter(event.target.value)} className="rounded-md border border-[#E5DEF0] bg-white px-2.5 py-2 text-xs dark:border-[#3A3054] dark:bg-[#130F1F]">
                <option value="ALL">All cities</option>
                {Array.from(new Set(['Bengaluru', 'Kochi', 'Jaipur', 'Kutch', 'Varanasi', ...products.map((product) => product.originCity ?? product.vendorDetails?.city ?? '')].filter(Boolean))).map((city) => <option key={city} value={city}>{city}{products.some((product) => product.originCity === city || product.vendorDetails?.city === city) ? '' : ' (0)'}</option>)}
              </select>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={customizableOnly} onChange={(event) => setCustomizableOnly(event.target.checked)} className="accent-[#5E43A6]" />
              Customizable Only
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Showing {filteredProducts.length} of {products.filter((product) => product.active).length} handcrafted gifts</span>
            {(searchQuery || selectedCategory !== 'All' || selectedStudio || fulfillmentFilter !== 'ALL' || customizableOnly || sortBy !== 'BESTSELLERS' || priceFilter !== 'ALL' || occasionFilter !== 'ALL' || shipsFilter !== 'ALL' || cityFilter !== 'ALL') && (
              <button type="button" onClick={() => {
                onSearchQueryChange('');
                onSelectCategory('All');
                onSelectStudio(null);
                setFulfillmentFilter('ALL');
                setCustomizableOnly(false);
                setSortBy('BESTSELLERS');
                setPriceFilter('ALL');
                setOccasionFilter('ALL');
                setShipsFilter('ALL');
                setCityFilter('ALL');
              }} className="text-xs font-semibold text-[#5E43A6] hover:underline dark:text-[#C4AEFA]">
                Clear Filters
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-8 border-b border-[#E5DEF0] dark:border-[#2E2642]">
          {CATEGORIES.map((category) => {
            const count =
              category.id === 'All'
                ? products.filter((p) => p.active).length
                : products.filter((p) => p.active && p.category === category.id).length;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => onSelectCategory(category.id)}
                className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategory === category.id
                    ? 'bg-[#5E43A6] text-white'
                    : 'text-[#5A5268] dark:text-[#C7BDD9] hover:bg-[#F3EFFA] dark:hover:bg-[#241D35] hover:text-[#211B2E] dark:hover:text-white'
                }`}
              >
                {category.label}{' '}
                <span
                  className={`ml-1 text-xs font-mono tabular-nums ${
                    selectedCategory === category.id
                      ? 'text-white/85'
                      : 'text-[#8E859E] dark:text-[#9A8EB3]'
                  }`}
                >
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        {filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-12 text-center">
            <p className="font-display text-xl text-[#211B2E] dark:text-[#F6F2FD] mb-2">
              No gifts match that filter
            </p>
            <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] mb-5">
              Reset your search to browse all {products.length} handmade studio pieces.
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('All');
                setFulfillmentFilter('ALL');
                onSearchQueryChange('');
                setCustomizableOnly(false);
                setSortBy('BESTSELLERS');
                setPriceFilter('ALL');
                setOccasionFilter('ALL');
                setShipsFilter('ALL');
                setCityFilter('ALL');
                onSelectStudio(null);
              }}
              className="px-4 py-2 text-sm font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
            >
              Show All Gifts
            </button>
          </div>
        ) : (
          <>
          <nav aria-label="Breadcrumb" className="mb-4 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
            <span>Home</span><span className="mx-2" aria-hidden="true">/</span>
            <span>{selectedCategory === 'All' ? 'All Gifts' : selectedCategory}</span><span className="mx-2" aria-hidden="true">/</span>
            <span className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">{selectedStudio || (searchQuery.trim() ? `Search: ${searchQuery.trim()}` : activeFilter) || 'All'}</span>
          </nav>
          <div id="product-grid" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 pb-16">
            {filteredProducts.map((product) => {
              const baseVariant = product.variants[0];
              if (!baseVariant) return null;
              const stockCount = Math.max(0, Math.min(product.stockCount, baseVariant.stockQty));
              const deliveryDate = getProductDeliveryDateLabel(product.craftingLeadDays, pincode, pinInfo);
              const discount = calculateSaturdayDiscountInr(baseVariant.priceInr, saturdayOffer);
              const sellingPrice = Math.max(0, baseVariant.priceInr - discount.discountInr);
              const mrpInr = Math.round(baseVariant.priceInr * 1.18);
              const displayedMrpInr = discount.eligible ? baseVariant.priceInr : mrpInr;
              const displayedDiscountPercent = Math.round((1 - sellingPrice / displayedMrpInr) * 100);
              const codMayBeAvailable = Boolean(
                pinInfo?.serviceable && pinInfo.pincode === pincode && pinInfo.codAvailable && !product.isCustomizable,
              );
              const hybridMayBeAvailable = Boolean(
                pinInfo?.serviceable && pinInfo.pincode === pincode && pinInfo.codAvailable
                && product.isCustomizable && storePolicy.allowHybridDeposit
                && sellingPrice >= storePolicy.hybridMinOrderInr,
              );
              const paymentLabel = codMayBeAvailable
                ? 'COD + UPI'
                : hybridMayBeAvailable
                  ? `Prepaid / ${storePolicy.hybridDepositPercent}% Hybrid`
                  : 'Prepaid · COD PIN dependent';
              return (
                <article
                  key={product.id}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-[#E5DEF0] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:border-[#5E43A6] hover:shadow-md dark:border-[#2E2642] dark:bg-[#1A1527] dark:hover:shadow-black/40"
                >
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleWishlist(product.id);
                    }}
                    aria-label={
                      wishlistIds.includes(product.id)
                        ? `Remove ${product.title} from wishlist`
                        : `Add ${product.title} to wishlist`
                    }
                    className="absolute right-3 top-3 z-10 rounded-full border border-[#E5DEF0] bg-white/95 p-2 text-rose-600 shadow-sm transition-transform hover:scale-105 dark:border-[#2E2642] dark:bg-[#1A1527]/95"
                  >
                    <Heart
                      className="w-4 h-4"
                      fill={wishlistIds.includes(product.id) ? "currentColor" : "none"}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className="block w-full text-left aspect-[4/3] bg-[#F3EFFA] dark:bg-[#241D35] overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5E43A6] cursor-pointer"
                    aria-label={`View details for ${product.title}`}
                  >
                    <img
                      src={product.imageUrl}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </button>

                  <div className="flex flex-1 flex-col justify-between gap-4 p-5 pb-6">
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#5A5268] dark:text-[#BFB5D4]">
                        <span className="rounded-full bg-[#F3EFFA] px-2 py-1 text-[#5E43A6] dark:bg-[#241D35] dark:text-[#C4AEFA]">{paymentLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{deliveryDate ? `Delivers ${deliveryDate}` : 'Enter PIN for delivery date'}</span>
                        {stockCount > 0 && stockCount <= 5 && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">Only {stockCount} left</span>}
                        {stockCount === 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800 dark:bg-rose-950/50 dark:text-rose-200">Out of Stock</span>}
                      </div>

                      <h3 className="min-h-[2.75rem] line-clamp-2 text-base font-semibold leading-snug text-[#211B2E] dark:text-[#F6F2FD] mb-1">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] transition-colors cursor-pointer"
                        >
                          {product.title}
                        </button>
                      </h3>

                      <p className="min-h-[2.25rem] text-sm text-[#5A5268] dark:text-[#C7BDD9] line-clamp-2 mb-3">
                        {product.subtitle}
                      </p>

                      <div className="flex items-center gap-2 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                        <span className="inline-flex items-center gap-1 text-[#211B2E] dark:text-[#F5F1FC] font-medium tabular-nums" aria-label={`Rated ${product.rating.toFixed(1)} out of 5 with ${product.reviewCount} reviews`}>
                          <Star className="w-3.5 h-3.5 fill-[#5E43A6] text-[#5E43A6] dark:fill-[#B89FF6] dark:text-[#B89FF6]" />
                          {product.rating.toFixed(1)} ({product.reviewCount})
                        </span>
                      </div>
                      <button type="button" onClick={() => { onSelectStudio(product.sellerName); onSelectCategory('All'); onSearchQueryChange(''); }} className="mt-2 text-left text-xs font-semibold text-[#5E43A6] hover:underline dark:text-[#C4AEFA]">More from {product.vendorDetails?.studioName ?? product.sellerName} →</button>
                    </div>

                    <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#E5DEF0] pt-4 dark:border-[#2E2642]">
                      <div className="min-w-0">
                        <span className="font-mono text-base font-semibold tabular-nums text-[#211B2E] dark:text-[#F5F1FC]">
                          {formatInr(sellingPrice)}
                        </span>
                        <span className="ml-1.5 text-xs tabular-nums text-zinc-400 line-through">{formatInr(displayedMrpInr)}</span>
                        <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{displayedDiscountPercent}% OFF</span>
                        <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4] ml-1.5">
                          {baseVariant.label}
                        </span>
                        <span className="mt-1 block text-[10px] font-medium text-emerald-700 dark:text-emerald-400">🎁 Gift wrap included</span>
                      </div>

                      {stockCount === 0 ? (
                        <div className="shrink-0 text-right">
                          <button type="button" onClick={() => { onNotifyMe(product.id); setNotifyStatus(product.id); }} className="rounded-lg bg-[#211B2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E43A6] dark:bg-[#5E43A6] dark:hover:bg-[#4B338C]">Notify Me</button>
                          {notifyStatus === product.id && <p role="status" className="mt-1 max-w-28 text-[10px] text-emerald-700 dark:text-emerald-400">Alert saved for this item.</p>}
                        </div>
                      ) : product.isCustomizable ? (
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="px-4 py-2 text-xs font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Personalize
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onQuickAdd(product);
                          }}
                          className="w-full shrink-0 rounded-lg bg-[#211B2E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5E43A6] dark:bg-[#5E43A6] dark:hover:bg-[#4B338C] sm:w-auto"
                        >
                          Add to Bag
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          </>
        )}
      </section>

      <ScrollBotanicalDivider />

      {/* Section 3: Real Indian Artisan Workshops Provenance (Clean Editorial — No Clipart) */}
      <section className="max-w-7xl mx-auto px-6 py-10">
        <motion.div
          variants={springReveal}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          className="space-y-8"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1">
                Maker Provenance
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] text-balance">
                Crafted in small Indian workshops, never mass-imported
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenArtisanMap}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-white dark:bg-[#1A1527] text-[#211B2E] dark:text-[#F5F1FC] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#241D35] transition-colors cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#5E43A6] dark:text-[#C4AEFA]" />
                Explore Artisan Map
              </button>
              <button
                type="button"
                onClick={onOpenConcierge}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#F3EFFA] dark:bg-[#261F38] text-[#5E43A6] dark:text-[#C4AEFA] rounded-lg hover:bg-[#E9E2F8] dark:hover:bg-[#32294A] transition-colors cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Ask Gift Concierge
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {STUDIO_WORKSHOPS.map((studio, idx) => (
              <div
                key={studio.studioName}
                className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <p className="text-xs font-mono text-[#5E43A6] dark:text-[#B89FF6] tabular-nums">
                    0{idx + 1}. {studio.city}, {studio.state}
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                    {studio.studioName}
                  </h3>
                  <p className="text-xs text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                    {studio.craftSpecialty}
                  </p>
                </div>
                <p className="text-[11px] text-[#7A708B] dark:text-[#9C90B5] pt-3 border-t border-[#E5DEF0] dark:border-[#2E2642]">
                  {studio.artisanLead} · Est. {studio.establishedYear}
                </p>
              </div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* Section 4: Verified Customer Reviews + Wedding & Corporate Bulk Gifting */}
      <section className="max-w-7xl mx-auto px-6 pt-6 pb-16 space-y-10">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
            <div>
              <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1">
                Verified Deliveries
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                Notes from Indian families
              </h2>
            </div>
            <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] tabular-nums">
              4.9 average rating across 1,400+ shipped orders
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {CUSTOMER_STORIES.map((story) => (
              <blockquote
                key={story.name}
                className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-0.5 text-[#5E43A6] dark:text-[#B89FF6]">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </div>
                  <p className="text-sm text-[#211B2E] dark:text-[#ECE6F8] leading-relaxed">
                    &ldquo;{story.quote}&rdquo;
                  </p>
                </div>
                <footer className="pt-3 border-t border-[#E5DEF0] dark:border-[#2E2642] text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                  <strong className="text-[#211B2E] dark:text-[#F5F1FC] font-semibold">
                    {story.name}
                  </strong>{' '}
                  · {story.place}
                </footer>
              </blockquote>
            ))}
          </div>
        </div>

        {/* Single Focused Wedding & Corporate Bulk Gifting Banner (No Redundant 3D CTA) */}
        <div className="bg-[#F3EFFA] dark:bg-[#201832] border border-[#E5DEF0] dark:border-[#362B4F] rounded-2xl p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1.5">
              Weddings &amp; Corporate Events
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#211B2E] dark:text-[#F5F1FC] text-balance mb-2">
              Ordering 25 to 500+ return gifts or festive office hampers?
            </h2>
            <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
              Request tiered studio pricing, custom monogram ribbons, GST invoicing, and single-venue
              or multi-address pan-India dispatch.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCorporatePage}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Request Bulk Quote
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
      {recentlyViewedProducts.length > 0 && (
        <section className="mx-auto max-w-7xl px-6 pb-12" aria-labelledby="recently-viewed-heading">
          <h2 id="recently-viewed-heading" className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">Recently Viewed</h2>
          <div className="mt-4 flex gap-4 overflow-x-auto pb-3">
            {recentlyViewedProducts.map((product) => (
              <button key={product.id} type="button" onClick={() => onSelectProduct(product)} className="w-44 shrink-0 rounded-xl border border-[#E5DEF0] bg-white p-3 text-left hover:border-[#5E43A6] dark:border-[#32294A] dark:bg-[#1A1527]">
                <img src={product.imageUrl} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
                <span className="mt-2 block line-clamp-2 min-h-10 text-sm font-semibold">{product.title}</span>
                <span className="mt-1 block text-xs text-[#5E43A6] dark:text-[#C4AEFA]">{formatInr(product.variants[0]?.priceInr ?? 0)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
