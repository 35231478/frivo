// Prints da paridade das demais telas do financeiro (docs/financeiro/paridade-demais-telas.md), na empresa de
// demonstração, só em 1366. Só contra um servidor local (o banco é o da demonstração, nunca a produção).
// Regra do dono do produto (12/12): tela de gestão não tem print de celular (390). O 390 que sobrou em `larguras`
// é ignorado (docs/financeiro/paridade-passagem.md, "Celular nas telas de gestão").
//
//   node docs/financeiro/paridade-prints.mjs <prefixo> <tela>[,<tela>...]
//   ex.: node docs/financeiro/paridade-prints.mjs antes historico,contas
//        node docs/financeiro/paridade-prints.mjs depois extrato-despesa,extrato-despesa-editar,competencia-despesa   (PR 6)
//        node docs/financeiro/paridade-prints.mjs depois extrato-lote,extrato-lote-agendar   (Ações em lote)
//
// E2E_BASE_URL (padrão http://localhost:3300), E2E_ADMIN e E2E_SENHA (a gestora da demonstração).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// O Playwright do computador (require resolve também a pasta global; E2E_PLAYWRIGHT_DIR aponta outra)
const exigir = createRequire(import.meta.url);
const { chromium } = exigir(process.env.E2E_PLAYWRIGHT_DIR ? join(process.env.E2E_PLAYWRIGHT_DIR, "playwright") : "playwright");

const URL_BASE = process.env.E2E_BASE_URL ?? "http://localhost:3300";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(URL_BASE)) throw new Error("Só contra um servidor local.");
const QUEM = { email: process.env.E2E_ADMIN ?? "marina@polarclima.exemplo", senha: process.env.E2E_SENHA ?? "demo-prints-polar" };
const PASTA = join(dirname(fileURLToPath(import.meta.url)), "prints");
mkdirSync(PASTA, { recursive: true });

const [prefixo = "depois", lista = ""] = process.argv.slice(2);
const pedidas = new Set(lista.split(",").filter(Boolean));

