/* Corporate purchases (Workflow 4): each corporate order also becomes a platform transaction (customer type
   Corporate), so Platform Admin finance and the selling Academy's finance see the sale. Card orders are captured;
   invoice orders stay "Pending" until paid. The corporate order keeps the transaction id as its payment reference. */
import type { Txn } from '@/data/domain/platformFinance';
import type { COrder, OrgInfo } from '@/data/domain/corporate';
import { buildTransaction, recordTransactions } from './transactions';
import { logWorkflow } from './events';

export function corporateSale(o: Pick<COrder, 'productId' | 'qty' | 'unit' | 'tax' | 'status' | 'method' | 'at'>, org: OrgInfo): Txn | null {
  const card = o.status === 'Paid';
  return buildTransaction(
    { productId: o.productId, qty: o.qty, unit: o.unit, discount: 0, tax: o.tax },
    { customer: { name: org.name, email: org.email, type: 'Corporate', country: org.country, billing: `${org.legal} · ${org.address}` }, method: card ? 'Card' : 'Corporate invoice', captured: card, at: o.at },
  );
}

export async function recordCorporatePurchase(orders: COrder[], sales: (Txn | null)[]) {
  logWorkflow('corporate-purchase', `corporate order${orders.length > 1 ? 's' : ''} ${orders.map((o) => o.id).join(', ')} placed (${orders.reduce((a, o) => a + o.qty, 0)} entitlement units)`, orders.map((o) => o.id));
  return recordTransactions(sales.filter((t): t is Txn => !!t), `corporate order ${orders.map((o) => o.id).join(', ')}`);
}
