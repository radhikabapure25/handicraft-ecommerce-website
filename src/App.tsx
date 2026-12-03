import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Moon, ShoppingBag, Sun, UserCircle2, X } from "lucide-react";
import { INITIAL_CATALOG } from "./domain/catalog";
import { computeCompositeCartKey, formatInr } from "./domain/commerce";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { BoutiqueStorefront } from "./components/BoutiqueStorefront";
import { CartDrawer } from "./components/CartDrawer";
import { CartPage } from "./components/CartPage";
import { CheckoutPage } from "./components/CheckoutPage";
import { ProductDetailPage } from "./components/ProductDetailPage";
import { StoreHeader } from "./components/StoreHeader";
import { GeminiConciergeDrawer } from "./components/GeminiConciergeDrawer";
import { AuthModal } from "./components/AuthModal";
import { NotificationCenter } from "./components/NotificationCenter";
import { ScrollProgressThread } from "./components/HandDrawnArt";
import { WishlistDrawer } from "./components/WishlistDrawer";
import { AddressManagerModal } from "./components/AddressManagerModal";
import { evaluateSaturdayOffer } from "./domain/saturdayOffers";
import { apiFetch } from "./lib/supabaseApi";
import { supabase } from "./lib/supabase";
import type {
  CartLineItem,
  PinCodeServiceability,
  Product,
  ProductCategory,
  SavedAddress,
  OrderRecord,
} from "./domain/types";

const GiftBox3DStudio = lazy(() =>
  import("./components/GiftBox3DStudio").then((module) => ({
    default: module.GiftBox3DStudio,
  })),
);
const OfferLandingPage = lazy(() =>
  import("./components/OfferLandingPage").then((module) => ({
    default: module.OfferLandingPage,
  })),
);
const CorporateGiftingPage = lazy(() =>
  import("./components/CorporateGiftingPage").then((module) => ({
    default: module.CorporateGiftingPage,
  })),
);
const ArtisanMapView = lazy(() =>
  import("./components/ArtisanMapView").then((module) => ({
    default: module.ArtisanMapView,
  })),
);
const MultiRoleWorkspace = lazy(() =>
  import("./components/MultiRoleWorkspace").then((module) => ({
    default: module.MultiRoleWorkspace,
  })),
);
const BlogPage = lazy(() =>
  import("./components/BlogPage").then((module) => ({
    default: module.BlogPage,
  })),
);
const DocumentationPage = lazy(() =>
  import("./components/DocumentationPage").then((module) => ({
    default: module.DocumentationPage,
  })),
);

type ActiveRoute =
  | "boutique"
  | "studio"
  | "offer"
  | "blog"
  | "docs"
  | "corporate"
  | "maps"
  | "workspace"
  | "pdp"
  | "cart"
  | "checkout";

type CatalogCategory = 'All' | ProductCategory;

function routeFromPath(pathname: string): { route: ActiveRoute; slug?: string } {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { route: 'boutique' };
  if (path.startsWith('/product/')) {
    try {
      return { route: 'pdp', slug: decodeURIComponent(path.slice('/product/'.length)) };
    } catch {
      return { route: 'boutique' };
    }
  }
  const routes: Record<string, ActiveRoute> = {
    '/cart': 'cart',
    '/checkout': 'checkout',
    '/orders': 'workspace',
    '/studio': 'studio',
    '/offers': 'offer',
    '/journal': 'blog',
    '/corporate': 'corporate',
    '/map': 'maps',
    '/docs': 'docs',
  };
  return routes[path] ? { route: routes[path] } : { route: 'boutique' };
}

const ROUTE_PATHS: Record<Exclude<ActiveRoute, 'pdp'>, string> = {
  boutique: '/',
  cart: '/cart',
  checkout: '/checkout',
  workspace: '/orders',
  studio: '/studio',
  offer: '/offers',
  blog: '/journal',
  corporate: '/corporate',
  maps: '/map',
  docs: '/docs',
};

