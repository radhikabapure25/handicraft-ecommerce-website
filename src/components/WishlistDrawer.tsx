import React from "react";
import { Heart, ShoppingBag, Trash2, X } from "lucide-react";
import { formatInr } from "../domain/commerce";
import type { Product } from "../domain/types";

interface WishlistDrawerProps {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onToggleWishlist: (productId: string) => void;
  onMoveToBag: (product: Product) => void;
}

export function WishlistDrawer({
  open,
  products,
  onClose,
  onToggleWishlist,
  onMoveToBag,
}: WishlistDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#100D18]/65 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Saved Wishlist"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#171224] w-full max-w-md h-full flex flex-col shadow-2xl border-l border-[#E5DEF0] dark:border-[#32294A] text-[#211B2E] dark:text-[#F5F1FC]">
        <div className="px-6 py-4 border-b border-[#E5DEF0] dark:border-[#32294A] flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold">
              Saved Wishlist
            </h2>
            <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
              {products.length} {products.length === 1 ? "gift" : "gifts"} saved
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wishlist"
            className="p-2 text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#261F38] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {products.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <Heart className="w-10 h-10 text-[#8E859E] mx-auto" />
              <p className="font-display text-xl">Your wishlist is empty</p>
              <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] max-w-xs mx-auto">
                Tap the heart icon on any handcrafted gift to save it for later.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#E5DEF0] dark:divide-[#2E2642] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl bg-white dark:bg-[#1E182E]">
              {products.map((product) => (
                <li key={product.id} className="p-3.5 flex gap-3.5">
                  <img
                    src={product.imageUrl}
                    alt={product.title}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-lg object-cover bg-[#F3EFFA] dark:bg-[#261F38] shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {product.title}
                    </p>
                    <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                      {product.sellerName}
                    </p>
                    <p className="font-mono text-sm font-semibold mt-1">
                      {formatInr(product.variants[0]?.priceInr ?? 0)}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onMoveToBag(product);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        Add to Bag
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(product.id)}
                        aria-label={`Remove ${product.title} from wishlist`}
                        className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
