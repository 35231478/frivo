// ROBÔ DO APP DO GESTOR — os fluxos que gravam, no celular (docs/varredura/app-gestor-mapa.md).
//
// Usa o sistema como o gestor no iPhone (WebKit, 390x844, toque) e no Android (Chromium, 360x800), gravando de verdade na
// base local de QA. Nenhum serviço de fora: o servidor do robô bloqueia a rede (e-mail, WhatsApp, PlugNotas, bancos).
// Cada fluxo devolve { fluxo, ok, detalhe, achados }. O que o robô cria leva a marca "Robô gestor <código>".
//
//   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/frivo_qa node tests/robo/app-gestor-fluxos.mjs [--fluxos entrar,duplo-toque] [--sem-servidor]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { TELAS, novoContexto, entrar } from "./navegador.mjs";
import { monitorar } from "./checagens.mjs";
import { subirServidor } from "./servidor.mjs";
import { ROBO_MINIMO, exigirEnderecoDeTeste } from "./seguranca.mjs";
import { SENHA_DEMO } from "./perfis.mjs";
import { exercitarCadastro, preencherCampos, clicarSalvar, sucesso, naLista, cnpjValido, cpfValido } from "./formularios.mjs";
import { lerLayoutCelular, lerJanela } from "./app-gestor-checagens.mjs";

/** Os achados da janela aberta (lerJanela devolve { titulo, achados }; sem janela, nenhum) */
async function achadosDaJanela(page) {
  const r = await page.evaluate(lerJanela, AREA).catch(() => null);
  return r?.achados ?? [];
}
import { PERFIS_GESTOR } from "./app-gestor.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULO || "playwright");
const arg = (nome, padrao) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : padrao; };
const SAIDA = path.join(RAIZ, arg("saida", "tests/robo/saida/app-gestor"));
const ADMIN = PERFIS_GESTOR[0];
const AREA = { topo: 47, baixo: 34 };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

