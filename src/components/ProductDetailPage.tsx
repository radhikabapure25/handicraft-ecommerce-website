import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Heart, ShieldCheck, Star, Upload } from 'lucide-react';
import { computeCompositeCartKey, formatInr, getProductDeliveryDateLabel } from '../domain/commerce';
import type {
  CartLineItem,
  CustomizationPayload,
  PinCodeServiceability,
  Product,
  StorePolicy,
} from '../domain/types';
import { calculateSaturdayDiscountInr, type SaturdayOfferStatus } from '../domain/saturdayOffers';
import { PincodeChecker } from './PincodeChecker';
import { validateProductPhoto } from '../lib/productPhotoValidation';

interface ProductDetailPageProps {
  product: Product;
  products: Product[];
  recentlyViewedProducts: Product[];
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  saturdayOffer: SaturdayOfferStatus;
  storePolicy: StorePolicy;
  wishlistIds: string[];
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (item: CartLineItem) => void;
  onBuyNow: (item: CartLineItem) => void;
  onBackToShop: () => void;
  onGoToCart: () => void;
  onBrowseStudio: (studioName: string) => void;
  onSelectRelatedProduct: (product: Product) => void;
  onNotifyMe: (productId: string) => void;
}

export function ProductDetailPage({
  product,
  products,
  recentlyViewedProducts,
  pincode,
  pinInfo,
  saturdayOffer,
  storePolicy,
  wishlistIds,
  onPincodeChecked,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
  onBackToShop,
  onGoToCart,
  onBrowseStudio,
  onSelectRelatedProduct,
  onNotifyMe,
}: ProductDetailPageProps) {
  const [variantId, setVariantId] = useState(product.variants[0]?.id ?? '');
  const [imageIndex, setImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [engraving, setEngraving] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [ribbonColor, setRibbonColor] = useState(product.customizationSchema.ribbonColors?.[0] ?? '');
  const [photo, setPhoto] = useState<{ fileName: string; storagePath: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [giftWrapIncluded, setGiftWrapIncluded] = useState(true);
  const [notifySaved, setNotifySaved] = useState(false);

  useEffect(() => {
    setVariantId(product.variants[0]?.id ?? '');
    setImageIndex(0);
    setQuantity(1);
    setEngraving('');
    setGiftNote('');
    setRibbonColor(product.customizationSchema.ribbonColors?.[0] ?? '');
    setPhoto(null);
    setPhotoError(null);
    setAdded(false);
    setGiftWrapIncluded(true);
    setNotifySaved(false);
  }, [product.id, product.customizationSchema.ribbonColors]);

  const gallery = useMemo(
    () => product.galleryImages?.length ? product.galleryImages : [product.imageUrl],
    [product.galleryImages, product.imageUrl],
  );
  const variant = product.variants.find((item) => item.id === variantId) ?? product.variants[0];
  if (!variant) {
    return <div className="mx-auto max-w-7xl px-6 py-16 text-center">This product has no available variants.</div>;
  }
  const availableStock = Math.max(0, Math.min(product.stockCount, variant.stockQty));
  const saturdayDiscount = calculateSaturdayDiscountInr(variant.priceInr, saturdayOffer);
  const sellingPrice = Math.max(0, variant.priceInr - saturdayDiscount.discountInr);
  const mrpInr = Math.round(variant.priceInr * 1.18);
  const displayedMrpInr = saturdayDiscount.eligible ? variant.priceInr : mrpInr;
  const displayedDiscountPercent = Math.round((1 - sellingPrice / displayedMrpInr) * 100);
  const deliveryDate = getProductDeliveryDateLabel(product.craftingLeadDays, pincode, pinInfo);
  const codMayBeAvailable = Boolean(pinInfo?.serviceable && pinInfo.codAvailable && !product.isCustomizable);
  const hybridMayBeAvailable = Boolean(
    pinInfo?.serviceable && pinInfo.codAvailable && product.isCustomizable
      && storePolicy.allowHybridDeposit && variant.priceInr >= storePolicy.hybridMinOrderInr,
  );
  const recommendedProducts = products
    .filter((candidate) => candidate.active && candidate.id !== product.id
      && (candidate.category === product.category || candidate.sellerName === product.sellerName))
    .slice(0, 4);

  const makeCartItem = (): CartLineItem => {
    const customizationPayload: CustomizationPayload = {
      ...(engraving.trim() ? { engravingText: engraving.trim() } : {}),
      ...(giftNote.trim() ? { giftNote: giftNote.trim() } : {}),
      ...(ribbonColor ? { ribbonColor } : {}),
      ...(photo ? { uploadedPhotoName: photo.fileName, uploadedPhotoStoragePath: photo.storagePath } : {}),
    };
    return {
      compositeKey: computeCompositeCartKey(product.id, variant.id, customizationPayload, null),
      productId: product.id,
      variantId: variant.id,
      variantLabel: variant.label,
      title: product.title,
      imageUrl: product.imageUrl,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      unitPriceInr: variant.priceInr,
      weightGrams: variant.weightGrams,
      quantity,
      giftWrapIncluded,
      fulfillmentType: product.fulfillmentType,
      craftingLeadDays: product.craftingLeadDays,
      isCustomizable: product.isCustomizable,
      giftBoxGroupId: null,
      customizationPayload,
    };
  };

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhoto(null);
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      setPhoto(await validateProductPhoto(file));
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Photo validation failed. Try again.');
    } finally {
      setPhotoBusy(false);
      event.target.value = '';
    }
  };

  const addItem = (buyNow: boolean) => {
    const item = makeCartItem();
    if (buyNow) onBuyNow(item);
    else onAddToCart(item);
    setAdded(!buyNow);
  };

  return (
    <main className="min-h-[65vh] bg-[#FBF9FD] px-4 py-6 text-[#211B2E] dark:bg-[#100D18] dark:text-[#F5F1FC] sm:px-6 lg:py-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-5 flex flex-wrap items-center gap-2 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
          <button type="button" onClick={onBackToShop} className="inline-flex items-center gap-1 font-semibold text-[#5E43A6] hover:underline dark:text-[#C4AEFA]">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Shop
          </button>
          <span aria-hidden="true">/</span><button type="button" onClick={onBackToShop} className="hover:underline">Home</button>
          <span aria-hidden="true">/</span><span>{product.category}</span>
          <span aria-hidden="true">/</span><span className="truncate text-[#211B2E] dark:text-[#F5F1FC]">{product.title}</span>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <section className="space-y-3 lg:col-span-4" aria-label="Product gallery">
            <div className="group aspect-[4/3] overflow-hidden rounded-2xl border border-[#E5DEF0] bg-white dark:border-[#32294A] dark:bg-[#1A1527]">
              <img src={gallery[imageIndex] ?? product.imageUrl} alt={product.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" referrerPolicy="no-referrer" />
            </div>
            {gallery.length > 1 && (
              <div className="flex gap-2 overflow-x-auto">
                {gallery.map((image, index) => (
                  <button key={`${product.id}-${index}`} type="button" onClick={() => setImageIndex(index)} aria-label={`View product image ${index + 1}`} className={`h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 ${index === imageIndex ? 'border-[#5E43A6]' : 'border-transparent'}`}>
                    <img src={image} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                  </button>
                ))}
              </div>
            )}
            {product.vendorDetails && (
              <aside className="rounded-xl border border-[#E5DEF0] bg-white p-4 text-xs dark:border-[#32294A] dark:bg-[#1A1527]">
                <p className="font-semibold">{product.vendorDetails.studioName}</p>
                <p className="mt-1 text-[#5A5268] dark:text-[#BFB5D4]">{product.vendorDetails.artisanLead} · {product.vendorDetails.city}, {product.vendorDetails.state}</p>
                <p className="mt-2 text-[#5A5268] dark:text-[#BFB5D4]">{product.vendorDetails.craftSpecialty}</p>
                <p className="mt-1 text-[#5E43A6] dark:text-[#C4AEFA]">{product.vendorDetails.gstVerified ? 'GST verified artisan' : 'Direct from an Indian artisan'}</p>
              </aside>
            )}
          </section>

          <section className="space-y-5 rounded-2xl border border-[#E5DEF0] bg-white p-5 dark:border-[#32294A] dark:bg-[#1A1527] sm:p-6 lg:col-span-5">
            <div>
              <p className="text-xs font-medium text-[#5E43A6] dark:text-[#C4AEFA]">{product.category} · by {product.sellerName}</p>
              <button type="button" onClick={() => onBrowseStudio(product.sellerName)} className="mt-1 text-xs font-semibold text-[#5E43A6] hover:underline dark:text-[#C4AEFA]">More from {product.vendorDetails?.studioName ?? product.sellerName} →</button>
              <h1 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">{product.title}</h1>
              <p className="mt-2 text-sm text-[#5A5268] dark:text-[#C7BDD9]">{product.subtitle}</p>
              <div className="mt-3 flex items-center gap-2 text-sm">
                <span className="inline-flex items-center gap-1 font-semibold"><Star className="h-4 w-4 fill-[#5E43A6] text-[#5E43A6] dark:fill-[#B89FF6] dark:text-[#B89FF6]" />{product.rating.toFixed(1)}</span>
                <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">({product.reviewCount.toLocaleString('en-IN')} reviews)</span>
              </div>
            </div>

            <div className="border-t border-[#E5DEF0] pt-4 dark:border-[#32294A]">
              <h2 className="mb-2 text-xs font-semibold">Choose a variant</h2>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((item) => (
                  <button key={item.id} type="button" onClick={() => setVariantId(item.id)} className={`rounded-lg border px-3 py-2 text-xs ${variant.id === item.id ? 'border-[#5E43A6] bg-[#F3EFFA] text-[#5E43A6] dark:bg-[#32294A] dark:text-[#C4AEFA]' : 'border-[#E5DEF0] dark:border-[#3A3054]'}`}>
                    {item.label} · {formatInr(item.priceInr)}
                  </button>
                ))}
              </div>
            </div>

            {product.isCustomizable && (
              <div className="space-y-3 border-t border-[#E5DEF0] pt-4 dark:border-[#32294A]">
                <h2 className="text-xs font-semibold">Personalize this gift</h2>
                {product.customizationSchema.allowEngraving && (
                  <label className="block text-xs">
                    Engraving
                    <input value={engraving} maxLength={product.customizationSchema.maxEngravingChars ?? 20} onChange={(event) => setEngraving(event.target.value)} className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2 text-sm dark:border-[#3A3054] dark:bg-[#130F1F]" placeholder="Name or short message" />
                  </label>
                )}
                {!!product.customizationSchema.ribbonColors?.length && (
                  <fieldset>
                    <legend className="mb-1 text-xs">Ribbon color</legend>
                    <div className="flex flex-wrap gap-2">
                      {product.customizationSchema.ribbonColors.map((color) => (
                        <button key={color} type="button" onClick={() => setRibbonColor(color)} className={`rounded-md border px-2.5 py-1.5 text-xs ${ribbonColor === color ? 'border-[#5E43A6] bg-[#F3EFFA] dark:bg-[#32294A]' : 'border-[#E5DEF0] dark:border-[#3A3054]'}`}>{color}</button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {product.customizationSchema.allowGiftNote && (
                  <label className="block text-xs">
                    Gift note
                    <textarea value={giftNote} maxLength={product.customizationSchema.maxGiftNoteChars ?? 140} onChange={(event) => setGiftNote(event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-[#E5DEF0] bg-white px-3 py-2 text-sm dark:border-[#3A3054] dark:bg-[#130F1F]" placeholder="A note written by hand" />
                  </label>
                )}
                {product.customizationSchema.allowPhotoUpload && (
                  <div>
                    <label htmlFor="pdp-private-photo" className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5DEF0] px-3 py-2 text-xs dark:border-[#3A3054]">
                      <Upload className="h-3.5 w-3.5" /> {photoBusy ? 'Validating photo…' : 'Upload private photo'}
                    </label>
                    <input id="pdp-private-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void handlePhotoChange(event)} className="sr-only" />
                    {photo && <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />{photo.fileName} validated securely</p>}
                    {photoError && <p role="alert" className="mt-1 text-xs text-rose-700 dark:text-rose-400">{photoError}</p>}
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-[#E5DEF0] pt-4 dark:border-[#32294A]">
              <h2 className="text-xs font-semibold">Craft specifications</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#5A5268] dark:text-[#C7BDD9]">{product.description}</p>
              <p className="mt-2 text-xs text-[#5E43A6] dark:text-[#C4AEFA]">{product.fulfillmentType === 'READY_TO_SHIP' ? 'Ready to ship · typically dispatched in 1 day' : `Made to order · ${product.craftingLeadDays} crafting days`}</p>
            </div>
          </section>

          <aside className="space-y-4 lg:sticky lg:top-36 lg:col-span-3">
            <div className="rounded-2xl border border-[#E5DEF0] bg-white p-5 shadow-sm dark:border-[#32294A] dark:bg-[#1A1527]">
              <div className="flex flex-wrap items-baseline gap-2">
                <p className="font-mono text-2xl font-semibold">{formatInr(sellingPrice)}</p>
                <span className="font-mono text-sm text-zinc-400 line-through">{formatInr(displayedMrpInr)}</span>
                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">{displayedDiscountPercent}% OFF</span>
              </div>
              <p className="mt-1 text-xs text-[#5A5268] dark:text-[#BFB5D4]">Inclusive of all taxes</p>
              <p className="mt-3 rounded-lg bg-[#F3EFFA] px-3 py-2 text-xs font-medium text-[#5E43A6] dark:bg-[#241D35] dark:text-[#C4AEFA]">FREE Delivery above ₹1,499</p>
              {saturdayOffer.isSaturdayLive && <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">Saturday 15% offer may apply at checkout.</p>}
              <label className="mt-3 flex items-start gap-2 rounded-lg border border-[#E5DEF0] p-3 text-xs dark:border-[#32294A]">
                <input type="checkbox" checked={giftWrapIncluded} onChange={(event) => setGiftWrapIncluded(event.target.checked)} className="mt-0.5 accent-[#5E43A6]" />
                <span><strong>Complimentary gift wrap</strong><span className="mt-0.5 block text-[#5A5268] dark:text-[#BFB5D4]">Include gift-ready wrapping at no extra charge.</span></span>
              </label>
              <div className="mt-4">
                <PincodeChecker pincode={pincode} pinInfo={pinInfo} onPincodeChecked={onPincodeChecked} craftingLeadDays={product.craftingLeadDays} weightGrams={variant.weightGrams} compact />
              </div>
              <p className={`mt-4 text-xs font-semibold ${product.fulfillmentType === 'READY_TO_SHIP' ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#5E43A6] dark:text-[#C4AEFA]'}`}>
                {availableStock === 0 ? 'Out of Stock' : product.fulfillmentType === 'READY_TO_SHIP' ? 'In Stock · Ready to Ship' : `Handcrafted to Order (${product.craftingLeadDays} days)`}
              </p>
              {availableStock > 0 && availableStock <= 5 && <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">Only {availableStock} left</p>}
              <p className="mt-2 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                {deliveryDate ? `Estimated delivery to ${pincode}: ${deliveryDate}` : 'Enter a serviceable PIN to see the estimated delivery date.'}
              </p>
              <p className="mt-3 rounded-lg bg-[#F3EFFA] p-3 text-xs text-[#211B2E] dark:bg-[#241D35] dark:text-[#F5F1FC]">
                {codMayBeAvailable ? 'Cash on Delivery may be available for this PIN.' : product.isCustomizable
                  ? hybridMayBeAvailable ? `${storePolicy.hybridDepositPercent}% UPI deposit + balance COD may be available.` : 'UPI / card payment is available; custom-order payment eligibility is confirmed at checkout.'
                  : 'UPI / card payment is available; check your PIN for Cash on Delivery.'}
                {' '}UPI and card payments are available at checkout.
              </p>
              <label className="mt-4 block text-xs font-medium">
                Quantity
                <select value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="ml-3 rounded-md border border-[#E5DEF0] bg-white px-2 py-1.5 dark:border-[#3A3054] dark:bg-[#130F1F]">
                  {Array.from({ length: Math.max(1, Math.min(10, availableStock)) }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
              {availableStock === 0 ? (
                <div className="mt-4">
                  <button type="button" onClick={() => { onNotifyMe(product.id); setNotifySaved(true); }} className="w-full rounded-lg bg-[#211B2E] px-4 py-3 text-sm font-semibold text-white hover:bg-[#5E43A6] dark:bg-[#5E43A6] dark:hover:bg-[#4B338C]">Notify Me</button>
                  {notifySaved && <p role="status" className="mt-2 text-center text-xs text-emerald-700 dark:text-emerald-400">Availability alert saved for this browser.</p>}
                </div>
              ) : (
                <>
                  <button type="button" disabled={photoBusy} onClick={() => addItem(false)} className="mt-4 w-full rounded-lg bg-[#5E43A6] px-4 py-3 text-sm font-semibold text-white hover:bg-[#4B338C] disabled:opacity-50">
                    Add to Cart
                  </button>
                  <button type="button" disabled={photoBusy} onClick={() => addItem(true)} className="mt-2 w-full rounded-lg border border-[#5E43A6] px-4 py-3 text-sm font-semibold text-[#5E43A6] hover:bg-[#F3EFFA] disabled:opacity-50 dark:text-[#C4AEFA] dark:hover:bg-[#241D35]">
                    Buy Now
                  </button>
                </>
              )}
              <button type="button" onClick={() => onToggleWishlist(product.id)} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#E5DEF0] px-3 py-2.5 text-xs font-semibold dark:border-[#3A3054]">
                <Heart className="h-4 w-4 text-rose-500" fill={wishlistIds.includes(product.id) ? 'currentColor' : 'none'} />
                {wishlistIds.includes(product.id) ? 'Saved in Wishlist' : 'Add to Wishlist'}
              </button>
              {added && <div role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">Added to your cart. <button type="button" onClick={onGoToCart} className="ml-1 font-semibold underline">Go to Cart</button></div>}
              <div className="mt-4 space-y-2 border-t border-[#E5DEF0] pt-4 text-[11px] text-[#5A5268] dark:border-[#32294A] dark:text-[#BFB5D4]">
                <p><ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />Razorpay Verified</p>
                <p><ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />Private Photo Guarantee</p>
                <p><ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />Direct from Indian Artisans</p>
              </div>
            </div>
          </aside>
        </div>
        {recommendedProducts.length > 0 && (
          <section className="mt-10">
            <h2 className="font-display text-2xl font-semibold">You May Also Like</h2>
            <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
              {recommendedProducts.map((item) => (
                <button key={item.id} type="button" onClick={() => onSelectRelatedProduct(item)} className="rounded-xl border border-[#E5DEF0] bg-white p-3 text-left hover:border-[#5E43A6] dark:border-[#32294A] dark:bg-[#1A1527]">
                  <img src={item.imageUrl} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  <span className="mt-2 block line-clamp-2 min-h-10 text-sm font-semibold">{item.title}</span>
                  <span className="mt-1 block text-xs text-[#5E43A6] dark:text-[#C4AEFA]">★ {item.rating.toFixed(1)} ({item.reviewCount})</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {recentlyViewedProducts.length > 0 && (
          <section className="mt-10" aria-labelledby="pdp-recently-viewed-heading">
            <h2 id="pdp-recently-viewed-heading" className="font-display text-2xl font-semibold">Recently Viewed</h2>
            <div className="mt-4 flex gap-4 overflow-x-auto pb-3">
              {recentlyViewedProducts.map((item) => (
                <button key={item.id} type="button" onClick={() => onSelectRelatedProduct(item)} className="w-44 shrink-0 rounded-xl border border-[#E5DEF0] bg-white p-3 text-left hover:border-[#5E43A6] dark:border-[#32294A] dark:bg-[#1A1527]">
                  <img src={item.imageUrl} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
                  <span className="mt-2 block line-clamp-2 min-h-10 text-sm font-semibold">{item.title}</span>
                  <span className="mt-1 block text-xs text-[#5E43A6] dark:text-[#C4AEFA]">{formatInr(item.variants[0]?.priceInr ?? 0)}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
