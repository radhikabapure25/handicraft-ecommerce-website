import React, { useEffect, useState } from 'react';
import { MapPin, Truck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { getProductDeliveryDateLabel, isValidIndianPincode } from '../domain/commerce';
import type { PinCodeServiceability } from '../domain/types';
import { apiFetch } from '../lib/supabaseApi';

interface PincodeCheckerProps {
  pincode: string;
  pinInfo: PinCodeServiceability | null;
  onPincodeChecked: (pincode: string, info: PinCodeServiceability) => void;
  craftingLeadDays?: number;
  weightGrams?: number;
  compact?: boolean;
}

export function PincodeChecker({
  pincode,
  pinInfo,
  onPincodeChecked,
  craftingLeadDays = 1,
  weightGrams = 500,
  compact = false,
}: PincodeCheckerProps) {
  const [input, setInput] = useState(pincode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInput(pincode);
  }, [pincode]);

  const handleCheck = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = input.trim();
    if (!isValidIndianPincode(cleaned)) {
      setError('Please enter a 6-digit Indian PIN code (like 560001).');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/logistics/serviceability?pincode=${encodeURIComponent(cleaned)}&weightGrams=${weightGrams}`
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not check this PIN code.');
        return;
      }
      onPincodeChecked(cleaned, data as PinCodeServiceability);
    } catch {
      setError('Could not check delivery right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const eta = getProductDeliveryDateLabel(craftingLeadDays, input, pinInfo);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div role="search" className="flex items-center gap-2">
        <label htmlFor={`pin-input-${compact ? 'c' : 'f'}`} className="sr-only">
          Delivery Pin Code
        </label>
        <div className="relative flex-1">
          <MapPin className="w-4 h-4 text-[#5A5268] dark:text-[#BFB5D4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id={`pin-input-${compact ? 'c' : 'f'}`}
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={input}
            onChange={(e) => setInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleCheck();
              }
            }}
            placeholder="6-digit PIN (e.g. 560001)"
            className="w-full pl-9 pr-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-[#130F1F] border border-[#E5DEF0] dark:border-[#362C4F] rounded-lg text-[#211B2E] dark:text-[#F5F1FC] placeholder:text-[#8E859E] dark:placeholder:text-[#8D81A8] focus:outline-none focus:border-[#5E43A6] dark:focus:border-[#B89FF6]"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleCheck()}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium bg-[#211B2E] dark:bg-[#5E43A6] text-white rounded-lg hover:bg-[#5E43A6] dark:hover:bg-[#7A5CD6] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Checking…' : 'Check Date'}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {pinInfo && pinInfo.pincode === input && !error && (
        <div
          className={`rounded-lg px-3 py-2.5 text-xs border ${
            pinInfo.serviceable
              ? 'bg-[#F3EFFA] dark:bg-[#241D35] border-[#E5DEF0] dark:border-[#3A3054] text-[#211B2E] dark:text-[#F5F1FC]'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {pinInfo.serviceable ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#5E43A6] dark:text-[#B89FF6] shrink-0" />
                  <span>
                    {pinInfo.city}, {pinInfo.state} ({pinInfo.pincode})
                  </span>
                </span>
                <span className="font-mono tabular-nums text-[#5E43A6] dark:text-[#C4AEFA] font-semibold">
                  {eta ? `Delivers by ${eta}` : 'Delivery estimate unavailable'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#5A5268] dark:text-[#BFB5D4]">
                <span className="inline-flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5" />
                  {pinInfo.courierName}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {craftingLeadDays}d making + {pinInfo.transitDays}d travel
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Cash on Delivery: {pinInfo.codAvailable ? 'Yes' : 'Pay online'}
                </span>
              </div>
            </div>
          ) : (
            <span>{pinInfo.message || `Sorry, we cannot deliver to PIN ${pinInfo.pincode} yet.`}</span>
          )}
        </div>
      )}
    </div>
  );
}
