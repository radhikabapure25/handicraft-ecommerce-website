import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCheck,
  Mail,
  Sparkles,
  X,
} from 'lucide-react';
import type { Product } from '../domain/types';
import type { SaturdayOfferStatus } from '../domain/saturdayOffers';
import { formatInr } from '../domain/commerce';
import { apiFetch } from '../lib/supabaseApi';

export interface NotificationAlertItem {
  id: string;
  kind: 'NEW_PRODUCT' | 'SATURDAY_OFFER';
  title: string;
  subtitle: string;
  badge: string;
  productSlug?: string;
}

interface NotificationCenterProps {
  products: Product[];
  saturdayOffer: SaturdayOfferStatus;
  onInspectProductSlug: (slug: string) => void;
  onOpenOffers: () => void;
}

export function NotificationCenter({
  products,
  saturdayOffer,
  onInspectProductSlug,
  onOpenOffers,
}: NotificationCenterProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popoverPosition, setPopoverPosition] = useState({ top: 64, left: 12, width: 400 });
  const [readIds, setReadIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = window.localStorage.getItem('handicraft_notif_read_v1');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [email, setEmail] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem('handicraft_notif_read_v1', JSON.stringify(readIds.slice(-100)));
    } catch {
      // Ignore storage quota errors
    }
  }, [readIds]);

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(400, window.innerWidth - 24);
      setPopoverPosition({
        top: rect.bottom + 8,
        left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
        width,
      });
    };
    updatePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !containerRef.current?.contains(target)
        && !popoverRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open]);
  const [notifyNewProducts, setNotifyNewProducts] = useState(true);
  const [notifySaturdayOffers, setNotifySaturdayOffers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [subError, setSubError] = useState<string | null>(null);
  const [emailDigestPreview, setEmailDigestPreview] = useState<{
    email: string;
    subject: string;
    summary: string;
  } | null>(null);

  const alerts: NotificationAlertItem[] = useMemo(() => {
    const list: NotificationAlertItem[] = [
      {
        id: `sat-${saturdayOffer.nextSaturdayLabel}`,
        kind: 'SATURDAY_OFFER',
        title: saturdayOffer.isSaturdayLive
          ? `${saturdayOffer.activeOffer.title} is LIVE now!`
          : `Automated Saturday Deal (${saturdayOffer.activeOffer.promoCode})`,
        subtitle: saturdayOffer.isSaturdayLive
          ? `Automatic ${saturdayOffer.activeOffer.discountPercent}% OFF active · ${saturdayOffer.countdown.label}`
          : `Flat ${saturdayOffer.activeOffer.discountPercent}% OFF unlocks automatically on ${saturdayOffer.nextSaturdayLabel} (${saturdayOffer.countdown.label}).`,
        badge: saturdayOffer.isSaturdayLive ? 'LIVE NOW' : 'EVERY SATURDAY',
      },
    ];

    // Surface top newest studio additions + any newly added seller SKUs
    const featuredNewIds = [
      'sku-satin-tulip-bouquet',
      'sku-crochet-tulip-charm',
      'sku-stoneware-chai-duo',
      'sku-festive-chai-candle-box',
      'sku-pressed-lavender-glass-frame',
    ];
    const picked: Product[] = [];
    // Include seller-created live SKUs first (excluding built-in custom birthday hamper)
    for (const p of products) {
      if (p.id.startsWith('sku-custom-') && p.id !== 'sku-custom-birthday-hamper') {
        picked.push(p);
      }
    }
    for (const id of featuredNewIds) {
      const match = products.find((p) => p.id === id);
      if (match && !picked.some((x) => x.id === match.id)) {
        picked.push(match);
      }
    }
    for (const p of products) {
      if (picked.length >= 4) break;
      if (!picked.some((x) => x.id === p.id)) {
        picked.push(p);
      }
    }

    for (const prod of picked.slice(0, 4)) {
      list.push({
        id: `prod-${prod.id}`,
        kind: 'NEW_PRODUCT',
        title: `New Arrival: ${prod.title}`,
        subtitle: `${prod.category} · ${formatInr(prod.variants[0].priceInr)} · Crafted by ${prod.sellerName}`,
        badge: 'NEW DROP',
        productSlug: prod.slug,
      });
    }

    return list;
  }, [products, saturdayOffer]);

  const unreadCount = alerts.filter((a) => !readIds.includes(a.id)).length;

  const markRead = (id: string) => {
    setReadIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const markAllRead = () => {
    setReadIds(alerts.map((a) => a.id));
  };

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          notifyNewProducts,
          notifySaturdayOffers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubError(data.error || 'Enter a valid email address.');
        return;
      }
      setEmail('');
      setEmailDigestPreview({
        email: data.subscription.email,
        subject: data.emailPreview.subject,
        summary: data.emailPreview.summary,
      });
    } catch {
      setSubError('Could not connect to alert service. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications and New Product Alerts (${unreadCount} unread)`}
        aria-expanded={open}
        title="New Product & Saturday Offer Alerts"
        className="relative p-2 rounded-lg border border-[#E5DEF0] dark:border-[#32294A] bg-white dark:bg-[#1E182E] text-[#211B2E] dark:text-[#F5F1FC] hover:bg-[#F3EFFA] dark:hover:bg-[#2B2242] transition-colors cursor-pointer shrink-0"
      >
        <Bell className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#5E43A6] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
            {unreadCount}
          </span>
        )}
      </button>

      {open && createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="New Product and Email Notifications"
          style={{ position: 'fixed', top: popoverPosition.top, left: popoverPosition.left, width: popoverPosition.width }}
          className="z-[70] flex max-h-[82vh] flex-col overflow-hidden rounded-2xl border border-[#E5DEF0] bg-white text-[#211B2E] shadow-2xl dark:border-[#32294A] dark:bg-[#171224] dark:text-[#F5F1FC]"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[#E5DEF0] dark:border-[#2E2642] flex items-center justify-between gap-2 bg-[#FBF9FD] dark:bg-[#130F1F]">
            <div>
              <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                New Arrivals &amp; Saturday Alerts
              </p>
              <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">
                Check out fresh handmade drops or get email alerts
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-[11px] font-medium text-[#5E43A6] dark:text-[#C4AEFA] hover:underline inline-flex items-center gap-1 px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                  Mark read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1 text-[#5A5268] hover:text-[#211B2E] dark:hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Alerts List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#E5DEF0] dark:divide-[#2E2642]">
            {alerts.map((alert) => {
              const isUnread = !readIds.includes(alert.id);
              return (
                <div
                  key={alert.id}
                  className={`p-3.5 flex items-start gap-3 transition-colors ${
                    isUnread
                      ? 'bg-[#F3EFFA]/45 dark:bg-[#221A34]/60'
                      : 'bg-white dark:bg-[#171224]'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#F3EFFA] dark:bg-[#28203D] text-[#5E43A6] dark:text-[#C4AEFA] flex items-center justify-center shrink-0 mt-0.5">
                    {alert.kind === 'SATURDAY_OFFER' ? (
                      <CalendarClock className="w-4 h-4" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold tracking-wide text-[#5E43A6] dark:text-[#C4AEFA]">
                        {alert.badge}
                      </span>
                      {isUnread && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#5E43A6] dark:bg-[#B89FF6]" />
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] leading-snug">
                      {alert.title}
                    </p>
                    <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4] leading-relaxed">
                      {alert.subtitle}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        markRead(alert.id);
                        setOpen(false);
                        if (alert.kind === 'SATURDAY_OFFER') {
                          onOpenOffers();
                        } else if (alert.productSlug) {
                          onInspectProductSlug(alert.productSlug);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:underline pt-0.5 cursor-pointer"
                    >
                      Check it out
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Email Notification Subscription Form */}
          <form
            onSubmit={handleSubscribe}
            className="p-4 border-t border-[#E5DEF0] dark:border-[#2E2642] bg-[#FBF9FD] dark:bg-[#130F1F] space-y-2.5"
          >
            <p className="text-xs font-semibold text-[#211B2E] dark:text-[#F6F2FD] flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#5E43A6] dark:text-[#B89FF6]" />
              Email Alerts for New Products &amp; Saturday Deals
            </p>
            <div className="flex gap-2">
              <input
                type="email"
                required
                aria-label="Email for product and Saturday alerts"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="px-3.5 py-2 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] disabled:opacity-60 shrink-0 cursor-pointer"
              >
                {submitting ? 'Saving…' : 'Subscribe'}
              </button>
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyNewProducts}
                  onChange={(e) => setNotifyNewProducts(e.target.checked)}
                  className="accent-[#5E43A6]"
                />
                New handmade items
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifySaturdayOffers}
                  onChange={(e) => setNotifySaturdayOffers(e.target.checked)}
                  className="accent-[#5E43A6]"
                />
                Saturday 15% offers
              </label>
            </div>

            {subError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{subError}</p>}

            {emailDigestPreview && (
              <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5 text-[11px] space-y-1">
                <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                  Subscribed {emailDigestPreview.email}
                </p>
                <p className="text-emerald-900 dark:text-emerald-200 font-medium">
                  Welcome Email Subject: {emailDigestPreview.subject}
                </p>
                <p className="text-emerald-800/90 dark:text-emerald-300/90">
                  {emailDigestPreview.summary}
                </p>
              </div>
            )}
          </form>
        </div>,
        document.body,
      )}
    </div>
  );
}
