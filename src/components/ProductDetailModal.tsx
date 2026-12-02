import React, { useEffect, useState } from 'react';
import { CheckCircle2, Heart, ShieldAlert, Upload, X } from 'lucide-react';
import { computeCompositeCartKey, formatInr } from '../domain/commerce';
import { PincodeChecker } from './PincodeChecker';
import type {
  CartLineItem,
  CustomizationPayload,
  PinCodeServiceability,
  Product,
} from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';

interface ProductDetailModalProps {
  product: Product | null;
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  onClose: () => void;
  onAddToCart: (item: CartLineItem) => void;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
}

export function ProductDetailModal({
  product,
  pincode,
  pinInfo,
  onPincodeChecked,
  onClose,
  onAddToCart,
  wishlistIds,
  onToggleWishlist,
}: ProductDetailModalProps) {
  const [variantId, setVariantId] = useState(product?.variants[0]?.id ?? '');
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [engravingText, setEngravingText] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [ribbonColor, setRibbonColor] = useState(
    product?.customizationSchema.ribbonColors?.[0] ?? ''
  );
  const [photoName, setPhotoName] = useState<string | undefined>(undefined);
  const [photoStoragePath, setPhotoStoragePath] = useState<string | undefined>(undefined);
  const [photoVerified, setPhotoVerified] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    setVariantId(product?.variants[0]?.id ?? '');
    setActiveImageIndex(0);
    setRibbonColor(product?.customizationSchema.ribbonColors?.[0] ?? '');
    setPhotoName(undefined);
    setPhotoStoragePath(undefined);
    setPhotoVerified(false);
    setPhotoError(null);
    setUploadingPhoto(false);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const gallery =
    product.galleryImages && product.galleryImages.length > 0
      ? product.galleryImages
      : [product.imageUrl];
  const activeImageSrc = gallery[activeImageIndex] ?? product.imageUrl;

  const selectedVariant =
    product.variants.find((v) => v.id === variantId) ?? product.variants[0];

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setPhotoName(undefined);
    setPhotoStoragePath(undefined);
    setPhotoVerified(false);

    if (file.size > 4 * 1024 * 1024) {
      setPhotoError('Please choose a smaller photo (under 4 MB).');
      setPhotoName(undefined);
      setPhotoStoragePath(undefined);
      return;
    }

    setUploadingPhoto(true);
    try {
      const fileBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(fileBuffer);
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      const base64File = btoa(binary);

      const res = await apiFetch('/api/uploads/validate-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          base64File,
          sizeBytes: file.size,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhotoError(data.error || 'Please pick a real JPG, PNG, or WebP photo.');
        setPhotoName(undefined);
        setPhotoStoragePath(undefined);
        return;
      }

      setPhotoName(String(data.fileName || file.name));
      setPhotoStoragePath(String(data.storagePath));
      setPhotoVerified(true);
    } catch {
      setPhotoError('Could not check your photo. Please try again.');
      setPhotoName(undefined);
      setPhotoStoragePath(undefined);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingPhoto) return;
    const payload: CustomizationPayload = {
      ...(engravingText.trim() ? { engravingText: engravingText.trim() } : {}),
      ...(giftNote.trim() ? { giftNote: giftNote.trim() } : {}),
      ...(ribbonColor ? { ribbonColor } : {}),
      ...(photoName && photoStoragePath
        ? { uploadedPhotoName: photoName, uploadedPhotoStoragePath: photoStoragePath }
        : {}),
    };

    const compositeKey = computeCompositeCartKey(
      product.id,
      selectedVariant.id,
      payload,
      null
    );

    onAddToCart({
      compositeKey,
      productId: product.id,
      variantId: selectedVariant.id,
      variantLabel: selectedVariant.label,
      title: product.title,
      imageUrl: product.imageUrl,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      unitPriceInr: selectedVariant.priceInr,
      weightGrams: selectedVariant.weightGrams,
      quantity: 1,
      fulfillmentType: product.fulfillmentType,
      craftingLeadDays: product.craftingLeadDays,
      isCustomizable: product.isCustomizable,
      giftBoxGroupId: null,
      customizationPayload: payload,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#100D18]/65 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize ${product.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#32294A] rounded-2xl max-w-4xl w-full overflow-hidden shadow-xl my-8 text-[#211B2E] dark:text-[#F5F1FC]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5DEF0] dark:border-[#32294A]">
          <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
            {product.category} · Made by {product.sellerName}
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label={
                wishlistIds.includes(product.id)
                  ? `Remove ${product.title} from wishlist`
                  : `Add ${product.title} to wishlist`
              }
              className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <Heart
                className="w-5 h-5"
                fill={wishlistIds.includes(product.id) ? "currentColor" : "none"}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="p-2 text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#261F38] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Gallery & Subtle Vendor Details */}
          <div className="md:col-span-5 bg-[#F3EFFA] dark:bg-[#231B36] p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="aspect-[4/3] rounded-xl overflow-hidden bg-white dark:bg-[#171224] border border-[#E5DEF0] dark:border-[#362C4F]">
                <img
                  src={activeImageSrc}
                  alt={`${product.title} — photo ${activeImageIndex + 1} of ${gallery.length}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              {gallery.length > 1 && (
                <div className="flex items-center gap-2" role="group" aria-label="Product photo gallery">
                  {gallery.map((imgSrc, idx) => (
                    <button
                      key={`${product.id}-img-${idx}`}
                      type="button"
                      onClick={() => setActiveImageIndex(idx)}
                      aria-label={`View photo ${idx + 1} of ${gallery.length} for ${product.title}`}
                      className={`w-16 h-12 rounded-lg overflow-hidden border-2 transition-all bg-white dark:bg-[#171224] cursor-pointer ${
                        activeImageIndex === idx
                          ? 'border-[#5E43A6] dark:border-[#B89FF6] ring-1 ring-[#5E43A6]/40'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={imgSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="text-xs text-[#5A5268] dark:text-[#C7BDD9] space-y-2">
                <p className="font-medium text-[#211B2E] dark:text-[#F5F1FC]">About This Gift</p>
                <p>{product.description}</p>
                <p className="font-mono text-[11px] text-[#5E43A6] dark:text-[#C4AEFA]">
                  Time to make:{' '}
                  {product.fulfillmentType === 'READY_TO_SHIP'
                    ? 'Ready now (ships in 1 day)'
                    : `Handmade for you (${product.craftingLeadDays} days)`}
                </p>
              </div>

              {/* Subtle, understated vendor provenance fine-print */}
              {product.vendorDetails && (
                <div
                  className="pt-3 border-t border-[#E5DEF0]/90 dark:border-[#362C4F] text-[11px] text-[#6B627A] dark:text-[#A99EC0] space-y-1"
                  aria-label="Vendor and Maker Details"
                >
                  <p className="font-medium text-[#4D445E] dark:text-[#C8BEDC]">
                    Vendor &amp; Maker Details
                  </p>
                  <p>
                    {product.vendorDetails.studioName} · Lead artisan:{' '}
                    {product.vendorDetails.artisanLead}
                  </p>
                  <p>
                    Dispatched from {product.vendorDetails.city}, {product.vendorDetails.state} (PIN{' '}
                    <span className="font-mono">{product.vendorDetails.pickupPincode}</span>) · Est.{' '}
                    {product.vendorDetails.establishedYear}
                    {product.vendorDetails.gstVerified ? ' · GST Verified' : ''}
                  </p>
                  <p className="text-[10.5px] leading-relaxed text-[#7A708B] dark:text-[#988DB0]">
                    {product.vendorDetails.craftSpecialty} · {product.vendorDetails.packagingNote}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Contiguous Purchase Module */}
          <form onSubmit={handleSubmit} className="md:col-span-7 p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-1">
                {product.title}
              </h2>
              <p className="font-mono text-xl font-semibold tabular-nums text-[#5E43A6] dark:text-[#C4AEFA]">
                {formatInr(selectedVariant.priceInr)}
                <span className="text-xs font-sans font-normal text-[#5A5268] dark:text-[#BFB5D4] ml-2">
                  All taxes included
                </span>
              </p>
            </div>

            {/* Variants */}
            <div>
              <p className="text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC] mb-2">
                Pick a Size
              </p>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVariantId(v.id)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      selectedVariant.id === v.id
                        ? 'bg-[#5E43A6] text-white border-[#5E43A6]'
                        : 'bg-white dark:bg-[#130F1F] text-[#211B2E] dark:text-[#F5F1FC] border-[#E5DEF0] dark:border-[#362C4F] hover:bg-[#F3EFFA] dark:hover:bg-[#261F38]'
                    }`}
                  >
                    {v.label} · {formatInr(v.priceInr)}
                  </button>
                ))}
              </div>
            </div>

            {/* Customization Fields */}
            {product.isCustomizable && (
              <div className="space-y-3.5 pt-3 border-t border-[#E5DEF0] dark:border-[#32294A]">
                {product.customizationSchema.allowEngraving && (
                  <div>
                    <label
                      htmlFor="pdp-engraving"
                      className="block text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC] mb-1"
                    >
                      Name to Write on Wooden Tag (up to {product.customizationSchema.maxEngravingChars}{' '}
                      letters)
                    </label>
                    <input
                      id="pdp-engraving"
                      type="text"
                      maxLength={product.customizationSchema.maxEngravingChars ?? 20}
                      value={engravingText}
                      onChange={(e) => setEngravingText(e.target.value)}
                      placeholder="e.g. For Meera"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#130F1F] text-[#211B2E] dark:text-[#F5F1FC] border border-[#E5DEF0] dark:border-[#362C4F] rounded-lg focus:outline-none focus:border-[#5E43A6] dark:focus:border-[#B89FF6]"
                    />
                    <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4] mt-1">
                      Buying for two people? Add one name to your bag, then add another—we keep them
                      separate!
                    </p>
                  </div>
                )}

                {product.customizationSchema.ribbonColors && (
                  <div>
                    <p className="text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC] mb-1.5">
                      Pick a Ribbon Color
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {product.customizationSchema.ribbonColors.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setRibbonColor(color)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                            ribbonColor === color
                              ? 'bg-[#211B2E] dark:bg-[#5E43A6] text-white border-[#211B2E] dark:border-[#5E43A6]'
                              : 'bg-[#F3EFFA] dark:bg-[#231B36] text-[#211B2E] dark:text-[#F5F1FC] border-[#E5DEF0] dark:border-[#362C4F]'
                          }`}
                        >
                          {color}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {product.customizationSchema.allowGiftNote && (
                  <div>
                    <label
                      htmlFor="pdp-giftnote"
                      className="block text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC] mb-1"
                    >
                      Sweet Message for Free Gift Card (optional)
                    </label>
                    <textarea
                      id="pdp-giftnote"
                      rows={2}
                      maxLength={product.customizationSchema.maxGiftNoteChars ?? 140}
                      value={giftNote}
                      onChange={(e) => setGiftNote(e.target.value)}
                      placeholder="Write a short message we will write by hand on the card…"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#130F1F] text-[#211B2E] dark:text-[#F5F1FC] border border-[#E5DEF0] dark:border-[#362C4F] rounded-lg focus:outline-none focus:border-[#5E43A6] dark:focus:border-[#B89FF6]"
                    />
                  </div>
                )}

                {product.customizationSchema.allowPhotoUpload && (
                  <div>
                    <label
                      htmlFor="pdp-photo"
                      className="block text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC] mb-1"
                    >
                      Add Your Photo (JPG or PNG · Under 4 MB)
                    </label>
                    <div className="flex items-center gap-3">
                      <label
                        htmlFor="pdp-photo"
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#F3EFFA] dark:bg-[#241D35] text-[#211B2E] dark:text-[#F5F1FC] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg cursor-pointer hover:bg-[#E9E2F8] dark:hover:bg-[#32294A]"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingPhoto ? 'Checking photo…' : 'Choose Photo'}
                      </label>
                      <input
                        id="pdp-photo"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoChange}
                        className="sr-only"
                      />
                      {photoVerified && photoName && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {photoName} (Safe &amp; Ready)
                        </span>
                      )}
                    </div>
                    {photoError && (
                      <p className="text-xs text-rose-700 dark:text-rose-400 mt-1">{photoError}</p>
                    )}
                  </div>
                )}

                <div className="flex items-start gap-2 bg-[#EDF4FC] dark:bg-[#182438] border border-[#D4E4F7] dark:border-[#2C4063] rounded-lg px-3 py-2.5 text-xs text-[#211B2E] dark:text-[#E5EEFA]">
                  <ShieldAlert className="w-4 h-4 text-[#4A7FB5] dark:text-[#84B3E8] shrink-0 mt-0.5" />
                  <span>
                    Because we make this gift specially for you, online payment (or 30% upfront by
                    UPI above ₹1,500) is used at checkout.
                  </span>
                </div>
              </div>
            )}

            {/* Pin-Code ETA Check */}
            <div className="pt-3 border-t border-[#E5DEF0] dark:border-[#32294A]">
              <p className="text-xs font-medium text-[#211B2E] dark:text-[#F5F1FC] mb-2">
                Check When It Will Reach Your PIN Code
              </p>
              <PincodeChecker
                pincode={pincode}
                pinInfo={pinInfo}
                onPincodeChecked={onPincodeChecked}
                craftingLeadDays={product.craftingLeadDays}
                weightGrams={selectedVariant.weightGrams}
                compact
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 text-sm font-medium text-[#5A5268] dark:text-[#BFB5D4] hover:text-[#211B2E] dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingPhoto}
                className="px-6 py-2.5 text-sm font-medium bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Add to Bag · {formatInr(selectedVariant.priceInr)}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
