import { GoogleGenAI } from "npm:@google/genai";
import { Ratelimit } from "npm:@upstash/ratelimit";
import { Redis } from "npm:@upstash/redis";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  can,
  evaluateCartFulfillmentAndCod,
  isCancellableOrderStatus,
  isValidIndianPincode,
  validateCheckoutPaymentMethod,
  validateImageMagicBytes,
} from "../../../src/domain/commerce.ts";
import { INITIAL_CATALOG } from "../../../src/domain/catalog.ts";
import {
  rateLimitPolicyFor,
  retryAfterSeconds,
} from "../../../src/domain/rateLimitPolicy.ts";
import {
  buildUpiIntentUri,
  isValidUpiId,
  validateSandboxCardInput,
} from "../../../src/domain/paymentRails.ts";
import {
  calculateSaturdayDiscountInr,
  evaluateSaturdayOffer,
} from "../../../src/domain/saturdayOffers.ts";
import type {
  ActorContext,
  CartLineItem,
  OrderStatus,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  StorePolicy,
} from "../../../src/domain/types.ts";
import { generateOpenRouterReply } from "../../../src/server/openRouterChat.ts";
import { stripImageMetadata } from "./imagePrivacy.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
if (!supabaseUrl || !supabaseKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
}

const admin = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

type JsonRecord = Record<string, unknown>;

type OrderAddressLabel = "Home" | "Work" | "Other";

interface OrderDeliveryAddress {
  label?: OrderAddressLabel;
  customLabel?: string;
  recipientName: string;
  phone: string;
  flatHouse: string;
  areaStreet: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
}

interface OrderDeliveryDetails {
  customerPhone: string | null;
  deliveryAddress: OrderDeliveryAddress | null;
  deliveryAddressText: string | null;
  provided: boolean;
}

interface AuthenticatedActor extends ActorContext {
  aal2: boolean;
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

function record(value: unknown): JsonRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function number(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function response(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return Response.json(data, {
    status,
    headers: {
      ...corsHeaders,
      "Cache-Control": "private, no-store",
      ...extraHeaders,
    },
  });
}

const rateLimiters = new Map<string, Ratelimit>();

function clientIp(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!ip)
    throw new ApiError(
      "Request identity is unavailable for abuse protection.",
      503,
      "RATE_LIMIT_UNAVAILABLE",
    );
  return ip;
}

async function applyRateLimit(path: string, request: Request): Promise<void> {
  const policy = rateLimitPolicyFor(path);
  if (!policy) return;

  const redisUrl = Deno.env.get("UPSTASH_REDIS_REST_URL")?.trim() ?? "";
  const redisToken = Deno.env.get("UPSTASH_REDIS_REST_TOKEN")?.trim() ?? "";
  if (!redisUrl || !redisToken) {
    throw new ApiError(
      "Distributed rate limiting is not configured.",
      503,
      "RATE_LIMIT_UNAVAILABLE",
    );
  }

  const scope = `${path}:${policy.limit}:${policy.windowSeconds}`;
  const limiterKey = `${path}:${policy.limit}:${policy.windowSeconds}`;
  let limiter = rateLimiters.get(limiterKey);
  if (!limiter) {
    limiter = new Ratelimit({
      redis: new Redis({ url: redisUrl, token: redisToken }),
      limiter: Ratelimit.slidingWindow(
        policy.limit,
        `${policy.windowSeconds} s`,
      ),
      analytics: false,
      prefix: `handicraft:rate-limit:${scope}`,
    });
    rateLimiters.set(limiterKey, limiter);
  }

  const identity = `${scope}:${clientIp(request)}`;
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)),
  );
  const hashedIdentity = Array.from(digest, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  try {
    const result = await limiter.limit(hashedIdentity);
    await result.pending;
    if (!result.success) {
      const retryAfter = retryAfterSeconds(result.reset);
      throw new ApiError(
        "Too many requests. Please try again later.",
        429,
        "RATE_LIMITED",
        retryAfter,
      );
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error("distributed rate-limit check failed");
    throw new ApiError(
      "Abuse protection is temporarily unavailable.",
      503,
      "RATE_LIMIT_UNAVAILABLE",
    );
  }
}

function requireText(value: unknown, label: string, maxLength: number): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > maxLength
  ) {
    throw new ApiError(`Invalid ${label}.`);
  }
  return value.trim();
}

function formatDeliveryAddress(address: OrderDeliveryAddress): string {
  const street = [address.flatHouse, address.areaStreet, address.landmark]
    .filter(Boolean)
    .join(", ");
  return `${street}, ${address.city}, ${address.state} ${address.pincode}`;
}

function orderDeliveryDetails(
  value: unknown,
  expectedPincode?: string,
  expectedCustomerName?: string,
): OrderDeliveryDetails {
  const body = record(value);
  const hasPhone =
    body.customerPhone !== undefined && body.customerPhone !== null;
  const hasAddress =
    body.deliveryAddress !== undefined && body.deliveryAddress !== null;
  const hasText =
    body.deliveryAddressText !== undefined && body.deliveryAddressText !== null;
  const provided = hasPhone || hasAddress || hasText;

  let customerPhone: string | null = null;
  if (hasPhone) {
    customerPhone = requireText(body.customerPhone, "customer phone", 16);
    if (!/^\+91[6-9]\d{9}$/.test(customerPhone)) {
      throw new ApiError("Enter a valid +91 Indian mobile number.");
    }
  }

  let deliveryAddress: OrderDeliveryAddress | null = null;
  let deliveryAddressText: string | null = null;
  if (hasAddress) {
    const rawAddress = record(body.deliveryAddress);
    const labelValue = rawAddress.label;
    if (
      labelValue !== undefined &&
      labelValue !== "Home" &&
      labelValue !== "Work" &&
      labelValue !== "Other"
    ) {
      throw new ApiError("Invalid delivery address label.");
    }
    const addressPhone = requireText(
      rawAddress.phone ?? body.customerPhone,
      "delivery phone",
      16,
    );
    if (!/^\+91[6-9]\d{9}$/.test(addressPhone)) {
      throw new ApiError("Enter a valid +91 Indian mobile number.");
    }
    if (customerPhone && customerPhone !== addressPhone) {
      throw new ApiError(
        "Customer phone must match the delivery address phone.",
      );
    }

    const addressPincode = requireText(rawAddress.pincode, "delivery PIN", 6);
    if (
      !isValidIndianPincode(addressPincode) ||
      (expectedPincode && addressPincode !== expectedPincode)
    ) {
      throw new ApiError("Delivery address PIN must match the checkout PIN.");
    }
    const recipientName = requireText(
      rawAddress.recipientName,
      "delivery recipient name",
      100,
    );
    if (recipientName.length < 2) {
      throw new ApiError("Enter the name of the person receiving this order.");
    }
    if (
      expectedCustomerName &&
      recipientName.toLowerCase() !== expectedCustomerName.trim().toLowerCase()
    ) {
      throw new ApiError("Recipient name must match the delivery address.");
    }

    deliveryAddress = {
      ...(labelValue ? { label: labelValue } : {}),
      ...(labelValue === "Other" && rawAddress.customLabel
        ? {
            customLabel: requireText(
              rawAddress.customLabel,
              "custom address label",
              60,
            ),
          }
        : {}),
      recipientName,
      phone: addressPhone,
      flatHouse: requireText(rawAddress.flatHouse, "flat or house number", 120),
      areaStreet: requireText(rawAddress.areaStreet, "street or locality", 200),
      ...(rawAddress.landmark
        ? { landmark: requireText(rawAddress.landmark, "landmark", 120) }
        : {}),
      city: requireText(rawAddress.city, "delivery city", 100),
      state: requireText(rawAddress.state, "delivery state", 100),
      pincode: addressPincode,
    };
    customerPhone = addressPhone;
    deliveryAddressText = formatDeliveryAddress(deliveryAddress);
  }

  if (hasText) {
    const suppliedText = requireText(
      body.deliveryAddressText,
      "delivery address text",
      600,
    );
    if (deliveryAddressText && suppliedText !== deliveryAddressText) {
      throw new ApiError(
        "Formatted delivery address does not match the address fields.",
      );
    }
    deliveryAddressText = suppliedText;
  }

  return { customerPhone, deliveryAddress, deliveryAddressText, provided };
}