TELAS.iphone ??= { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
TELAS.android ??= { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };

/** Abre um contexto de celular com a sessão do perfil; a escrita fica liberada (só localhost). */
async function celular(browser, base, sessao, tela = "iphone") {
  const controle = { escrita: "livre", foraBloqueadas: new Set() };
  const ctx = await novoContexto(browser, { tela, storageState: sessao, base, controle });
  const page = await ctx.newPage();
  const monitor = monitorar(page, base);
  controle.aoAbortar = (d) => monitor.marcarAborto(d);
  return { ctx, page, monitor, controle };
}

async function abrir(page, base, rota) {
  await page.goto(base + rota, { waitUntil: "load", timeout: 60_000 });
  await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
  await page.waitForTimeout(500);
}

const marcaNova = () => `Robô gestor ${Date.now().toString(36).slice(-6)}`;

/** Preenche o cadastro de cliente (o mais simples dos cadastros com nome e documento). */
async function preencherCliente(page, marca) {
  const semente = Number.parseInt(marca.split(" ").pop(), 36) % 99999999;
  await page.evaluate(preencherCampos, { marca, cpf: cpfValido(semente), cnpj: cnpjValido(semente), soInvalidos: false });
  // o documento tem máscara: digitado de verdade (o preenchimento genérico não passa pela máscara)
  const doc = page.locator("main input[name=cpfCnpj]").first();
  if (await doc.count()) { await doc.fill(""); await doc.pressSequentially(cnpjValido(semente), { delay: 10 }); }
  await page.waitForTimeout(300);
}

async function contarNaLista(page, base, rotaLista, marca) {
  await naLista(page, base, rotaLista, marca);
  return page.getByText(marca, { exact: false }).count();
}

/** O botão de salvar visível (o mesmo critério do robô de cadastros). */
function botaoSalvar(page) {
  return page.getByRole("button", { name: /^(salvar|criar|cadastrar|adicionar|registrar|gravar)\b/i }).or(page.locator("button[type=submit]")).locator("visible=true").first();
}

/**
 * Ação do menu de três pontos de uma linha da lista, até o fim: abre o menu da 1ª linha que tem o item, toca o item,
 * confere a janela (rola até o fim, botão à vista) e toca o botão de confirmar. Devolve o texto do aviso e o da linha.
 */
async function acaoDaLinha(page, { gatilho, item, confirmar, antes }) {
  const gatilhos = page.locator(`main [aria-label^="${gatilho}"]:visible`);
  const total = await gatilhos.count();
  for (let i = 0; i < Math.min(total, 8); i++) {
    await gatilhos.nth(i).tap();
    await page.waitForTimeout(500);
    const it = page.getByRole("menuitem", { name: item }).locator("visible=true").first();
    if (!(await it.count()) || (await it.getAttribute("aria-disabled")) === "true" || (await it.isDisabled().catch(() => false))) {
      await page.keyboard.press("Escape"); await page.waitForTimeout(300); continue;
    }
    await it.tap();
    await page.waitForTimeout(1500);
    const janela = await page.evaluate(lerJanela, AREA).catch(() => []);
    if (antes) await antes(page);
    const botao = page.locator("[role=dialog]:visible").last().getByRole("button", { name: confirmar }).locator("visible=true").last();
    if (!(await botao.count())) return { ok: false, detalhe: `"${item}" abriu, mas o botão ${confirmar} não está à vista`, janela };
    await botao.tap();
    await page.waitForTimeout(3000);
    const aviso = (await page.locator("[data-sonner-toast], [role=alert]").allInnerTexts()).join(" ").replace(/\s+/g, " ").trim();
    const erros = await page.locator("[role=dialog]:visible [data-erro], [role=dialog]:visible [aria-invalid=true]").count();
    const recusou = /^(informe|escolha|preencha|o valor)/i.test(aviso);
    return { ok: erros === 0 && !recusou, detalhe: `linha ${i + 1}: aviso "${aviso.slice(0, 120) || "nenhum"}"${erros ? `; ${erros} campo(s) com erro` : ""}`, janela };
  }
  return { ok: false, detalhe: `nenhuma das ${total} primeiras linhas tem "${item}" ativo` };
}


/** A conta (pagamento ou recebimento) é obrigatória ao informar a baixa: escolhe a primeira da lista, se nada vier escolhido */
async function escolherConta(pg) {
  const jan = pg.locator("[role=dialog]:visible").last();
  const vazio = jan.getByText(/escolha a conta/i).first();
  if (!(await vazio.count())) return;
  await vazio.tap().catch(() => {});
  await pg.waitForTimeout(600);
  await pg.getByRole("option").locator("visible=true").first().tap().catch(() => {});
  await pg.waitForTimeout(400);
}

const FLUXOS = {
  async entrar({ base, browsers }) {
    // entrar pelo formulário no iPhone e sair pelo botão do cabeçalho
    const ctx = await browsers.iphone.newContext({ ...TELAS.iphone, locale: "pt-BR", serviceWorkers: "block" });
    const page = await ctx.newPage();
    const achados = [];
    try {
      await page.goto(base + "/login", { waitUntil: "load" });
      await page.waitForTimeout(1200);
      achados.push(...(await page.evaluate(lerLayoutCelular, { ...AREA, fase: "topo" })).filter((a) => a.tipo !== "toque-pequeno"));
      const { storageState, destino } = await entrar(browsers.iphone, base, { login: "/login", email: ADMIN.email }, SENHA_DEMO);
      await ctx.addCookies(storageState.cookies);
      await abrir(page, base, destino);
      const sair = page.getByRole("button", { name: /^sair$/i }).locator("visible=true").first();
      if (!(await sair.count())) return { ok: false, detalhe: "sem botão Sair visível no celular", achados };
      await sair.tap();
      await page.waitForTimeout(800);
      const confirmar = page.locator("[role=alertdialog], [role=dialog]").getByRole("button", { name: /^sair/i });
      if (await confirmar.count()) await confirmar.first().tap();
      await page.waitForURL((u) => /\/login/.test(u.pathname), { timeout: 15_000 }).catch(() => {});
      const saiu = /\/login/.test(new URL(page.url()).pathname);
      return { ok: saiu, detalhe: saiu ? `entrou em ${destino} e saiu para o login` : `depois do Sair ficou em ${new URL(page.url()).pathname}`, achados };
    } finally { await ctx.close(); }
  },

  async "link-sem-sessao"({ base, browsers, sessoes }) {
    // abrir um link (notificação, WhatsApp) sem estar logado: entra e volta para o link
    const { page: pa, ctx: ca } = await celular(browsers.iphone, base, sessoes.admin);
    await abrir(pa, base, "/ordens");
    const href = await pa.locator("main a[href^='/ordens/']").first().getAttribute("href").catch(() => null);
    await ca.close();
    if (!href) return { ok: false, detalhe: "nenhuma OS na lista para abrir pelo link" };
    const ctx = await browsers.iphone.newContext({ ...TELAS.iphone, locale: "pt-BR", serviceWorkers: "block" });
    const page = await ctx.newPage();
    try {
      await page.goto(base + href, { waitUntil: "load" });
      const naTelaDeLogin = /\/login/.test(new URL(page.url()).pathname);
      const volta = new URL(page.url()).searchParams.get("callbackUrl") || "";
      await page.waitForTimeout(1500);
      await page.fill("input[type=email]", ADMIN.email);
      await page.fill("input[type=password]", SENHA_DEMO);
      await page.waitForTimeout(300);
      await page.locator("button[type=submit]").first().tap();
      await page.waitForURL((u) => !/\/login/.test(u.pathname), { timeout: 30_000 }).catch(() => {});
      const final = new URL(page.url()).pathname;
      return { ok: naTelaDeLogin && final === href, detalhe: `link ${href} → login (${naTelaDeLogin ? "sim" : "não"}, volta=${volta || "-"}) → depois de entrar: ${final}` };
    } finally { await ctx.close(); }
  },

  async cadastros({ base, browsers, sessoes, rotasNovas }) {
    // cada ".../novo" no iPhone: vazio barra, preenche, salva, aparece na lista, edita e exclui
    const { ctx, page, monitor, controle } = await celular(browsers.iphone, base, sessoes.admin);
    const resultados = [];
    try {
      for (const rota of rotasNovas) {
        const r = await exercitarCadastro(page, { base, rota, controle, monitor }).catch((e) => ({ rota, parou: `robô: ${e.message.slice(0, 120)}`, etapas: {}, achados: [] }));
        controle.escrita = "livre";
        resultados.push(r);
        process.stdout.write(`\r[cadastros] ${resultados.length}/${rotasNovas.length} ${rota.padEnd(50)}`);
      }
    } finally { await ctx.close(); process.stdout.write("\n"); }
    const completos = resultados.filter((r) => r.etapas.excluiu).length;
    return { ok: true, detalhe: `${completos} de ${resultados.length} cadastros completos no iPhone`, cadastros: resultados, achados: resultados.flatMap((r) => r.achados.map((a) => ({ ...a, rota: r.rota }))) };
  },

  async "duplo-toque"({ base, browsers, sessoes }) {
    // dois toques seguidos no Salvar não podem criar dois registros
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      const marca = marcaNova();
      await abrir(page, base, "/clientes/novo");
      await preencherCliente(page, marca);
      const b = botaoSalvar(page);
      await b.scrollIntoViewIfNeeded();
      await Promise.all([b.tap().catch(() => {}), esperar(60).then(() => b.tap({ force: true }).catch(() => {}))]);
      await page.waitForTimeout(4000);
      const n = await contarNaLista(page, base, "/clientes", marca);
      return { ok: n === 1, detalhe: `${n} registro(s) depois de dois toques no Salvar`, marca };
    } finally { await ctx.close(); }
  },

  async "rede-lenta"({ base, browsers, sessoes }) {
    // internet lenta: o Salvar demora 4 s; tocar de novo durante a espera não duplica, e a tela mostra que está salvando
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      const marca = marcaNova();
      await abrir(page, base, "/clientes/novo");
      await preencherCliente(page, marca);
      await page.route("**/*", async (route) => { if (route.request().method() !== "GET") await esperar(4000); return route.fallback(); });
      // o mesmo elemento antes e depois do toque: com "Salvando…" no rótulo o botão deixa de casar com /salvar/
      const b = await botaoSalvar(page).elementHandle();
      await b.tap().catch(() => {});
      await page.waitForTimeout(500);
      const desligado = await b.isDisabled().catch(() => false);
      const ocupado = (await b.getAttribute("aria-busy").catch(() => null)) === "true" || /salvando|aguarde/i.test(await b.innerText().catch(() => ""));
      await b.tap({ force: true, timeout: 1000 }).catch(() => {});
      await b.tap({ force: true, timeout: 1000 }).catch(() => {});
      await page.waitForTimeout(9000);
      await page.unroute("**/*");
      const n = await contarNaLista(page, base, "/clientes", marca);
      return { ok: n === 1 && (desligado || ocupado), detalhe: `${n} registro(s); botão ${desligado ? "desligado" : "ligado"} e ${ocupado ? "mostrando que salva" : "sem sinal de salvando"} durante a espera`, marca };
    } finally { await ctx.close(); }
  },

  async "rede-cai"({ base, browsers, sessoes }) {
    // a internet cai no meio do salvar: o que foi digitado continua na tela e aparece um aviso
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      const marca = marcaNova();
      await abrir(page, base, "/clientes/novo");
      await preencherCliente(page, marca);
      await page.route("**/*", (route) => (route.request().method() !== "GET" ? route.abort("internetdisconnected") : route.fallback()));
      await botaoSalvar(page).tap().catch(() => {});
      await page.waitForTimeout(2500);
      await page.unroute("**/*");
      const ficou = await page.evaluate((m) => [...document.querySelectorAll("input, textarea")].some((e) => e.value === m), marca);
      const aviso = (await page.locator("[data-sonner-toast], [role=alert], [role=status]").allInnerTexts()).join(" ").trim();
      return { ok: ficou && !!aviso, detalhe: `dados ${ficou ? "continuam na tela" : "SUMIRAM"}; aviso: ${aviso.slice(0, 120) || "nenhum"}` };
    } finally { await ctx.close(); }
  },

  async "sessao-vencida"({ base, browsers }) {
    // a sessão vence com o formulário preenchido: o salvar não pode fingir que salvou nem perder tudo em silêncio
    const sessao = (await entrar(browsers.iphone, base, { login: "/login", email: ADMIN.email }, SENHA_DEMO)).storageState;
    const { ctx, page } = await celular(browsers.iphone, base, sessao);
    try {
      const marca = marcaNova();
      await abrir(page, base, "/clientes/novo");
      await preencherCliente(page, marca);
      await ctx.clearCookies();
      await botaoSalvar(page).tap().catch(() => {});
      await page.waitForTimeout(3500);
      const rota = new URL(page.url()).pathname;
      const aviso = (await page.locator("[data-sonner-toast], [role=alert], [role=status]").allInnerTexts()).join(" ").trim();
      // "nada foi salvo" é o aviso certo; "salvo", "cadastrado" ou "criado" sem o "nada" é fingir que salvou
      const fingiuSalvar = !/nada foi salvo/i.test(aviso) && /salv[oa]|cadastrad[oa]|criad[oa]/i.test(aviso);
      // o certo: fica no formulário com o que foi digitado e avisa (ou, no mínimo, vai ao login avisando)
      const ficouComDados = rota === "/clientes/novo" && (await page.locator("main input").evaluateAll((es, m) => es.some((e) => e.value.includes(m)), marca));
      return {
        ok: !fingiuSalvar && !!aviso && (ficouComDados || /\/login/.test(rota)),
        detalhe: `depois do Salvar: ${rota}${ficouComDados ? " com o que foi digitado" : ""}; aviso: ${aviso.slice(0, 140) || "nenhum"}`,
      };
    } finally { await ctx.close(); }
  },

  async teclado({ base, browsers, sessoes }) {
    // teclado aberto (a tela encolhe ~330 px): o campo em foco e o botão de salvar não podem ficar cobertos
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    const achados = [];
    try {
      for (const rota of ["/clientes/novo", "/orcamentos/novo", "/financeiro/contas-pagar/nova", "/ordens/nova"]) {
        await abrir(page, base, rota).catch(() => {});
        if (new URL(page.url()).pathname !== rota) continue;
        await page.setViewportSize({ width: 390, height: 514 });
        const campos = page.locator("main input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([readonly]), main textarea").locator("visible=true");
        const n = await campos.count();
        for (const i of [0, Math.max(0, n - 1)]) {
          const c = campos.nth(i);
          await c.tap().catch(() => {});
          await page.waitForTimeout(400);
          const coberto = await c.evaluate((el) => {
            const r = el.getBoundingClientRect();
            if (r.bottom > window.innerHeight || r.top < 0) return "fora da tela visível";
            const x = r.left + Math.min(20, r.width / 2);
            const y = r.top + r.height / 2;
            const topo = document.elementFromPoint(x, y);
            return topo && !el.contains(topo) && !topo.contains(el) ? `coberto por ${topo.tagName.toLowerCase()}${topo.closest("nav") ? " (barra de baixo)" : ""}` : "";
          }).catch(() => "");
          if (coberto) achados.push({ tipo: "teclado-cobre-campo", nome: `${rota} campo ${i + 1}`, detalhe: coberto });
        }
        // o salvar alcançável rolando
        const b = botaoSalvar(page);
        if (await b.count()) {
          await b.scrollIntoViewIfNeeded().catch(() => {});
          const ok = await b.evaluate((el) => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= 0 && r.bottom <= window.innerHeight && (el === t || el.contains(t)); }).catch(() => false);
          if (!ok) achados.push({ tipo: "teclado-cobre-botao", nome: `${rota}: ${(await b.innerText().catch(() => "")).trim()}`, detalhe: "com o teclado aberto o botão não fica à vista nem rolando" });
        }
        await page.setViewportSize({ width: 390, height: 844 });
      }
      return { ok: !achados.length, detalhe: achados.length ? `${achados.length} problema(s)` : "campos e botões à vista com o teclado aberto", achados };
    } finally { await ctx.close(); }
  },

  async girar({ base, browsers, sessoes }) {
    // aparelho deitado (844x390): nada passa da borda
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    const achados = [];
    try {
      await page.setViewportSize({ width: 844, height: 390 });
      for (const rota of ["/inicio", "/ordens", "/calendario", "/clientes", "/financeiro", "/financeiro/contas-receber", "/financeiro/contas-pagar", "/orcamentos/novo"]) {
        await abrir(page, base, rota).catch(() => {});
        for (const a of await page.evaluate(lerLayoutCelular, { topo: 0, baixo: 21, fase: "topo" })) {
          if (["rolagem-lateral", "fora-da-tela", "valor-cortado", "titulo-cortado"].includes(a.tipo)) achados.push({ ...a, rota });
        }
      }
      return { ok: !achados.length, detalhe: achados.length ? `${achados.length} problema(s) deitado` : "telas principais cabem deitado", achados };
    } finally { await ctx.close(); }
  },

  async "voltar-android"({ base, browsers, sessoes }) {
    // o voltar do Android com uma janela aberta fecha a janela e fica na tela
    const { ctx, page } = await celular(browsers.android, base, sessoes.admin, "android");
    const casos = [];
    try {
      for (const [rota, nome] of [["/ordens", /^filtros$/i], ["/financeiro/contas-receber", /^mais filtros$/i], ["/clientes", /^filtros$/i]]) {
        // a tela anterior no histórico é o Início (como quem chegou pelo menu)
        await abrir(page, base, "/inicio").catch(() => {});
        await abrir(page, base, rota).catch(() => {});
        const b = page.getByRole("button", { name: nome }).locator("visible=true").first();
        if (!(await b.count())) { casos.push(`${rota}: sem ${nome}`); continue; }
        await b.tap().catch(() => {});
        await page.waitForTimeout(600);
        // camada aberta: janela, gaveta ou a lista do "Mais filtros" (um menu, sem role=dialog)
        const CAMADA = "[role=dialog]:visible, [data-menu-filtros]:visible";
        const abriu = await page.locator(CAMADA).count();
        await page.goBack().catch(() => {});
        await page.waitForTimeout(900);
        const ainda = await page.locator(CAMADA).count();
        const onde = new URL(page.url()).pathname;
        casos.push(`${rota}: janela ${abriu ? "abriu" : "não abriu"}; voltar → ${ainda ? "janela continua" : "janela fechou"}, tela ${onde === rota ? "a mesma" : onde}`);
      }
      // ruim: a camada ficou ou o voltar saiu da tela; e a camada que nem abriu não testa nada
      const ruins = casos.filter((c) => /janela abriu.*(continua|tela \/)|janela não abriu|: sem /.test(c));
      return { ok: !ruins.length, detalhe: casos.join(" | ") };
    } finally { await ctx.close(); }
  },

  async pdf({ base, browsers, sessoes }) {
    // o PDF do orçamento abre no iPhone (resposta application/pdf, na mesma aba ou em outra; sem tela de erro)
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/orcamentos");
      const href = await page.locator("main a[href^='/orcamentos/c']").first().getAttribute("href").catch(() => null);
      if (!href) return { ok: false, detalhe: "nenhum orçamento na lista" };
      await abrir(page, base, href);
      const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].filter((a) => /pdf|imprimir|impressao/i.test(a.href + a.innerText)).map((a) => ({ href: a.getAttribute("href"), alvo: a.target, nome: a.innerText.trim().slice(0, 30), download: a.hasAttribute("download") })));
      const respostas = [];
      for (const l of links.slice(0, 4)) {
        const r = await page.request.get(new URL(l.href, base).href).catch(() => null);
        respostas.push(`${l.nome || l.href}: ${r?.status()} ${r?.headers()["content-type"]?.split(";")[0] ?? "?"}${l.download ? " (download)" : ""}${l.alvo ? ` alvo=${l.alvo}` : ""}`);
      }
      return { ok: links.length > 0 && respostas.every((x) => / 200 /.test(x)), detalhe: respostas.join(" | ") || "nenhum link de PDF ou impressão na ficha do orçamento" };
    } finally { await ctx.close(); }
  },

  async "trocar-senha"({ base, browsers }) {
    // o usuário mínimo troca a senha no Meu perfil, entra com a nova e volta para a de demonstração
    const nova = "Robo-gestor-2026!";
    const trocar = async (de, para) => {
      const sessao = (await entrar(browsers.iphone, base, { login: "/login", email: ROBO_MINIMO.email }, de)).storageState;
      const { ctx, page } = await celular(browsers.iphone, base, sessao);
      try {
        await abrir(page, base, "/perfil?aba=seguranca");
        const abaSenha = page.getByRole("tab", { name: /senha|seguran/i }).first();
        if (await abaSenha.count()) { await abaSenha.tap(); await page.waitForTimeout(600); }
        const atual = page.getByLabel(/senha atual/i).first();
        if (!(await atual.count())) {
          const abrirSecao = page.getByRole("button", { name: /trocar senha|senha/i }).locator("visible=true").first();
          if (await abrirSecao.count()) { await abrirSecao.tap(); await page.waitForTimeout(500); }
        }
        await page.getByLabel(/senha atual/i).first().fill(de);
        await page.getByLabel(/^nova senha/i).first().fill(para);
        await page.getByLabel(/confirmar nova senha/i).first().fill(para);
        const b = page.getByRole("button", { name: /trocar senha|alterar senha|salvar senha/i }).locator("visible=true").first();
        await b.scrollIntoViewIfNeeded().catch(() => {});
        await b.tap();
        await page.waitForTimeout(2500);
        return (await page.locator("[data-sonner-toast], [role=status], [role=alert]").allInnerTexts()).join(" ");
      } finally { await ctx.close(); }
    };
    let aviso1 = "";
    let entrouComNova = false;
    let recusouFraca = "";
    try {
      aviso1 = await trocar(SENHA_DEMO, nova);
      entrouComNova = !!(await entrar(browsers.iphone, base, { login: "/login", email: ROBO_MINIMO.email }, nova).catch(() => null));
      // a regra da senha (letra e número) recusa voltar para a de demonstração, que não tem número: o aviso tem de aparecer
      if (entrouComNova) recusouFraca = await trocar(nova, SENHA_DEMO).catch(() => "");
    } finally {
      // devolve a senha de demonstração pelo seed do robô (só banco local de teste), para os outros fluxos e a varredura
      if (entrouComNova) execFileSync("npx", ["vite-node", "--config", "vitest.config.ts", "tests/robo/seed-robo.ts"], { cwd: RAIZ, stdio: "ignore", timeout: 180_000 });
    }
    const voltou = !!(await entrar(browsers.iphone, base, { login: "/login", email: ROBO_MINIMO.email }, SENHA_DEMO).catch(() => null));
    return {
      ok: entrouComNova && /número/i.test(recusouFraca) && voltou,
      detalhe: `aviso: ${aviso1.slice(0, 100) || "nenhum"}; entrou com a nova: ${entrouComNova ? "sim" : "não"}; senha sem número: ${recusouFraca.slice(0, 80) || "aceita"}; senha de demonstração devolvida: ${voltou ? "sim" : "não"}`,
    };
  },

  async "duas-etapas"({ base, browsers, sessoes }) {
    // ligar a verificação em duas etapas: abre, mostra o QR e o código, e cabe na tela (para antes de confirmar)
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/perfil?aba=seguranca");
      for (const aba of [/senha|seguran/i]) { const t = page.getByRole("tab", { name: aba }).first(); if (await t.count()) { await t.tap(); await page.waitForTimeout(600); } }
      const secao = page.getByText(/verificação em duas etapas/i).locator("visible=true").first();
      if (!(await secao.count())) return { ok: false, detalhe: "o Meu perfil não mostra a verificação em duas etapas" };
      await secao.scrollIntoViewIfNeeded();
      const ligar = page.getByRole("button", { name: /ligar|ativar|configurar/i }).locator("visible=true").first();
      if (!(await ligar.count())) return { ok: true, detalhe: "sem botão de ligar (já ligada ou só pelo administrador)" };
      await ligar.tap();
      await page.waitForTimeout(1200);
      // primeiro passo: confirmar a senha; depois aparece o QR (o robô para antes de digitar o código)
      const senha = page.locator("[role=dialog] input[type=password]:visible").first();
      if (await senha.count()) {
        await senha.fill(SENHA_DEMO);
        await page.locator("[role=dialog]").getByRole("button", { name: /continuar|avançar|próximo|confirmar/i }).first().tap().catch(() => {});
        await page.waitForTimeout(2000);
      }
      const janela = await page.evaluate(lerJanela, AREA);
      const qr = await page.locator("img[alt*=QR i], svg[aria-label*=QR i], canvas, img[src^='data:image']").count();
      await page.keyboard.press("Escape").catch(() => {});
      return { ok: qr > 0 && !(janela?.achados.length), detalhe: `QR ${qr ? "à vista" : "não apareceu"}${janela ? `; janela "${janela.titulo}"` : ""}`, achados: janela?.achados ?? [] };
    } finally { await ctx.close(); }
  },

  async receber({ base, browsers, sessoes }) {
    // financeiro no celular: informar recebimento pela linha da lista (Mais opções › Informar recebimento › Confirmar)
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/financeiro/contas-receber");
      // a conta de recebimento é obrigatória (pergunta 7): escolhe a primeira da lista, como no pagar
      const r = await acaoDaLinha(page, { gatilho: "Mais opções", item: /^informar recebimento/i, confirmar: /^confirmar/i, antes: escolherConta });
      return { ...r, achados: r.janela ?? [] };
    } finally { await ctx.close(); }
  },

  async pagar({ base, browsers, sessoes }) {
    // contas a pagar no Android: Ações da conta › Informar pagamento › Confirmar
    const { ctx, page } = await celular(browsers.android, base, sessoes.admin, "android");
    try {
      await abrir(page, base, "/financeiro/contas-pagar");
      const r = await acaoDaLinha(page, { gatilho: "Ações da conta", item: /^informar pagamento/i, confirmar: /^confirmar|^salvar|^informar/i, antes: escolherConta });
      return { ...r, achados: r.janela ?? [] };
    } finally { await ctx.close(); }
  },

  async reagendar({ base, browsers, sessoes }) {
    // operacional: abrir uma OS agendada › Editar atividade › nova data › Salvar; reabre e confere a data gravada
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/ordens?status=AGENDADA");
      const link = page.locator("main a[href^='/ordens/c']").first();
      const href = await link.getAttribute("href").catch(() => null);
      if (!href) return { ok: false, detalhe: "nenhuma OS agendada na lista" };
      await abrir(page, base, href);
      await page.locator('[aria-label="Editar atividade"]:visible').or(page.getByRole("button", { name: "Editar atividade" })).locator("visible=true").first().tap();
      await page.waitForTimeout(1500);
      const data = page.locator("input[placeholder='dd/mm/aaaa']:visible").first();
      if (!(await data.count())) return { ok: false, detalhe: `${href}: sem campo de data na atividade` };
      const nova = new Date(Date.now() + 86400000 * (20 + (Date.now() % 9)));
      const txt = `${String(nova.getDate()).padStart(2, "0")}/${String(nova.getMonth() + 1).padStart(2, "0")}/${nova.getFullYear()}`;
      await data.tap(); await data.fill(""); await data.pressSequentially(txt.replace(/\//g, ""), { delay: 15 });
      await page.keyboard.press("Tab").catch(() => {});
      const achados = (await page.evaluate(lerLayoutCelular, { ...AREA, fase: "editar-atividade" })).filter((a) => a.tipo !== "toque-pequeno");
      const salvar = page.getByRole("button", { name: /^salvar/i }).locator("visible=true").last();
      if (!(await salvar.count())) return { ok: false, detalhe: `${href}: Salvar não está à vista na atividade`, achados };
      await salvar.scrollIntoViewIfNeeded(); await salvar.tap();
      await page.waitForTimeout(3000);
      const aviso = (await page.locator("[data-sonner-toast], [role=alert]").allInnerTexts()).join(" ").replace(/\s+/g, " ").trim();
      await abrir(page, base, href);
      const gravou = (await page.locator("body").innerText()).includes(txt);
      return { ok: gravou, detalhe: `${href}: ${txt} ${gravou ? "gravada e à vista na OS" : "não aparece na OS reaberta"}; aviso "${aviso.slice(0, 100) || "nenhum"}"`, achados };
    } finally { await ctx.close(); }
  },

  async busca({ base, browsers, sessoes }) {
    // a lupa do topo no celular: abre o campo por cima do topo, acha um cliente e leva à ficha dele
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/inicio");
      await page.locator("[data-busca-global-lupa]").tap();
      await page.waitForTimeout(600);
      const campo = page.locator("input[type=search]:visible, input[placeholder*='esquisar']:visible").first();
      if (!(await campo.count())) return { ok: false, detalhe: "a lupa não abriu o campo" };
      await campo.fill("Clínica Vitta");
      await page.waitForTimeout(2000);
      const achados = (await page.evaluate(lerLayoutCelular, { ...AREA, fase: "busca" })).filter((a) => a.tipo !== "toque-pequeno");
      const item = page.getByRole("option", { name: /clínica vitta/i }).or(page.locator("a:visible", { hasText: /clínica vitta/i })).first();
      if (!(await item.count())) return { ok: false, detalhe: "nenhum resultado para Clínica Vitta", achados };
      await item.tap();
      await page.waitForTimeout(2500);
      const rota = new URL(page.url()).pathname;
      return { ok: rota !== "/inicio", detalhe: `resultado tocado → ${rota}`, achados };
    } finally { await ctx.close(); }
  },

  async sino({ base, browsers, sessoes }) {
    // o sino: abre a lista de alertas dentro da tela e o toque num alerta leva à tela dele
    const { ctx, page } = await celular(browsers.android, base, sessoes.admin, "android");
    try {
      await abrir(page, base, "/inicio");
      await page.locator("[data-botao-sino]").tap();
      await page.waitForTimeout(800);
      const menu = await achadosDaJanela(page);
      const caixa = await page.evaluate(() => {
        const b = document.querySelector("[data-botao-sino]");
        const lista = b?.parentElement?.querySelector("a[href]")?.closest("div[class*='absolute'], div[class*='fixed']") ?? null;
        if (!lista) return null;
        const r = lista.getBoundingClientRect();
        return { esquerda: Math.round(r.left), direita: Math.round(r.right), base: Math.round(r.bottom), largura: innerWidth, altura: innerHeight };
      });
      const link = page.locator("[data-botao-sino]").locator("xpath=..").locator("a[href]:visible").first();
      if (!(await link.count())) return { ok: false, detalhe: "o sino não mostrou alerta com link" };
      const destino = await link.getAttribute("href");
      await link.tap();
      await page.waitForTimeout(2500);
      const rota = new URL(page.url()).pathname + new URL(page.url()).search;
      const dentro = !caixa || (caixa.esquerda >= 0 && caixa.direita <= caixa.largura);
      return { ok: dentro && rota.startsWith(destino.split("?")[0]), detalhe: `lista ${caixa ? `${caixa.esquerda}-${caixa.direita} de ${caixa.largura} px` : "?"}; alerta → ${rota}`, achados: menu };
    } finally { await ctx.close(); }
  },

  async chat({ base, browsers, sessoes }) {
    // conversas pelo topo: abre a lista e a primeira conversa, com o campo de mensagem à vista
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/conversas");
      const conversa = page.locator("main [data-pessoa-item]:visible").first();
      if (await conversa.count()) { await conversa.tap(); await page.waitForTimeout(2000); }
      const campo = page.locator("textarea:visible, [contenteditable]:visible").first();
      const achados = (await page.evaluate(lerLayoutCelular, { ...AREA, fase: "chat" })).filter((a) => a.tipo !== "toque-pequeno");
      if (!(await campo.count())) return { ok: false, detalhe: `${new URL(page.url()).pathname}: sem campo de mensagem à vista`, achados };
      const r = await campo.boundingBox();
      const visivel = r && r.y + r.height <= 844 - AREA.baixo;
      return { ok: !!visivel, detalhe: `${new URL(page.url()).pathname}: campo de mensagem ${visivel ? "à vista" : "sob a barra de início"} (base ${Math.round((r?.y ?? 0) + (r?.height ?? 0))} px)`, achados };
    } finally { await ctx.close(); }
  },

  async "orcamento-aprovar"({ base, browsers, sessoes }) {
    // comercial: orçamento enviado › Mais opções › Cliente aprovou › confirmar; a situação vira Aprovado
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      // como o gestor: o card "Em aberto" do funil filtra a lista; abre o primeiro com a pílula Enviado
      await abrir(page, base, "/orcamentos");
      await page.locator("[data-chip='EM_ABERTO']:visible").first().tap();
      await page.waitForTimeout(2500);
      const link = page.locator("main a[href^='/orcamentos/c']").first();
      const href = await link.getAttribute("href").catch(() => null);
      if (!href) return { ok: false, detalhe: "nenhum orçamento enviado na lista" };
      await abrir(page, base, href);
      const gatilhos = page.locator('[aria-label="Mais opções"]:visible');
      let aberto = false;
      for (let i = 0; i < (await gatilhos.count()) && !aberto; i++) {
        await gatilhos.nth(i).tap().catch(() => {});
        await page.waitForTimeout(500);
        aberto = (await page.getByRole("menuitem", { name: /cliente aprovou/i }).locator("visible=true").count()) > 0;
        if (!aberto) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
      }
      if (!aberto) return { ok: false, detalhe: `${href}: "Cliente aprovou" não está no Mais opções` };
      await page.getByRole("menuitem", { name: /cliente aprovou/i }).locator("visible=true").first().tap();
      await page.waitForTimeout(1200);
      const achados = await achadosDaJanela(page);
      // a janela "Registrar aprovação do cliente": quem aprovou e por onde (o robô diz "Telefone")
      const jan = page.locator("[role=dialog]:visible").last();
      await jan.locator("input:visible").first().fill("Robô gestor (aprovação por telefone)").catch(() => {});
      await jan.getByRole("button", { name: /^telefone$/i }).or(jan.getByRole("radio", { name: /^telefone$/i })).first().tap().catch(() => {});
      const confirmar = jan.getByRole("button", { name: /registrar aprovação|confirmar/i }).locator("visible=true").last();
      if (!(await confirmar.count())) return { ok: false, detalhe: `${href}: a confirmação não mostrou o botão`, achados };
      await confirmar.tap();
      await page.waitForTimeout(3000);
      await abrir(page, base, href);
      const aprovado = /Situação\s*Aprovado/i.test((await page.locator("body").innerText()).replace(/\s+/g, " "));
      return { ok: aprovado, detalhe: `${href}: ${aprovado ? "situação Aprovado" : "a situação não mudou para Aprovado"}`, achados };
    } finally { await ctx.close(); }
  },

  async despesas({ base, browsers, sessoes }) {
    // financeiro › Despesas de campo (as do robo:volume): aprova uma e recusa outra com motivo, no Android
    const { ctx, page } = await celular(browsers.android, base, sessoes.admin, "android");
    try {
      await abrir(page, base, "/financeiro/despesas-campo");
      const contar = async () => page.getByRole("button", { name: /^aprovar$/i }).locator("visible=true").count();
      const totais = async () => {
        const t = (await page.locator("body").innerText()).replace(/\s+/g, " ");
        const n = (rx) => Number(t.match(rx)?.[1] ?? 0);
        return { aprov: n(/Aprovadas R\$ [\d.,]+ (\d+) despesa/), recus: n(/Recusadas R\$ [\d.,]+ (\d+) despesa/) };
      };
      const antes = await contar();
      const t0 = await totais();
      if (!antes) return { ok: false, detalhe: "nenhuma despesa a aprovar (rode npm run robo:volume)" };
      await page.getByRole("button", { name: /^aprovar$/i }).locator("visible=true").first().tap();
      await page.waitForTimeout(1200);
      const achados = await achadosDaJanela(page);
      const jan = page.locator("[role=dialog]:visible").last();
      if (await jan.count()) {
        // paga pela empresa: a conta ou o cartão que pagou é obrigatório (o Aprovar fica desligado até escolher)
        const conta = jan.locator("select:visible").first();
        if (await conta.count() && !(await conta.inputValue())) {
          const op = await conta.locator("option").nth(1).getAttribute("value").catch(() => null);
          if (op) await conta.selectOption(op);
        }
        await jan.getByRole("button", { name: /^(aprovar|confirmar)$/i }).locator("visible=true").last().tap({ timeout: 8000 });
      }
      await page.waitForTimeout(2500);
      await page.getByRole("button", { name: /^recusar$/i }).locator("visible=true").first().tap();
      await page.waitForTimeout(1200);
      const jr = page.locator("[role=dialog]:visible").last();
      achados.push(...(await achadosDaJanela(page)));
      await jr.locator("textarea:visible, input[type=text]:visible").first().fill("Sem cupom legível (teste do robô).").catch(() => {});
      await jr.getByRole("button", { name: /recusar|confirmar/i }).locator("visible=true").last().tap().catch(() => {});
      await page.waitForTimeout(2500);
      await abrir(page, base, "/financeiro/despesas-campo");
      const depois = await contar();
      const t1 = await totais();
      const aprov = t1.aprov === t0.aprov + 1, recus = t1.recus === t0.recus + 1;
      return { ok: depois === antes - 2 && aprov && recus, detalhe: `a aprovar ${antes} → ${depois}; aprovadas ${t0.aprov} → ${t1.aprov}; recusadas ${t0.recus} → ${t1.recus}`, achados };
    } finally { await ctx.close(); }
  },

  async "encerrar-os"({ base, browsers, sessoes }) {
    // OS em andamento › Acompanhar (abre e volta) › Mais opções › Ajustar a situação à mão › Concluída › Aplicar
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/ordens?status=EM_ANDAMENTO");
      const link = page.locator("main a[href^='/ordens/c']").first();
      const href = await link.getAttribute("href").catch(() => null);
      if (!href) return { ok: false, detalhe: "nenhuma OS em andamento na lista" };
      await abrir(page, base, href);
      const acompanhar = page.getByRole("button", { name: /^acompanhar$/i }).or(page.getByRole("link", { name: /^acompanhar$/i })).locator("visible=true").first();
      let acomp = "sem Acompanhar";
      if (await acompanhar.count()) {
        await acompanhar.tap(); await page.waitForTimeout(1500);
        // o Acompanhar rola a ficha até as atividades (e as destaca)
        const ativ = await page.getByText(/^Atividades \(/).first().boundingBox().catch(() => null);
        acomp = ativ && ativ.y >= 0 && ativ.y < 844 ? "Acompanhar leva às atividades" : "Acompanhar não mostrou as atividades";
        await page.evaluate(() => document.querySelectorAll("[data-painel-lista-conteudo], main").forEach((e) => { e.scrollTop = 0; }));
        await page.waitForTimeout(400);
      }
      await page.locator('[aria-label="Mais opções"]:visible').first().tap();
      await page.waitForTimeout(500);
      await page.getByRole("menuitem", { name: /ajustar a situação/i }).locator("visible=true").first().tap();
      await page.waitForTimeout(800);
      const sel = page.locator("select:visible").filter({ has: page.locator("option", { hasText: /conclu/i }) }).first();
      if (!(await sel.count())) return { ok: false, detalhe: `${href}: o ajuste manual não mostrou a lista de situações` };
      const valor = await sel.locator("option", { hasText: /conclu/i }).first().getAttribute("value");
      await sel.selectOption(valor);
      await page.getByRole("button", { name: /^aplicar$/i }).locator("visible=true").first().tap();
      await page.waitForTimeout(3000);
      const confirma = page.locator("[role=dialog]:visible, [role=alertdialog]:visible").last().getByRole("button", { name: /confirmar|concluir|aplicar|sim/i }).locator("visible=true").last();
      if (await confirma.count()) { await confirma.tap(); await page.waitForTimeout(3000); }
      await abrir(page, base, href);
      const texto = (await page.locator("main, [data-painel-lista-conteudo]").first().innerText()).replace(/\s+/g, " ");
      const concluida = /conclu[íi]da/i.test(texto);
      return { ok: concluida, detalhe: `${href}: ${acomp}; ${concluida ? "situação Concluída" : "a situação não mudou"}` };
    } finally { await ctx.close(); }
  },

  async "trocar-equipe"({ base, browsers, sessoes }) {
    // OS agendada › Editar atividade › Atribuição de equipe › outra equipe › Salvar e continuar (no Android)
    const { ctx, page } = await celular(browsers.android, base, sessoes.admin, "android");
    try {
      await abrir(page, base, "/ordens?status=AGENDADA");
      const href = await page.locator("main a[href^='/ordens/c']").first().getAttribute("href").catch(() => null);
      if (!href) return { ok: false, detalhe: "nenhuma OS agendada na lista" };
      await abrir(page, base, href);
      await page.locator('[aria-label="Editar atividade"]:visible').first().tap();
      await page.waitForTimeout(1500);
      // com equipe: o campo mostra "Equipe X · N integrantes"; sem: o texto de ajuda "equipe ou colaborador"
      const campo = page.getByText(/^Equipe .+ · \d+ integrantes?$/).or(page.getByPlaceholder(/equipe ou colaborador/i)).first();
      if (!(await campo.count())) return { ok: false, detalhe: `${href}: sem o campo de equipe na atividade` };
      await campo.scrollIntoViewIfNeeded();
      await campo.tap();
      await page.waitForTimeout(700);
      const lista = await page.evaluate(() => {
        const l = document.querySelector("[role=listbox]");
        if (!l) return null;
        const r = l.getBoundingClientRect();
        return { esquerda: Math.round(r.left), direita: Math.round(r.right), base: Math.round(r.bottom), largura: innerWidth, altura: innerHeight };
      });
      // A9: a atividade aceita várias equipes; trocar = tocar de novo na escolhida (sai) e tocar na nova (entra)
      const abrirLista = async () => {
        if (await page.locator("[role=listbox]:visible").count()) return;
        await page.locator('[aria-label="Quem executa: pesquisar equipe ou colaborador"]:visible').first().tap();
        await page.waitForTimeout(600);
      };
      const equipesOpcoes = page.locator("[role=listbox]:visible [role=option]").filter({ hasText: /^Equipe/ });
      const escolhidas = await equipesOpcoes.and(page.locator("[aria-selected=true]")).allInnerTexts();
      for (let k = 0; k < escolhidas.length; k++) {
        await abrirLista();
        await equipesOpcoes.and(page.locator("[aria-selected=true]")).first().tap();
        await page.waitForTimeout(500);
      }
      await abrirLista();
      const tinha = escolhidas.map((x) => x.split("\n")[0].trim());
      let outra = equipesOpcoes.and(page.locator("[aria-selected=false]")).first();
      for (const t of await equipesOpcoes.allInnerTexts()) {
        const n = t.split("\n")[0].trim();
        if (!tinha.includes(n)) { outra = equipesOpcoes.filter({ hasText: n }).first(); break; }
      }
      const nome = (await outra.innerText().catch(() => "")).split("\n")[0];
      if (!nome) return { ok: false, detalhe: `${href}: a lista de equipes não abriu` };
      await outra.tap();
      await page.waitForTimeout(600);
      await page.getByRole("button", { name: /^salvar e continuar$/i }).locator("visible=true").last().tap();
      await page.waitForTimeout(2500);
      const aviso = (await page.locator("[role=status]:visible, [role=alert]:visible").allInnerTexts()).join(" ");
      const dentro = !lista || (lista.esquerda >= 0 && lista.direita <= lista.largura && lista.base <= lista.altura);
      // relê do servidor: só a equipe nova na atividade
      await abrir(page, base, href);
      await page.locator('[aria-label="Editar atividade"]:visible').first().tap();
      await page.waitForTimeout(1500);
      const ficou = (await page.locator("[data-seletor-execucao] [aria-label^='Quem executa']").first().innerText().catch(() => "")).match(/Equipe [^·\n]+/g)?.map((x) => x.trim()) ?? [];
      const trocou = ficou.length === 1 && ficou[0] === nome.trim();
      return { ok: /atividade salva/i.test(aviso) && dentro && trocou, detalhe: `${href}: ${escolhidas.map((x) => x.split("\n")[0]).join(" + ") || "sem equipe"} → ${nome}; salvo: ${ficou.join(" + ") || "nenhuma"}; lista ${lista ? `${lista.esquerda}-${lista.direita} px, base ${lista.base}/${lista.altura}` : "?"}; aviso "${aviso.trim() || "nenhum"}"` };
    } finally { await ctx.close(); }
  },

  async anexo({ base, browsers, sessoes }) {
    // foto e anexo pelo celular: o seletor de arquivo aceita a foto e ela aparece
    const { ctx, page } = await celular(browsers.iphone, base, sessoes.admin);
    try {
      await abrir(page, base, "/clientes");
      const href = await page.locator("main a[href^='/clientes/c']").first().getAttribute("href").catch(() => null);
      if (!href) return { ok: false, detalhe: "nenhum cliente" };
      // na consulta os anexos são só leitura (desde o #447): o envio é no Editar
      await abrir(page, base, `${href}/editar`);
      // a aba Anexos do cadastro (o primeiro campo de arquivo é o do logo: não serve)
      const aba = page.getByRole("tab", { name: /^anexos/i }).or(page.getByRole("button", { name: /^anexos/i })).first();
      if (await aba.count()) { await aba.tap(); await page.waitForTimeout(1200); }
      const input = page.locator("input[type=file][accept*='.pdf']").first();
      if (!(await input.count())) return { ok: false, detalhe: `${href}/editar: nenhum campo de anexo no cadastro do cliente` };
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
      const nome = `robo-gestor-${Date.now().toString(36)}.png`;
      await input.setInputFiles({ name: nome, mimeType: "image/png", buffer: png });
      await page.waitForTimeout(3500);
      const confirmar = page.locator("[role=dialog]:visible").getByRole("button", { name: /enviar|salvar|anexar|adicionar/i }).first();
      if (await confirmar.count()) { await confirmar.tap(); await page.waitForTimeout(3000); }
      const apareceu = (await page.locator("body").innerText()).includes(nome.replace(".png", ""));
      const aviso = (await page.locator("[data-sonner-toast], [role=alert], [role=status]").allInnerTexts()).join(" ").trim();
      return { ok: apareceu, detalhe: `${href}: anexo ${apareceu ? "apareceu" : "não apareceu na ficha"}; aviso: ${aviso.slice(0, 120) || "nenhum"}` };
    } finally { await ctx.close(); }
  },
};

