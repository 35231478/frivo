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
    return route.continue();
  });
  return ctx;
}

/** Entra com o perfil e devolve o storageState (a sessão é reaproveitada nas duas telas: um login só por perfil). */
export async function entrar(browser, base, perfil, senha) {
  const controle = { escrita: "livre", foraBloqueadas: new Set() };
  const ctx = await novoContexto(browser, { tela: "1440", base, controle });
  const page = await ctx.newPage();
  try {
    await page.goto(base + perfil.login, { waitUntil: "domcontentloaded" });
    await page.locator("input[type=email]").first().fill(perfil.email);
    await page.locator("input[type=password]").first().fill(senha);
    await page.locator("button[type=submit]").first().click();
    await page.waitForURL((u) => !/\/login$/.test(u.pathname), { timeout: 45_000 });
    await page.waitForLoadState("load").catch(() => {});
    return { storageState: await ctx.storageState(), destino: new URL(page.url()).pathname };
  } finally {
    await ctx.close();
  }
}
