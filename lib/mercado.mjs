import {requiredEnv} from './shared.mjs';

export function matchesEnvironment(id) {
  if (!/^ORD[A-Z0-9]{10,60}$/.test(id)) return false;
  return id.startsWith('ORDTST') === (process.env.VERCEL_ENV !== 'production');
}

export function checkoutURL(value) {
  const u = new URL(value);
  if (u.origin !== 'https://www.mercadopago.com.br' || !u.pathname.startsWith('/checkout/'))
    throw Error('Checkout inválido');
  return u.href;
}

export function mpToken() {
  const token = requiredEnv('MERCADOPAGO_ACCESS_TOKEN');
  if (process.env.VERCEL_ENV !== 'production' && !token.startsWith('TEST-'))
    throw Error('Configuracao ausente: teste');
  return token;
}

export function state(order) {
  if (order.type !== 'online' || (order.currency ?? order.currency_id) !== 'BRL'
      || !/^80(?:\.0{1,2})?$/.test(String(order.total_amount))) return null;
  if (['refunded','charged_back','partially_refunded'].includes(order.status)
    || Number(order.total_refunded_amount)>0 || /refund|chargeback|charged_back/.test(order.status_detail))
    return 'refunded';
  if (order.status === 'processed')
    return order.status_detail === 'accredited' && /^80(?:\.0{1,2})?$/.test(String(order.total_paid_amount)) ? 'paid' : null;
  if (['canceled','cancelled','expired','failed'].includes(order.status)) return 'failed';
  return order.status === 'created' ? 'created' : 'pending';
}