/** Cada tela: a rota, as larguras e o que fazer antes do print (opcional) */
const TELAS = {
  // O plano padrão de categorias, uma vez, como o botão "Criar plano padrão" da tela
  preparar: [{ nome: "preparar", rota: "/", larguras: [1366] }],
  historico: [{ nome: "historico", rota: "/financeiro/historico", larguras: [1366, 390] }],
  "historico-busca": [{ nome: "historico-busca", rota: "/financeiro/historico?q=receita", larguras: [1366] }],
  contas: [{ nome: "contas", rota: "/financeiro/contas-financeiras", larguras: [1366, 390] }],
  "contas-editar": [{
    nome: "contas-editar", rota: "/financeiro/contas-financeiras", larguras: [1366, 390],
    antes: async (page) => { await page.locator("[data-editar-conta]:visible").first().click(); await page.waitForTimeout(1500); },
  }],
  "conta-pagina": [{ nome: "conta-pagina", rota: "/financeiro/contas-financeiras", larguras: [1366, 390],
    antes: async (page) => { await page.locator("[data-editar-conta]:visible").first().click(); await page.waitForURL(/\/editar$/, { timeout: 240_000 }); await page.waitForTimeout(2500); } }],
  "conta-acoes": [{ nome: "conta-acoes", rota: "/financeiro/contas-financeiras", larguras: [1366],
    antes: async (page) => {
      await page.locator("[data-editar-conta]:visible").first().click(); await page.waitForURL(/\/editar$/, { timeout: 240_000 }); await page.waitForTimeout(2500);
      await page.locator("[data-acoes-conta]:visible").first().click(); await page.waitForTimeout(500);
    } }],
  categorias: [{ nome: "categorias", rota: "/financeiro/categorias", larguras: [1366, 390] }],
  // o lápis de uma categoria (a primeira dentro do primeiro grupo): antes a janela no meio, depois a gaveta lateral
  "categoria-editar": [{ nome: "categoria-editar", rota: "/financeiro/categorias", larguras: [1366, 390],
    antes: async (page) => { await page.locator("[data-editar]").nth(1).click({ force: true }); await page.waitForTimeout(1200); } }],
  centros: [{ nome: "centros", rota: "/financeiro/centros-custo", larguras: [1366, 390] }],
  "centros-antes": [{ nome: "centros", rota: "/configuracoes?secao=centros-custo", larguras: [1366, 390] }],
  extrato: [{ nome: "extrato", rota: "/financeiro/extrato", larguras: [1366, 390] }],
  // Ações da linha (a primeira despesa conciliada da lista) e o Editar dela: o aviso e só a descrição e os anexos
  "extrato-acoes": [{ nome: "extrato-acoes", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => { await acoesDaConciliada(page); } }],
  "extrato-conciliado": [{ nome: "extrato-conciliado", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => {
      await acoesDaConciliada(page);
      await page.locator('[data-item="editar-lancamento"]:visible').first().click(); await page.waitForTimeout(4000);
    } }],
  competencia: [{ nome: "competencia", rota: "/financeiro/competencia", larguras: [1366, 390] }],
  // Item 9 da passagem: o cartão com o link da origem (contrato, OS…), rolado até o meio da tela. O erro de
  // hidratação (<a> dentro de <a>) só aparece no console; a aparência do cartão não muda
  "competencia-cartao": [{ nome: "competencia-cartao", rota: "/financeiro/competencia", larguras: [1366, 390],
    antes: async (page) => {
      await page.locator("[data-origem-frivo]:visible").first().evaluate((e) => e.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(800);
    } }],
  // Itens 1 e 2 da passagem (parte 1): o Mais filtros do Extrato aberto, e a lista com Valor pago/recebido até 1.000
  "extrato-filtros": [{ nome: "extrato-filtros", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => { await page.locator("[data-mais-filtros]:visible").first().click(); await page.waitForTimeout(800); } }],
  "extrato-filtro-pago": [{ nome: "extrato-filtro-pago", rota: "/financeiro/extrato?pagoMax=1000", larguras: [1366, 390] }],
  // Item 1, parte 2 (só 1366, regra de 12/12): os 15 Mais filtros; o filtro Forma de pagamento (antes: o parâmetro
  // não existia e a lista vinha inteira); as três colunas novas ligadas (e desligadas de novo depois do print)
  "extrato-filtros-todos": [{ nome: "extrato-filtros-todos", rota: "/financeiro/extrato", larguras: [1366],
    antes: async (page) => { await page.locator("[data-mais-filtros]:visible").first().click(); await page.waitForTimeout(800); } }],
  "extrato-filtro-forma": [{ nome: "extrato-filtro-forma", rota: "/financeiro/extrato?forma=PIX", larguras: [1366] }],
  // O Mensal igual ao CA (d02/d03; passagem, "Próximo passo" 5; só 1366): a barra com "Filtrar por conta", "Filtrar
  // relatório" e Exportar, e a tabela com Expandir tudo (Total › grupo 3.01… › categoria)
  "fluxo-mensal-ca": [{ nome: "fluxo-mensal-ca", rota: "/financeiro/fluxo-caixa?visao=mensal&ano=2026", larguras: [1366],
    antes: async (page) => {
      await page.locator('[data-expandir="menu"]').first().click(); await page.waitForTimeout(400);
      await page.locator('[data-item="expandir-tudo"]').first().click(); await page.waitForTimeout(800);
      await page.locator("[data-tabela-mensal]").first().scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    } }],
  "fluxo-mensal-barra": [{ nome: "fluxo-mensal-barra", rota: "/financeiro/fluxo-caixa?visao=mensal&ano=2026", larguras: [1366] }],
  // Vencimento original (decisão 1 do Edione, 12/12; só 1366): o 16º Mais filtros, e a lista de 01 a 10/12 por ele
  // (antes: o parâmetro não existia e a lista vinha inteira; depois: só as contas com o vencimento original no período)
  "extrato-venc-original-menu": [{ nome: "extrato-venc-original-menu", rota: "/financeiro/extrato", larguras: [1366],
    antes: async (page) => { await page.locator("[data-mais-filtros]:visible").first().click(); await page.waitForTimeout(800); } }],
  "extrato-venc-original": [{ nome: "extrato-venc-original", rota: "/financeiro/extrato?vencOrigDe=2026-12-01&vencOrigAte=2026-12-10", larguras: [1366] }],
  // Os cards seguem os Mais filtros (pedido de 11/12, item 2; só 1366): Tipo = Despesa (antes: os cards com as
  // receitas do período inteiro; depois: só as despesas, como a lista)
  "extrato-cards-filtro": [{ nome: "extrato-cards-filtro", rota: "/financeiro/extrato?tipo=DESPESA", larguras: [1366] }],
  "extrato-colunas": [{ nome: "extrato-colunas", rota: "/financeiro/extrato", larguras: [1366],
    antes: (page) => colunasNovasDoExtrato(page, true),
    limpar: (page) => colunasNovasDoExtrato(page, false) }],
  // O clique numa receita: o painel comum "Detalhes da receita" por cima da lista (antes: ia para o Contas a receber)
  "extrato-painel": [{ nome: "extrato-painel", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => { await abrirReceita(page, "extrato", ["r-", "ar-"]); } }],
  "competencia-painel": [{ nome: "competencia-painel", rota: "/financeiro/competencia", larguras: [1366, 390],
    antes: async (page) => { await abrirReceita(page, "competencia", ["cr-"]); } }],
  // PR 6: o clique numa despesa abre o painel comum "Detalhes da despesa" (antes: ia para a página da despesa)
  "extrato-despesa": [{ nome: "extrato-despesa", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => { await abrirReceita(page, "extrato", ["p-", "ap-"]); } }],
  "extrato-despesa-editar": [{ nome: "extrato-despesa-editar", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => {
      const sel = '[data-linha-extrato^="ap-"]:visible, [data-cartao-linha^="ap-"]:visible';
      const linha = page.locator(sel).first();
      await linha.scrollIntoViewIfNeeded();
      await linha.locator('button[aria-label="Ações do lançamento"]').click(); await page.waitForTimeout(500);
      await page.locator('[data-item="editar-lancamento"]:visible').first().click();
      await page.locator("[data-painel-editar] [data-editar-conta]").waitFor({ timeout: 120_000 }).catch(() => {});
      await page.waitForTimeout(3000);
    } }],
  "competencia-despesa": [{ nome: "competencia-despesa", rota: "/financeiro/competencia", larguras: [1366, 390],
    antes: async (page) => { await abrirReceita(page, "competencia", ["cp-"]); } }],
  "conta-saldo": [{ nome: "conta-saldo", rota: "/financeiro/contas-financeiras", larguras: [1366, 390],
    antes: async (page) => {
      await page.locator("[data-editar-conta]:visible").first().click(); await page.waitForURL(/\/editar$/, { timeout: 240_000 }); await page.waitForTimeout(2500);
      await page.locator("[data-acoes-conta]:visible").first().click(); await page.waitForTimeout(300);
      await page.locator('[data-menu-item="editar-saldo-conta"], button:has-text("Editar saldo da conta")').first().click(); await page.waitForTimeout(500);
      await page.locator('[data-campo="saldoHoje"]').fill("95.000,00"); await page.waitForTimeout(500);
    } }],
  // Ações em lote do Extrato: uma receita e uma despesa em aberto marcadas, o menu aberto (as seis do CA, na ordem)
  "extrato-lote": [{ nome: "extrato-lote", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => { await marcarAbertas(page); await page.locator("[data-acoes-lote]").click(); await page.waitForTimeout(600); } }],
  // ... e Marcar como agendado: a despesa entra; a receita fica de fora, com o motivo
  "extrato-lote-agendar": [{ nome: "extrato-lote-agendar", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => {
      await marcarAbertas(page); await page.locator("[data-acoes-lote]").click(); await page.waitForTimeout(400);
      await page.locator('[data-acao-lote="agendar"]').click(); await page.waitForTimeout(1200);
    } }],
  // Contas a receber: o menu "Mais filtros" aberto (os 12 do CA, na ordem dele) e o menu de Ações em lote aberto
  // Contas a pagar (passagem, item 13; só 1366): o Mais filtros com a Data de cadastro, e o filtro Data do lançamento
  // de dezembro (antes: a data de criação, todas as 27; depois: a competência, 7)
  // Itens 10 e 13 (prints do CA de 11/12): o Relatórios ▾ do pagar e da Competência abertos, e a relação da Competência
  "pagar-relatorios": [{ nome: "pagar-relatorios", rota: "/financeiro/contas-pagar", larguras: [1366],
    antes: async (page) => { await page.locator("[data-relatorios]:visible").first().click(); await page.waitForTimeout(800); } }],
  "competencia-relatorios": [{ nome: "competencia-relatorios", rota: "/financeiro/competencia", larguras: [1366],
    antes: async (page) => { await page.locator("[data-relatorios]:visible").first().click(); await page.waitForTimeout(800); } }],
  // Relatórios ▾ › Relação de contas a receber/pagar (13/12): antes, "Qual relação?" (o PDF de um lado); depois, a tela
  // da Relação pela competência, no mês da tela. No receber e no pagar, a Relação só daquele lado, no mês da lista
  "competencia-relacao": [{ nome: "competencia-relacao", rota: "/financeiro/competencia", larguras: [1366],
    antes: async (page) => { await relacaoPeloMenu(page); } }],
  "receber-relacao": [{ nome: "receber-relacao", rota: "/financeiro/contas-receber", larguras: [1366],
    antes: async (page) => { await relacaoPeloMenu(page); } }],
  "pagar-relacao": [{ nome: "pagar-relacao", rota: "/financeiro/contas-pagar", larguras: [1366],
    antes: async (page) => { await relacaoPeloMenu(page); } }],
  "pagar-filtros": [{ nome: "pagar-filtros", rota: "/financeiro/contas-pagar?periodo=todos", larguras: [1366],
    antes: async (page) => { await page.locator("[data-mais-filtros]:visible").first().click(); await page.waitForTimeout(800); } }],
  "pagar-lancamento": [{ nome: "pagar-lancamento", rota: "/financeiro/contas-pagar?periodo=todos&lancDe=2026-12-01&lancAte=2026-12-31", larguras: [1366] }],
  // Importar ▾ do pagar e a importação de despesas por planilha (a prévia com uma planilha fictícia)
  "pagar-importar": [{ nome: "pagar-importar", rota: "/financeiro/contas-pagar", larguras: [1366],
    antes: async (page) => { await page.locator("[data-importar]:visible").first().click(); await page.waitForTimeout(800); } }],
  "pagar-importar-pagina": [{ nome: "pagar-importar-pagina", rota: "/financeiro/contas-pagar/importar", larguras: [1366] }],
  "pagar-importar-previa": [{ nome: "pagar-importar-previa", rota: "/financeiro/contas-pagar/importar", larguras: [1366],
    antes: async (page) => {
      const csv = [
        "fornecedor;descricao;valor;vencimento;categoria;data_do_pagamento",
        ";Tarifa bancária de dezembro;12,50;15/12/2026;Tarifas Bancárias;",
        ";Combustível da frota;1.500,00;20/12/2026;Combustíveis;",
        ";Aluguel do galpão;3.200,00;10/12/2026;Aluguel;10/12/2026",
        ";Linha sem categoria;99,90;10/12/2026;;",
      ].join("\n");
      await page.locator('input[type="file"]').first().setInputFiles({ name: "despesas-ficticias.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
      await page.waitForTimeout(6000);
    } }],
  "receber-filtros": [{ nome: "receber-filtros", rota: "/financeiro/contas-receber", larguras: [1366, 390],
    antes: async (page) => { await page.locator("[data-mais-filtros]:visible").first().click(); await page.waitForTimeout(800); } }],
  "receber-lote": [{ nome: "receber-lote", rota: "/financeiro/contas-receber", larguras: [1366, 390],
    antes: async (page) => {
      const caixas = page.locator("[data-escolher-conta]:visible");
      for (const i of [0, 1]) { await caixas.nth(i).scrollIntoViewIfNeeded(); await caixas.nth(i).click(); await page.waitForTimeout(300); }
      await page.locator("[data-acoes-lote]:visible").first().click(); await page.waitForTimeout(600);
    } }],
  // Lote com o Editar (passagem, "Próximo passo" 2; só 1366): 1 conta marcada e o menu aberto (o Editar antes do
  // Cancelar), e o clique no Editar (o Editar da conta por cima do detalhe). O receber mostra a "Forma de recebimento"
  "receber-lote1": [{ nome: "receber-lote1", rota: "/financeiro/contas-receber", larguras: [1366],
    antes: async (page) => { await marcarUma(page); await page.locator("[data-acoes-lote]:visible").first().click(); await page.waitForTimeout(600); } }],
  "receber-lote-editar": [{ nome: "receber-lote-editar", rota: "/financeiro/contas-receber", larguras: [1366],
    antes: async (page) => { await marcarUma(page); await abrirEditarDoLote(page); } }],
  "pagar-lote1": [{ nome: "pagar-lote1", rota: "/financeiro/contas-pagar", larguras: [1366],
    antes: async (page) => { await marcarUma(page); await page.locator("[data-acoes-lote]:visible").first().click(); await page.waitForTimeout(600); } }],
  "pagar-valor-parcela": [{ nome: "pagar-valor-parcela", rota: "/financeiro/contas-pagar?periodo=todos", larguras: [1366],
    antes: async (page) => { await page.locator("[data-mais-filtros]:visible").first().click(); await page.waitForTimeout(800); } }],
  "pagar-lote-editar": [{ nome: "pagar-lote-editar", rota: "/financeiro/contas-pagar?card=A_VENCER", larguras: [1366],
    antes: async (page) => { await marcarUma(page); await abrirEditarDoLote(page); } }],
  // "Descartar edições?" (passagem, "Próximo passo" 3; só 1366): a Nova despesa com a descrição digitada e o Esc
  // (antes: o Esc não fazia nada; depois: a pergunta do Conta Azul). O Voltar faz o mesmo
  "despesa-descartar": [{ nome: "despesa-descartar", rota: "/financeiro/contas-pagar/nova", larguras: [1366],
    antes: async (page) => {
      const desc = page.locator('[data-campo-nome="descricao"] input').first();
      await desc.click(); await desc.fill("Aluguel do galpão"); await page.waitForTimeout(400);
      await page.keyboard.press("Escape"); await page.waitForTimeout(1000);
    } }],
  // O mesmo no Editar empilhado no detalhe (pedido de 11/12, item 2; só 1366): a descrição mudada e o Esc (antes:
  // fechava e perdia o que foi digitado; depois: "Descartar edições?")
  "pagar-editar-descartar": [{ nome: "pagar-editar-descartar", rota: "/financeiro/contas-pagar?card=A_VENCER", larguras: [1366],
    antes: async (page) => {
      await marcarUma(page); await abrirEditarDoLote(page);
      const desc = page.locator('[data-painel-editar] [data-campo-nome="descricao"] input').first();
      await desc.click(); await desc.fill("Peças do compressor — revisado"); await page.waitForTimeout(400);
      await page.keyboard.press("Escape"); await page.waitForTimeout(1000);
    } }],
  "receber-editar-descartar": [{ nome: "receber-editar-descartar", rota: "/financeiro/contas-receber", larguras: [1366],
    antes: async (page) => {
      await marcarUma(page); await abrirEditarDoLote(page);
      const desc = page.locator('[data-painel-editar] input[aria-label="Descrição"]').first();
      await desc.click(); await desc.fill("Manutenção preventiva — revisado"); await page.waitForTimeout(400);
      await page.keyboard.press("Escape"); await page.waitForTimeout(1000);
    } }],
  // Importar ▾ (passagem, item 3): no Extrato e na Competência, o menu aberto (antes: o topo sem ele), e a importação
  // aberta pelo Extrato (o voltar leva ao Extrato)
  "extrato-importar": [{ nome: "extrato-importar", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => { const m = page.locator("[data-importar]:visible"); if (await m.count()) { await m.first().click(); await page.waitForTimeout(600); } } }],
  "competencia-importar": [{ nome: "competencia-importar", rota: "/financeiro/competencia", larguras: [1366, 390],
    antes: async (page) => { const m = page.locator("[data-importar]:visible"); if (await m.count()) { await m.first().click(); await page.waitForTimeout(600); } } }],
  "importar-do-extrato": [{ nome: "importar-do-extrato", rota: "/financeiro/contas-receber/importar?de=extrato", larguras: [1366, 390] }],
  // Relatórios (docs/financeiro/relatorios.md): o Relatórios ▾ do Extrato e do Contas a receber (no celular, o menu do
  // topo do receber), a página com os grupos fechados, dois grupos abertos com uma estrela, e a aba Favoritos
  "extrato-relatorios": [{ nome: "extrato-relatorios", rota: "/financeiro/extrato", larguras: [1366, 390],
    antes: async (page) => { await page.locator("[data-relatorios]:visible").first().click(); await page.waitForTimeout(600); } }],
  "receber-relatorios": [{ nome: "receber-relatorios", rota: "/financeiro/contas-receber", larguras: [1366, 390],
    antes: async (page) => {
      const gatilho = page.locator("[data-relatorios]:visible");
      if (await gatilho.count()) await gatilho.first().click();
      else await page.locator('[data-menu-topo-celular] button[aria-label="Mais opções"]').click();
      await page.waitForTimeout(600);
    } }],
  relatorios: [{ nome: "relatorios", rota: "/financeiro/relatorios", larguras: [1366, 390] }],
  "relatorios-abertos": [{ nome: "relatorios-abertos", rota: "/financeiro/relatorios", larguras: [1366, 390],
    antes: async (page) => {
      for (const g of ["fluxo-caixa", "analise-financeira"]) await page.locator(`[data-abrir-grupo="${g}"]`).click();
      await favoritar(page, "fluxo-mensal");
    } }],
  // A Relação de contas a receber/pagar como a do CA (prints r01 a r06, 13/12; só 1366): o grupo Análise financeira da
  // página, a tabela dinâmica recolhida, aberta no primeiro dia e na primeira descrição, e o chip "A pagar ou a receber"
  "relatorios-analise": [{ nome: "relatorios-analise", rota: "/financeiro/relatorios", larguras: [1366],
    antes: async (page) => { await page.locator('[data-abrir-grupo="analise-financeira"]').click(); await page.waitForTimeout(400); } }],
  "relacao-contas": [{ nome: "relacao-contas", rota: "/financeiro/relatorios/relacao-contas", larguras: [1366] }],
  "relacao-contas-aberta": [{ nome: "relacao-contas-aberta", rota: "/financeiro/relatorios/relacao-contas", larguras: [1366],
    antes: async (page) => {
      await page.locator("[data-abrir-nivel]").first().click(); await page.waitForTimeout(300);
      await page.locator('[data-nivel="1"] [data-abrir-nivel]').first().click(); await page.waitForTimeout(400);
    } }],
  "relacao-contas-lados": [{ nome: "relacao-contas-lados", rota: "/financeiro/relatorios/relacao-contas", larguras: [1366],
    antes: async (page) => { await page.locator("[data-chip-lados]").click(); await page.waitForTimeout(400); } }],
  // Os chips Origem do lançamento, Categoria e Centro de custo (print r01 do CA; a lista igual à do r06): a Categoria
  // aberta, e a relação com uma categoria aplicada
  "relacao-contas-categoria": [{ nome: "relacao-contas-categoria", rota: "/financeiro/relatorios/relacao-contas", larguras: [1366],
    antes: async (page) => { await page.locator('[data-chip="categorias"]').click(); await page.waitForTimeout(400); } }],
  "relacao-contas-chips": [{ nome: "relacao-contas-chips", rota: "/financeiro/relatorios/relacao-contas", larguras: [1366],
    antes: async (page) => {
      await page.locator('[data-chip="categorias"]').click(); await page.waitForTimeout(300);
      await page.locator('[data-painel-chip="categorias"] [data-chip-todos]').click();
      await page.locator('[data-painel-chip="categorias"] [data-opcao]').first().click();
      await page.locator('[data-painel-chip="categorias"] [data-aplicar-chip]').click();
      await page.waitForURL(/categorias=/, { timeout: 120_000 }); await page.waitForTimeout(2500);
    } }],
  // A engrenagem de cada nível (prints r01 a r03 do CA): a da descrição aberta, e a relação com ela de Z a A
  "relacao-contas-engrenagem": [{ nome: "relacao-contas-engrenagem", rota: "/financeiro/relatorios/relacao-contas", larguras: [1366],
    antes: async (page) => {
      await page.locator("[data-abrir-nivel]").first().click(); await page.waitForTimeout(300);
      await page.locator('[data-engrenagem-nivel="1"]').click(); await page.waitForTimeout(400);
    } }],
  "relacao-contas-za": [{ nome: "relacao-contas-za", rota: "/financeiro/relatorios/relacao-contas?ordem0=za", larguras: [1366],
    antes: async (page) => { await page.locator("[data-abrir-nivel]").first().click(); await page.waitForTimeout(400); } }],
  // O Exportar ▾ da relação (print r03 do CA): Imprimir, CSV e XLS
  "relacao-contas-exportar": [{ nome: "relacao-contas-exportar", rota: "/financeiro/relatorios/relacao-contas", larguras: [1366],
    antes: async (page) => { await page.locator("[data-exportar-relacao]").click(); await page.waitForTimeout(400); } }],
  // Os relatórios da decisão 2 (pedido de 11/12, item 3; só 1366): a página com o grupo de cada um aberto (antes: sem
  // ele) e o relatório aberto, com Expandir tudo e a análise vertical (antes: a tela não existia)
  "relatorios-dre": [{ nome: "relatorios-dre", rota: "/financeiro/relatorios", larguras: [1366],
    antes: async (page) => { const g = page.locator('[data-abrir-grupo="dre"]'); if (await g.count()) await g.click(); } }],
  "relatorio-dre": [{ nome: "relatorio-dre", rota: "/financeiro/relatorios/dre?ano=2026", larguras: [1366],
    antes: async (page) => {
      if (!(await page.locator("[data-tabela-dre]").count())) return;
      await page.locator('[data-expandir="menu"]').first().click(); await page.waitForTimeout(400);
      await page.locator('[data-item="expandir-tudo"]').first().click(); await page.waitForTimeout(400);
      await page.locator("[data-analise-vertical]").check(); await page.waitForTimeout(400);
    } }],
  "relatorios-visao-caixa": [{ nome: "relatorios-visao-caixa", rota: "/financeiro/relatorios", larguras: [1366],
    antes: async (page) => { const g = page.locator('[data-abrir-grupo="visao-caixa"]'); if (await g.count()) await g.click(); } }],
  "relatorio-visao-caixa": [{ nome: "relatorio-visao-caixa", rota: "/financeiro/relatorios/visao-de-caixa?ano=2026", larguras: [1366],
    antes: async (page) => {
      if (!(await page.locator("[data-tabela-dre]").count())) return;
      await page.locator('[data-expandir="menu"]').first().click(); await page.waitForTimeout(400);
      await page.locator('[data-item="expandir-tudo"]').first().click(); await page.waitForTimeout(400);
      await page.locator("[data-analise-horizontal]").check(); await page.waitForTimeout(400);
    } }],
  "relatorios-favoritos": [{ nome: "relatorios-favoritos", rota: "/financeiro/relatorios", larguras: [1366, 390],
    antes: async (page) => {
      await page.locator('[data-abrir-grupo="fluxo-caixa"]').click();
      await favoritar(page, "fluxo-mensal");
      await page.locator('[data-aba="favoritos"]').click(); await page.waitForTimeout(500);
    } }],
  // Os do operacional (decisão 2): o grupo Serviços aberto na página Relatórios (antes: a página sem ele)
  "relatorios-servicos": [{ nome: "relatorios-servicos", rota: "/financeiro/relatorios", larguras: [1366],
    antes: async (page) => {
      const g = page.locator('[data-abrir-grupo="servicos"]');
      if (await g.count()) { await g.click(); await page.waitForTimeout(500); }
    } }],
  // Cumprimento de prazos (decisão 2): o grupo Serviços aberto na página Relatórios (antes: a página sem ele)
  "relatorios-cumprimento": [{ nome: "relatorios-cumprimento", rota: "/financeiro/relatorios", larguras: [1366],
    antes: async (page) => {
      const g = page.locator('[data-abrir-grupo="servicos"]');
      if (await g.count()) { await g.click(); await page.waitForTimeout(500); }
    } }],
  // Análise de inadimplentes (decisão 2): o Relatórios ▾ do receber com ela primeiro, e a análise com o cliente que mais
  // deve aberto
  "receber-relatorios-inadimplentes": [{ nome: "receber-relatorios-inadimplentes", rota: "/financeiro/contas-receber", larguras: [1366],
    antes: async (page) => { await page.locator("[data-relatorios]:visible").first().click(); await page.waitForTimeout(600); } }],
  "relatorio-inadimplentes": [{ nome: "relatorio-inadimplentes", rota: "/financeiro/relatorios/inadimplentes", larguras: [1366],
    antes: async (page) => {
      const abrir = page.locator("[data-abrir-cliente]");
      if (await abrir.count()) { await abrir.first().click(); await page.waitForTimeout(500); }
    } }],
  // Nova despesa e Nova receita no desenho do CA (a11 e a12): o alto do formulário e a Condição de pagamento
  "nova-despesa": [{ nome: "nova-despesa", rota: "/financeiro/contas-pagar/nova", larguras: [1366],
    antes: async (page) => { await page.waitForTimeout(1500); } }],
  "nova-despesa-condicao": [{ nome: "nova-despesa-condicao", rota: "/financeiro/contas-pagar/nova", larguras: [1366],
    antes: async (page) => {
      await page.waitForTimeout(1500);
      await page.locator('[data-bloco="condicao"]').evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(400);
    } }],
  "nova-receita": [{ nome: "nova-receita", rota: "/financeiro/contas-receber/nova", larguras: [1366],
    antes: async (page) => { await page.waitForTimeout(1500); } }],
  menu: [{ nome: "menu", rota: "/financeiro/historico", larguras: [1366],
    antes: async (page) => { await page.locator('a[href="/financeiro/historico"]').first().scrollIntoViewIfNeeded().catch(() => {}); } }],
  // Despesa de campo paga pela empresa (decisão de 12/12): a aprovação escolhe a conta ou o cartão e a conta nasce já
  // paga. Precisa de uma despesa a aprovar paga com o cartão da empresa (id prt-desp-1) na demonstração.
  "despesa-empresa-aprovar": [{ nome: "despesa-empresa-aprovar", rota: "/financeiro/despesas-campo", larguras: [1366],
    antes: async (page) => {
      await page.locator("[data-despesa-campo=prt-desp-1] [data-aprovar]").click();
      // Antes da leva não havia prévia nesta janela; depois, espera as contas chegarem (a rota compila no 1º acesso)
      await page.locator("[data-previa-empresa], [data-previa-falhou]").first().waitFor({ timeout: 120_000 }).catch(() => {});
      await page.waitForTimeout(800);
    } }],
  "despesa-empresa-aprovada": [{ nome: "despesa-empresa-aprovada", rota: "/financeiro/despesas-campo?situacao=APROVADA", larguras: [1366],
    antes: async (page) => { await page.locator("[data-despesa-campo=prt-desp-1] [data-ver-detalhes]").click(); await page.waitForTimeout(1500); } }],
  // Desaprovar a aprovada estorna a conta gerada (regra 3): a janela com o efeito e o aviso do estorno. Antes do PR não
  // havia o botão: o print mostra a linha da aprovada. Só abre a janela (não desaprova: a demonstração não muda).
  "despesa-desaprovar": [{ nome: "despesa-desaprovar", rota: "/financeiro/despesas-campo?situacao=APROVADA", larguras: [1366],
    antes: async (page) => {
      // A lista compila no 1º acesso: espera a linha antes de procurar o botão
      await page.locator("[data-despesa-campo=prt-desp-1]").waitFor({ timeout: 120_000 }).catch(() => {});
      const botao = page.locator("[data-despesa-campo=prt-desp-1] [data-desaprovar]");
      if (!(await botao.count())) { await page.waitForTimeout(800); return; }
      await botao.click();
      await page.locator("[data-desaprovar-efeito], [data-desaprovar-falhou]").first().waitFor({ timeout: 120_000 }).catch(() => {});
      await page.locator("[data-motivo-desaprovar]").fill("Cupom de outra viagem");
      await page.locator("[data-confirmar-estorno]").check().catch(() => {});
      await page.waitForTimeout(600);
    } }],
  // O escritório exclui a despesa (regra 3): na gaveta, o Excluir abre a janela com o efeito e o aviso do estorno.
  // Antes do PR não havia o Excluir: o print mostra a gaveta. Só abre a janela (a demonstração não muda).
  "despesa-excluir": [{ nome: "despesa-excluir", rota: "/financeiro/despesas-campo?situacao=APROVADA", larguras: [1366],
    antes: async (page) => {
      await page.locator("[data-despesa-campo=prt-desp-1] [data-ver-detalhes]").click({ timeout: 120_000 });
      await page.waitForTimeout(1200);
      const botao = page.locator("[data-gaveta-excluir]");
      if (!(await botao.count())) return;
      await botao.click();
      await page.locator("[data-excluir-efeito], [data-excluir-falhou]").first().waitFor({ timeout: 120_000 }).catch(() => {});
      await page.locator("[data-motivo-excluir]").fill("Lançada na OS errada");
      await page.locator("[data-confirmar-estorno]").check().catch(() => {});
      await page.waitForTimeout(600);
    } }],
  // "Quem pagou" na OS: Empresa (com a conta ou o cartão) ou Técnico (reembolso), na OS-1180 dos dados fictícios
  "os-quem-pagou": [{ nome: "os-quem-pagou", rota: "/ordens/cmxj8na1200ga7d36s40orso2?aba=despesas", larguras: [1366],
    antes: async (page) => {
      await page.locator("[data-adicionar-despesa]").first().click({ timeout: 120_000 });
      await page.locator('[data-campo-despesa="tipo"]').selectOption("COMBUSTIVEL");
      await page.locator('input[data-campo-despesa="valor"]').fill("187,40");
      await page.locator('[data-pagamento-despesa="EMPRESA"]').check();
      // Os colaboradores (e, depois, as contas) chegam por fetch: espera a lista sair do "Carregando…"
      await page.locator('[data-campo-despesa="colaborador"]:not([disabled])').waitFor({ timeout: 60_000 }).catch(() => {});
      // Depois: escolhe o cartão que pagou (antes não havia o seletor)
      const conta = page.locator('[data-campo-despesa="conta"]');
      if (await conta.count()) await conta.selectOption({ label: "Visa final 4821" });
      await page.waitForTimeout(1500);
    } }],
};

/**
 * Liga (ou desliga) no Extrato as colunas Origem do lançamento, Recorrência e Forma de pagamento, pelo que o
 * cabeçalho mostra: só clica na que está do outro jeito (a escolha fica gravada para a pessoa). Sem a coluna no menu
 * (antes do PR), não faz nada.
 */
async function colunasNovasDoExtrato(page, ligar) {
  const titulos = { origem: "Origem do lançamento", recorrencia: "Recorrência", forma: "Forma de pagamento" };
  await page.locator("[data-colunas-menu]:visible").first().click(); await page.waitForTimeout(400);
  for (const [id, titulo] of Object.entries(titulos)) {
    const op = page.locator(`[data-coluna-opcao="${id}"]`);
    if (!(await op.count())) continue;
    const visivel = (await page.locator("[data-tabela-extrato] thead th").filter({ hasText: titulo }).count()) > 0;
    if (visivel !== ligar) { await op.click(); await page.waitForTimeout(400); }
  }
  await page.keyboard.press("Escape");
  // A preferência vai para o servidor depois de um instante
  await page.waitForTimeout(1500);
}

/** A estrela de um relatório marcada (sem desmarcar o que já estava: o favorito fica guardado para a pessoa) */
async function favoritar(page, id) {
  const estrela = page.locator(`[data-favoritar-relatorio="${id}"]`).first();
  if ((await estrela.getAttribute("aria-pressed")) !== "true") await estrela.click();
  await page.waitForTimeout(600);
}

/** Marca a primeira receita e a primeira despesa em aberto visíveis (a caixa de marcar da linha ou do cartão) */
async function marcarAbertas(page) {
  for (const p of ["ar-", "ap-"]) {
    const caixa = page.locator(`[data-selecao-linha^="${p}"]:visible`).first();
    await caixa.scrollIntoViewIfNeeded(); await caixa.click(); await page.waitForTimeout(300);
  }
}

/** Marca a primeira conta da lista (receber ou pagar) */
async function marcarUma(page) {
  const caixa = page.locator("[data-tabela-receber] [data-selecao-linha]:visible, [data-tabela-pagar] [data-selecao-linha]:visible").first();
  await caixa.scrollIntoViewIfNeeded(); await caixa.click(); await page.waitForTimeout(300);
}

/** Abre o "Ações em lote" e clica no Editar (quando existe: no "antes" não há) */
async function abrirEditarDoLote(page) {
  await page.locator("[data-acoes-lote]:visible").first().click(); await page.waitForTimeout(500);
  const editar = page.locator('[data-acao-lote="editar"]');
  if (await editar.count()) {
    await editar.click();
    await page.waitForTimeout(500);
    await page.waitForFunction(() => !document.querySelector("[data-carregando-editar], [data-carregando-detalhe]"), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1200);
  }
}

/** Abre o menu Ações da primeira despesa conciliada visível (a linha "p-" com o ícone de conciliada) */
async function acoesDaConciliada(page) {
  const sel = '[data-linha-extrato^="p-"]:has([data-conciliada]):visible, [data-cartao-linha^="p-"]:has([data-conciliada]):visible';
  const linha = page.locator(sel).first();
  await linha.scrollIntoViewIfNeeded();
  await linha.locator('button[aria-label="Ações do lançamento"]').click(); await page.waitForTimeout(500);
}

/** Relatórios ▾ › Relação de contas a receber/pagar: o item abre a tela da Relação (antes do PR dela, a janela ou o PDF) */
async function relacaoPeloMenu(page) {
  await page.locator("[data-relatorios]:visible").first().click(); await page.waitForTimeout(500);
  const item = page.locator('[data-menu-acoes] [data-item="relacao"]');
  if (!(await item.count())) return;
  await item.first().click();
  await page.waitForURL(/relacao-contas/, { timeout: 120_000 }).catch(() => {});
  await page.waitForTimeout(2500);
}

/** Clica (como a pessoa) na primeira receita da lista: a linha da tabela no computador, o cartão no celular */
async function abrirReceita(page, tela, prefixos) {
  const sel = prefixos.flatMap((p) => [`[data-linha-${tela}^="${p}"]:visible td:nth-child(3)`, `[data-cartao-linha^="${p}"]:visible a`]).join(", ");
  await page.locator(sel).first().click();
  await page.waitForTimeout(6000);
}

const browser = await chromium.launch();
try {
  for (const [id, shots] of Object.entries(TELAS)) {
    if (pedidas.size && !pedidas.has(id)) continue;
    for (const s of shots) {
      for (const w of s.larguras.filter((l) => l >= 1366)) {
        const ctx = await browser.newContext({ viewport: { width: w, height: w > 500 ? 768 : 844 }, deviceScaleFactor: 2 });
        const page = await ctx.newPage();
        await page.goto(`${URL_BASE}/login`, { waitUntil: "load", timeout: 240_000 });
        await page.fill('input[type="email"]', QUEM.email);
        await page.fill('input[type="password"]', QUEM.senha);
        await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 240_000 }), page.click('button[type="submit"]')]);
        if (id === "preparar") { await page.request.post(`${URL_BASE}/api/categorias-financeiras/plano-padrao`); await ctx.close(); continue; }
        await page.goto(`${URL_BASE}${s.rota}`, { waitUntil: "load", timeout: 240_000 });
        await page.waitForFunction(() => !document.body.innerText.includes("Carregando") && !document.querySelector(".animate-pulse"), null, { timeout: 60_000 }).catch(() => {});
        await page.waitForTimeout(2500);
        if (s.antes) await s.antes(page);
        // O selo do modo de desenvolvimento do Next (só no servidor local) não entra no print
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" }).catch(() => {});
        const arquivo = join(PASTA, `${prefixo}-${s.nome}-${w}.png`);
        await page.screenshot({ path: arquivo, fullPage: false });
        console.log(arquivo);
        // Desfaz o que o print mudou e fica gravado (a preferência de colunas do usuário da demonstração)
        if (s.limpar) await s.limpar(page);
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
