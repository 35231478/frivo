// Página da conta e conciliação do extrato. Lê o Banco Aurora (semente c.ts) e só grava na Conta de testes do extrato e na Caixa Horizonte.

const hoje = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const passado = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth() - 1, 1));
/** O mês da semente ("AAAA-MM") e um dia dele */
const MES = passado.toISOString().slice(0, 7);
const br = (d) => `${String(d).padStart(2, "0")}/${MES.slice(5)}/${MES.slice(0, 4)}`;
const LISTA = "/financeiro/contas-financeiras", AURORA = "Banco Aurora", TESTES = "Conta de testes do extrato", HORIZONTE = "Caixa Horizonte";
const numero = (s) => Number(String(s).replace(/−/g, "-").replace(/[^\d,-]/g, "").replace(",", "."));

const rotas = {};
/** A rota da conta, achada pelo nome na lista de contas financeiras */
async function rotaDaConta(t, nome) {
  if (!rotas[nome]) {
    await t.ir(LISTA);
    const href = await t.pg.evaluate((n) => [...document.querySelectorAll("a[href*='/contas-financeiras/']")].find((a) => a.closest("tr, li")?.innerText.includes(n))?.getAttribute("href"), nome);
    t.certo(href, `a conta ${nome} não está na lista (rode a semente c.ts)`);
    rotas[nome] = href.split("?")[0].replace(/\/editar$/, "");
  }
  return rotas[nome];
}
const abrir = async (t, nome = AURORA, aba = "pendentes") => t.ir(`${await rotaDaConta(t, nome)}?mes=${MES}&aba=${aba}`);
const nasMovimentacoes = (faz) => async (t) => { await abrir(t, AURORA, "movimentacoes"); await faz(t); };
const nasPendentes = (faz) => async (t) => { await abrir(t); await faz(t); };
const par = (t, texto) => t.achar("[data-par]").filter({ has: t.pg.locator("[data-linha-banco]", { hasText: texto }) }).first();
const cor = (l, p) => l.evaluate((e, p) => getComputedStyle(e)[p], p);
const VERDE = /^rgb\((\d+), (\d+), (\d+)\)$/;
const ehVerde = (c) => { const m = c.match(VERDE); return !!m && +m[2] > +m[1] && +m[2] > +m[3]; };
const ehVermelho = (c) => { const m = c.match(VERDE); return !!m && +m[1] > 1.5 * +m[2] && +m[1] > 1.5 * +m[3]; };
const ehAmarelo = (c) => { const m = c.match(VERDE); return !!m && +m[1] > +m[3] + 5 && +m[2] > +m[3] + 5; };
const ehAzulado = (c) => { const m = c.match(VERDE); return !!m && +m[3] > +m[1] + 5; };
const toast = async (t, re) => { await t.pg.locator("body").getByText(re).first().waitFor({ timeout: 5000 }).catch(() => t.certo(false, `não apareceu o aviso ${re}`)); };
/** A dica do ⓘ, com o mouse em cima */
async function dica(t, rotulo) {
  const b = t.achar(`button[aria-label="Ajuda: ${rotulo}"]`).first();
  t.certo(await b.count(), `não há ⓘ em ${rotulo}`);
  await b.hover(); await t.pg.waitForTimeout(350);
  const s = await t.textos("[role=tooltip]");
  await t.pg.mouse.move(5, 895);
  return s.join(" ");
}

/* ───── A conta de testes: o que o robô importa e concilia ───── */
const pedir = (t, url, corpo, method = "POST") => t.pg.evaluate(async ([url, corpo, method]) => {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }); return r.ok;
}, [url, corpo, method]);
/** Desfaz o que uma conferência anterior deixou conciliado e arquiva as linhas pendentes */
async function limparTestes(t) {
  await abrir(t, TESTES, "movimentacoes");
  const linhas = await t.achar("[data-linha-dia]").evaluateAll((l) => l.filter((e) => e.querySelector("[data-lado-banco]")).map((e) => ({ id: e.querySelector("[data-abrir-lancamento]")?.dataset.abrirLancamento, texto: e.querySelector("[data-lado-frivo]").innerText })));
  // O que é da semente volta a em aberto; o que o robô criou é excluído
  for (const l of linhas) if (l.id) await pedir(t, "/api/financeiro/conciliacao/desfazer", { movimento: l.id, modo: /outra conta|para revisar|agendada/.test(l.texto) ? "ESTORNAR" : "EXCLUIR" });
  await abrir(t, TESTES);
  const ids = await t.achar("[data-par]").evaluateAll((l) => l.map((e) => e.dataset.par));
  if (ids.length) { await pedir(t, "/api/financeiro/conciliacao/itens", { acao: "arquivar", ids }); await abrir(t, TESTES); }
}
let vez = Date.now() % 1e8;
const unico = (s) => `${s} ${(vez++).toString(36).toUpperCase()}`;
/** Um valor que quase nunca se repete: a linha não acha par por acaso */
const valorUnico = () => 1000 + (vez++ % 8000) + 0.37;
const ofx = (linhas) => ({
  name: `robo-${vez}.ofx`, mimeType: "application/x-ofx",
  buffer: Buffer.from(`OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nENCODING:UTF-8\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKACCTFROM><BANKID>999<ACCTID>98765-4<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST><DTSTART>${MES.replace("-", "")}01<DTEND>${MES.replace("-", "")}28
${linhas.map((l) => `<STMTTRN><TRNTYPE>${l.valor < 0 ? "DEBIT" : "CREDIT"}<DTPOSTED>${MES.replace("-", "")}${String(l.dia).padStart(2, "0")}<TRNAMT>${l.valor.toFixed(2)}<FITID>robo${vez++}<MEMO>${l.texto}</STMTTRN>`).join("\n")}\n</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>\n`),
});
/** Importa pela janela e deixa a tela no resultado da importação */
async function importar(t, linhas) {
  await t.clicar("[data-acoes-conta=menu]"); await t.clicar("[role=menuitem]", /^Importar extrato/);
  await t.pg.locator("[data-arquivo-ofx]").setInputFiles(ofx(linhas));
  await t.clicar("[data-importar]");
  await t.achar("[data-importacao-feita]").first().waitFor({ timeout: 10_000 });
}
const comLinhas = async (t, linhas) => { await limparTestes(t); await importar(t, linhas); await t.clicar("[data-ver-pendentes]"); await t.pronta(300); };
async function escolherCategoria(t, dentro, nome) {
  await t.clicar(dentro); await t.pg.keyboard.type(nome); await t.pg.waitForTimeout(250);
  await t.clicar("[role=option], [data-opcao]", nome);
}
const abrirConfiguracao = async (t, aba) => {
  await t.clicar("[data-acoes-conta=menu]"); await t.clicar("[role=menuitem]", "Configurar conciliação automática");
  if (aba) await t.clicar(`[data-aba-configurar=${aba}]`);
  await t.pronta();
};
async function chave(t, nome, ligada) {
  await abrirConfiguracao(t, "preferencias");
  const c = t.achar(`[data-chave=${nome}]`).first();
  if ((await c.getAttribute("aria-checked")) !== String(ligada)) await c.click();
  await t.clicar("[data-salvar-preferencias]"); await t.pronta();
}
const doPesquisar = async (t, texto) => { await par(t, texto).locator("[data-buscar-lancamento], [data-buscar-outro]").first().click(); await t.achar("[data-lista-buscar] tbody tr").first().waitFor(); await t.pronta(500); };
async function desfazerPelaLinha(t, texto) {
  const itens = await t.menu(t.achar("[data-linha-dia]", texto).first().locator("button"), /^\s*Ações\s*$/);
  t.certo(itens.includes("Desfazer conciliação"), `as Ações da linha não têm Desfazer conciliação: ${itens.join(", ")}`);
  await t.clicar("[role=menuitem]", "Desfazer conciliação"); await t.achar("[data-cartoes-desfazer]").first().waitFor({ timeout: 6000 });
}
const linhaDaBusca = (t, texto) => t.achar("[data-lista-buscar] tbody tr", texto).first();

