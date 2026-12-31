// Categorias financeiras e Centros de custo. Grupos, categorias e centros "da conferência" vêm da semente c.ts.
let vez = Date.now() % 1e8;
const unico = (s) => `${s} ${(vez++).toString(36).toUpperCase()}`;
const toast = async (t, re) => { await t.pg.locator("body").getByText(re).first().waitFor({ timeout: 8000 }).catch(() => t.certo(false, `não apareceu o aviso ${re}`)); };
const CAT = "/financeiro/categorias", CEN = "/financeiro/centros-custo";
const aba = (t, qual) => t.clicar("[role=tab]", new RegExp(`^Categorias de ${qual}`));
const grupo = (t, nome) => t.achar("[data-grupo]", nome).first();
const abrirGrupo = async (t, nome) => { const g = grupo(t, nome).locator("[data-alternar-grupo]"); if ((await g.getAttribute("aria-expanded")) !== "true") await g.click(); };
const categoria = (t, nome) => t.achar("[data-categoria]", nome).first();
const gaveta = (t) => t.achar("[role=dialog]").last();
const rotulos = async (t) => (await t.textos(gaveta(t).locator("form label, form [data-rotulo]"))).map((x) => x.replace(/\s*\*$/, ""));
/** O botão está na linha do título da página */
async function naLinhaDoTitulo(t, botao) {
  const [h, b] = [await t.caixa("main h1"), await t.caixa(botao)];
  t.certo(Math.abs(h.y + h.height / 2 - b.y - b.height / 2) < 24, `o botão está a ${Math.round(b.y - h.y)} px da linha do título`);
  return b;
}
const abrirPadrao = async (t) => { await t.clicar("[data-configurar-padrao]"); await t.achar("[data-categorias-padrao]").waitFor(); };
const linhaCentro = (t, nome) => t.achar("main table tbody tr", nome).first();

