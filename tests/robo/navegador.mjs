// ROBÔ DE VARREDURA — o navegador: telas (1440 e 390), rede do lado do navegador e entrada de cada perfil.
// Do navegador, nada sai para fora de localhost: imagens de fora (mapas, avatares) recebem um PNG de 1 pixel e o resto é
// abortado. Na fase de exploração (cliques), toda requisição que ESCREVE (método diferente de GET/HEAD, o que inclui as
// server actions do Next) também é abortada: o robô vê que o botão "fez uma requisição", mas nada é gravado, enviado,
// emitido nem pago. Só a fase de cadastro (formularios.mjs) libera a escrita, e só no registro que o próprio robô cria.
import { hostLocal } from "./seguranca.mjs";
import { SCRIPT_INICIO } from "./checagens.mjs";

export const TELAS = {
  "1440": { viewport: { width: 1440, height: 900 } },
  "390": { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
};

const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

/** Escrita que passa mesmo na exploração: o registro de erros do next-auth (não grava nada do sistema). */
const ESCRITA_LIVRE = /^\/api\/(portal-)?auth\/_log$/;

/**
 * Cria o contexto de uma tela. `controle.escrita` decide, a cada requisição, se a escrita passa ("livre") ou é abortada
 * ("bloqueada"); `aoAbortar` avisa o monitor da aba (para não contar o erro que o próprio robô causou).
 */
export async function novoContexto(browser, { tela, storageState, base, controle }) {
  const ctx = await browser.newContext({
    ...TELAS[tela],
    storageState,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    serviceWorkers: "block", // o PWA não guarda nada entre as telas do robô
    acceptDownloads: true,
  });
  await ctx.addInitScript(SCRIPT_INICIO);
  await ctx.route("**/*", async (route) => {
    const req = route.request();
    let url;
    try { url = new URL(req.url()); } catch { return route.abort("blockedbyclient"); }
    if (url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    if (!hostLocal(url.hostname)) {
      controle.foraBloqueadas.add(url.hostname);
      if (req.resourceType() === "image") return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1PX });
      return route.abort("blockedbyclient");
    }
    const escreve = !["GET", "HEAD", "OPTIONS"].includes(req.method());
    if (escreve && controle.escrita === "bloqueada" && !ESCRITA_LIVRE.test(url.pathname)) {
      const acao = req.headers()["next-action"] ? `server action em ${url.pathname}` : `${req.method()} ${url.pathname}`;
      controle.aoAbortar?.(acao);
      return route.abort("blockedbyclient");
    }
    // internet lenta (cenário rede-lenta): cada pedido ao servidor espera antes de sair
    if (controle.rede?.atrasoMs) await new Promise((r) => setTimeout(r, controle.rede.atrasoMs));
    return route.continue();
  });
  return ctx;
}

/** Internet lenta: o atraso de cada pedido (no `controle.rede` do contexto) e a banda de um 3G fraco na aba. */
export const REDE_LENTA = { atrasoMs: 400, baixarKbps: 1500, subirKbps: 750 };

export async function aplicarRedeLenta(page, rede = REDE_LENTA) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false, latency: 0, downloadThroughput: (rede.baixarKbps * 1024) / 8, uploadThroughput: (rede.subirKbps * 1024) / 8,
  });
}

/** Os Set-Cookie com `Secure` de uma resposta: [{ name, value, path, expires, httpOnly, sameSite }]. */
export function cookiesSegurosDaResposta(headers) {
  const saida = [];
  for (const h of headers) {
    if (h.name.toLowerCase() !== "set-cookie") continue;
    for (const linha of h.value.split("\n")) {
      const [par, ...attrs] = linha.split(";").map((s) => s.trim());
      if (!attrs.some((a) => /^secure$/i.test(a))) continue;
      const i = par.indexOf("=");
      if (i <= 0) continue;
      const cookie = { name: par.slice(0, i), value: par.slice(i + 1), path: "/", expires: -1, httpOnly: false, sameSite: "Lax" };
      for (const a of attrs) {
        const [k, ...v] = a.split("="); const valor = v.join("=");
        if (/^path$/i.test(k)) cookie.path = valor || "/";
        else if (/^httponly$/i.test(k)) cookie.httpOnly = true;
        else if (/^samesite$/i.test(k)) cookie.sameSite = /^strict$/i.test(valor) ? "Strict" : /^none$/i.test(valor) ? "None" : "Lax";
        else if (/^max-age$/i.test(k)) cookie.expires = Math.floor(Date.now() / 1000) + Number(valor);
        else if (/^expires$/i.test(k) && cookie.expires === -1) { const t = Date.parse(valor); if (!Number.isNaN(t)) cookie.expires = Math.floor(t / 1000); }
      }
      if (cookie.value === "" || (cookie.expires !== -1 && cookie.expires * 1000 <= Date.now())) continue; // apagar, não gravar
      saida.push(cookie);
    }
  }
  return saida;
}

/**
 * O servidor do robô roda em produção (`next start`) e em http://localhost; o cookie da sessão do portal sai com `Secure`
 * (lib/portal/sessao-cookie-portal: sempre em produção). O Chromium aceita `Secure` em localhost, mas o WebKit o descarta,
 * e o portal "caía para o login" só no Safari. Em produção (https) isso não acontece, então aqui, e só em http://localhost,
 * o robô grava de volta, sem `Secure`, o cookie que o navegador recusou. Nada muda no Chromium (o cookie já está lá).
 */
async function devolverCookiesSeguros(ctx, base, seguros) {
  if (!seguros.length || !base.startsWith("http://")) return;
  const tem = new Set((await ctx.cookies(base)).map((c) => c.name));
  const ultimo = new Map(seguros.map((c) => [c.name, c]));
  const faltam = [...ultimo.values()].filter((c) => !tem.has(c.name));
  if (!faltam.length) return;
  const { hostname } = new URL(base);
  await ctx.addCookies(faltam.map((c) => ({ ...c, domain: hostname, secure: false })));
}

/** Entra com o perfil e devolve o storageState (a sessão é reaproveitada nas duas telas: um login só por perfil). */
export async function entrar(browser, base, perfil, senha) {
  const controle = { escrita: "livre", foraBloqueadas: new Set() };
  const ctx = await novoContexto(browser, { tela: "1440", base, controle });
  const page = await ctx.newPage();
  const seguros = [];
  page.on("response", (r) => { r.headersArray().then((hs) => seguros.push(...cookiesSegurosDaResposta(hs))).catch(() => {}); });
  try {
    // "load", e não "domcontentloaded": no WebKit a hidratação do React chega depois e APAGA o que o robô já tinha
    // digitado (o login do técnico dava "E-mail inválido"). Mesmo assim, confere o campo antes de enviar.
    await page.goto(base + perfil.login, { waitUntil: "load" });
    const email = page.locator("input[type=email]").first();
    const campoSenha = page.locator("input[type=password]").first();
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      await email.fill(perfil.email);
      await campoSenha.fill(senha);
      await page.waitForTimeout(300);
      if ((await email.inputValue()) === perfil.email && (await campoSenha.inputValue()) === senha) break;
    }
    await page.locator("button[type=submit]").first().click();
    await page.waitForURL((u) => !/\/login$/.test(u.pathname), { timeout: 45_000 });
    await page.waitForLoadState("load").catch(() => {});
    await devolverCookiesSeguros(ctx, base, seguros);
    return { storageState: await ctx.storageState(), destino: new URL(page.url()).pathname };
  } finally {
    await ctx.close();
  }
}
