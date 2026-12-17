const { createClient } = window.supabase;

const supabase = createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey:"sitio-2026", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
const $ = (id) => document.getElementById(id);
let currentSession = null;
let currentParticipant = null;

function message(text, success = false) {
  const box = $("auth-message");
  box.textContent = text || "";
  box.className = `message${success ? " success" : ""}`;
}
function setBusy(form, busy) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = busy;
  button.dataset.originalText ||= button.textContent;
  button.textContent = busy ? "Aguarde..." : button.dataset.originalText;
}
function showTab(which) {
  const signup = which === "signup";
  $("tab-login").classList.toggle("active", !signup);
  $("tab-signup").classList.toggle("active", signup);
  $("login-form").classList.toggle("hidden", signup);
  $("signup-form").classList.toggle("hidden", !signup);
  message("");
}
async function api(name, method = "GET", body = {}) {
  if (!currentSession?.access_token) throw new Error("Sua sessao expirou. Entre novamente.");
  const owner = currentSession.user.id;
  const response = await fetch(`/api/${name}`, {
    method,
    headers: { authorization: `Bearer ${currentSession.access_token}`, ...(method !== "GET" ? { "content-type": "application/json" } : {}) },
    ...(method !== "GET" ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (owner !== currentSession?.user.id) throw Error("Conta alterada.");
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir esta acao.");
  return data;
}
function hideAuthShowPortal() {
  $("entry").classList.add("hidden");
  $("portal").classList.remove("hidden");
}
function resetPortal() {
  $("admin-panel").classList.add("hidden");
  $("participant-content").classList.add("hidden");
  $("friend-name").textContent = "";
  $("friend-name").classList.add("hidden");
  $("friend-button").disabled = true;
  $("draw-button").disabled = true;
  $("participants-table").replaceChildren();
  $("admin-stats").replaceChildren();
  $("schedule").replaceChildren();
  $("receipt-message").textContent = "Confira o recebimento antes de liberar cada inscrição.";
  $("payment-title").textContent = "Consultando inscrição…";
  $("payment-description").textContent = "";
}
function showAuth() {
  resetPortal();
  $("login-form").reset();
  $("signup-form").reset();
  $("entry").classList.remove("hidden");
  $("portal").classList.add("hidden");
}
function setPaymentStatus({participant,drawn,schedule,preview}) {
  $("preview").classList.toggle("hidden",!preview);
  $("friend-name").textContent = "";
  $("friend-name").classList.add("hidden");
  $("friend-button").disabled = !drawn;
  $("friend-description").textContent = drawn ? "Só você pode ver o seu resultado." : "A organização poderá sortear os nomes a partir de 15 pagamentos confirmados. Participam os inscritos pagos no momento do sorteio.";
  $("schedule").replaceChildren();
  for (const [time,title] of schedule) {
    const item = document.createElement("div");
    item.className = "schedule-item";
    item.innerHTML = "<time></time><strong></strong>";
    item.firstChild.textContent = time;
    item.lastChild.textContent = title;
    $("schedule").append(item);
  }
  const paid = participant.payment_status === "paid";
  currentParticipant = participant;
  $("payment-card").classList.toggle("is-paid", paid);
  $("status-icon").textContent = paid ? "✓" : "◷";
  $("payment-title").textContent = paid ? "Presença confirmada!" : ({failed:"Pagamento não concluído",refunded:"Pagamento estornado"}[participant.payment_status] || "Pagamento pendente");
  $("payment-description").textContent = paid
    ? "Seu pagamento foi confirmado. Sua área do participante está liberada."
    : "Combine o pagamento de R$ 80,00 com a organização. Se já pagou, aguarde a conferência e atualize o status.";

  $("refresh-status").textContent = paid ? "Atualizar inscrição" : "Já paguei · atualizar status";
  $("locked-content").classList.toggle("hidden", paid);
  $("participant-content").classList.toggle("hidden", !paid);
}
async function loadPortal(session) {
  currentSession = session;
  resetPortal();
  hideAuthShowPortal();
  $("participant-name").textContent = "...";
  try {
    const data = await api("participant-status");
    const p = data.participant;
    $("participant-name").textContent = (p.full_name || "participante").split(" ")[0];
    setPaymentStatus(data);
    $("admin-panel").classList.toggle("hidden", !data.is_admin);
    if (data.is_admin) await loadAdmin();
  } catch (error) {
    if(session.user.id !== currentSession?.user.id) return;
    message(error.message);
    $("payment-title").textContent = "Não foi possível carregar sua inscricao";
    $("payment-description").textContent = error.message;
  }
}
async function loadAdmin() {
  const data = await api("admin-dashboard");
  const t = data.totals;
  $("admin-stats").innerHTML = [
    ["Inscrições", t.total],
    ["Pagamentos confirmados", t.paid],
    ["Total confirmado", (t.confirmed_cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })],
  ].map(([label, value]) => `<div class="stat-box"><span>${label}</span><strong>${value}</strong></div>`).join("");
  $("participants-table").replaceChildren();
  for (const p of data.participants) {
    const tr = document.createElement("tr");
    const cells = [p.full_name, p.phone || "—", p.payment_status === "paid" ? "Confirmado" : p.payment_status === "refunded" ? "Estornado" : p.payment_status === "failed" ? "Falhou" : "Pendente", p.payment_status === "paid" ? "R$ 80,00" : "—"];
    cells.forEach((value, index) => {
      const td = document.createElement("td");
      if (index === 2) {
        const pill = document.createElement("span");
        pill.className = `status-pill${p.payment_status === "paid" ? " paid" : ""}`;
        pill.textContent = value;
        td.append(pill);
      } else td.textContent = value;
      tr.append(td);
    });
    const contact = document.createElement("small");
    contact.textContent = p.email;
    tr.cells[0].append(contact);
    const receipt = tr.cells[3];
    if (p.payment_status === "pending" || p.payment_status === "failed") {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "primary-button compact";
      button.textContent = "Confirmar R$ 80 e liberar";
      button.onclick = async () => {
        const after = data.draw_done ? " O sorteio já ocorreu e esta pessoa ficará fora dele." : "";
        if (!confirm("Você já recebeu R$ 80,00 de " + p.full_name + " (" + p.email + ")? Confirmar libera a inscrição." + after)) return;
        button.disabled = true;
        try {
          await api("confirm-payment","POST",{participant_id:p.user_id});
        } catch (error) {
          $("receipt-message").textContent = error.message;
          button.disabled = false;
          return;
        }
        const note = "Recebimento confirmado. Acesso liberado para " + p.full_name + ".";
        try {
          if (p.user_id === currentSession?.user.id) await loadPortal(currentSession);
          else await loadAdmin();
          $("receipt-message").textContent = note;
        } catch {
          $("receipt-message").textContent = note + " Atualize a lista.";
        }
      };
      receipt.replaceChildren(button);
    } else if (p.paid_at) {
      const date = document.createElement("small");
      date.textContent = (p.manual ? "Manual · " : "") + new Date(p.paid_at).toLocaleString("pt-BR",{timeZone:"America/Bahia"});
      receipt.append(date);
    }
    $("participants-table").append(tr);
  }
  $("draw-button").disabled = t.paid < 15 || data.draw_done;
  $("draw-button").textContent = data.draw_done ? "Sorteio já realizado" : t.paid < 15 ? "Sorteio · "+ t.paid + " de 15 confirmações" : "Realizar amigo oculto";
  $("draw-button").title = data.draw_done ? "O sorteio só pode ser realizado uma vez." : t.paid < 15 ? `Aguardando ${15 - t.paid} pagamento(s) confirmado(s).` : "O sorteio pode ser realizado.";
}

$("tab-login").addEventListener("click", () => showTab("login"));
$("tab-signup").addEventListener("click", () => showTab("signup"));

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; setBusy(form, true); message("");
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email: $("login-email").value.trim(), password: $("login-password").value });
    if (error) throw error;
    if(!currentSession) await loadPortal(data.session);
  } catch (error) { message(error.message || "Não foi possível entrar."); }
  finally { setBusy(form, false); }
});

