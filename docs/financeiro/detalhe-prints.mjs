// Prints do "Detalhe do lançamento" (docs/financeiro/detalhe-do-lancamento.md), na empresa de demonstração, só em
// 1366. Só contra um servidor local e o banco local da demonstração, nunca a produção.
// Regra do dono do produto (12/12): tela de gestão não tem print de celular (390). O 390 que sobrou em `larguras`
// é ignorado (docs/financeiro/paridade-passagem.md, "Celular nas telas de gestão").
//
//   DATABASE_URL=postgresql://…@localhost/… node docs/financeiro/detalhe-prints.mjs <prefixo> <tela>[,<tela>...]
//   ex.: node docs/financeiro/detalhe-prints.mjs detalhe-receber-antes gaveta          (servidor na master)
//        node docs/financeiro/detalhe-prints.mjs detalhe-receber-depois conta,acoes,parcela,outras-acoes,recebida,dica
//        node docs/financeiro/detalhe-prints.mjs detalhe-receber informar,informar-parcial,informar-outras   (PR B)
//        node docs/financeiro/detalhe-prints.mjs detalhe-receber editar,editar-mais                          (PR B2)
//        node docs/financeiro/detalhe-prints.mjs detalhe-pagar-antes pagar-ficha,pagar-pagamento               (PR C, master)
//        node docs/financeiro/detalhe-prints.mjs detalhe-pagar-depois pagar-conta,pagar-acoes,pagar-parcela,pagar-outras-acoes,pagar-paga,pagar-informar,pagar-informar-juros
//   PR D (desconto e multa no pagar):
//        node docs/financeiro/detalhe-prints.mjs detalhe-pagar-desconto pagar-informar-desconto,pagar-paga-desconto
//   PR E (Editar empilhado no pagar; o "antes" é a página de edição):
//        node docs/financeiro/detalhe-prints.mjs detalhe-pagar-editar-antes pagar-editar-pagina   (servidor no PR D)
//        node docs/financeiro/detalhe-prints.mjs detalhe-pagar-editar pagar-editar,pagar-editar-mais
//
// "preparar" (sempre roda antes): cria, uma vez, uma receita parcelada em 3 (a primeira vence neste mês) e uma despesa
// parcelada em 3, pela API do sistema, para haver parcela na demonstração. Os dados são os fictícios do seed.
//
// E2E_BASE_URL (padrão http://localhost:3300), E2E_ADMIN e E2E_SENHA (a gestora da demonstração).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const exigir = createRequire(import.meta.url);
const { chromium } = exigir(process.env.E2E_PLAYWRIGHT_DIR ? join(process.env.E2E_PLAYWRIGHT_DIR, "playwright") : "playwright");
const { PrismaClient } = exigir("@prisma/client");

const URL_BASE = process.env.E2E_BASE_URL ?? "http://localhost:3300";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(URL_BASE)) throw new Error("Só contra um servidor local.");
const banco = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["localhost", "127.0.0.1"].includes(banco)) throw new Error("DATABASE_URL precisa ser o banco local da demonstração.");
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };
const PASTA = join(dirname(fileURLToPath(import.meta.url)), "prints");
mkdirSync(PASTA, { recursive: true });

const [prefixo = "detalhe-receber-depois", lista = ""] = process.argv.slice(2);
const pedidas = new Set(lista.split(",").filter(Boolean));
const prisma = new PrismaClient();

const DESC_RECEITA = "Instalação de VRF no bloco B (demonstração, 3 parcelas)";
const DESC_DESPESA = "Compra de compressores (demonstração, 3 parcelas)";
const ymd = (d) => d.toISOString().slice(0, 10);
const mais = (meses, dia = 18) => { const h = new Date(); return new Date(Date.UTC(h.getUTCFullYear(), h.getUTCMonth() + meses, dia)); };

