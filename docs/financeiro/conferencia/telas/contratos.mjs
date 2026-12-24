// Contratos (lista) e contrato aberto: linhas 360 a 388, 673 e 674. Dados: sementes/d.ts (LOJA-01 a LOJA-24 e LOJA-31 a LOJA-35).
// `pagina=1` na rota: sem ele, a lista reabre com o filtro que a pessoa deixou no dia.
const LISTA = "/contratos?pagina=1", TODOS = "/contratos?pagina=1&status=TODOS&busca=LOJA-3";
const [ENCERRADO, VENCENDO, VENCIDO, REAJUSTADO, PREVISTO] = ["LOJA-31", "LOJA-32", "LOJA-33", "LOJA-34", "LOJA-35"];
const QUADROS = ["encerrados", "vencendo", "ativos", "todos"];

const linha = (t, codigo) => t.pg.locator("[data-tabela-contratos] tbody tr", { hasText: codigo });
const codigos = async (t) => (await t.textos(t.pg.locator("[data-tabela-contratos] tbody tr", { has: t.pg.locator("input[type=checkbox]") }))).map((s) => s.match(/(LOJA|CT|ROBO)-\d+/)?.[0] ?? s.slice(0, 30));
const quadro = (t, id) => t.pg.locator(`[data-faixa-resumo] [data-card=${id}]`);
const pesquisar = async (t, texto) => { const c = t.achar("input[aria-label='Pesquisar por número ou cliente']").first(); await c.fill(texto); await t.pg.waitForURL((u) => (u.searchParams.get("busca") ?? "") === texto, { timeout: 5000 }); await t.pg.mouse.click(t.largura * 0.55, 105); await t.pronta(500); };
/** Abre a lista já na pesquisa e abre o contrato pelo número */
const abrir = async (t, codigo) => {
  await t.ir(LISTA); await pesquisar(t, codigo); if (!(await linha(t, codigo).count())) { await t.clicar(quadro(t, "todos")); await t.pronta(500); }
  await t.clicar(linha(t, codigo).locator("a", { hasText: codigo })); await t.pg.waitForURL(/\/contratos\/[^/?]+/, { timeout: 8000 }); await t.pronta(400);
};
const marcar = async (t, ...lista) => { for (const c of lista) { await t.pg.mouse.move(700, 600); await t.pg.waitForTimeout(200); await t.clicar(linha(t, c).locator("input[type=checkbox]")); } };
/** Escolhe um filtro na gaveta Filtros e devolve os contratos que ficaram na lista */
const filtrar = async (t, rotulo, opcao, param) => {
  await t.clicar("main button", "Filtrar"); const g = t.pg.locator("[role=dialog]").last();
  const sel = g.locator(`select[aria-label="${rotulo}"]`);
  if (await sel.count()) await sel.selectOption(opcao);
  else {
    const b = g.locator(`button[data-filtro=${param}], [data-filtro=${param}] button`).first(); t.certo(await b.count(), `Filtros não tem ${rotulo}`);
    await t.clicar(b); await t.clicar(opcao ? t.pg.locator("[role=option]", { hasText: opcao }) : t.pg.locator("[role=option]").first());
  }
  await t.pg.waitForURL((u) => u.searchParams.has(param), { timeout: 5000 }); await t.pronta(600);
  if (await t.ha("[role=dialog] button", "Ver a lista")) await t.clicar("[role=dialog] button", "Ver a lista"); else await t.esc();
  return codigos(t);
};
const so = (t, achados, tem, naoTem) => { t.certo(achados.includes(tem), `o filtro não traz ${tem}: ${achados.slice(0, 5).join(", ")}`); t.certo(!achados.includes(naoTem), `o filtro traz também ${naoTem}`); };
const outras = async (t, nome) => { const m = await t.menu("[data-outras-acoes-contrato] button, button[data-outras-acoes-contrato], button", "Outras ações"); if (nome) { t.certo(m.includes(nome), `Outras ações tem ${m.join(", ")}`); await t.clicar("[role=menuitem]", nome); } return m; };
/** Um contrato novo e com cobranças previstas, clonado do LOJA-35 e salvo com número próprio (o da sequência se repete depois de excluir) */
const clonar = async (t) => {
  const numero = `ROBO-${Date.now() % 1e7}`;
  await abrir(t, PREVISTO); await outras(t, "Clonar"); await t.pg.waitForURL(/\/contratos\/novo/, { timeout: 8000 }); await t.pronta(600);
  await t.pg.locator("[data-informacoes-contrato] input[value^='CT-'], input[name=numero]").first().fill(numero);
  await t.clicar("[data-salvar-contrato]"); await t.pg.waitForURL(/\/contratos\/(?!novo)[^/?]+/, { timeout: 12_000 }); await t.pronta(600);
  t.certo(/Parcela 1 de 12/.test(await t.texto("[data-visualizacao-contrato]")), `${numero} nasce sem as cobranças previstas`);
  return numero;
};
const corDe = (l) => l.evaluate((e) => getComputedStyle(e).color.match(/\d+/g).slice(0, 3).map(Number));