async function main() {
  const escolhidos = arg("fluxos", Object.keys(FLUXOS).join(",")).split(",");
  let base = process.env.ROBO_BASE_URL;
  let servidor = null;
  if (!base || !process.argv.includes("--sem-servidor")) {
    servidor = await subirServidor({ porta: Number(arg("porta", "3399")), pastaSaida: SAIDA });
    base = servidor.base;
  }
  exigirEnderecoDeTeste(base);
  fs.mkdirSync(SAIDA, { recursive: true });
  const browsers = { iphone: await webkit.launch(), android: await chromium.launch() };
  const sessoes = { admin: (await entrar(browsers.iphone, base, { login: "/login", email: ADMIN.email }, SENHA_DEMO)).storageState };
  const { descobrirRotas } = await import("./rotas.mjs");
  const rotasNovas = descobrirRotas(path.join(RAIZ, "app")).filter((r) => r.area === "interno" && !r.dinamica && /\/(novo|nova)$/.test(r.padrao) && !/^\/(admin|tecnico)/.test(r.padrao)).map((r) => r.padrao);
  const resultados = [];
  try {
    for (const nome of escolhidos) {
      const t0 = Date.now();
      // a sessão do administrador pode ter caído (outro fluxo entrou de novo): renova antes de cada fluxo
      sessoes.admin = (await entrar(browsers.iphone, base, { login: "/login", email: ADMIN.email }, SENHA_DEMO)).storageState;
      const r = await FLUXOS[nome]({ base, browsers, sessoes, rotasNovas }).catch((e) => ({ ok: false, detalhe: `o robô falhou: ${e.message.slice(0, 200)}` }));
      resultados.push({ fluxo: nome, segundos: Math.round((Date.now() - t0) / 1000), ...r });
      console.log(`[fluxo] ${r.ok ? "ok " : "NÃO"} ${nome}: ${r.detalhe}`);
      fs.writeFileSync(path.join(SAIDA, "fluxos.json"), JSON.stringify(resultados, null, 1));
    }
  } finally {
    await browsers.iphone.close();
    await browsers.android.close();
    await servidor?.parar();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