$("signup-form").addEventListener("submit", async (event) => {
  event.preventDefault(); const form = event.currentTarget; setBusy(form, true); message("");
  const fullName = $("signup-name").value.trim();
  const email = $("signup-email").value.trim();
  const phone = $("signup-phone").value.trim();
  const password = $("signup-password").value;
  try {
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + "/", data: { full_name: fullName, phone } } });
    if (error) throw error;
    if (data.session) {
      if(!currentSession) await loadPortal(data.session);
    } else {
      showTab("login");
      message("Cadastro iniciado! Confirme seu e-mail e depois entre para continuar com o pagamento.", true);
      $("login-email").value = email;
    }
  } catch (error) { message(error.message || "Não foi possível criar sua conta."); }
  finally { setBusy(form, false); }
});

$("forgot-password").addEventListener("click", async () => {
  const email = $("login-email").value.trim();
  if (!email) return message("Digite seu e-mail para receber o link de redefinição.");
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/` });
    if (error) throw error;
    message("Se o e-mail estiver cadastrado, você receberá as instruções para redefinir a senha.", true);
  } catch (error) { message(error.message); }
});

$("refresh-status").addEventListener("click", async () => {
  try { const data = await api("participant-status"); setPaymentStatus(data); }
  catch (error) { $("payment-description").textContent = error.message; }
});
$("logout-button").addEventListener("click", async () => {
  currentSession = null; currentParticipant = null; showAuth(); showTab("login"); await supabase.auth.signOut({scope:"local"});
});
$("friend-button").addEventListener("click", async () => {
  const button = $("friend-button"); button.disabled = true;
  try {
    const data = await api("my-friend");
    if (data.drawn) {
      $("friend-name").textContent = data.friend_name;
      $("friend-name").classList.remove("hidden");
      $("friend-description").textContent = "Você tirou";
    } else {
      $("friend-name").classList.add("hidden");
      $("friend-description").textContent = data.message || "O sorteio ainda não foi realizado.";
    }
  } catch (error) { $("friend-description").textContent = error.message; }
  finally { button.disabled = false; }
});
$("admin-refresh").addEventListener("click", async () => {
  const button = $("admin-refresh"); button.disabled = true;
  try { await loadAdmin(); } catch (error) { alert(error.message); }
  finally { button.disabled = false; }
});
$("draw-button").addEventListener("click", async () => {
  if (!confirm("Sortear agora? Só participam as pessoas já confirmadas. Quem pagar depois ficará fora. O sorteio não poderá ser repetido.")) return;
  const button = $("draw-button"); button.disabled = true;
  try {
    const result = await api("run-draw", "POST");
    alert(`Sorteio realizado para ${result.participants_drawn} participantes.`);
    await loadPortal(currentSession);
  } catch (error) { alert(error.message); button.disabled = false; }
});

let recovering = new URLSearchParams(location.hash.slice(1)).get("type") === "recovery";
function recoveryMode(active) {
  recovering = active;
  $("tabs").classList.toggle("hidden",active);
  $("recovery").classList.toggle("hidden",!active);
  $("login-form").classList.toggle("hidden",active);
  $("signup-form").classList.add("hidden");
}
$("recovery").onsubmit = async event => {
  event.preventDefault();
  const {error} = await supabase.auth.updateUser({password:$("new-password").value});
  if(error) return message(error.message);
  $("recovery").reset();
  recoveryMode(false);
  await loadPortal(currentSession);
};
supabase.auth.onAuthStateChange((event, session) => {
  if (!session) {
    currentSession = null;
    recoveryMode(false);
    return showAuth();
  }
  if (event === "PASSWORD_RECOVERY" || recovering) {
    currentSession = session;
    showAuth();
    return recoveryMode(true);
  }
  if (currentSession?.user.id === session.user.id) currentSession = session;
  else loadPortal(session);
});
