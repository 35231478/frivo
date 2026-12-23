// Prints da auditoria de padrão Conta Azul (docs/financeiro/auditoria-padrao-ca.md), na empresa de demonstração.
// Só contra um servidor local (o banco é o da demonstração, nunca a produção). Entra uma vez e reaproveita a sessão.
//
//   node docs/financeiro/auditoria-prints.mjs <prefixo> <larguras> <tela>[,<tela>...] [pasta]
//   ex.: node docs/financeiro/auditoria-prints.mjs antes 1440,390 receber,pagar
//        node docs/financeiro/auditoria-prints.mjs olhar 1440 todas /tmp/auditoria   (escala 1, para conferir)
//
// E2E_BASE_URL (padrão http://localhost:3300), E2E_ADMIN e E2E_SENHA (a gestora da demonstração).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const exigir = createRequire(import.meta.url);
const { chromium } = exigir(process.env.E2E_PLAYWRIGHT_DIR ? join(process.env.E2E_PLAYWRIGHT_DIR, "playwright") : "playwright");

const URL_BASE = process.env.E2E_BASE_URL ?? "http://localhost:3300";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(URL_BASE)) throw new Error("Só contra um servidor local.");
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };

const [prefixo = "depois", largurasTxt = "1440,390", lista = "todas", pastaArg] = process.argv.slice(2);
const PASTA = pastaArg ?? join(dirname(fileURLToPath(import.meta.url)), "prints", "auditoria");
mkdirSync(PASTA, { recursive: true });
const larguras = largurasTxt.split(",").map(Number);
// Para conferir (pasta fora do repositório) basta escala 1; o print do PR vai em escala 2
const escala = pastaArg ? 1 : 2;

const clicar = (sel) => async (page) => { await page.locator(sel).filter({ visible: true }).first().click(); await page.waitForTimeout(800); };
/** Espera o "Carregando..." de uma janela sumir (o servidor local compila a rota na primeira vez) */
const semCarregando = async (page) => {
  await page.waitForTimeout(500);
  await page.waitForFunction(() => !document.body.innerText.includes("Carregando..."), null, { timeout: 120_000 }).catch(() => {});
  await page.waitForTimeout(800);
};

/** Cada tela: a rota e o que fazer antes do print (opcional) */
const TELAS = {
  inicio: { rota: "/financeiro" },
  receber: { rota: "/financeiro/contas-receber" },
  pagar: { rota: "/financeiro/contas-pagar" },
  extrato: { rota: "/financeiro/extrato" },
  fluxo: { rota: "/financeiro/fluxo-caixa" },
  competencia: { rota: "/financeiro/competencia" },
  contas: { rota: "/financeiro/contas-financeiras" },
  categorias: { rota: "/financeiro/categorias" },
  centros: { rota: "/financeiro/centros-custo" },
  notas: { rota: "/financeiro/notas-fiscais" },
  orcamentos: { rota: "/orcamentos" },
  contratos: { rota: "/contratos" },
  clientes: { rota: "/clientes" },
  produtos: { rota: "/configuracoes/produtos" },
  estoque: { rota: "/estoque" },
  relatorios: { rota: "/financeiro/relatorios" },
  conta: { rota: "/financeiro/contas-financeiras/demo-cb-inter" },
  "configurar-conciliacao": { rota: "/financeiro/contas-financeiras", antes: clicar("[data-configurar-conciliacao]") },
  transferencia: { rota: "/financeiro/extrato", antes: async (page) => { await clicar('[data-nova="menu"]')(page); await clicar('[data-item="nova-transferencia"]')(page); } },
  "despesa-detalhe": { rota: "/financeiro/contas-pagar", antes: async (page) => { await clicar("tbody tr td:nth-child(4)")(page); await semCarregando(page); } },
  "nova-receita": { rota: "/financeiro/contas-receber/nova" },
  "nova-despesa": { rota: "/financeiro/contas-pagar/nova" },
  "receber-detalhe": { rota: "/financeiro/contas-receber?conta=cmxi7930u03p07dwpl0iyzd9q", antes: async (page) => { await page.waitForSelector("[data-painel-detalhe]", { timeout: 120_000 }); await page.waitForTimeout(2500); } },
  // Largura do conteúdo (22/12): as telas principais do operacional, além do financeiro
  painel: { rota: "/dashboard" },
  "os-nova": { rota: "/ordens/nova" },
  "cliente-novo": { rota: "/clientes/novo" },
  "equipamento-novo": { rota: "/equipamentos/novo" },
  "colaborador-novo": { rota: "/colaboradores/novo" },
  "contrato-novo": { rota: "/contratos/novo" },
  "pmoc-novo": { rota: "/pmoc/novo" },
  "veiculo-novo": { rota: "/veiculos/novo" },
  "pedido-novo": { rota: "/compras/pedidos/novo" },
  "orcamento-novo": { rota: "/orcamentos/novo" },
  "orcamento-editar": { rota: "/orcamentos/cmxi792q803fg7dwppp34jk6r/editar" },
  configuracoes: { rota: "/configuracoes" },
  "config-numeracao": { rota: "/configuracoes/numeracao" },
  perfil: { rota: "/perfil" },
  anotacoes: { rota: "/anotacoes" },
  retornos: { rota: "/retornos" },
  cumprimento: { rota: "/ordens/cumprimento" },
  "custo-encargos": { rota: "/financeiro/custo-pessoal/encargos" },
  "importar-receber": { rota: "/financeiro/contas-receber/importar" },
  // Tela cheia (22/12): criar, editar e detalhe do financeiro como no Conta Azul
  "despesa-editar": { rota: "/financeiro/contas-pagar/cmxi7930c03oo7dwpm2nvcmhc/editar" },
  "fatura-nova": { rota: "/financeiro/faturas/nova" },
  "despesa-detalhe": { rota: "/financeiro/contas-pagar?conta=cmxi7930c03oo7dwpm2nvcmhc", antes: async (page) => { await page.waitForSelector("[data-painel-detalhe]", { timeout: 120_000 }); await page.waitForTimeout(2500); } },
  "conta-editar": { rota: "/financeiro/contas-financeiras/cmxi792ry03h07dwpzrv0fgds/editar" },
  "receber-acoes": { rota: "/financeiro/contas-receber", antes: clicar('tbody [data-acao="menu"]') },
  "pagar-acoes": { rota: "/financeiro/contas-pagar", antes: clicar('tbody [data-acao="menu"]') },
  "extrato-acoes": { rota: "/financeiro/extrato", antes: clicar('tbody [data-acao="menu"]') },
  "competencia-acoes": { rota: "/financeiro/competencia", antes: clicar('tbody [data-acao="menu"]') },
};

