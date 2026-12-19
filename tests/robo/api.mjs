// ROBÔ — chamadas diretas à API com a sessão de um usuário (login no next-auth sem abrir tela).
import { SENHA_DEMO } from "./perfis.mjs";

/** Contexto de requisições já com a sessão de `email` (o login é o mesmo do formulário: e-mail e senha). */
export async function entrarNaApi(request, base, email, senha = SENHA_DEMO) {
  const r = await request.newContext({ baseURL: base });
  const { csrfToken } = await (await r.get("/api/auth/csrf")).json();
  const resp = await r.post("/api/auth/callback/credentials", { form: { csrfToken, email, senha, callbackUrl: `${base}/dashboard` }, maxRedirects: 0 });
  const destino = resp.headers().location ?? "";
  if (/error=/.test(destino)) throw new Error(`login recusado para ${email}: ${destino}`);
  return r;
}

/** Portal: o login é uma server action, então entra pela tela; devolve o contexto do navegador (com o cookie). */
export async function entrarNoPortal(browser, base, email) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route("**/*", (route) => (/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(route.request().url()) ? route.continue() : route.abort()));
  const page = await ctx.newPage();
  await page.goto(`${base}/portal/login`, { waitUntil: "domcontentloaded" });
  await page.fill("input[type=email]", email);
  await page.fill("input[type=password]", SENHA_DEMO);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30_000 });
  return { ctx, page, req: ctx.request };
}

/** Uma chamada que nunca segue redirecionamento. `corpo` é o texto; `json` quando der para ler. */
export async function chamar(r, metodo, url, data) {
  const op = { method: metodo, maxRedirects: 0, failOnStatusCode: false, timeout: 60_000 };
  if (data !== undefined) op.data = data;
  else if (!["GET", "DELETE", "HEAD"].includes(metodo)) op.data = {};
  try {
    const resp = await r.fetch(url, op);
    let bytes = Buffer.alloc(0);
    try { bytes = await resp.body(); } catch {}
    const corpo = bytes.toString("utf8");
    let json = null;
    try { json = JSON.parse(corpo); } catch {}
    return { status: resp.status(), corpo, bytes, json, local: resp.headers().location ?? "", headers: resp.headers() };
  } catch (e) {
    return { status: 0, corpo: String(e.message).slice(0, 200), json: null, local: "", headers: {} };
  }
}
