import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { normalizeAuthIdentifier } from '../domain/paymentRails';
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
  OrderDeliveryAddress,
  PaymentMethod,
  PaymentRail,
  PinCodeServiceability,
  SavedAddress,
  ShippingMode,
} from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';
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
  onPincodeChange: (pincode: string) => void;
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
  customerPhone: string;
  deliveryAddress: OrderDeliveryAddress;
  deliveryAddressText: string;
  activePin: string;
  shippingMode: ShippingMode;
  paymentMethod: PaymentMethod;
  evaluation: ReturnType<typeof evaluateCartFulfillmentAndCod>;
  upfrontPaidInr: number;
  codBalanceInr: number;
  items: CartLineItem[];
}

type CheckoutAddressForm = Omit<OrderDeliveryAddress, 'phone'> & { phone: string };

function phoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.length === 12 && digits.startsWith('91')
    ? digits.slice(2)
    : digits.slice(0, 10);
}

function addressFormFromSaved(address: SavedAddress): CheckoutAddressForm {
  return {
    label: address.label,
    customLabel: address.customLabel,
    recipientName: address.recipientName,
    phone: phoneDigits(address.phone),
    flatHouse: address.flatHouse,
    areaStreet: address.areaStreet,
    landmark: address.landmark ?? '',
    city: address.city,
    state: address.state,
    pincode: address.pincode,
  };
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
  onPincodeChange,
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
  const [useSavedAddress, setUseSavedAddress] = useState(Boolean(selectedAddress));
  const [addressForm, setAddressForm] = useState<CheckoutAddressForm>(() => selectedAddress
    ? addressFormFromSaved(selectedAddress)
    : {
        recipientName: profile?.displayName || user?.displayName || credentialUser?.displayName || '',
        phone: '',
        flatHouse: '',
        areaStreet: '',
        landmark: '',
        city: '',
        state: '',
        pincode,
      });
  const [postalLookupStatus, setPostalLookupStatus] = useState('');
  const onSelectAddressRef = useRef(onSelectAddress);
  const onPincodeCheckedRef = useRef(onPincodeChecked);
  const onPincodeChangeRef = useRef(onPincodeChange);
  const autoSelectionAttempted = useRef(false);
  onSelectAddressRef.current = onSelectAddress;
  onPincodeCheckedRef.current = onPincodeChecked;
  onPincodeChangeRef.current = onPincodeChange;
  const [activeStep, setActiveStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [gatewaySession, setGatewaySession] = useState<GatewaySessionData | null>(null);
  const [pendingContext, setPendingContext] = useState<PendingOrderContext | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);
  const [paymentReference, setPaymentReference] = useState<string | null>(null);

  useEffect(() => {
    if (autoSelectionAttempted.current || savedAddresses.length === 0) return;
    autoSelectionAttempted.current = true;
    const preferredAddress =
      selectedAddress ??
      savedAddresses.find((address) => address.isDefault) ??
      savedAddresses[0];
    setUseSavedAddress(true);
    if (selectedAddress?.id !== preferredAddress.id) {
      void Promise.resolve(onSelectAddressRef.current(preferredAddress)).catch((error: unknown) => {
        setCheckoutError(error instanceof Error ? error.message : 'Could not load the saved address.');
      });
    }
  }, [savedAddresses, selectedAddress?.id]);

  useEffect(() => {
    if (!selectedAddress || !useSavedAddress) return;
    setAddressForm(addressFormFromSaved(selectedAddress));
  }, [selectedAddress, useSavedAddress]);

  useEffect(() => {
    if (addressForm.recipientName.trim()) return;
    const knownName = profile?.displayName || user?.displayName || credentialUser?.displayName;
    if (knownName) {
      setAddressForm((current) => ({ ...current, recipientName: knownName }));
    }
  }, [addressForm.recipientName, profile?.displayName, user?.displayName, credentialUser?.displayName]);

  const activeAddressForm = useSavedAddress && selectedAddress
    ? addressFormFromSaved(selectedAddress)
    : addressForm;
  const activePin = activeAddressForm.pincode.trim();
  const activePinInfo = pinInfo?.pincode === activePin ? pinInfo : null;
  const normalizedPhone = normalizeAuthIdentifier(activeAddressForm.phone);
  const isDeliveryAddressComplete = Boolean(
    activeAddressForm.recipientName.trim().length >= 2 &&
    normalizedPhone.valid &&
    normalizedPhone.type === 'phone' &&
    activeAddressForm.flatHouse.trim() &&
    activeAddressForm.areaStreet.trim() &&
    isValidIndianPincode(activePin) &&
    activeAddressForm.city.trim() &&
    activeAddressForm.state.trim(),
  );
  const deliveryAddressForOrder: OrderDeliveryAddress = {
    ...(activeAddressForm.label ? { label: activeAddressForm.label } : {}),
    ...(activeAddressForm.customLabel ? { customLabel: activeAddressForm.customLabel } : {}),
    recipientName: activeAddressForm.recipientName.trim(),
    phone: normalizedPhone.valid && normalizedPhone.type === 'phone'
      ? normalizedPhone.normalized
      : '',
    flatHouse: activeAddressForm.flatHouse.trim(),
    areaStreet: activeAddressForm.areaStreet.trim(),
    ...(activeAddressForm.landmark?.trim() ? { landmark: activeAddressForm.landmark.trim() } : {}),
    city: activeAddressForm.city.trim(),
    state: activeAddressForm.state.trim(),
    pincode: activePin,
  };
  const deliveryAddressText = `${deliveryAddressForOrder.flatHouse}, ${deliveryAddressForOrder.areaStreet}${deliveryAddressForOrder.landmark ? `, ${deliveryAddressForOrder.landmark}` : ''}, ${deliveryAddressForOrder.city}, ${deliveryAddressForOrder.state} ${deliveryAddressForOrder.pincode}`;
  const totalWeightGrams = items.reduce(
    (total, item) => total + item.weightGrams * item.quantity,
    0,
  );

  useEffect(() => {
    if (useSavedAddress || !isValidIndianPincode(addressForm.pincode)) {
      setPostalLookupStatus('');
      return;
    }
    let active = true;
    const pin = addressForm.pincode;
    setPostalLookupStatus('Looking up city and state…');
    const timer = window.setTimeout(() => {
      void fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`)
        .then(async (response) => {
          if (!response.ok) throw new Error('Postal directory lookup failed.');
          const result = await response.json() as Array<{
            Status?: string;
            PostOffice?: Array<{ District?: string; State?: string }>;
          }>;
          const postOffice = result[0]?.Status === 'Success' ? result[0].PostOffice?.[0] : undefined;
          if (!postOffice?.District || !postOffice.State) {
            throw new Error('City and state were not found for this PIN.');
          }
          if (!active) return;
          setAddressForm((current) => current.pincode === pin
            ? { ...current, city: postOffice.District ?? '', state: postOffice.State ?? '' }
            : current);
          setPostalLookupStatus('City and state filled from the postal directory.');
        })
        .catch((error: unknown) => {
          if (active) {
            setPostalLookupStatus(error instanceof Error
              ? `${error.message} Enter city and state manually.`
              : 'City and state lookup failed. Enter them manually.');
          }
        });

      void apiFetch(`/api/logistics/serviceability?pincode=${encodeURIComponent(pin)}&weightGrams=${totalWeightGrams}`)
        .then(async (response) => {
          const result = await response.json();
          if (active && response.ok) {
            onPincodeCheckedRef.current(pin, result as PinCodeServiceability);
          } else if (active) {
            setCheckoutError('We could not confirm delivery serviceability for this PIN. You can continue, but the delivery estimate may be unavailable.');
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setCheckoutError(error instanceof Error
              ? `Delivery estimate unavailable: ${error.message}`
              : 'Delivery estimate unavailable for now.');
          }
        });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [addressForm.pincode, totalWeightGrams, useSavedAddress]);

  const baseEvaluation = useMemo(
    () => evaluateCartFulfillmentAndCod(items, activePinInfo, shippingMode, storePolicy),
    [items, activePinInfo, shippingMode, storePolicy],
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

  const updateAddressField = <K extends keyof CheckoutAddressForm>(
    field: K,
    value: CheckoutAddressForm[K],
  ) => {
    setAddressForm((current) => ({ ...current, [field]: value }));
  };

  const handlePincodeChange = (value: string) => {
    const nextPincode = value.replace(/\D/g, '').slice(0, 6);
    setAddressForm((current) => ({
        ...current,
        pincode: nextPincode,
        city: '',
        state: '',
    }));
    onPincodeChangeRef.current(nextPincode);
  };

  const handleSelectAddress = async (address: SavedAddress) => {
    setCheckoutError(null);
    setUseSavedAddress(true);
    setAddressForm(addressFormFromSaved(address));
    try {
        await onSelectAddressRef.current(address);
    } catch (error) {
        setCheckoutError(error instanceof Error ? error.message : 'Could not select this saved address.');
    }
  };

  const continueToOrderSummary = () => {
    if (!isDeliveryAddressComplete) {
        setCheckoutError('Fill in every required delivery field before continuing.');
        return;
    }
    setCheckoutError(null);
    setActiveStep(2);
  };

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
      customerPhone: context.customerPhone,
      deliveryAddress: context.deliveryAddress,
      deliveryAddressText: context.deliveryAddressText,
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
    setConfirmedOrder({
      ...savedOrder,
      customerName: context.buyerName,
      customerPhone: context.customerPhone,
      deliveryAddress: context.deliveryAddress,
    });
    setGatewaySession(null);
    setPendingContext(null);
    onOrderConfirmed();
    onClearCart();
  };

  const handlePlaceOrder = async () => {
    setCheckoutError(null);
    if (!isDeliveryAddressComplete) {
      setCheckoutError('Complete the delivery address, including a valid Indian mobile number and PIN, before placing your order.');
      setActiveStep(1);
      return;
    }
    const activePin = deliveryAddressForOrder.pincode;
    const buyerName = deliveryAddressForOrder.recipientName;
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
            customerName: buyerName,
            customerPhone: deliveryAddressForOrder.phone,
            deliveryAddress: deliveryAddressForOrder,
            deliveryAddressText,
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
          customerPhone: deliveryAddressForOrder.phone,
          deliveryAddress: deliveryAddressForOrder,
          deliveryAddressText,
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
          customerPhone: deliveryAddressForOrder.phone,
          deliveryAddress: deliveryAddressForOrder,
          deliveryAddressText,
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
        customerPhone: deliveryAddressForOrder.phone,
        deliveryAddress: deliveryAddressForOrder,
        deliveryAddressText,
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
              <p><span className="text-[#5A5268] dark:text-[#BFB5D4]">Delivering to </span>{confirmedOrder.deliveryAddress?.recipientName || confirmedOrder.customerName} · {confirmedOrder.customerPhone || confirmedOrder.deliveryAddress?.phone || 'Phone not provided'}<br />{confirmedOrder.deliveryAddressText || confirmedOrder.deliveryAddress ? (confirmedOrder.deliveryAddressText || `${confirmedOrder.deliveryAddress?.flatHouse}, ${confirmedOrder.deliveryAddress?.areaStreet}, ${confirmedOrder.deliveryAddress?.city}, ${confirmedOrder.deliveryAddress?.state} ${confirmedOrder.deliveryAddress?.pincode}`) : `PIN ${confirmedOrder.destPincode}`}</p>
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
              <span className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#5E43A6] text-xs font-bold text-white">1</span><span><span className={headingClass}>Delivery address</span><span className="mt-0.5 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{useSavedAddress && selectedAddress ? `${selectedAddress.recipientName} · +91 ${phoneDigits(selectedAddress.phone)} · ${selectedAddress.pincode}` : 'Enter a complete recipient and street address'}</span></span></span>
              {activeStep === 1 ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {activeStep === 1 && <div className="mt-5 space-y-4">
              {savedAddresses.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{savedAddresses.map((address) => <label key={address.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm ${useSavedAddress && selectedAddress?.id === address.id ? 'border-[#5E43A6] bg-[#F3EFFA] dark:border-[#B89FF6] dark:bg-[#241D35]' : 'border-[#E5DEF0] dark:border-[#32294A]'}`}><input type="radio" name="checkout-address" checked={useSavedAddress && selectedAddress?.id === address.id} onChange={() => void handleSelectAddress(address)} className="mt-1 accent-[#5E43A6]" /><span><span className="flex items-center gap-1 font-semibold"><MapPin className="h-3.5 w-3.5" />{address.label === 'Other' ? address.customLabel || 'Other' : address.label}</span><span className="mt-1 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{address.recipientName} · {address.flatHouse}, {address.areaStreet}, {address.city}, {address.state} {address.pincode}</span><span className="mt-1 block text-xs font-medium">+91 {phoneDigits(address.phone)}</span></span></label>)}</div>}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={onOpenAddressManager} className="rounded-lg border border-[#D4C7EB] px-3 py-2 text-xs font-semibold text-[#5E43A6] hover:bg-[#F3EFFA] dark:border-[#433563] dark:text-[#C4AEFA]">+ Add a New Address</button>
                {useSavedAddress && selectedAddress && <button type="button" onClick={() => { setUseSavedAddress(false); setAddressForm((current) => ({ ...current, label: undefined, customLabel: undefined })); setCheckoutError(null); }} className="rounded-lg border border-[#D4C7EB] px-3 py-2 text-xs font-semibold text-[#5E43A6] hover:bg-[#F3EFFA] dark:border-[#433563] dark:text-[#C4AEFA]">Use a different address</button>}
              </div>
              {useSavedAddress && selectedAddress ? (
                <div className="rounded-xl border border-[#E5DEF0] bg-[#FBF9FD] p-4 text-sm dark:border-[#32294A] dark:bg-[#1A1527]">
                  <p className="font-semibold">{selectedAddress.recipientName} · +91 {phoneDigits(selectedAddress.phone)}</p>
                  <p className="mt-1 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                    {selectedAddress.flatHouse}, {selectedAddress.areaStreet}
                    {selectedAddress.landmark ? `, ${selectedAddress.landmark}` : ''}
                    , {selectedAddress.city}, {selectedAddress.state} {selectedAddress.pincode}
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold">Recipient Name
                    <input aria-label="Recipient Name" autoComplete="name" value={addressForm.recipientName} onChange={(event) => updateAddressField('recipientName', event.target.value)} required minLength={2} placeholder="Name on the parcel" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" />
                  </label>
                  <label className="text-xs font-semibold">10-Digit Mobile
                    <span className="mt-1 flex overflow-hidden rounded-lg border border-[#E5DEF0] bg-white text-sm dark:border-[#3A3054] dark:bg-[#1A1527]"><span className="border-r border-[#E5DEF0] px-3 py-2.5 text-[#5A5268] dark:border-[#3A3054] dark:text-[#BFB5D4]">+91</span><input aria-label="10-Digit Mobile" autoComplete="tel-national" inputMode="numeric" value={addressForm.phone} onChange={(event) => updateAddressField('phone', event.target.value.replace(/\D/g, '').slice(0, 10))} required maxLength={10} placeholder="9876543210" className="min-w-0 flex-1 bg-transparent px-3 py-2.5 outline-none" /></span>
                  </label>
                  <label className="text-xs font-semibold">Flat / House / Building No.
                    <input aria-label="Flat / House / Building No." autoComplete="address-line1" value={addressForm.flatHouse} onChange={(event) => updateAddressField('flatHouse', event.target.value)} required placeholder="Flat, house or building" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" />
                  </label>
                  <label className="text-xs font-semibold">Street / Area / Locality
                    <input aria-label="Street / Area / Locality" autoComplete="address-line2" value={addressForm.areaStreet} onChange={(event) => updateAddressField('areaStreet', event.target.value)} required placeholder="Street, area or locality" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" />
                  </label>
                  <label className="text-xs font-semibold">6-Digit PIN
                    <input aria-label="6-Digit PIN" autoComplete="postal-code" inputMode="numeric" value={addressForm.pincode} onChange={(event) => handlePincodeChange(event.target.value)} required maxLength={6} placeholder="560001" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" />
                  </label>
                  <label className="text-xs font-semibold">City
                    <input aria-label="City" autoComplete="address-level2" value={addressForm.city} onChange={(event) => updateAddressField('city', event.target.value)} required placeholder="Auto-filled from PIN" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" />
                  </label>
                  <label className="text-xs font-semibold">State
                    <input aria-label="State" autoComplete="address-level1" value={addressForm.state} onChange={(event) => updateAddressField('state', event.target.value)} required placeholder="Auto-filled from PIN" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" />
                  </label>
                  <label className="text-xs font-semibold">Landmark <span className="font-normal text-[#5A5268] dark:text-[#BFB5D4]">(optional)</span>
                    <input aria-label="Landmark (optional)" autoComplete="off" value={addressForm.landmark ?? ''} onChange={(event) => updateAddressField('landmark', event.target.value)} placeholder="Nearby landmark" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2.5 text-sm dark:border-[#3A3054] dark:bg-[#1A1527]" />
                  </label>
                  {postalLookupStatus && <p role="status" className="text-xs text-[#5A5268] dark:text-[#BFB5D4] sm:col-span-2">{postalLookupStatus}</p>}
                </div>
              )}
              {checkoutError && activeStep === 1 && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{checkoutError}</p>}
              <button type="button" disabled={!isDeliveryAddressComplete} onClick={continueToOrderSummary} className="rounded-lg bg-[#211B2E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#5E43A6] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#5E43A6] dark:hover:bg-[#4B338C]">Continue to order summary</button>
            </div>}
          </section>

          <section className={cardClass}>
            <button type="button" onClick={() => setActiveStep(activeStep === 2 ? 0 : 2)} className="flex w-full items-center justify-between text-left" aria-expanded={activeStep === 2}>
              <span className="flex items-center gap-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#5E43A6] text-xs font-bold text-white">2</span><span><span className={headingClass}>Order summary & delivery date</span><span className="mt-0.5 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{items.reduce((sum, item) => sum + item.quantity, 0)} items · {shippingMode === 'SPLIT' && evaluation.isMixedCart ? 'Split shipment' : 'Consolidated delivery'}</span></span></span>
              {activeStep === 2 ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {activeStep === 2 && <div className="mt-5 space-y-4">
              <ul className="divide-y divide-[#E5DEF0] dark:divide-[#32294A]">{items.map((item) => {
                const itemDeliveryDate = getProductDeliveryDateLabel(item.craftingLeadDays, activePin, activePinInfo);
                return <li key={item.compositeKey} className="flex gap-3 py-3 first:pt-0 last:pb-0"><img src={item.imageUrl} alt="" className="h-16 w-16 rounded-lg object-cover" /><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{item.title}</p><p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">{item.variantLabel} · Qty {item.quantity} · {formatInr(item.unitPriceInr * item.quantity)}</p><p className="mt-1 text-[11px] text-[#5E43A6] dark:text-[#C4AEFA]">{itemDeliveryDate ? `Estimated delivery by ${itemDeliveryDate}` : 'Enter a serviceable PIN for an estimated delivery date.'}</p>{item.giftWrapIncluded !== false && <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Complimentary gift wrap included</p>}{item.giftMessage?.trim() && <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">Gift message: {item.giftMessage}</p>}</div><div className="flex items-center gap-1"><button type="button" aria-label={`Decrease quantity for ${item.title}`} onClick={() => onUpdateQty(item.compositeKey, -1)} className="rounded border border-[#E5DEF0] px-2 py-1 text-xs dark:border-[#3A3054]">−</button><button type="button" aria-label={`Increase quantity for ${item.title}`} onClick={() => onUpdateQty(item.compositeKey, 1)} className="rounded border border-[#E5DEF0] px-2 py-1 text-xs dark:border-[#3A3054]">+</button><button type="button" onClick={() => onRemoveItem(item.compositeKey)} className="ml-1 text-xs text-rose-700 dark:text-rose-400">Remove</button></div></li>;
              })}</ul>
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
              <label className={`flex gap-3 rounded-xl border p-3 ${evaluation.codEligible ? 'cursor-pointer border-[#E5DEF0] dark:border-[#32294A]' : 'cursor-not-allowed border-[#E5DEF0] opacity-60 dark:border-[#32294A]'}`}><input type="radio" name="checkout-payment" disabled={!evaluation.codEligible} checked={paymentMethod === 'COD' && evaluation.codEligible} onChange={() => setPaymentMethod('COD')} className="mt-1 accent-[#5E43A6]" /><span><span className="block text-sm font-semibold">Cash on Delivery</span><span className="mt-1 block text-xs text-[#5A5268] dark:text-[#BFB5D4]">{evaluation.codEligible ? `Eligible for PIN ${activePin}` : evaluation.codBlockedReason || 'Not eligible for this cart.'}</span></span></label>
              {checkoutError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{checkoutError}</p>}
              <button type="button" disabled={submitting || Boolean(gatewaySession)} onClick={() => void handlePlaceOrder()} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#211B2E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#5E43A6] disabled:opacity-60 dark:bg-[#5E43A6] dark:hover:bg-[#4B338C]"><ShieldCheck className="h-4 w-4" />{submitting ? 'Preparing secure payment…' : effectivePaymentMethod === 'COD' ? `Place COD Order · ${formatInr(evaluation.grandTotalInr)}` : effectivePaymentMethod === 'HYBRID_30_70' ? `Pay ${formatInr(evaluation.hybridDepositInr)} Deposit` : `Pay ${formatInr(evaluation.grandTotalInr)}`}</button>
            </div>}
          </section>
          {gatewaySession && pendingContext && <div className={`${cardClass} scroll-mt-24`}><h2 className={`${headingClass} mb-3`}>Choose and confirm payment</h2><PaymentGatewayModal session={gatewaySession} presentation="inline" initialRail={paymentRail} initialUpiId={upiId} customerName={pendingContext.buyerName} customerEmail={profile?.email || user?.email || credentialUser?.email || undefined} customerPhone={pendingContext.customerPhone} deliveryAddress={pendingContext.deliveryAddress} deliveryAddressText={pendingContext.deliveryAddressText} deliveryAddressSummary={pendingContext.deliveryAddressText} onClose={() => setGatewaySession(null)} onVerifiedSuccess={handlePaymentVerified} /></div>}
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
