import React, { useState } from 'react';
import {
  CheckCircle2,
  LogOut,
  Package,
  PlusCircle,
  Shield,
  Store,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatInr, isCancellableOrderStatus, isValidIndianPincode } from '../domain/commerce';
import { GoogleLogoMark } from './HandDrawnArt';
import type {
  FulfillmentType,
  GiftBoxSizeSlot,
  OrderRecord,
  OrderStatus,
  ProductCategory,
  Role,
} from '../domain/types';

interface MultiRoleWorkspaceProps {
  catalogCount: number;
  onOpenDocs: () => void;
}

export function MultiRoleWorkspace({ catalogCount, onOpenDocs }: MultiRoleWorkspaceProps) {
  const {
    user,
    isAuthenticated,
    authMethod,
    aal2,
    otpVerified,
    profile,
    authReady,
    authError,
    activeWorkspaceRole,
    setActiveWorkspaceRole,
    openAuthModal,
    signOutUser,
    orders,
    quotes,
    sellerProducts,
    allUsers,
    storePolicy,
    updateOrderStatus,
    cancelOrder,
    updateCorporateQuoteStatus,
    createSellerProduct,
    updateStorePolicy,
    approveSellerRole,
    requestSellerOnboarding,
  } = useAuth();

  // Seller SKU creation form state
  const [skuTitle, setSkuTitle] = useState('');
  const [skuCategory, setSkuCategory] = useState<ProductCategory>('Keepsakes');
  const [skuPrice, setSkuPrice] = useState(799);
  const [skuFulfillment, setSkuFulfillment] = useState<FulfillmentType>('MADE_TO_ORDER');
  const [skuLeadDays, setSkuLeadDays] = useState(4);
  const [skuSlot, setSkuSlot] = useState<GiftBoxSizeSlot>('SMALL');
  const [skuGiftBoxEligible, setSkuGiftBoxEligible] = useState(true);
  const [skuCustomizable, setSkuCustomizable] = useState(true);
  const [skuStock, setSkuStock] = useState(25);
  const [skuStatusMsg, setSkuStatusMsg] = useState<string | null>(null);

  // Seller onboarding form state (for Customer-only users)
  const [studioName, setStudioName] = useState(profile?.sellerStudioName || '');
  const [pickupPin, setPickupPin] = useState(profile?.pickupPincode || '302001');
  const [onboardingMsg, setOnboardingMsg] = useState<string | null>(null);

  // Admin policy form state
  const [policySavedMsg, setPolicySavedMsg] = useState<string | null>(null);
  const [orderActionMessage, setOrderActionMessage] = useState<{
    text: string;
    isError: boolean;
  } | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);

  const roles: Role[] = profile?.roles ?? ['CUSTOMER'];
  const isAdmin = roles.includes('ADMIN');
  const isApprovedSeller = roles.includes('SELLER') && Boolean(profile?.sellerApproved);
  const mayCancelOrder = (order: OrderRecord) =>
    isCancellableOrderStatus(order.status) &&
    (isAdmin ? aal2 : roles.includes('CUSTOMER') && user?.uid === order.customerId);

  const handleCreateSku = async (e: React.FormEvent) => {
    e.preventDefault();
    setSkuStatusMsg(null);
    if (skuTitle.trim().length < 2) return;
    await createSellerProduct({
      title: skuTitle,
      category: skuCategory,
      priceInr: skuPrice,
      fulfillmentType: skuFulfillment,
      craftingLeadDays: skuFulfillment === 'READY_TO_SHIP' ? 1 : skuLeadDays,
      giftBoxEligible: skuGiftBoxEligible,
      giftBoxSizeSlot: skuSlot,
      isCustomizable: skuCustomizable,
      stockQty: skuStock,
    });
    setSkuTitle('');
    setSkuStatusMsg('Item saved and published live to the storefront catalog.');
  };

  const handleRequestSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardingMsg(null);
    if (studioName.trim().length < 2 || !isValidIndianPincode(pickupPin)) {
      setOnboardingMsg('Enter a studio name and valid 6-digit Indian pickup PIN.');
      return;
    }
    await requestSellerOnboarding(studioName, pickupPin);
    setOnboardingMsg('Workshop application received. A store admin will review and approve your seller role.');
  };

  const handleToggleHybridPolicy = async () => {
    await updateStorePolicy({
      ...storePolicy,
      allowHybridDeposit: !storePolicy.allowHybridDeposit,
    });
    setPolicySavedMsg('Store payment policy updated.');
    window.setTimeout(() => setPolicySavedMsg(null), 2500);
  };

  const handleCancelOrder = async (order: OrderRecord) => {
    setOrderActionMessage(null);
    setCancellingOrderId(order.id);
    try {
      await cancelOrder(order.id, order.status);
      setOrderActionMessage({
        text: order.upfrontPaidInr > 0
          ? `Order ${order.orderNumber} was cancelled. If you paid online, contact support to arrange a refund.`
          : `Order ${order.orderNumber} was cancelled.`,
        isError: false,
      });
    } catch (error) {
      setOrderActionMessage({
        text: error instanceof Error ? error.message : 'Cancellation failed. Refresh and try again.',
        isError: true,
      });
    } finally {
      setCancellingOrderId(null);
    }
  };

  return (
    <div className="bg-[#FBF9FD] dark:bg-[#100D18] min-h-[calc(100vh-116px)] transition-colors duration-300">
      <div className="max-w-6xl mx-auto px-6 py-10 space-y-8">
        {/* Account & Multi-Role Switcher Header */}
        <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1">
              Your Handicraft Account · Customer · Seller · Admin
            </p>
            <h1 className="font-display text-3xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
              {isAuthenticated ? `Hello, ${profile?.displayName || user?.displayName || 'Friend'}` : 'My Orders & Account'}
            </h1>
            <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] mt-1">
              {isAuthenticated
                ? `${profile?.email || user?.email || ''} · Roles: ${roles.join(' · ')}${
                    otpVerified ? ' · OTP Verified' : ''
                  }${authMethod ? ` (${authMethod.toUpperCase()})` : ''}`
                : 'Sign in with Phone/Email 6-Digit OTP, Password, or Google to track orders, sell crafts, or manage the store.'}
            </p>
            {authError && <p className="text-xs text-rose-700 dark:text-rose-400 mt-2">{authError}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!authReady ? (
              <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Loading your account…</span>
            ) : isAuthenticated ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium border border-[#E5DEF0] dark:border-[#362C4F] bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F5F1FC] rounded-lg hover:bg-[#F3EFFA] dark:hover:bg-[#32294A] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] shadow-xs cursor-pointer"
              >
                <GoogleLogoMark className="w-4 h-4 bg-white rounded-full p-0.5" />
                Login with OTP / Password / Google
              </button>
            )}
          </div>
        </div>

        {/* Multi-Role Workspace Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#E5DEF0] dark:border-[#2E2642] pb-3">
          {(
            [
              { id: 'CUSTOMER' as const, label: 'My Orders', icon: User, unlocked: true },
              { id: 'SELLER' as const, label: 'Seller Studio', icon: Store, unlocked: isApprovedSeller || isAdmin },
              { id: 'ADMIN' as const, label: 'Admin Console', icon: Shield, unlocked: isAdmin },
            ]
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveWorkspaceRole(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  activeWorkspaceRole === tab.id
                    ? 'bg-[#5E43A6] text-white'
                    : 'bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#32294A] text-[#5A5268] dark:text-[#C7BDD9] hover:text-[#211B2E] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {!tab.unlocked && <span className="text-[11px] opacity-75">(Locked)</span>}
              </button>
            );
          })}
        </div>

        {orderActionMessage && (
          <p
            role={orderActionMessage.isError ? 'alert' : 'status'}
            className={`text-sm ${orderActionMessage.isError ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}
          >
            {orderActionMessage.text}
          </p>
        )}

        {/* TAB 1: CUSTOMER ORDERS */}
        {activeWorkspaceRole === 'CUSTOMER' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                Your Orders ({orders.length})
              </h2>
              <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                {isAuthenticated
                  ? 'Signed in · Orders tracked in your workspace'
                  : 'Login with OTP, Password, or Google to save your orders'}
              </span>
            </div>

            {orders.length === 0 ? (
              <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-10 text-center space-y-2">
                <Package className="w-8 h-8 text-[#8E859E] mx-auto" />
                <p className="font-display text-lg text-[#211B2E] dark:text-[#F6F2FD]">No orders yet</p>
                <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9]">
                  Pick a handmade gift or build a 3D box and place an order to see it tracked right here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                        <span className="font-mono font-semibold text-[#211B2E] dark:text-[#F5F1FC]">
                          {order.orderNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{order.createdAtLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#5E43A6] dark:text-[#C4AEFA]">{order.status}</span>
                        <span aria-hidden="true">·</span>
                        <span>PIN {order.destPincode}</span>
                      </div>
                      <p className="text-sm font-medium text-[#211B2E] dark:text-[#F5F1FC]">{order.itemSummary}</p>
                      <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                        {order.estimatedDeliveryText} · Paid {formatInr(order.upfrontPaidInr)}
                        {order.codBalanceInr > 0 ? `, Cash on Delivery ${formatInr(order.codBalanceInr)}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-base font-semibold tabular-nums text-[#211B2E] dark:text-[#F5F1FC]">
                        {formatInr(order.totalInr)}
                      </span>
                      {mayCancelOrder(order) && (
                        <button
                          type="button"
                          disabled={cancellingOrderId === order.id}
                          onClick={() => void handleCancelOrder(order)}
                          className="px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          {cancellingOrderId === order.id ? 'Cancelling…' : 'Cancel Order'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SELLER STUDIO */}
        {activeWorkspaceRole === 'SELLER' && (
          <div className="space-y-6">
            {!isAuthenticated ? (
              <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-8 text-center space-y-3">
                <p className="font-display text-xl text-[#211B2E] dark:text-[#F6F2FD]">
                  Sign In to Open Seller Studio
                </p>
                <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9]">
                  Indian craft makers can apply to sell, add their handmade products, and manage orders here.
                </p>
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg cursor-pointer"
                >
                  <GoogleLogoMark className="w-4 h-4 bg-white rounded-full p-0.5" />
                  Open Login Window
                </button>
              </div>
            ) : !isApprovedSeller && !isAdmin ? (
              <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-8 max-w-xl space-y-4">
                <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                  Apply to Sell Your Handmade Crafts
                </h2>
                <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9]">
                  Right now you are signed in as a <strong className="text-[#211B2E] dark:text-[#F6F2FD]">Customer</strong>.
                  Share your workshop name and 6-digit pickup pin code so our team can approve your seller account.
                </p>
                <form onSubmit={handleRequestSeller} className="space-y-3">
                  <div>
                    <label htmlFor="seller-studio-name" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                      Your Shop / Workshop Name
                    </label>
                    <input
                      id="seller-studio-name"
                      type="text"
                      required
                      value={studioName}
                      onChange={(e) => setStudioName(e.target.value)}
                      placeholder="e.g. Udaipur Clay Craft House"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] placeholder:text-[#8E859E] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                    />
                  </div>
                  <div>
                    <label htmlFor="seller-pickup-pin" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                      6-Digit Pickup Pin Code (Where Couriers Collect Boxes)
                    </label>
                    <input
                      id="seller-pickup-pin"
                      type="text"
                      maxLength={6}
                      required
                      value={pickupPin}
                      onChange={(e) => setPickupPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
                  >
                    Send Seller Request
                  </button>
                  {onboardingMsg && <p className="text-xs text-[#5E43A6] dark:text-[#C4AEFA]">{onboardingMsg}</p>}
                </form>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Create Seller Item */}
                <form
                  onSubmit={handleCreateSku}
                  className="lg:col-span-5 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center gap-2 text-[#5E43A6] dark:text-[#C4AEFA]">
                    <PlusCircle className="w-4 h-4" />
                    <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                      Add a New Handmade Item
                    </h2>
                  </div>

                  <div>
                    <label htmlFor="sku-title" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                      Item Name
                    </label>
                    <input
                      id="sku-title"
                      type="text"
                      required
                      value={skuTitle}
                      onChange={(e) => setSkuTitle(e.target.value)}
                      placeholder="e.g. Hand-Painted Blue Pottery Trinket Tray"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] placeholder:text-[#8E859E] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg focus:outline-none focus:border-[#5E43A6]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sku-cat" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                        Category
                      </label>
                      <select
                        id="sku-cat"
                        value={skuCategory}
                        onChange={(e) => setSkuCategory(e.target.value as ProductCategory)}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                      >
                        <option>Bouquets</option>
                        <option>Crochet</option>
                        <option>Ceramics & Candles</option>
                        <option>Hampers</option>
                        <option>Keepsakes</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sku-price" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                        Price (₹)
                      </label>
                      <input
                        id="sku-price"
                        type="number"
                        min={49}
                        max={500000}
                        value={skuPrice}
                        onChange={(e) => setSkuPrice(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sku-fulfill" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                        How Is It Made?
                      </label>
                      <select
                        id="sku-fulfill"
                        value={skuFulfillment}
                        onChange={(e) => setSkuFulfillment(e.target.value as FulfillmentType)}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                      >
                        <option value="READY_TO_SHIP">Ready to Send (1 day)</option>
                        <option value="MADE_TO_ORDER">Made Fresh on Order</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sku-lead" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                        Days to Make
                      </label>
                      <input
                        id="sku-lead"
                        type="number"
                        min={1}
                        max={30}
                        disabled={skuFulfillment === 'READY_TO_SHIP'}
                        value={skuFulfillment === 'READY_TO_SHIP' ? 1 : skuLeadDays}
                        onChange={(e) => setSkuLeadDays(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg disabled:bg-[#F3EFFA] dark:disabled:bg-[#161122]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="sku-slot" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                        Size in Gift Box
                      </label>
                      <select
                        id="sku-slot"
                        value={skuSlot}
                        onChange={(e) => setSkuSlot(e.target.value as GiftBoxSizeSlot)}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                      >
                        <option value="TINY">TINY (1 space)</option>
                        <option value="SMALL">SMALL (1 space)</option>
                        <option value="MEDIUM">MEDIUM (2 spaces)</option>
                        <option value="LARGE">LARGE (3 spaces)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sku-stock" className="block text-xs font-medium text-[#211B2E] dark:text-[#E6DDF7] mb-1">
                        Pieces Available
                      </label>
                      <input
                        id="sku-stock"
                        type="number"
                        min={0}
                        max={10000}
                        value={skuStock}
                        onChange={(e) => setSkuStock(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-[#241D35] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 text-xs text-[#211B2E] dark:text-[#E6DDF7]">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={skuGiftBoxEligible}
                        onChange={(e) => setSkuGiftBoxEligible(e.target.checked)}
                        className="accent-[#5E43A6]"
                      />
                      Can go inside Gift Box
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={skuCustomizable}
                        onChange={(e) => setSkuCustomizable(e.target.checked)}
                        className="accent-[#5E43A6]"
                      />
                      Custom made (Pay online only)
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 text-sm font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
                  >
                    Publish Item to Store
                  </button>

                  {skuStatusMsg && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {skuStatusMsg}
                    </p>
                  )}
                </form>

                {/* Seller Fulfillment Queue */}
                <div className="lg:col-span-7 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                      Orders to Make & Send ({orders.length})
                    </h2>
                    <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                      Your Listed Items: {sellerProducts.length}
                    </span>
                  </div>

                  {orders.length === 0 ? (
                    <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9]">
                      When customers order your handmade pieces, they will show up right here so you can update crafting and delivery status.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {orders.map((order) => (
                        <div
                          key={order.id}
                          className="border border-[#E5DEF0] dark:border-[#32294A] bg-[#FBF9FD] dark:bg-[#221C32] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="text-xs space-y-1">
                            <p className="font-mono font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                              {order.orderNumber} · {order.status}
                            </p>
                            <p className="text-[#211B2E] dark:text-[#E6DDF7]">{order.itemSummary}</p>
                            <p className="text-[#5A5268] dark:text-[#BFB5D4]">{order.estimatedDeliveryText}</p>
                          </div>
                          {order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && (
                            <div className="flex flex-wrap gap-1.5 shrink-0">
                              {(['CRAFTING', 'SHIPPED', 'DELIVERED'] as OrderStatus[]).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={order.status === st}
                                  onClick={() => void updateOrderStatus(order.id, st)}
                                  className="px-2.5 py-1 text-[11px] font-medium border border-[#E5DEF0] dark:border-[#3A3054] rounded-md bg-white dark:bg-[#1A1527] text-[#211B2E] dark:text-[#F6F2FD] hover:bg-[#5E43A6] hover:text-white disabled:opacity-40 cursor-pointer"
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ADMIN CONSOLE */}
        {activeWorkspaceRole === 'ADMIN' && (
          <div className="space-y-6">
            {!isAdmin ? (
              <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-8 text-center space-y-2">
                <Shield className="w-8 h-8 text-[#5E43A6] dark:text-[#B89FF6] mx-auto" />
                <p className="font-display text-xl text-[#211B2E] dark:text-[#F6F2FD]">Store Admin Only</p>
                <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] max-w-md mx-auto">
                  Only approved Handicraft admins can change store payment rules, approve new craft sellers, or manage bulk gift requests.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Admin Store Operations Overview Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-4">
                    <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Active Store Products</p>
                    <p className="font-mono text-2xl font-semibold tabular-nums text-[#211B2E] dark:text-[#F6F2FD] mt-1">
                      {catalogCount}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-4">
                    <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Tracked Orders</p>
                    <p className="font-mono text-2xl font-semibold tabular-nums text-[#211B2E] dark:text-[#F6F2FD] mt-1">
                      {orders.length}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-4">
                    <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Bulk Quote Requests</p>
                    <p className="font-mono text-2xl font-semibold tabular-nums text-[#211B2E] dark:text-[#F6F2FD] mt-1">
                      {quotes.length}
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-4 flex flex-col justify-between gap-2">
                    <p className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">Technical Handover</p>
                    <button
                      type="button"
                      onClick={onOpenDocs}
                      className="text-left text-xs font-semibold text-[#5E43A6] dark:text-[#C4AEFA] hover:underline cursor-pointer"
                    >
                      Open Docs &amp; Pre-Zip Guide →
                    </button>
                  </div>
                </div>

                <section className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                      Order Management ({orders.length})
                    </h2>
                    {!aal2 && (
                      <span className="text-xs text-[#5A5268] dark:text-[#BFB5D4]">
                        Complete MFA to cancel orders
                      </span>
                    )}
                  </div>
                  {orders.length === 0 ? (
                    <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9]">No orders to manage.</p>
                  ) : (
                    <div className="space-y-3">
                      {orders.map((order) => (
                        <div
                          key={order.id}
                          className="border border-[#E5DEF0] dark:border-[#32294A] bg-[#FBF9FD] dark:bg-[#221C32] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="text-xs space-y-1">
                            <p className="font-mono font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                              {order.orderNumber} · {order.status}
                            </p>
                            <p className="text-[#5A5268] dark:text-[#BFB5D4]">
                              {order.customerName} · {order.itemSummary}
                            </p>
                            <p className="text-[#5A5268] dark:text-[#BFB5D4]">
                              {formatInr(order.totalInr)} · {order.createdAtLabel}
                            </p>
                          </div>
                          {aal2 && isCancellableOrderStatus(order.status) && (
                            <button
                              type="button"
                              disabled={cancellingOrderId === order.id}
                              onClick={() => void handleCancelOrder(order)}
                              className="px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 cursor-pointer"
                            >
                              {cancellingOrderId === order.id ? 'Cancelling…' : 'Cancel Order'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Global Payment Policy */}
                <div className="lg:col-span-5 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                    Custom Order Payment Rules
                  </h2>
                  <div className="bg-[#F3EFFA] dark:bg-[#241D35] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg p-4 space-y-2 text-xs">
                    <p className="font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                      Split Payment for Custom Gifts ({storePolicy.hybridDepositPercent}% UPI now +{' '}
                      {100 - storePolicy.hybridDepositPercent}% Cash at Door)
                    </p>
                    <p className="text-[#5A5268] dark:text-[#C7BDD9]">
                      Right now:{' '}
                      <strong className="text-[#5E43A6] dark:text-[#C4AEFA]">
                        {storePolicy.allowHybridDeposit
                          ? `ON for custom boxes over ${formatInr(storePolicy.hybridMinOrderInr)}`
                          : 'OFF (Full online payment needed for all custom gifts)'}
                      </strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleToggleHybridPolicy()}
                      className="mt-2 px-4 py-2 text-xs font-semibold bg-[#5E43A6] text-white rounded-lg hover:bg-[#4B338C] cursor-pointer"
                    >
                      {storePolicy.allowHybridDeposit
                        ? 'Switch to 100% Pay Online Only'
                        : 'Allow 30% UPI + 70% Cash at Door'}
                    </button>
                    {policySavedMsg && (
                      <p className="text-emerald-700 dark:text-emerald-400 font-medium pt-1">{policySavedMsg}</p>
                    )}
                  </div>

                  {/* Seller Governance */}
                  <div className="pt-4 border-t border-[#E5DEF0] dark:border-[#2E2642] space-y-3">
                    <h3 className="text-sm font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                      Approve Craft Sellers ({allUsers.length})
                    </h3>
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {allUsers.map((member) => (
                        <div
                          key={member.uid}
                          className="flex items-center justify-between gap-2 text-xs border border-[#E5DEF0] dark:border-[#32294A] bg-[#FBF9FD] dark:bg-[#221C32] rounded-lg p-3"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#211B2E] dark:text-[#F6F2FD] truncate">
                              {member.displayName}
                            </p>
                            <p className="text-[#5A5268] dark:text-[#BFB5D4] truncate">
                              {member.roles.join(' · ')}
                              {member.sellerStudioName ? ` — ${member.sellerStudioName}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void approveSellerRole(member.uid, !member.sellerApproved)
                            }
                            className="px-2.5 py-1 text-[11px] font-medium border border-[#5E43A6] dark:border-[#B89FF6] text-[#5E43A6] dark:text-[#C4AEFA] rounded-md hover:bg-[#F3EFFA] dark:hover:bg-[#32294A] shrink-0 cursor-pointer"
                          >
                            {member.sellerApproved ? 'Remove Seller' : 'Approve Seller'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Corporate Quotes Pipeline */}
                <div className="lg:col-span-7 bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                    Wedding & Office Bulk Requests ({quotes.length})
                  </h2>
                  {quotes.length === 0 ? (
                    <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9]">
                      No bulk gift requests yet. Requests sent from the Bulk & Wedding page will show up right here.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {quotes.map((q) => (
                        <div
                          key={q.id}
                          className="border border-[#E5DEF0] dark:border-[#32294A] bg-[#FBF9FD] dark:bg-[#221C32] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="text-xs space-y-1">
                            <p className="font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                              {q.companyName} · {q.occasion}
                            </p>
                            <p className="text-[#5A5268] dark:text-[#BFB5D4] tabular-nums">
                              {q.quantity} boxes @ {formatInr(q.budgetPerBoxInr)} · PIN{' '}
                              {q.deliveryPincode} · Contact: {q.contactName}
                            </p>
                            {q.notes && <p className="text-[#5A5268] dark:text-[#C7BDD9]">{q.notes}</p>}
                          </div>
                          <select
                            aria-label={`Status for ${q.companyName}`}
                            value={q.status}
                            onChange={(e) =>
                              void updateCorporateQuoteStatus(
                                q.id,
                                e.target.value as typeof q.status
                              )
                            }
                            className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1A1527] text-[#211B2E] dark:text-[#F6F2FD] border border-[#E5DEF0] dark:border-[#3A3054] rounded-lg"
                          >
                            <option value="NEW">NEW</option>
                            <option value="REVIEWING">REVIEWING</option>
                            <option value="QUOTED">QUOTED</option>
                            <option value="CLOSED">CLOSED</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                </div>

                {/* Admin-Only Payment Gateway Go-Live Guide (Hidden from regular shoppers) */}
                <section className="bg-white dark:bg-[#1A1527] border border-[#E5DEF0] dark:border-[#2E2642] rounded-2xl p-6 sm:p-8 space-y-4">
                  <div>
                    <p className="text-xs font-medium text-[#5E43A6] dark:text-[#B89FF6] mb-1">
                      Admin Setup · Indian Payment Gateway
                    </p>
                    <h2 className="font-display text-2xl font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                      Switching Razorpay From Test Mode to Live Payments
                    </h2>
                    <p className="text-sm text-[#5A5268] dark:text-[#C7BDD9] mt-1">
                      One verified Razorpay account unlocks Google Pay, PhonePe, Paytm, Cards, and
                      NetBanking inside checkout.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="bg-[#FBF9FD] dark:bg-[#221C32] border border-[#E5DEF0] dark:border-[#32294A] rounded-xl p-4 space-y-1.5">
                      <p className="font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                        1. Complete Razorpay KYC
                      </p>
                      <p className="text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                        Sign up at razorpay.com with your Indian bank account and PAN, then enable
                        UPI, Cards, and NetBanking in the dashboard.
                      </p>
                    </div>
                    <div className="bg-[#FBF9FD] dark:bg-[#221C32] border border-[#E5DEF0] dark:border-[#32294A] rounded-xl p-4 space-y-1.5">
                      <p className="font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                        2. Configure Environment Secrets
                      </p>
                      <p className="text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                        Add <code className="font-mono">RAZORPAY_KEY_ID</code> and{' '}
                        <code className="font-mono">RAZORPAY_KEY_SECRET</code> to your server
                        environment (never in client code or zip files).
                      </p>
                    </div>
                    <div className="bg-[#FBF9FD] dark:bg-[#221C32] border border-[#E5DEF0] dark:border-[#32294A] rounded-xl p-4 space-y-1.5">
                      <p className="font-semibold text-[#211B2E] dark:text-[#F6F2FD]">
                        3. Automatic Live Verification
                      </p>
                      <p className="text-[#5A5268] dark:text-[#C7BDD9] leading-relaxed">
                        Checkout switches automatically to live Razorpay orders with server-side
                        HMAC-SHA256 signature verification.
                      </p>
                    </div>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
