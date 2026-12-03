import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  MapPin,
  Package,
  ShieldCheck,
  Smartphone,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  evaluateCartFulfillmentAndCod,
  formatInr,
  getProductDeliveryDateLabel,
  isValidIndianPincode,
} from '../domain/commerce';
import { calculateSaturdayDiscountInr, type SaturdayOfferStatus } from '../domain/saturdayOffers';
import type {
  CartLineItem,
  OrderRecord,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  SavedAddress,
  ShippingMode,
} from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';
import { PincodeChecker } from './PincodeChecker';
import {
  PaymentGatewayModal,
  type GatewaySessionData,
} from './PaymentGatewayModal';

interface CheckoutPageProps {
  items: CartLineItem[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  selectedAddress: SavedAddress | null;
  savedAddresses: SavedAddress[];
  saturdayOffer: SaturdayOfferStatus;
  onOpenAddressManager: () => void;
  onSelectAddress: (address: SavedAddress) => void | Promise<void>;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onClose: () => void;
  onContinueShopping: () => void;
  onUpdateQty: (compositeKey: string, delta: number) => void;
  onRemoveItem: (compositeKey: string) => void;
  onClearCart: () => void;
  onOpenWorkspace: () => void;
  onOrderConfirmed: () => void;
}

interface PendingOrderContext {
  orderNumber: string;
  buyerName: string;
  activePin: string;
  shippingMode: ShippingMode;
  paymentMethod: PaymentMethod;
  evaluation: ReturnType<typeof evaluateCartFulfillmentAndCod>;
  upfrontPaidInr: number;
  codBalanceInr: number;
  items: CartLineItem[];
}

const PAYMENT_RAILS: { id: PaymentRail; label: string; detail: string }[] = [
  { id: 'GPAY', label: 'Google Pay', detail: 'UPI app' },
  { id: 'PHONEPE', label: 'PhonePe', detail: 'UPI app' },
  { id: 'PAYTM', label: 'Paytm', detail: 'UPI app' },
  { id: 'UPI_ID', label: 'UPI ID', detail: 'Enter VPA' },
  { id: 'CARD', label: 'Credit / Debit Card', detail: 'Visa, Mastercard, RuPay' },
  { id: 'NETBANKING', label: 'NetBanking', detail: 'Choose your bank' },
];

export function CheckoutPage({
  items,
  pincode,
  pinInfo,
  selectedAddress,
  savedAddresses,
  saturdayOffer,
  onOpenAddressManager,
  onSelectAddress,
  onPincodeChecked,
  onClose,
  onContinueShopping,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOpenWorkspace,
  onOrderConfirmed,
}: CheckoutPageProps) {
  const {
    user,
    credentialUser,
    isAuthenticated,
    profile,
    storePolicy,
    saveOrder,
    openAuthModal,
  } = useAuth();
  const [shippingMode, setShippingMode] = useState<ShippingMode>('CONSOLIDATED');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PREPAID_RAZORPAY');
  const [paymentRail, setPaymentRail] = useState<PaymentRail>('GPAY');
  const [upiId, setUpiId] = useState('');
  const [customerName, setCustomerName] = useState(
    selectedAddress?.recipientName ||
      profile?.displayName ||
      user?.displayName ||
      credentialUser?.displayName ||
      '',
  );
  const [activeStep, setActiveStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [gatewaySession, setGatewaySession] = useState<GatewaySessionData | null>(null);
  const [pendingContext, setPendingContext] = useState<PendingOrderContext | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [paymentReference, setPaymentReference] = useState<string | null>(null);

  useEffect(() => {
    const knownName =
      selectedAddress?.recipientName ||
      profile?.displayName ||
      user?.displayName ||
      credentialUser?.displayName;
    if (knownName) setCustomerName(knownName);
  }, [selectedAddress?.id, selectedAddress?.recipientName, profile?.displayName, user?.displayName, credentialUser?.displayName]);

  const baseEvaluation = useMemo(
    () => evaluateCartFulfillmentAndCod(items, pinInfo, shippingMode, storePolicy),
    [items, pinInfo, shippingMode, storePolicy],
  );
  const saturdayDiscount = useMemo(
    () => calculateSaturdayDiscountInr(baseEvaluation.subtotalInr, saturdayOffer),
    [baseEvaluation.subtotalInr, saturdayOffer],
  );
  const evaluation = useMemo(() => {
    if (saturdayDiscount.discountInr <= 0) return baseEvaluation;
    const grandTotalInr = Math.max(1, baseEvaluation.grandTotalInr - saturdayDiscount.discountInr);
    const hybridDepositInr = baseEvaluation.hybridEligible
      ? Math.round((grandTotalInr * storePolicy.hybridDepositPercent) / 100)
      : 0;
    return {
      ...baseEvaluation,
      grandTotalInr,
      hybridDepositInr,
      hybridCodBalanceInr: baseEvaluation.hybridEligible
        ? grandTotalInr - hybridDepositInr
        : 0,
    };
  }, [baseEvaluation, saturdayDiscount.discountInr, storePolicy.hybridDepositPercent]);
  const effectivePaymentMethod: PaymentMethod =
    paymentMethod === 'COD' && !evaluation.codEligible
      ? 'PREPAID_RAZORPAY'
      : paymentMethod === 'HYBRID_30_70' && !evaluation.hybridEligible
        ? 'PREPAID_RAZORPAY'
        : paymentMethod;

  const finalizeOrder = async (
    context: PendingOrderContext,
    paymentLabel?: string,
    paymentRef?: string,
  ) => {
    const estimatedDeliveryText =
      context.shippingMode === 'SPLIT' && context.evaluation.isMixedCart
        ? `2 Parcels: Ready by ${context.evaluation.split.readyToShipDateLabel} · Custom by ${context.evaluation.split.madeToOrderDateLabel}`
        : `All together by ${context.evaluation.consolidated.estimatedDateLabel}`;
    const savedOrder = await saveOrder({
      orderNumber: context.orderNumber,
      customerId: user?.uid || credentialUser?.uid || 'guest',
      customerName: context.buyerName,
      destPincode: context.activePin,
      shippingMode: context.shippingMode,
      hasCustomizableItems: context.evaluation.hasCustomizableOrGiftBox,
      codEligible: context.evaluation.codEligible,
      paymentMethod: context.paymentMethod,
      totalInr: context.evaluation.grandTotalInr,
      upfrontPaidInr: context.upfrontPaidInr,
      codBalanceInr: context.codBalanceInr,
      itemCount: context.items.reduce((total, item) => total + item.quantity, 0),
      itemSummary: context.items
        .map((item) => `${item.title} ×${item.quantity}${item.giftMessage?.trim() ? ` (Gift note: ${item.giftMessage.trim()})` : ''}`)
        .join(', '),
      sellerIds: Array.from(new Set(context.items.map((item) => item.sellerId))),
      estimatedDeliveryText,
      status: 'CONFIRMED',
      items: context.items,
    });
    setPaymentReference(paymentLabel && paymentRef ? `${paymentLabel} · Ref ${paymentRef}` : paymentLabel ?? null);
    setConfirmedOrder(savedOrder);
    setGatewaySession(null);
    setPendingContext(null);
    onOrderConfirmed();
    onClearCart();
  };

  const handlePlaceOrder = async () => {
    setCheckoutError(null);
    const activePin = pincode.trim();
    if (!isValidIndianPincode(activePin)) {
      setCheckoutError('Enter a valid 6-digit Indian PIN code.');
      setActiveStep(1);
      return;
    }
    const buyerName = (
      customerName ||
      selectedAddress?.recipientName ||
      profile?.displayName ||
      user?.displayName ||
      credentialUser?.displayName ||
      ''
    ).trim();
    if (buyerName.length < 2) {
      setCheckoutError('Enter the name of the person receiving this gift.');
      setActiveStep(1);
      return;
    }
    if (paymentRail === 'UPI_ID' && !/^[\w.-]{2,256}@[A-Za-z]{2,64}$/.test(upiId.trim())) {
      setCheckoutError('Enter a valid UPI ID, such as name@bank.');
      setActiveStep(3);
      return;
    }

    setSubmitting(true);
    try {
      const activeShippingMode = evaluation.isMixedCart ? shippingMode : 'CONSOLIDATED';
      if (effectivePaymentMethod === 'COD') {
        const response = await apiFetch('/api/checkout/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pincode: activePin,
            shippingMode: activeShippingMode,
            paymentMethod: 'COD',
            saturdayPreview: saturdayOffer.isPreviewMode,
            policy: storePolicy,
            items,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not confirm your COD order.');
        await finalizeOrder({
          orderNumber: data.orderNumber,
          buyerName,
          activePin,
          shippingMode: activeShippingMode,
          paymentMethod: 'COD',
          evaluation: data.evaluation,
          upfrontPaidInr: data.upfrontPaidInr,
          codBalanceInr: data.codBalanceInr,
          items: [...items],
        }, 'Cash on Delivery');
        return;
      }

      const response = await apiFetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not start payment checkout.');

      const context: PendingOrderContext = {
        orderNumber: data.orderNumber,
        buyerName,
        activePin,
        shippingMode: activeShippingMode,
        paymentMethod: effectivePaymentMethod,
        evaluation: data.evaluation,
        upfrontPaidInr: data.upfrontPaidInr,
        codBalanceInr: data.codBalanceInr,
        items: [...items],
      };
      setPendingContext(context);
      setGatewaySession({
        mode: data.mode === 'live' ? 'live' : 'sandbox',
        keyId: data.keyId,
        razorpayOrderId: data.razorpayOrderId,
        orderNumber: data.orderNumber,
        amountInr: data.amountInr,
        amountPaise: data.amountPaise,
        currency: data.currency || 'INR',
        codBalanceInr: data.codBalanceInr,
        upiUri: data.upiUri,
      });
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : 'Unable to start checkout right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentVerified = async (result: {
    paymentId: string;
    paymentRail: PaymentRail;
    orderNumber: string;
  }) => {
    if (!pendingContext) return;
    await finalizeOrder(pendingContext, result.paymentRail, result.paymentId);
  };

  const headingClass = 'text-base font-semibold text-[#211B2E] dark:text-[#F5F1FC]';
  const cardClass = 'rounded-2xl border border-[#E5DEF0] bg-white p-5 dark:border-[#32294A] dark:bg-[#171224]';

  if (confirmedOrder) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <section className={`${cardClass} space-y-5`} aria-label="Order confirmation receipt">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-1 h-7 w-7 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Order confirmed</p>
              <h1 className="mt-1 font-display text-2xl font-semibold">Thank you for choosing handmade.</h1>
              <p className="mt-1 text-sm text-[#5A5268] dark:text-[#BFB5D4]">Receipt · {confirmedOrder.orderNumber}</p>
            </div>
          </div>
          <div className="grid gap-3 border-y border-[#E5DEF0] py-4 text-sm dark:border-[#32294A] sm:grid-cols-2">
            <p><span className="text-[#5A5268] dark:text-[#BFB5D4]">Delivering to </span>{confirmedOrder.customerName} · {confirmedOrder.destPincode}</p>
            <p><span className="text-[#5A5268] dark:text-[#BFB5D4]">Delivery estimate </span>{confirmedOrder.estimatedDeliveryText}</p>
            <p><span className="text-[#5A5268] dark:text-[#BFB5D4]">Total </span>{formatInr(confirmedOrder.totalInr)}</p>
            <p><span className="text-[#5A5268] dark:text-[#BFB5D4]">Payment </span>{paymentReference || 'Cash on Delivery'}</p>
          </div>
          {confirmedOrder.items?.some((item) => item.giftMessage?.trim()) && (
            <div className="rounded-xl bg-[#FBF9FD] p-4 text-sm dark:bg-[#1A1527]">
              <p className="font-semibold">Gift messages</p>
              {confirmedOrder.items.filter((item) => item.giftMessage?.trim()).map((item) => (
                <p key={item.compositeKey} className="mt-1 text-[#5A5268] dark:text-[#BFB5D4]">{item.title}: {item.giftMessage}</p>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={onOpenWorkspace} className="rounded-lg bg-[#5E43A6] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4B338C]">Track Order</button>
            <button type="button" onClick={onContinueShopping} className="rounded-lg border border-[#E5DEF0] px-4 py-2.5 text-sm font-semibold dark:border-[#3A3054]">Continue Shopping</button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-7 text-[#211B2E] dark:text-[#F5F1FC] sm:px-6 lg:py-10">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5E43A6] dark:text-[#C4AEFA]">Secure checkout</p>
          <h1 className="mt-1 font-display text-2xl font-semibold">Complete your gift order</h1>
        </div>
        <button type="button" onClick={onClose} className="rounded-lg border border-[#E5DEF0] px-3 py-2 text-xs font-semibold dark:border-[#3A3054]">Back to cart</button>
      </div>

      {!isAuthenticated && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5DEF0] bg-[#F3EFFA] p-4 text-sm dark:border-[#32294A] dark:bg-[#241D35]">
          <div><p className="font-semibold">Want to track your order later?</p><p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Sign in, or continue as a guest.</p></div>
          <button type="button" onClick={openAuthModal} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#5E43A6] dark:bg-[#171224] dark:text-[#C4AEFA]">Sign in</button>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <section className={cardClass}>
            <button type="button" onClick={() => setActiveStep(activeStep === 1 ? 0 : 1)} className="flex w-full items-center justify-between text-left" aria-expanded={activeStep === 1}>
              <span className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#5E43A6] text-xs font-bold text-white">1</span><span><span className={headingClass}>Delivery address</span><span className="mt-0.5 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{selectedAddress ? `${selectedAddress.recipientName} · ${selectedAddress.pincode}` : 'Choose a saved address or enter guest details'}</span></span></span>
              {activeStep === 1 ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {activeStep === 1 && <div className="mt-5 space-y-4">
              {savedAddresses.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{savedAddresses.map((address) => <label key={address.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm ${selectedAddress?.id === address.id ? 'border-[#5E43A6] bg-[#F3EFFA] dark:border-[#B89FF6] dark:bg-[#241D35]' : 'border-[#E5DEF0] dark:border-[#32294A]'}`}><input type="radio" name="checkout-address" checked={selectedAddress?.id === address.id} onChange={() => void onSelectAddress(address)} className="mt-1 accent-[#5E43A6]" /><span><span className="flex items-center gap-1 font-semibold"><MapPin className="h-3.5 w-3.5" />{address.label === 'Other' ? address.customLabel || 'Other' : address.label}</span><span className="mt-1 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{address.recipientName} · {address.flatHouse}, {address.areaStreet}, {address.city} {address.pincode}</span></span></label>)}</div>}
              <div className="flex flex-wrap gap-2"><button type="button" onClick={onOpenAddressManager} className="rounded-lg border border-[#D4C7EB] px-3 py-2 text-xs font-semibold text-[#5E43A6] hover:bg-[#F3EFFA] dark:border-[#433563] dark:text-[#C4AEFA]">+ Add a New Address</button>{selectedAddress && <button type="button" onClick={() => void onSelectAddress(selectedAddress)} className="rounded-lg bg-[#5E43A6] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4B338C]">Deliver Here</button>}</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Recipient name<input aria-label="Recipient name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} required minLength={2} placeholder="Name on the parcel" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" /></label>
                <div><p className="mb-1 text-xs font-semibold">Delivery PIN</p><PincodeChecker pincode={pincode} pinInfo={pinInfo} onPincodeChecked={onPincodeChecked} craftingLeadDays={evaluation.consolidated.maxLeadDays} weightGrams={evaluation.totalWeightGrams} compact /></div>
              </div>
              <button type="button" onClick={() => setActiveStep(2)} className="rounded-lg bg-[#211B2E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#5E43A6] dark:bg-[#5E43A6] dark:hover:bg-[#4B338C]">Continue to order summary</button>
            </div>}
          </section>

          <section className={cardClass}>
            <button type="button" onClick={() => setActiveStep(activeStep === 2 ? 0 : 2)} className="flex w-full items-center justify-between text-left" aria-expanded={activeStep === 2}>
              <span className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#5E43A6] text-xs font-bold text-white">2</span><span><span className={headingClass}>Order summary & delivery date</span><span className="mt-0.5 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{items.reduce((sum, item) => sum + item.quantity, 0)} items · {shippingMode === 'SPLIT' && evaluation.isMixedCart ? 'Split shipment' : 'Consolidated delivery'}</span></span></span>
              {activeStep === 2 ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {activeStep === 2 && <div className="mt-5 space-y-4">
              <ul className="divide-y divide-[#E5DEF0] dark:divide-[#32294A]">{items.map((item) => <li key={item.compositeKey} className="flex gap-3 py-3 first:pt-0 last:pb-0"><img src={item.imageUrl} alt="" className="h-16 w-16 rounded-lg object-cover" /><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{item.title}</p><p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">{item.variantLabel} · Qty {item.quantity} · {formatInr(item.unitPriceInr * item.quantity)}</p><p className="mt-1 text-[11px] text-[#5E43A6] dark:text-[#C4AEFA]">{getProductDeliveryDateLabel(item.craftingLeadDays, pincode, pinInfo) ? `Estimated delivery by ${getProductDeliveryDateLabel(item.craftingLeadDays, pincode, pinInfo)}` : 'Enter a serviceable PIN for an estimated delivery date.'}</p>{item.giftWrapIncluded !== false && <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Complimentary gift wrap included</p>}{item.giftMessage?.trim() && <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">Gift message: {item.giftMessage}</p>}</div><div className="flex items-center gap-1"><button type="button" aria-label={`Decrease quantity for ${item.title}`} onClick={() => onUpdateQty(item.compositeKey, -1)} className="rounded border border-[#E5DEF0] px-2 py-1 text-xs dark:border-[#3A3054]">−</button><button type="button" aria-label={`Increase quantity for ${item.title}`} onClick={() => onUpdateQty(item.compositeKey, 1)} className="rounded border border-[#E5DEF0] px-2 py-1 text-xs dark:border-[#3A3054]">+</button><button type="button" onClick={() => onRemoveItem(item.compositeKey)} className="ml-1 text-xs text-rose-700 dark:text-rose-400">Remove</button></div></li>)}</ul>
              {evaluation.isMixedCart && <div className="grid gap-2 sm:grid-cols-2"><button type="button" onClick={() => setShippingMode('CONSOLIDATED')} className={`rounded-xl border p-3 text-left text-xs ${shippingMode === 'CONSOLIDATED' ? 'border-[#5E43A6] bg-[#F3EFFA] dark:border-[#B89FF6] dark:bg-[#241D35]' : 'border-[#E5DEF0] dark:border-[#32294A]'}`}><span className="font-semibold">Consolidated (1 Box)</span><span className="mt-1 block">Arrives by {evaluation.consolidated.estimatedDateLabel} · {evaluation.consolidated.shippingFeeInr ? formatInr(evaluation.consolidated.shippingFeeInr) : 'Free delivery'}</span></button><button type="button" onClick={() => setShippingMode('SPLIT')} className={`rounded-xl border p-3 text-left text-xs ${shippingMode === 'SPLIT' ? 'border-[#5E43A6] bg-[#F3EFFA] dark:border-[#B89FF6] dark:bg-[#241D35]' : 'border-[#E5DEF0] dark:border-[#32294A]'}`}><span className="font-semibold">Split Shipment (2 Boxes)</span><span className="mt-1 block">Ready: {evaluation.split.readyToShipDateLabel} · Handmade: {evaluation.split.madeToOrderDateLabel} · {formatInr(evaluation.split.shippingFeeInr)}</span></button></div>}
              <button type="button" onClick={() => setActiveStep(3)} className="rounded-lg bg-[#211B2E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#5E43A6] dark:bg-[#5E43A6] dark:hover:bg-[#4B338C]">Continue to payment</button>
            </div>}
          </section>

          <section className={cardClass}>
            <button type="button" onClick={() => setActiveStep(activeStep === 3 ? 0 : 3)} className="flex w-full items-center justify-between text-left" aria-expanded={activeStep === 3}>
              <span className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#5E43A6] text-xs font-bold text-white">3</span><span><span className={headingClass}>Payment</span><span className="mt-0.5 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">Secure payment · Guest checkout available</span></span></span>
              {activeStep === 3 ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {activeStep === 3 && <div className="mt-5 space-y-3">
              <label className="flex cursor-pointer gap-3 rounded-xl border border-[#E5DEF0] p-3 dark:border-[#32294A]"><input type="radio" name="checkout-payment" checked={paymentMethod === 'PREPAID_RAZORPAY'} onChange={() => setPaymentMethod('PREPAID_RAZORPAY')} className="mt-1 accent-[#5E43A6]" /><span className="flex-1"><span className="flex items-center gap-2 text-sm font-semibold"><Smartphone className="h-4 w-4 text-[#5E43A6]" />UPI, Card or NetBanking</span><span className="mt-1 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">Choose a payment option securely in this page.</span></span></label>
              {effectivePaymentMethod === 'PREPAID_RAZORPAY' && <div className="grid gap-2 sm:grid-cols-2">{PAYMENT_RAILS.map((rail) => <label key={rail.id} className={`cursor-pointer rounded-lg border p-3 text-xs ${paymentRail === rail.id ? 'border-[#5E43A6] bg-[#F3EFFA] dark:border-[#B89FF6] dark:bg-[#241D35]' : 'border-[#E5DEF0] dark:border-[#32294A]'}`}><span className="flex items-start gap-2"><input type="radio" name="payment-rail" checked={paymentRail === rail.id} onChange={() => setPaymentRail(rail.id)} className="mt-0.5 accent-[#5E43A6]" /><span><span className="block font-semibold">{rail.label}</span><span className="mt-0.5 block text-[#5A5268] dark:text-[#BFB5D4]">{rail.detail}</span></span></span>{rail.id === 'UPI_ID' && paymentRail === 'UPI_ID' && <input aria-label="UPI ID" value={upiId} onChange={(event) => setUpiId(event.target.value)} placeholder="name@bank" className="mt-2 w-full rounded-md border border-[#E5DEF0] bg-white px-2.5 py-2 dark:border-[#3A3054] dark:bg-[#1A1527]" />}</label>)}</div>}
              {evaluation.hybridEligible && <label className="flex cursor-pointer gap-3 rounded-xl border border-[#E5DEF0] p-3 dark:border-[#32294A]"><input type="radio" name="checkout-payment" checked={paymentMethod === 'HYBRID_30_70'} onChange={() => { setPaymentMethod('HYBRID_30_70'); setPaymentRail('GPAY'); }} className="mt-1 accent-[#5E43A6]" /><span><span className="block text-sm font-semibold">{storePolicy.hybridDepositPercent}% UPI Deposit + 70% COD</span><span className="mt-1 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">Pay {formatInr(evaluation.hybridDepositInr)} now, {formatInr(evaluation.hybridCodBalanceInr)} on delivery.</span></span></label>}
              <label className={`flex gap-3 rounded-xl border p-3 ${evaluation.codEligible ? 'cursor-pointer border-[#E5DEF0] dark:border-[#32294A]' : 'cursor-not-allowed border-[#E5DEF0] opacity-60 dark:border-[#32294A]'}`}><input type="radio" name="checkout-payment" disabled={!evaluation.codEligible} checked={paymentMethod === 'COD' && evaluation.codEligible} onChange={() => setPaymentMethod('COD')} className="mt-1 accent-[#5E43A6]" /><span><span className="block text-sm font-semibold">Cash on Delivery</span><span className="mt-1 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{evaluation.codEligible ? `Eligible for PIN ${pincode}` : evaluation.codBlockedReason || 'Not eligible for this cart.'}</span></span></label>
              {checkoutError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{checkoutError}</p>}
              <button type="button" disabled={submitting || Boolean(gatewaySession)} onClick={() => void handlePlaceOrder()} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#211B2E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#5E43A6] disabled:opacity-60 dark:bg-[#5E43A6] dark:hover:bg-[#4B338C]"><ShieldCheck className="h-4 w-4" />{submitting ? 'Preparing secure payment…' : effectivePaymentMethod === 'COD' ? `Place COD Order · ${formatInr(evaluation.grandTotalInr)}` : effectivePaymentMethod === 'HYBRID_30_70' ? `Pay ${formatInr(evaluation.hybridDepositInr)} Deposit` : `Pay ${formatInr(evaluation.grandTotalInr)}`}</button>
            </div>}
          </section>
          {gatewaySession && pendingContext && <div className={`${cardClass} scroll-mt-24`}><h2 className={`${headingClass} mb-3`}>Choose and confirm payment</h2><PaymentGatewayModal session={gatewaySession} presentation="inline" initialRail={paymentRail} initialUpiId={upiId} customerName={pendingContext.buyerName} customerEmail={profile?.email || user?.email || credentialUser?.email || undefined} customerPhone={selectedAddress?.phone || profile?.phone || user?.phone || credentialUser?.phone} deliveryAddressSummary={selectedAddress ? `${selectedAddress.flatHouse}, ${selectedAddress.areaStreet}, ${selectedAddress.city} ${selectedAddress.pincode}` : undefined} onClose={() => setGatewaySession(null)} onVerifiedSuccess={handlePaymentVerified} /></div>}
        </div>

        <aside className={`${cardClass} space-y-4 lg:sticky lg:top-28 lg:col-span-4`}>
          <h2 className={headingClass}>Price Details</h2>
          <div className="space-y-2 border-b border-[#E5DEF0] pb-4 text-sm dark:border-[#32294A]">
            <p className="flex justify-between"><span className="text-[#5A5268] dark:text-[#BFB5D4]">Items ({items.reduce((sum, item) => sum + item.quantity, 0)})</span><span>{formatInr(evaluation.subtotalInr)}</span></p>
            <p className="flex justify-between"><span className="text-[#5A5268] dark:text-[#BFB5D4]">Delivery ({shippingMode === 'SPLIT' && evaluation.isMixedCart ? '2 Boxes' : '1 Box'})</span><span>{evaluation.activeShippingFeeInr ? formatInr(evaluation.activeShippingFeeInr) : 'FREE'}</span></p>
            {saturdayDiscount.discountInr > 0 && <p className="flex justify-between text-emerald-700 dark:text-emerald-400"><span>Saturday Auto-Offer</span><span>−{formatInr(saturdayDiscount.discountInr)}</span></p>}
          </div>
          <p className="flex justify-between text-base font-semibold"><span>Total payable</span><span>{formatInr(evaluation.grandTotalInr)}</span></p>
          <div className="rounded-lg bg-[#FBF9FD] p-3 text-xs dark:bg-[#1A1527]"><p className="flex items-center gap-2 font-semibold"><Truck className="h-4 w-4 text-[#5E43A6]" />{evaluation.isMixedCart && shippingMode === 'SPLIT' ? 'Split delivery' : 'Consolidated delivery'}</p><p className="mt-1 text-[#5A5268] dark:text-[#BFB5D4]">{evaluation.isMixedCart && shippingMode === 'SPLIT' ? `Ready by ${evaluation.split.readyToShipDateLabel}; handmade by ${evaluation.split.madeToOrderDateLabel}` : evaluation.consolidated.estimatedDateLabel}</p></div>
          <div className="flex items-start gap-2 text-xs text-[#5A5268] dark:text-[#BFB5D4]"><Package className="mt-0.5 h-4 w-4 shrink-0 text-[#5E43A6]" /><span>Complimentary gift wrap included. Each item’s gift note travels with the order.</span></div>
          <p className="flex items-center gap-2 text-[11px] text-[#5A5268] dark:text-[#BFB5D4]"><CreditCard className="h-3.5 w-3.5" />COD, UPI and eligible deposit options are confirmed against your PIN and cart.</p>
        </aside>
      </div>
    </main>
  );
}