async function getActor(request: Request): Promise<AuthenticatedActor> {
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";
  if (!token || token === request.headers.get("apikey")) {
    throw new ApiError("Sign in to continue.", 401);
  }

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user)
    throw new ApiError("Sign in to continue.", 401);

  const { data: roles, error: rolesError } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id);
  if (rolesError) throw rolesError;

  const { data: seller, error: sellerError } = await admin
    .from("seller_profiles")
    .select("status")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (sellerError) throw sellerError;

  const payload = decodeJwtPayload(token);
  return {
    userId: userData.user.id,
    roles: (roles ?? [])
      .map((row) => text(record(row).role))
      .filter(
        (role): role is ActorContext["roles"][number] =>
          role === "ADMIN" || role === "CUSTOMER" || role === "SELLER",
      ),
    sellerApproved: record(seller).status === "APPROVED",
    emailVerified: Boolean(
      userData.user.email_confirmed_at || userData.user.phone_confirmed_at,
    ),
    aal2: payload.aal === "aal2",
  };
}

function decodeJwtPayload(token: string): JsonRecord {
  try {
    const encoded = token.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/");
    if (!encoded) return {};
    return record(
      JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="))),
    );
  } catch {
    return {};
  }
}

async function requireRole(
  request: Request,
  role: "ADMIN" | "SELLER",
): Promise<AuthenticatedActor> {
  const actor = await getActor(request);
  if (!actor.roles.includes(role)) throw new ApiError("Not found.", 404);
  if (role === "ADMIN" && !actor.aal2)
    throw new ApiError("MFA is required.", 403);
  if (role === "SELLER" && !actor.sellerApproved)
    throw new ApiError("Not found.", 404);
  return actor;
}

function lookupPincode(
  pincode: string,
  weightGrams: number,
): PinCodeServiceability {
  if (!isValidIndianPincode(pincode))
    throw new ApiError("Enter a valid 6-digit Indian PIN code.");
  if (pincode === "999999") {
    return {
      pincode,
      serviceable: false,
      city: "Unknown",
      state: "India",
      courierName: "None",
      transitDays: 0,
      codAvailable: false,
      baseShippingInr: 0,
      cached: false,
      message: "This pin code is currently outside courier coverage.",
    };
  }
  const regions: Record<
    string,
    Omit<PinCodeServiceability, "pincode" | "cached">
  > = {
    "11": {
      city: "New Delhi",
      state: "Delhi NCR",
      transitDays: 2,
      courierName: "Shiprocket Air (Blue Dart)",
      baseShippingInr: 89,
      codAvailable: true,
      serviceable: true,
    },
    "12": {
      city: "Gurugram",
      state: "Haryana",
      transitDays: 2,
      courierName: "Shiprocket Air (Blue Dart)",
      baseShippingInr: 89,
      codAvailable: true,
      serviceable: true,
    },
    "20": {
      city: "Noida",
      state: "Uttar Pradesh",
      transitDays: 3,
      courierName: "Shiprocket Express (Delhivery)",
      baseShippingInr: 95,
      codAvailable: true,
      serviceable: true,
    },
    "30": {
      city: "Jaipur",
      state: "Rajasthan",
      transitDays: 2,
      courierName: "Shiprocket Priority (Blue Dart)",
      baseShippingInr: 79,
      codAvailable: true,
      serviceable: true,
    },
    "38": {
      city: "Ahmedabad",
      state: "Gujarat",
      transitDays: 3,
      courierName: "Shiprocket Air (Xpressbees)",
      baseShippingInr: 95,
      codAvailable: true,
      serviceable: true,
    },
    "40": {
      city: "Mumbai",
      state: "Maharashtra",
      transitDays: 2,
      courierName: "Shiprocket Air (Blue Dart)",
      baseShippingInr: 89,
      codAvailable: true,
      serviceable: true,
    },
    "41": {
      city: "Pune",
      state: "Maharashtra",
      transitDays: 3,
      courierName: "Shiprocket Express (Delhivery)",
      baseShippingInr: 89,
      codAvailable: true,
      serviceable: true,
    },
    "50": {
      city: "Hyderabad",
      state: "Telangana",
      transitDays: 3,
      courierName: "Shiprocket Air (Blue Dart)",
      baseShippingInr: 95,
      codAvailable: true,
      serviceable: true,
    },
    "56": {
      city: "Bengaluru",
      state: "Karnataka",
      transitDays: 2,
      courierName: "Shiprocket Air (Blue Dart)",
      baseShippingInr: 89,
      codAvailable: true,
      serviceable: true,
    },
    "60": {
      city: "Chennai",
      state: "Tamil Nadu",
      transitDays: 3,
      courierName: "Shiprocket Express (DTDC Air)",
      baseShippingInr: 99,
      codAvailable: true,
      serviceable: true,
    },
    "68": {
      city: "Kochi",
      state: "Kerala",
      transitDays: 4,
      courierName: "Shiprocket Express (Delhivery)",
      baseShippingInr: 109,
      codAvailable: true,
      serviceable: true,
    },
    "70": {
      city: "Kolkata",
      state: "West Bengal",
      transitDays: 3,
      courierName: "Shiprocket Air (Blue Dart)",
      baseShippingInr: 99,
      codAvailable: true,
      serviceable: true,
    },
    "78": {
      city: "Guwahati",
      state: "Assam",
      transitDays: 5,
      courierName: "Shiprocket Air (Blue Dart)",
      baseShippingInr: 139,
      codAvailable: false,
      serviceable: true,
    },
    "79": {
      city: "Shillong",
      state: "Meghalaya",
      transitDays: 6,
      courierName: "Shiprocket North-East Air",
      baseShippingInr: 149,
      codAvailable: false,
      serviceable: true,
    },
  };
  const region = regions[pincode.slice(0, 2)] ?? {
    city: `Tier-2 Hub (${pincode})`,
    state: "India",
    transitDays: 4,
    courierName: "Shiprocket Surface Express (Delhivery)",
    baseShippingInr: 109,
    codAvailable: !pincode.startsWith("79") && !pincode.startsWith("19"),
    serviceable: true,
  };
  const slab = Math.max(1, Math.ceil(weightGrams / 500));
  return {
    pincode,
    ...region,
    baseShippingInr: region.baseShippingInr + (slab > 2 ? (slab - 2) * 35 : 0),
    cached: false,
  };
}

interface AuthoritativeItem extends CartLineItem {
  databaseProductId: string;
  databaseVariantId: string;
}

