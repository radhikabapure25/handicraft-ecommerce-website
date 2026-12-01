import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  PackagePlus,
  Palette,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CLASSIC_LAVENDER_BOX_MAX_SLOTS,
  computeCompositeCartKey,
  evaluateGiftBoxCapacity,
  formatInr,
  GIFT_BOX_SLOT_POINTS,
} from '../domain/commerce';
import {
  GiftBoxStudioController,
  type BoxArtId,
  type BoxFinishId,
  type BoxShapeId,
  type CameraPresetId,
  type GiftBoxSceneItem,
  type RibbonFinishId,
} from '../three/giftBoxScene';
import type { CartLineItem, Product } from '../domain/types';

interface GiftBox3DStudioProps {
  products: Product[];
  onAddGiftBoxToCart: (items: CartLineItem[]) => void;
}

// Rigid keepsake box & satin ribbon are complimentary with curated gifts so 3D Studio & Bag totals match exactly
const BOX_WRAP_FEE_INR = 0;

const BOX_SHAPE_SUGGESTIONS: Array<{ id: BoxShapeId; label: string; hint: string }> = [
  { id: 'rectangle', label: 'Classic Rectangle', hint: 'Spacious hamper box' },
  { id: 'square', label: 'Square Keepsake', hint: 'Balanced boutique cube' },
  { id: 'round', label: 'Round Hatbox', hint: 'Festive floral cylinder' },
  { id: 'hexagon', label: 'Hexagon Artisan', hint: '6-sided craft box' },
  { id: 'heart', label: 'Heart Keepsake', hint: 'Sculpted romantic box' },
];

const BOX_ART_SUGGESTIONS: Array<{ id: BoxArtId; label: string; hint: string }> = [
  { id: 'botanical', label: 'Lavender Sprigs', hint: 'Hand-drawn botanicals' },
  { id: 'mandala', label: 'Jaipur Mandala', hint: 'Golden festive petals' },
  { id: 'constellation', label: 'Starry Night', hint: 'Delicate gold stars' },
  { id: 'floral-arch', label: 'Floral Arch', hint: 'Celebration arch motif' },
  { id: 'minimal-crest', label: 'Gold Crest', hint: 'Clean double border' },
];

const TITLE_SUBTITLE_SUGGESTIONS: Array<{ label: string; title: string; subtitle: string }> = [
  { label: 'Birthday', title: 'Happy Birthday', subtitle: 'Handmade with love' },
  { label: 'With Love', title: 'With Love', subtitle: 'From Jaipur with warmth' },
  { label: 'Wedding', title: 'Shubh Vivah', subtitle: 'Wedding Keepsake Edition' },
  { label: 'Thank You', title: 'Thank You', subtitle: 'Crafted just for you' },
  { label: 'Classic', title: 'HANDICRAFT', subtitle: 'Made with love in India' },
];

const BOX_FINISHES: Array<{ id: BoxFinishId; label: string; swatch: string }> = [
  { id: 'lavender', label: 'Lavender', swatch: '#CAB8E6' },
  { id: 'baby-blue', label: 'Baby Blue', swatch: '#BDD7EF' },
  { id: 'ivory', label: 'Ivory', swatch: '#F2ECE4' },
  { id: 'blush-rose', label: 'Blush Rose', swatch: '#EBD1DC' },
];

const RIBBON_FINISHES: Array<{ id: RibbonFinishId; label: string; hex: string }> = [
  { id: 'deep-lavender', label: 'Plum', hex: '#5E43A6' },
  { id: 'baby-blue', label: 'Blue', hex: '#5C8DC4' },
  { id: 'champagne', label: 'Gold', hex: '#C9AE84' },
  { id: 'blush', label: 'Rose', hex: '#C98EA0' },
];

