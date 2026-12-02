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
} from '../domain/types';

interface BoutiqueStorefrontProps {
  products: Product[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  searchQuery: string;
  selectedCategory: 'All' | ProductCategory;
  searchRevision: number;
  onSearchQueryChange: (value: string) => void;
  onSelectCategory: (category: 'All' | ProductCategory) => void;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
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
  pincode,
  pinInfo,
  searchQuery,
  selectedCategory,
  searchRevision,
  onSearchQueryChange,
  onSelectCategory,
  onPincodeChecked,
  onSelectProduct,
  onQuickAdd,
  wishlistIds,
  onToggleWishlist,
  onOpenGiftBoxStudio,
  onOpenOfferPage,
  onOpenCorporatePage,
  onOpenArtisanMap,
  onOpenConcierge,
}: BoutiqueStorefrontProps) {
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'ALL' | FulfillmentType>('ALL');
  const [customizableOnly, setCustomizableOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'FEATURED' | 'PRICE_ASC' | 'PRICE_DESC' | 'RATING'>('FEATURED');
  const [appliedSearchRevision, setAppliedSearchRevision] = useState(searchRevision);

  useEffect(() => {
    if (appliedSearchRevision !== searchRevision) {
      setAppliedSearchRevision(searchRevision);
      setFulfillmentFilter('ALL');
      setCustomizableOnly(false);
      setSortBy('FEATURED');
    }
  }, [appliedSearchRevision, searchRevision]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (!p.active) return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (fulfillmentFilter !== 'ALL' && p.fulfillmentType !== fulfillmentFilter) return false;
      if (customizableOnly && !p.isCustomizable) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.subtitle.toLowerCase().includes(q) &&
        !p.sellerName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (sortBy === 'PRICE_ASC') return filtered.sort((a, b) => a.variants[0].priceInr - b.variants[0].priceInr);
    if (sortBy === 'PRICE_DESC') return filtered.sort((a, b) => b.variants[0].priceInr - a.variants[0].priceInr);
    if (sortBy === 'RATING') return filtered.sort((a, b) => b.rating - a.rating);
    return filtered;
  }, [products, selectedCategory, fulfillmentFilter, searchQuery, customizableOnly, sortBy]);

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

        {/* Concise 4-Column Store Standards Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-5">
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
              24,000+ Indian PIN Codes
            </p>
            <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
              Air-shipped in drop-safe craft cartons
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
              Direct From 4 Indian Studios
            </p>
            <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
              Small-batch makers, never warehouse stock
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
              Private Photo Printing
            </p>
            <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
              Uploaded memories stay strictly confidential
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
              Flexible Indian Payments
            </p>
            <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
              UPI, Cards, COD &amp; 30/70 split on custom orders
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Curated Handmade Collection — Immediately Below Hero */}
      <section id="catalog" className="max-w-7xl mx-auto px-6 py-10 scroll-mt-20">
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
                  { id: 'READY_TO_SHIP', label: 'Ready to Ship (1d)' },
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

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5DEF0] bg-white px-4 py-3 dark:border-[#2E2642] dark:bg-[#1A1527]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium">
              Sort by
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} className="rounded-md border border-[#E5DEF0] bg-white px-2.5 py-2 text-xs dark:border-[#3A3054] dark:bg-[#130F1F]">
                <option value="FEATURED">Featured</option>
                <option value="PRICE_ASC">Price: Low to High</option>
                <option value="PRICE_DESC">Price: High to Low</option>
                <option value="RATING">Top Rated</option>
              </select>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={customizableOnly} onChange={(event) => setCustomizableOnly(event.target.checked)} className="accent-[#5E43A6]" />
              Customizable Only
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Showing {filteredProducts.length} of {products.filter((product) => product.active).length} handcrafted gifts</span>
            {(searchQuery || selectedCategory !== 'All' || fulfillmentFilter !== 'ALL' || customizableOnly || sortBy !== 'FEATURED') && (
              <button type="button" onClick={() => {
                onSearchQueryChange('');
                onSelectCategory('All');
                setFulfillmentFilter('ALL');
                setCustomizableOnly(false);
                setSortBy('FEATURED');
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
                setSortBy('FEATURED');
              }}
              className="px-4 py-2 text-sm font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
            >
              Show All Gifts
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {filteredProducts.map((product) => {
              const baseVariant = product.variants[0];
              return (
                <article
                  key={product.id}
                  className="group relative bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg dark:hover:shadow-black/40"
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
                    className="absolute top-3 right-3 z-10 p-2 rounded-full bg-white/95 dark:bg-[#171224]/95 border border-[#E5DEF0] dark:border-[#32294A] text-rose-600 dark:text-rose-400 shadow-sm hover:scale-105 transition-transform cursor-pointer"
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
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs text-[#5A5268] dark:text-[#BFB5D4] mb-1.5">
                        <span>{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {product.fulfillmentType === 'READY_TO_SHIP'
                            ? 'Ships in 1 day'
                            : `Crafted in ${product.craftingLeadDays} days`}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-snug mb-1">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] transition-colors cursor-pointer"
                        >
                          {product.title}
                        </button>
                      </h3>

                      <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] line-clamp-2 mb-3">
                        {product.subtitle}
                      </p>

                      <div className="flex items-center gap-2 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                        <span className="inline-flex items-center gap-1 text-[#211B2E] dark:text-[#F5F1FC] font-medium tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-[#5E43A6] text-[#5E43A6] dark:fill-[#B89FF6] dark:text-[#B89FF6]" />
                          {product.rating.toFixed(1)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {product.vendorDetails
                            ? `${product.vendorDetails.studioName}, ${product.vendorDetails.city}`
                            : product.sellerName}
                        </span>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#E5DEF0] dark:border-[#2E2642] flex items-center justify-between gap-3">
                      <div>
                        <span className="font-mono text-base font-semibold tabular-nums text-[#211B2E] dark:text-[#F5F1FC]">
                          {formatInr(baseVariant.priceInr)}
                        </span>
                        <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4] ml-1.5">
                          {baseVariant.label}
                        </span>
                      </div>

                      {product.isCustomizable ? (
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
                          className="px-4 py-2 text-xs font-medium bg-[#211B2E] dark:bg-[#7A5CD6] text-white rounded-lg hover:bg-[#5E43A6] dark:hover:bg-[#6A4DC4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
    </div>
  );
}