export default [{
  id: "categorias-financeiras", nome: "Categorias financeiras", rota: CAT,
  retrato: {
    menus: [["Cadastrar", "[data-cadastrar]"]],
    cliques: [["Configurar categorias padrão", "[data-configurar-padrao]"], ["Editar grupo", "[data-grupo] [data-editar]"], ["Nova categoria no grupo", "[data-novo-no-grupo]"], ["Categorias de despesa", "[role=tab]", /^Categorias de despesa/]],
    celular: { menus: [["Cadastrar", "[data-cadastrar]"]], cliques: [["Categorias de despesa", "[role=tab]", /^Categorias de despesa/]] },
  },
  linhas: {
    265: { confere: "Configurar categorias padrão e Cadastrar, no topo", decisao: "botões do topo à direita, o principal por último (Edione, 23/12)", faz: async (t) => {
      const [p, c] = [await t.caixa("[data-configurar-padrao]"), await t.caixa("[data-cadastrar]")]; t.certo(p.x + p.width <= c.x && c.x + c.width > 1380, "Cadastrar não é o último botão à direita");
    } },
    266: { confere: "Cadastrar com Categoria de receita e Categoria de despesa", faz: async (t) => {
      t.igual(await t.menu("[data-cadastrar]"), ["Categoria de receita", "Categoria de despesa"], "menu Cadastrar");
      await t.clicar("[role=menuitem]", "Categoria de despesa"); t.igual(await t.janela(), "Nova categoria de despesa", "gaveta");
    } },
    267: { confere: "Os grupos vêm fechados", faz: async (t) => {
      for (const q of ["receita", "despesa"]) { await aba(t, q); t.certo(await t.quantos("[data-alternar-grupo]") > 0, `sem grupos em ${q}`); t.igual(await t.quantos("[data-alternar-grupo][aria-expanded=true]"), 0, `grupos abertos em ${q}`); }
      await abrirGrupo(t, "Despesas da conferência"); t.certo(await categoria(t, "Tarifas da conferência").count(), "clicar no grupo não abre"); await t.ir(CAT); t.igual(await t.quantos("[data-alternar-grupo][aria-expanded=true]"), 0, "grupos abertos depois de voltar");
    } },
    268: { confere: "Abas de receita e despesa em blocos iguais, coladas na tabela, com a barra em cima da ativa", faz: async (t) => {
      const abas = t.achar("[role=tab]").filter({ hasText: /^(Categorias de|A classificar)/ }), cx = await Promise.all((await abas.all()).map((a) => a.boundingBox())), tab = await t.caixa("[data-arvore]");
      t.ordem(await t.textos(abas), ["Categorias de receita", "Categorias de despesa"], "abas");
      t.certo(cx.every((c) => Math.abs(c.width - cx[0].width) < 3) && Math.abs(cx.reduce((s, c) => s + c.width, 0) - tab.width) < 6, "as abas não têm a mesma largura nem ocupam a da tabela");
      t.certo(Math.abs(tab.y - cx[0].y - cx[0].height) <= 2, `vão de ${Math.round(tab.y - cx[0].y - cx[0].height)} px entre as abas e a tabela`);
      const barra = (i) => abas.nth(i).evaluate((e) => { const s = getComputedStyle(e); return `${s.borderTopWidth} ${s.borderTopColor} ${s.boxShadow}`; }); t.certo((await barra(0)) !== (await barra(1)), "a aba ativa não tem a barra em cima");
      await aba(t, "despesa"); t.certo(await grupo(t, "Despesas da conferência").count(), "a aba de despesa não troca a lista");
    } },
    269: { confere: "ⓘ ao lado de Nome da categoria", faz: async (t) => {
      const d = t.achar("[data-arvore] button[data-dica]").first(), [c, n] = [await d.boundingBox(), await t.achar("[data-arvore] > div").first().boundingBox()]; t.certo(Math.abs(c.y + c.height / 2 - n.y - n.height / 2) < 8 && c.x < n.x + 160, "o ⓘ não está ao lado de Nome da categoria");
      await t.pg.mouse.move(900, 600); await t.pg.waitForTimeout(500); await d.hover(); await t.pg.waitForTimeout(400); t.certo((await t.textos("[role=tooltip]")).join("").length > 30, "o ⓘ não abre a explicação");
    } },
    270: { confere: "Só o grupo tem o + de nova categoria", decisao: "plano em dois níveis (Edione, 11/12)", faz: async (t) => {
      await abrirGrupo(t, "Receitas da conferência"); const g = grupo(t, "Receitas da conferência");
      t.igual(await g.locator("[data-novo-no-grupo]").count(), 1, "+ no grupo"); t.igual(await categoria(t, "Serviços da conferência").locator("[data-novo-no-grupo]").count(), 0, "+ na categoria");
      await g.locator("[data-novo-no-grupo]").click(); t.igual(await t.janela(), "Nova categoria de receita", "gaveta"); await t.temTexto("Receitas da conferência", gaveta(t).locator("[data-campo=grupoId]"));
    } },
    271: { confere: "Categoria em uso: a janela pede a Nova categoria, e Alterar e excluir categoria leva os lançamentos para ela", faz: async (t) => {
      await aba(t, "despesa"); await abrirGrupo(t, "Despesas da conferência"); await categoria(t, "Categoria em uso da conferência").locator("[data-excluir]").click();
      const j = t.achar("[data-excluir-em-uso]").first(); await j.waitFor(); await t.pronta(400); await t.temTexto(/1 (conta a pagar|despesa|lançamento)/, j.locator("[data-uso-categoria]")); await t.temTexto("Nova categoria", j);
      t.igual((await t.textos("[role=dialog] button")).filter((x) => /excluir/i.test(x)), ["Alterar e excluir categoria"], "botão");
      await t.clicar("[data-alterar-e-excluir]"); t.certo(await t.ha("[data-excluir-em-uso]"), "trocou sem escolher a nova categoria"); await t.clicar("[data-cancelar-janela]");
      // A troca inteira, numa categoria que o robô cria e usa
      const nome = unico("Categoria do robô"), conta = unico("Conta do robô");
      const [cat, lanc] = await t.pg.evaluate(async ([nome, conta]) => {
        const p = (u, b) => fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) }));
        const c = await p("/api/categorias-financeiras/plano", { nome, tipo: "DESPESA", grupo: false, grupoId: null, cor: "#64748b" }), v = new Date().toISOString().slice(0, 10);
        return [c, await p("/api/contas-pagar", { descricao: conta, valorTotal: 13.57, dataVencimento: v, dataCompetencia: v, categoriaId: c.d?.id })];
      }, [nome, conta]);
      t.certo(cat.ok && lanc.ok, `não criou o que ia trocar: ${JSON.stringify([cat.d, lanc.d]).slice(0, 200)}`);
      await t.ir(CAT); await aba(t, "despesa"); await categoria(t, nome).locator("[data-excluir]").click(); await t.achar("[data-uso-categoria]").first().waitFor();
      await t.clicar("[data-excluir-em-uso] [data-busca-select]"); await t.pg.keyboard.type("Material da conf"); await t.clicar("[role=option]", "Material da conferência");
      await t.clicar("[data-alterar-e-excluir]"); await toast(t, /Os lançamentos passaram para Material da conferência/); await t.pronta(500); t.igual(await categoria(t, nome).count(), 0, "a categoria trocada na lista");
      await t.ir(`/financeiro/contas-pagar?periodo=todos&fornecedor=${encodeURIComponent(conta)}`); await t.temTexto(/Material da conferência/);
    } },
    272: { confere: "Categoria padrão de uma operação: aviso próprio que manda desvincular em Configurar categorias padrão", faz: async (t) => {
      await abrirGrupo(t, "Receitas da conferência"); await categoria(t, "Categoria padrão da conferência").locator("[data-excluir]").click(); await t.achar("[data-aviso-padrao]").first().waitFor();
      await t.temTexto(/é a categoria padrão de .+desvincule/, "[data-aviso-padrao]"); await t.clicar("[data-abrir-padrao]"); await t.pronta(400); t.igual(await t.janela(), "Configurar categorias financeiras padrão", "gaveta");
    } },
    273: { confere: "Campos Descrição e Aparecer dentro da categoria, com ⓘ", faz: async (t) => {
      await abrirGrupo(t, "Receitas da conferência"); await categoria(t, "Serviços da conferência").locator("[data-editar]").click(); await gaveta(t).first().waitFor({ timeout: 5000 }); await t.pronta(300); t.igual(await t.janela(), "Editar categoria de receita", "gaveta");
      t.igual(await rotulos(t), ["Descrição", "Aparecer dentro da categoria"], "campos"); t.certo(await t.ha(gaveta(t).locator("button[aria-label='Ajuda: Aparecer dentro da categoria']")), "falta o ⓘ");
    } },
    274: { confere: "A escolha do grupo é uma lista com campo de busca dentro", faz: async (t) => {
      await abrirGrupo(t, "Receitas da conferência"); await categoria(t, "Serviços da conferência").locator("[data-editar]").click(); await t.clicar("[data-campo=grupoId]"); t.certo(await t.ha("[data-lista-busca] [data-campo-busca]"), "a lista não tem o campo de busca");
      const n = await t.quantos("[data-lista-busca] [role=option]"); await t.pg.keyboard.type("da conferência"); await t.pg.waitForTimeout(250); t.certo((await t.quantos("[data-lista-busca] [role=option]")) < n || n === 1, "a busca não filtra"); await t.temTexto("Receitas da conferência", "[data-lista-busca]");
    } },
    275: { confere: "Só os dois campos na gaveta (a cor fica dentro da Descrição)", faz: async (t) => {
      await abrirGrupo(t, "Receitas da conferência"); await categoria(t, "Serviços da conferência").locator("[data-editar]").click(); t.igual((await rotulos(t)).length, 2, "campos");
      const [c, n] = [await t.caixa("[data-campo=cor]"), await t.caixa("[data-campo=nome]")]; t.certo(c.x > n.x && c.x + c.width <= n.x + n.width && c.y >= n.y - 1, "a cor não está dentro da Descrição");
    } },
    276: { confere: "Cancelar na ponta esquerda do rodapé e o botão principal na direita", faz: async (t) => {
      await abrirGrupo(t, "Receitas da conferência"); await categoria(t, "Serviços da conferência").locator("[data-editar]").click(); await t.pg.waitForTimeout(300);
      const [g, a, b] = [await gaveta(t).boundingBox(), await t.caixa(gaveta(t).locator("button"), /^\s*Cancelar\s*$/), await t.caixa("[data-salvar-categoria]")];
      t.certo(b.x + b.width > g.x + g.width - 40, "o botão principal não fica na direita"); t.certo(a.x < g.x + 40, `Cancelar fica a ${Math.round(a.x - g.x)} px da ponta esquerda, junto do Salvar`);
    } },
    277: { confere: "Gaveta Configurar categorias financeiras padrão", faz: async (t) => { await abrirPadrao(t); t.igual(await t.janela(), "Configurar categorias financeiras padrão", "título"); } },
    278: { confere: "Só aparecem as operações que o Frivo usa: descontos, multas, juros e tarifas", decisao: "Desde 24/12 (#2240) fretes, impostos retidos, descontos incondicionais e perdas saíram da tela, porque nada no financeiro usa a categoria delas (decisão do Edione, 30/12)", faz: async (t) => {
      await abrirPadrao(t); const ops = await t.textos("[data-operacao] > span"); const i = (re) => ops.findIndex((x) => re.test(x));
      t.certo(i(/desconto/i) === 0 && i(/multa/i) > 0 && i(/tarifa/i) > i(/juros/i) && i(/frete|retid|perda/i) < 0, `ordem: ${ops.slice(0, 12).join(", ")}`);
    } },
    279: { confere: "ⓘ em cada operação, com o que ela é", faz: async (t) => {
      await abrirPadrao(t); const n = await t.quantos("[data-operacao]"); t.igual(await t.quantos("[data-operacao] > span button[data-dica]"), n, "ⓘ nas operações");
      await t.achar("[data-operacao] button[data-dica]").first().hover(); await t.pg.waitForTimeout(400); t.certo((await t.textos("[role=tooltip]")).join("").length > 20, "o ⓘ não abre a explicação");
    } },
    280: { confere: "Raio na categoria sugerida; × limpa; a seta traz a sugestão de volta", faz: async (t) => {
      await abrirPadrao(t); const op = t.achar("[data-operacao]").filter({ has: t.pg.locator("[data-sugerida]") }).first(); t.certo(await op.count(), "nenhuma operação com a sugestão");
      const id = await op.getAttribute("data-operacao"), o = t.achar(`[data-operacao='${id}']`), nome = await t.texto(o.locator("[data-valor-escolhido]"));
      t.certo(await o.locator("[data-busca-select] [data-sugerida]").count(), "o raio não fica dentro do campo"); await o.locator("[data-limpar-busca]").click();
      t.igual(await o.locator("[data-sugerida]").count(), 0, "raio depois de limpar"); await o.locator("[data-voltar-sugestao]").click(); t.igual(await t.texto(o.locator("[data-valor-escolhido]")), nome, "sugestão de volta");
    } },
    281: { confere: "Aviso azul no alto: a categoria só aparece na DRE pela linha vinculada, com o caminho para editar", faz: async (t) => {
      await abrirPadrao(t); await t.temTexto(/só aparece na DRE/, "[data-aviso-dre]"); t.certo((await t.caixa("[data-aviso-dre]")).y < (await t.caixa("[data-operacao]")).y, "o aviso não fica no alto");
      await t.clicar("[data-aviso-dre] a"); await t.pg.waitForURL(/dre\/configurar/, { timeout: 8000 });
    } },
    696: { confere: "Os botões do topo ficam na linha do título, em Categorias e em Centros de custo", faz: async (t) => {
      for (const b of ["[data-cadastrar]", "[data-configurar-padrao]"]) await naLinhaDoTitulo(t, b); await t.ir(CEN); await naLinhaDoTitulo(t, "[data-acao=novo-cadastro]");
    } },
    712: { confere: "Editar grupo usa a mesma gaveta da categoria: Descrição e Aparecer dentro da categoria", decisao: "sem Aparecer dentro da categoria no grupo: plano em dois níveis (Edione, 11/12)", faz: async (t) => {
      await grupo(t, "Receitas da conferência").locator("[data-editar]").first().click(); t.igual(await t.janela(), "Editar categoria de receita", "gaveta"); t.igual((await rotulos(t))[0], "Descrição", "primeiro campo");
    } },
  },
}, {
  id: "centros-custo", nome: "Centros de custo", rota: CEN,
  retrato: {
    menus: [["Mais ações", "main button", /^\s*Mais (ações|opções)\s*$/], ["Ações da linha", "main table tbody button", /^\s*Ações\s*$/], ["Colunas", "main thead button[aria-label*=olunas]"]],
    cliques: [["Novo centro de custo", "[data-acao=novo-cadastro]"], ["Inativos", "[role=tab]", /^Inativos/]],
    celular: { menus: [["Mais opções", "main button", /^\s*Mais (ações|opções)\s*$/]], cliques: [["Novo centro de custo", "[data-acao=novo-cadastro]"]] },
  },
  linhas: {
    282: { confere: "Código e Nome em colunas separadas, as duas com ordenação; Código opcional no cadastro", faz: async (t) => {
      t.ordem(await t.colunas(), ["Código", "Nome", "Situação"], "colunas"); const nomes = async (i) => (await t.textos(`main table tbody tr td:nth-child(${i})`));
      const col = (await t.pg.locator("main table thead th").allInnerTexts()).findIndex((x) => x.trim().startsWith("Nome")) + 1;
      await t.clicar("main thead th button", /^Nome/); await t.pronta(600); const a = await nomes(col); await t.clicar("main thead th button", /^Nome/); await t.pronta(600); const b = await nomes(col);
      t.certo(a.length > 1 && a.join() !== b.join() && [...a].reverse().join() === b.join(), `Nome não ordena: ${a} | ${b}`);
      await t.clicar("main thead th button", /^Código/); await t.pronta(600); await t.temTexto("CF-01", linhaCentro(t, "Operação da conferência"));
      await t.clicar("[data-acao=novo-cadastro]"); t.certo(/Código/.test(await t.texto(gaveta(t))) && !/Código\s*\*/.test(await t.texto(gaveta(t))), "Código obrigatório ou ausente no cadastro");
    } },
    283: { confere: "Selo Ativo ou Inativo em toda linha, com ordenação", faz: async (t) => {
      await t.clicar("[role=tab]", /^Todos/); await t.pronta(600); const linhas = await t.textos("main table tbody tr"); t.certo(linhas.every((x) => /\b(Ativo|Inativo)\b/.test(x)), "linha sem selo");
      await t.temTexto("Inativo", linhaCentro(t, "Centro antigo da conferência")); t.certo(await t.ha("main thead th button", /^Situação/), "Situação não tem ordenação");
    } },
    284: { confere: "Ativos, Inativos e Todos em três blocos de um terço, com o número grande, colados na tabela", faz: async (t) => {
      const abas = t.achar("main [role=tab]"), cx = await Promise.all((await abas.all()).map((a) => a.boundingBox())), tab = await t.caixa("main table");
      t.igual((await t.textos(abas)).map((x) => x.replace(/ ?\d+$/, "")), ["Ativos", "Inativos", "Todos"], "blocos"); t.certo(cx.every((c) => Math.abs(c.width - tab.width / 3) < 6), "os blocos não têm um terço da largura");
      const fonte = await abas.first().evaluate((e) => Math.max(...[...e.querySelectorAll("*")].map((x) => parseFloat(getComputedStyle(x).fontSize)))); t.certo(fonte >= 17, `o número tem ${fonte}px`);
      const vao = Math.round(tab.y - cx[0].y - cx[0].height); t.certo(vao <= 3, `vão de ${vao} px entre os blocos e a tabela`);
    } },
    285: { confere: "Ações da linha com Editar, Excluir e Inativar", faz: async (t) => {
      t.igual(await t.menu(linhaCentro(t, "Administração da conferência").locator("button"), /^\s*Ações\s*$/), ["Editar", "Excluir", "Inativar"], "Ações");
      await t.clicar("[role=menuitem]", "Editar"); t.certo(await t.ha("[role=dialog] input"), "Editar não abre o cadastro"); await t.ir(CEN);
      const nome = "Administração da conferência"; await t.clicar(linhaCentro(t, nome).locator("button"), /^\s*Ações\s*$/); await t.clicar("[role=menuitem]", "Inativar"); await t.pronta(500); if (await t.ha("[role=alertdialog] button, [role=dialog] button", /^(Sim, i|I)nativar$/)) await t.clicar("[role=alertdialog] button, [role=dialog] button", /^(Sim, i|I)nativar$/);
      await t.pg.waitForTimeout(2000); await t.ir(`${CEN}?aba=inativos`); t.certo(await linhaCentro(t, nome).count(), "Inativar não levou para Inativos");
      await t.clicar(linhaCentro(t, nome).locator("button"), /^\s*Ações\s*$/); await t.clicar("[role=menuitem]", "Reativar"); await t.pronta(500); await t.clicar("[role=alertdialog] button, [role=dialog] button", /^(Sim, r|R)eativar$/);
      await t.pg.waitForTimeout(2000); await t.ir(`${CEN}?aba=ativos`); t.certo(/\bAtivo\b/.test(await t.texto(linhaCentro(t, nome))), "Reativar não devolveu para Ativos");
    } },
    286: { confere: "A contagem de uso, a mais do Frivo, soma receitas e despesas", faz: async (t) => {
      const s = await t.texto(linhaCentro(t, "Operação da conferência")); t.certo(!/Usado em/.test((await t.colunas()).join()) || /\d+ receitas? e \d+ despesas?/.test(s), `uso: ${s}`);
    } },
    287: { confere: "Novo centro de custo no topo", decisao: "botões do topo à direita (Edione, 23/12)", faz: async (t) => { const b = await naLinhaDoTitulo(t, "[data-acao=novo-cadastro]"); t.certo(b.x + b.width > 1380, "o botão não está à direita"); t.igual(await t.texto("[data-acao=novo-cadastro]"), "Novo centro de custo", "botão"); } },
    288: { confere: "Tela cheia com Informações gerais, Código e Nome; Cancelar à esquerda e Salvar à direita", faz: async (t) => {
      await t.clicar("[data-acao=novo-cadastro]"); const g = gaveta(t), c = await g.boundingBox(); t.certo(c.width >= 1400 && c.height >= 850, `a janela tem ${Math.round(c.width)} x ${Math.round(c.height)}`); t.igual(await t.janela(), "Novo centro de custo", "título");
      const s = (await g.innerText()).split("\n").map((x) => x.replace(/\s*\*$/, "").trim()).filter(Boolean); t.ordem(s, [/^Informações gerais$/i, "Código", "Nome", "Cancelar", "Salvar"], "tela");
      const [a, b] = [await t.caixa(g.locator("button"), /^\s*Cancelar\s*$/), await t.caixa(g.locator("button"), /^\s*Salvar\s*$/)]; t.certo(a.x < 200 && b.x + b.width > 1240 && Math.abs(a.y - b.y) < 4, `Cancelar em ${Math.round(a.x)} e Salvar em ${Math.round(b.x)}`);
    } },
    289: { confere: "O botão de sair é Cancelar", faz: async (t) => { await t.clicar("[data-acao=novo-cadastro]"); await t.clicar(gaveta(t).locator("button"), /^\s*Cancelar\s*$/); t.igual(await t.janela(), "", "janela depois de Cancelar"); } },
  },
}];