const browser = await chromium.launch();
try {
  const entrada = await browser.newContext();
  const p0 = await entrada.newPage();
  await p0.goto(`${URL_BASE}/login`, { waitUntil: "load", timeout: 240_000 });
  await p0.fill('input[type="email"]', QUEM.email);
  await p0.fill('input[type="password"]', QUEM.senha);
  await Promise.all([p0.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 240_000 }), p0.click('button[type="submit"]')]);
  const sessao = await entrada.storageState();
  await entrada.close();

  const nomes = lista === "todas" ? Object.keys(TELAS) : lista.split(",").filter(Boolean);
  for (const nome of nomes) {
    const t = TELAS[nome];
    if (!t) { console.error(`tela desconhecida: ${nome}`); continue; }
    for (const w of larguras) {
      const ctx = await browser.newContext({ storageState: sessao, viewport: { width: w, height: w > 1900 ? 1150 : w > 500 ? 900 : 844 }, deviceScaleFactor: Number(process.env.ESCALA) || escala });
      const page = await ctx.newPage();
      try {
        await page.goto(`${URL_BASE}${t.rota}`, { waitUntil: "load", timeout: 240_000 });
        await page.waitForFunction(() => !document.body.innerText.includes("Carregando") && !document.querySelector(".animate-pulse"), null, { timeout: 60_000 }).catch(() => {});
        // O mouse começa no canto (0,0) e abriria a barra lateral por cima da tela
        await page.mouse.move(Math.round(w / 2), 300);
        await page.waitForTimeout(2500);
        if (t.antes) await t.antes(page).catch((e) => console.error(`${nome}: ${e.message.split("\n")[0]}`));
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }).catch(() => {});
        const arquivo = join(PASTA, `${prefixo}-${nome}-${w}.png`);
        await page.screenshot({ path: arquivo, fullPage: false });
        // A largura que o conteúdo ocupa (a raiz da tela, dentro do <main>), para a tabela do PR
        const larg = await page.evaluate(() => {
          // A caixa mais larga do conteúdo (cartão, seção ou formulário) dentro do <main>, sem o cabeçalho
          const main = document.querySelector("main") ?? document.body;
          let max = 0;
          for (const el of main.querySelectorAll("form, section, [class*='card'], [data-tabela], table, h1")) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && el.closest("header, nav, aside, [role='dialog']") === null) max = Math.max(max, r.width);
          }
          return Math.round(max);
        }).catch(() => 0);
        // Do topo da janela ao primeiro campo do formulário (fora do cabeçalho, do menu e da busca)
        const campo = await page.evaluate(() => {
          const els = [...document.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, [role=combobox]")];
          const tops = els.filter((el) => !el.closest("header:not([data-tela-cheia-barra]), nav, aside") && el.getClientRects().length)
            .map((el) => el.getBoundingClientRect().top).filter((t) => t > 0);
          return tops.length ? Math.round(Math.min(...tops)) : 0;
        }).catch(() => 0);
        // Do topo ao 1º cartão do conteúdo (as telas sem campo, como a conta financeira)
        const bloco = await page.evaluate(() => {
          // O detalhe do lançamento (painel por cima da lista): o 1º bloco do miolo dele
          const miolo = document.querySelector("[data-miolo-detalhe] > *");
          if (miolo) return Math.round(miolo.getBoundingClientRect().top);
          const els = [...document.querySelectorAll('section, .card-padded, [class*="rounded-card"]')];
          const tops = els.filter((el) => !el.closest("header, nav, aside, [role=menu]") && el.getClientRects().length)
            .map((el) => el.getBoundingClientRect().top).filter((t) => t > 0);
          return tops.length ? Math.round(Math.min(...tops)) : 0;
        }).catch(() => 0);
        console.log(`${arquivo} conteudo=${larg} campo=${campo} bloco=${bloco}`);
      } catch (e) {
        console.error(`${nome} ${w}: ${e.message.split("\n")[0]}`);
      } finally {
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
