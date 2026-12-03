import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Heart,
  MapPin,
  Moon,
  Search,
  ShoppingBag,
  Sun,
  UserCircle2,
} from 'lucide-react';
import { formatInr } from '../domain/commerce';
import type {
  Product,
  ProductCategory,
  SavedAddress,
  CartLineItem,
} from '../domain/types';
import type { SaturdayOfferStatus } from '../domain/saturdayOffers';
import { NotificationCenter } from './NotificationCenter';

type CatalogCategory = 'All' | ProductCategory;

interface StoreHeaderProps {
  products: Product[];
  profileName?: string;
  isAuthenticated: boolean;
  selectedAddress: SavedAddress | null;
  savedAddresses: SavedAddress[];
  pincode: string;
  city?: string;
  wishlistCount: number;
  cartCount: number;
  cartItems: CartLineItem[];
  cartSubtotalInr: number;
  freeShippingThresholdInr: number;
  selectedCategory: CatalogCategory;
  activeRoute: string;
  darkMode: boolean;
  saturdayOffer: SaturdayOfferStatus;
  onNavigate: (path: string) => void;
  onSelectCategory: (category: CatalogCategory) => void;
  onSearchSubmit: (query: string, category: CatalogCategory) => void;
  onOpenAddressManager: () => void;
  onOpenAuth: () => void;
  onOpenWishlist: () => void;
  onToggleTheme: () => void;
}

const CATEGORIES: Array<{ value: CatalogCategory; label: string }> = [
  { value: 'All', label: 'All' },
  { value: 'Bouquets', label: 'Bouquets' },
  { value: 'Crochet', label: 'Crochet' },
  { value: 'Ceramics & Candles', label: 'Ceramics & Candles' },
  { value: 'Hampers', label: 'Hampers' },
  { value: 'Keepsakes', label: 'Keepsakes' },
];

