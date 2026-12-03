import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Minus,
  Package,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import {
  evaluateCartFulfillmentAndCod,
  formatInr,
  getProductDeliveryDateLabel,
  isValidIndianPincode,
} from "../domain/commerce";
import { getPaymentRailLabel } from "../domain/paymentRails";
import {
  calculateSaturdayDiscountInr,
  type SaturdayOfferStatus,
} from "../domain/saturdayOffers";
import { PincodeChecker } from "./PincodeChecker";
import {
  PaymentGatewayModal,
  type GatewaySessionData,
} from "./PaymentGatewayModal";
import { useAuth } from "../context/AuthContext";
import type {
  CartLineItem,
  OrderRecord,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  SavedAddress,
  ShippingMode,
} from "../domain/types";
import { apiFetch } from "../lib/supabaseApi";

export interface CartDrawerProps {
  open: boolean;
  items: CartLineItem[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  selectedAddress: SavedAddress | null;
  onOpenAddressManager: () => void;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onClose: () => void;
  onUpdateQty: (compositeKey: string, delta: number) => void;
  onRemoveItem: (compositeKey: string) => void;
  onClearCart: () => void;
  onOpenWorkspace: () => void;
  saturdayOffer: SaturdayOfferStatus;
  fullPage?: boolean;
  savedAddresses?: SavedAddress[];
  onSelectAddress?: (address: SavedAddress) => void | Promise<void>;
  onOrderConfirmed?: () => void;
}

interface PendingCheckoutContext {
  orderNumber: string;
  buyerName: string;
  activePin: string;
  shippingMode: ShippingMode;
  effectivePaymentMethod: PaymentMethod;
  evaluation: ReturnType<typeof evaluateCartFulfillmentAndCod>;
  upfrontPaidInr: number;
  codBalanceInr: number;
}

export function CartDrawer({
  open,
  items,
  pincode,
  pinInfo,
  selectedAddress,
  onOpenAddressManager,
  onPincodeChecked,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOpenWorkspace,
  saturdayOffer,
  fullPage = false,
  savedAddresses = [],
  onSelectAddress,
  onOrderConfirmed,
}: CartDrawerProps) {
  const {
    user,
    credentialUser,
    isAuthenticated,
    profile,
    storePolicy,
    saveOrder,
    openAuthModal,
  } = useAuth();
  const [shippingMode, setShippingMode] =
    useState<ShippingMode>("CONSOLIDATED");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("PREPAID_RAZORPAY");
  const [customerName, setCustomerName] = useState(
    profile?.displayName ||
      user?.displayName ||
      credentialUser?.displayName ||
      "",
  );
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(
    null,
  );
  const [confirmedPaymentBadge, setConfirmedPaymentBadge] = useState<
    string | null
  >(null);

  const [gatewaySession, setGatewaySession] =
    useState<GatewaySessionData | null>(null);
  const [pendingContext, setPendingContext] =
    useState<PendingCheckoutContext | null>(null);

  // Keep recipient name synced when user logs in after page load
  useEffect(() => {
    if (selectedAddress?.recipientName) {
      setCustomerName(selectedAddress.recipientName);
      return;
    }
    const knownName =
      profile?.displayName ||
      user?.displayName ||
      credentialUser?.displayName ||
      "";
    if (knownName && !customerName.trim()) {
      setCustomerName(knownName);
    }
  }, [
    selectedAddress?.id,
    selectedAddress?.recipientName,
    profile?.displayName,
    user?.displayName,
    credentialUser?.displayName,
    customerName,
  ]);

  // Close drawer on Escape key (unless payment gateway modal is on top)
  useEffect(() => {
    if (!open || gatewaySession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfirmedOrder(null);
        setConfirmedPaymentBadge(null);
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, gatewaySession, onClose]);

  const baseEvaluation = useMemo(
    () =>
      evaluateCartFulfillmentAndCod(items, pinInfo, shippingMode, storePolicy),
    [items, pinInfo, shippingMode, storePolicy],
  );

  const saturdayDiscount = useMemo(
    () =>
      calculateSaturdayDiscountInr(baseEvaluation.subtotalInr, saturdayOffer),
    [baseEvaluation.subtotalInr, saturdayOffer],
  );

  const evaluation = useMemo(() => {
    if (saturdayDiscount.discountInr <= 0) return baseEvaluation;
    const discountedTotal = Math.max(
      1,
      baseEvaluation.grandTotalInr - saturdayDiscount.discountInr,
    );
    const hybridDeposit = baseEvaluation.hybridEligible
      ? Math.round((discountedTotal * storePolicy.hybridDepositPercent) / 100)
      : 0;
    return {
      ...baseEvaluation,
      grandTotalInr: discountedTotal,
      hybridDepositInr: hybridDeposit,
      hybridCodBalanceInr: baseEvaluation.hybridEligible
        ? discountedTotal - hybridDeposit
        : 0,
    };
  }, [
    baseEvaluation,
    saturdayDiscount.discountInr,
    storePolicy.hybridDepositPercent,
  ]);

  // Keep selected payment method valid whenever cart contents change
  const effectivePaymentMethod: PaymentMethod =
    paymentMethod === "COD" && !evaluation.codEligible
      ? "PREPAID_RAZORPAY"
      : paymentMethod === "HYBRID_30_70" && !evaluation.hybridEligible
        ? "PREPAID_RAZORPAY"
        : paymentMethod;

  if (!open) return null;

  const finalizeOrderRecord = async (
    ctx: PendingCheckoutContext,
    paidRailLabel?: string,
    paymentRef?: string,
  ) => {
    const estimatedDeliveryText =
      ctx.shippingMode === "SPLIT" && ctx.evaluation.isMixedCart
        ? `2 Parcels: Ready by ${ctx.evaluation.split.readyToShipDateLabel} · Custom by ${ctx.evaluation.split.madeToOrderDateLabel}`
        : `All together by ${ctx.evaluation.consolidated.estimatedDateLabel}`;

    const saved = await saveOrder({
      orderNumber: ctx.orderNumber,
      customerId: user?.uid || credentialUser?.uid || "guest",
      customerName: ctx.buyerName,
      destPincode: ctx.activePin,
      shippingMode: ctx.shippingMode,
      hasCustomizableItems: ctx.evaluation.hasCustomizableOrGiftBox,
      codEligible: ctx.evaluation.codEligible,
      paymentMethod: ctx.effectivePaymentMethod,
      totalInr: ctx.evaluation.grandTotalInr,
      upfrontPaidInr: ctx.upfrontPaidInr,
      codBalanceInr: ctx.codBalanceInr,
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
      itemSummary: items
        .map(
          (i) =>
            `${i.title} ×${i.quantity}${
              i.customizationPayload.engravingText
                ? ` ("${i.customizationPayload.engravingText}")`
                : ""
            }`,
        )
        .join(", "),
      sellerIds: Array.from(new Set(items.map((i) => i.sellerId))),
      estimatedDeliveryText,
      status: "CONFIRMED",
      items,
    });

    setConfirmedPaymentBadge(
      paidRailLabel && paymentRef
        ? `${paidRailLabel} · Ref ${paymentRef}`
        : paidRailLabel || null,
    );
    setConfirmedOrder(saved);
    onOrderConfirmed?.();
    setGatewaySession(null);
    setPendingContext(null);
    onClearCart();
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    const activePin = pincode.trim();
    if (!isValidIndianPincode(activePin)) {
      setCheckoutError("Please type a valid 6-digit Indian PIN code.");
      return;
    }

    const buyerName = (
      customerName ||
      profile?.displayName ||
      user?.displayName ||
      credentialUser?.displayName ||
      ""
    ).trim();
    if (buyerName.length < 2) {
      setCheckoutError(
        "Please enter the name of the person receiving this gift.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const activeShippingMode = evaluation.isMixedCart
        ? shippingMode
        : "CONSOLIDATED";

      // Pure Cash on Delivery validates directly without opening online payment gateway
      if (effectivePaymentMethod === "COD") {
        const res = await apiFetch("/api/checkout/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pincode: activePin,
            shippingMode: activeShippingMode,
            paymentMethod: "COD",
            saturdayPreview: saturdayOffer.isPreviewMode,
            policy: storePolicy,
            items,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setCheckoutError(data.error || "Could not confirm your COD order.");
          return;
        }
        await finalizeOrderRecord(
          {
            orderNumber: data.orderNumber,
            buyerName,
            activePin,
            shippingMode: activeShippingMode,
            effectivePaymentMethod: "COD",
            evaluation: data.evaluation,
            upfrontPaidInr: data.upfrontPaidInr,
            codBalanceInr: data.codBalanceInr,
          },
          "Cash on Delivery",
        );
        return;
      }

      // Online or Hybrid 30% UPI order -> Create server-verified Razorpay order
      const payRes = await apiFetch("/api/payments/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pincode: activePin,
          shippingMode: activeShippingMode,
          paymentMethod: effectivePaymentMethod,
          customerName: buyerName,
          saturdayPreview: saturdayOffer.isPreviewMode,
          policy: storePolicy,
          items,
        }),
      });
      const payData = await payRes.json();
      if (!payRes.ok) {
        setCheckoutError(payData.error || "Could not start payment checkout.");
        return;
      }

      const ctx: PendingCheckoutContext = {
        orderNumber: payData.orderNumber,
        buyerName,
        activePin,
        shippingMode: activeShippingMode,
        effectivePaymentMethod,
        evaluation: payData.evaluation,
        upfrontPaidInr: payData.upfrontPaidInr,
        codBalanceInr: payData.codBalanceInr,
      };
      setPendingContext(ctx);

      // Interactive Multi-Option Gateway Modal (GPay, PhonePe, Paytm, UPI ID, Card, NetBanking, Razorpay)
      setGatewaySession({
        mode: payData.mode === "live" ? "live" : "sandbox",
        keyId: payData.keyId,
        razorpayOrderId: payData.razorpayOrderId,
        orderNumber: payData.orderNumber,
        amountInr: payData.amountInr,
        amountPaise: payData.amountPaise,
        currency: payData.currency || "INR",
        codBalanceInr: payData.codBalanceInr,
        upiUri: payData.upiUri,
      });
    } catch (err) {
      setCheckoutError(
        err instanceof Error
          ? err.message
          : "Unable to start checkout right now.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGatewayVerified = async (result: {
    paymentId: string;
    paymentRail: PaymentRail;
    orderNumber: string;
  }) => {
    if (!pendingContext) return;
    await finalizeOrderRecord(
      pendingContext,
      getPaymentRailLabel(result.paymentRail),
      result.paymentId,
    );
  };

  return (
    <>
      <div
        className={fullPage
          ? 'mx-auto w-full max-w-7xl px-4 py-7 text-[#211B2E] dark:text-[#F5F1FC] sm:px-6 lg:py-10'
          : 'fixed inset-0 z-50 flex justify-end bg-[#100D18]/65'}
        role="dialog"
        aria-modal={!fullPage}
        aria-label={fullPage ? 'Checkout' : 'Shopping Bag and Checkout'}
        onClick={(e) => {
          if (!fullPage && e.target === e.currentTarget) {
            setConfirmedOrder(null);
            setConfirmedPaymentBadge(null);
            onClose();
          }
        }}
      >
        <div className={fullPage
          ? 'grid w-full grid-cols-1 overflow-hidden rounded-2xl border border-[#E5DEF0] bg-white text-[#211B2E] shadow-sm dark:border-[#32294A] dark:bg-[#171224] dark:text-[#F5F1FC] lg:grid-cols-12'
          : 'flex h-full w-full max-w-xl flex-col border-l border-[#E5DEF0] bg-white text-[#211B2E] shadow-2xl dark:border-[#32294A] dark:bg-[#171224] dark:text-[#F5F1FC]'}>
          <div className={`flex items-center justify-between border-b border-[#E5DEF0] px-6 py-4 dark:border-[#32294A] ${fullPage ? 'lg:col-span-12' : ''}`}>
            <div>
              <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                {fullPage ? 'Secure Checkout' : 'Your Gift Bag'}
              </h2>
              <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] tabular-nums">
                {items.reduce((s, i) => s + i.quantity, 0)} items · GPay,
                PhonePe, Paytm, Cards &amp; Razorpay
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmedOrder(null);
                setConfirmedPaymentBadge(null);
                onClose();
              }}
              aria-label={fullPage ? 'Return to cart' : 'Close shopping bag'}
              className="cursor-pointer rounded-lg p-2 text-[#5A5268] hover:bg-[#F3EFFA] hover:text-[#211B2E] dark:text-[#C7BDD9] dark:hover:bg-[#261F38] dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className={`space-y-4 p-5 ${fullPage ? 'lg:col-span-8' : 'flex-1 overflow-y-auto'}`}>
            {confirmedOrder ? (
              <div className="bg-[#F3EFFA] dark:bg-[#241D35] border border-[#D4C7EB] dark:border-[#3E3359] rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-[#5E43A6] dark:text-[#C4AEFA]">
                  <CheckCircle2 className="w-6 h-6 shrink-0" />
                  <div>
                    <p className="text-xs font-medium">
                      Thank You! Payment &amp; Order Confirmed
                    </p>
                    <h3 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                      Order {confirmedOrder.orderNumber}
                    </h3>
                  </div>
                </div>
                <div className="text-sm text-[#211B2E] dark:text-[#ECE6F8] space-y-1.5 border-t border-[#E5DEF0] dark:border-[#3A3054] pt-4">
                  <p>
                    <span className="text-[#5A5268] dark:text-[#BFB5D4]">
                      Sending to:
                    </span>{" "}
                    {confirmedOrder.customerName} (PIN{" "}
                    <span className="font-mono">
                      {confirmedOrder.destPincode}
                    </span>
                    )
                  </p>
                  <p>
                    <span className="text-[#5A5268] dark:text-[#BFB5D4]">
                      Delivery Date:
                    </span>{" "}
                    {confirmedOrder.estimatedDeliveryText}
                  </p>
                  {confirmedOrder.items?.some((item) => item.giftMessage?.trim()) && (
                    <div className="pt-2">
                      <p className="font-semibold">Gift messages</p>
                      {confirmedOrder.items.filter((item) => item.giftMessage?.trim()).map((item) => (
                        <p key={item.compositeKey} className="text-xs">{item.title}: “{item.giftMessage}”</p>
                      ))}
                    </div>
                  )}
                  <p>
                    <span className="text-[#5A5268] dark:text-[#BFB5D4]">
                      Payment:
                    </span>{" "}
                    <span className="font-mono font-medium">
                      Paid {formatInr(confirmedOrder.upfrontPaidInr)}
                      {confirmedOrder.codBalanceInr > 0
                        ? ` + ${formatInr(confirmedOrder.codBalanceInr)} cash on delivery`
                        : " (Paid in full)"}
                    </span>
                  </p>
                  {confirmedPaymentBadge && (
                    <p className="text-xs font-mono text-[#5E43A6] dark:text-[#C4AEFA]">
                      Verified via {confirmedPaymentBadge}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedOrder(null);
                      setConfirmedPaymentBadge(null);
                      onClose();
                      onOpenWorkspace();
                    }}
                    className="px-4 py-2 text-xs font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
                  >
                    Track My Order
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmedOrder(null);
                      setConfirmedPaymentBadge(null);
                      onClose();
                    }}
                    className="px-4 py-2 text-xs font-medium bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#3A3054] text-[#211B2E] dark:text-[#F5F1FC] rounded-lg cursor-pointer"
                  >
                    Keep Shopping
                  </button>
                </div>
              </div>
            ) : items.length === 0 ? (
              <div className="text-center py-16 space-y-3">
                <Package className="w-10 h-10 text-[#8E859E] mx-auto" />
                <p className="font-display text-xl text-[#211B2E] dark:text-[#F6F2FD]">
                  Your gift bag is empty
                </p>
                <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] max-w-xs mx-auto">
                  Add any handmade gift or build a 3D lavender box to see your
                  delivery date and total price here.
                </p>
              </div>
            ) : (
              <>
                {/* Quick Customer Login Option (Google, Password, or 6-Digit OTP) */}
                {!isAuthenticated && (
                  <div className="flex items-center justify-between gap-3 bg-[#F3EFFA] dark:bg-[#231B36] border border-[#E5DEF0] dark:border-[#3A3054] rounded-xl p-3.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                        Save your order to your account
                      </p>
                      <p className="text-[#5A5268] dark:text-[#BFB5D4]">
                        Sign in with OTP, Email/Password, or Google to track
                        delivery anytime.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={openAuthModal}
                      className="px-3 py-2 text-xs font-semibold bg-white dark:bg-[#171224] text-[#5E43A6] dark:text-[#C4AEFA] border border-[#D4C7EB] dark:border-[#433563] rounded-lg hover:bg-[#E9E2F8] dark:hover:bg-[#2F2547] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Sign in / Create Account
                    </button>
                  </div>
                )}

                {fullPage && (
                  <div className="flex items-center gap-2 rounded-lg bg-[#F3EFFA] px-3 py-2 text-xs font-semibold text-[#5E43A6] dark:bg-[#241D35] dark:text-[#C4AEFA]">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-[#5E43A6] text-white">2</span>
                    Review your items and delivery speed
                  </div>
                )}

                {/* Line Items */}
                <ul className="divide-y divide-[#E5DEF0] dark:divide-[#2E2642] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl bg-white dark:bg-[#1E182E]">
                  {items.map((item) => (
                    <li key={item.compositeKey} className="p-3 flex gap-3.5">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-lg object-cover bg-[#F3EFFA] dark:bg-[#261F38] border border-[#E5DEF0] dark:border-[#362C4F] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-snug">
                              {item.title}
                            </p>
                            <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                              {item.variantLabel} ·{" "}
                              {item.fulfillmentType === "READY_TO_SHIP"
                                ? "Ready to ship"
                                : `Handmade (${item.craftingLeadDays}d)`}
                            </p>
                            <p className="mt-1 text-[11px] font-medium text-[#5E43A6] dark:text-[#C4AEFA]">
                              {getProductDeliveryDateLabel(item.craftingLeadDays, pincode, pinInfo)
                                ? `Estimated delivery by ${getProductDeliveryDateLabel(item.craftingLeadDays, pincode, pinInfo)}`
                                : 'Enter a serviceable PIN for an estimated delivery date.'}
                            </p>
                            {item.giftWrapIncluded !== false && <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">Complimentary gift wrap included</p>}
                            {item.giftMessage?.trim() && <p className="mt-1 truncate text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">Gift message: {item.giftMessage}</p>}
                          </div>
                          <p className="font-mono text-sm font-semibold tabular-nums text-[#211B2E] dark:text-[#F5F1FC]">
                            {formatInr(item.unitPriceInr * item.quantity)}
                          </p>
                        </div>

                        {(item.giftBoxName ||
                          item.customizationPayload.boxShape ||
                          item.customizationPayload.boxArt ||
                          item.customizationPayload.boxTitle ||
                          item.customizationPayload.engravingText ||
                          item.customizationPayload.ribbonColor ||
                          item.customizationPayload.uploadedPhotoName ||
                          item.customizationPayload.giftNote) && (
                          <div className="mt-2 text-xs text-[#5A5268] dark:text-[#C7BDD9] bg-[#FBF9FD] dark:bg-[#151022] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg px-2.5 py-1.5 space-y-0.5">
                            {item.giftBoxName && (
                              <p className="font-medium text-[#5E43A6] dark:text-[#C4AEFA]">
                                Inside {item.giftBoxName}
                              </p>
                            )}
                            {(item.customizationPayload.boxTitle ||
                              item.customizationPayload.boxArt) && (
                              <p>
                                Lid print: &ldquo;
                                {item.customizationPayload.boxTitle ||
                                  "HANDICRAFT"}
                                &rdquo;
                                {item.customizationPayload.boxSubtitle
                                  ? ` · ${item.customizationPayload.boxSubtitle}`
                                  : ""}
                                {item.customizationPayload.boxArt
                                  ? ` (${item.customizationPayload.boxArt})`
                                  : ""}
                              </p>
                            )}
                            {item.customizationPayload.engravingText && (
                              <p>
                                Name on tag: &ldquo;
                                {item.customizationPayload.engravingText}&rdquo;
                              </p>
                            )}
                            {item.customizationPayload.ribbonColor && (
                              <p>
                                Ribbon color:{" "}
                                {item.customizationPayload.ribbonColor}
                              </p>
                            )}
                            {item.customizationPayload.uploadedPhotoName && (
                              <p>
                                Photo added:{" "}
                                {item.customizationPayload.uploadedPhotoName}{" "}
                                (Checked safe)
                              </p>
                            )}
                            {item.customizationPayload.giftNote && (
                              <p className="truncate">
                                Card note: {item.customizationPayload.giftNote}
                              </p>
                            )}
                          </div>
                        )}

                        <div className="mt-2.5 flex items-center justify-between">
                          <div className="inline-flex items-center border border-[#E5DEF0] dark:border-[#362C4F] rounded-lg">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.compositeKey, -1)}
                              aria-label={`Decrease quantity for ${item.title}`}
                              className="p-1.5 text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-2.5 text-xs font-mono tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.compositeKey, 1)}
                              aria-label={`Increase quantity for ${item.title}`}
                              className="p-1.5 text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[10px] text-[#8E859E]">
                              #{item.compositeKey.slice(0, 8)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.compositeKey)}
                              aria-label={`Remove ${item.title} from bag`}
                              className="p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Pin-Code Delivery ETA */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                        {fullPage ? '1. Delivery address' : '1. Where should we deliver?'}
                      </p>
                      {selectedAddress && (
                        <p className="mt-1 truncate text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                          {selectedAddress.label === "Other"
                            ? selectedAddress.customLabel || "Other"
                            : selectedAddress.label}
                          {" · "}
                          {selectedAddress.areaStreet}, {selectedAddress.pincode}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={onOpenAddressManager}
                      className="shrink-0 rounded-lg border border-[#D4C7EB] dark:border-[#433563] px-3 py-1.5 text-[11px] font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:bg-[#F3EFFA] dark:hover:bg-[#32294A]"
                    >
                      {selectedAddress ? "Change address" : "Choose address"}
                    </button>
                  </div>
                  {fullPage && savedAddresses.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {savedAddresses.map((address) => (
                        <button
                          key={address.id}
                          type="button"
                          onClick={() => void onSelectAddress?.(address)}
                          className={`rounded-lg border p-3 text-left text-xs ${selectedAddress?.id === address.id ? 'border-[#5E43A6] bg-[#F3EFFA] ring-1 ring-[#5E43A6] dark:border-[#B89FF6] dark:bg-[#241D35]' : 'border-[#E5DEF0] dark:border-[#3A3054]'}`}
                        >
                          <span className="block font-semibold">{address.label}{address.isDefault ? ' · Default' : ''}</span>
                          <span className="mt-1 block text-[#5A5268] dark:text-[#BFB5D4]">{address.recipientName} · {address.areaStreet}, {address.pincode}</span>
                          <span className="mt-1 block text-[#5E43A6] dark:text-[#C4AEFA]">{selectedAddress?.id === address.id ? 'Delivering here' : 'Deliver here'}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <PincodeChecker
                    pincode={pincode}
                    pinInfo={pinInfo}
                    onPincodeChecked={onPincodeChecked}
                    craftingLeadDays={evaluation.consolidated.maxLeadDays}
                    weightGrams={evaluation.totalWeightGrams}
                    compact
                  />
                </div>

                {/* Mixed Cart Fulfillment Policy */}
                {evaluation.isMixedCart && (
                  <div className="space-y-2.5 bg-[#F3EFFA] dark:bg-[#231B36] border border-[#E5DEF0] dark:border-[#3A3054] rounded-xl p-4">
                    {fullPage && <p className="text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA]">Delivery speed · Step 2</p>}
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                      <Truck className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" />
                      <span>
                        Mixed Bag: You have both Ready &amp; Handmade gifts
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShippingMode("CONSOLIDATED")}
                        className={`text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                          shippingMode === "CONSOLIDATED"
                            ? "bg-white dark:bg-[#171224] border-[#5E43A6] dark:border-[#B89FF6] ring-1 ring-[#5E43A6]"
                            : "bg-white/60 dark:bg-[#171224]/50 border-[#E5DEF0] dark:border-[#362C4F]"
                        }`}
                      >
                        <p className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                          Send All Together
                        </p>
                        <p className="text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
                          One box arriving by{" "}
                          <strong className="text-[#211B2E] dark:text-white">
                            {evaluation.consolidated.estimatedDateLabel}
                          </strong>
                        </p>
                        <p className="font-mono text-[#5E43A6] dark:text-[#C4AEFA] font-semibold mt-1">
                          {evaluation.consolidated.shippingFeeInr === 0
                            ? "Free Delivery"
                            : formatInr(evaluation.consolidated.shippingFeeInr)}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShippingMode("SPLIT")}
                        className={`text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                          shippingMode === "SPLIT"
                            ? "bg-white dark:bg-[#171224] border-[#5E43A6] dark:border-[#B89FF6] ring-1 ring-[#5E43A6]"
                            : "bg-white/60 dark:bg-[#171224]/50 border-[#E5DEF0] dark:border-[#362C4F]"
                        }`}
                      >
                        <p className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                          Split Shipment (2 Boxes)
                        </p>
                        <p className="text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
                          Ready:{" "}
                          <strong className="text-[#211B2E] dark:text-white">
                            {evaluation.split.readyToShipDateLabel}
                          </strong>{" "}
                          · Custom:{" "}
                          <strong className="text-[#211B2E] dark:text-white">
                            {evaluation.split.madeToOrderDateLabel}
                          </strong>
                        </p>
                        <p className="font-mono text-[#5E43A6] dark:text-[#C4AEFA] font-semibold mt-1">
                          {formatInr(evaluation.split.shippingFeeInr)} for 2
                          parcels
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {/* Multi-Option Payment Gateway & COD Protection */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                      {fullPage ? '3. Payment options' : '2. How would you like to pay?'}
                    </p>
                    <span className="text-[11px] text-[#5E43A6] dark:text-[#C4AEFA] font-medium">
                      GPay · PhonePe · Paytm · Cards · Razorpay
                    </span>
                  </div>

                  {!evaluation.codEligible && evaluation.codBlockedReason && (
                    <div className="flex items-start gap-2.5 bg-[#EDF4FC] dark:bg-[#182438] border border-[#D4E4F7] dark:border-[#2C4063] rounded-xl p-3.5 text-xs text-[#211B2E] dark:text-[#E5EEFA]">
                      <ShieldAlert className="w-4 h-4 text-[#4A7FB5] dark:text-[#84B3E8] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">
                          Online Payment Needed for Custom Gifts
                        </p>
                        <p className="text-[#5A5268] dark:text-[#BAC8DE] mt-0.5">
                          Because we make this gift specially with your name,
                          photo, or custom box, Cash on Delivery is turned off.
                          Pay safely with GPay, PhonePe, Paytm, Card, or 30% UPI
                          deposit on orders above ₹1,500.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="flex items-start gap-3 p-3 rounded-xl border border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#1E182E] cursor-pointer hover:bg-[#FBF9FD] dark:hover:bg-[#261F38]">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={effectivePaymentMethod === "PREPAID_RAZORPAY"}
                        onChange={() => setPaymentMethod("PREPAID_RAZORPAY")}
                        className="mt-0.5 accent-[#5E43A6]"
                      />
                      <div className="flex-1 text-xs">
                        <p className="font-semibold text-[#211B2E] dark:text-[#F5F1FC] flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5 text-[#5E43A6] dark:text-[#B89FF6]" />
                          Pay Online via Razorpay (GPay, PhonePe, Paytm, UPI,
                          Card, NetBanking)
                        </p>
                        <p className="text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
                          Choose your preferred app in the next step · Total{" "}
                          {formatInr(evaluation.grandTotalInr)}
                        </p>
                      </div>
                    </label>

                    {evaluation.hybridEligible && (
                      <label className="flex items-start gap-3 p-3 rounded-xl border border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#1E182E] cursor-pointer hover:bg-[#FBF9FD] dark:hover:bg-[#261F38]">
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={effectivePaymentMethod === "HYBRID_30_70"}
                          onChange={() => setPaymentMethod("HYBRID_30_70")}
                          className="mt-0.5 accent-[#5E43A6]"
                        />
                        <div className="flex-1 text-xs">
                          <p className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                            Pay {storePolicy.hybridDepositPercent}% Now
                            (GPay/PhonePe/Paytm) + Rest in Cash at Home
                          </p>
                          <p className="text-[#5A5268] dark:text-[#BFB5D4] tabular-nums">
                            Pay {formatInr(evaluation.hybridDepositInr)} now ·{" "}
                            {formatInr(evaluation.hybridCodBalanceInr)} when it
                            arrives
                          </p>
                        </div>
                      </label>
                    )}

                    <label
                      className={`flex items-start gap-3 p-3 rounded-xl border text-xs ${
                        evaluation.codEligible
                          ? "border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#1E182E] cursor-pointer hover:bg-[#FBF9FD] dark:hover:bg-[#261F38]"
                          : "border-[#E5DEF0] dark:border-[#2A223D] bg-[#F8F6FB] dark:bg-[#151121] opacity-60 cursor-not-allowed"
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        disabled={!evaluation.codEligible}
                        checked={effectivePaymentMethod === "COD"}
                        onChange={() => setPaymentMethod("COD")}
                        className="mt-0.5 accent-[#5E43A6]"
                      />
                      <div className="flex-1">
                        <p className="font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                          Cash on Delivery (Pay at Doorstep)
                        </p>
                        <p className="text-[#5A5268] dark:text-[#BFB5D4]">
                          {evaluation.codEligible
                            ? `Available for PIN ${pincode} (ready-made gifts)`
                            : "Only for ready-made items without custom names, photos, or custom boxes"}
                        </p>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Recipient Name */}
                <form
                  id="checkout-form"
                  onSubmit={handleCheckout}
                  className="space-y-3"
                >
                  <div>
                    <label
                      htmlFor="checkout-recipient"
                      className="block text-xs font-semibold text-[#211B2E] dark:text-[#F5F1FC] mb-1"
                    >
                      {fullPage ? 'Recipient name' : '3. Name of Person Receiving the Gift'}
                    </label>
                    <input
                      id="checkout-recipient"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Ananya Deshmukh"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#130F1F] text-[#211B2E] dark:text-[#F5F1FC] border border-[#E5DEF0] dark:border-[#362C4F] rounded-lg focus:outline-none focus:border-[#5E43A6] dark:focus:border-[#B89FF6]"
                    />
                  </div>

                  {checkoutError && (
                    <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2.5">
                      {checkoutError}
                    </div>
                  )}
                </form>
              </>
            )}
          </div>

          {!confirmedOrder && items.length > 0 && (
            <div className={`space-y-3 border-t border-[#E5DEF0] bg-[#FBF9FD] p-5 dark:border-[#32294A] dark:bg-[#130F1F] ${fullPage ? 'lg:sticky lg:top-36 lg:col-span-4 lg:self-start lg:border-l' : ''}`}>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-[#5A5268] dark:text-[#BFB5D4]">
                  <span>Gift Total</span>
                  <span className="font-mono tabular-nums text-[#211B2E] dark:text-[#F5F1FC]">
                    {formatInr(evaluation.subtotalInr)}
                  </span>
                </div>
                <div className="flex justify-between text-[#5A5268] dark:text-[#BFB5D4]">
                  <span>
                    Delivery (
                    {shippingMode === "SPLIT" && evaluation.isMixedCart
                      ? "2 Boxes"
                      : "1 Box"}
                    )
                  </span>
                  <span className="font-mono tabular-nums text-[#211B2E] dark:text-[#F5F1FC]">
                    {evaluation.activeShippingFeeInr === 0
                      ? "Free"
                      : formatInr(evaluation.activeShippingFeeInr)}
                  </span>
                </div>
                {saturdayDiscount.eligible && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                    <span>
                      Saturday Auto-Offer ({saturdayDiscount.promoCode})
                    </span>
                    <span className="font-mono tabular-nums">
                      -{formatInr(saturdayDiscount.discountInr)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold text-[#211B2E] dark:text-[#F6F2FD] pt-2 border-t border-[#E5DEF0] dark:border-[#32294A]">
                  <span>Total to Pay</span>
                  <span className="font-mono tabular-nums">
                    {formatInr(evaluation.grandTotalInr)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="w-full py-3 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {submitting
                  ? "Opening Secure Payment…"
                  : effectivePaymentMethod === "HYBRID_30_70"
                    ? `Pay ${formatInr(evaluation.hybridDepositInr)} Now via GPay / UPI / Card`
                    : effectivePaymentMethod === "COD"
                      ? `Place Cash on Delivery Order · ${formatInr(evaluation.grandTotalInr)}`
                      : `Continue to Payment (${formatInr(evaluation.grandTotalInr)})`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Option Indian Payment Gateway Modal */}
      <PaymentGatewayModal
        session={gatewaySession}
        presentation={fullPage ? 'inline' : 'modal'}
        customerName={pendingContext?.buyerName || customerName || "Customer"}
        customerEmail={profile?.email || user?.email || credentialUser?.email || undefined}
        customerPhone={selectedAddress?.phone || profile?.phone || user?.phone || credentialUser?.phone}
        deliveryAddressSummary={
          selectedAddress
            ? `${selectedAddress.flatHouse}, ${selectedAddress.areaStreet}, ${selectedAddress.city} ${selectedAddress.pincode}`
            : undefined
        }
        onClose={() => setGatewaySession(null)}
        onVerifiedSuccess={handleGatewayVerified}
      />
    </>
  );
}
