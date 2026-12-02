import React from 'react';
import { CartDrawer, type CartDrawerProps } from './CartDrawer';

type CheckoutPageProps = Omit<CartDrawerProps, 'open' | 'fullPage'>;

export function CheckoutPage(props: CheckoutPageProps) {
  return <CartDrawer {...props} open fullPage />;
}