async function loadCheckoutItems(value: unknown): Promise<AuthoritativeItem[]> {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) {
    throw new ApiError("Invalid checkout items.");
  }
  const result: AuthoritativeItem[] = [];
  for (const rawValue of value) {
    const raw = record(rawValue);
    const productKey = requireText(raw.productId, "product", 120);
    const variantKey = requireText(raw.variantId, "variant", 120);
    const quantity = number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      throw new ApiError("Invalid item quantity.");
    }

    let productQuery = admin
      .from("products")
      .select(
        "id,catalog_id,seller_id,title,image_url,fulfillment_type,crafting_lead_days,is_customizable,active,deleted_at",
      )
      .is("deleted_at", null)
      .eq("active", true);
    productQuery = /^[0-9a-f-]{36}$/i.test(productKey)
      ? productQuery.eq("id", productKey)
      : productQuery.eq("catalog_id", productKey);
    const { data: product, error: productError } =
      await productQuery.maybeSingle();
    if (productError) throw productError;
    if (!product)
      throw new ApiError(
        "Product is unavailable. Refresh your bag.",
        400,
        "INVALID_SKU",
      );

    let variantQuery = admin
      .from("product_variants")
      .select(
        "id,sku,product_id,label,price_paise,weight_grams,stock_qty,active,deleted_at",
      )
      .is("deleted_at", null)
      .eq("active", true)
      .eq("product_id", product.id);
    variantQuery = /^[0-9a-f-]{36}$/i.test(variantKey)
      ? variantQuery.eq("id", variantKey)
      : variantQuery.eq("sku", variantKey);
    const { data: variant, error: variantError } =
      await variantQuery.maybeSingle();
    if (variantError) throw variantError;
    if (!variant)
      throw new ApiError(
        "Product option is unavailable. Refresh your bag.",
        400,
        "INVALID_VARIANT",
      );
    if (number(variant.stock_qty) < quantity)
      throw new ApiError("The selected item is out of stock.", 409);

    const { data: seller, error: sellerError } = await admin
      .from("seller_profiles")
      .select("studio_name,pickup_pincode")
      .eq("id", product.seller_id)
      .maybeSingle();
    if (sellerError) throw sellerError;

    const customization = record(raw.customizationPayload);
    result.push({
      compositeKey: text(raw.compositeKey),
      productId: productKey,
      variantId: variantKey,
      variantLabel: text(variant.label),
      title: text(product.title),
      imageUrl: text(product.image_url),
      sellerId: text(product.seller_id),
      sellerName: text(record(seller).studio_name, "Artisan Studio"),
      unitPriceInr: number(variant.price_paise) / 100,
      weightGrams: number(variant.weight_grams),
      quantity,
      fulfillmentType:
        product.fulfillment_type === "MADE_TO_ORDER"
          ? "MADE_TO_ORDER"
          : "READY_TO_SHIP",
      craftingLeadDays: number(product.crafting_lead_days),
      isCustomizable:
        Boolean(product.is_customizable) || Boolean(raw.giftBoxGroupId),
      giftBoxGroupId:
        typeof raw.giftBoxGroupId === "string" ? raw.giftBoxGroupId : null,
      giftBoxName: text(raw.giftBoxName) || undefined,
      customizationPayload: customization,
      databaseProductId: text(product.id),
      databaseVariantId: text(variant.id),
    });
  }
  return result;
}

async function getStorePolicy(): Promise<StorePolicy> {
  const { data, error } = await admin
    .from("store_policy")
    .select(
      "allow_hybrid_deposit,hybrid_min_order_paise,hybrid_deposit_percent,free_shipping_threshold_paise",
    )
    .eq("id", "main")
    .single();
  if (error) throw error;
  return {
    allowHybridDeposit: Boolean(data.allow_hybrid_deposit),
    hybridMinOrderInr: number(data.hybrid_min_order_paise) / 100,
    hybridDepositPercent: number(data.hybrid_deposit_percent),
    freeShippingThresholdInr: number(data.free_shipping_threshold_paise) / 100,
  };
}

async function evaluateCheckout(bodyValue: unknown) {
  const body = record(bodyValue);
  const pincode = requireText(body.pincode, "PIN code", 6);
  if (!isValidIndianPincode(pincode))
    throw new ApiError("Enter a valid 6-digit Indian PIN code.");
  if (body.shippingMode !== "CONSOLIDATED" && body.shippingMode !== "SPLIT") {
    throw new ApiError("Invalid shipping mode.");
  }
  const paymentMethod = body.paymentMethod;
  if (
    paymentMethod !== "PREPAID_RAZORPAY" &&
    paymentMethod !== "HYBRID_30_70" &&
    paymentMethod !== "COD"
  ) {
    throw new ApiError("Invalid payment method.");
  }
  const items = await loadCheckoutItems(body.items);
  const policy = await getStorePolicy();
  const totalWeight = items.reduce(
    (sum, item) => sum + item.weightGrams * item.quantity,
    0,
  );
  const pinInfo = lookupPincode(pincode, totalWeight);
  if (!pinInfo.serviceable)
    throw new ApiError(`PIN code ${pincode} is not serviceable.`);
  const evaluation = evaluateCartFulfillmentAndCod(
    items,
    pinInfo,
    body.shippingMode,
    policy,
  );
  const livePayments = Boolean(
    Deno.env.get("RAZORPAY_KEY_ID")?.trim() &&
    Deno.env.get("RAZORPAY_KEY_SECRET")?.trim(),
  );
  const preview =
    Deno.env.get("APP_ENV") === "development" && body.saturdayPreview === true;
  const saturday = evaluateSaturdayOffer(new Date(), !livePayments && preview);
  const discount = calculateSaturdayDiscountInr(
    evaluation.subtotalInr,
    saturday,
  );
  const grandTotalInr = Math.max(
    1,
    evaluation.grandTotalInr - discount.discountInr,
  );
  const adjusted = discount.discountInr
    ? {
        ...evaluation,
        grandTotalInr,
        hybridDepositInr: evaluation.hybridEligible
          ? Math.round((grandTotalInr * policy.hybridDepositPercent) / 100)
          : 0,
        hybridCodBalanceInr: evaluation.hybridEligible
          ? grandTotalInr -
            Math.round((grandTotalInr * policy.hybridDepositPercent) / 100)
          : 0,
      }
    : evaluation;
  const paymentCheck = validateCheckoutPaymentMethod(paymentMethod, adjusted);
  if (paymentCheck.ok === false) {
    throw new ApiError(paymentCheck.message, 400, paymentCheck.code);
  }
  return {
    items,
    pincode,
    shippingMode: body.shippingMode,
    paymentMethod: paymentMethod as PaymentMethod,
    policy,
    pinInfo,
    evaluation: adjusted,
    paymentCheck,
    saturdayDiscountInr: discount.discountInr,
    saturdayPromoCode: discount.promoCode,
  };
}

