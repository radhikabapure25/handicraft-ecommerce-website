import React, { useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import {
  INDIAN_PAYMENT_RAILS,
  isValidUpiId,
  POPULAR_INDIAN_BANKS,
  validateSandboxCardInput,
} from "../domain/paymentRails";
import { formatInr } from "../domain/commerce";
import type { OrderDeliveryAddress, PaymentRail } from "../domain/types";
import { apiFetch } from "../lib/supabaseApi";

export interface GatewaySessionData {
  mode: "live" | "sandbox";
  keyId?: string;
  razorpayOrderId: string;
  orderNumber: string;
  amountInr: number;
  amountPaise?: number;
  currency?: string;
  codBalanceInr: number;
  upiUri?: string;
}

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(
    event: string,
    cb: (response: { error?: { description?: string } }) => void,
  ): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;

function loadRazorpayCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    ) ?? document.createElement("script");
    const isNewScript = !script.isConnected;
    if (isNewScript) {
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
    }

    script.addEventListener(
      "load",
      () => {
        if (window.Razorpay) resolve();
        else {
          script.remove();
          reject(new Error("Razorpay Checkout SDK loaded without its API."));
        }
      },
      { once: true },
    );
    script.addEventListener(
      "error",
      () => {
        script.remove();
        reject(new Error("Razorpay Checkout SDK could not be loaded."));
      },
      { once: true },
    );
    if (isNewScript) document.body.appendChild(script);
  }).catch((error: unknown) => {
    razorpayScriptPromise = null;
    throw error;
  });
  return razorpayScriptPromise;
}

interface PaymentGatewayModalProps {
  session: GatewaySessionData | null;
  presentation?: 'modal' | 'inline';
  initialRail?: PaymentRail;
  initialUpiId?: string;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  deliveryAddressSummary?: string;
  deliveryAddress?: OrderDeliveryAddress;
  deliveryAddressText?: string;
  onClose: () => void;
  onVerifiedSuccess: (result: {
    paymentId: string;
    paymentRail: PaymentRail;
    orderNumber: string;
  }) => Promise<void>;
}

