// Prints e medidas das janelas e gavetas no padrão do Conta Azul (dados fictícios da demonstração).
// Uso: NODE_PATH=/opt/node22/lib/node_modules node docs/janelas/janelas-prints.mjs <prefixo> <larguras> <casos> [pasta]
//   ex.: node docs/janelas/janelas-prints.mjs depois 1366,1440,1920,2508,390 todas docs/janelas/prints
// Mede: a largura do painel, o título e o rodapé fora da rolagem, o Cancelar à esquerda da ação, o fundo travado e a
// pergunta do Esc com algo digitado.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const [prefixo = "depois", larg = "1440", lista = "todas", pasta = "docs/janelas/prints"] = process.argv.slice(2);
const larguras = larg.split(",").map(Number);
const URL_BASE = process.env.URL_BASE ?? "http://localhost:3300";
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };
mkdirSync(pasta, { recursive: true });

/** Abre o menu ⋮ da 1ª conta a receber que tem o item (em aberto, na demonstração) e escolhe o item */
const doMenu = (item) => async (p) => {
  const menus = p.locator('[data-acao="menu"]:visible');
  for (let i = 0; i < Math.min(await menus.count(), 10); i++) {
    await menus.nth(i).click();
    const opcao = p.getByRole("menuitem", { name: item, exact: true });
    if (await opcao.count()) { await opcao.click(); return; }
    await p.keyboard.press("Escape");
  }
  throw new Error(`sem o item ${item}`);
};

const CASOS = {
  // Janela com formulário (data e valor): o rodapé preso, Cancelar à esquerda
  "janela-renegociar": { rota: "/financeiro/contas-receber", abrir: doMenu("Renegociar") },
  // A pergunta ao sair com algo digitado (Esc)
  "janela-pergunta": { rota: "/financeiro/contas-receber", abrir: async (p) => {
    await doMenu("Renegociar")(p);
    await p.waitForSelector('[role="dialog"] input[type="number"]', { timeout: 60_000 });
    const campo = p.locator('[role="dialog"] input[type="number"]').first();
    await campo.click(); await campo.type("15");
    await p.keyboard.press("Escape");
    await p.waitForSelector("[data-confirmacao]", { timeout: 10_000 }).catch(() => {}); // antes: o Esc fechava sem perguntar
  } },
  // Gaveta com o rodapé da prop
  "gaveta-checklist": { rota: "/configuracoes/checklists-veiculo", abrir: async (p) => { await p.click("[data-novo-modelo]"); } },
  // Janela pequena (a lista de atalhos, pelo "?")
  "janela-atalhos": { rota: "/inicio", abrir: async (p) => { await p.keyboard.type("?"); } },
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
  const nomes = lista === "todas" ? Object.keys(CASOS) : lista.split(",");
  for (const nome of nomes) {
    const c = CASOS[nome];
    for (const w of larguras) {
      const ctx = await browser.newContext({ storageState: sessao, viewport: { width: w, height: w > 1900 ? 1150 : w > 500 ? 900 : 844 }, deviceScaleFactor: Number(process.env.ESCALA) || 1 });
      const p = await ctx.newPage();
      try {
        await p.goto(`${URL_BASE}${c.rota}`, { waitUntil: "load", timeout: 240_000 });
        await p.waitForTimeout(2500);
        await c.abrir(p);
        await p.waitForSelector('[role="dialog"]', { timeout: 60_000 }).catch((e) => { if (nome !== "janela-pergunta") throw e; });
        await p.waitForTimeout(1200);
        const m = await p.evaluate(() => {
          const r = (el) => el?.getBoundingClientRect();
          const dialogos = [...document.querySelectorAll('[data-modal], [data-gaveta]')];
          const raiz = dialogos[dialogos.length - 1];
          const painel = raiz?.matches("[data-gaveta]") ? raiz.querySelector('[role="dialog"]') : raiz?.querySelector("[data-painel-modal]") ?? [...document.querySelectorAll('[role="dialog"]')].pop();
          const rodape = document.querySelector("[data-confirmacao] [data-rodape-janela]") ?? painel?.querySelector("[data-rodape-janela]");
          const cancelar = rodape?.querySelector("[data-cancelar-janela]");
          const botoes = rodape ? [...rodape.querySelectorAll("button, a[href]")] : [];
          const acao = botoes.filter((b) => !b.closest("[data-cancelar-janela]")).pop();
          const main = document.getElementById("conteudo-scroll");
          return {
            tamanho: raiz?.getAttribute("data-tamanho-janela"),
            painel: Math.round(r(painel)?.width ?? 0),
            rodapeColado: rodape && painel ? Math.round(r(painel).bottom - r(rodape).bottom) : null,
            cancelarEsq: cancelar && acao ? Math.round(r(cancelar).left) < Math.round(r(acao).left) : null,
            fundoTravado: main ? getComputedStyle(main).overflowY === "hidden" : null,
            pergunta: !!document.querySelector("[data-confirmacao]"),
            foco: document.activeElement?.tagName + (document.activeElement?.getAttribute("type") ? `[${document.activeElement.getAttribute("type")}]` : ""),
          };
        });
        const arq = `${pasta}/${prefixo}-${nome}-${w}.png`;
        await p.screenshot({ path: arq });
        console.log(arq.split("/").pop(), JSON.stringify(m));
      } catch (e) { console.error(nome, w, String(e).slice(0, 200)); }
      await ctx.close();
    }
  }
} finally { await browser.close(); }
