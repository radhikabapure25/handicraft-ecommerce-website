import React, { useState } from 'react';
import { ArrowRight, CalendarClock, Check, ChevronDown, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { IMG_BRIDAL_BOUQUET } from '../domain/catalog';
import { computeCompositeCartKey, formatInr } from '../domain/commerce';
import type { SaturdayOfferStatus } from '../domain/saturdayOffers';
import type { CartLineItem, Product } from '../domain/types';

interface OfferLandingPageProps {
  bouquetProduct: Product;
  saturdayOffer: SaturdayOfferStatus;
  previewSaturday: boolean;
  onTogglePreviewSaturday: () => void;
  onAddOfferToCart: (item: CartLineItem) => void;
  onBackToBoutique: () => void;
}

const FAQS = [
  {
    q: 'Why can I not choose full Cash on Delivery on personalized Satin Rose Bouquets?',
    a: 'We hand-roll every rose in the ribbon color you pick and write your personal message by hand. Because custom gifts cannot be sold to anyone else, we ask for online payment (UPI or Card) — or you can pay 30% now via UPI and 70% in cash at your door on orders above ₹1,500.',
  },
  {
    q: 'Will the flowers get crushed during delivery?',
    a: 'No! Every stem sits snug inside a sturdy double-wall gift box with soft tissue paper and travels by fast air courier anywhere in India.',
  },
  {
    q: 'Can I order a ready-made mug or candle together with this bouquet?',
    a: 'Yes! Inside your bag, you can choose to get everything together in one box, or have your ready-made items delivered sooner in a separate parcel.',
  },
];

export function OfferLandingPage({
  bouquetProduct,
  saturdayOffer,
  previewSaturday,
  onTogglePreviewSaturday,
  onAddOfferToCart,
  onBackToBoutique,
}: OfferLandingPageProps) {
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(1);
  const [ribbonColor, setRibbonColor] = useState('Deep Lavender');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const selectedVariant = bouquetProduct.variants[selectedVariantIdx] ?? bouquetProduct.variants[0];

  const handleOrderBundle = () => {
    const payload = {
      ribbonColor,
      giftNote: 'Crafted from the Everlasting Satin Rose Offer',
    };
    onAddOfferToCart({
      compositeKey: computeCompositeCartKey(
        bouquetProduct.id,
        selectedVariant.id,
        payload,
        null
      ),
      productId: bouquetProduct.id,
      variantId: selectedVariant.id,
      variantLabel: selectedVariant.label,
      title: bouquetProduct.title,
      imageUrl: bouquetProduct.imageUrl,
      sellerId: bouquetProduct.sellerId,
      sellerName: bouquetProduct.sellerName,
      unitPriceInr: selectedVariant.priceInr,
      weightGrams: selectedVariant.weightGrams,
      quantity: 1,
      fulfillmentType: bouquetProduct.fulfillmentType,
      craftingLeadDays: bouquetProduct.craftingLeadDays,
      isCustomizable: true,
      giftBoxGroupId: null,
      customizationPayload: payload,
    });
  };

  return (
    <div className="bg-[#FBF9FD] dark:bg-[#100D18] transition-colors duration-300">
      {/* Promise Hero */}
      <section className="max-w-6xl mx-auto px-6 py-12">
        <button
          type="button"
          onClick={onBackToBoutique}
          className="text-xs font-medium text-[#5A5268] dark:text-[#BFB5D4] hover:text-[#5E43A6] dark:hover:text-[#C4AEFA] mb-6 inline-block cursor-pointer"
        >
          ← Back to Shop
        </button>

        {/* Automated Every-Saturday Offers Showcase (IST) */}
        <div
          data-testid="saturday-offer-banner"
          className="mb-10 bg-gradient-to-br from-[#211B2E] via-[#342459] to-[#4B338C] text-white rounded-2xl p-6 sm:p-8 border border-white/10 shadow-lg space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#DCCBFF]">
                <CalendarClock className="w-4 h-4" />
                <span>
                  Automated Every-Saturday Offer (IST) ·{' '}
                  {saturdayOffer.isSaturdayLive ? 'ACTIVE NOW' : `Next Drop: ${saturdayOffer.nextSaturdayLabel}`}
                </span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                {saturdayOffer.activeOffer.title} — {saturdayOffer.activeOffer.headline}
              </h2>
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                {saturdayOffer.activeOffer.description} Code{' '}
                <strong className="font-mono text-white">{saturdayOffer.activeOffer.promoCode}</strong>{' '}
                applies automatically in your bag on orders above{' '}
                {formatInr(saturdayOffer.activeOffer.minOrderInr)} (up to{' '}
                {formatInr(saturdayOffer.activeOffer.maxDiscountInr)} off) ·{' '}
                {saturdayOffer.activeOffer.bonusPerk}.
              </p>
            </div>

            <div className="flex flex-col items-start lg:items-end gap-2.5 shrink-0">
              <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-left lg:text-right">
                <p className="text-[11px] text-white/75">Today (IST): {saturdayOffer.istDateLabel}</p>
                <p className="font-mono text-sm font-semibold text-white tabular-nums">
                  {saturdayOffer.countdown.label}
                </p>
              </div>
              <button
                type="button"
                onClick={onTogglePreviewSaturday}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  previewSaturday
                    ? 'bg-emerald-400 text-[#141022] hover:bg-emerald-300'
                    : 'bg-white text-[#211B2E] hover:bg-[#F3EFFA]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {previewSaturday
                  ? 'Saturday Preview ON (SAT15 Active in Bag)'
                  : 'Preview Saturday 15% Deal Now'}
              </button>
            </div>
          </div>

          {/* 4-Week Automated Saturday Calendar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/15">
            {saturdayOffer.upcomingSchedule.map((entry, idx) => (
              <div
                key={entry.isoDate}
                className={`rounded-xl p-3.5 text-xs border ${
                  idx === 0
                    ? 'bg-white/15 border-white/30'
                    : 'bg-white/5 border-white/10'
                }`}
              >
                <p className="font-mono text-[11px] text-[#DCCBFF]">
                  {idx === 0 ? 'NEXT · ' : ''}
                  {entry.dateLabel}
                </p>
                <p className="font-semibold text-white mt-1">{entry.offer.title}</p>
                <p className="text-white/75 text-[11px] mt-0.5">
                  {entry.offer.discountPercent}% OFF · Focus: {entry.offer.featuredCategory}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6]">
              Most Loved Gift · 4.9/5 from 214 Happy Families
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-[1.12] text-balance">
              Real flowers dry out in two days. Silk satin roses stay pretty for years.
            </h1>
            <p className="text-base text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
              Hand-folded in Jaipur from soft lavender, blush pink, and cream satin ribbons — wrapped
              neatly in gift paper with your own handwritten note card.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <a
                href="#offer-pricing"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C]"
              >
                Pick Your Bouquet Size
                <ArrowRight className="w-4 h-4" />
              </a>
              <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4] font-mono tabular-nums">
                From {formatInr(bouquetProduct.variants[0].priceInr)} · Free delivery over ₹1,499
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-[#E5DEF0] dark:border-[#2E2642] bg-white dark:bg-[#1A1527]">
            <img
              src={IMG_BRIDAL_BOUQUET}
              alt="Handcrafted ivory and lavender satin rose bouquet arranged with preserved silver eucalyptus"
              referrerPolicy="no-referrer"
              className="w-full aspect-[4/3] object-cover"
            />
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="max-w-6xl mx-auto px-6 py-12 border-t border-[#E5DEF0] dark:border-[#2E2642]">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6">
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-2">01. Never Wilts</p>
            <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-2">
              Arrives fresh and bright every time
            </h2>
            <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
              Unlike real flowers that droop in the Indian heat, satin roses keep their soft curl for
              birthdays, anniversaries, and bedroom shelves.
            </p>
          </div>
          <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6">
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-2">02. Hand-Rolled Satin</p>
            <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-2">
              Shaped stem by stem in Jaipur
            </h2>
            <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
              Artisans cut and fold matte satin ribbon into soft blooms, pairing each bunch with
              preserved leaves and your chosen silk ribbon.
            </p>
          </div>
          <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6">
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-2">03. Safe Pan-India Delivery</p>
            <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-2">
              Packed safe for 24,000+ pin codes
            </h2>
            <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
              Day 1–4 made fresh for you · Day 4 checked carefully before packing · Day 5–7 delivered
              safely right to their door.
            </p>
          </div>
        </div>
      </section>

      {/* Reviews */}
      <section className="max-w-6xl mx-auto px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            {
              quote:
                'Sent the 12-stem lavender bouquet to Pune for my sister’s graduation. Six months later it still sits on her study desk looking brand new.',
              author: 'Rhea Kulkarni',
              role: 'Bengaluru · Ordered 12-Stem Bouquet',
            },
            {
              quote:
                'Checking the exact delivery date with my pin code before paying made everything so easy. The handwritten card felt super warm and personal.',
              author: 'Siddharth Menon',
              role: 'Mumbai · Ordered 21-Stem Bouquet',
            },
          ].map((rev) => (
            <blockquote
              key={rev.author}
              className="bg-[#F3EFFA] dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-0.5 text-[#5E43A6] dark:text-[#B89FF6]">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Star key={i} className="w-4 h-4 fill-current" />
                  ))}
                </div>
                <p className="text-sm text-[#211B2E] dark:text-[#EFE9FB] leading-relaxed">&ldquo;{rev.quote}&rdquo;</p>
              </div>
              <footer className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                <strong className="text-[#211B2E] dark:text-[#F6F2FD] font-semibold">{rev.author}</strong> — {rev.role}
              </footer>
            </blockquote>
          ))}
        </div>
      </section>

      {/* Pricing Configurator */}
      <section id="offer-pricing" className="max-w-4xl mx-auto px-6 py-12">
        <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1">Special Offer</p>
              <h2 className="font-display text-3xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                Choose Your Satin Rose Bouquet
              </h2>
            </div>
            <p className="font-mono text-2xl font-semibold tabular-nums text-[#5E43A6] dark:text-[#C4AEFA]">
              {formatInr(selectedVariant.priceInr)}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {bouquetProduct.variants.map((v, idx) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedVariantIdx(idx)}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  selectedVariantIdx === idx
                    ? 'border-[#5E43A6] dark:border-[#B89FF6] bg-[#F3EFFA] dark:bg-[#2A2044]'
                    : 'border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#221C32] hover:bg-[#FBF9FD] dark:hover:bg-[#2A2044]'
                }`}
              >
                <p className="text-sm font-semibold text-[#211B2E] dark:text-[#F6F2FD]">{v.label}</p>
                <p className="font-mono text-base font-semibold tabular-nums text-[#5E43A6] dark:text-[#C4AEFA] mt-1">
                  {formatInr(v.priceInr)}
                </p>
                <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] mt-1">Made fresh in 4 days</p>
              </button>
            ))}
          </div>

          <div>
            <p className="text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-2">Pick Your Ribbon Color</p>
            <div className="flex flex-wrap gap-2">
              {(bouquetProduct.customizationSchema.ribbonColors ?? ['Deep Lavender', 'Baby Blue']).map(
                (color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setRibbonColor(color)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      ribbonColor === color
                        ? 'bg-[#211B2E] dark:bg-[#5E43A6] text-white border-[#211B2E] dark:border-[#5E43A6]'
                        : 'bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#E6DDF7] border-[#E5DEF0] dark:border-[#3A3054]'
                    }`}
                  >
                    {color}
                  </button>
                )
              )}
            </div>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#5A5268] dark:text-[#C7BDD9] pt-2">
            <li className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" /> Free handwritten gift card included
            </li>
            <li className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" /> Pay 30% UPI now + 70% cash at door above ₹1,500
            </li>
          </ul>

          <button
            type="button"
            onClick={handleOrderBundle}
            className="w-full py-3.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Add {selectedVariant.label} Bouquet to Bag · {formatInr(selectedVariant.priceInr)}
          </button>
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-6 pb-16">
        <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-5">
          Common Questions
        </h2>
        <div className="divide-y divide-[#E5DEF0] dark:divide-[#2E2642] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl bg-white dark:bg-[#1A1527]">
          {FAQS.map((item, idx) => (
            <div key={item.q}>
              <button
                type="button"
                aria-expanded={openFaq === idx}
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 text-sm font-medium text-[#211B2E] dark:text-[#F6F2FD] cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#5A5268] dark:text-[#BFB5D4] transition-transform ${
                    openFaq === idx ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openFaq === idx && (
                <p className="px-5 pb-4 text-sm text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">{item.a}</p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
