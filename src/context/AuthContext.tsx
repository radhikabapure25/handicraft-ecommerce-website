import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { DEFAULT_STORE_POLICY, INITIAL_CATALOG } from '../domain/catalog';
import { computeCompositeCartKey } from '../domain/commerce';
import { normalizeAuthIdentifier } from '../domain/paymentRails';
import type {
  CorporateQuoteRecord,
  CartLineItem,
  CustomizationPayload,
  OrderRecord,
  OrderDeliveryAddress,
  OrderStatus,
  Product,
  Role,
  SellerApplication,
  StorePolicy,
  UserProfileRecord,
  AddressLabel,
} from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';
import { isSupabaseConfigured, requireSupabase, supabase } from '../lib/supabase';

export interface OtpChallengeResponse {
  ok: boolean;
  identifier: string;
  channel: 'email' | 'phone';
  expiresInSec: number;
  deliveryMode: 'live';
}

export interface CredentialUserSession {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  otpVerified: boolean;
}

interface AuthIdentity {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
}

interface AuthContextValue {
  user: AuthIdentity | null;
  credentialUser: CredentialUserSession | null;
  isAuthenticated: boolean;
  authMethod: 'google' | 'github' | 'credentials' | 'otp' | null;
  aal2: boolean;
  otpVerified: boolean;
  profile: UserProfileRecord | null;
  authReady: boolean;
  authError: string | null;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  activeWorkspaceRole: Role;
  setActiveWorkspaceRole: (role: Role) => void;
  signInWithGoogle: () => Promise<boolean>;
  signInWithGitHub: () => Promise<boolean>;
  registerWithCredentials: (input: {
    name: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<OtpChallengeResponse>;
  loginWithCredentials: (input: {
    email: string;
    password: string;
    requireOtp?: boolean;
  }) => Promise<{ requiresOtp: boolean; challenge?: OtpChallengeResponse }>;
  sendOtp: (input: {
    identifier: string;
    purpose?: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA';
    name?: string;
  }) => Promise<OtpChallengeResponse>;
  verifyOtp: (input: { identifier: string; code: string; name?: string }) => Promise<void>;
  signOutUser: () => Promise<void>;
  orders: OrderRecord[];
  quotes: CorporateQuoteRecord[];
  refreshCorporateQuotes: () => Promise<void>;
  sellerProducts: Product[];
  allUsers: UserProfileRecord[];
  sellerApplications: SellerApplication[];
  storePolicy: StorePolicy;
  saveOrder: (
    order: Omit<OrderRecord, 'id' | 'createdAtLabel'> & { items: CartLineItem[] }
  ) => Promise<OrderRecord>;
  updateOrderStatus: (
    orderId: string,
    expectedStatus: OrderStatus,
    nextStatus: OrderStatus,
  ) => Promise<void>;
  cancelOrder: (orderId: string, expectedStatus: OrderStatus) => Promise<void>;
  saveCorporateQuote: (quote: Omit<CorporateQuoteRecord, 'id' | 'requesterId' | 'status' | 'createdAtLabel'>) => Promise<void>;
  updateCorporateQuoteStatus: (quoteId: string, status: CorporateQuoteRecord['status']) => Promise<void>;
  createSellerProduct: (input: {
    title: string;
    category: Product['category'];
    priceInr: number;
    fulfillmentType: Product['fulfillmentType'];
    craftingLeadDays: number;
    giftBoxEligible: boolean;
    giftBoxSizeSlot: Product['giftBoxSizeSlot'];
    isCustomizable: boolean;
    stockQty: number;
  }) => Promise<void>;
  updateStorePolicy: (policy: StorePolicy) => Promise<void>;
  approveSellerRole: (targetUid: string, approved: boolean) => Promise<void>;
  requestSellerOnboarding: (studioName: string, pickupPincode: string) => Promise<void>;
  updateProfile: (input: { displayName: string; phone: string }) => Promise<void>;
  updateSellerProduct: (input: {
    productId: string;
    variantId: string;
    active: boolean;
    stockQty: number;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function asRole(value: unknown): Role | null {
  return value === 'CUSTOMER' || value === 'SELLER' || value === 'ADMIN' ? value : null;
}

function displayDate(value: unknown, options: Intl.DateTimeFormatOptions): string {
  const date = typeof value === 'string' || value instanceof Date ? new Date(value) : new Date();
  return date.toLocaleDateString('en-IN', options);
}

function toIdentity(authUser: User): AuthIdentity {
  const metadata = asRecord(authUser.user_metadata);
  return {
    uid: authUser.id,
    displayName: asString(metadata.full_name, asString(metadata.name, 'Handicraft Member')),
    email: authUser.email ?? '',
    phone: authUser.phone ?? undefined,
  };
}

function toOrderRecord(
  rowValue: unknown,
  sellerIds: string[] = [],
  items?: CartLineItem[],
): OrderRecord {
  const row = asRecord(rowValue);
  const upfrontPaidInr = asNumber(row.upfront_paid_paise) / 100;
  const codBalanceInr = asNumber(row.cod_balance_paise) / 100;
  const addressRow = asRecord(row.delivery_address_json);
  const deliveryAddress =
    typeof addressRow.recipientName === 'string' &&
    typeof addressRow.phone === 'string' &&
    typeof addressRow.flatHouse === 'string' &&
    typeof addressRow.areaStreet === 'string' &&
    typeof addressRow.city === 'string' &&
    typeof addressRow.state === 'string' &&
    typeof addressRow.pincode === 'string'
      ? {
          ...(addressRow.label === 'Home' || addressRow.label === 'Work' || addressRow.label === 'Other'
            ? { label: addressRow.label as AddressLabel }
            : {}),
          ...(typeof addressRow.customLabel === 'string'
            ? { customLabel: addressRow.customLabel }
            : {}),
          recipientName: addressRow.recipientName,
          phone: addressRow.phone,
          flatHouse: addressRow.flatHouse,
          areaStreet: addressRow.areaStreet,
          ...(typeof addressRow.landmark === 'string' ? { landmark: addressRow.landmark } : {}),
          city: addressRow.city,
          state: addressRow.state,
          pincode: addressRow.pincode,
        } satisfies OrderDeliveryAddress
      : undefined;
  return {
    id: asString(row.id),
    orderNumber: asString(row.order_number),
    customerId: asString(row.customer_id),
    customerName: asString(row.customer_name),
    ...(asString(row.customer_phone) ? { customerPhone: asString(row.customer_phone) } : {}),
    destPincode: asString(row.dest_pincode),
    ...(deliveryAddress ? { deliveryAddress } : {}),
    ...(asString(row.delivery_address_text)
      ? { deliveryAddressText: asString(row.delivery_address_text) }
      : {}),
    shippingMode: row.shipping_mode === 'SPLIT' ? 'SPLIT' : 'CONSOLIDATED',
    hasCustomizableItems: Boolean(row.has_customizable_items),
    codEligible: Boolean(row.cod_eligible),
    paymentMethod:
      row.payment_method === 'HYBRID_30_70' || row.payment_method === 'COD'
        ? row.payment_method
        : 'PREPAID_RAZORPAY',
    totalInr: asNumber(row.total_paise) / 100,
    upfrontPaidInr,
    codBalanceInr,
    itemCount: asNumber(row.item_count),
    itemSummary: asString(row.item_summary),
    sellerIds,
    estimatedDeliveryText: asString(row.estimated_delivery_text),
    status: (row.status as OrderStatus) || 'CONFIRMED',
    createdAtLabel: displayDate(row.created_at, { day: 'numeric', month: 'short', year: 'numeric' }),
    ...(items ? { items } : {}),
  };
}

function toCustomizationPayload(value: unknown): CustomizationPayload {
  const row = asRecord(value);
  const textFields = [
    'engravingText',
    'giftNote',
    'ribbonColor',
    'boxShape',
    'boxArt',
    'boxTitle',
    'boxSubtitle',
    'uploadedPhotoName',
    'uploadedPhotoStoragePath',
  ] as const;
  const payload: CustomizationPayload = {};
  for (const field of textFields) {
    if (typeof row[field] === 'string') payload[field] = row[field];
  }
  return payload;
}

function relationRecord(value: unknown): Record<string, unknown> {
  return asRecord(Array.isArray(value) ? value[0] : value);
}

async function postApi<T>(path: string, body: unknown): Promise<T> {
  const response = await apiFetch(path, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(asString(asRecord(result).error, 'The request could not be completed.'));
  }
  return result as T;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authMethod, setAuthMethod] = useState<'google' | 'github' | 'credentials' | 'otp' | null>(null);
  const [aal2, setAal2] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeWorkspaceRole, setActiveWorkspaceRole] = useState<Role>('CUSTOMER');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [quotes, setQuotes] = useState<CorporateQuoteRecord[]>([]);
  const [sellerProducts, setSellerProducts] = useState<Product[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfileRecord[]>([]);
  const [sellerApplications, setSellerApplications] = useState<SellerApplication[]>([]);
  const [storePolicy, setStorePolicy] = useState<StorePolicy>(DEFAULT_STORE_POLICY);
  const pendingOtpType = useRef<'signup' | 'email' | 'sms'>('email');
  const requestedAuthMethod = useRef<'credentials' | 'otp' | null>(null);

  const user = useMemo(() => (authUser ? toIdentity(authUser) : null), [authUser]);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      setAuthError('Supabase is not configured. Add the project URL and publishable key to your local environment.');
      return;
    }

    let active = true;
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const nextUser = session?.user ?? null;
      setAuthUser(nextUser);
      setAuthError(null);
      setAuthReady(false);
      setAal2(false);

      if (!nextUser) {
        setProfile(null);
        setOrders([]);
        setQuotes([]);
        setAllUsers([]);
        setSellerApplications([]);
        setSellerProducts([]);
        setActiveWorkspaceRole('CUSTOMER');
        setAuthMethod(null);
        setOtpVerified(false);
        setAuthReady(true);
        return;
      }

      const provider = asString(asRecord(nextUser.app_metadata).provider);
      setAuthMethod(
        provider === 'google'
          ? 'google'
          : provider === 'github'
            ? 'github'
            : requestedAuthMethod.current ?? (provider === 'phone' ? 'otp' : 'credentials')
      );
      requestedAuthMethod.current = null;
      setTimeout(() => {
        if (!active) return;
        void (async () => {
          try {
            const client = requireSupabase();
            const [{ data: profileRow, error: profileError }, { data: assurance, error: assuranceError }] =
              await Promise.all([
                client
                  .from('profiles')
                  .select('id,email,display_name,phone_e164')
                  .eq('id', nextUser.id)
                  .maybeSingle(),
                client.auth.mfa.getAuthenticatorAssuranceLevel(),
              ]);
            if (profileError) throw profileError;
            if (assuranceError) throw assuranceError;
            setAal2(assurance.currentLevel === 'aal2');
            if (!profileRow) {
              throw new Error('Your profile is not ready yet. Please sign out and try again.');
            }

            const [{ data: roleRows, error: roleError }, { data: sellerRow, error: sellerError }] =
              await Promise.all([
                client.from('user_roles').select('role').eq('user_id', nextUser.id),
                client
                  .from('seller_profiles')
                  .select('studio_name,status,pickup_pincode')
                  .eq('user_id', nextUser.id)
                  .maybeSingle(),
              ]);
            if (roleError) throw roleError;
            if (sellerError) throw sellerError;

            const roles = (roleRows ?? [])
              .map((row) => asRole(asRecord(row).role))
              .filter((role): role is Role => role !== null);
            const seller = asRecord(sellerRow);
            setProfile({
              uid: asString(asRecord(profileRow).id),
              displayName: asString(asRecord(profileRow).display_name, 'Handicraft Member'),
              email: asString(asRecord(profileRow).email, nextUser.email ?? ''),
              emailVerified: Boolean(nextUser.email_confirmed_at),
              phone: asString(asRecord(profileRow).phone_e164) || undefined,
              roles: roles.length > 0 ? roles : ['CUSTOMER'],
              sellerApproved: seller.status === 'APPROVED',
              sellerStatus:
                seller.status === 'PENDING' ||
                seller.status === 'APPROVED' ||
                seller.status === 'SUSPENDED'
                  ? seller.status
                  : undefined,
              sellerStudioName: asString(seller.studio_name) || undefined,
              pickupPincode: asString(seller.pickup_pincode) || undefined,
            });
            setAuthReady(true);
          } catch (error) {
            if (!active) return;
            setProfile(null);
            setAuthError(error instanceof Error ? error.message : 'Unable to load your profile.');
            setAuthReady(true);
          }
        })();
      }, 0);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase
      .from('store_policy')
      .select('allow_hybrid_deposit,hybrid_min_order_paise,hybrid_deposit_percent,free_shipping_threshold_paise')
      .eq('id', 'main')
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError(error.message);
          return;
        }
        if (!data) return;
        const row = asRecord(data);
        setStorePolicy({
          allowHybridDeposit: Boolean(row.allow_hybrid_deposit),
          hybridMinOrderInr: asNumber(row.hybrid_min_order_paise, 150000) / 100,
          hybridDepositPercent: asNumber(row.hybrid_deposit_percent, 30),
          freeShippingThresholdInr: asNumber(row.free_shipping_threshold_paise, 149900) / 100,
        });
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshRecords = useCallback(async () => {
    const client = supabase;
    if (!client || !authUser || !profile) return;
    const isAdmin = profile.roles.includes('ADMIN');
    const isApprovedSeller =
      profile.roles.includes('SELLER') && profile.sellerApproved && activeWorkspaceRole === 'SELLER';

    try {
      let orderRows: unknown[] = [];
      if (isApprovedSeller && !isAdmin) {
        const sellerResult = await postApi<{ orders?: unknown[] }>('/api/orders/seller', {});
        orderRows = sellerResult.orders ?? [];
      } else {
        let query = client
          .from('orders')
          .select('id,order_number,customer_id,customer_name,customer_phone,dest_pincode,delivery_address_json,delivery_address_text,shipping_mode,has_customizable_items,cod_eligible,payment_method,total_paise,upfront_paid_paise,cod_balance_paise,item_count,item_summary,estimated_delivery_text,status,created_at')
          .order('created_at', { ascending: false });
        if (!isAdmin) query = query.eq('customer_id', authUser.id);
        const { data, error } = await query;
        if (error) throw error;
        orderRows = data ?? [];
      }

      const orderIds = orderRows.map((row) => asString(asRecord(row).id)).filter(Boolean);
      const sellerIdsByOrder = new Map<string, string[]>();
      const orderItemsByOrder = new Map<string, unknown[]>();
      if (orderIds.length > 0 && !isApprovedSeller) {
        const { data: itemRows, error } = await client
          .from('order_items')
          .select('order_id,seller_id,product_id,variant_id,gift_box_group_id,fulfillment_type_snapshot,crafting_lead_days_snapshot,customization_payload,unit_price_paise,quantity,products(slug),product_variants(label,weight_grams)')
          .in('order_id', orderIds);
        if (error) throw error;
        for (const item of itemRows ?? []) {
          const row = asRecord(item);
          const orderId = asString(row.order_id);
          const sellerId = asString(row.seller_id);
          if (!orderId || !sellerId) continue;
          sellerIdsByOrder.set(orderId, [...(sellerIdsByOrder.get(orderId) ?? []), sellerId]);
          orderItemsByOrder.set(orderId, [...(orderItemsByOrder.get(orderId) ?? []), item]);
        }
      }

      let productQuery = client
        .from('products')
        .select('id,slug,seller_id,title,subtitle,description,category,image_url,gallery_images,fulfillment_type,crafting_lead_days,gift_box_eligible,gift_box_size_slot,is_customizable,customization_schema,model_3d_type,rating,review_count,active')
        .is('deleted_at', null);
      if (!isAdmin && !isApprovedSeller) productQuery = productQuery.eq('active', true);
      const { data: productRows, error: productError } = await productQuery;
      if (productError) throw productError;

      const productIds = (productRows ?? []).map((row) => asString(asRecord(row).id)).filter(Boolean);
      const sellerProfileIds = [
        ...new Set((productRows ?? []).map((row) => asString(asRecord(row).seller_id)).filter(Boolean)),
      ];
      const [variantResult, sellerResult] = await Promise.all([
        productIds.length
          ? client
              .from('product_variants')
              .select('id,product_id,label,price_paise,weight_grams,stock_qty')
              .in('product_id', productIds)
              .eq('active', true)
          : Promise.resolve({ data: [], error: null }),
        sellerProfileIds.length
          ? client
              .from('seller_profiles')
              .select('id,user_id,studio_name,pickup_pincode')
              .in('id', sellerProfileIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (variantResult.error) throw variantResult.error;
      if (sellerResult.error) throw sellerResult.error;
      const variantsByProduct = new Map<string, Product['variants']>();
      for (const value of variantResult.data ?? []) {
        const row = asRecord(value);
        const productId = asString(row.product_id);
        if (!productId) continue;
        variantsByProduct.set(productId, [
          ...(variantsByProduct.get(productId) ?? []),
          {
            id: asString(row.id),
            label: asString(row.label, 'Studio Edition'),
            priceInr: asNumber(row.price_paise) / 100,
            weightGrams: asNumber(row.weight_grams),
            stockQty: asNumber(row.stock_qty),
          },
        ]);
      }
      const sellersByProfileId = new Map(
        (sellerResult.data ?? []).map((value) => {
          const row = asRecord(value);
          return [
            asString(row.id),
            {
              userId: asString(row.user_id),
              name: asString(row.studio_name, 'Artisan Studio'),
              pincode: asString(row.pickup_pincode, '302001'),
            },
          ] as const;
        })
      );
      const loadedSellerProducts = (productRows ?? []).map((value) => {
          const row = asRecord(value);
          const id = asString(row.id);
          const seller = sellersByProfileId.get(asString(row.seller_id));
          const rawGallery = Array.isArray(row.gallery_images) ? row.gallery_images : [];
          const customization = asRecord(row.customization_schema);
          const fulfillmentType: Product['fulfillmentType'] =
            row.fulfillment_type === 'MADE_TO_ORDER' ? 'MADE_TO_ORDER' : 'READY_TO_SHIP';
          return {
            id,
            slug: asString(row.slug, id),
            sellerId: seller?.userId ?? '',
            sellerName: seller?.name ?? 'Artisan Studio',
            pickupPincode: seller?.pincode ?? '302001',
            title: asString(row.title),
            subtitle: asString(row.subtitle),
            description: asString(row.description),
            category: asString(row.category) as Product['category'],
            imageUrl: asString(row.image_url),
            galleryImages: rawGallery.filter((item): item is string => typeof item === 'string'),
            fulfillmentType,
            craftingLeadDays: asNumber(row.crafting_lead_days),
            giftBoxEligible: Boolean(row.gift_box_eligible),
            giftBoxSizeSlot: asString(row.gift_box_size_slot, 'SMALL') as Product['giftBoxSizeSlot'],
            isCustomizable: Boolean(row.is_customizable),
            customizationSchema: customization,
            model3DType: asString(row.model_3d_type, 'photo_frame') as Product['model3DType'],
            variants: variantsByProduct.get(id) ?? [],
            stockCount: Math.max(
              0,
              ...(variantsByProduct.get(id) ?? []).map((variant) => variant.stockQty),
            ),
            rating: asNumber(row.rating),
            reviewCount: asNumber(row.review_count),
            active: Boolean(row.active),
          };
        });
      setSellerProducts(loadedSellerProducts);

      const productsBySlug = new Map(
        [...INITIAL_CATALOG, ...loadedSellerProducts].map((product) => [product.slug, product]),
      );
      const productsById = new Map(loadedSellerProducts.map((product) => [product.id, product]));
      const hydratedItemsByOrder = new Map<string, CartLineItem[]>();
      for (const [orderId, rows] of orderItemsByOrder) {
        const hydratedItems: CartLineItem[] = [];
        for (const itemValue of rows) {
          const item = asRecord(itemValue);
          const databaseProductId = asString(item.product_id);
          const productSlug = asString(relationRecord(item.products).slug);
          const product = (productSlug ? productsBySlug.get(productSlug) : undefined)
            ?? productsById.get(databaseProductId);
          const variantRow = relationRecord(item.product_variants);
          const variantLabel = asString(variantRow.label);
          const variant = product?.variants.find((candidate) => candidate.label === variantLabel)
            ?? product?.variants.find((candidate) => candidate.id === asString(item.variant_id));
          if (!product || !variant) continue;

          const customizationPayload = toCustomizationPayload(item.customization_payload);
          const giftBoxGroupId = typeof item.gift_box_group_id === 'string'
            ? item.gift_box_group_id
            : null;
          hydratedItems.push({
            compositeKey: computeCompositeCartKey(product.id, variant.id, customizationPayload, giftBoxGroupId),
            productId: product.id,
            variantId: variant.id,
            variantLabel: variant.label,
            title: product.title,
            imageUrl: product.imageUrl,
            sellerId: product.sellerId,
            sellerName: product.sellerName,
            unitPriceInr: asNumber(item.unit_price_paise) / 100,
            weightGrams: asNumber(variantRow.weight_grams, variant.weightGrams),
            quantity: Math.max(1, asNumber(item.quantity, 1)),
            fulfillmentType: item.fulfillment_type_snapshot === 'MADE_TO_ORDER' ? 'MADE_TO_ORDER' : 'READY_TO_SHIP',
            craftingLeadDays: asNumber(item.crafting_lead_days_snapshot),
            isCustomizable: product.isCustomizable,
            giftBoxGroupId,
            customizationPayload,
          });
        }
        if (hydratedItems.length === rows.length && hydratedItems.length > 0) {
          hydratedItemsByOrder.set(orderId, hydratedItems);
        }
      }

      setOrders(
        orderRows.map((row) => {
          const orderId = asString(asRecord(row).id);
          return toOrderRecord(
            row,
            [...new Set(sellerIdsByOrder.get(orderId) ?? [])],
            hydratedItemsByOrder.get(orderId),
          );
        }),
      );

      if (isAdmin) {
        const { data: profileRows, error: usersError } = await supabase
          .from('profiles')
          .select('id,email,display_name,phone_e164')
          .is('deleted_at', null);
        if (usersError) throw usersError;
        const profileIds = (profileRows ?? []).map((row) => asString(asRecord(row).id)).filter(Boolean);
        const [roleResult, sellerProfileResult] = await Promise.all([
          profileIds.length
            ? client.from('user_roles').select('user_id,role').in('user_id', profileIds)
            : Promise.resolve({ data: [], error: null }),
          profileIds.length
            ? supabase
                .from('seller_profiles')
                .select('user_id,status,studio_name,pickup_pincode')
                .in('user_id', profileIds)
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (roleResult.error) throw roleResult.error;
        if (sellerProfileResult.error) throw sellerProfileResult.error;
        const rolesByUser = new Map<string, Role[]>();
        for (const value of roleResult.data ?? []) {
          const row = asRecord(value);
          const uid = asString(row.user_id);
          const role = asRole(row.role);
          if (uid && role) rolesByUser.set(uid, [...(rolesByUser.get(uid) ?? []), role]);
        }
        const sellersByUser = new Map(
          (sellerProfileResult.data ?? []).map((value) => {
            const row = asRecord(value);
            return [
              asString(row.user_id),
              {
                approved: row.status === 'APPROVED',
                studioName: asString(row.studio_name),
                pincode: asString(row.pickup_pincode),
              },
            ] as const;
          })
        );
        setSellerApplications(
          (sellerProfileResult.data ?? []).map((value) => {
            const row = asRecord(value);
            const userId = asString(row.user_id);
            const matchingProfile = (profileRows ?? []).find(
              (profileRow) => asString(asRecord(profileRow).id) === userId,
            );
            const status =
              row.status === 'APPROVED' || row.status === 'SUSPENDED'
                ? row.status
                : 'PENDING';
            return {
              userId,
              displayName: asString(asRecord(matchingProfile).display_name, 'Handicraft Member'),
              email: asString(asRecord(matchingProfile).email),
              studioName: asString(row.studio_name),
              pickupPincode: asString(row.pickup_pincode),
              status,
            };
          })
        );
        setAllUsers(
          (profileRows ?? []).map((value) => {
            const row = asRecord(value);
            const uid = asString(row.id);
            const seller = sellersByUser.get(uid);
            return {
              uid,
              displayName: asString(row.display_name, 'Handicraft Member'),
              email: asString(row.email),
              phone: asString(row.phone_e164) || undefined,
              roles: rolesByUser.get(uid) ?? ['CUSTOMER'],
              sellerApproved: seller?.approved ?? false,
              sellerStatus: seller?.approved ? 'APPROVED' : undefined,
              sellerStudioName: seller?.studioName || undefined,
              pickupPincode: seller?.pincode || undefined,
            };
          })
        );
      } else {
        setAllUsers([]);
        setSellerApplications([]);
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to load account data.');
    }
  }, [activeWorkspaceRole, authUser, profile]);

  const refreshCorporateQuotes = useCallback(async () => {
    const client = supabase;
    if (!client || !authUser || !profile) return;
    try {
      let quoteQuery = client
        .from('corporate_quotes')
        .select('id,requester_id,company_name,contact_name,occasion,quantity,budget_per_box_paise,delivery_pincode,notes,status,created_at')
        .order('created_at', { ascending: false });
      if (!profile.roles.includes('ADMIN')) {
        quoteQuery = quoteQuery.eq('requester_id', authUser.id);
      }
      const { data: quoteRows, error } = await quoteQuery;
      if (error) throw error;
      setQuotes(
        (quoteRows ?? []).map((value) => {
          const row = asRecord(value);
          return {
            id: asString(row.id),
            requesterId: asString(row.requester_id),
            companyName: asString(row.company_name),
            contactName: asString(row.contact_name),
            occasion: asString(row.occasion),
            quantity: asNumber(row.quantity),
            budgetPerBoxInr: asNumber(row.budget_per_box_paise) / 100,
            deliveryPincode: asString(row.delivery_pincode),
            notes: asString(row.notes),
            status: row.status as CorporateQuoteRecord['status'],
            createdAtLabel: displayDate(row.created_at, { day: 'numeric', month: 'short' }),
          };
        }),
      );
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Unable to load corporate quotes.');
    }
  }, [authUser, profile]);

  useEffect(() => {
    if (authReady && authUser && profile) void refreshRecords();
  }, [authReady, authUser, profile, refreshRecords]);

  const signInWithOAuth = async (provider: 'google' | 'github'): Promise<boolean> => {
    setAuthError(null);
    try {
      const client = requireSupabase();
      const { error } = await client.auth.signInWithOAuth({
        provider,
        options: { redirectTo: window.location.origin },
      });
      if (error) throw error;
      return true;
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : `Unable to sign in with ${provider}.`);
      return false;
    }
  };

  const signInWithGoogle = () => signInWithOAuth('google');
  const signInWithGitHub = () => signInWithOAuth('github');

  const registerWithCredentials = async (input: {
    name: string;
    email: string;
    phone?: string;
    password: string;
  }): Promise<OtpChallengeResponse> => {
    setAuthError(null);
    const client = requireSupabase();
    const { data, error } = await client.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      options: {
        data: {
          full_name: input.name.trim().slice(0, 100),
          phone_e164: input.phone ? normalizeAuthIdentifier(input.phone).normalized : null,
        },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;
    if (!data.user) throw new Error('Supabase did not return a user for this signup.');
    pendingOtpType.current = 'signup';
    requestedAuthMethod.current = 'otp';
    return {
      ok: true,
      identifier: input.email.trim().toLowerCase(),
      channel: 'email',
      expiresInSec: 300,
      deliveryMode: 'live',
    };
  };

  const loginWithCredentials = async (input: {
    email: string;
    password: string;
    requireOtp?: boolean;
  }): Promise<{ requiresOtp: boolean; challenge?: OtpChallengeResponse }> => {
    setAuthError(null);
    if (input.requireOtp) {
      throw new Error('Password plus OTP is not available here. Use Supabase Authenticator MFA when it is configured.');
    }
    const { error } = await requireSupabase().auth.signInWithPassword({
      email: input.email.trim().toLowerCase(),
      password: input.password,
    });
    if (error) throw error;
    requestedAuthMethod.current = 'credentials';
    return { requiresOtp: false };
  };

  const sendOtp = async (input: {
    identifier: string;
    purpose?: 'LOGIN' | 'SIGNUP' | 'GOOGLE_2FA';
    name?: string;
  }): Promise<OtpChallengeResponse> => {
    setAuthError(null);
    const normalized = normalizeAuthIdentifier(input.identifier);
    if (!normalized.valid || !normalized.type) {
      throw new Error(normalized.error || 'Enter a valid email address or Indian mobile number.');
    }
    const client = requireSupabase();
    const options = {
      shouldCreateUser: true,
      data: input.name ? { full_name: input.name.slice(0, 100) } : undefined,
    };
    const { error } =
      normalized.type === 'email'
        ? await client.auth.signInWithOtp({ email: normalized.normalized, options })
        : await client.auth.signInWithOtp({ phone: normalized.normalized, options });
    if (error) throw error;
    pendingOtpType.current = normalized.type === 'email' ? 'email' : 'sms';
    requestedAuthMethod.current = 'otp';
    return {
      ok: true,
      identifier: normalized.normalized,
      channel: normalized.type,
      expiresInSec: 300,
      deliveryMode: 'live',
    };
  };

  const verifyOtp = async (input: { identifier: string; code: string; name?: string }): Promise<void> => {
    setAuthError(null);
    const normalized = normalizeAuthIdentifier(input.identifier);
    if (!normalized.valid || !normalized.type) {
      throw new Error(normalized.error || 'Enter a valid email address or Indian mobile number.');
    }
    const client = requireSupabase();
    const result =
      normalized.type === 'email'
        ? await client.auth.verifyOtp({
            email: normalized.normalized,
            token: input.code.trim(),
            type: pendingOtpType.current === 'signup' ? 'signup' : 'email',
          })
        : await client.auth.verifyOtp({
            phone: normalized.normalized,
            token: input.code.trim(),
            type: 'sms',
          });
    if (result.error) throw result.error;
    if (!result.data.session) throw new Error('OTP verification succeeded but no authenticated session was returned.');
    requestedAuthMethod.current = 'otp';
    setOtpVerified(true);
  };

  const signOutUser = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setAuthUser(null);
    setAuthMethod(null);
    setAal2(false);
    setOtpVerified(false);
    setProfile(null);
    setOrders([]);
    setQuotes([]);
    setAllUsers([]);
    setSellerProducts([]);
    setActiveWorkspaceRole('CUSTOMER');
  };

  const saveOrder = async (
    order: Omit<OrderRecord, 'id' | 'createdAtLabel'> & { items: CartLineItem[] }
  ): Promise<OrderRecord> => {
    const result = await postApi<{ order: unknown }>('/api/orders/create', {
      ...order,
      pincode: order.destPincode,
    });
    if (!result.order) throw new Error('The order service did not return a saved order.');
    const savedOrder = toOrderRecord(result.order, order.sellerIds, order.items);
    return {
      ...savedOrder,
      ...(order.customerPhone ? { customerPhone: order.customerPhone } : {}),
      ...(order.deliveryAddress ? { deliveryAddress: order.deliveryAddress } : {}),
      ...(order.deliveryAddressText
        ? { deliveryAddressText: order.deliveryAddressText }
        : {}),
    };
  };

  const updateOrderStatus = async (
    orderId: string,
    expectedStatus: OrderStatus,
    nextStatus: OrderStatus
  ) => {
    await postApi('/api/orders/update-status', { orderId, expectedStatus, status: nextStatus });
    await refreshRecords();
  };

  const cancelOrder = async (orderId: string, expectedStatus: OrderStatus) => {
    try {
      await postApi('/api/orders/cancel', { orderId, expectedStatus });
    } finally {
      await refreshRecords();
    }
  };

  const saveCorporateQuote = async (
    quote: Omit<CorporateQuoteRecord, 'id' | 'requesterId' | 'status' | 'createdAtLabel'>
  ) => {
    await postApi('/api/corporate-quotes/create', quote);
    await refreshCorporateQuotes();
  };

  const updateCorporateQuoteStatus = async (
    quoteId: string,
    status: CorporateQuoteRecord['status']
  ) => {
    await postApi('/api/admin/corporate-quotes/update-status', { quoteId, status });
    await refreshCorporateQuotes();
  };

  const createSellerProduct = async (input: {
    title: string;
    category: Product['category'];
    priceInr: number;
    fulfillmentType: Product['fulfillmentType'];
    craftingLeadDays: number;
    giftBoxEligible: boolean;
    giftBoxSizeSlot: Product['giftBoxSizeSlot'];
    isCustomizable: boolean;
    stockQty: number;
  }) => {
    await postApi('/api/seller/products/create', input);
    await refreshRecords();
  };

  const updateStorePolicy = async (policy: StorePolicy) => {
    await postApi('/api/admin/store-policy/update', policy);
    setStorePolicy(policy);
  };

  const approveSellerRole = async (targetUid: string, approved: boolean) => {
    await postApi('/api/admin/sellers/approve', { targetUid, approved });
    await refreshRecords();
  };

  const requestSellerOnboarding = async (studioName: string, pickupPincode: string) => {
    await postApi('/api/seller/onboarding', { studioName, pickupPincode });
    setProfile((current) =>
      current
        ? {
            ...current,
            sellerStatus: 'PENDING',
            sellerApproved: false,
            sellerStudioName: studioName,
            pickupPincode,
          }
        : current,
    );
    await refreshRecords();
  };

  const updateProfile = async (input: { displayName: string; phone: string }) => {
    if (!authUser) throw new Error('Sign in to update your profile.');
    const displayName = input.displayName.trim().slice(0, 100);
    if (displayName.length < 2) throw new Error('Enter a name with at least 2 characters.');
    const phone = normalizeAuthIdentifier(input.phone);
    if (!phone.valid || phone.type !== 'phone') {
      throw new Error(phone.error || 'Enter a valid 10-digit Indian mobile number.');
    }

    const client = requireSupabase();
    const { error } = await client
      .from('profiles')
      .update({ display_name: displayName, phone_e164: phone.normalized })
      .eq('id', authUser.id);
    if (error) throw error;

    setProfile((current) =>
      current ? { ...current, displayName, phone: phone.normalized } : current,
    );
    const { error: metadataError } = await client.auth.updateUser({
      data: { full_name: displayName, phone_e164: phone.normalized },
    });
    if (metadataError) {
      throw new Error(`Profile saved, but auth metadata could not be synchronized: ${metadataError.message}`);
    }
  };

  const updateSellerProduct = async (input: {
    productId: string;
    variantId: string;
    active: boolean;
    stockQty: number;
  }) => {
    if (!Number.isInteger(input.stockQty) || input.stockQty < 0 || input.stockQty > 10000) {
      throw new Error('Stock must be a whole number between 0 and 10,000.');
    }
    await postApi('/api/seller/products/update', input);
    await refreshRecords();
  };

  const isAuthenticated = Boolean(authUser);
  const authMethodValue =
    authMethod ??
    (authUser && asString(asRecord(authUser.app_metadata).provider) === 'email' ? 'credentials' : null);
  const currentUser = user;
  const currentCredentialUser =
    currentUser && (authMethodValue === 'credentials' || authMethodValue === 'otp')
      ? { ...currentUser, otpVerified }
      : null;

  return (
    <AuthContext.Provider
      value={{
        user: currentUser,
        credentialUser: currentCredentialUser,
        isAuthenticated,
        authMethod: authMethodValue,
        aal2,
        otpVerified,
        profile,
        authReady,
        authError: isSupabaseConfigured ? authError : 'Supabase is not configured. Add the project URL and publishable key.',
        authModalOpen,
        openAuthModal: () => setAuthModalOpen(true),
        closeAuthModal: () => setAuthModalOpen(false),
        activeWorkspaceRole,
        setActiveWorkspaceRole,
        signInWithGoogle,
        signInWithGitHub,
        registerWithCredentials,
        loginWithCredentials,
        sendOtp,
        verifyOtp,
        signOutUser,
        orders,
        quotes,
        refreshCorporateQuotes,
        sellerProducts,
        allUsers,
        sellerApplications,
        storePolicy,
        saveOrder,
        updateOrderStatus,
        cancelOrder,
        saveCorporateQuote,
        updateCorporateQuoteStatus,
        createSellerProduct,
        updateStorePolicy,
        approveSellerRole,
        requestSellerOnboarding,
        updateProfile,
        updateSellerProduct,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