export function StoreHeader({
  products,
  profileName,
  isAuthenticated,
  selectedAddress,
  savedAddresses,
  pincode,
  city,
  wishlistCount,
  cartCount,
  cartItems,
  cartSubtotalInr,
  freeShippingThresholdInr,
  selectedCategory,
  activeRoute,
  darkMode,
  saturdayOffer,
  onNavigate,
  onSelectCategory,
  onSearchSubmit,
  onOpenAddressManager,
  onOpenAuth,
  onOpenWishlist,
  onToggleTheme,
}: StoreHeaderProps) {
  const [category, setCategory] = useState<CatalogCategory>('All');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [cartPreviewOpen, setCartPreviewOpen] = useState(false);

  useEffect(() => setCategory(selectedCategory), [selectedCategory]);

  const suggestions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (normalized.length < 2) return [];
    return products
      .filter((product) => {
        if (!product.active || (category !== 'All' && product.category !== category)) {
          return false;
        }
        return [
          product.title,
          product.subtitle,
          product.description,
          product.category,
          product.sellerName,
          product.vendorDetails?.studioName,
          product.originCity,
          ...(product.tags ?? []),
          ...(product.occasions ?? []),
          ...(product.materials ?? []),
        ].filter(Boolean).join(' ')
          .toLowerCase()
          .includes(normalized);
      })
      .slice(0, 6);
  }, [category, products, query]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setSearchOpen(false);
    onSelectCategory(category);
    onNavigate('/');
    onSearchSubmit(query.trim(), category);
  };

  const selectCategory = (nextCategory: CatalogCategory) => {
    setCategory(nextCategory);
    onSelectCategory(nextCategory);
    onNavigate('/');
  };

  const activeAddress = selectedAddress ?? savedAddresses.find((address) => address.isDefault) ?? null;
  const addressName = activeAddress?.recipientName || profileName || 'Guest';
  const addressLabel = activeAddress
    ? activeAddress.label === 'Other' ? activeAddress.customLabel || 'Other' : activeAddress.label
    : city || 'Choose a location';
  const addressPin = activeAddress?.pincode || pincode;
  const addressDetails = activeAddress
    ? `${addressLabel} · ${activeAddress.city}`
    : addressLabel;
  return (
    <header className="sticky top-0 z-30 border-b border-[#E5DEF0] bg-white/95 text-[#211B2E] shadow-sm backdrop-blur dark:border-[#2E2642] dark:bg-[#151022]/95 dark:text-[#F5F1FC]">
      <div className="mx-auto flex max-w-[1500px] items-center gap-2 px-3 py-2 sm:gap-3 sm:px-5 lg:px-7">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="shrink-0 whitespace-nowrap font-display text-xl font-semibold tracking-tight sm:text-2xl"
          aria-label="Handicraft home"
        >
          Handicraft
        </button>

        <button
          type="button"
          onClick={onOpenAddressManager}
          className="hidden max-w-[15rem] shrink-0 rounded-xl border border-[#E5DEF0] bg-[#FBF9FD] px-3 py-2 text-left hover:border-[#5E43A6] sm:block dark:border-[#32294A] dark:bg-[#1E182E]"
          aria-label={`Deliver to ${addressName}, ${addressLabel}, PIN ${addressPin}. Change address`}
        >
          <span className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-[#5A5268] dark:text-[#BFB5D4]">
            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-[#5E43A6] dark:text-[#B89FF6]" /> Deliver to</span>
            <span className="inline-flex items-center gap-1 text-[#5E43A6] dark:text-[#C4AEFA]">Change <ChevronDown className="h-3.5 w-3.5" /></span>
          </span>
          <span className="mt-0.5 block truncate text-sm font-semibold">{addressName}</span>
          <span className="block truncate text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">{addressDetails} · PIN {addressPin || 'Enter PIN'}</span>
        </button>

        <form onSubmit={submitSearch} className="relative flex min-w-0 flex-1 max-w-2xl">
          <label htmlFor="global-search-category" className="sr-only">Search category</label>
          <select
            id="global-search-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as CatalogCategory)}
            className="hidden max-w-36 rounded-l-lg border border-r-0 border-[#E5DEF0] bg-[#F3EFFA] px-2 text-xs text-[#211B2E] md:block dark:border-[#32294A] dark:bg-[#241D35] dark:text-[#F5F1FC]"
          >
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
          <label htmlFor="global-product-search" className="sr-only">Search handcrafted gifts</label>
          <input
            id="global-product-search"
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
            placeholder={'Try "lavender candle"'}
            className="min-w-0 flex-1 rounded-l-lg border border-[#E5DEF0] bg-white px-3 py-2 text-sm outline-none placeholder:text-[#8E859E] focus:border-[#5E43A6] md:rounded-l-none dark:border-[#32294A] dark:bg-[#1E182E] dark:text-[#F5F1FC]"
          />
          <button
            type="submit"
            className="rounded-r-lg bg-[#5E43A6] px-3 text-white hover:bg-[#4B338C]"
            aria-label="Search"
          >
            <Search className="h-4 w-4" />
          </button>
          {searchOpen && suggestions.length > 0 && (
            <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[min(70vh,28rem)] overflow-y-auto rounded-xl border border-[#E5DEF0] bg-white p-1 shadow-xl dark:border-[#3A3054] dark:bg-[#1A1527]">
              {suggestions.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setSearchOpen(false);
                      onNavigate(`/product/${encodeURIComponent(product.slug)}`);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242]"
                  >
                    <img
                      src={product.imageUrl}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-md object-cover"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{product.title}</span>
                      <span className="block truncate text-xs text-[#5A5268] dark:text-[#BFB5D4]">{product.category}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold">{formatInr(product.variants[0]?.priceInr ?? 0)}</span>
                      <span className="text-[10px] text-[#5E43A6] dark:text-[#C4AEFA]">
                        {product.fulfillmentType === 'READY_TO_SHIP' ? 'Ready to Ship' : 'Made to Order'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>

        <nav className="shrink-0 items-center" aria-label="Account and orders">
          <button
            type="button"
            onClick={() => isAuthenticated ? onNavigate('/orders') : onOpenAuth()}
            aria-label={isAuthenticated ? 'Orders' : 'Sign In'}
            aria-current={activeRoute === 'workspace' ? 'page' : undefined}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-2 text-xs font-semibold hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242] sm:gap-1.5 sm:px-2.5"
          >
            <UserCircle2 className="h-4 w-4" />
            <span className="hidden md:inline">{isAuthenticated ? 'Orders' : 'Sign In'}</span>
          </button>
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenWishlist}
            aria-label={`Open wishlist (${wishlistCount} items)`}
            className="relative inline-flex items-center gap-1.5 rounded-lg border border-[#E5DEF0] px-2 py-2 text-rose-600 hover:bg-[#F3EFFA] dark:border-[#32294A] dark:text-rose-400 dark:hover:bg-[#2B2242]"
          >
            <Heart className="h-4 w-4" fill={wishlistCount ? 'currentColor' : 'none'} />
            <span className="hidden text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC] md:inline">Wishlist</span>
            {wishlistCount > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#5E43A6] px-1 text-center text-[9px] leading-4 text-white">{wishlistCount}</span>}
          </button>
          <div
            className="relative"
            onMouseEnter={() => setCartPreviewOpen(true)}
            onMouseLeave={() => setCartPreviewOpen(false)}
            onFocus={() => setCartPreviewOpen(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setCartPreviewOpen(false);
            }}
          >
            <button
              type="button"
              onClick={() => onNavigate('/cart')}
              aria-label={`Open cart (${cartCount} items)`}
              aria-expanded={cartPreviewOpen}
              className="inline-flex items-center gap-1 rounded-lg bg-[#5E43A6] px-2.5 py-2 text-xs font-semibold text-white hover:bg-[#4B338C] sm:px-3"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="hidden sm:inline">Cart</span>
              <span className="tabular-nums">{cartCount}</span>
              <span className="hidden border-l border-white/30 pl-1.5 tabular-nums md:inline">· {formatInr(cartSubtotalInr)}</span>
            </button>
            {cartPreviewOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-[#E5DEF0] bg-white p-3 text-[#211B2E] shadow-xl dark:border-[#32294A] dark:bg-[#1A1527] dark:text-[#F5F1FC]" role="region" aria-label="Cart preview">
                {cartItems.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#5A5268] dark:text-[#BFB5D4]">Your cart is empty.</p>
                ) : (
                  <>
                    <ul className="max-h-56 space-y-2 overflow-y-auto">
                      {cartItems.slice(0, 5).map((item) => (
                        <li key={item.compositeKey} className="flex items-center gap-2 text-xs">
                          <img src={item.imageUrl} alt="" className="h-10 w-10 rounded object-cover" />
                          <span className="min-w-0 flex-1 truncate">{item.title} ×{item.quantity}</span>
                          <span className="shrink-0">{formatInr(item.unitPriceInr * item.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 border-t border-[#E5DEF0] pt-3 text-xs dark:border-[#32294A]">
                      <p className="flex justify-between font-semibold"><span>Subtotal</span><span>{formatInr(cartSubtotalInr)}</span></p>
                      <p className="mt-1 text-[#5A5268] dark:text-[#BFB5D4]">
                        {cartSubtotalInr >= freeShippingThresholdInr
                          ? 'Free shipping unlocked'
                          : `${formatInr(freeShippingThresholdInr - cartSubtotalInr)} until free shipping`}
                      </p>
                    </div>
                    <button type="button" onClick={() => onNavigate('/cart')} className="mt-3 w-full rounded-lg bg-[#5E43A6] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4B338C]">View Cart</button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-[1500px] items-center gap-1 overflow-x-auto px-3 pb-2 sm:px-5 lg:px-7">
        {[
          { label: 'All Gifts', category: 'All' as const },
          { label: 'Bouquets', category: 'Bouquets' as const },
          { label: 'Crochet', category: 'Crochet' as const },
          { label: 'Ceramics & Candles', category: 'Ceramics & Candles' as const },
          { label: 'Hampers', category: 'Hampers' as const },
          { label: 'Keepsakes', category: 'Keepsakes' as const },
        ].map((item) => {
          const isActive = activeRoute === 'boutique' && selectedCategory === item.category;
          return (
          <button key={item.label} type="button" onClick={() => selectCategory(item.category)} aria-current={isActive ? 'page' : undefined} className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-semibold ${isActive ? 'bg-[#5E43A6] text-white' : 'hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242]'}`}>
            {item.label}
          </button>
        )})}
        {[
          { label: '3D Gift Box', path: '/studio', route: 'studio' },
          { label: 'Artisan Map', path: '/map', route: 'maps' },
          { label: 'Bulk Gifts', path: '/corporate', route: 'corporate' },
        ].map((item) => (
          <button key={item.path} type="button" onClick={() => onNavigate(item.path)} aria-current={activeRoute === item.route ? 'page' : undefined} className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-semibold ${activeRoute === item.route ? 'bg-[#5E43A6] text-white' : 'hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242]'}`}>{item.label}</button>
        ))}
        <NotificationCenter
          products={products}
          saturdayOffer={saturdayOffer}
          onInspectProductSlug={(slug) => onNavigate(`/product/${encodeURIComponent(slug)}`)}
          onOpenOffers={() => onNavigate('/offers')}
        />
        <button type="button" onClick={() => onNavigate('/offers')} aria-current={activeRoute === 'offer' ? 'page' : undefined} className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-[#5E43A6] shadow-sm hover:bg-amber-100 dark:border-amber-700 dark:bg-[#32271D] dark:text-amber-200 dark:hover:bg-[#453520]">🎁 Saturday 15% Auto-Off</button>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E5DEF0] px-2.5 py-1.5 text-xs font-medium hover:bg-[#F3EFFA] dark:border-[#32294A] dark:hover:bg-[#2B2242]"
        >
          {darkMode ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-[#5E43A6]" />}
          <span>Theme</span>
        </button>
        <button type="button" onClick={onOpenAddressManager} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium sm:hidden">
          <MapPin className="h-3.5 w-3.5 text-[#5E43A6]" /> Deliver to {addressName} · {addressDetails} · {addressPin || 'PIN'}
        </button>
      </div>
    </header>
  );
}