export default [{
  id: "contratos", nome: "Contratos (lista)", rota: LISTA,
  retrato: {
    menus: [["Mais ações", "main button", /^\s*Mais (ações|opções)\s*$/], ["Ações da linha", "tbody button", "Ações"]],
    cliques: [["Filtrar", "main button", "Filtrar"], ["Encerrados", "[data-card=encerrados]"], ["Próximos do término", "[data-card=vencendo]"], ["Todos", "[data-card=todos]"], ["Abrir a linha", "tbody tr td a", /^LOJA-/]],
    volta: { antes: async (t) => { await t.clicar(quadro(t, "todos")); await t.pronta(500); }, abrir: async (t) => { await t.clicar("[data-tabela-contratos] tbody tr td a", /^LOJA-/); await t.pronta(500); } },
    celular: { menus: [["Mais ações", "main button:is([aria-label='Mais ações'], [aria-label='Mais opções'])"]], cliques: [["Filtrar", "main button", "Filtrar"], ["Abrir o cartão", "[data-cartoes] a"]], volta: undefined }, // no celular o contrato só fecha no × e o retrato volta com Esc: ver a 381
  },
  linhas: {
    360: { confere: "Imprimir à vista no topo, e imprime a lista", faz: async (t) => {
      t.certo(await t.ha("[data-topo-contratos] button", /^\s*Imprimir\s*$/), `no topo há ${(await t.textos("[data-topo-contratos] button, [data-topo-contratos] a")).join(", ")}`);
      await t.clicar("[data-topo-contratos] button", /^\s*Imprimir\s*$/); t.certo(await t.pg.evaluate(() => window.__imprimiu === true), "Imprimir não chama a impressão");
    } },
    361: { confere: "Os filtros têm Serviço (o contrato só aceita serviço) e a lista obedece", faz: async (t) => {
      const l = await filtrar(t, "Serviço", undefined, "servicoId"); t.certo(l.length && await t.ha("main", /Serviço: /), `depois de filtrar por serviço: ${l.slice(0, 3).join(", ")}`);
    } },
    362: { confere: "Os filtros têm Forma de pagamento, e a lista obedece", faz: async (t) => { so(t, await filtrar(t, "Forma de pagamento", "PIX", "formaPagamento"), REAJUSTADO, PREVISTO); } },
    363: { confere: "Os filtros têm Conta de recebimento, e a lista obedece", faz: async (t) => { so(t, await filtrar(t, "Conta de recebimento", "Conta principal", "contaBancariaId"), PREVISTO, "LOJA-01"); } },
    364: { confere: "Os filtros têm Mês do último reajuste, e a lista obedece", faz: async (t) => { so(t, await filtrar(t, "Mês do último reajuste", { index: 1 }, "ultimoReajuste"), REAJUSTADO, PREVISTO); } },
    365: { confere: "Os filtros têm Mês de aniversário do contrato, e a lista obedece", faz: async (t) => {
      await pesquisar(t, "LOJA-3"); const mes = Number((await t.texto(linha(t, REAJUSTADO))).match(/\d{2}\/(\d{2})\/\d{4}/)[1]); const outro = (await t.texto(linha(t, PREVISTO))).match(/\d{2}\/(\d{2})\/\d{4}/)[1];
      const l = await filtrar(t, "Mês de aniversário do contrato", { value: String(mes) }, "aniversario"); t.certo(l.includes(REAJUSTADO), `o filtro não traz ${REAJUSTADO}: ${l.join(", ")}`); if (Number(outro) !== mes) t.certo(!l.includes(PREVISTO), `o filtro traz também ${PREVISTO}`);
    } },
    366: { confere: "A lista abre em Ativos", faz: async (t) => {
      const m = []; for (const q of QUADROS) if (await quadro(t, q).getAttribute("aria-pressed") === "true") m.push(q);
      t.igual(m, ["ativos"], "quadro marcado ao abrir"); t.certo(!(await t.ha("tbody tr", "Encerrado")), "a lista traz contrato encerrado");
    } },
    367: { confere: "Quatro quadros: Encerrados, Próximos do término, Ativos e Todos, e cada um filtra", faz: async (t) => {
      t.ordem(await t.textos("[data-faixa-resumo] [data-card]"), [/^Encerrados/, /^Próximos do término/, /^Ativos/, /^Todos/], "quadros"); t.igual(await t.quantos("[data-faixa-resumo] [data-card]"), 4, "quadros");
      for (const [q, c] of [["encerrados", ENCERRADO], ["vencendo", VENCENDO]]) { await t.clicar(quadro(t, q)); await t.pronta(600); t.certo((await codigos(t)).includes(c), `${q} não traz ${c}`); }
      t.certo(!(await codigos(t)).includes(PREVISTO), "Próximos do término traz contrato longe do fim");
    } },
    368: { confere: "O rótulo do quadro traz só o nome e a quantidade", faz: async (t) => {
      for (const s of await t.textos("[data-faixa-resumo] [data-card]")) t.certo(/^(Encerrados|Próximos do término|Ativos|Todos) \(\d+\) R\$ [\d.]+,\d{2}$/.test(s), `o quadro mostra "${s}"`);
    } },
    369: { confere: "A barra de selecionados fica sempre acima da tabela", faz: async (t) => {
      const b = t.achar("main", /0 registros? selecionados?/); t.certo(await b.count(), "sem a barra com nada marcado");
      const c = await t.caixa(t.pg.getByText(/0 registros? selecionados?/)), h = await t.caixa("[data-tabela-contratos] thead"); t.certo(c.y < h.y && h.y - c.y < 90, "a barra não está acima da tabela");
      await marcar(t, "LOJA-01").catch(async () => { await t.clicar("[data-tabela-contratos] tbody input[type=checkbox]"); }); t.certo(await t.ha(t.pg.getByText(/1 registro selecionado/)), "a barra não conta o marcado");
    } },
    370: { confere: "Atualizar contratos renova e reajusta os marcados de uma vez, com o índice ou o percentual dado na janela",
      faz: async (t) => {
      await pesquisar(t, "LOJA-0"); const [a, b] = await codigos(t); await marcar(t, a, b); await t.clicar("[data-acao-tabela=atualizar]"); await t.pronta(500);
      t.igual(await t.janela(), "Atualizar contratos", "janela"); const j = "[data-janela-atualizar-contratos]"; const r = t.pg.getByRole("switch", { name: /^Renovar/ }); if (await r.getAttribute("aria-checked") !== "true") await t.clicar(r); await t.pg.locator("[data-renovar-meses-lote]").fill("1"); await t.pronta(300);
      const s = await t.texto(j); for (const x of ["Renovar", "Reajustar", a, b]) t.certo(s.includes(x), `a janela não mostra ${x}`);
      t.igual((await t.textos(`${j} [data-linha-renovacao]`)).length, 2, "contratos a renovar"); t.certo(await t.ha(`${j} button`, "Atualizar 2 contratos"), "sem o botão Atualizar 2 contratos");
      const chave = t.pg.getByRole("switch", { name: /^Reajustar/ }); if (await chave.getAttribute("aria-checked") !== "true") await t.clicar(chave);
      t.certo(await t.ha(`${j} [data-reajuste-tipo]`), "Reajustar no lote só aplica o reajuste anual previsto: não há campo de índice nem de percentual");
      await t.pg.locator(`${j} [data-reajuste-tipo]`).selectOption({ label: "Índice ou percentual informado" }); await t.pg.locator(`${j} [data-reajuste-indice]`).selectOption({ label: "Percentual fixo" });
      await t.pg.locator(`${j} [data-reajuste-percentual]`).fill("10"); await t.pronta(300);
      const v = await t.textos(`${j} [data-linha-reajuste]`); t.igual(v.length, 2, "contratos a reajustar");
      for (const x of v) { const [de, para] = [...x.matchAll(/R\$\s?([\d.]+,\d{2})/g)].map((m) => Number(m[1].replace(/\./g, "").replace(",", "."))); t.certo(Math.abs(para - de * 1.1) < 0.05, `10% de reajuste mostrado como ${x}`); }
    } },
    371: { confere: "Data de início é a primeira coluna", faz: async (t) => { t.igual((await t.colunas("[data-tabela-contratos]")).filter((x) => x !== "Selecionar a página")[0], "Data de início", "primeira coluna"); } },
    372: { confere: "Situação é a última coluna, antes de Ações", faz: async (t) => { t.igual((await t.colunas("[data-tabela-contratos]")).slice(-2), ["Situação", "Ações"], "últimas colunas"); } },
    373: { confere: "A tabela não tem coluna de andamento da vigência", faz: async (t) => { const c = await t.colunas("[data-tabela-contratos]"); t.certo(!c.some((x) => /Progresso|Vigência|Andamento/i.test(x)), `colunas: ${c.join(", ")}`); } },
    374: { confere: "Valor (R$) só com o número, ao lado de Situação", faz: async (t) => {
      const c = await t.colunas("[data-tabela-contratos]"), i = c.indexOf("Valor (R$)"); t.igual(c[i + 1], "Situação", "coluna depois de Valor (R$)");
      const col = await t.pg.locator("[data-tabela-contratos] thead th").evaluateAll((l) => l.findIndex((e) => /Valor/.test(e.innerText)));
      const v = await t.pg.locator(`[data-tabela-contratos] tbody tr td:nth-child(${col + 1})`).allInnerTexts(); t.certo(v.length && v.every((x) => /^[\d.]+,\d{2}$/.test(x.trim())), `a coluna mostra ${v[0]}`);
    } },
    375: { confere: "Todas as colunas cabem na tela", faz: async (t) => {
      const s = await t.pg.locator("[data-tabela-contratos] thead th").last().evaluate((e) => { const f = e.closest("table").parentElement; return { corta: f.scrollWidth - f.clientWidth, fim: e.getBoundingClientRect().right, tela: innerWidth }; });
      t.certo(s.corta <= 1 && s.fim <= s.tela, `a tabela passa ${s.corta} px do espaço`);
    } },
    376: { confere: "O cifrão marca o contrato com reajuste recente", faz: async (t) => {
      await pesquisar(t, "LOJA-3"); t.certo(await linha(t, REAJUSTADO).locator("[data-reajuste-recente]").count(), "o contrato reajustado não tem o cifrão");
      t.certo(!(await linha(t, PREVISTO).locator("[data-reajuste-recente]").count()), "o contrato sem reajuste tem o cifrão");
    } },
    377: { confere: "A linha do vencido fica branca; só a etiqueta avisa", faz: async (t) => {
      await pesquisar(t, "LOJA-3"); const cor = (c) => linha(t, c).evaluate((e) => [e, ...e.querySelectorAll("td")].map((x) => getComputedStyle(x).backgroundColor).join());
      t.igual(await cor(VENCIDO), await cor(PREVISTO), "cor da linha do vencido"); t.certo(/Vencido/.test(await t.texto(linha(t, VENCIDO))), "sem a etiqueta Vencido");
    } },
    378: { confere: "Ao rolar, ficam presos no alto a pesquisa, Voltar ao topo e as páginas", faz: async (t) => {
      await t.rolar(900); const b = "[data-barra-presa]"; t.certo(await t.aVista(b), "nada fica preso no alto");
      t.certo(await t.aVista(`${b} input`) && await t.aVista(`${b} [data-voltar-topo]`) && await t.aVista(`${b} [data-paginacao-topo], [data-paginacao-topo]`), `a barra presa tem ${await t.texto(b)}`);
      await t.clicar("[data-voltar-topo]"); await t.pg.waitForTimeout(700); t.certo(await t.aVista("[data-faixa-resumo]"), "Voltar ao topo não volta");
    } },
    379: { confere: "O rodapé tem Ir para página, que leva à página", rota: "/contratos?pagina=1&por=25", faz: async (t) => {
      const i = t.achar("[data-ir-para-pagina] input"); t.certo(await i.count(), "sem Ir para página com duas páginas"); const antes = await codigos(t);
      await i.fill("2"); await i.press("Enter"); await t.pg.waitForURL(/pagina=2/, { timeout: 5000 }); await t.pronta(600); t.certo((await codigos(t))[0] !== antes[0], "a lista não muda de página");
    } },
    380: { confere: "Sem resultado, o cabeçalho fica e a mensagem diz que nada foi encontrado (guia de linguagem, telas-sem-dado.md)", faz: async (t) => {
      const c = await t.colunas("[data-tabela-contratos]"); await pesquisar(t, "zzz sem contrato");
      t.igual(await t.colunas("[data-tabela-contratos]"), c, "cabeçalho"); t.certo(/Nenhum resultado (encontrado|para “zzz sem contrato”)/.test(await t.texto("[data-tabela-contratos]")), `a tabela mostra ${(await t.texto("[data-tabela-contratos] tbody")).slice(0, 80)}`);
    } },
    673: { confere: "Os valores dos quadros têm R$", faz: async (t) => { for (const s of await t.textos("[data-faixa-resumo] [data-card]")) t.certo(/R\$ [\d.]+,\d{2}/.test(s), `o quadro mostra "${s}"`); } },
    674: { confere: "Encerrados em vermelho e Próximos do término em âmbar", faz: async (t) => {
      const cor = async (q) => corDe(quadro(t, q).getByText(/R\$/).last()), [e, v, a] = [await cor("encerrados"), await cor("vencendo"), await cor("ativos")];
      t.certo(e[0] > 130 && e[0] > e[1] * 2.5 && e[0] > e[2] * 2, `Encerrados em rgb(${e})`); t.certo(v[0] > 110 && v[1] > 40 && v[0] > v[1] && v[2] < 60, `Próximos do término em rgb(${v})`); t.certo(a[1] > a[0], `Ativos em rgb(${a})`);
    } },
  },
}, {
  id: "contrato-aberto", nome: "Contrato aberto", rota: LISTA,
  retrato: {
    antes: async (t) => { await t.ir(TODOS); await t.clicar("[data-tabela-contratos] tbody tr a, [data-cartoes] a", PREVISTO); await t.pg.waitForURL(/\/contratos\/[^/?]+/, { timeout: 8000 }); await t.pronta(500); },
    preso: false,
    cliques: [["Outras ações", "[data-visualizacao-contrato] button", "Outras ações"], ["Editar", "[data-editar-contrato]"], ["Renovar contrato", "[data-visualizacao-contrato] button", "Renovar contrato"], ["Atendimento", "[data-visualizacao-contrato] summary", "Atendimento"], ["Fechar", "[data-visualizacao-contrato] button[aria-label=Fechar], [data-visualizacao-contrato] a[aria-label=Fechar]"]],
  },
  linhas: {
    381: { confere: "Abre em tela cheia sobre a lista, com × que volta a ela", faz: async (t) => {
      await abrir(t, PREVISTO); const c = await t.caixa("[data-visualizacao-contrato]"); t.certo(c.x === 0 && c.width >= 1430 && c.height >= 880, `a visualização ocupa ${Math.round(c.width)} x ${Math.round(c.height)}`);
      await t.clicar("[data-visualizacao-contrato] button[aria-label=Fechar], [data-visualizacao-contrato] a[aria-label=Fechar]"); await t.pg.waitForURL(/\/contratos(\?|$)/, { timeout: 5000 }); await t.pronta(300); t.certo(await t.ha("[data-tabela-contratos]"), `o × leva a ${t.rota()}`);
    } },
    382: { confere: "Tudo numa página só: venda, recorrência, itens, pagamento, envio e histórico", faz: async (t) => {
      await abrir(t, PREVISTO); t.igual(await t.quantos("[data-visualizacao-contrato] [role=tab]"), 0, "abas");
      const s = (await t.texto("[data-visualizacao-contrato]")).toLowerCase(), i = ["informações da venda", "configurações de recorrência", "itens da venda", "pagamento", "nota fiscal e envio", "histórico"].map((x) => s.indexOf(x));
      t.certo(i.every((x) => x >= 0), `falta uma das partes: ${i}`); t.certo(i[0] < i[1] && i[1] < i[2] && i[2] < i[4] && i[4] < i[5], "as partes estão fora da ordem");
    } },
    383: { confere: "Voltar, Outras ações e Editar no rodapé preso", faz: async (t) => {
      await abrir(t, PREVISTO); const pos = async () => { const l = []; for (const b of ["Voltar", "Outras ações", "Editar"]) l.push(await t.caixa("[data-visualizacao-contrato] button, [data-visualizacao-contrato] a", new RegExp(`^\\s*${b}\\s*$`))); return l; };
      const a = await pos(); await t.rolar(900); const d = await pos();
      t.certo(a[0].x < a[1].x && a[1].x < a[2].x && a.every((c) => c.y > 800), "os três não estão no rodapé, nessa ordem"); t.certo(a.every((c, i) => Math.abs(c.y - d[i].y) < 2), "o rodapé sai do lugar ao rolar");
    } },
    384: { confere: "Outras ações tem Encerrar contrato, com confirmação própria, e encerra", faz: async (t) => {
      await clonar(t); const url = t.pg.url(); await outras(t, "Encerrar contrato"); t.certo(/^Encerrar o contrato/.test(await t.janela()), `abre ${await t.janela()}`);
      await t.clicar(t.pg.locator("[role=dialog] button, [role=alertdialog] button", { hasText: "Encerrar contrato" }).last()); await t.pronta(900); await t.pg.goto(url); await t.pronta();
      t.certo(/Encerrado/.test((await t.texto("[data-visualizacao-contrato]")).slice(0, 200)), "o contrato não fica Encerrado"); await outras(t, "Excluir"); await t.pronta(500);
      const b = t.pg.locator("[role=dialog] button, [role=alertdialog] button", { hasText: /^\s*Excluir\s*$/ }).last(); if (await b.count()) await t.clicar(b);
    } },
    385: { confere: "Outras ações tem Excluir, e o contrato sem nada faturado sai", faz: async (t) => {
      const codigo = await clonar(t), url = t.pg.url(); await outras(t, "Excluir"); await t.pronta(600);
      const j = await t.texto("[role=dialog] >> nth=-1"), b = t.pg.locator("[role=dialog] button, [role=alertdialog] button", { hasText: /^\s*Excluir\s*$/ }).last(); t.certo(await b.count(), `Excluir responde: ${j.slice(0, 160)}`);
      await t.clicar(b); await t.pg.waitForURL((u) => !url.endsWith(u.pathname), { timeout: 8000 }); await t.ir("/contratos?pagina=1&status=TODOS"); await pesquisar(t, codigo); t.certo(!(await codigos(t)).includes(codigo), `${codigo} continua na lista`);
    } },
    386: { confere: "Renovar e Reajustar na mesma gaveta, cada um com sua chave", faz: async (t) => {
      await abrir(t, PREVISTO); await t.clicar("[data-visualizacao-contrato] button", "Renovar contrato"); const g = "[data-dialogo-renovacao]"; t.certo(await t.ha(g), "não abre a gaveta");
      t.igual(await t.quantos(`${g} [role=switch]`), 2, "chaves"); const r = t.pg.locator("[data-chave-reajustar]").getByRole("switch"); if (await r.getAttribute("aria-checked") !== "true") await t.clicar(r);
      await t.pg.locator("[data-renovar-percentual]").fill("10"); await t.pg.locator("[data-renovar-meses]").fill("12"); await t.pronta(300);
      t.certo(/180,00 → R\$ 198,00/.test(await t.texto("[data-valor-reajustado]")), `10% mostra ${await t.texto("[data-valor-reajustado]")}`); t.igual(await t.texto("[data-confirmar-renovacao]"), "Renovar e reajustar", "botão");
      const s = t.pg.locator("[data-chave-renovar]").getByRole("switch"); await t.clicar(s); t.igual(await t.texto("[data-confirmar-renovacao]"), "Reajustar", "botão com Renovar desligado");
    } },
    387: { confere: "Editar pergunta antes: só a próxima cobrança ou todas as próximas", faz: async (t) => {
      await abrir(t, PREVISTO); const o = "[data-dialogo-editar-contrato]"; await t.clicar("[data-editar-contrato]"); const s = await t.texto(o);
      t.certo(/Só a próxima cobrança/.test(s) && /Todas as próximas cobranças/.test(s), `Editar mostra ${s.slice(0, 120)}`);
      await t.clicar(`${o} label, ${o} button`, /^\s*Só a próxima cobrança/); await t.clicar("[data-continuar-edicao]"); await t.pronta(700); t.certo(/aplicar=PROXIMA/.test(t.rota()) && /Mudando só a parcela/.test(await t.texto("[role=dialog], main")), `Só a próxima leva a ${t.rota()}`);
      await abrir(t, PREVISTO); await t.clicar("[data-editar-contrato]"); await t.clicar(`${o} label, ${o} button`, /^\s*Todas as próximas/); await t.clicar("[data-continuar-edicao]"); await t.pronta(700); t.certo(/\/editar\?aplicar=TODAS/.test(t.rota()), `Todas as próximas leva a ${t.rota()}`);
    } },
    388: { confere: "Na edição, Cliente e Data de início não se trocam", faz: async (t) => {
      await abrir(t, PREVISTO); await t.clicar("[data-editar-contrato]"); await t.clicar("[data-continuar-edicao]"); await t.pg.waitForURL(/\/editar/, { timeout: 8000 }); await t.pronta(500);
      t.certo(await t.ha("[data-inicio-travado]"), "a Data de início continua aberta para troca"); t.certo(!(await t.ha("input[aria-label='Data de início'], input[aria-label='Pesquisar cliente']")), "Cliente ou Data de início têm campo"); t.certo(/Papelaria Folha Nova/.test(await t.texto("[data-informacoes-contrato]")), "o cliente não aparece como texto");
    } },
  },
}];