function addressFromRow(value: unknown): SavedAddress {
  const row = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    id: String(row.id ?? ""),
    userId: String(row.user_id ?? ""),
    label: row.label === "Work" || row.label === "Other" ? row.label : "Home",
    customLabel: typeof row.custom_label === "string" ? row.custom_label : undefined,
    recipientName: String(row.recipient_name ?? ""),
    phone: String(row.phone ?? ""),
    flatHouse: String(row.flat_house ?? ""),
    areaStreet: String(row.area_street ?? ""),
    landmark: typeof row.landmark === "string" ? row.landmark : undefined,
    city: String(row.city ?? ""),
    state: String(row.state ?? ""),
    pincode: String(row.pincode ?? ""),
    latitude: typeof row.latitude === "number" ? row.latitude : undefined,
    longitude: typeof row.longitude === "number" ? row.longitude : undefined,
    isDefault: Boolean(row.is_default),
    createdAt: typeof row.created_at === "string" ? row.created_at : undefined,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

function addressToRow(address: SavedAddress, userId: string) {
  return {
    id: address.id,
    user_id: userId,
    label: address.label,
    custom_label: address.customLabel ?? null,
    recipient_name: address.recipientName,
    phone: address.phone,
    flat_house: address.flatHouse,
    area_street: address.areaStreet,
    landmark: address.landmark ?? null,
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    latitude: address.latitude ?? null,
    longitude: address.longitude ?? null,
    is_default: address.isDefault,
  };
}

function HandicraftAppShell() {
  const {
    user,
    credentialUser,
    isAuthenticated,
    authReady,
    profile,
    setActiveWorkspaceRole,
    sellerProducts,
    storePolicy,
    openAuthModal,
  } = useAuth();
  const [initialLocation] = useState(() => routeFromPath(window.location.pathname));
  const [route, setRouteState] = useState<ActiveRoute>(initialLocation.route);
  const [routeSlug, setRouteSlug] = useState<string | null>(initialLocation.slug ?? null);
  const [checkoutComplete, setCheckoutComplete] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<CatalogCategory>('All');
  const [catalogStudio, setCatalogStudio] = useState<string | null>(null);
  const [catalogSearchRevision, setCatalogSearchRevision] = useState(0);
  const roles = profile?.roles ?? [];

  const applyLocation = useCallback((pathname: string) => {
    const resolved = routeFromPath(pathname);
    setRouteState(resolved.route);
    setRouteSlug(resolved.slug ?? null);
    if (resolved.route !== 'checkout') setCheckoutComplete(false);
    if (resolved.route === 'workspace' && roles.includes('CUSTOMER')) {
      setActiveWorkspaceRole('CUSTOMER');
    }
    if (resolved.route === 'boutique' && pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
  }, [roles, setActiveWorkspaceRole]);

  const navigateToPath = useCallback((path: string, replace = false) => {
    if (replace) window.history.replaceState(null, '', path);
    else if (window.location.pathname !== path) window.history.pushState(null, '', path);
    applyLocation(path);
  }, [applyLocation]);

  const navigateToRoute = useCallback((nextRoute: Exclude<ActiveRoute, 'pdp'>) => {
    navigateToPath(ROUTE_PATHS[nextRoute]);
  }, [navigateToPath]);
  const setRoute = (nextRoute: Exclude<ActiveRoute, 'pdp'>) => {
    navigateToRoute(nextRoute);
  };

  useEffect(() => {
    const onPopState = () => applyLocation(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [applyLocation]);

  useEffect(() => {
    applyLocation(window.location.pathname);
  }, [applyLocation]);

  // Always land at the top of the page when switching routes
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [route, routeSlug]);

  // Dark mode state persisted in localStorage (vignette removed per user request)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("handicraft_dark_mode") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      window.localStorage.setItem("handicraft_dark_mode", String(darkMode));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, [darkMode]);

  // Listen for Google Maps Platform Case A demo quota events across the app
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () =>
      window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
  }, []);

  const [pincode, setPincode] = useState("560001");
  const [pinInfo, setPinInfo] = useState<PinCodeServiceability | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[]>(() => {
    try {
      const saved = window.localStorage.getItem("handicraft_addresses_v1");
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? (parsed as SavedAddress[]) : [];
    } catch {
      return [];
    }
  });
  const addressesRef = useRef(addresses);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem("handicraft_selected_address_v1");
    } catch {
      return null;
    }
  });
  const [addressManagerOpen, setAddressManagerOpen] = useState(false);
  const [addressSyncError, setAddressSyncError] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem('handicraft_recently_viewed_v1');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string').slice(0, 6)
        : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem("handicraft_wishlist_v1");
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      return [];
    }
  });
  const wishlistIdsRef = useRef(wishlistIds);
  useEffect(() => {
    wishlistIdsRef.current = wishlistIds;
  }, [wishlistIds]);

  useEffect(() => {
    addressesRef.current = addresses;
    try {
      window.localStorage.setItem("handicraft_addresses_v1", JSON.stringify(addresses));
    } catch {
      setAddressSyncError("Address changes could not be saved to this browser.");
    }
  }, [addresses]);

  useEffect(() => {
    try {
      if (selectedAddressId) {
        window.localStorage.setItem("handicraft_selected_address_v1", selectedAddressId);
      } else {
        window.localStorage.removeItem("handicraft_selected_address_v1");
      }
    } catch {
      setAddressSyncError("Your selected delivery address could not be saved to this browser.");
    }
  }, [selectedAddressId]);

  useEffect(() => {
    if (!authReady) return;
    if (!isAuthenticated) {
      const guestAddresses = addressesRef.current.filter((address) => !address.userId);
      addressesRef.current = guestAddresses;
      setAddresses(guestAddresses);
      if (!guestAddresses.some((address) => address.id === selectedAddressId)) {
        setSelectedAddressId(guestAddresses.find((address) => address.isDefault)?.id ?? null);
      }
      return;
    }

    const uid = profile?.uid;
    const client = supabase;
    if (!uid || !client) return;
    let active = true;
    void (async () => {
      try {
        const { data, error } = await client
          .from("user_addresses")
          .select("*")
          .eq("user_id", uid)
          .order("is_default", { ascending: false })
          .order("created_at", { ascending: false });
        if (error) throw error;

        const remoteAddresses = (data ?? []).map(addressFromRow);
        const localAddresses = addressesRef.current.filter(
          (address) => !address.userId || address.userId === uid,
        );
        const guestAddresses = localAddresses.filter((address) => !address.userId);
        if (guestAddresses.length > 0) {
          const { error: insertError } = await client
            .from("user_addresses")
            .upsert(guestAddresses.map((address) => addressToRow(address, uid)));
          if (insertError) throw insertError;
        }
        const mergedById = new Map(
          [...remoteAddresses, ...localAddresses.map((address) => ({ ...address, userId: uid }))].map(
            (address) => [address.id, address],
          ),
        );
        const merged = [...mergedById.values()];
        if (!active) return;
        addressesRef.current = merged;
        setAddresses(merged);
        const nextSelected =
          merged.find((address) => address.id === selectedAddressId)?.id ??
          merged.find((address) => address.isDefault)?.id ??
          merged[0]?.id ??
          null;
        setSelectedAddressId(nextSelected);
        setAddressSyncError(null);
      } catch (error) {
        if (active) {
          setAddressSyncError(
            error instanceof Error ? error.message : "Saved addresses could not be synchronized.",
          );
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [authReady, isAuthenticated, profile?.uid]);

  const selectedAddress =
    addresses.find((address) => address.id === selectedAddressId) ?? null;

  const saveAddress = async (address: SavedAddress) => {
    const uid = profile?.uid;
    const client = supabase;
    const ownedAddress = { ...address, userId: isAuthenticated && uid ? uid : undefined };
    const next = [
      ...addressesRef.current.filter((saved) => saved.id !== address.id),
      ownedAddress,
    ].map((saved) =>
      ownedAddress.isDefault ? { ...saved, isDefault: saved.id === ownedAddress.id } : saved,
    );
    if (isAuthenticated) {
      if (!uid || !client) throw new Error("Your address could not be saved because your session is unavailable.");
      if (ownedAddress.isDefault) {
        const { error: clearError } = await client
          .from("user_addresses")
          .update({ is_default: false })
          .eq("user_id", uid);
        if (clearError) throw clearError;
      }
      const { error } = await client
        .from("user_addresses")
        .upsert(addressToRow(ownedAddress, uid));
      if (error) throw error;
    }
    addressesRef.current = next;
    setAddresses(next);
    setAddressSyncError(null);
  };

  const deleteAddress = async (addressId: string) => {
    const client = supabase;
    const uid = profile?.uid;
    const target = addressesRef.current.find((address) => address.id === addressId);
    if (!target) return;
    if (target.userId && isAuthenticated) {
      if (!client || !uid) throw new Error("Your session is unavailable. Try again.");
      const { error } = await client
        .from("user_addresses")
        .delete()
        .eq("id", addressId)
        .eq("user_id", uid);
      if (error) throw error;
    }
    const next = addressesRef.current.filter((address) => address.id !== addressId);
    addressesRef.current = next;
    setAddresses(next);
    if (selectedAddressId === addressId) {
      setSelectedAddressId(next.find((address) => address.isDefault)?.id ?? null);
    }
  };

  const setDefaultAddress = async (addressId: string) => {
    const uid = profile?.uid;
    const client = supabase;
    const target = addressesRef.current.find((address) => address.id === addressId);
    if (!target) return;
    if (target.userId && isAuthenticated) {
      if (!client || !uid) throw new Error("Your session is unavailable. Try again.");
      const { error: clearError } = await client
        .from("user_addresses")
        .update({ is_default: false })
        .eq("user_id", uid);
      if (clearError) throw clearError;
      const { error } = await client
        .from("user_addresses")
        .update({ is_default: true })
        .eq("user_id", uid)
        .eq("id", addressId);
      if (error) throw error;
    }
    const next = addressesRef.current.map((address) => ({
      ...address,
      isDefault: address.id === addressId,
    }));
    addressesRef.current = next;
    setAddresses(next);
  };

  const selectAddress = async (address: SavedAddress) => {
    setSelectedAddressId(address.id);
    setPincode(address.pincode);
    setPinInfo(null);
    setAddressSyncError(null);
    try {
      const response = await apiFetch(
        `/api/logistics/serviceability?pincode=${encodeURIComponent(address.pincode)}&weightGrams=500`,
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Delivery serviceability is unavailable.");
      setPinInfo(result as PinCodeServiceability);
    } catch (error) {
      setAddressSyncError(
        error instanceof Error
          ? `Address selected. ${error.message}`
          : "Address selected, but delivery serviceability could not be refreshed.",
      );
    }
  };
  const [conciergeOpen, setConciergeOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartLineItem[]>(() => {
    try {
      const saved = window.localStorage.getItem("handicraft_cart_v1");
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed)
        ? (parsed as CartLineItem[]).map((item) => ({
            ...item,
            customizationPayload: {
              ...item.customizationPayload,
              uploadedPhotoDataUrl: undefined,
              photoMagicVerified: undefined,
            },
          }))
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const compact = cartItems.map((item) => ({
        ...item,
        customizationPayload: {
          ...item.customizationPayload,
          uploadedPhotoDataUrl: undefined,
          photoMagicVerified: undefined,
        },
      }));
      window.localStorage.setItem(
        "handicraft_cart_v1",
        JSON.stringify(compact),
      );
    } catch {
      // Ignore storage quota errors in restricted contexts
    }
  }, [cartItems]);

  const [previewSaturday, setPreviewSaturday] = useState(false);
  const [clockTick, setClockTick] = useState(() => Date.now());

  // Tick every 30s to keep IST Saturday offer countdown fresh without unnecessary renders
  useEffect(() => {
    const id = window.setInterval(() => setClockTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const saturdayOffer = useMemo(
    () => evaluateSaturdayOffer(new Date(clockTick), previewSaturday),
    [clockTick, previewSaturday],
  );

  const handleOpenProductBySlug = (slug: string) => {
    const match = allProducts.find((p) => p.slug === slug);
    if (!match) {
      navigateToPath('/', true);
      return;
    }
    setSelectedProduct(match);
    navigateToPath(`/product/${encodeURIComponent(match.slug)}`);
  };

  // Combine the curated catalog with seller products loaded from Supabase
  const allProducts = useMemo(() => {
    const existingIds = new Set(INITIAL_CATALOG.map((p) => p.id));
    const merged = [...INITIAL_CATALOG];
    for (const sp of sellerProducts) {
      if (!existingIds.has(sp.id)) merged.unshift(sp);
    }
    return merged;
  }, [sellerProducts]);

  const recentlyViewedProducts = useMemo(
    () => recentlyViewedIds
      .map((id) => allProducts.find((product) => product.id === id))
      .filter((product): product is Product => Boolean(product)),
    [allProducts, recentlyViewedIds],
  );

  useEffect(() => {
    if (route !== 'pdp' || !routeSlug) return;
    const viewedProduct = allProducts.find((product) => product.slug === routeSlug);
    if (!viewedProduct) return;

    setRecentlyViewedIds((current) => {
      const next = [viewedProduct.id, ...current.filter((id) => id !== viewedProduct.id)].slice(0, 6);
      try {
        window.localStorage.setItem('handicraft_recently_viewed_v1', JSON.stringify(next));
      } catch {
        // Keep recently viewed products available for the current session.
      }
      return next;
    });
  }, [allProducts, route, routeSlug]);

  useEffect(() => {
    if (route !== 'pdp' || !routeSlug) return;
    const match = allProducts.find((product) => product.slug === routeSlug);
    if (match) {
      setSelectedProduct(match);
      return;
    }
    if (authReady) navigateToPath('/', true);
  }, [allProducts, authReady, route, routeSlug]);

  useEffect(() => {
    if (route === 'workspace' && roles.includes('CUSTOMER')) {
      setActiveWorkspaceRole('CUSTOMER');
    }
  }, [route, roles, setActiveWorkspaceRole]);

  useEffect(() => {
    if (route === 'checkout' && cartItems.length === 0 && !checkoutComplete) {
      navigateToRoute('cart');
    }
  }, [cartItems.length, checkoutComplete, navigateToRoute, route]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "handicraft_wishlist_v1",
        JSON.stringify(wishlistIds),
      );
    } catch {
      // Ignore storage quota errors in restricted contexts
    }
  }, [wishlistIds]);

  useEffect(() => {
    const uid = profile?.uid;
    const client = supabase;
    if (!isAuthenticated || !uid || !client) return;

    let active = true;
    const mergeWishlist = async () => {
      try {
        const { data, error } = await client
          .from("wishlists")
          .select("product_id")
          .eq("user_id", uid);
        if (error) return;

        const remoteIds = (data ?? [])
          .map((row) => String(row.product_id))
          .filter(Boolean);
        const localIds = wishlistIdsRef.current;
        const mergedIds = Array.from(new Set([...localIds, ...remoteIds]));
        const missingRemoteIds = localIds.filter(
          (productId) => !remoteIds.includes(productId),
        );

        if (missingRemoteIds.length > 0) {
          await client.from("wishlists").insert(
            missingRemoteIds.map((productId) => ({
              user_id: uid,
              product_id: productId,
            })),
          );
        }
        if (active) setWishlistIds(mergedIds);
      } catch {
        // Keep the local wishlist usable if Supabase is temporarily unavailable
      }
    };

    void mergeWishlist();
    return () => {
      active = false;
    };
  }, [isAuthenticated, profile?.uid]);

  const handleToggleWishlist = (productId: string) => {
    const uid = profile?.uid;
    const client = supabase;
    const removing = wishlistIdsRef.current.includes(productId);
    setWishlistIds((prev) => {
      const next = removing
        ? prev.filter((id) => id !== productId)
        : Array.from(new Set([...prev, productId]));
      wishlistIdsRef.current = next;
      return next;
    });

    if (!isAuthenticated || !uid || !client) return;
    void (async () => {
      if (removing) {
        await client
          .from("wishlists")
          .delete()
          .eq("user_id", uid)
          .eq("product_id", productId);
      } else {
        await client.from("wishlists").upsert(
          { user_id: uid, product_id: productId },
          { onConflict: "user_id,product_id" },
        );
      }
    })();
  };

  // Pre-fetch default Bengaluru pin code ETA on initial load
  useEffect(() => {
    apiFetch("/api/logistics/serviceability?pincode=560001&weightGrams=500")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.serviceable) setPinInfo(data as PinCodeServiceability);
      })
      .catch(() => {
        // User can manually check any pin code
      });
  }, []);

  const totalBagCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems],
  );

  const upsertCartItems = (incoming: CartLineItem[], openDrawer = true) => {
    setCartItems((prev) => {
      const next = [...prev];
      for (const item of incoming) {
        const idx = next.findIndex((x) => x.compositeKey === item.compositeKey);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            quantity: next[idx].quantity + item.quantity,
          };
        } else {
          next.push(item);
        }
      }
      return next;
    });
    if (openDrawer) setCartOpen(true);
  };

  const addItemsForBuyNow = (item: CartLineItem) => {
    upsertCartItems([item], false);
    navigateToRoute('checkout');
  };

  const handleBuyAgain = (order: OrderRecord) => {
    if (!order.items?.length) return;
    upsertCartItems(order.items, false);
    navigateToRoute('cart');
  };

  const handleQuickAdd = (product: Product) => {
    if (product.stockCount <= 0) return;
    const variant = product.variants[0];
    if (!variant || variant.stockQty <= 0) return;
    const compositeKey = computeCompositeCartKey(
      product.id,
      variant.id,
      {},
      null,
    );
    upsertCartItems([
      {
        compositeKey,
        productId: product.id,
        variantId: variant.id,
        variantLabel: variant.label,
        title: product.title,
        imageUrl: product.imageUrl,
        sellerId: product.sellerId,
        sellerName: product.sellerName,
        unitPriceInr: variant.priceInr,
        weightGrams: variant.weightGrams,
        quantity: 1,
        giftWrapIncluded: true,
        fulfillmentType: product.fulfillmentType,
        craftingLeadDays: product.craftingLeadDays,
        isCustomizable: product.isCustomizable,
        giftBoxGroupId: null,
        customizationPayload: {},
      },
    ]);
  };

  const handleUpdateQty = (compositeKey: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.compositeKey === compositeKey
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const handleRemoveItem = (compositeKey: string) => {
    setCartItems((prev) =>
      prev.filter((item) => item.compositeKey !== compositeKey),
    );
  };

  const handleUpdateGiftMessage = (compositeKey: string, giftMessage: string) => {
    setCartItems((current) => current.map((item) =>
      item.compositeKey === compositeKey ? { ...item, giftMessage } : item,
    ));
  };

  const handleToggleGiftWrap = (compositeKey: string, giftWrapIncluded: boolean) => {
    setCartItems((current) => current.map((item) =>
      item.compositeKey === compositeKey ? { ...item, giftWrapIncluded } : item,
    ));
  };

  const handleNotifyMe = (productId: string) => {
    const saved = window.localStorage.getItem('handicraft_stock_alerts_v1');
    let ids: string[] = [];
    if (saved) {
      try {
        const parsed: unknown = JSON.parse(saved);
        ids = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
      } catch {
        ids = [];
      }
    }
    window.localStorage.setItem('handicraft_stock_alerts_v1', JSON.stringify(Array.from(new Set([...ids, productId]))));
  };

  const cartSummary = useMemo(() => {
    if (cartItems.length === 0) return "Cart is empty.";
    return cartItems
      .map((i) => `${i.title} x${i.quantity} (₹${i.unitPriceInr})`)
      .join(", ");
  }, [cartItems]);

  const bouquetProduct =
    allProducts.find((p) => p.slug === "satin-rose-bouquet") ?? allProducts[0];
  const wishlistProducts = useMemo(
    () => allProducts.filter((product) => wishlistIds.includes(product.id)),
    [allProducts, wishlistIds],
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF9FD] dark:bg-[#100D18] text-[#211B2E] dark:text-[#F5F1FC] transition-colors duration-300">
      {/* Hair-thin scroll progress ribbon */}
      <ScrollProgressThread />

      {/* Google Maps Platform Case A Demo Quota Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{" "}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{" "}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Slim Dismissible Announcement Bar (<= 36px) */}
      {!bannerDismissed && (
        <div className="bg-[#211B2E] dark:bg-[#181226] text-white text-xs px-4 sm:px-6 h-9 flex items-center justify-between gap-3 border-b border-white/10">
          <button
            type="button"
            onClick={() => setRoute("offer")}
            className="truncate text-left hover:underline cursor-pointer"
          >
            {saturdayOffer.isSaturdayLive
              ? `Saturday Offer LIVE: Automatic 15% OFF (${saturdayOffer.activeOffer.promoCode}) · Free shipping above ₹1,499`
              : `Free shipping across India above ₹1,499 · Automated Saturday 15% OFF (${saturdayOffer.countdown.label})`}
          </button>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement bar"
            className="text-white/70 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <StoreHeader
        products={allProducts}
        profileName={profile?.displayName || user?.displayName || credentialUser?.displayName}
        isAuthenticated={isAuthenticated}
        selectedAddress={selectedAddress}
        savedAddresses={addresses}
        pincode={pincode}
        city={pinInfo?.city}
        wishlistCount={wishlistIds.length}
        cartCount={totalBagCount}
        cartItems={cartItems}
        cartSubtotalInr={cartItems.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0)}
        freeShippingThresholdInr={storePolicy.freeShippingThresholdInr}
        selectedCategory={catalogCategory}
        activeRoute={route}
        darkMode={darkMode}
        saturdayOffer={saturdayOffer}
        onNavigate={navigateToPath}
        onSelectCategory={(category) => {
          setCatalogCategory(category);
          setCatalogStudio(null);
        }}
        onSearchSubmit={(query, category) => {
          setCatalogSearch(query);
          setCatalogCategory(category);
          setCatalogStudio(null);
          setCatalogSearchRevision((revision) => revision + 1);
        }}
        onOpenAddressManager={() => setAddressManagerOpen(true)}
        onOpenAuth={openAuthModal}
        onOpenWishlist={() => setWishlistOpen(true)}
        onToggleTheme={() => setDarkMode((value) => !value)}
      />

      {/* Clean Single-Row 3-Zone Header (5 Shopper Links — Technical Docs in Footer & Admin) */}
      <header className="hidden">
        <div className="max-w-7xl mx-auto px-2 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setRoute("boutique");
            }}
            className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#211B2E] dark:text-[#F6F2FD] whitespace-nowrap shrink-0"
          >
            Handicraft
          </a>

          {/* Zone 2: 5 Concise Single-Line Shopper Nav Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-[#5A5268] dark:text-[#C7BDD9]"
          >
            {(
              [
                { id: "boutique", label: "Shop" },
                { id: "studio", label: "Gift Box 3D" },
                { id: "offer", label: "Offers" },
                { id: "blog", label: "Journal" },
                { id: "corporate", label: "Bulk Gifts" },
              ] as const
            ).map((nav) => (
              <button
                key={nav.id}
                type="button"
                onClick={() => setRoute(nav.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === nav.id
                    ? "border-[#5E43A6] dark:border-[#B89FF6] text-[#211B2E] dark:text-white"
                    : "border-transparent hover:text-[#211B2E] dark:hover:text-white"
                }`}
              >
                {nav.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Notifications + Dark Mode + Multi-Option Login + Bag */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAddressManagerOpen(true)}
              className="hidden sm:inline-flex max-w-48 items-center gap-2 rounded-lg border border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#1E182E] px-2.5 py-2 text-left hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242]"
              aria-label="Choose delivery address"
            >
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#5E43A6] dark:text-[#C4AEFA]">
                Deliver to
              </span>
              <span className="truncate text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC]">
                {selectedAddress
                  ? `${selectedAddress.label === "Other" ? selectedAddress.customLabel || "Other" : selectedAddress.label} · ${selectedAddress.areaStreet || selectedAddress.pincode}`
                  : "Add address"}
              </span>
            </button>
            <NotificationCenter
              products={allProducts}
              saturdayOffer={saturdayOffer}
              onInspectProductSlug={handleOpenProductBySlug}
              onOpenOffers={() => setRoute("offer")}
            />
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={
                darkMode ? "Switch to light mode" : "Switch to dark mode"
              }
              title={darkMode ? "Light mode" : "Dark mode"}
              className="p-2 rounded-lg border border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#1E182E] text-[#211B2E] dark:text-[#F5F1FC] hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242] transition-colors cursor-pointer shrink-0"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4 text-[#5E43A6]" />
              )}
            </button>

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => setRoute("workspace")}
                aria-label="Open My Account and Orders"
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  route === "workspace"
                    ? "bg-[#F3EFFA] dark:bg-[#2B2242] border-[#5E43A6] dark:border-[#B89FF6] text-[#211B2E] dark:text-white"
                    : "bg-white dark:bg-[#1E182E] border-[#E5DEF0] dark:border-[#32294A] text-[#211B2E] dark:text-[#F5F1FC] hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242]"
                }`}
              >
                <UserCircle2 className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" />
                <span className="hidden lg:inline">
                  {profile?.displayName?.split(" ")[0] || "My Account"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                aria-label="Login with Google, Password, OTP, or GitHub"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#E5DEF0] dark:border-[#3A3054] bg-white dark:bg-[#1E182E] text-[#211B2E] dark:text-[#F5F1FC] hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserCircle2 className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" />
                <span className="hidden lg:inline">Sign In</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setWishlistOpen(true)}
              aria-label={`Open wishlist (${wishlistIds.length} items)`}
              className="relative inline-flex items-center justify-center p-2.5 rounded-lg border border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#1E182E] text-rose-600 dark:text-rose-400 hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242] transition-colors cursor-pointer shrink-0"
            >
              <Heart className="w-4 h-4" fill={wishlistIds.length > 0 ? "currentColor" : "none"} />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#5E43A6] text-white text-[9px] leading-4 text-center tabular-nums">
                  {wishlistIds.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Open shopping bag (${totalBagCount} items)`}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden lg:inline">Bag ({totalBagCount})</span>
              <span className="lg:hidden min-w-4 text-[10px] tabular-nums text-center">
                {totalBagCount}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Compact Nav Row */}
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium text-[#5A5268] dark:text-[#C7BDD9]"
        >
          {(
            [
              { id: "boutique", label: "Shop" },
              { id: "studio", label: "Gift Box 3D" },
              { id: "offer", label: "Offers" },
              { id: "blog", label: "Journal" },
              { id: "corporate", label: "Bulk Gifts" },
              { id: "maps", label: "Artisan Map" },
              { id: "workspace", label: "My Orders" },
            ] as const
          ).map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setRoute(nav.id)}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 ${
                route === nav.id
                  ? "border-[#5E43A6] dark:border-[#B89FF6] text-[#211B2E] dark:text-white"
                  : "border-transparent"
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Suspense
          fallback={
            <div
              className="grid min-h-[40vh] place-items-center px-6 text-sm text-[#5A5268] dark:text-[#BFB5D4]"
              role="status"
            >
              Loading page…
            </div>
          }
        >
        {route === "boutique" && (
          <BoutiqueStorefront
            products={allProducts}
            recentlyViewedProducts={recentlyViewedProducts}
            storePolicy={storePolicy}
            pincode={pincode}
            pinInfo={pinInfo}
            saturdayOffer={saturdayOffer}
            searchQuery={catalogSearch}
            selectedCategory={catalogCategory}
            selectedStudio={catalogStudio}
            searchRevision={catalogSearchRevision}
            onSearchQueryChange={setCatalogSearch}
            onSelectCategory={(category) => {
              setCatalogCategory(category);
              setCatalogStudio(null);
            }}
            onSelectStudio={setCatalogStudio}
            onPincodeChecked={(pin, info) => {
              setPincode(pin);
              setPinInfo(info);
            }}
            onSelectProduct={(product) => {
              setSelectedProduct(product);
              navigateToPath(`/product/${encodeURIComponent(product.slug)}`);
            }}
            onQuickAdd={handleQuickAdd}
            wishlistIds={wishlistIds}
            onToggleWishlist={handleToggleWishlist}
            onNotifyMe={handleNotifyMe}
            onOpenGiftBoxStudio={() => setRoute("studio")}
            onOpenOfferPage={() => setRoute("offer")}
            onOpenCorporatePage={() => setRoute("corporate")}
            onOpenArtisanMap={() => setRoute("maps")}
            onOpenConcierge={() => setConciergeOpen(true)}
          />
        )}

        {route === "studio" && (
          <GiftBox3DStudio
            products={allProducts}
            onAddGiftBoxToCart={(boxItems) => upsertCartItems(boxItems)}
          />
        )}

        {route === "offer" && (
          <OfferLandingPage
            bouquetProduct={bouquetProduct}
            saturdayOffer={saturdayOffer}
            previewSaturday={previewSaturday}
            onTogglePreviewSaturday={() => setPreviewSaturday((v) => !v)}
            onAddOfferToCart={(item) => upsertCartItems([item])}
            onBackToBoutique={() => setRoute("boutique")}
          />
        )}

        {route === "blog" && (
          <BlogPage
            onOpenProductBySlug={handleOpenProductBySlug}
            onOpenOffers={() => setRoute("offer")}
          />
        )}

        {route === "docs" && (
          <DocumentationPage
            onOpenWorkspace={() => setRoute("workspace")}
            onOpenBlog={() => setRoute("blog")}
            onOpenOffers={() => setRoute("offer")}
          />
        )}

        {route === "corporate" && <CorporateGiftingPage />}

        {route === "maps" && <ArtisanMapView />}

        {route === "pdp" && selectedProduct && (
          <ProductDetailPage
            product={selectedProduct}
            products={allProducts}
            recentlyViewedProducts={recentlyViewedProducts}
            pincode={pincode}
            pinInfo={pinInfo}
            saturdayOffer={saturdayOffer}
            storePolicy={storePolicy}
            wishlistIds={wishlistIds}
            onPincodeChecked={(pin, info) => {
              setPincode(pin);
              setPinInfo(info);
            }}
            onToggleWishlist={handleToggleWishlist}
            onBrowseStudio={(studioName) => {
              setCatalogStudio(studioName);
              setCatalogSearch('');
              navigateToRoute('boutique');
            }}
            onSelectRelatedProduct={(product) => {
              setSelectedProduct(product);
              navigateToPath(`/product/${encodeURIComponent(product.slug)}`);
            }}
            onAddToCart={(item) => upsertCartItems([item], false)}
            onBuyNow={addItemsForBuyNow}
            onNotifyMe={handleNotifyMe}
            onBackToShop={() => navigateToRoute('boutique')}
            onGoToCart={() => navigateToRoute('cart')}
          />
        )}

        {route === "cart" && (
          <CartPage
            items={cartItems}
            pincode={pincode}
            pinInfo={pinInfo}
            selectedAddress={selectedAddress}
            wishlistIds={wishlistIds}
            storePolicy={storePolicy}
            saturdayOffer={saturdayOffer}
            onNavigate={navigateToPath}
            onOpenProduct={(productId) => {
              const product = allProducts.find((item) => item.id === productId);
              navigateToPath(product ? `/product/${encodeURIComponent(product.slug)}` : '/');
            }}
            onOpenAddressManager={() => setAddressManagerOpen(true)}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onToggleWishlist={handleToggleWishlist}
            onUpdateGiftMessage={handleUpdateGiftMessage}
            onToggleGiftWrap={handleToggleGiftWrap}
          />
        )}

        {route === "checkout" && (
          <CheckoutPage
            items={cartItems}
            pincode={pincode}
            pinInfo={pinInfo}
            selectedAddress={selectedAddress}
            onOpenAddressManager={() => setAddressManagerOpen(true)}
            onSelectAddress={selectAddress}
            savedAddresses={addresses}
            onPincodeChecked={(pin, info) => {
              setPincode(pin);
              setPinInfo(info);
            }}
            onPincodeChange={(pin) => {
              setPincode(pin);
              setPinInfo(null);
            }}
            onClose={() => navigateToRoute('cart')}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onClearCart={() => setCartItems([])}
            onOpenWorkspace={() => navigateToRoute('workspace')}
            onContinueShopping={() => navigateToRoute('boutique')}
            saturdayOffer={saturdayOffer}
            onOrderConfirmed={() => setCheckoutComplete(true)}
          />
        )}

        {route === "workspace" && (
          <MultiRoleWorkspace
            catalogCount={allProducts.filter((p) => p.active).length}
            onOpenDocs={() => setRoute("docs")}
            addresses={addresses}
            selectedAddressId={selectedAddressId}
            onOpenAddressManager={() => setAddressManagerOpen(true)}
            onSetDefaultAddress={setDefaultAddress}
            onDeleteAddress={deleteAddress}
            onBuyAgain={handleBuyAgain}
          />
        )}
        </Suspense>
      </main>

      {cartItems.length > 0 && (route === 'boutique' || route === 'pdp') && (
        <button
          type="button"
          onClick={() => navigateToRoute('cart')}
          className="fixed bottom-4 left-4 right-20 z-40 flex min-h-11 items-center justify-between gap-3 rounded-xl bg-[#211B2E] px-4 py-3 text-left text-xs font-semibold text-white shadow-xl hover:bg-[#5E43A6] sm:right-24"
        >
          <span>{totalBagCount} items in bag • {formatInr(cartItems.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0))}</span>
          <span className="shrink-0">View Cart →</span>
        </button>
      )}

      {/* Quiet Editorial Footer (hidden on full-bleed 3D Studio route) */}
      {route !== "studio" && (
        <footer className="bg-white dark:bg-[#151022] border-t border-[#E5DEF0] dark:border-[#2E2642] pt-10 pb-20 sm:pb-12 px-6 transition-colors duration-300">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
            <div>
              <p className="font-display text-lg font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                Handicraft
              </p>
              <p className="mt-1">
                Made with love by Indian artists · GPay, PhonePe, Paytm, Cards
                &amp; Razorpay · Your photos stay private
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => setRoute("workspace")}
                className="hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] cursor-pointer"
              >
                My Orders &amp; Studio Account
              </button>
              <button
                type="button"
                onClick={() => setRoute("studio")}
                className="hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] cursor-pointer"
              >
                3D Gift Box Maker
              </button>
              <button
                type="button"
                onClick={() => setRoute("blog")}
                className="hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] cursor-pointer"
              >
                Journal (10 Posts)
              </button>
              <button
                type="button"
                onClick={() => setRoute("maps")}
                className="hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] cursor-pointer"
              >
                Artisan Map
              </button>
              <button
                type="button"
                onClick={() => setRoute("docs")}
                className="hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] cursor-pointer"
              >
                Technical Docs
              </button>
              <span>© {new Date().getFullYear()} Handicraft India</span>
            </div>
          </div>
        </footer>
      )}

      {/* Modals & Drawers */}
      <AuthModal />

      <CartDrawer
        open={cartOpen && route !== 'cart' && route !== 'checkout'}
        items={cartItems}
        pincode={pincode}
        pinInfo={pinInfo}
        selectedAddress={selectedAddress}
        onOpenAddressManager={() => setAddressManagerOpen(true)}
        onPincodeChecked={(pin, info) => {
          setPincode(pin);
          setPinInfo(info);
        }}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearCart={() => setCartItems([])}
        onOpenWorkspace={() => setRoute("workspace")}
        saturdayOffer={saturdayOffer}
      />

      <AddressManagerModal
        open={addressManagerOpen}
        addresses={addresses}
        selectedAddressId={selectedAddressId}
        syncError={addressSyncError}
        onClose={() => setAddressManagerOpen(false)}
        onSelectAddress={async (address) => {
          await selectAddress(address);
          setAddressManagerOpen(false);
        }}
        onSaveAddress={saveAddress}
        onDeleteAddress={deleteAddress}
        onSetDefaultAddress={setDefaultAddress}
      />

      <WishlistDrawer
        open={wishlistOpen}
        products={wishlistProducts}
        onClose={() => setWishlistOpen(false)}
        onToggleWishlist={handleToggleWishlist}
        onMoveToBag={handleQuickAdd}
      />

      <GeminiConciergeDrawer
        cartSummary={cartSummary}
        open={conciergeOpen}
        onOpenChange={setConciergeOpen}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <HandicraftAppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
