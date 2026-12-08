// Ambiente dos testes de ponta a ponta (Playwright) — ver tests/e2e/README.md.
// Rodam à parte (`npm run e2e`), contra o sistema local com o banco de demonstração; o CI não roda.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3300";
export const SENHA_DEMO = process.env.E2E_SENHA ?? "demo-prints-polar";
export const ADMIN_DEMO = process.env.E2E_ADMIN ?? "marina@polarclima.exemplo";

/** Nunca contra produção: só banco e servidor locais. */
export function exigirLocal() {
  const url = process.env.DATABASE_URL ?? "";
  let host = "";
  try { host = new URL(url).hostname; } catch { /* sem URL: os testes só de tela não usam o banco */ }
  if (url && !["localhost", "127.0.0.1"].includes(host)) throw new Error("E2E: DATABASE_URL não é local. Estes testes só rodam no banco de demonstração local.");
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("E2E: E2E_BASE_URL precisa ser local (http://localhost:porta).");
}

/** O Playwright do projeto ou o instalado na máquina (E2E_PLAYWRIGHT_DIR aponta a pasta node_modules dele). */
export async function carregarPlaywright() {
  const require = createRequire(import.meta.url);
  const caminhos = [process.cwd(), process.env.E2E_PLAYWRIGHT_DIR, "/opt/node-tools/node_modules"].filter(Boolean);
  for (const p of caminhos) {
    try {
      const mod = await import(pathToFileURL(require.resolve("playwright", { paths: [p] })).href);
      return mod.chromium ? mod : mod.default; // pacote CommonJS: os nomes vêm no default
    } catch { /* tenta o próximo */ }
  }
  return null;
}

/** Motivo para pular o arquivo inteiro (sem Playwright, sem servidor), ou null. */
export async function motivoParaPular() {
  if (!(await carregarPlaywright())) return "Playwright não encontrado (instale ou defina E2E_PLAYWRIGHT_DIR)";
  try { await fetch(BASE + "/login", { signal: AbortSignal.timeout(5000) }); } catch { return `servidor fora do ar em ${BASE}`; }
  return null;
}

const TELAS = {
  desktop: { viewport: { width: 1366, height: 768 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
};

/** Abre o navegador na tela pedida; com e-mail, entra pelo /login. */
export async function abrir({ tela = "desktop", email, senha = SENHA_DEMO } = {}) {
  exigirLocal();
  const { chromium } = await carregarPlaywright();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...TELAS[tela], locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const page = await ctx.newPage();
  const erros = [];
  page.on("pageerror", (e) => erros.push(String(e.message)));
  if (email) {
    await page.goto(BASE + "/login");
    await page.locator("input[type=email]").first().fill(email);
    await page.locator("input[type=password]").first().fill(senha);
    await page.locator("button[type=submit]").first().click();
    await page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30_000 });
  }
  return { browser, ctx, page, erros, fechar: () => browser.close() };
}

/** Prisma do projeto, para achar os dados da demonstração e arrumar o que o teste criou. */
export async function prisma() {
  exigirLocal();
  const { PrismaClient } = await import("@prisma/client");
  return new PrismaClient();
}
