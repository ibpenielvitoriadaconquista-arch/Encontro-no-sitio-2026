const PUBLIC_CONFIG = {
  SUPABASE_URL: "https://bdfohdqucosgykdhwdwj.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_Q1ovE0pRNw6sr30jy4_DIA_hF6iQbMO",
};

const env = (name) => {
  if (typeof process !== "undefined" && process.env?.[name]) return process.env[name];
  return PUBLIC_CONFIG[name];
};

export const SITE_PRICE_CENTS = 8000;
export const SITE_PRICE = "80.00";
export const EVENT_DATE = "2026-12-24";

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "x-content-type-options": "nosniff",
    },
  });
}

export function requiredEnv(name) {
  const value = env(name);
  if (!value) throw new Error(`Configuracao ausente no servidor: ${name}`);
  return value;
}

export async function requireUser(request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return { error: json({ error: "Sessao ausente. Entre novamente." }, 401) };

  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const publishableKey = requiredEnv("SUPABASE_PUBLISHABLE_KEY");
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publishableKey, authorization: `Bearer ${token}` },
  });
  if (!response.ok) return { error: json({ error: "Sessao invalida ou expirada." }, 401) };
  const user = await response.json();
  if (!user?.id || !user?.email || !user.email_confirmed_at) return { error: json({ error: "Conta nao identificada." }, 401) };
  return { user };
}

export async function db(tableOrPath, { method = "GET", body, prefer, query = "" } = {}) {
  const supabaseUrl = requiredEnv("SUPABASE_URL");
  const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  const path = process.env.VERCEL_ENV === "production" || tableOrPath === "sitio_admins"
    ? tableOrPath : tableOrPath.replace("sitio_", "sitio_preview_");
  const headers = {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    "content-type": "application/json",
  };
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}${query}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Falha ao acessar dados do encontro (${response.status})`);
  }
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

export async function ensureParticipant(user) {
  const rows = await db("sitio_participants", {
    query: `?user_id=eq.${encodeURIComponent(user.id)}&select=user_id,full_name,phone,payment_status,amount_cents,currency,mp_order_id,paid_at,created_at&limit=1`,
  });
  if (rows?.length) return rows[0];

  const metadata = user.user_metadata || {};
  const fullName = String(metadata.full_name || metadata.name || user.email.split("@")[0]).trim().slice(0, 120);
  const phone = String(metadata.phone || "").trim().slice(0, 30) || null;
  const created = await db("sitio_participants", {
    method: "POST",
    prefer: "resolution=ignore-duplicates,return=representation",
    body: [{ user_id: user.id, full_name: fullName.length >= 2 ? fullName : "Participante", phone, payment_status: "pending", amount_cents: SITE_PRICE_CENTS, currency: "BRL" }],
  });
  return created?.[0] || (await db("sitio_participants",{query:"?user_id=eq."+user.id}))[0];
}

export async function requireAdmin(user) {
  const rows = await db("sitio_admins", {
    query: `?user_id=eq.${encodeURIComponent(user.id)}&select=user_id&limit=1`,
  });
  return Boolean(rows?.length);
}

export function methodNotAllowed(allowed) {
  return json({ error: `Metodo nao permitido. Use ${allowed}.` }, 405);
}