export default [{
  id: "pagina-da-conta", nome: "Página da conta", rota: `${LISTA}?q=Banco+Aurora`,
  retrato: {
    antes: (t) => abrir(t, AURORA, "movimentacoes"),
    menus: [["Ações da conta", "[data-acoes-conta=menu]"], ["Ações da linha", "[data-linha-dia] button", /^\s*Ações\s*$/]],
    cliques: [["Análise por categorias", "[data-analise-categorias]"], ["Conciliações pendentes", "main a", /^Conciliações pendentes/]],
    celular: { cliques: [["Conciliações pendentes", "main a", /^Conciliações pendentes/]] },
  },
  linhas: {
    209: { confere: "A aba Conciliações pendentes traz a quantidade, igual ao contador Todos", rota: null, faz: nasPendentes(async (t) => {
      const aba = (await t.texto("main a[href*='aba=pendentes']")).replace(/(\D)(\d+)$/, "$1 $2").replace("  ", " "), todos = numero((await t.texto("[data-contador=TODOS]")).replace("Todos", ""));
      t.igual(aba, `Conciliações pendentes ${todos}`, "aba"); t.certo(todos > 0, "a semente não deixou pendência");
    }) },
    210: { confere: "Análise por categorias, ao lado de Ações da conta, abre a análise filtrada na conta", rota: null, faz: nasPendentes(async (t) => {
      const [a, b] = [await t.caixa("[data-acoes-conta=menu]"), await t.caixa("main a", "Análise por categorias")];
      t.certo(Math.abs(a.y - b.y) < 6 && b.x > a.x && b.x - (a.x + a.width) < 40, "Análise por categorias não está ao lado de Ações da conta");
      await t.clicar("main a", "Análise por categorias"); await t.pg.waitForURL(/fluxo-caixa\/categorias/, { timeout: 8000 }); await t.pronta();
      t.certo(t.rota().includes(`contas=${rotas[AURORA].split("/").pop()}`), `abriu ${t.rota()}, sem a conta no filtro`);
      await t.temTexto(/análise por categorias/i, "body"); await t.temTexto("Banco Aurora");
    }) },
    211: { confere: "Ações da conta tem Editar saldo da conta e Configurar conciliação automática", rota: null, faz: nasPendentes(async (t) => {
      t.ordem(await t.menu("[data-acoes-conta=menu]"), ["Editar saldo da conta", "Configurar conciliação automática"], "Ações da conta");
      await t.semTexto(/Editar saldo inicial da conta/, "body");
    }) },
    212: { confere: "Editar saldo da conta acerta o saldo ali mesmo", rota: null, faz: async (t) => {
      await abrir(t, HORIZONTE, "movimentacoes");
      const saldo = async () => numero((await t.texto("[data-saldo-atual]")).replace("Saldo atual no Frivo", ""));
      const antes = await saldo(), url = t.rota();
      for (const [novo, espera] of [["4.321,09", 4321.09], [antes.toFixed(2).replace(".", ","), antes]]) {
        await t.clicar("[data-acoes-conta=menu]"); await t.clicar("[role=menuitem]", "Editar saldo da conta");
        t.igual(await t.janela(), "Editar saldo da conta", "janela");
        await t.achar("[data-campo=saldoHoje]").first().fill(novo);
        await t.clicar("[data-salvar-saldo]"); await t.pg.waitForTimeout(500); await t.pronta();
        t.igual(await saldo(), espera, "saldo depois de acertar");
      }
      t.igual(t.rota(), url, "saiu da página da conta");
    } },
    213: { confere: "ⓘ na última importação, no último lançamento importado e no valor pendente", rota: null, faz: nasPendentes(async (t) => {
      for (const r of ["Última importação", "Último lançamento importado", "Valor pendente de conciliação"]) t.certo((await dica(t, r)).length > 20, `o ⓘ de ${r} não abre a explicação`);
    }) },
    214: { confere: "Um cartão por dia que abre e fecha, saldo do Frivo e do banco lado a lado, dia com diferença em amarelo com o valor", rota: null, faz: nasMovimentacoes(async (t) => {
      const dia = t.achar("[data-dia]").filter({ hasText: br(5) }).first();
      t.ordem((await dia.innerText()).split("\n"), ["Saldo no Frivo", "Saldo no banco"], "cartão do dia 5");
      t.certo(await dia.locator("[data-linha-dia]").count() === 2, "o cartão do dia 5 não mostra as duas movimentações");
      await dia.locator("[data-abrir-dia]").click(); t.certo(!(await dia.locator("[data-linha-dia]").count()), "clicar no dia não fecha o cartão");
      await dia.locator("[data-abrir-dia]").click(); t.certo(await dia.locator("[data-linha-dia]").count(), "clicar de novo não abre o cartão");
      t.certo((await dia.getAttribute("data-diferenca")) === null, "o dia 5 bate com o banco e aparece com diferença");
      const difere = t.achar("[data-dia]").filter({ hasText: br(15) }).first();
      t.certo(/Diferença -?\s?R\$ [\d.,]+/.test(await difere.innerText().then((s) => s.replace(/\s+/g, " "))), "o dia 15 não mostra o valor da diferença");
      const c = await cor(difere.locator("> div").first(), "backgroundColor");
      t.certo(ehAmarelo(c), `o dia com diferença não está em amarelo (${c})`);
    }) },
    215: { confere: "Faixa Tudo, Dias sem pendências e Dias com pendências, com a contagem, que filtra", rota: null, faz: nasMovimentacoes(async (t) => {
      const f = await t.textos("[data-filtro-dias]");
      t.igual(f.map((x) => x.replace(/ \d+$/, "")), ["Tudo", "Dias sem pendências", "Dias com pendências"], "faixa");
      const [tudo, sem, com] = f.map((x) => Number(x.match(/\d+$/)?.[0]));
      t.certo(tudo === sem + com && sem > 0 && com > 0, `a contagem não fecha: ${f.join(", ")}`);
      for (const [k, n] of [["SEM", sem], ["COM", com], ["TODOS", tudo]]) { await t.clicar(`[data-filtro-dias=${k}]`); t.igual(await t.quantos("[data-dia]"), n, `dias com o filtro ${k}`); }
    }) },
    216: { confere: "Na mesma linha, a descrição e o valor do Frivo e os do banco", rota: null, faz: nasMovimentacoes(async (t) => {
      const l = t.achar("[data-linha-dia]", "Material de escritório").first();
      const [a, b] = [l.locator("[data-lado-frivo]"), l.locator("[data-lado-banco]")];
      t.certo(await b.count(), "a linha não traz o lançamento do banco");
      t.certo(/Material de escritório[\s\S]*-350,00/.test(await a.innerText()), `lado do Frivo: ${await a.innerText()}`);
      t.certo(/PIX ENVIADO PAPELARIA GIRASSOL[\s\S]*350,00/.test(await b.innerText()), `lado do banco: ${await b.innerText()}`);
      const [ca, cb] = [await a.boundingBox(), await b.boundingBox()];
      t.certo(cb.x >= ca.x + ca.width && cb.y < ca.y + ca.height, "o banco não está ao lado do lançamento");
    }) },
    217: { confere: "Selo Manual, Automática ou Não conciliado em cada linha", rota: null, faz: nasMovimentacoes(async (t) => {
      for (const [texto, selo] of [["Material de escritório", "Manual"], ["Visita técnica da clínica", "Automática"], ["Conserto do portão", "Não conciliado"]])
        t.igual(await t.texto(t.achar("[data-linha-dia]", texto).first().locator("[data-selo]")), selo, `selo de ${texto}`);
      const semSelo = await t.achar("[data-linha-dia]").evaluateAll((l) => l.filter((e) => !e.querySelector("[data-selo]") && !/^Saldo inicial/.test(e.innerText)).map((e) => e.innerText.slice(0, 40)));
      t.igual(semSelo, [], "linhas sem selo");
    }) },
    711: { confere: "O título da página de editar a conta tem o tamanho do de Nova receita", rota: null, faz: async (t) => {
      const titulo = async () => { const h = t.achar("h1, h2").first(); await h.waitFor(); return h.evaluate((e) => { const s = getComputedStyle(e); return `${s.fontSize} ${s.fontWeight}`; }); };
      await t.ir("/financeiro/contas-receber/nova"); const nova = await titulo();
      await t.ir(`${await rotaDaConta(t, AURORA)}/editar`); t.igual(await titulo(), nova, "título de Editar conta");
    } },
    715: { confere: "Conciliar da barra tem o mesmo desenho de Editar, Desvincular e Arquivar", rota: null, faz: nasPendentes(async (t) => {
      const desenho = (s) => t.achar(s).first().evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderColor, c.color, c.fontSize, c.height, c.opacity].join(" "); });
      for (const marcar of [false, true]) {
        if (marcar) await t.clicar("[data-selecionar-todos]");
        const c = await desenho("[data-lote-conciliar]");
        for (const o of ["editar", "desvincular", "arquivar"]) t.igual(c, await desenho(`[data-lote-${o}]`), `Conciliar x ${o}${marcar ? " com seleção" : ""}`);
      }
    }) },
    718: { confere: "O título é Contas financeiras - nome da conta, sem barra nem logo", rota: null, faz: nasPendentes(async (t) => {
      const h = t.achar("main h1").first();
      t.igual(await t.texto(h), "Contas financeiras - Banco Aurora", "título");
      t.igual(await h.locator("img, svg").count(), 0, "logos no título");
    }) },
    719: { confere: "Editar abre a página com dois cartões, Informações da conta e Saldo inicial, cada um com o seu botão", rota: null, faz: nasPendentes(async (t) => {
      await t.clicar("[data-acoes-conta=menu]"); await t.clicar("[role=menuitem]", /^Editar conta/); await t.pg.waitForURL(/\/editar$/, { timeout: 8000 }); await t.pronta();
      t.igual(await t.textos("[data-cartao-conta] h2"), ["Informações da conta", "Saldo inicial"], "cartões");
      t.igual(await t.textos("[data-cartao-conta] footer button"), ["Editar informações", "Editar saldo inicial"], "botões");
      t.igual(await t.quantos("[data-cartao-conta] input, [data-cartao-conta] select"), 0, "campos abertos nos cartões");
      const antes = await t.janela(); await t.clicar("[data-editar-cartao=saldo]");
      t.certo((await t.janela()) !== antes && (await t.ha("[role=dialog] input")), "Editar saldo inicial não abre o formulário");
    }) },
  },
}, {
  id: "conciliacao", nome: "Conciliação", rota: `${LISTA}?q=Banco+Aurora`,
  retrato: {
    antes: (t) => abrir(t),
    menus: [["Selecionar lançamentos", "[data-selecionar-menu]"], ["Ordenar", "[data-ordenar=menu]"]],
    cliques: [["Ver lançamentos arquivados", "[data-ver-arquivados]"], ["Pesquisar outro", "[data-buscar-outro]"], ["Completar informações", "[data-completar]"], ["Editar o encontrado", "[data-editar-encontrado]"]],
    celular: { cliques: [["Pesquisar outro", "[data-buscar-outro]"], ["Completar informações", "[data-completar]"]] },
  },
  linhas: {
    218: { confere: "Com a chave ligada, o extrato importado chega conciliado e a tela avisa", rota: null, faz: async (t) => {
      await limparTestes(t); await chave(t, "conciliarExata", true);
      try {
        await importar(t, [{ dia: 12, valor: -640.4, texto: unico("PAGAMENTO DESPESA AGENDADA CONFERENCIA") }]);
        t.certo(/1 lançamento conciliado sozinho/.test(await t.texto("[data-importacao-feita]")), `a importação não conciliou sozinha: ${await t.texto("[data-importacao-feita]")}`);
        await t.clicar("[data-ver-pendentes]"); await t.pronta(400);
        t.certo(/1 lançamento conciliado sozinho/.test(await t.texto("[data-aviso-automaticas]")), "a tela da conta não avisa a conciliação automática");
        t.igual(await t.quantos("[data-par]"), 0, "linhas que ficaram pendentes");
        await t.clicar("[data-aviso-automaticas] button", "Desfazer"); await toast(t, /desfeita/i);
      } finally { await abrir(t, TESTES); await chave(t, "conciliarExata", false); await limparTestes(t); }
    } },
    219: { confere: "Selecionar lançamentos com as cinco escolhas e Remover seleção", rota: null, faz: nasPendentes(async (t) => {
      const itens = await t.menu("[data-selecionar-menu]");
      t.igual(itens, ["Todos os lançamentos", "Encontramos", "Quase lá", "Com alguma sugestão", "Sem lançamento sugerido", "Remover seleção"], "menu");
      await t.esc();
      const total = await t.quantos("[data-par]"), certos = await t.quantos("[data-par][data-grau=ENCONTRAMOS]"), quase = await t.quantos("[data-par][data-grau=QUASE_LA]");
      for (const [o, n] of [["Todos os lançamentos", total], ["Encontramos", certos], ["Quase lá", quase], ["Sem lançamento sugerido", total - certos - quase], ["Com alguma sugestão", null], ["Remover seleção", 0]]) {
        await t.clicar("[data-selecionar-menu]"); await t.clicar("[role=menuitem]", new RegExp(`^${o}$`));
        const m = await t.achar("[data-par] input[data-selecionar]").evaluateAll((l) => l.filter((e) => e.checked).length);
        t.certo(n === null ? m >= certos + quase && m > 0 : m === n, `${o} marcou ${m} linhas (esperado ${n})`);
      }
    }) },
    220: { confere: "Editar abre a gaveta Editar N selecionados com Descrição, Categoria, Cliente ou Fornecedor, Centro de custo e Aplicar (N)", rota: null, faz: nasPendentes(async (t) => {
      await t.clicar("[data-selecionar-menu]"); await t.clicar("[role=menuitem]", "Sem lançamento sugerido");
      const n = await t.achar("[data-par] input[data-selecionar]").evaluateAll((l) => l.filter((e) => e.checked).length);
      await t.clicar("[data-lote-editar]");
      t.igual(await t.janela(), `Editar ${n} selecionados`, "gaveta");
      const s = (await t.achar("[data-editar-lote]").first().innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
      t.ordem(s, ["Descrição", "Categoria", "Cliente", "Categoria", "Fornecedor", "Centro de custo"], "campos");
      t.igual(await t.texto("[data-aplicar-lote]"), `Aplicar (${n})`, "botão");
    }) },
    221: { confere: "Conciliar da barra leva as linhas novas já preenchidas em lote", rota: null, faz: async (t) => {
      const nome = unico("COMPRA DO ROBO");
      await comLinhas(t, [{ dia: 20, valor: -valorUnico(), texto: `${nome} A` }, { dia: 21, valor: -valorUnico(), texto: `${nome} B` }]);
      await t.clicar("[data-selecionar-todos]");
      t.certo(await t.achar("[data-lote-conciliar]").first().isDisabled(), "Conciliar aceso sem categoria nas linhas");
      await t.clicar("[data-lote-editar]"); await escolherCategoria(t, "[data-lote-lado=saida] [data-busca-select] button, [data-lote-lado=saida] button", "Material da conferência");
      await t.clicar("[data-aplicar-lote]"); await t.clicar("[data-lote-conciliar]");
      await toast(t, /2 lançamentos conciliados/); await t.pronta(400);
      t.igual(await t.quantos("[data-par]"), 0, "linhas ainda pendentes");
      await limparTestes(t);
    } },
    222: { confere: "Com seleção, a barra fica azul e diz 2 pagamentos selecionados", rota: null, faz: nasPendentes(async (t) => {
      const antes = await t.estilo("[data-barra-lote]", "backgroundColor");
      for (const x of ["BOLETO PAPELARIA", "MERCADO DO BAIRRO"]) await par(t, x).locator("input[data-selecionar]").check();
      t.igual(await t.texto("[data-texto-selecao]"), "2 pagamentos selecionados", "texto da barra");
      await t.pg.waitForTimeout(250); const depois = await t.estilo("[data-barra-lote]", "backgroundColor");
      t.certo(depois !== antes && ehAzulado(depois), `a barra não muda para azul (${antes} para ${depois})`);
    }) },
    223: { confere: "Selo Encontramos ou Quase lá sobre o Conciliar, com a borda colorida nos dois cartões", rota: null, faz: nasPendentes(async (t) => {
      const bordas = {};
      for (const [texto, selo] of [["BOLETO PAPELARIA", "Encontramos"], ["TED RECEBIDA", "Quase lá"]]) {
        const p = par(t, texto), s = p.locator("[data-selo-grau]");
        t.igual(await s.count() ? await t.texto(s) : "sem selo", selo, `selo de ${texto}`);
        const [cs, cb] = [await s.boundingBox(), await p.locator("[data-conciliar]").boundingBox()];
        t.certo(cs.y + cs.height <= cb.y, "o selo não fica sobre o Conciliar");
        const [b1, b2] = [await cor(p.locator("[data-linha-banco]"), "borderTopColor"), await cor(p.locator("[data-lado-frivo]"), "borderTopColor")];
        t.igual(b1, b2, `borda dos dois cartões de ${texto}`); bordas[selo] = b1;
      }
      t.certo(ehVerde(bordas["Encontramos"]) && bordas["Encontramos"] !== bordas["Quase lá"], `bordas ${JSON.stringify(bordas)}`);
    }) },
    224: { confere: "O lançamento encontrado mostra cliente ou fornecedor, categoria, juros e multa e desconto", rota: null, faz: nasPendentes(async (t) => {
      for (const [texto, quem] of [["BOLETO PAPELARIA", "Fornecedor"], ["TED RECEBIDA", "Cliente"]]) {
        const d = par(t, texto).locator("[data-dados-encontrado]");
        t.igual(await t.textos(d.locator("dt")), [quem, "Categoria", "Juros e multa", "Desconto"], `dados de ${texto}`);
        t.certo((await t.textos(d.locator("dd"))).every((x) => x && x !== "—"), `dado vazio em ${texto}`);
      }
    }) },
    225: { confere: "Editar e Desvincular no rodapé do lançamento encontrado; Editar abre na mesma tela", rota: null, faz: nasPendentes(async (t) => {
      const p = par(t, "BOLETO PAPELARIA"), url = t.rota();
      t.igual(await t.textos(p.locator("[data-rodape-encontrado] button")), ["Editar", "Desvincular"], "rodapé");
      const [r, d] = [await p.locator("[data-rodape-encontrado]").boundingBox(), await p.locator("[data-dados-encontrado]").boundingBox()];
      t.certo(r.y >= d.y + d.height, "os botões não ficam no rodapé");
      await p.locator("[data-editar-encontrado]").click(); await t.pronta(500);
      t.certo(/Editar/.test(await t.janela()) && t.rota() === url, `Editar abriu ${await t.janela() || t.rota()}`);
      await abrir(t); await par(t, "BOLETO PAPELARIA").locator("[data-desvincular]").click(); await t.pg.waitForTimeout(300);
      t.certo(await par(t, "BOLETO PAPELARIA").locator("[data-lado-frivo=novo]").count(), "Desvincular não volta para o Novo lançamento");
    }) },
    226: { confere: "Completar informações, no rodapé, abre o formulário inteiro", rota: null, faz: nasPendentes(async (t) => {
      for (const [texto, titulo] of [["RENDIMENTO APLICACAO", "Nova receita"], ["MERCADO DO BAIRRO", "Nova despesa"]]) {
        const b = par(t, texto).locator("[data-completar]");
        t.igual(await b.count() ? await t.texto(b) : "sem botão", "Completar informações", texto);
        await b.click(); await t.pronta(600);
        t.igual(await t.janela(), titulo, "formulário"); await t.temTexto("Condição de", t.achar("[role=dialog]").last());
        await abrir(t);
      }
    }) },
    227: { confere: "Na entrada, só Descrição e Categoria são obrigatórios: concilia sem cliente", rota: null, faz: async (t) => {
      const nome = unico("ESTORNO DO BANCO");
      await comLinhas(t, [{ dia: 22, valor: valorUnico(), texto: nome }]);
      const p = par(t, nome);
      t.igual((await p.locator("[data-lado-frivo] span:has(> .text-atrasado)").allInnerTexts()).map((x) => x.replace(/\s*\*$/, "").trim()), ["Descrição", "Categoria"], "obrigatórios");
      t.certo(await p.getByText("Cliente", { exact: true }).count(), "a entrada não tem o campo Cliente");
      await escolherCategoria(t, p.locator("[data-busca-select] button, button[data-busca-select]").first(), "Rendimentos da conferência");
      await p.locator("[data-conciliar]").click(); await toast(t, /Lançamento conciliado/); await t.pronta(400);
      t.igual(await t.quantos("[data-par]"), 0, "linhas ainda pendentes"); await limparTestes(t);
    } },
    228: { confere: "O campo sugerido vem com o ícone e a borda azul, na Descrição e na Categoria", rota: null, faz: nasPendentes(async (t) => {
      const p = par(t, "POSTO ALVORADA"), sem = par(t, "MERCADO DO BAIRRO");
      const desc = p.locator("[data-campo-conc=descricao]"), cat = p.locator("[data-busca-select]").first();
      await cat.getByText("Combustível da conferência").waitFor({ timeout: 5000 }).catch(async () => t.certo(false, `categoria sugerida: ${await cat.innerText()}`));
      t.igual(await p.locator("[data-lado-frivo] [data-sugestao], [data-lado-frivo] span[title^='Descrição do banco'], [data-lado-frivo] span[title^='Sugerida']").count(), 2, "ícones de sugestão");
      const [cd, cc, normal] = [await cor(desc, "borderTopColor"), await cor(cat, "borderTopColor"), await cor(sem.locator("[data-busca-select]").first(), "borderTopColor")];
      t.igual(cc, cd, "borda da Categoria e da Descrição"); t.certo(cc !== normal && ehAzulado(cc), `a borda sugerida é igual à dos outros campos (${cc})`);
    }) },
    237: { confere: "Preferências em tabela: Tipo de configuração, Regra e Ativar conciliação, com o texto do que faz", rota: null, faz: nasPendentes(async (t) => {
      await abrirConfiguracao(t, "preferencias");
      const p = t.achar("[data-preferencias]").first(), s = (await p.innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
      t.ordem(s, ["Ative a conciliação automática", "Tipo de configuração", "Regra", "Ativar conciliação", "Correspondência exata", /Mesmo valor e mesma data/, "Correspondência aproximada", /Mesmo valor, até \d+ dias/], "preferências");
      for (const k of ["conciliarExata", "conciliarAproximada"]) { const c = p.locator(`[data-chave=${k}]`), a = await c.getAttribute("aria-checked"); await c.click(); t.certo((await c.getAttribute("aria-checked")) !== a, `a chave ${k} não muda`); }
      t.certo(s.some((x) => x.length > 40), "falta o texto do que a conciliação automática faz");
    }) },
    235: { confere: "Configuração da conciliação automática, em tela cheia", rota: null, faz: nasPendentes(async (t) => {
      await abrirConfiguracao(t); t.igual(await t.janela(), "Configuração da conciliação automática", "título");
      const c = await t.achar("[role=dialog]").last().boundingBox();
      t.certo(c.width >= 1400 && c.height >= 850, `a janela tem ${Math.round(c.width)} x ${Math.round(c.height)}, não a tela inteira`);
    }) },
    236: { confere: "Automações primeiro, Preferências depois", rota: null, faz: nasPendentes(async (t) => {
      await abrirConfiguracao(t); t.igual(await t.textos("[data-aba-configurar]"), ["Automações", "Preferências"], "abas");
      t.igual(await t.achar("[data-aba-configurar=automacoes]").first().getAttribute("aria-selected"), "true", "Automações aberta");
    }) },
    238: { confere: "A regra pode criar o lançamento e conciliar sozinha", rota: null, faz: async (t) => {
      await limparTestes(t); await abrirConfiguracao(t);
      t.certo(/Cria e concilia sozinha/.test(await t.texto(t.achar("[data-automacao]", "Tarifa da conferência"))), "a regra não diz que cria e concilia sozinha");
      await t.achar("[data-automacao]", "Tarifa da conferência").first().locator("button").last().click(); await t.clicar("[role=menuitem]", "Editar automação");
      t.certo(await t.ha("[data-conciliar-sozinha]", "Criar o lançamento e conciliar sozinha"), "o formulário não tem a chave de criar e conciliar sozinha");
      await abrir(t, TESTES);
      const nome = unico("TARIFA ROBO"); await importar(t, [{ dia: 23, valor: -valorUnico(), texto: nome }]);
      t.certo(/1 lançamento conciliado sozinho/.test(await t.texto("[data-importacao-feita]")), `a regra não conciliou: ${await t.texto("[data-importacao-feita]")}`);
      await abrir(t, TESTES, "movimentacoes");
      const l = t.achar("[data-linha-dia]", nome).first();
      t.igual(await t.texto(l.locator("[data-selo]")), "Automática", "selo"); await t.temTexto("Tarifas da conferência", l.locator("[data-lado-frivo]"));
      await limparTestes(t);
    } },
    239: { confere: "Até 10 condições por regra, com campo, operador e valor, e textos separados por vírgula", rota: null, faz: nasPendentes(async (t) => {
      await abrirConfiguracao(t); await t.clicar("[data-nova-automacao]");
      t.igual(await t.achar("[data-condicao='0'] [data-condicao-campo]").first().locator("option").allInnerTexts(), ["Descrição do banco", "Valor", "Documento"], "campos");
      t.igual(await t.achar("[data-condicao='0'] [data-condicao-operador]").first().locator("option").allInnerTexts(), ["Contém", "Não contém", "Começa com", "É igual a"], "operadores");
      await t.temTexto(/separe por vírgula/, "[data-condicoes]");
      const mais = t.achar("[data-adicionar-condicao]").first();
      for (let i = 1; i < 10; i++) await mais.click();
      t.igual(await t.quantos("[data-condicao]"), 10, "condições"); t.certo(await mais.isDisabled(), "deixa passar da 10ª condição");
    }) },
    240: { confere: "Cada regra tem nome, e Ordenar automações define qual vale primeiro", rota: null, faz: nasPendentes(async (t) => {
      const nomes = () => t.achar("table [data-automacao] td:first-child").allInnerTexts();
      const inverter = async () => {
        await t.clicar("[role=dialog] button", "Ordenar automações"); await t.temTexto("Ordenar automações", "[data-ordenar-automacoes]");
        await t.achar("[data-ordem-automacao]", "Tarifa da conferência").first().getByRole("button", { name: /^(Subir|Descer)/ }).and(t.pg.locator(":enabled")).first().click();
        await t.clicar("[data-salvar-ordem]"); await toast(t, /Ordem salva/); await t.pronta(300);
      };
      await abrirConfiguracao(t); await t.achar("table [data-automacao]").first().waitFor();
      const antes = await nomes(); t.certo(antes.includes("Combustível da frota"), `nomes na lista: ${antes}`);
      await inverter(); const depois = await nomes(); t.certo(depois.join() !== antes.join(), "a ordem não mudou");
      await inverter(); t.igual(await nomes(), antes, "ordem de volta");
    }) },
    241: { confere: "Sem regra, três situações comuns para começar; cada uma abre a regra já começada", rota: null, faz: async (t) => {
      // Só a resposta da lista vem vazia: as regras da semente continuam no banco
      await t.pg.route("**/api/financeiro/conciliacao/automacoes", (r) => (r.request().method() === "GET" ? r.fulfill({ json: { automacoes: [] } }) : r.continue()));
      await abrir(t); await abrirConfiguracao(t);
      t.igual(await t.textos("[data-modelo-automacao] > span:first-child"), ["Tarifas do banco", "Combustível da frota", "Rendimento de aplicação"], "situações");
      await t.clicar("[data-modelo-automacao=combustivel]");
      t.certo((await t.achar("[data-campo-automacao=nome]").first().inputValue()) && (await t.achar("[data-condicao-valor]").first().inputValue()), "a situação escolhida não preenche a regra");
    } },
    242: { confere: "Três cartões lado a lado, cada um com o seu botão; um clique conclui", rota: null, faz: async (t) => {
      const nome = unico("TARIFA ROBO"); await limparTestes(t); await importar(t, [{ dia: 24, valor: -valorUnico(), texto: nome }]);
      await abrir(t, TESTES, "movimentacoes"); await desfazerPelaLinha(t, nome);
      const c = t.achar("[data-modo-desfazer]");
      t.igual(await t.textos("[data-modo-desfazer] button"), ["Desfazer conciliação", "Desfazer e voltar para em aberto", "Desfazer e excluir"], "botões");
      const caixas = await Promise.all((await c.all()).map((x) => x.boundingBox()));
      t.certo(caixas.every((b) => Math.abs(b.y - caixas[0].y) < 3) && caixas[0].x < caixas[1].x && caixas[1].x < caixas[2].x, "os cartões não ficam lado a lado");
      await t.clicar("[data-confirmar-desfazer=EXCLUIR]"); await t.pronta(500);
      t.certo(!(await t.ha("[data-cartoes-desfazer]")), "um clique não conclui: a janela continua aberta");
      await abrir(t, TESTES); t.certo(await par(t, nome).count(), "a linha do banco não voltou para as pendentes"); await limparTestes(t);
    } },
    243: { confere: "Desfazer conciliação fica em Movimentações, nas Ações da linha, ao lado da linha do banco", rota: null, faz: nasMovimentacoes(async (t) => {
      const l = t.achar("[data-linha-dia]", "Material de escritório").first();
      t.certo(await l.locator("[data-lado-banco]").count(), "a linha não mostra o lançamento do banco");
      await desfazerPelaLinha(t, "Material de escritório"); await t.temTexto("PIX ENVIADO PAPELARIA GIRASSOL", "[data-desfazer-conciliacao]");
    }) },
    229: { confere: "Pesquisar lançamento em tela cheia, com os totais e os botões presos no rodapé", rota: null, faz: nasPendentes(async (t) => {
      await doPesquisar(t, "BOLETO PAPELARIA"); t.igual(await t.janela(), "Pesquisar lançamento", "título");
      const c = await t.achar("[data-janela-buscar]").first().boundingBox(); t.certo(c.width >= 1400 && c.height >= 850, `a janela tem ${Math.round(c.width)} x ${Math.round(c.height)}`);
      await t.rolar(900); const [r, b] = [await t.caixa("[data-buscar-totais]"), await t.caixa("[data-buscar-conciliar]")];
      t.certo(r.y > 800 && b.y > 800, "os totais e os botões não ficam presos no rodapé");
      t.igual((await t.textos("[data-buscar-totais] dt")).map((x) => x.replace(/ \(\d+\)/, "")), ["Valor do banco", "Selecionado", "Diferença"], "totais");
      t.ordem(await t.textos("[data-janela-buscar] button"), ["Cancelar", "Revisar valores", "Conciliar"], "botões");
    }) },
    230: { confere: "Período com setas e Todo o período, Conta, Mais filtros com o tipo de lançamento e Limpar filtros", rota: null, faz: nasPendentes(async (t) => {
      await doPesquisar(t, "BOLETO PAPELARIA"); const n = () => t.quantos("[data-lista-buscar] tbody tr"), j = "[data-janela-buscar] ";
      const todos = await n(); t.certo((await t.ha(j + "button[aria-label='Período anterior']")) && (await t.ha(j + "button[aria-label='Período seguinte']")), "o período não tem as setas");
      await t.pg.locator("[data-buscar-conta]").selectOption({ label: HORIZONTE }); await t.pronta(500);
      for (let i = 0; i < 20 && (await n()) >= todos; i++) await t.pg.waitForTimeout(250);
      t.certo((await n()) < todos && !(await t.textos("[data-lista-buscar] tbody td:nth-child(5)")).some((x) => !x.includes(HORIZONTE)), "o filtro Conta não filtra");
      await t.clicar("[data-limpar-filtros]"); await t.pronta(500); t.igual(await n(), todos, "linhas depois de Limpar filtros");
      await t.clicar("[data-mais-filtros]"); t.igual(await t.textos("[data-buscar-situacao] button"), ["Todos", "A pagar", "Pagos", "Transferências"], "tipos");
      await t.clicar("[data-situacao]", "Pagos"); await t.pronta(500); t.certo((await t.textos("[data-lista-buscar] tbody td:nth-child(6)")).every((x) => x === "Pago"), "Pagos trouxe conta em aberto");
      await t.clicar(j + "button", /\d{2}\/\d{2}\/\d{4} a /); t.certo(await t.ha("button, [role=menuitem], [role=option]", /^Todo o período$/), "o período não tem Todo o período");
      await t.clicar("button, [role=menuitem], [role=option]", /^Todo o período$/); await t.pronta(500); t.certo((await n()) > 1, "Todo o período não abriu a lista");
    }) },
    231: { confere: "A busca traz lançamento de outra conta e concilia", rota: null, faz: async (t) => {
      const nome = unico("PECAS"); await comLinhas(t, [{ dia: 11, valor: -777.7, texto: nome }]);
      await doPesquisar(t, nome); const l = linhaDaBusca(t, "Peças lançadas em outra conta");
      t.certo(await l.count(), "a lista não traz o lançamento de outra conta"); await t.temTexto("Outra conta", l);
      await l.click(); t.certo(/R\$ 0,00/.test(await t.texto("[data-diferenca]")), "a diferença não zerou");
      await t.clicar("[data-buscar-conciliar]"); await toast(t, /Lançamento conciliado/); await abrir(t, TESTES, "movimentacoes");
      t.certo(await t.ha("[data-linha-dia]", "Peças lançadas em outra conta"), "o lançamento não veio para a conta"); await limparTestes(t);
    } },
    232: { confere: "Novo cria um lançamento sem sair da janela", rota: null, faz: nasPendentes(async (t) => {
      for (const [texto, titulo] of [["BOLETO PAPELARIA", "Nova despesa"], ["TED RECEBIDA", "Nova receita"]]) {
        await doPesquisar(t, texto); t.igual(await t.texto("[data-buscar-novo]"), titulo, "botão"); const url = t.rota();
        await t.clicar("[data-buscar-novo]"); await t.pronta(500); t.igual(await t.janela(), titulo, "janela"); t.igual(t.rota(), url, "saiu da conciliação");
        await t.clicar(t.achar("[role=dialog]").last().locator("button"), /^(Voltar|Cancelar)$/); await t.pronta(300);
        t.certo(await t.ha("[data-lista-buscar]"), "voltar do lançamento novo não devolve a busca"); await abrir(t);
      }
    }) },
    233: { confere: "Vencimento e Pago ou Recebido em colunas separadas, com ordenação, e a caixa que marca todos", rota: null, faz: nasPendentes(async (t) => {
      await doPesquisar(t, "BOLETO PAPELARIA");
      t.ordem((await t.colunas("[data-lista-buscar]")).map((x) => x.toLowerCase()), ["vencimento", "pago", "descrição", "conta", "situação", "valor (r$)"], "colunas");
      const dias = async () => (await t.textos("[data-lista-buscar] tbody td:nth-child(2)")).map((x) => x.split("/").reverse().join("")), ord = (l) => [...l].sort();
      await t.clicar("[data-ordenar-por=vencimento]"); const a = await dias(); await t.clicar("[data-ordenar-por=vencimento]"); const b = await dias();
      t.certo(a.join() === ord(a).join() && b.join() === ord(b).reverse().join(), `a coluna Vencimento não ordena: ${a} | ${b}`);
      await t.clicar("[data-buscar-todos]"); t.igual(numero((await t.texto(t.achar("[data-buscar-totais] dt", "Selecionado"))).match(/\d+/)[0]), a.length, "selecionados com a caixa que marca todos");
    }) },
    234: { confere: "Revisar valores com Juros, Multa, Desconto, Tarifa e Baixa parcial em cada lançamento, vários de uma vez", rota: null, faz: async (t) => {
      const [saida, entrada] = [unico("PAGTO DUAS CONTAS"), unico("RECEBIDO COM TARIFA")];
      await comLinhas(t, [{ dia: 13, valor: -200, texto: saida }, { dia: 14, valor: 890, texto: entrada }]);
      await doPesquisar(t, entrada); await linhaDaBusca(t, "Manutenção do salão de festas").click(); await t.clicar("[data-abrir-revisar]");
      t.igual(await t.textos("[data-revisar] label > span:first-child"), ["Juros", "Multa", "Desconto", "Tarifa", "Baixa parcial"], "campos do recebimento");
      await abrir(t, TESTES); await doPesquisar(t, saida);
      for (const c of ["Primeira conta para revisar", "Segunda conta para revisar"]) await linhaDaBusca(t, c).click();
      await t.clicar("[data-abrir-revisar]"); t.igual(await t.janela(), "Revisar valores", "tela"); t.igual(await t.quantos("[data-revisar]"), 2, "lançamentos na revisão");
      const juros = t.achar("[data-revisar]", "Primeira conta").first().locator("[data-revisar-campo=juros]"); const segunda = t.achar("[data-revisar]", "Segunda conta").first().locator("[data-revisar-campo=juros]");
      await segunda.fill(""); await juros.fill("5,00"); await t.pg.keyboard.press("Tab"); await t.pg.waitForTimeout(200);
      t.igual(await t.texto("[data-diferenca]"), "R$ 0,00", "diferença com 5,00 de juros"); await t.clicar("[data-buscar-conciliar]"); await toast(t, /Lançamento conciliado/);
      await limparTestes(t);
    } },
    244: { confere: "Linha repetida, com outro identificador, é arquivada sozinha e a tela avisa", rota: null, faz: async (t) => {
      const linha = { dia: 25, valor: -valorUnico(), texto: unico("LINHA REPETIDA") };
      await limparTestes(t); await importar(t, [linha]); await abrir(t, TESTES); await importar(t, [linha]);
      t.certo(/1 linha repetida foi para os arquivados/.test(await t.texto("[data-importacao-feita]")), `a tela não avisa: ${await t.texto("[data-importacao-feita]")}`);
      await t.clicar("[data-ver-repetidas]"); await t.pronta(500); await t.temTexto("Repetida", t.achar("table [data-arquivado]", linha.texto).first());
      await abrir(t, TESTES); t.igual(await t.quantos("[data-par]"), 1, "linhas pendentes"); await limparTestes(t);
    } },
    724: { confere: "O caminho para as linhas deixadas de lado tem o mesmo nome da lista: Lançamentos arquivados", rota: null, faz: nasPendentes(async (t) => {
      await t.semTexto(/lançamentos ignorados/i, "body"); await t.clicar("[data-ver-arquivados]"); await t.pronta(400);
      t.igual(await t.janela(), "Lançamentos arquivados", "janela"); await t.temTexto("LINHA DEIXADA DE LADO", "[data-janela-arquivados]");
      await abrir(t); t.certo((await t.menu("[data-acoes-conta=menu]")).includes("Ver lançamentos arquivados"), "o menu usa outro nome");
    }) },
    725: { confere: "Na categoria sugerida, o raio fica junto do Limpar e da seta, sem vão no meio do campo", rota: null, faz: nasPendentes(async (t) => {
      const c = par(t, "POSTO ALVORADA").locator("[data-busca-select]").first(), [r, x, campo, nome] = await Promise.all([c.locator("[data-sugestao]").boundingBox(), c.locator("[data-limpar-busca]").boundingBox(), c.boundingBox(), c.locator("[data-valor-escolhido]").boundingBox()]);
      t.certo(r && x && r.x >= nome.x + 40 && x.x - (r.x + r.width) < 12 && campo.x + campo.width - (r.x + r.width) < 70, `o raio está a ${Math.round(x.x - r.x - r.width)} px do Limpar`);
    }) },
  },
}];