export function GiftBox3DStudio({ products, onAddGiftBoxToCart }: GiftBox3DStudioProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<GiftBoxStudioController | null>(null);

  const eligibleProducts = useMemo(
    () => products.filter((p) => p.active && p.giftBoxEligible),
    [products]
  );

  // Pre-seed a curated 3-item studio starter box (LARGE=3 + MEDIUM=2 + TINY=1 = 6/6 slots)
  const [selectedProducts, setSelectedProducts] = useState<Array<{ instanceId: string; product: Product }>>(() => {
    const bouquet = eligibleProducts.find((p) => p.model3DType === 'satin_bouquet');
    const mug = eligibleProducts.find((p) => p.model3DType === 'ceramic_mug');
    const daisy = eligibleProducts.find((p) => p.model3DType === 'crochet_daisy');
    const seeded: Array<{ instanceId: string; product: Product }> = [];
    if (bouquet) seeded.push({ instanceId: 'seed-1', product: bouquet });
    if (mug) seeded.push({ instanceId: 'seed-2', product: mug });
    if (daisy) seeded.push({ instanceId: 'seed-3', product: daisy });
    return seeded;
  });

  const [boxShape, setBoxShape] = useState<BoxShapeId>('rectangle');
  const [boxFinish, setBoxFinish] = useState<BoxFinishId>('lavender');
  const [ribbonFinish, setRibbonFinish] = useState<RibbonFinishId>('deep-lavender');
  const [boxArt, setBoxArt] = useState<BoxArtId>('botanical');
  const [boxTitle, setBoxTitle] = useState('HANDICRAFT');
  const [boxSubtitle, setBoxSubtitle] = useState('Made with love in India');
  const [lidOpen, setLidOpen] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [designOpen, setDesignOpen] = useState(false);
  const [boxNote, setBoxNote] = useState('Wishing you warmth & handmade joy.');
  const [addedBanner, setAddedBanner] = useState(false);

  const capacity = useMemo(
    () =>
      evaluateGiftBoxCapacity(
        selectedProducts.map((entry) => entry.product.giftBoxSizeSlot),
        CLASSIC_LAVENDER_BOX_MAX_SLOTS
      ),
    [selectedProducts]
  );

  const sceneItems: GiftBoxSceneItem[] = useMemo(
    () =>
      selectedProducts.map((entry) => ({
        instanceId: entry.instanceId,
        modelType: entry.product.model3DType,
        label: entry.product.title,
      })),
    [selectedProducts]
  );

  const boxTotalInr = useMemo(
    () =>
      BOX_WRAP_FEE_INR +
      selectedProducts.reduce((sum, entry) => sum + entry.product.variants[0].priceInr, 0),
    [selectedProducts]
  );

  const activeShapeLabel =
    BOX_SHAPE_SUGGESTIONS.find((s) => s.id === boxShape)?.label ?? 'Classic Rectangle';
  const activeArtLabel =
    BOX_ART_SUGGESTIONS.find((a) => a.id === boxArt)?.label ?? 'Lavender Sprigs';

  // Mount WebGLRenderer once in an isolated ref container
  useEffect(() => {
    if (!canvasMountRef.current) return;
    const controller = new GiftBoxStudioController(canvasMountRef.current, {
      boxShape,
      boxFinish,
      ribbonFinish,
      boxArt,
      boxTitle,
      boxSubtitle,
      lidOpen,
      items: sceneItems,
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
    // Intentionally mounted once so UI updates never tear down WebGL context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push options reactively to Three.js controller
  useEffect(() => {
    controllerRef.current?.updateOptions({
      boxShape,
      boxFinish,
      ribbonFinish,
      boxArt,
      boxTitle,
      boxSubtitle,
      lidOpen,
      items: sceneItems,
    });
  }, [boxShape, boxFinish, ribbonFinish, boxArt, boxTitle, boxSubtitle, lidOpen, sceneItems]);

  // Allow Escape key to dismiss open design/item drawers
  useEffect(() => {
    if (!designOpen && !pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDesignOpen(false);
        setPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [designOpen, pickerOpen]);

  const handleCameraPreset = (preset: CameraPresetId) => {
    setCameraPreset(preset);
    controllerRef.current?.setCameraPreset(preset);
  };

  const handleAddItem = (product: Product) => {
    if (!capacity.canAdd(product.giftBoxSizeSlot)) return;
    setSelectedProducts((prev) => [
      ...prev,
      { instanceId: `${product.id}-${Date.now()}-${Math.random()}`, product },
    ]);
  };

  const handleRemoveItem = (instanceId: string) => {
    setSelectedProducts((prev) => prev.filter((item) => item.instanceId !== instanceId));
  };

  const handleAddBoxToBag = () => {
    if (selectedProducts.length === 0) return;
    const giftBoxGroupId = `box-${Date.now()}`;
    const finishLabel = BOX_FINISHES.find((f) => f.id === boxFinish)?.label ?? 'Lavender';
    const customBoxName = `${finishLabel} ${activeShapeLabel}`;

    const lineItems: CartLineItem[] = selectedProducts.map(({ product }) => {
      const variant = product.variants[0];
      const customizationPayload = {
        ribbonColor: ribbonFinish,
        giftNote: boxNote.trim() || undefined,
        boxShape: activeShapeLabel,
        boxArt: activeArtLabel,
        boxTitle: boxTitle.trim() || 'HANDICRAFT',
        boxSubtitle: boxSubtitle.trim() || 'Made with love in India',
      };
      return {
        compositeKey: computeCompositeCartKey(
          product.id,
          variant.id,
          customizationPayload,
          giftBoxGroupId
        ),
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
        fulfillmentType: product.fulfillmentType,
        craftingLeadDays: Math.max(product.craftingLeadDays, 3),
        isCustomizable: true, // Custom Gift Box triggers server-side RTO COD protection
        giftBoxGroupId,
        giftBoxName: customBoxName,
        customizationPayload,
      };
    });

    onAddGiftBoxToCart(lineItems);
    setAddedBanner(true);
    window.setTimeout(() => setAddedBanner(false), 3000);
  };

  return (
    <section
      className="relative w-full h-[calc(100vh-108px)] min-h-[620px] bg-[#F4F0FA] dark:bg-[#171224] overflow-hidden"
      aria-label="Interactive 3D Gift Box Studio"
      data-testid="giftbox-3d-studio"
      data-box-shape={boxShape}
      data-box-art={boxArt}
    >
      {/* Dedicated Empty WebGL Mount Container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        data-testid="threejs-canvas-mount"
      />

      {/* Minimal Top-Left Spec Header (Solid/RGBA, zero backdrop-filter over WebGL) */}
      <div className="absolute top-4 left-4 z-10 bg-white/95 dark:bg-[#1A1527]/95 border border-[#E5DEF0] dark:border-[#32294A] rounded-xl px-4 py-3 max-w-sm shadow-sm">
        <p className="text-[11px] font-medium text-[#5E43A6] dark:text-[#C4AEFA]">
          3D Gift Box Builder · {activeShapeLabel} · {activeArtLabel}
        </p>
        <h1 className="font-display text-lg font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-tight truncate">
          {boxTitle.trim() || 'HANDICRAFT'}
        </h1>
        <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] truncate">
          {boxSubtitle.trim() || 'Made with love in India'}
        </p>
        <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4] mt-1 tabular-nums">
          {selectedProducts.length} gifts ({capacity.usedSlots}/{capacity.maxSlots} spaces) ·{' '}
          <strong className="text-[#211B2E] dark:text-[#F6F2FD]">{formatInr(boxTotalInr)}</strong>{' '}
          <span>(box wrap free)</span>
        </p>
      </div>

      {addedBanner && (
        <div className="absolute top-4 right-4 z-20 bg-[#211B2E] dark:bg-[#5E43A6] text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-md">
          Your custom 3D Gift Box is now in your bag!
        </div>
      )}

      {/* Slide-Over Box Design, Shape, Art & Lid Text Drawer (On-Demand — keeps 3D viewport open) */}
      {designOpen && (
        <div
          className="absolute top-4 bottom-20 right-4 z-30 w-[356px] max-w-[calc(100vw-2rem)] bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#32294A] rounded-2xl shadow-xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="Edit Box Shape, Art, Title and Subtitle"
        >
          <div className="px-4 py-3.5 border-b border-[#E5DEF0] dark:border-[#2E2642] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                Box Shape, Art &amp; Lid Text
              </h2>
              <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                Changes paint live onto your 3D gift box
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDesignOpen(false)}
              aria-label="Close shape and art panel"
              className="p-1.5 text-[#5A5268] dark:text-[#BFB5D4] hover:text-[#211B2E] dark:hover:text-white rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#2A2044] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* 1. Editable Box Shape Suggestions */}
            <div>
              <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-2">
                1. Box Shape Suggestions
              </p>
              <div className="grid grid-cols-2 gap-2">
                {BOX_SHAPE_SUGGESTIONS.map((shape) => (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() => setBoxShape(shape.id)}
                    className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                      boxShape === shape.id
                        ? 'border-[#5E43A6] dark:border-[#B89FF6] bg-[#F3EFFA] dark:bg-[#2A2044] text-[#211B2E] dark:text-white'
                        : 'border-[#E5DEF0] dark:border-[#32294A] bg-[#FBF9FD] dark:bg-[#221C32] text-[#211B2E] dark:text-[#E5DEF0] hover:bg-[#F3EFFA] dark:hover:bg-[#2A2044]'
                    }`}
                  >
                    <p className="text-xs font-semibold leading-tight">{shape.label}</p>
                    <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
                      {shape.hint}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Editable Lid Art Suggestions */}
            <div>
              <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-2">
                2. Lid Art Suggestions
              </p>
              <div className="grid grid-cols-2 gap-2">
                {BOX_ART_SUGGESTIONS.map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => setBoxArt(art.id)}
                    className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                      boxArt === art.id
                        ? 'border-[#5E43A6] dark:border-[#B89FF6] bg-[#F3EFFA] dark:bg-[#2A2044] text-[#211B2E] dark:text-white'
                        : 'border-[#E5DEF0] dark:border-[#32294A] bg-[#FBF9FD] dark:bg-[#221C32] text-[#211B2E] dark:text-[#E5DEF0] hover:bg-[#F3EFFA] dark:hover:bg-[#2A2044]'
                    }`}
                  >
                    <p className="text-xs font-semibold leading-tight">{art.label}</p>
                    <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4] mt-0.5">
                      {art.hint}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Editable Box Title & Subtitle + Quick Suggestions */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                3. Editable Lid Title &amp; Subtitle
              </p>

              <div className="flex flex-wrap gap-1.5">
                {TITLE_SUBTITLE_SUGGESTIONS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBoxTitle(preset.title);
                      setBoxSubtitle(preset.subtitle);
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#E5DEF0] dark:border-[#3A3054] bg-[#F3EFFA] dark:bg-[#241D35] text-[#5E43A6] dark:text-[#C4AEFA] hover:bg-[#E9E2F8] dark:hover:bg-[#32294A] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div>
                <label
                  htmlFor="box-lid-title"
                  className="block text-[11px] font-medium text-[#5A5268] dark:text-[#BFB5D4] mb-1"
                >
                  Box Title (printed in gold foil on lid)
                </label>
                <input
                  id="box-lid-title"
                  type="text"
                  maxLength={28}
                  value={boxTitle}
                  onChange={(e) => setBoxTitle(e.target.value)}
                  placeholder="e.g. Happy Birthday"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                />
              </div>

              <div>
                <label
                  htmlFor="box-lid-subtitle"
                  className="block text-[11px] font-medium text-[#5A5268] dark:text-[#BFB5D4] mb-1"
                >
                  Box Subtitle (printed under title)
                </label>
                <input
                  id="box-lid-subtitle"
                  type="text"
                  maxLength={40}
                  value={boxSubtitle}
                  onChange={(e) => setBoxSubtitle(e.target.value)}
                  placeholder="e.g. For Ananya, with love"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                />
              </div>
            </div>

            {/* 4. Box Color & Ribbon */}
            <div className="space-y-2.5 pt-2 border-t border-[#E5DEF0] dark:border-[#2E2642]">
              <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                4. Box Linen Color &amp; Satin Ribbon
              </p>
              <div className="grid grid-cols-2 gap-2">
                {BOX_FINISHES.map((finish) => (
                  <button
                    key={finish.id}
                    type="button"
                    onClick={() => setBoxFinish(finish.id)}
                    className={`inline-flex items-center gap-2 px-2.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                      boxFinish === finish.id
                        ? 'border-[#5E43A6] dark:border-[#B89FF6] bg-[#F3EFFA] dark:bg-[#2A2044] text-[#211B2E] dark:text-white'
                        : 'border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#221C32] text-[#5A5268] dark:text-[#C7BDD9]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: finish.swatch }}
                    />
                    {finish.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">Ribbon:</span>
                {RIBBON_FINISHES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRibbonFinish(r.id)}
                    aria-label={`Choose ribbon color ${r.label}`}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] rounded-md border cursor-pointer ${
                      ribbonFinish === r.id
                        ? 'border-[#5E43A6] dark:border-[#B89FF6] bg-[#F3EFFA] dark:bg-[#2A2044] text-[#211B2E] dark:text-white'
                        : 'border-[#E5DEF0] dark:border-[#32294A] text-[#5A5268] dark:text-[#C7BDD9]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: r.hex }}
                    />
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-4 border-t border-[#E5DEF0] dark:border-[#2E2642] bg-[#FBF9FD] dark:bg-[#141020] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setDesignOpen(false);
                setPickerOpen(true);
              }}
              className="px-3 py-2 text-xs font-medium text-[#5E43A6] dark:text-[#C4AEFA] bg-white dark:bg-[#221C32] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg hover:bg-[#F3EFFA] cursor-pointer"
            >
              Pick Gifts Inside
            </button>
            <button
              type="button"
              onClick={() => setDesignOpen(false)}
              className="px-4 py-2 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
            >
              Done Editing
            </button>
          </div>
        </div>
      )}

      {/* Slide-Over Item Picker Sheet (Only opens on demand so center 3D viewport stays 100% unobstructed) */}
      {pickerOpen && (
        <div
          className="absolute top-4 bottom-20 right-4 z-30 w-[340px] max-w-[calc(100vw-2rem)] bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#32294A] rounded-2xl shadow-xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="Choose Gift Box Items"
        >
          <div className="px-4 py-3.5 border-b border-[#E5DEF0] dark:border-[#2E2642] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#211B2E] dark:text-[#F6F2FD]">Pick What Goes Inside</h2>
              <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] tabular-nums">
                Box space: {capacity.usedSlots} / {capacity.maxSlots} spaces filled
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Close item picker"
              className="p-1.5 text-[#5A5268] dark:text-[#BFB5D4] hover:text-[#211B2E] dark:hover:text-white rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#2A2044] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Capacity Progress Bar */}
          <div className="px-4 py-2.5 bg-[#F3EFFA] dark:bg-[#241D35] border-b border-[#E5DEF0] dark:border-[#2E2642]">
            <div className="w-full h-2 bg-white dark:bg-[#141020] rounded-full overflow-hidden border border-[#E5DEF0] dark:border-[#3A3054]">
              <div
                className="h-full bg-[#5E43A6] dark:bg-[#B89FF6] transition-all duration-200"
                style={{ width: `${Math.min(100, (capacity.usedSlots / capacity.maxSlots) * 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-[#5A5268] dark:text-[#C7BDD9] mt-1.5">
              Big gift = 3 spaces · Medium = 2 · Small = 1
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Currently in box */}
            <div>
              <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-2">
                Inside Your Box ({selectedProducts.length})
              </p>
              {selectedProducts.length === 0 ? (
                <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4] bg-[#FBF9FD] dark:bg-[#221C32] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg p-3">
                  Your box is empty. Tap &ldquo;Add&rdquo; below to place gifts inside!
                </p>
              ) : (
                <ul className="space-y-2">
                  {selectedProducts.map(({ instanceId, product }) => (
                    <li
                      key={instanceId}
                      className="flex items-center justify-between gap-2 bg-[#FBF9FD] dark:bg-[#221C32] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#211B2E] dark:text-[#F6F2FD] truncate">{product.title}</p>
                        <p className="text-[#5A5268] dark:text-[#BFB5D4] tabular-nums">
                          {product.giftBoxSizeSlot} ({GIFT_BOX_SLOT_POINTS[product.giftBoxSizeSlot]} space) ·{' '}
                          {formatInr(product.variants[0].priceInr)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(instanceId)}
                        aria-label={`Remove ${product.title} from gift box`}
                        className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Eligible Items */}
            <div>
              <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-2">Add Handmade Gifts</p>
              <div className="space-y-2">
                {eligibleProducts.map((product) => {
                  const pts = GIFT_BOX_SLOT_POINTS[product.giftBoxSizeSlot];
                  const fits = capacity.canAdd(product.giftBoxSizeSlot);
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2 bg-white dark:bg-[#221C32] border border-[#E5DEF0] dark:border-[#32294A] rounded-lg p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#211B2E] dark:text-[#F6F2FD] truncate">{product.title}</p>
                        <p className="text-[#5A5268] dark:text-[#BFB5D4] tabular-nums">
                          {pts} space · {formatInr(product.variants[0].priceInr)}
                          {product.vendorDetails ? ` · ${product.vendorDetails.city}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!fits}
                        onClick={() => handleAddItem(product)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#5E43A6] text-white hover:bg-[#4B338C] disabled:bg-[#E5DEF0] dark:disabled:bg-[#2D2542] disabled:text-[#8E859E] shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {fits ? 'Add' : 'Full'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Free Gift Card Note */}
            <div>
              <label htmlFor="box-calligraphy-note" className="block text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] mb-1">
                Free Handwritten Card Message
              </label>
              <textarea
                id="box-calligraphy-note"
                rows={2}
                maxLength={140}
                value={boxNote}
                onChange={(e) => setBoxNote(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
              />
            </div>
          </div>

          <div className="p-4 border-t border-[#E5DEF0] dark:border-[#2E2642] bg-[#FBF9FD] dark:bg-[#141020]">
            <button
              type="button"
              disabled={selectedProducts.length === 0}
              onClick={() => {
                handleAddBoxToBag();
                setPickerOpen(false);
              }}
              className="w-full py-2.5 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-50 cursor-pointer"
            >
              Add Gift Box to Bag · {formatInr(boxTotalInr)}
            </button>
          </div>
        </div>
      )}

      {/* Compact Collapsible Bottom Control Dock (Zero Viewport Occlusion, no backdrop-filter) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(1040px,95vw)]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium bg-white/95 dark:bg-[#1A1527]/95 text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#32294A] border-b-0 rounded-t-lg shadow-xs hover:bg-[#F3EFFA] dark:hover:bg-[#2A2044] cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" /> Show Box Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" /> Hide Controls
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="bg-white/96 dark:bg-[#1A1527]/96 border border-[#E5DEF0] dark:border-[#32294A] rounded-xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-center gap-3.5">
            {/* Box Finish Swatches */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#5A5268] dark:text-[#BFB5D4] whitespace-nowrap">Color:</span>
              {BOX_FINISHES.map((finish) => (
                <button
                  key={finish.id}
                  type="button"
                  onClick={() => setBoxFinish(finish.id)}
                  aria-label={`Box finish ${finish.label}`}
                  title={finish.label}
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    boxFinish === finish.id ? 'border-[#5E43A6] dark:border-white scale-110' : 'border-black/15'
                  }`}
                  style={{ backgroundColor: finish.swatch }}
                />
              ))}
            </div>

            <div className="h-5 w-px bg-[#E5DEF0] dark:bg-[#32294A] hidden md:block" />

            {/* Ribbon & Lid */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#5A5268] dark:text-[#BFB5D4] whitespace-nowrap">Ribbon:</span>
              {RIBBON_FINISHES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRibbonFinish(r.id)}
                  aria-label={`Ribbon color ${r.label}`}
                  title={r.label}
                  className={`w-5 h-5 rounded-full border-2 transition-transform cursor-pointer ${
                    ribbonFinish === r.id ? 'border-[#211B2E] dark:border-white scale-110' : 'border-white dark:border-[#1A1527] shadow-xs'
                  }`}
                  style={{ backgroundColor: r.hex }}
                />
              ))}

              <button
                type="button"
                onClick={() => setLidOpen((o) => !o)}
                className="ml-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#E5DEF0] dark:border-[#3A3054] bg-[#FBF9FD] dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] hover:bg-[#F3EFFA] dark:hover:bg-[#32294A] whitespace-nowrap cursor-pointer"
              >
                {lidOpen ? 'Close Lid' : 'Open Lid'}
              </button>
            </div>

            <div className="h-5 w-px bg-[#E5DEF0] dark:bg-[#32294A] hidden md:block" />

            {/* Camera Views */}
            <div className="flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-[#5A5268] dark:text-[#BFB5D4] mr-0.5" />
              {(['overview', 'inside', 'detail'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleCameraPreset(preset)}
                  className={`px-2 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap cursor-pointer ${
                    cameraPreset === preset
                      ? 'bg-[#211B2E] dark:bg-[#5E43A6] text-white'
                      : 'text-[#5A5268] dark:text-[#C7BDD9] hover:bg-[#F3EFFA] dark:hover:bg-[#2A2044]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-[#E5DEF0] dark:bg-[#32294A] hidden md:block" />

            {/* Shape & Art Editor, Item Picker & Add to Bag */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  setDesignOpen((o) => !o);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
                  designOpen
                    ? 'bg-[#211B2E] dark:bg-[#5E43A6] text-white border-[#211B2E] dark:border-[#5E43A6]'
                    : 'border-[#5E43A6] dark:border-[#B89FF6] text-[#5E43A6] dark:text-[#C4AEFA] bg-white dark:bg-[#241D35] hover:bg-[#F3EFFA] dark:hover:bg-[#32294A]'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                Shape, Art &amp; Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setDesignOpen(false);
                  setPickerOpen((o) => !o);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap cursor-pointer ${
                  pickerOpen
                    ? 'bg-[#211B2E] dark:bg-[#5E43A6] text-white border-[#211B2E] dark:border-[#5E43A6]'
                    : 'border-[#E5DEF0] dark:border-[#3A3054] text-[#211B2E] dark:text-[#F6F2FD] bg-white dark:bg-[#241D35] hover:bg-[#F3EFFA] dark:hover:bg-[#32294A]'
                }`}
              >
                <PackagePlus className="w-3.5 h-3.5" />
                Items ({capacity.usedSlots}/{capacity.maxSlots})
              </button>
              <button
                type="button"
                disabled={selectedProducts.length === 0}
                onClick={handleAddBoxToBag}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#5E43A6] text-white hover:bg-[#4B338C] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Add Box · {formatInr(boxTotalInr)}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
