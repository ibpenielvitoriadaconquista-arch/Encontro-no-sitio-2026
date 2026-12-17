import { state, matchesEnvironment, mpToken } from "../lib/mercado.mjs";
import { createHmac, timingSafeEqual } from "node:crypto";
import { json, requiredEnv, db, SITE_PRICE_CENTS } from "../lib/shared.mjs";

function validSignature(signature, requestId, dataId, secret) {
  if (!signature || !requestId || !dataId) return false;
  const parts = Object.fromEntries(signature.split(",").map((part) => {
    const index = part.indexOf("=");
    return index > -1 ? [part.slice(0, index).trim(), part.slice(index + 1).trim()] : ["", ""];
  }));
  if (!/^(?:\d{10}|\d{13})$/.test(parts.ts) || !/^[a-f0-9]{64}$/i.test(parts.v1)) return false;
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${parts.ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(parts.v1, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request) {
  if (request.method !== "POST") return json({ error: "Metodo nao permitido" }, 405);
  try {
    const body = await request.json();
    const url = new URL(request.url);
    const dataId = url.searchParams.get("data.id")?.toUpperCase();
    if (!dataId || !matchesEnvironment(dataId) || body?.type !== 'order'
        || body.data?.id?.toUpperCase() !== dataId) return json({error:"Evento inválido"},400);
    const requestId = request.headers.get("x-request-id");
    const signature = request.headers.get("x-signature");
    const secret = requiredEnv("MERCADOPAGO_WEBHOOK_SECRET");
    if (!validSignature(signature, requestId, dataId, secret)) return json({ error: "Assinatura invalida" }, 401);

    const accessToken = mpToken();
    const orderResponse = await fetch(`https://api.mercadopago.com/v1/orders/${encodeURIComponent(dataId)}`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (!orderResponse.ok) return json({ error: "Nao foi possivel confirmar a order" }, 502);
    const order = await orderResponse.json();
    if (order.id !== dataId || !order.external_reference) return json({ignored:true});
    const status = state(order);
    if (!status) return json({ignored:true});
    const [payment] = await db("sitio_payments", {
      query: `?mp_order_id=eq.${dataId}&select=user_id&limit=1`
    });
    if (!payment || payment.user_id !== order.external_reference) return json({ignored:true});
    // Dedupe using signed fields and authoritative state, never a caller-provided body id.
    const changed = await db("rpc/sitio_apply_order", {method:"POST",body:{
      p_user:payment.user_id,p_order:dataId,p_event:[dataId,requestId,status].join(":"),
      p_state:status,p_raw:[order.status,order.status_detail].join(":")
    }});
    return json({received:true,changed});
  } catch {
    return json({error:"Falha ao processar notificação."},500);
  }
};
