import { json, methodNotAllowed, requireUser, ensureParticipant, requireAdmin, db } from "../lib/shared.mjs";

export async function GET(request) {
  if (request.method !== "GET") return methodNotAllowed("GET");
  try {
    const auth = await requireUser(request);
    if (auth.error) return auth.error;
    const participant = await ensureParticipant(auth.user);
    if (!participant) return json({ error: "Nao foi possivel carregar sua inscricao." }, 500);
    const isAdmin = await requireAdmin(auth.user);
    const drawn = participant.payment_status === "paid" && Boolean((await db("sitio_draws",{
      query:"?select=giver_user_id&giver_user_id=eq."+auth.user.id+"&limit=1"
    })).length);
    const schedule = participant.payment_status === "paid" ? [
      ["08h30","Chegada"],["09h","Café da manhã"],["10h","Piscina"],
      ["12h30","Churrasco"],["16h","Café da tarde"],["20h","Amigo oculto"]
    ] : [];
    return json({ participant, is_admin: isAdmin, drawn, schedule, preview:process.env.VERCEL_ENV!=="production" });
  } catch (error) {

    return json({ error: "Nao foi possivel consultar sua inscricao. Verifique a configuracao do servidor." }, 500);
  }
};
