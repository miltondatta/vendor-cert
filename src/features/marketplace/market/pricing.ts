/* Marketplace pricing (M3 checkout rules), kept free of UI code so the purchase workflow can use it without loading the marketplace screens. */
import { PRODUCTS } from '@/data/domain/marketplace';

export type Coupon = { code: string; pct: number } | null;
export type Quote = { subtotal: number; discount: number; tax: number; total: number; taxNote: string };
export function quoteFor(lines: { productId: string; qty: number }[], coupon: Coupon, country: string | null): Quote {
  const items = lines.map((l) => ({ p: PRODUCTS.find((x) => x.id === l.productId)!, q: l.qty }));
  const subtotal = items.reduce((a, i) => a + i.p.price * i.q, 0);
  const discount = coupon ? Math.round(items.filter((i) => i.p.couponEligible).reduce((a, i) => a + i.p.price * i.q, 0) * coupon.pct) / 100 : 0;
  const rate = country === 'gb' || country === 'fr' || country === 'es' ? 0.2 : country === 'bd' ? 0.15 : country === 'ae' ? 0.05 : 0;
  const tax = Math.round((subtotal - discount) * rate * 100) / 100;
  return { subtotal, discount, tax, total: Math.round((subtotal - discount + tax) * 100) / 100, taxNote: country ? (rate ? `${Math.round(rate * 100)}% digital services tax` : 'No tax applies') : 'Calculated after billing country' };
}
