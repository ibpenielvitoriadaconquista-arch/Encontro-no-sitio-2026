import { json, methodNotAllowed, requireUser, requireAdmin, db } from "../lib/shared.mjs";

export async function POST(request) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  try {
    const auth = await requireUser(request);
    if (auth.error) return auth.error;
    if (!(await requireAdmin(auth.user))) return json({ error: "Acesso restrito a administracao." }, 403);
    const result = await db("rpc/sitio_run_draw", { method: "POST", body: {} });
    return json({ success: true, participants_drawn: result });
  } catch (error) {

    return json({ error: "Nao foi possivel realizar o sorteio. Verifique se ele ja foi realizado e se ha pelo menos 15 pagamentos confirmados." }, 409);
  }
};
