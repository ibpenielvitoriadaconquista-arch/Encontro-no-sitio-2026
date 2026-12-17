import { json, methodNotAllowed, requireUser, ensureParticipant, db } from "../lib/shared.mjs";

export async function GET(request) {
  if (request.method !== "GET") return methodNotAllowed("GET");
  try {
    const auth = await requireUser(request);
    if (auth.error) return auth.error;
    const participant = await ensureParticipant(auth.user);
    if (participant.payment_status !== "paid") return json({ error: "O amigo oculto sera liberado depois da confirmacao do pagamento." }, 403);
    const pairs = await db("sitio_draws", {
      query: `?giver_user_id=eq.${encodeURIComponent(auth.user.id)}&select=receiver_user_id&limit=1`,
    });
    if (!pairs?.length) return json({ drawn: false, message: "O sorteio ainda nao foi realizado." });
    const receiverRows = await db("sitio_participants", {
      query: `?user_id=eq.${encodeURIComponent(pairs[0].receiver_user_id)}&select=full_name&limit=1`,
    });
    if (!receiverRows?.length) return json({ error: "Nao foi possivel carregar o resultado." }, 500);
    return json({ drawn: true, friend_name: receiverRows[0].full_name });
  } catch (error) {

    return json({ error: "Nao foi possivel consultar seu amigo oculto." }, 500);
  }
};
