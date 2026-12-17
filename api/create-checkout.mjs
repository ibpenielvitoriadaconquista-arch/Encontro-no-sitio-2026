import { matchesEnvironment, checkoutURL, mpToken } from "../lib/mercado.mjs";
import { json, methodNotAllowed, requiredEnv, requireUser, ensureParticipant, db, SITE_PRICE, SITE_PRICE_CENTS } from "../lib/shared.mjs";

export async function POST(request) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  try {
    const auth = await requireUser(request);
    if (auth.error) return auth.error;
    const participant = await ensureParticipant(auth.user);
    if (participant?.payment_status === "paid") return json({ error: "Sua inscricao ja esta confirmada." }, 409);

    requiredEnv("MERCADOPAGO_WEBHOOK_SECRET");
    const accessToken = mpToken();
    // Reutiliza um checkout ainda aberto para evitar ordens duplicadas.
    if (participant?.mp_order_id) {
      const previous = await db("sitio_payments", {
        query: `?mp_order_id=eq.${encodeURIComponent(participant.mp_order_id)}&select=mp_order_id,status,checkout_url&limit=1`,
      });
      if (previous?.[0]?.status === "created" && previous[0]?.checkout_url) {
        if (!matchesEnvironment(participant.mp_order_id)) return json({error:"Cobrança de outro ambiente."},409);
        return json({ checkout_url: checkoutURL(previous[0].checkout_url) });
      }
    }

    if (participant.mp_order_id && participant.payment_status === "pending")
      return json({error:"Pagamento em análise. Aguarde a confirmação."},409);
    const origin = new URL(process.env.SITE_URL || ("https://" + requiredEnv("VERCEL_URL"))).origin;
    const orderPayload = {
      type: "online",
      processing_mode: "manual",
      capture_mode: "automatic_async",
      total_amount: SITE_PRICE,
      external_reference: auth.user.id,
      description: "Encontro no Sitio - 24/12/2026",
      payer: { email: auth.user.email },
      items: [{ title: "Encontro no Sitio - 24/12/2026", quantity: 1, unit_price: SITE_PRICE }],
      config: { online: {
        success_url: `${origin}/?checkout=returned`,
        pending_url: `${origin}/?checkout=returned`,
        failure_url: `${origin}/?checkout=returned`,
      } },
    };
    const mpResponse = await fetch("https://api.mercadopago.com/v1/orders", {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        "x-idempotency-key": participant.mp_order_id || auth.user.id,
      },
      body: JSON.stringify(orderPayload),
    });
    const order = await mpResponse.json();
    if (!mpResponse.ok || !matchesEnvironment(order.id) || order.currency !== "BRL" || !order.checkout_url) {

      return json({ error: "O Mercado Pago nao conseguiu gerar o pagamento. Tente novamente." }, 502);
    }

    const url = await db("rpc/sitio_attach_order", {
      method:"POST", body:{p_user:auth.user.id,p_order:order.id,p_url:checkoutURL(order.checkout_url)}
    });
    if (!url) return json({error:"Atualize a situação do seu pagamento."},409);
    return json({checkout_url:checkoutURL(url)});
  } catch (error) {

    const missingConfig = /Configuracao ausente/.test(error.message);
    return json({ error: missingConfig ? "Pagamento ainda nao configurado pelo administrador." : "Nao foi possivel iniciar o pagamento." }, missingConfig ? 503 : 500);
  }
};