async function entrar(page) {
  await page.goto(`${URL_BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.waitForTimeout(1500); // o formulário só envia certo depois de hidratado (no next dev, a 1ª compilação demora)
  await page.fill('input[type="email"]', QUEM.email);
  await page.fill('input[type="password"]', QUEM.senha);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 240_000 }), page.click('button[type="submit"]')]);
}

/** Uma receita e uma despesa parceladas (uma vez só), pela API, para haver parcela nos prints */
async function preparar(page) {
  const usuario = await prisma.usuario.findFirst({ where: { email: QUEM.email }, select: { empresaId: true } });
  const empresaId = usuario.empresaId;
  if (!(await prisma.contaReceber.findFirst({ where: { empresaId, descricao: DESC_RECEITA } }))) {
    const cliente = await prisma.cliente.findFirst({ where: { empresaId }, orderBy: { nome: "asc" } });
    const categoria = await prisma.categoriaFinanceira.findFirst({ where: { empresaId, tipo: "RECEITA", ativo: true } });
    const r = await page.request.post(`${URL_BASE}/api/contas-receber`, { data: {
      clienteId: cliente.id, descricao: DESC_RECEITA, valor: 9000, categoriaId: categoria?.id ?? null, formaPagamento: "BOLETO",
      dataCompetencia: ymd(mais(0, 1)), parcelas: [0, 1, 2].map((i) => ({ vencimento: ymd(mais(i)), valor: 3000 })),
    } });
    if (!r.ok()) throw new Error(`receita parcelada: ${r.status()} ${await r.text()}`);
  }
  if (!(await prisma.contaPagar.findFirst({ where: { empresaId, descricao: { startsWith: DESC_DESPESA } } }))) {
    const fornecedor = await prisma.fornecedor.findFirst({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" } });
    const r = await page.request.post(`${URL_BASE}/api/contas-pagar`, { data: {
      fornecedorId: fornecedor?.id ?? null, descricao: DESC_DESPESA, valorTotal: 4500, formaPagamento: "BOLETO",
      dataVencimento: ymd(mais(0)), parcelas: [0, 1, 2].map((i) => ({ vencimento: ymd(mais(i)), valor: 1500 })),
    } });
    if (!r.ok()) console.warn(`despesa parcelada (só para o PR C): ${r.status()} ${(await r.text()).slice(0, 200)}`);
  }
  const aberta = await prisma.contaReceber.findFirst({
    where: { empresaId, status: { in: ["A_RECEBER", "PREVISTO"] }, lancamentoId: null, descricao: { not: DESC_RECEITA } },
    orderBy: { dataVencimento: "asc" }, select: { id: true, numero: true },
  });
  const parcela = await prisma.contaReceber.findFirst({ where: { empresaId, lancamento: { descricao: DESC_RECEITA }, parcelaNumero: 1 }, select: { id: true, numero: true } });
  const hoje = new Date();
  const recebida = await prisma.contaReceber.findFirst({
    where: { empresaId, status: "RECEBIDO", dataVencimento: { gte: new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)) } },
    orderBy: { dataVencimento: "desc" }, select: { id: true, numero: true },
  });
  // PR C: a despesa em aberto (sem parcelas), a 1ª parcela da despesa parcelada (marcada como agendada, pela mesma
  // rota do lote que a tela usa) e uma paga
  const pagarAberta = await prisma.contaPagar.findFirst({
    where: { empresaId, status: "PENDENTE", lancamentoId: null }, orderBy: { dataVencimento: "asc" }, select: { id: true, numero: true },
  });
  const pagarParcela = await prisma.contaPagar.findFirst({
    where: { empresaId, descricao: { startsWith: DESC_DESPESA }, parcelaNumero: 1 }, select: { id: true, numero: true, agendadoEm: true },
  });
  if (pagarParcela && !pagarParcela.agendadoEm) {
    const r = await page.request.post(`${URL_BASE}/api/contas-pagar/lote`, { data: { acao: "agendar", ids: [pagarParcela.id] } });
    if (!r.ok()) console.warn(`agendar a parcela: ${r.status()}`);
  }
  const pagarPaga = await prisma.contaPagar.findFirst({
    where: { empresaId, status: "PAGO_TOTAL" }, orderBy: { dataVencimento: "desc" }, select: { id: true, numero: true },
  });
  // PR D: uma despesa quitada com juros, multa e desconto, paga pela própria rota de pagamentos (só na primeira vez)
  let pagarDesconto = await prisma.contaPagar.findFirst({
    where: { empresaId, pagamentos: { some: { desconto: { gt: 0 }, estornadoEm: null } } }, select: { id: true, numero: true },
  });
  if (!pagarDesconto && pagarAberta) {
    const inicioMes = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1));
    const alvo = await prisma.contaPagar.findFirst({
      where: { empresaId, status: "PENDENTE", lancamentoId: null, id: { not: pagarAberta.id }, dataVencimento: { gte: inicioMes } },
      orderBy: { dataVencimento: "asc" }, select: { id: true, numero: true, saldoRestante: true, contaBancariaId: true },
    });
    const banco = alvo && (alvo.contaBancariaId ?? (await prisma.contaBancaria.findFirst({ where: { empresaId, ativo: true }, select: { id: true } }))?.id);
    if (alvo && banco) {
      const saldo = Number(alvo.saldoRestante);
      const r = await page.request.post(`${URL_BASE}/api/contas-pagar/${alvo.id}/pagamentos`, { data: {
        valor: Math.round((saldo + 12.5 - 25) * 100) / 100, jurosMulta: 12.5, multa: 2.5, desconto: 25,
        dataPagamento: hoje.toISOString().slice(0, 10), formaPagamento: "PIX", contaBancariaId: banco,
      } });
      if (r.ok()) pagarDesconto = { id: alvo.id, numero: alvo.numero };
      else console.warn(`pagar com desconto: ${r.status()} ${await r.text()}`);
    }
  }
  return { aberta, parcela, recebida, pagarAberta, pagarParcela, pagarPaga, pagarDesconto };
}

const LISTAS = { receber: "/financeiro/contas-receber", pagar: "/financeiro/contas-pagar" };
/** Abre a conta clicando na linha (1366) ou no cartão (390), como a pessoa faz */
async function abrirConta(page, w, conta) {
  if (w > 500) await page.locator(`[data-linha-conta="${conta.id}"] td`).nth(3).click();
  else await page.locator(`button[aria-label="Ver detalhes de ${conta.numero}"]`).click();
  await page.waitForTimeout(800);
  // O painel novo marca o carregando; a gaveta antiga só escreve "Carregando…"
  await page.waitForFunction(() => !document.querySelector("[data-carregando-detalhe]") && ![...document.querySelectorAll('[role="dialog"]')].some((d) => d.textContent?.includes("Carregando")), null, { timeout: 120_000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

const TELAS = {
  gaveta: { larguras: [1366, 390], conta: "aberta" },
  conta: { larguras: [1366, 390], conta: "aberta" },
  acoes: { larguras: [1366, 390], conta: "aberta", antes: async (page) => {
    // Rola até o botão e espera parar: o menu fecha com a rolagem (como a pessoa faz: rola, depois toca)
    const g = page.locator('[data-acoes-linha="em-aberto"]'); await g.scrollIntoViewIfNeeded(); await page.waitForTimeout(800); await g.click(); await page.waitForTimeout(500); } },
  parcela: { larguras: [1366, 390], conta: "parcela" },
  "outras-acoes": { larguras: [1366, 390], conta: "parcela", antes: async (page) => { await page.locator("[data-outras-acoes]").click(); await page.waitForTimeout(500); } },
  recebida: { larguras: [1366, 390], conta: "recebida" },
  // A dica é de passar o mouse: só no computador (no celular a lista é de cartões, sem o resumo com dica)
  dica: { larguras: [1366], antes: async (page) => { await page.locator("[data-resumo-lancamento] [data-abrir-detalhes]").first().hover(); await page.waitForTimeout(900); } },
  // PR B: o "Informar recebimento" empilhado por cima do detalhe (pelo rodapé, como a pessoa faz)
  informar: { larguras: [1366, 390], conta: "aberta", antes: (page) => abrirInformar(page) },
  "informar-parcial": { larguras: [1366, 390], conta: "aberta", antes: async (page) => {
    await abrirInformar(page);
    const p = page.locator("[data-painel-informar]");
    const saldo = await p.locator("[data-valor-informar]").inputValue();
    const metade = Math.round(Number(saldo.replace(/\./g, "").replace(",", ".")) * 50) / 100;
    await digitar(page, p.locator("[data-valor-informar]"), metade.toFixed(2).replace(".", ","));
    await digitar(page, p.locator('[data-encargo="juros"]'), "12,50");
    await digitar(page, p.locator('[data-encargo="tarifa"]'), "3,49");
    await p.locator("[data-aviso-parcial]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
  } },
  "informar-outras": { larguras: [1366, 390], conta: "aberta", antes: async (page) => {
    await abrirInformar(page);
    await page.locator("[data-painel-informar] [data-outras-acoes-informar]").click();
    await page.waitForTimeout(500);
  } },
  // PR B2: o "Editar lançamento" empilhado (pelo rodapé "Editar" do detalhe)
  editar: { larguras: [1366, 390], conta: "aberta", antes: (page) => abrirEditar(page) },
  "editar-mais": { larguras: [1366, 390], conta: "aberta", antes: async (page) => {
    await abrirEditar(page);
    await page.locator("[data-painel-editar] [data-mais-salvar]").click();
    await page.waitForTimeout(500);
  } },
  // PR C, antes (servidor na master): a ficha antiga da conta a pagar (outra página) e o modal de pagamento
  "pagar-ficha": { larguras: [1366, 390], lado: "pagar", pagina: (c) => `/financeiro/contas-pagar/${c.pagarAberta.id}` },
  "pagar-pagamento": { larguras: [1366, 390], lado: "pagar", pagina: (c) => `/financeiro/contas-pagar/${c.pagarAberta.id}`, antes: async (page) => {
    await page.locator("[data-registrar-pagamento]").first().click(); await page.waitForTimeout(1200); } },
  // PR C, depois: o painel "Detalhes da despesa" (p00–p02)
  "pagar-conta": { larguras: [1366, 390], lado: "pagar", conta: "pagarAberta" },
  "pagar-acoes": { larguras: [1366, 390], lado: "pagar", conta: "pagarAberta", antes: async (page) => {
    const g = page.locator('[data-acoes-linha="em-aberto"]'); await g.scrollIntoViewIfNeeded(); await page.waitForTimeout(800); await g.click(); await page.waitForTimeout(500); } },
  "pagar-parcela": { larguras: [1366, 390], lado: "pagar", conta: "pagarParcela" },
  "pagar-outras-acoes": { larguras: [1366, 390], lado: "pagar", conta: "pagarParcela", antes: async (page) => { await page.locator("[data-outras-acoes]").click(); await page.waitForTimeout(500); } },
  "pagar-paga": { larguras: [1366, 390], lado: "pagar", conta: "pagarPaga" },
  "pagar-informar": { larguras: [1366, 390], lado: "pagar", conta: "pagarAberta", antes: (page) => abrirInformar(page, "pagar") },
  "pagar-informar-juros": { larguras: [1366, 390], lado: "pagar", conta: "pagarAberta", antes: async (page) => {
    await abrirInformar(page, "pagar");
    const p = page.locator("[data-painel-informar]");
    await digitar(page, p.locator('[data-encargo="juros"]'), "12,50");
    await digitar(page, p.locator('[data-encargo="multa"]'), "7,60");
    await p.locator("[data-total-informar]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
  } },
  // PR D: Juros, Multa e Desconto separados no pagar (o desconto só na quitação) e a despesa paga com desconto
  "pagar-informar-desconto": { larguras: [1366, 390], lado: "pagar", conta: "pagarAberta", antes: async (page) => {
    await abrirInformar(page, "pagar");
    const p = page.locator("[data-painel-informar]");
    await digitar(page, p.locator('[data-encargo="juros"]'), "10,00");
    await digitar(page, p.locator('[data-encargo="multa"]'), "2,50");
    await digitar(page, p.locator('[data-encargo="desconto"]'), "50,00");
    await p.locator("[data-total-informar]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
  } },
  // PR E, antes: a página de edição (o Editar do detalhe levava para ela)
  "pagar-editar-pagina": { larguras: [1366, 390], lado: "pagar", pagina: (c) => `/financeiro/contas-pagar/${c.pagarAberta.id}/editar` },
  // PR E: o Editar lançamento empilhado no pagar (o mesmo formulário da página), e o Mais ▾ do rodapé
  "pagar-editar": { larguras: [1366, 390], lado: "pagar", conta: "pagarAberta", antes: (page) => abrirEditarPagar(page) },
  "pagar-editar-mais": { larguras: [1366, 390], lado: "pagar", conta: "pagarAberta", antes: async (page) => {
    await abrirEditarPagar(page);
    await page.locator("[data-painel-editar] [data-mais-salvar]").click();
    await page.waitForTimeout(500);
  } },
  "pagar-paga-desconto": { larguras: [1366, 390], lado: "pagar", conta: "pagarDesconto", antes: async (page) => {
    const q = page.locator("[data-quadro-valores]"); await q.scrollIntoViewIfNeeded(); await page.waitForTimeout(800); } },
};

async function abrirEditar(page) {
  await page.locator("[data-rodape-detalhe] [data-detalhes-editar]").last().click();
  await page.locator("[data-painel-editar]").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-painel-editar]")?.textContent?.includes("Carregando"), null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

/** PR E: Ações ▾ da linha em aberto › Editar (o pagar não tem Editar no rodapé, como o Conta Azul) */
async function abrirEditarPagar(page) {
  const g = page.locator('[data-acoes-linha="em-aberto"]');
  await g.scrollIntoViewIfNeeded(); await page.waitForTimeout(500); await g.click(); await page.waitForTimeout(400);
  await page.locator('[data-menu-acoes] [data-item="editar"]').click();
  await page.locator("[data-painel-editar] [data-editar-conta]").waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector("[data-painel-editar]")?.textContent?.includes("Carregando"), null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

async function abrirInformar(page, lado = "receber") {
  await page.locator(`[data-rodape-detalhe] [data-detalhes-${lado}]`).last().click();
  await page.locator("[data-painel-informar]").waitFor({ timeout: 60_000 });
  // A lista de contas bancárias chega depois ("Carregando…" no campo Conta)
  await page.waitForFunction(() => !document.querySelector("[data-painel-informar]")?.textContent?.includes("Carregando"), null, { timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(1200);
}
async function digitar(page, campo, valor) {
  await campo.fill(valor);
  await campo.blur();
  await page.waitForTimeout(200);
}

const browser = await chromium.launch();
try {
  let contas = null;
  for (const [nome, s] of Object.entries(TELAS)) {
    if (pedidas.size && !pedidas.has(nome)) continue;
    for (const w of s.larguras.filter((l) => l >= 1366)) {
      const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 768 : 844 }, deviceScaleFactor: 2, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
      const page = await ctx.newPage();
      await entrar(page);
      contas ??= await preparar(page);
      await page.goto(`${URL_BASE}${s.pagina ? s.pagina(contas) : LISTAS[s.lado ?? "receber"]}`, { waitUntil: "load", timeout: 240_000 });
      await page.waitForFunction(() => !document.querySelector(".animate-pulse"), null, { timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(2000);
      // O selo do modo dev (next dev) não entra no print
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" }).catch(() => {});
      if (s.conta) await abrirConta(page, w, contas[s.conta]);
      if (s.antes) await s.antes(page);
      const arquivo = join(PASTA, `${prefixo}-${nome}-${w}.png`);
      await page.screenshot({ path: arquivo, fullPage: false });
      console.log(arquivo);
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await prisma.$disconnect();
}
