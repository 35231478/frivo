// Painel financeiro e Histórico. Dados da base e da semente c.ts.
const HIST = "/financeiro/historico", PAINEL = "/financeiro";
const aDireita = (b, t) => b.x + b.width > t.largura - 60;
const cartao = (t, titulo) => t.achar(`[data-secao=${titulo}]`).first();

export default [{
  id: "historico-financeiro", nome: "Histórico", rota: HIST,
  retrato: {
    menus: [["Nova", "main button", /^\s*Nova\s*$/], ["Colunas", "main thead [data-colunas-menu]"]],
    cliques: [["Período anterior", "main button[aria-label='Período anterior']"]],
    celular: { menus: [], cliques: [["Período anterior", "main button[aria-label='Período anterior']"]] },
  },
  linhas: {
    260: { confere: "Nova ▾ no topo, com Receita, Despesa e Transferência (à direita, por decisão do Edione)", faz: async (t) => {
      const b = await t.caixa("main button", /^\s*Nova\s*$/), h = await t.caixa("main h1"); t.certo(aDireita(b, t) && Math.abs(b.y - h.y) < 24, "Nova não fica na linha do título, à direita");
      t.ordem(await t.menu("main button", /^\s*Nova\s*$/), [/^Receita/, /^Despesa/, /^Transferência/], "Nova"); await t.clicar("[role=menuitem]", "Despesa"); await t.pg.waitForTimeout(600); await t.pronta(500); t.certo(/^Nova despesa/.test(await t.janela() || await t.texto("h1")), `Despesa abre ${await t.janela() || await t.texto("h1")}`);
    } },
    261: { confere: "Botão de lupa à direita do campo, que pesquisa ao clicar", faz: async (t) => {
      const campo = t.achar("main input[placeholder=Pesquisar]").first(), c = await campo.boundingBox(); await campo.fill("Aluguel do galpão");
      const lupa = t.achar("main button[aria-label^=Pesquisar], main button[title^=Pesquisar]").first(); t.certo(await lupa.count(), "não há botão de lupa"); const l = await lupa.boundingBox(); t.certo(l.x >= c.x + c.width - 60 && Math.abs(l.y + l.height / 2 - c.y - c.height / 2) < 8, "a lupa não fica à direita do campo");
      await lupa.click(); await t.pg.waitForTimeout(700); await t.pronta(500); const a = await t.textos("[data-linha-historico] [data-acao]"); t.certo(a.length > 0 && a.every((x) => x.includes("Aluguel do galpão")), `resultado: ${a.slice(0, 3).join(" | ")}`);
    } },
    262: { confere: "Adicionou o pagamento e Baixou o recebimento, com o nome do lançamento", faz: async (t) => {
      for (const [q, re] of [["Adicionou o pagamento", /^Adicionou o pagamento “.+”/], ["Baixou o recebimento", /^Baixou o recebimento “.+”/]]) {
        await t.ir(`${HIST}?q=${encodeURIComponent(q)}`); let a = await t.textos("[data-linha-historico] [data-acao]"); if (!a.length) { await t.clicar("main button[aria-label='Período anterior']"); await t.pronta(500); a = await t.textos("[data-linha-historico] [data-acao]"); } t.certo(a.length && a.every((x) => re.test(x)), `${q}: ${a.slice(0, 2).join(" | ") || "nenhuma ação"}`);
      }
    } },
    263: { confere: "Valor sempre sem sinal e sem cor", faz: async (t) => {
      const v = await t.achar("[data-linha-historico] [data-valor]").evaluateAll((l) => l.map((e) => [e.innerText.trim(), getComputedStyle(e).color])); const texto = await t.estilo("[data-linha-historico] [data-acao]", "color");
      t.certo(v.length > 3, "faltam valores"); t.igual(v.filter((x) => !/^[\d.]+,\d\d$/.test(x[0]) || x[1] !== texto), [], "valores com sinal ou cor");
    } },
    264: { confere: "Linha simples, uma ação por linha", faz: async (t) => {
      const h = await t.achar("[data-linha-historico]").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height)); t.certo(h.length > 3 && Math.max(...h) <= 40, `linha com ${Math.max(...h)} px de altura`); t.igual(await t.quantos("[data-ver-mudancas][aria-expanded=true]"), 0, "detalhes abertos");
      await t.ir(`${HIST}?q=${encodeURIComponent("Combustível da conferência")}`); const l = t.achar("[data-linha-historico]").filter({ has: t.pg.locator("[data-ver-mudancas]") }).first(), alto = async () => (await l.boundingBox()).height, antes = await alto(); await t.clicar(l.locator("[data-ver-mudancas]")); await t.pg.waitForTimeout(300); t.certo((await alto()) > antes, "a mudança não abre na linha"); await t.clicar(l.locator("[data-ver-mudancas]")); await t.pg.waitForTimeout(300); t.igual(await alto(), antes, "altura depois de fechar");
    } },
    716: { confere: "Data e hora no formato 10/12/2026 20:04", faz: async (t) => {
      const d = await t.textos("[data-linha-historico] td:first-child"); t.certo(d.length > 3, "sem linhas"); t.igual(d.filter((x) => !/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(x)), [], "datas fora do formato");
    } },
  },
}, {
  id: "painel-financeiro", nome: "Painel financeiro", rota: PAINEL,
  retrato: {
    menus: [["O que ver", "[data-acao=lado-painel]"], ["Menu do fluxo", "[data-menu-painel]"], ["Menu das vendas", "[data-secao=faturamento] [data-menu-painel]"]],
    cliques: [["Relação de contas", "[data-relacao-contas]"], ["Nova venda", "main a", "Nova venda"], ["Nova despesa", "main a", "Nova despesa"], ["Personalizar", "main button", "Personalizar"]],
    celular: { cliques: [["Relação de contas", "[data-relacao-contas]"], ["Nova despesa", "main a", "Nova despesa"]] },
  },
  linhas: {
    290: { confere: "A tela se chama Painel financeiro", decisao: "o Frivo tem dois painéis, e o nome diz qual é (a confirmar com o Edione)", faz: async (t) => t.igual(await t.texto("main h1"), "Painel financeiro", "título") },
    291: { confere: "Seletor A receber e a pagar ▾ à esquerda, acima dos cartões, escolhe o que ver", faz: async (t) => {
      const escolher = async (item) => { await t.pg.mouse.move(900, 700); await t.pg.waitForTimeout(500); await t.clicar("[data-acao=lado-painel]"); await t.clicar("[role=menuitem]", item); await t.pg.waitForTimeout(400); }, blocos = async () => (await t.textos("[data-bloco=receber-pagar] h2, [data-bloco=receber-pagar] h3")).filter((x) => /^A (receber|pagar)$/.test(x));
      const b = await t.caixa("[data-acao=lado-painel]"); t.certo(b.x < 120, "o seletor não fica à esquerda");
      try { t.igual(await t.menu("[data-acao=lado-painel]"), ["A receber e a pagar", "A receber", "A pagar"], "menu"); await t.esc(); await escolher(/^A receber$/); t.igual(await blocos(), ["A receber"], "blocos com A receber"); await t.ir(PAINEL); t.igual(await blocos(), ["A receber"], "a escolha ao voltar"); await escolher(/^A pagar$/); t.igual(await blocos(), ["A pagar"], "blocos com A pagar"); }
      finally { await escolher("A receber e a pagar"); }
      t.igual(await blocos(), ["A receber", "A pagar"], "blocos"); await t.pg.waitForTimeout(400);
    } },
    292: { confere: "Relação de contas a receber/pagar à direita, acima dos cartões, abre o relatório num clique", faz: async (t) => {
      const b = await t.caixa("main a", "Relação de contas a receber/pagar"), s = await t.caixa("[data-acao=lado-painel]"); t.certo(aDireita(b, t) && Math.abs(b.y - s.y) < 8, "não fica à direita, na linha do seletor");
      await t.clicar("main a", "Relação de contas a receber/pagar"); await t.pg.waitForURL(/relatorios\/relacao-contas/, { timeout: 8000 }); await t.pronta(); await t.temTexto(/Relação de contas/);
    } },
    293: { confere: "Menu ··· no canto do cartão Fluxo de caixa diário", faz: async (t) => {
      const c = cartao(t, "fluxo"); await t.temTexto("Fluxo de caixa diário", c); const [b, k] = [await t.caixa(c.locator("[data-menu-painel]")), await c.boundingBox()]; t.certo(b.x + b.width > k.x + k.width - 40, "o menu não fica no canto");
      t.igual(await t.menu(c.locator("[data-menu-painel]")), ["Ver relatório", "Fluxo de caixa mensal"], "menu"); await t.clicar("[role=menuitem]", "Ver relatório"); await t.pg.waitForURL(/\/financeiro\/fluxo-caixa/, { timeout: 8000 });
    } },
    294: { confere: "Menu ··· no canto do Gráfico de vendas", faz: async (t) => {
      const c = cartao(t, "faturamento"), itens = await t.menu(c.locator("[data-menu-painel]")); t.ordem(itens, ["Vendas por cliente", "Vendas por vendedor"], "menu"); await t.clicar("[role=menuitem]", "Vendas por cliente"); await t.pg.waitForTimeout(800); await t.pronta(); await t.temTexto(/Vendas por cliente/i);
    } },
    295: { confere: "Nova venda no bloco A receber", faz: async (t) => {
      const b = t.achar("[data-bloco=receber-pagar] a, [data-bloco=receber-pagar] button").filter({ hasText: /^\s*Nov/ }); t.igual(await t.textos(b), ["Nova venda", "Nova despesa"], "botões dos blocos"); await t.clicar(b, "Nova venda"); await t.pg.waitForTimeout(800); await t.pronta(500); t.certo(/^Nova venda/.test(await t.janela() || await t.texto("h1")), "o botão não abre a Nova venda");
    } },
    296: { confere: "Ocultar valores vale ao sair e entrar de novo", faz: async (t) => {
      const ocultos = () => t.quantos("[data-valores-ocultos]"), alternar = async (r) => { await t.clicar("[data-acao=ocultar-valores]", r); await t.pg.waitForTimeout(500); };
      if (await ocultos()) await alternar("Mostrar valores");
      try { await alternar("Ocultar valores"); t.certo(!/R\$\s*\d/.test(await t.texto("[data-secao=saldo]")), "os valores continuam à vista"); await t.ctx.clearCookies({ name: "frivo_ocultar_valores" }); await t.ir(PAINEL); t.certo(await ocultos(), "a escolha não ficou na conta: os valores voltaram sem o cookie do navegador"); }
      finally { await alternar("Mostrar valores"); } t.certo(!(await ocultos()), "Mostrar valores não devolve os valores");
    } },
    717: { confere: "O cartão Gráfico de vendas só tem o título e o ··· no canto", faz: async (t) => {
      const c = cartao(t, "faturamento"), s = await c.locator("h2, h3").first().evaluate((h) => { let e = h.parentElement; while (e.getBoundingClientRect().width < 250) e = e.parentElement; return [h.innerText.trim(), [...e.querySelectorAll("a, button")].filter((x) => x.getBoundingClientRect().y < h.getBoundingClientRect().bottom + 8).map((x) => x.innerText.trim() || x.getAttribute("aria-label"))]; });
      t.certo(/^Gráfico de vendas/.test(s[0]), `título ${s[0]}`); t.certo(s[1].length === 1 && /^Relatórios/.test(s[1][0]), `ao lado do título: ${s[1].join(", ")}`);
    } },
  },
}];
