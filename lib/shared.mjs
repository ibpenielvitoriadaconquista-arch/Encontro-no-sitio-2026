const PUBLIC_CONFIG = {
  SUPABASE_URL: "https://bdfohdqucosgykdhwdwj.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_Q1ovE0pRNw6sr30jy4_DIA_hF6iQbMO",
};

const env = (name) => {
  if (typeof process !== "undefined" && process.env?.[name]) return process.env[name];
  return PUBLIC_CONFIG[name];
};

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
