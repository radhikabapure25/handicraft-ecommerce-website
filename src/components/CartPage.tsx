import React, { useMemo } from 'react';
import { ArrowRight, Heart, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import {
  evaluateCartFulfillmentAndCod,
  formatInr,
  getProductDeliveryDateLabel,
} from '../domain/commerce';
import { calculateSaturdayDiscountInr, type SaturdayOfferStatus } from '../domain/saturdayOffers';
import type {
  CartLineItem,
  PinCodeServiceability,
  SavedAddress,
  StorePolicy,
} from '../domain/types';

interface CartPageProps {
  items: CartLineItem[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  selectedAddress: SavedAddress | null;
  wishlistIds: string[];
  storePolicy: StorePolicy;
  saturdayOffer: SaturdayOfferStatus;
  onNavigate: (path: string) => void;
  onOpenProduct: (productId: string) => void;
  onOpenAddressManager: () => void;
  onUpdateQty: (compositeKey: string, delta: number) => void;
  onRemoveItem: (compositeKey: string) => void;
  onToggleWishlist: (productId: string) => void;
  onUpdateGiftMessage: (compositeKey: string, value: string) => void;
  onToggleGiftWrap: (compositeKey: string, included: boolean) => void;
}

export function CartPage({
  items,
  pincode,
  pinInfo,
  selectedAddress,
  wishlistIds,
  storePolicy,
  saturdayOffer,
  onNavigate,
  onOpenProduct,
  onOpenAddressManager,
  onUpdateQty,
  onRemoveItem,
  onToggleWishlist,
  onUpdateGiftMessage,
  onToggleGiftWrap,
}: CartPageProps) {
  const evaluation = useMemo(
    () => evaluateCartFulfillmentAndCod(items, pinInfo, 'CONSOLIDATED', storePolicy),
    [items, pinInfo, storePolicy],
  );
  const offer = useMemo(
    () => calculateSaturdayDiscountInr(evaluation.subtotalInr, saturdayOffer),
    [evaluation.subtotalInr, saturdayOffer],
  );
  const total = Math.max(0, evaluation.grandTotalInr - offer.discountInr);
  const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const shippingRemaining = Math.max(0, storePolicy.freeShippingThresholdInr - evaluation.subtotalInr);
  const savings = offer.discountInr + (
    evaluation.activeShippingFeeInr === 0
      ? pinInfo?.baseShippingInr ?? 99
      : 0
  );

  if (items.length === 0) {
    return (
      <main className="min-h-[65vh] bg-[#FBF9FD] px-4 py-12 text-[#211B2E] dark:bg-[#100D18] dark:text-[#F5F1FC] sm:px-6">
        <div className="mx-auto max-w-3xl rounded-2xl border border-[#E5DEF0] bg-white p-10 text-center dark:border-[#32294A] dark:bg-[#1A1527]">
          <ShoppingBag className="mx-auto h-10 w-10 text-[#5E43A6]" />
          <h1 className="mt-4 font-display text-2xl font-semibold">Your cart is empty</h1>
          <p className="mt-2 text-sm text-[#5A5268] dark:text-[#BFB5D4]">Find a thoughtful handmade gift from an Indian artisan.</p>
          <button type="button" onClick={() => onNavigate('/')} className="mt-6 rounded-lg bg-[#5E43A6] px-5 py-3 text-sm font-semibold text-white hover:bg-[#4B338C]">Continue Shopping</button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[65vh] bg-[#FBF9FD] px-4 py-7 text-[#211B2E] dark:bg-[#100D18] dark:text-[#F5F1FC] sm:px-6 lg:py-10">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#C4AEFA]">Your Handicraft order</p>
            <h1 className="font-display text-3xl font-semibold">Shopping Cart</h1>
          </div>
          <span className="text-sm text-[#5A5268] dark:text-[#BFB5D4]">{quantity} items</span>
        </div>

        <div className="mb-5 rounded-xl border border-[#E5DEF0] bg-white p-4 dark:border-[#32294A] dark:bg-[#1A1527]">
          {shippingRemaining === 0 ? (
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">🎉 You've unlocked FREE insured shipping!</p>
          ) : (
            <>
              <p className="text-sm font-semibold">You're {formatInr(shippingRemaining)} away from FREE shipping</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E5DEF0] dark:bg-[#32294A]" role="progressbar" aria-label="Progress to free shipping" aria-valuenow={Math.min(100, Math.round(evaluation.subtotalInr / storePolicy.freeShippingThresholdInr * 100))} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-[#5E43A6]" style={{ width: `${Math.min(100, evaluation.subtotalInr / storePolicy.freeShippingThresholdInr * 100)}%` }} />
              </div>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <section className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5DEF0] bg-white p-4 dark:border-[#32294A] dark:bg-[#1A1527]">
              <div>
                <p className="text-sm font-semibold">Deliver to: {selectedAddress?.recipientName || 'Choose a delivery address'}</p>
                <p className="mt-0.5 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                  {selectedAddress
                    ? `${selectedAddress.flatHouse}, ${selectedAddress.areaStreet} — ${selectedAddress.pincode} (${selectedAddress.city})`
                    : `PIN ${pincode}${pinInfo?.city ? ` · ${pinInfo.city}` : ''}`}
                </p>
              </div>
              <button type="button" onClick={onOpenAddressManager} className="rounded-lg border border-[#D4C7EB] px-3 py-2 text-xs font-semibold text-[#5E43A6] hover:bg-[#F3EFFA] dark:border-[#433563] dark:text-[#C4AEFA] dark:hover:bg-[#241D35]">Change</button>
            </div>

            <ul className="divide-y divide-[#E5DEF0] overflow-hidden rounded-xl border border-[#E5DEF0] bg-white dark:divide-[#32294A] dark:border-[#32294A] dark:bg-[#1A1527]">
              {items.map((item) => (
                <li key={item.compositeKey} className="flex gap-4 p-4 sm:p-5">
                  <img src={item.imageUrl} alt={item.title} className="h-24 w-24 shrink-0 rounded-lg bg-[#F3EFFA] object-cover dark:bg-[#241D35]" referrerPolicy="no-referrer" />
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => onOpenProduct(item.productId)} className="text-left text-sm font-semibold hover:text-[#5E43A6] dark:hover:text-[#C4AEFA]">{item.title}</button>
                    <p className="mt-1 text-xs text-[#5A5268] dark:text-[#BFB5D4]">{item.variantLabel} · {item.fulfillmentType === 'READY_TO_SHIP' ? 'Ready to ship' : `Made to order (${item.craftingLeadDays} days)`}</p>
                    <p className="mt-1 text-xs font-medium text-[#5E43A6] dark:text-[#C4AEFA]">
                      {getProductDeliveryDateLabel(item.craftingLeadDays, pincode, pinInfo)
                        ? `Estimated delivery by ${getProductDeliveryDateLabel(item.craftingLeadDays, pincode, pinInfo)}`
                        : 'Enter a serviceable PIN for an estimated delivery date.'}
                    </p>
                    {item.customizationPayload.engravingText && <p className="mt-1 text-xs text-[#5A5268] dark:text-[#BFB5D4]">Engraving: {item.customizationPayload.engravingText}</p>}
                    {item.customizationPayload.ribbonColor && <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Ribbon: {item.customizationPayload.ribbonColor}</p>}
                    {item.customizationPayload.giftNote && <p className="line-clamp-1 text-xs text-[#5A5268] dark:text-[#BFB5D4]">Gift note: {item.customizationPayload.giftNote}</p>}
                    {item.customizationPayload.uploadedPhotoName && <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Private photo: {item.customizationPayload.uploadedPhotoName}</p>}
                    <label className="mt-3 block text-xs font-medium">
                      Add gift message for this item
                      <textarea value={item.giftMessage ?? ''} maxLength={240} onChange={(event) => onUpdateGiftMessage(item.compositeKey, event.target.value)} rows={2} placeholder="Write a short message to include with this gift" className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2 text-sm dark:border-[#3A3054] dark:bg-[#130F1F]" />
                    </label>
                    <label className="mt-2 inline-flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={item.giftWrapIncluded !== false} onChange={(event) => onToggleGiftWrap(item.compositeKey, event.target.checked)} className="accent-[#5E43A6]" />
                      Complimentary gift wrap included
                    </label>
                    <p className="mt-2 font-mono text-sm font-semibold">{formatInr(item.unitPriceInr * item.quantity)}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center rounded-md border border-[#E5DEF0] dark:border-[#3A3054]">
                        <button type="button" onClick={() => onUpdateQty(item.compositeKey, -1)} aria-label={`Decrease ${item.title} quantity`} className="p-1.5"><Minus className="h-3.5 w-3.5" /></button>
                        <span className="px-2 text-xs tabular-nums">{item.quantity}</span>
                        <button type="button" onClick={() => onUpdateQty(item.compositeKey, 1)} aria-label={`Increase ${item.title} quantity`} className="p-1.5"><Plus className="h-3.5 w-3.5" /></button>
                      </div>
                      <button type="button" onClick={() => { if (!wishlistIds.includes(item.productId)) onToggleWishlist(item.productId); onRemoveItem(item.compositeKey); }} className="inline-flex items-center gap-1 text-xs font-medium text-[#5E43A6] hover:underline dark:text-[#C4AEFA]"><Heart className="h-3.5 w-3.5" /> Save for Later</button>
                      <button type="button" onClick={() => onRemoveItem(item.compositeKey)} className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"><Trash2 className="h-3.5 w-3.5" /> Remove</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <aside className="rounded-xl border border-[#E5DEF0] bg-white p-5 dark:border-[#32294A] dark:bg-[#1A1527] lg:sticky lg:top-36 lg:col-span-4">
            <h2 className="text-base font-semibold">Price Details</h2>
            <p className="mt-2 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
              {evaluation.codEligible
                ? 'Cash on Delivery may be available for this order.'
                : evaluation.hybridEligible
                  ? `${storePolicy.hybridDepositPercent}% UPI deposit + remaining balance on delivery may be available.`
                  : 'UPI and cards are available. COD and hybrid eligibility is confirmed at checkout.'}
            </p>
            <p className="mt-1 text-xs text-[#5A5268] dark:text-[#BFB5D4]">{items.filter((item) => item.giftWrapIncluded !== false).length} of {items.length} items include complimentary gift wrap.</p>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3"><span className="text-[#5A5268] dark:text-[#BFB5D4]">Price ({quantity} items)</span><span>{formatInr(evaluation.subtotalInr)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-[#5A5268] dark:text-[#BFB5D4]">Delivery Charges</span><span>{evaluation.activeShippingFeeInr === 0 ? 'FREE' : formatInr(evaluation.activeShippingFeeInr)}</span></div>
              {offer.discountInr > 0 && <div className="flex justify-between gap-3 text-emerald-700 dark:text-emerald-400"><span>Saturday Auto-Offer</span><span>−{formatInr(offer.discountInr)}</span></div>}
              <div className="flex justify-between gap-3 border-t border-[#E5DEF0] pt-3 font-semibold dark:border-[#32294A]"><span>Total Payable</span><span>{formatInr(total)}</span></div>
            </div>
            {savings > 0 && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">You will save {formatInr(savings)} on this order.</p>}
            <button type="button" onClick={() => onNavigate('/checkout')} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5E43A6] px-4 py-3 text-sm font-semibold text-white hover:bg-[#4B338C]">Proceed to Checkout <ArrowRight className="h-4 w-4" /></button>
            <p className="mt-3 text-center text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">Secure payments · Indian artisan-made gifts</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