export function PaymentGatewayModal({
  session,
  presentation = 'modal',
  initialRail = 'GPAY',
  initialUpiId,
  customerName,
  customerEmail,
  customerPhone,
  deliveryAddressSummary,
  deliveryAddress,
  deliveryAddressText,
  onClose,
  onVerifiedSuccess,
}: PaymentGatewayModalProps) {
  const [selectedRail, setSelectedRail] = useState<PaymentRail>(initialRail);
  const [upiId, setUpiId] = useState(initialUpiId ?? "customer@okaxis");
  const [cardNumber, setCardNumber] = useState("4242 4242 4242 4242");
  const [cardExpiry, setCardExpiry] = useState("08/29");
  const [cardCvv, setCardCvv] = useState("123");
  const [bankName, setBankName] = useState(POPULAR_INDIAN_BANKS[0]);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setSelectedRail(initialRail);
    if (initialUpiId) setUpiId(initialUpiId);
  }, [session?.razorpayOrderId, initialRail, initialUpiId]);

  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !paying) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [session, paying, onClose]);

  if (!session) return null;

  const activeOption =
    INDIAN_PAYMENT_RAILS.find((r) => r.id === selectedRail) ??
    INDIAN_PAYMENT_RAILS[0];
  const resolvedRail: PaymentRail =
    selectedRail === "COD" ? "GPAY" : selectedRail;
  const paymentGroups = [
    {
      title: "UPI · Recommended",
      rails: INDIAN_PAYMENT_RAILS.filter((rail) =>
        ["GPAY", "PHONEPE", "PAYTM", "UPI_ID", "RAZORPAY_EXPRESS"].includes(rail.id),
      ),
    },
    {
      title: "Credit & Debit Cards",
      rails: INDIAN_PAYMENT_RAILS.filter((rail) => rail.id === "CARD"),
    },
    {
      title: "NetBanking",
      rails: INDIAN_PAYMENT_RAILS.filter((rail) => rail.id === "NETBANKING"),
    },
  ];

  const verifyWithBackend = async (livePayload?: RazorpayHandlerResponse) => {
    const deliveryPayload = {
      customerName,
      customerPhone,
      deliveryAddress,
      deliveryAddressText,
    };
    const res = await apiFetch("/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        livePayload
          ? {
              razorpayOrderId: livePayload.razorpay_order_id,
              razorpayPaymentId: livePayload.razorpay_payment_id,
              razorpaySignature: livePayload.razorpay_signature,
              paymentRail: resolvedRail,
              ...deliveryPayload,
            }
          : {
              razorpayOrderId: session.razorpayOrderId,
              paymentRail: resolvedRail,
              ...deliveryPayload,
              upiId: selectedRail === "UPI_ID" ? upiId : undefined,
              cardNumber: selectedRail === "CARD" ? cardNumber : undefined,
              cardExpiry: selectedRail === "CARD" ? cardExpiry : undefined,
              cardCvv: selectedRail === "CARD" ? cardCvv : undefined,
              bankName: selectedRail === "NETBANKING" ? bankName : undefined,
            },
      ),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(
        data.error || "Payment verification failed. Please check your details.",
      );
    }

    await onVerifiedSuccess({
      paymentId: String(data.paymentId),
      paymentRail: (data.paymentRail as PaymentRail) || resolvedRail,
      orderNumber: String(data.orderNumber || session.orderNumber),
    });
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPaying(true);

    try {
      if (selectedRail === "UPI_ID" && !isValidUpiId(upiId)) {
        throw new Error("Enter a valid UPI ID, such as name@bank.");
      }
      if (session.mode === "sandbox" && selectedRail === "CARD") {
        const cardValidation = validateSandboxCardInput(cardNumber, cardExpiry, cardCvv);
        if (!cardValidation.valid) {
          throw new Error(cardValidation.error || "Enter valid test card details.");
        }
      }
      if (session.mode === "live") {
        await loadRazorpayCheckoutScript();
        if (!window.Razorpay || !session.keyId) {
          throw new Error(
            "Razorpay Checkout SDK failed to load. Refresh and try again.",
          );
        }

        const preferredMethod =
          selectedRail === "CARD"
            ? "card"
            : selectedRail === "NETBANKING"
              ? "netbanking"
              : "upi";

        const rzp = new window.Razorpay({
          key: session.keyId,
          amount: session.amountPaise ?? Math.round(session.amountInr * 100),
          currency: session.currency || "INR",
          name: "Handicraft India",
          description: `Order ${session.orderNumber}`,
          order_id: session.razorpayOrderId,
          prefill: {
            name: customerName,
            email: customerEmail,
            contact: customerPhone,
            vpa: selectedRail === "UPI_ID" ? upiId.trim() : undefined,
          },
          notes: {
            delivery_address: deliveryAddressSummary || "",
            preferred_method: preferredMethod,
          },
          method: {
            upi: true,
            card: true,
            netbanking: true,
            wallet: true,
          },
          theme: { color: "#5E43A6" },
          modal: {
            ondismiss: () => setPaying(false),
          },
          handler: async (rzpResponse: RazorpayHandlerResponse) => {
            try {
              await verifyWithBackend(rzpResponse);
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "Payment verification failed.",
              );
            } finally {
              setPaying(false);
            }
          },
        });

        rzp.on("payment.failed", (failure) => {
          setError(
            failure.error?.description ||
              "Payment was declined by your bank or UPI app.",
          );
          setPaying(false);
        });

        rzp.open();
        return;
      }

      await verifyWithBackend();
      setPaying(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error during payment verification.",
      );
      setPaying(false);
    }
  };

  return (
    <div
      className={presentation === 'inline'
        ? 'w-full'
        : 'fixed inset-0 z-[60] flex items-center justify-center bg-[#100D18]/75 p-4'}
      role="dialog"
      aria-modal={presentation === 'modal'}
      aria-label="Razorpay Multi-Option Indian Payment Gateway"
      onClick={(e) => {
        if (presentation === 'modal' && e.target === e.currentTarget && !paying) onClose();
      }}
    >
      <div className={`w-full overflow-hidden rounded-2xl border border-[#E5DEF0] bg-white text-[#211B2E] shadow-2xl dark:border-[#32294A] dark:bg-[#171224] dark:text-[#F5F1FC] ${presentation === 'inline' ? 'mx-auto max-w-4xl' : 'max-h-[92vh] max-w-2xl'}`}>
        {/* Top Gateway Bar */}
        <div className="bg-[#211B2E] dark:bg-[#100C1C] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-white/80">
              <Lock className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                Razorpay Secure Checkout ·{" "}
                {session.mode === "sandbox" ? "Test Mode" : "Live"}
              </span>
            </div>
            <h2 className="font-display text-xl font-semibold mt-0.5 truncate">
              Bill Total {formatInr(session.amountInr)}
            </h2>
            <p className="text-[11px] text-white/75 font-mono">
              Order {session.orderNumber} · {customerName}
              {session.codBalanceInr > 0
                ? ` (+ ${formatInr(session.codBalanceInr)} COD)`
                : ""}
            </p>
            {deliveryAddressSummary && (
              <p className="mt-1 truncate text-[11px] text-white/70">
                Delivering to · {deliveryAddressSummary}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel payment"
            className="p-2 text-white/80 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Categorized payment choices */}
          <div className="md:col-span-5 bg-[#FBF9FD] dark:bg-[#130F1F] border-b md:border-b-0 md:border-r border-[#E5DEF0] dark:border-[#2E2642] p-4 space-y-1.5">
            {paymentGroups.map((group) => (
              <section key={group.title} className="space-y-1.5">
                <h3 className="px-2 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[#5A5268] dark:text-[#BFB5D4]">
                  {group.title}
                </h3>
                {group.rails.map((rail) => {
                  const isActive = selectedRail === rail.id;
                  return (
                    <button
                      key={rail.id}
                      type="button"
                      onClick={() => {
                        setSelectedRail(rail.id);
                        setError(null);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? "bg-white dark:bg-[#241D35] border-[#5E43A6] dark:border-[#B89FF6] ring-1 ring-[#5E43A6]"
                          : "bg-transparent border-transparent hover:bg-white/70 dark:hover:bg-[#1D172B]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: rail.accentHex }}
                        />
                        <span className="text-xs font-semibold truncate">
                          {rail.id === "UPI_ID" ? "Add New UPI ID" : rail.shortLabel}
                        </span>
                      </div>
                      <span className="text-[10px] font-medium text-[#5A5268] dark:text-[#BFB5D4] shrink-0">
                        {rail.badgeText}
                      </span>
                    </button>
                  );
                })}
              </section>
            ))}
          </div>

          {/* Right Payment Confirmation Panel */}
          <form
            onSubmit={handleConfirmPayment}
            className="md:col-span-7 p-6 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA]">
                  {activeOption.badgeText}
                </p>
                <h3 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                  {activeOption.label}
                </h3>
                <p className="text-xs text-[#5A5268] dark:text-[#C7BDD9] mt-0.5">
                  {activeOption.description}
                </p>
              </div>

              {/* UPI Apps (Google Pay, PhonePe, Paytm, Razorpay Express) */}
              {(selectedRail === "GPAY" ||
                selectedRail === "PHONEPE" ||
                selectedRail === "PAYTM" ||
                selectedRail === "RAZORPAY_EXPRESS") && (
                <div className="bg-[#F3EFFA] dark:bg-[#231B36] border border-[#E5DEF0] dark:border-[#3A3054] rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex items-center gap-2.5 font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                    {selectedRail === "RAZORPAY_EXPRESS" ? (
                      <Wallet className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" />
                    ) : (
                      <Smartphone className="w-4 h-4 text-[#5E43A6] dark:text-[#B89FF6]" />
                    )}
                    <span>Instant Approval via {activeOption.shortLabel}</span>
                  </div>
                  <p className="text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                    Tapping Pay launches Razorpay UPI with{" "}
                    <strong>{activeOption.shortLabel}</strong> intent on mobile
                    or a scannable UPI QR code on desktop.
                  </p>
                  {session.upiUri && (
                    <div className="flex items-center gap-2 bg-white dark:bg-[#171224] border border-[#E5DEF0] dark:border-[#362C4F] rounded-lg px-3 py-2 text-[11px] font-mono text-[#5A5268] dark:text-[#C7BDD9]">
                      <QrCode className="w-4 h-4 text-[#5E43A6] shrink-0" />
                      <span className="truncate">{session.upiUri}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Custom UPI ID */}
              {selectedRail === "UPI_ID" && (
                <div className="space-y-2">
                  <label
                    htmlFor="gateway-upi-id"
                    className="block text-xs font-semibold"
                  >
                    Enter Your UPI ID (VPA)
                  </label>
                  <input
                    id="gateway-upi-id"
                    type="text"
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="e.g. ananya@okhdfcbank or rahul@ybl"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                  />
                  <p className="text-[11px] text-[#5A5268] dark:text-[#BFB5D4]">
                    Works with Google Pay (@okaxis, @okhdfcbank), PhonePe
                    (@ybl), Paytm (@paytm), BHIM (@upi).
                  </p>
                </div>
              )}

              {/* Credit / Debit Card */}
              {selectedRail === "CARD" && (
                <div className="space-y-3">
                  {session.mode === "live" ? (
                    <p className="text-xs text-[#5A5268] dark:text-[#C7BDD9] bg-[#F3EFFA] dark:bg-[#231B36] border border-[#E5DEF0] dark:border-[#3A3054] rounded-xl p-3.5">
                      Card details (Visa, Mastercard, RuPay) are entered
                      securely inside the Razorpay checkout window when you
                      click Pay below.
                    </p>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="gateway-card-num"
                          className="block text-xs font-semibold mb-1"
                        >
                          Card Number (Visa / Mastercard / RuPay)
                        </label>
                        <div className="relative">
                          <CreditCard className="w-4 h-4 text-[#5A5268] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="gateway-card-num"
                            type="text"
                            required
                            value={cardNumber}
                            onChange={(e) => setCardNumber(e.target.value)}
                            placeholder="4242 4242 4242 4242"
                            className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="gateway-card-exp"
                            className="block text-xs font-semibold mb-1"
                          >
                            Expiry (MM/YY)
                          </label>
                          <input
                            id="gateway-card-exp"
                            type="text"
                            required
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(e.target.value)}
                            placeholder="08/29"
                            className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="gateway-card-cvv"
                            className="block text-xs font-semibold mb-1"
                          >
                            CVV
                          </label>
                          <input
                            id="gateway-card-cvv"
                            type="password"
                            maxLength={4}
                            required
                            value={cardCvv}
                            onChange={(e) =>
                              setCardCvv(
                                e.target.value.replace(/\D/g, "").slice(0, 4),
                              )
                            }
                            placeholder="123"
                            className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* NetBanking */}
              {selectedRail === "NETBANKING" && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold">Popular Indian banks</p>
                  <div className="grid grid-cols-3 gap-2">
                    {POPULAR_INDIAN_BANKS.slice(0, 5).map((bank) => (
                      <button
                        key={bank}
                        type="button"
                        onClick={() => setBankName(bank)}
                        className={`rounded-lg border px-2 py-2 text-[11px] font-medium ${
                          bankName === bank
                            ? "border-[#5E43A6] bg-[#F3EFFA] text-[#5E43A6] dark:border-[#B89FF6] dark:bg-[#32294A] dark:text-[#C4AEFA]"
                            : "border-[#E5DEF0] text-[#5A5268] dark:border-[#3A3054] dark:text-[#C7BDD9]"
                        }`}
                      >
                        {bank.replace(" Bank", "")}
                      </button>
                    ))}
                  </div>
                  <label
                    htmlFor="gateway-bank"
                    className="block text-xs font-semibold"
                  >
                    Select Your Bank
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-[#5A5268] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="gateway-bank"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                    >
                      {POPULAR_INDIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {session.codBalanceInr > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                  <strong>Hybrid delivery payment:</strong> Pay {formatInr(session.amountInr)} online now;
                  the remaining {formatInr(session.codBalanceInr)} is payable on delivery.
                  COD availability is validated by the server before checkout.
                </div>
              )}

              {session.mode === "sandbox" && (
                <div className="flex items-start gap-2 text-[11px] text-[#5A5268] dark:text-[#C7BDD9] bg-[#EDF4FC] dark:bg-[#182438] border border-[#D4E4F7] dark:border-[#2C4063] rounded-xl p-3">
                  <CheckCircle2 className="w-4 h-4 text-[#4A7FB5] dark:text-[#84B3E8] shrink-0 mt-0.5" />
                  <span>
                    <strong>Test Checkout Mode:</strong> No real money will be
                    charged. Pick any payment option above to simulate instant
                    verification and place a test order.
                  </span>
                </div>
              )}

              {error && (
                <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2.5">
                  {error}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#E5DEF0] dark:border-[#2E2642] space-y-2">
              <button
                type="submit"
                disabled={paying}
                className="w-full py-3 text-sm font-semibold bg-[#5E43A6] text-white rounded-xl hover:bg-[#4B338C] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {paying
                  ? "Verifying Payment…"
                  : selectedRail === "UPI_ID"
                    ? `Verify & Pay ${formatInr(session.amountInr)}`
                  : `Pay ${formatInr(session.amountInr)} with ${activeOption.shortLabel}`}
              </button>
              <p className="text-[11px] text-center text-[#5A5268] dark:text-[#BFB5D4]">
                256-bit SSL · Server-verified order amount &amp; signature
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
