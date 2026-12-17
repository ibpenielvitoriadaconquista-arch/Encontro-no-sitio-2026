import { json, methodNotAllowed, requireUser, requireAdmin, db } from "../lib/shared.mjs";

export async function GET(request) {
  if (request.method !== "GET") return methodNotAllowed("GET");
  try {
    const auth = await requireUser(request);
    if (auth.error) return auth.error;
    if (!(await requireAdmin(auth.user))) return json({ error: "Acesso restrito a administracao." }, 403);
    const participants = [];
    for (;;) {
      const batch = await db("sitio_participants", {
        query: "?select=full_name,phone,payment_status,amount_cents,created_at,paid_at&order=created_at.asc,user_id.asc&limit=250&offset="+participants.length,
      });
      participants.push(...batch);
      if (batch.length < 250) break;
    }
    const drawRows = await db("sitio_draws", { query: "?select=giver_user_id&limit=1" });
    const drawDone = Boolean(drawRows?.length);
    const paid = participants.filter((p) => p.payment_status === "paid").length;
    return json({ participants, draw_done: drawDone, totals: {
      total: participants.length,
      paid,
      pending: participants.filter((p) => p.payment_status === "pending").length,
      confirmed_cents: paid * 8000,
    } });
  } catch (error) {

    return json({ error: "Nao foi possivel carregar o painel administrativo." }, 500);
  }
};