function orderNumber(): string {
  return `HC-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

function orderSummary(items: AuthoritativeItem[]): string {
  return items
    .map((item) => `${item.title} ×${item.quantity}`)
    .join(", ")
    .slice(0, 500);
}

function orderItemsRows(actorUserId: string, items: AuthoritativeItem[]) {
  return items.map((item) => ({
    seller_id: item.sellerId,
    product_id: item.databaseProductId,
    variant_id: item.databaseVariantId,
    fulfillment_type_snapshot: item.fulfillmentType,
    crafting_lead_days_snapshot: item.craftingLeadDays,
    customization_payload: safeCustomizationPayload(
      actorUserId,
      item.customizationPayload,
    ),
    unit_price_paise: Math.round(item.unitPriceInr * 100),
    quantity: item.quantity,
  }));
}

function safeCustomizationPayload(
  actorUserId: string,
  value: CartLineItem["customizationPayload"],
) {
  const payload = { ...value };
  delete payload.uploadedPhotoDataUrl;
  delete payload.photoMagicVerified;
  const photoNameValue: unknown = payload.uploadedPhotoName;
  const storagePathValue: unknown = payload.uploadedPhotoStoragePath;
  const photoName =
    typeof photoNameValue === "string" ? photoNameValue.trim() : "";
  const storagePath =
    typeof storagePathValue === "string" ? storagePathValue.trim() : "";
  if (Boolean(photoName) !== Boolean(storagePath)) {
    throw new ApiError("Re-upload the photo before placing this order.");
  }
  if (
    storagePath &&
    !new RegExp(
      `^${actorUserId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)$`,
      "i",
    ).test(storagePath)
  ) {
    throw new ApiError("Invalid photo upload reference.");
  }
  return payload;
}

async function persistOrder(
  actor: ActorContext,
  bodyValue: unknown,
  confirmed: boolean,
  existingOrderNumber?: string,
): Promise<JsonRecord> {
  const body = record(bodyValue);
  const checkout = await evaluateCheckout(body);
  const customerName = requireText(body.customerName, "recipient name", 100);
  if (customerName.length < 2) throw new ApiError("Enter the recipient name.");
  const deliveryDetails = orderDeliveryDetails(
    body,
    checkout.pincode,
    customerName,
  );
  const orderNo =
    existingOrderNumber ?? (text(body.orderNumber) || orderNumber());
  const { data: existing, error: existingError } = await admin
    .from("orders")
    .select("*")
    .eq("order_number", orderNo)
    .eq("customer_id", actor.userId)
    .maybeSingle();
  if (existingError) throw existingError;

  if (existing) {
    if (existing.status === "PENDING_PAYMENT") {
      throw new ApiError(
        "Payment must be verified before this order can be confirmed.",
        confirmed ? 409 : 402,
        "PAYMENT_VERIFICATION_REQUIRED",
      );
    }
    if (existing.status === "CONFIRMED") return existing as JsonRecord;
    throw new ApiError("This order cannot be confirmed.", 409);
  }

  if (!confirmed || checkout.paymentMethod !== "COD") {
    throw new ApiError(
      "A verified payment is required before placing this order.",
      402,
    );
  }

  const totalPaise = Math.round(checkout.evaluation.grandTotalInr * 100);
  const upfrontPaise = Math.round(checkout.paymentCheck.upfrontPaidInr * 100);
  const codPaise = Math.round(checkout.paymentCheck.codBalanceInr * 100);
  const deliveryText =
    checkout.shippingMode === "SPLIT" && checkout.evaluation.isMixedCart
      ? `2 Parcels: Ready by ${checkout.evaluation.split.readyToShipDateLabel} · Custom by ${checkout.evaluation.split.madeToOrderDateLabel}`
      : `All together by ${checkout.evaluation.consolidated.estimatedDateLabel}`;
  const { data: orderId, error: orderError } = await admin.rpc(
    "create_checkout_order",
    {
      p_order: {
        order_number: orderNo,
        customer_id: actor.userId,
        customer_name: customerName,
        customer_phone: deliveryDetails.customerPhone,
        dest_pincode: checkout.pincode,
        delivery_address_json: deliveryDetails.deliveryAddress,
        delivery_address_text: deliveryDetails.deliveryAddressText,
        shipping_mode: checkout.shippingMode,
        has_customizable_items: checkout.evaluation.hasCustomizableOrGiftBox,
        cod_eligible: checkout.evaluation.codEligible,
        payment_method: checkout.paymentMethod,
        total_paise: totalPaise,
        upfront_paid_paise: upfrontPaise,
        cod_balance_paise: codPaise,
        item_count: checkout.items.reduce(
          (sum, item) => sum + item.quantity,
          0,
        ),
        item_summary: orderSummary(checkout.items),
        estimated_delivery_text: deliveryText,
        status: "CONFIRMED",
      },
      p_items: orderItemsRows(actor.userId, checkout.items),
      p_payment_intents: [],
    },
  );
  if (orderError) throw orderError;
  const { data: order, error: fetchError } = await admin
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();
  if (fetchError) throw fetchError;
  return order as JsonRecord;
}

async function createPendingPayment(
  actor: ActorContext,
  bodyValue: unknown,
): Promise<JsonRecord> {
  const body = record(bodyValue);
  const checkout = await evaluateCheckout(body);
  if (checkout.paymentMethod === "COD")
    throw new ApiError("COD does not use online payment.", 400);
  const customerName = requireText(body.customerName, "recipient name", 100);
  if (customerName.length < 2) throw new ApiError("Enter the recipient name.");
  const deliveryDetails = orderDeliveryDetails(
    body,
    checkout.pincode,
    customerName,
  );
  const orderNo = orderNumber();
  const totalPaise = Math.round(checkout.evaluation.grandTotalInr * 100);
  const upfrontPaise = Math.round(checkout.paymentCheck.upfrontPaidInr * 100);
  const codPaise = Math.round(checkout.paymentCheck.codBalanceInr * 100);
  const deliveryText =
    checkout.shippingMode === "SPLIT" && checkout.evaluation.isMixedCart
      ? `2 Parcels: Ready by ${checkout.evaluation.split.readyToShipDateLabel} · Custom by ${checkout.evaluation.split.madeToOrderDateLabel}`
      : `All together by ${checkout.evaluation.consolidated.estimatedDateLabel}`;
  const amountPaise = upfrontPaise;
  const keyId = Deno.env.get("RAZORPAY_KEY_ID")?.trim() ?? "";
  const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET")?.trim() ?? "";
  let mode: "live" | "sandbox" = "live";
  let razorpayOrderId: string;
  if (keyId && keySecret) {
    const paymentResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: orderNo,
        notes: {
          pincode: checkout.pincode,
          paymentMethod: checkout.paymentMethod,
        },
      }),
    });
    const paymentData = record(await paymentResponse.json());
    if (!paymentResponse.ok || typeof paymentData.id !== "string") {
      throw new ApiError(
        text(
          record(paymentData.error).description,
          "Razorpay order creation failed.",
        ),
        502,
      );
    }
    razorpayOrderId = paymentData.id;
  } else {
    if (Deno.env.get("APP_ENV") !== "development") {
      throw new ApiError(
        "Live online payments are unavailable. Configure Razorpay credentials or use COD.",
        503,
      );
    }
    mode = "sandbox";
    razorpayOrderId = `order_rzp_test_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
  }

  const paymentIntents = [
    {
      kind:
        checkout.paymentMethod === "HYBRID_30_70"
          ? "DEPOSIT_30"
          : "FULL_PREPAID",
      razorpay_order_id: razorpayOrderId,
      amount_paise: amountPaise,
      status: "CREATED",
    },
    ...(checkout.paymentMethod === "HYBRID_30_70"
      ? [
          {
            kind: "COD_BALANCE_70",
            razorpay_order_id: null,
            amount_paise: codPaise,
            status: "CREATED",
          },
        ]
      : []),
  ];
  const { error: createError } = await admin.rpc("create_checkout_order", {
    p_order: {
      order_number: orderNo,
      customer_id: actor.userId,
      customer_name: customerName,
      customer_phone: deliveryDetails.customerPhone,
      dest_pincode: checkout.pincode,
      delivery_address_json: deliveryDetails.deliveryAddress,
      delivery_address_text: deliveryDetails.deliveryAddressText,
      shipping_mode: checkout.shippingMode,
      has_customizable_items: checkout.evaluation.hasCustomizableOrGiftBox,
      cod_eligible: checkout.evaluation.codEligible,
      payment_method: checkout.paymentMethod,
      total_paise: totalPaise,
      upfront_paid_paise: upfrontPaise,
      cod_balance_paise: codPaise,
      item_count: checkout.items.reduce((sum, item) => sum + item.quantity, 0),
      item_summary: orderSummary(checkout.items),
      estimated_delivery_text: deliveryText,
      status: "PENDING_PAYMENT",
    },
    p_items: orderItemsRows(actor.userId, checkout.items),
    p_payment_intents: paymentIntents,
  });
  if (createError) throw createError;

  return {
    mode,
    keyId: mode === "live" ? keyId : undefined,
    razorpayOrderId,
    orderNumber: orderNo,
    amountInr: amountPaise / 100,
    amountPaise,
    currency: "INR",
    upiUri:
      mode === "sandbox"
        ? buildUpiIntentUri({ amountInr: amountPaise / 100, orderRef: orderNo })
        : undefined,
    pinInfo: checkout.pinInfo,
    evaluation: checkout.evaluation,
    saturdayDiscountInr: checkout.saturdayDiscountInr,
    saturdayPromoCode: checkout.saturdayPromoCode,
    upfrontPaidInr: amountPaise / 100,
    codBalanceInr: checkout.paymentCheck.codBalanceInr,
  };
}

async function verifyPayment(
  actor: ActorContext,
  value: unknown,
): Promise<JsonRecord> {
  const body = record(value);
  const deliveryDetails = orderDeliveryDetails(
    body,
    undefined,
    typeof body.customerName === "string" ? body.customerName : undefined,
  );
  const razorpayOrderId = requireText(
    body.razorpayOrderId,
    "payment order ID",
    120,
  );
  const { data: intent, error: intentError } = await admin
    .from("payment_intents")
    .select(
      "id,order_id,amount_paise,status,razorpay_payment_id,orders!inner(id,customer_id,order_number,cod_balance_paise,status,customer_phone,delivery_address_json,delivery_address_text)",
    )
    .eq("razorpay_order_id", razorpayOrderId)
    .maybeSingle();
  if (intentError) throw intentError;
  if (!intent || text(record(intent.orders).customer_id) !== actor.userId) {
    throw new ApiError("Payment session expired or not found.", 404);
  }
  if (intent.status === "CAPTURED") {
    if (text(record(intent.orders).status) === "CANCELLED") {
      throw new ApiError(
        "This order was cancelled after payment capture. Contact support if you need help with a refund.",
        409,
        "ORDER_CANCELLED",
      );
    }
    return {
      verified: true,
      mode: "live",
      orderNumber: text(record(intent.orders).order_number),
      paymentId: text(intent.razorpay_payment_id),
      amountPaidInr: number(intent.amount_paise) / 100,
      codBalanceInr: number(record(intent.orders).cod_balance_paise) / 100,
    };
  }

  const isSandbox = razorpayOrderId.startsWith("order_rzp_test_");
  let paymentId = text(body.razorpayPaymentId);
  const rail = text(body.paymentRail, "GPAY") as PaymentRail;
  const allowedRails: PaymentRail[] = [
    "GPAY",
    "PHONEPE",
    "PAYTM",
    "UPI_ID",
    "CARD",
    "NETBANKING",
    "RAZORPAY_EXPRESS",
  ];
  if (!allowedRails.includes(rail)) throw new ApiError("Invalid payment rail.");
  if (isSandbox) {
    if (Deno.env.get("APP_ENV") !== "development") {
      throw new ApiError(
        "Sandbox payments are disabled outside development.",
        503,
      );
    }
    if (rail === "UPI_ID" && !isValidUpiId(text(body.upiId))) {
      throw new ApiError("Enter a valid UPI ID.");
    }
    if (rail === "CARD") {
      const card = validateSandboxCardInput(
        text(body.cardNumber),
        text(body.cardExpiry),
        text(body.cardCvv),
      );
      if (!card.valid)
        throw new ApiError(card.error ?? "Check your card details.");
    }
    if (rail === "NETBANKING" && text(body.bankName).trim().length < 2) {
      throw new ApiError("Select your bank to continue.");
    }
    paymentId = paymentId || `pay_${crypto.randomUUID()}`;
  } else {
    const keyId = Deno.env.get("RAZORPAY_KEY_ID")?.trim() ?? "";
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET")?.trim() ?? "";
    const signature = requireText(
      body.razorpaySignature,
      "payment signature",
      128,
    );
    if (!/^[\da-f]{64}$/i.test(signature))
      throw new ApiError("Invalid payment signature.");
    paymentId = requireText(body.razorpayPaymentId, "payment ID", 120);
    if (!keyId || !keySecret)
      throw new ApiError("Payment verification is unavailable.", 503);
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(keySecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const expected = new Uint8Array(
      await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(`${razorpayOrderId}|${paymentId}`),
      ),
    );
    const actual = Uint8Array.from(signature.match(/.{1,2}/g) ?? [], (part) =>
      Number.parseInt(part, 16),
    );
    let mismatch = expected.length ^ actual.length;
    for (
      let index = 0;
      index < Math.max(expected.length, actual.length);
      index += 1
    ) {
      mismatch |= (expected[index] ?? 0) ^ (actual[index] ?? 0);
    }
    if (mismatch !== 0) {
      throw new ApiError(
        "Payment signature mismatch. Order was not confirmed.",
      );
    }
    const paymentResponse = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}` },
      },
    );
    const paymentData = record(await paymentResponse.json());
    if (!paymentResponse.ok) {
      throw new ApiError(
        text(
          record(paymentData.error).description,
          "Could not verify payment status.",
        ),
        502,
      );
    }
    if (
      paymentData.order_id !== razorpayOrderId ||
      number(paymentData.amount) !== number(intent.amount_paise) ||
      paymentData.currency !== "INR" ||
      paymentData.status !== "captured"
    ) {
      throw new ApiError(
        "The payment has not been captured for this order.",
        402,
      );
    }
  }

  if (deliveryDetails.provided) {
    const deliveryUpdate: JsonRecord = {};
    if (deliveryDetails.customerPhone !== null) {
      deliveryUpdate.customer_phone = deliveryDetails.customerPhone;
    }
    if (deliveryDetails.deliveryAddress !== null) {
      deliveryUpdate.delivery_address_json = deliveryDetails.deliveryAddress;
    }
    if (deliveryDetails.deliveryAddressText !== null) {
      deliveryUpdate.delivery_address_text =
        deliveryDetails.deliveryAddressText;
    }
    const { data: updatedOrder, error: addressUpdateError } = await admin
      .from("orders")
      .update(deliveryUpdate)
      .eq("id", text(record(intent.orders).id))
      .eq("customer_id", actor.userId)
      .eq("status", "PENDING_PAYMENT")
      .select("id")
      .maybeSingle();
    if (addressUpdateError) throw addressUpdateError;
    if (!updatedOrder) {
      throw new ApiError(
        "The delivery address could not be saved to this pending order.",
        409,
        "ORDER_ADDRESS_UPDATE_FAILED",
      );
    }
  }

  const { data: capturedRows, error: captureError } = await admin.rpc(
    "capture_checkout_payment",
    {
      p_razorpay_order_id: razorpayOrderId,
      p_razorpay_payment_id: paymentId,
    },
  );
  if (captureError) {
    const message = text(record(captureError).message);
    if (message.includes("ORDER_CANCELLED")) {
      throw new ApiError(
        "This order was cancelled while payment was processing and will remain cancelled. If you were charged, contact support for a refund.",
        409,
        "ORDER_CANCELLED",
      );
    }
    if (
      message.includes("PAYMENT_INTENT_CANNOT_BE_CAPTURED") ||
      message.includes("ORDER_NOT_PENDING_PAYMENT")
    ) {
      throw new ApiError(
        "This payment can no longer be applied to the order.",
        409,
        "PAYMENT_NOT_APPLICABLE",
      );
    }
    throw captureError;
  }
  const captured = Array.isArray(capturedRows) ? capturedRows[0] : capturedRows;
  if (!captured)
    throw new Error("Payment capture transaction returned no order.");
  return {
    verified: true,
    mode: isSandbox ? "sandbox" : "live",
    orderNumber: text(captured.order_number),
    paymentId,
    paymentRail: rail,
    amountPaidInr: number(captured.amount_paise) / 100,
    codBalanceInr: number(captured.cod_balance_paise) / 100,
  };
}

async function createPhotoSignedUrl(
  actor: AuthenticatedActor,
  value: unknown,
): Promise<JsonRecord> {
  if (actor.roles.includes("ADMIN") && !actor.aal2)
    throw new ApiError("Not found.", 404);
  const body = record(value);
  const orderId = requireText(body.orderId, "order ID", 80);
  const storagePath = requireText(body.storagePath, "photo path", 200);
  const { data: order, error: orderError } = await admin
    .from("orders")
    .select("id,customer_id")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) throw new ApiError("Not found.", 404);

  const { data: itemRows, error: itemsError } = await admin
    .from("order_items")
    .select("seller_id,customization_payload")
    .eq("order_id", orderId);
  if (itemsError) throw itemsError;
  const matchingItems = (itemRows ?? []).filter(
    (item) =>
      text(
        record(record(item).customization_payload).uploadedPhotoStoragePath,
      ) === storagePath,
  );
  if (matchingItems.length === 0) throw new ApiError("Not found.", 404);

  const sellerProfileIds = [
    ...new Set(
      matchingItems.map((item) => text(record(item).seller_id)).filter(Boolean),
    ),
  ];
  const { data: sellers, error: sellersError } = await admin
    .from("seller_profiles")
    .select("user_id,status")
    .in("id", sellerProfileIds);
  if (sellersError) throw sellersError;
  const sellerUserIds = (sellers ?? [])
    .filter((seller) => record(seller).status === "APPROVED")
    .map((seller) => text(record(seller).user_id))
    .filter(Boolean);

  if (
    !can(actor, "order:read", {
      customerId: text(record(order).customer_id),
      sellerIds: sellerUserIds,
    })
  ) {
    throw new ApiError("Not found.", 404);
  }

  const { data, error } = await admin.storage
    .from("customer-uploads")
    .createSignedUrl(storagePath, 300);
  if (error) throw error;
  return { signedUrl: data.signedUrl, expiresInSeconds: 300 };
}

async function adminClient(request: Request): Promise<ActorContext> {
  return requireRole(request, "ADMIN");
}

function throwCancellationRpcError(error: unknown): never {
  const code = text(record(error).code);
  const message = text(record(error).message);
  if (code === "P0002" || message.includes("ORDER_NOT_FOUND")) {
    throw new ApiError("Not found.", 404, "ORDER_NOT_FOUND");
  }
  if (message.includes("ADMIN_AAL2_REQUIRED")) {
    throw new ApiError(
      "MFA is required to cancel orders as an administrator.",
      403,
      "MFA_REQUIRED",
    );
  }
  if (message.includes("ORDER_CHANGED")) {
    throw new ApiError(
      "This order changed before cancellation could be completed. Its latest status has been refreshed.",
      409,
      "ORDER_CHANGED",
    );
  }
  if (message.includes("PAYMENT_ALREADY_CAPTURED")) {
    throw new ApiError(
      "Payment was captured before cancellation. The order was not cancelled; refresh its status.",
      409,
      "PAYMENT_ALREADY_CAPTURED",
    );
  }
  if (message.includes("ORDER_NOT_CANCELLABLE")) {
    throw new ApiError(
      "This order can no longer be cancelled.",
      409,
      "ORDER_NOT_CANCELLABLE",
    );
  }
  throw error;
}

async function sellerProfile(actor: ActorContext) {
  const { data, error } = await admin
    .from("seller_profiles")
    .select("id,status")
    .eq("user_id", actor.userId)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.status !== "APPROVED")
    throw new ApiError("Not found.", 404);
  return data;
}

async function execute(
  path: string,
  query: JsonRecord,
  body: unknown,
  request: Request,
): Promise<Response> {
  const input = record(body);

  if (path === "/api/health") {
    return response({
      status: "ok",
      service: "supabase-edge-api",
      timestamp: new Date().toISOString(),
    });
  }
  if (path === "/api/maps/config") {
    const apiKey = Deno.env.get("GOOGLE_MAPS_API_KEY")?.trim() ?? "";
    return response({ configured: Boolean(apiKey), apiKey: apiKey || null });
  }
  if (path === "/api/offers/saturday") {
    const preview =
      Deno.env.get("APP_ENV") === "development" && query.preview === "saturday";
    return response(evaluateSaturdayOffer(new Date(), preview));
  }
  if (path === "/api/logistics/serviceability") {
    const pincode = text(query.pincode).trim();
    const result = lookupPincode(pincode, number(query.weightGrams, 500));
    return response(result);
  }
  if (path === "/api/uploads/validate-photo") {
    const actor = await getActor(request);
    const name = requireText(input.fileName, "file name", 120);
    if (
      !Number.isInteger(input.sizeBytes) ||
      number(input.sizeBytes) <= 0 ||
      number(input.sizeBytes) > 4 * 1024 * 1024
    ) {
      throw new ApiError("Invalid photo metadata or file exceeds 4MB limit.");
    }
    const encoded = requireText(input.base64File, "image file", 5_600_000);
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    } catch {
      throw new ApiError("Unable to decode uploaded image.");
    }
    if (bytes.length !== number(input.sizeBytes))
      throw new ApiError("Uploaded image size did not match.");
    const validation = validateImageMagicBytes(bytes);
    if (!validation.valid)
      throw new ApiError(validation.reason ?? "Invalid image.");
    const detectedMime = validation.detectedMime;
    if (!detectedMime) throw new ApiError("Unsupported image type.");
    let cleanedBytes: Uint8Array;
    try {
      cleanedBytes = stripImageMetadata(bytes, detectedMime);
    } catch (error) {
      throw new ApiError(
        error instanceof Error ? error.message : "Malformed image.",
      );
    }
    const extension =
      detectedMime === "image/jpeg"
        ? "jpg"
        : detectedMime === "image/png"
          ? "png"
          : "webp";
    const storagePath = `${actor.userId}/${crypto.randomUUID()}.${extension}`;
    const uploadBuffer = new ArrayBuffer(cleanedBytes.length);
    new Uint8Array(uploadBuffer).set(cleanedBytes);
    const { error: uploadError } = await admin.storage
      .from("customer-uploads")
      .upload(storagePath, new Blob([uploadBuffer], { type: detectedMime }), {
        cacheControl: "0",
        contentType: detectedMime,
        upsert: false,
      });
    if (uploadError) throw uploadError;
    return response({
      verified: true,
      detectedMime,
      storagePath,
      exifStripped: true,
      storageTier: "private-supabase-storage",
      fileName: name.replace(/[\\/\x00-\x1f]/g, "_"),
    });
  }
  if (path === "/api/uploads/signed-url") {
    return response(await createPhotoSignedUrl(await getActor(request), body));
  }
  if (path === "/api/checkout/validate") {
    const checkout = await evaluateCheckout(body);
    orderDeliveryDetails(
      body,
      checkout.pincode,
      typeof record(body).customerName === "string"
        ? text(record(body).customerName)
        : undefined,
    );
    const orderNo = orderNumber();
    return response({
      verified: true,
      orderNumber: orderNo,
      pinInfo: checkout.pinInfo,
      evaluation: checkout.evaluation,
      saturdayDiscountInr: checkout.saturdayDiscountInr,
      saturdayPromoCode: checkout.saturdayPromoCode,
      upfrontPaidInr: checkout.paymentCheck.upfrontPaidInr,
      codBalanceInr: checkout.paymentCheck.codBalanceInr,
    });
  }
  if (path === "/api/payments/config") {
    const keyId = Deno.env.get("RAZORPAY_KEY_ID")?.trim() ?? "";
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET")?.trim() ?? "";
    const live = Boolean(keyId && keySecret);
    const sandboxAllowed = Deno.env.get("APP_ENV") === "development";
    return response({
      gateway: "razorpay",
      mode: live ? "live" : sandboxAllowed ? "sandbox" : "unavailable",
      keyId: live ? keyId : null,
      supportedRails: [
        "GPAY",
        "PHONEPE",
        "PAYTM",
        "UPI_ID",
        "CARD",
        "NETBANKING",
        "RAZORPAY_EXPRESS",
        "COD",
      ],
    });
  }
  if (path === "/api/payments/create-order") {
    return response(await createPendingPayment(await getActor(request), body));
  }
  if (path === "/api/payments/verify") {
    return response(await verifyPayment(await getActor(request), body));
  }
  if (path === "/api/orders/create") {
    const actor = await getActor(request);
    const order = await persistOrder(actor, body, true);
    return response({ order });
  }
  if (path === "/api/orders/cancel") {
    const actor = await getActor(request);
    const hasAdminRole = actor.roles.includes("ADMIN");
    if (hasAdminRole && !actor.aal2) {
      throw new ApiError(
        "MFA is required to cancel orders as an administrator.",
        403,
        "MFA_REQUIRED",
      );
    }

    const orderId = requireText(input.orderId, "order ID", 80);
    const expectedStatus = text(input.expectedStatus) as OrderStatus;
    if (!isCancellableOrderStatus(expectedStatus)) {
      throw new ApiError(
        "This order can no longer be cancelled.",
        409,
        "ORDER_NOT_CANCELLABLE",
      );
    }

    const { data: order, error: orderError } = await admin
      .from("orders")
      .select("customer_id,status")
      .eq("id", orderId)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) throw new ApiError("Not found.", 404, "ORDER_NOT_FOUND");

    const customerId = text(record(order).customer_id);
    const status = text(record(order).status) as OrderStatus;
    const isOwnerCustomer =
      actor.roles.includes("CUSTOMER") && customerId === actor.userId;
    const isAuthorizedAdmin = hasAdminRole && actor.aal2;
    if (!isOwnerCustomer && !isAuthorizedAdmin) {
      throw new ApiError("Not found.", 404, "ORDER_NOT_FOUND");
    }
    if (!isCancellableOrderStatus(status)) {
      throw new ApiError(
        "This order can no longer be cancelled.",
        409,
        "ORDER_NOT_CANCELLABLE",
      );
    }
    if (status !== expectedStatus) {
      throw new ApiError(
        "This order changed before cancellation could be completed. Its latest status has been refreshed.",
        409,
        "ORDER_CHANGED",
      );
    }
    if (!can(actor, "order:cancel", { customerId, status })) {
      throw new ApiError("Not found.", 404, "ORDER_NOT_FOUND");
    }

    const { data: cancelledStatus, error: cancelError } = await admin.rpc(
      "cancel_checkout_order",
      {
        p_order_id: orderId,
        p_actor_user_id: actor.userId,
        p_expected_status: expectedStatus,
        p_actor_aal2: actor.aal2,
      },
    );
    if (cancelError) throwCancellationRpcError(cancelError);
    return response({ ok: true, status: cancelledStatus });
  }
  if (path === "/api/orders/update-status") {
    const actor = await getActor(request);
    const orderId = requireText(input.orderId, "order ID", 80);
    const status = input.status as OrderStatus;
    const expectedStatus = input.expectedStatus as OrderStatus;
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        orderId,
      )
    ) {
      throw new ApiError("Invalid order ID.");
    }
    if (!["CRAFTING", "SHIPPED", "DELIVERED"].includes(status)) {
      throw new ApiError("Invalid order status.");
    }
    if (!["CONFIRMED", "CRAFTING", "SHIPPED"].includes(expectedStatus)) {
      throw new ApiError("Invalid expected order status.");
    }
    const isAdmin = actor.roles.includes("ADMIN") && actor.aal2;
    if (
      !isAdmin &&
      (!actor.roles.includes("SELLER") || !actor.sellerApproved)
    ) {
      throw new ApiError("Not found.", 404);
    }
    if (!isAdmin) {
      if (!["CRAFTING", "SHIPPED", "DELIVERED"].includes(status)) {
        throw new ApiError("Not found.", 404);
      }
      const seller = await sellerProfile(actor);
      const { data: assigned, error: assignedError } = await admin
        .from("order_items")
        .select("order_id")
        .eq("order_id", orderId)
        .eq("seller_id", seller.id)
        .limit(1)
        .maybeSingle();
      if (assignedError) throw assignedError;
      if (!assigned) throw new ApiError("Not found.", 404);
    }
    const { error } = await admin.rpc("advance_order_fulfillment_status", {
      p_order_id: orderId,
      p_expected_status: expectedStatus,
      p_next_status: status,
    });
    if (error) {
      if (text(record(error).message).includes("ORDER_NOT_FOUND")) {
        throw new ApiError("Not found.", 404);
      }
      if (text(record(error).message).includes("ORDER_STATUS_CONFLICT")) {
        throw new ApiError("Order status changed. Refresh and try again.", 409);
      }
      throw error;
    }
    return response({ ok: true });
  }
  if (path === "/api/orders/seller") {
    const actor = await requireRole(request, "SELLER");
    const seller = await sellerProfile(actor);
    const { data: itemRows, error: itemsError } = await admin
      .from("order_items")
      .select("order_id")
      .eq("seller_id", seller.id);
    if (itemsError) throw itemsError;
    const orderIds = [
      ...new Set((itemRows ?? []).map((row) => text(record(row).order_id))),
    ];
    if (!orderIds.length) return response({ orders: [] });
    const { data, error } = await admin
      .from("orders")
      .select(
        "id,order_number,customer_id,customer_name,dest_pincode,shipping_mode,has_customizable_items,cod_eligible,payment_method,total_paise,upfront_paid_paise,cod_balance_paise,item_count,item_summary,estimated_delivery_text,status,created_at",
      )
      .in("id", orderIds)
      .neq("status", "PENDING_PAYMENT")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return response({ orders: data ?? [] });
  }
  if (path === "/api/corporate-quotes/create") {
    const actor = await getActor(request);
    const payload = {
      requester_id: actor.userId,
      company_name: requireText(input.companyName, "company name", 120),
      contact_name: requireText(input.contactName, "contact name", 100),
      occasion: requireText(input.occasion, "occasion", 80),
      quantity: Math.max(1, Math.floor(number(input.quantity))),
      budget_per_box_paise: Math.max(
        0,
        Math.round(number(input.budgetPerBoxInr) * 100),
      ),
      delivery_pincode: requireText(input.deliveryPincode, "delivery PIN", 6),
      notes: text(input.notes).slice(0, 600),
    };
    if (!isValidIndianPincode(payload.delivery_pincode))
      throw new ApiError("Enter a valid delivery PIN.");
    const { error } = await admin.from("corporate_quotes").insert(payload);
    if (error) throw error;
    return response({ ok: true });
  }
  if (path === "/api/admin/corporate-quotes/update-status") {
    await adminClient(request);
    const quoteId = requireText(input.quoteId, "quote ID", 80);
    if (
      !["NEW", "REVIEWING", "QUOTED", "CLOSED"].includes(text(input.status))
    ) {
      throw new ApiError("Invalid quote status.");
    }
    const { error } = await admin
      .from("corporate_quotes")
      .update({ status: input.status })
      .eq("id", quoteId);
    if (error) throw error;
    return response({ ok: true });
  }
  if (path === "/api/seller/products/create") {
    const actor = await requireRole(request, "SELLER");
    const seller = await sellerProfile(actor);
    const title = requireText(input.title, "product title", 120);
    const productId = crypto.randomUUID();
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${productId.slice(0, 8)}`;
    const { data: product, error: productError } = await admin
      .from("products")
      .insert({
        seller_id: seller.id,
        slug,
        title,
        category: input.category,
        fulfillment_type: input.fulfillmentType,
        crafting_lead_days: Math.max(
          0,
          Math.floor(number(input.craftingLeadDays)),
        ),
        gift_box_eligible: input.giftBoxEligible === true,
        gift_box_size_slot: input.giftBoxSizeSlot,
        is_customizable: input.isCustomizable === true,
        active: true,
      })
      .select("id")
      .single();
    if (productError) throw productError;
    const { error: variantError } = await admin
      .from("product_variants")
      .insert({
        product_id: product.id,
        sku: `sku-${productId}`,
        label: "Studio Edition",
        price_paise: Math.round(number(input.priceInr) * 100),
        stock_qty: Math.max(0, Math.floor(number(input.stockQty))),
      });
    if (variantError) throw variantError;
    return response({ ok: true, productId: product.id });
  }
  if (path === "/api/seller/products/update") {
    const actor = await requireRole(request, "SELLER");
    const seller = await sellerProfile(actor);
    const productId = requireText(input.productId, "product ID", 80);
    const variantId = requireText(input.variantId, "variant ID", 80);
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        productId,
      ) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        variantId,
      )
    ) {
      throw new ApiError("Invalid product or variant ID.");
    }
    if (typeof input.active !== "boolean") {
      throw new ApiError("Invalid product active status.");
    }
    const stockQty = number(input.stockQty, -1);
    if (!Number.isInteger(stockQty) || stockQty < 0 || stockQty > 10000) {
      throw new ApiError("Stock must be a whole number between 0 and 10,000.");
    }
    const { error } = await admin.rpc("update_seller_product_listing", {
      p_seller_profile_id: seller.id,
      p_product_id: productId,
      p_variant_id: variantId,
      p_active: input.active,
      p_stock_qty: stockQty,
    });
    if (error) {
      if (
        text(record(error).message).includes("PRODUCT_NOT_FOUND") ||
        text(record(error).message).includes("VARIANT_NOT_FOUND")
      ) {
        throw new ApiError("Not found.", 404);
      }
      throw error;
    }
    return response({ ok: true });
  }
  if (path === "/api/seller/onboarding") {
    const actor = await getActor(request);
    const studioName = requireText(input.studioName, "studio name", 100);
    const pickupPincode = requireText(input.pickupPincode, "pickup PIN", 6);
    if (!isValidIndianPincode(pickupPincode))
      throw new ApiError("Enter a valid pickup PIN.");
    const { error } = await admin.from("seller_profiles").insert({
      user_id: actor.userId,
      studio_name: studioName,
      pickup_pincode: pickupPincode,
      status: "PENDING",
    });
    if (error) throw error;
    return response({ ok: true });
  }
  if (path === "/api/admin/sellers/approve") {
    await adminClient(request);
    const targetUid = requireText(input.targetUid, "seller user ID", 80);
    const approved = input.approved === true;
    const { data: seller, error: sellerError } = await admin
      .from("seller_profiles")
      .update({ status: approved ? "APPROVED" : "SUSPENDED" })
      .eq("user_id", targetUid)
      .select("user_id")
      .maybeSingle();
    if (sellerError) throw sellerError;
    if (!seller) throw new ApiError("Not found.", 404);
    if (approved) {
      const { error } = await admin
        .from("user_roles")
        .upsert({ user_id: targetUid, role: "SELLER" });
      if (error) throw error;
    } else {
      const { error } = await admin
        .from("user_roles")
        .delete()
        .eq("user_id", targetUid)
        .eq("role", "SELLER");
      if (error) throw error;
    }
    return response({ ok: true });
  }
  if (path === "/api/admin/store-policy/update") {
    await adminClient(request);
    const { error } = await admin
      .from("store_policy")
      .update({
        allow_hybrid_deposit: input.allowHybridDeposit === true,
        hybrid_min_order_paise: Math.round(
          number(input.hybridMinOrderInr) * 100,
        ),
        hybrid_deposit_percent: Math.round(number(input.hybridDepositPercent)),
        free_shipping_threshold_paise: Math.round(
          number(input.freeShippingThresholdInr) * 100,
        ),
      })
      .eq("id", "main");
    if (error) throw error;
    return response({ ok: true });
  }
  if (path === "/api/notifications/subscribe") {
    const email = requireText(input.email, "email", 180).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
      throw new ApiError("Please enter a valid email address.");
    const { data, error } = await admin
      .from("notification_subscribers")
      .upsert(
        {
          email,
          notify_new_products: input.notifyNewProducts !== false,
          notify_saturday_offers: input.notifySaturdayOffers !== false,
          notify_blog_stories: input.notifyBlogStories === true,
          unsubscribed_at: null,
        },
        { onConflict: "email" },
      )
      .select(
        "email,notify_new_products,notify_saturday_offers,notify_blog_stories,subscribed_at",
      )
      .single();
    if (error) throw error;
    const saturday = evaluateSaturdayOffer(new Date());
    const newest = INITIAL_CATALOG[1] ?? INITIAL_CATALOG[0];
    const emailPreview = {
      subject: `Welcome to Handicraft Alerts · ${saturday.activeOffer.promoCode} Every Saturday & New Arrivals`,
      summary: `You're on the list! Latest studio arrival: ${newest.title}. Next automatic Saturday 15% OFF drop: ${saturday.nextSaturdayLabel}.`,
    };
    const webhook = Deno.env.get("EMAIL_WEBHOOK_URL")?.trim();
    if (webhook) {
      const webhookResponse = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: email, ...emailPreview }),
      });
      if (!webhookResponse.ok)
        throw new ApiError("Email notification service is unavailable.", 502);
    }
    const { count, error: countError } = await admin
      .from("notification_subscribers")
      .select("id", { count: "exact", head: true })
      .is("unsubscribed_at", null);
    if (countError) throw countError;
    return response({
      ok: true,
      deliveryMode: webhook ? "live" : "recorded",
      totalSubscribers: count ?? 0,
      subscription: data,
      emailPreview,
    });
  }
  if (path === "/api/notifications/summary") {
    const { count, error } = await admin
      .from("notification_subscribers")
      .select("id", { count: "exact", head: true })
      .is("unsubscribed_at", null);
    if (error) throw error;
    const saturday = evaluateSaturdayOffer(new Date());
    return response({
      subscriberCount: count ?? 0,
      saturdayOfferLive: saturday.isSaturdayLive,
      nextSaturdayLabel: saturday.nextSaturdayLabel,
      latestProductsCount: INITIAL_CATALOG.length,
    });
  }
  if (path === "/api/chat") {
    const messages = input.messages;
    if (
      !Array.isArray(messages) ||
      messages.length < 1 ||
      messages.length > 20
    ) {
      throw new ApiError(
        "Please enter a message to ask the Handicraft Helpline.",
      );
    }
    const catalogSummary = INITIAL_CATALOG.filter((product) => product.active)
      .map(
        (product) =>
          `- ${product.title} (${product.category}; ${product.variants.map((variant) => `₹${variant.priceInr}`).join("–")})`,
      )
      .join("\n");
    const result = await generateOpenRouterReply({
      apiKey: Deno.env.get("OPENROUTER_API_KEY"),
      httpReferer: Deno.env.get("APP_URL"),
      messages: [
        {
          role: "system",
          content: `You are a concise, friendly Handicraft customer helpline. Use only these catalog facts and never confirm client-provided prices, stock, COD eligibility, ETAs, or order status.\n${catalogSummary}`,
        },
        ...messages.slice(-12).map((message) => ({
          role:
            record(message).role === "model"
              ? ("assistant" as const)
              : ("user" as const),
          content: text(record(message).text),
        })),
      ],
      fastMode: input.fastMode === true,
    });
    return response(result);
  }
  if (path === "/api/maps/grounding") {
    const queryText = requireText(input.query, "map query", 300);
    const city = text(input.city).trim() || "India";
    const pincode = text(input.pincode).trim();
    if (pincode && !isValidIndianPincode(pincode)) {
      throw new ApiError("Enter a valid 6-digit Indian PIN code.");
    }
    const activeLocation = `${city}${pincode ? `, PIN ${pincode}` : ""}, India`;
    const prompt = `Active location (use this plain-text city/PIN as the grounding anchor): ${activeLocation}. For someone shopping or shipping handcrafted Indian gifts there: ${queryText}. Provide concise, practical local craft studio and courier recommendations in 3-4 sentences.`;

    const result = await generateOpenRouterReply({
      apiKey: Deno.env.get("OPENROUTER_API_KEY"),
      httpReferer: Deno.env.get("APP_URL"),
      messages: [
        {
          role: "system",
          content:
            "You are a concise, helpful Indian handicraft studio and shipping guide. Give practical local craft area and courier recommendations without inventing fake store phone numbers or prices.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      fastMode: true,
    });

    const mapsSearchQuery = encodeURIComponent(
      city !== "India"
        ? `${queryText} in ${city}, India`
        : `${queryText} India`,
    );

    return response({
      text:
        result.reply || "No local guide details were returned for this query.",
      places: [
        {
          title: `Open "${queryText}" in ${city} on Google Maps`,
          uri: `https://www.google.com/maps/search/?api=1&query=${mapsSearchQuery}`,
        },
      ],
    });
  }
  if (
    path === "/api/auth/register" ||
    path === "/api/auth/login" ||
    path === "/api/auth/otp/send" ||
    path === "/api/auth/otp/verify" ||
    path === "/api/auth/me"
  ) {
    throw new ApiError(
      "Authentication is managed directly by Supabase Auth.",
      410,
    );
  }

  throw new ApiError("API route not found.", 404);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST")
    return response({ error: "Method not allowed." }, 405);

  try {
    const envelope = record(await request.json());
    const path = text(envelope.path);
    if (!path.startsWith("/api/")) throw new ApiError("Invalid API path.");
    const query = record(envelope.query);
    await applyRateLimit(path, request);
    return await execute(path, query, envelope.body, request);
  } catch (error) {
    if (error instanceof ApiError) {
      return response(
        { error: error.message, code: error.code },
        error.status,
        error.retryAfterSeconds
          ? { "Retry-After": String(error.retryAfterSeconds) }
          : {},
      );
    }
    console.error("storefront-api request failed:", error);
    return response({ error: "The request could not be completed." }, 500);
  }
});
