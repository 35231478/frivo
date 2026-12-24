// Inventários: a lista, o Novo inventário em etapas, a contagem e o resumo. Linhas 603 a 619.
// Os dados "Peças …" e "Conferência semanal …" vêm de sementes/g.ts. O que a conferência cria leva a marca "Robô <linha>";
// sai no fim, menos o inventário concluído (617), que não se exclui.
import { pesquisar, titulo } from "./estoque.mjs";

const LISTA = "/estoque/contagens", NOVO = "/estoque/contagens/nova";
const linha = (t, nome) => t.achar("main tbody tr", nome).first();
const acoes = (t, nome) => linha(t, nome).locator("button", { hasText: "Ações" });
/** Os itens de um grupo do menu lateral, aberto com o mouse em cima, como a pessoa */
export async function grupoDoMenu(t, grupo) {
  const g = t.achar("aside button[aria-expanded]", grupo).first();
  for (let i = 0; i < 4 && !(await g.count()); i++) {
    await t.pg.mouse.move(600, 500); await t.pg.mouse.move(30, 300 + i); await t.pg.mouse.move(34, 306 + i);
    await g.waitFor({ timeout: 2500 }).catch(() => {});
  }
  if ((await g.getAttribute("aria-expanded")) !== "true") { await g.click(); await t.pg.waitForTimeout(400); }
  return t.textos("aside a");
}
/** Tira o mouse de cima do menu lateral, que às vezes abre com a tela e cobre o período */
export async function foraDoMenu(t) { await t.pg.mouse.move(900, 700); await t.pg.mouse.move(920, 720); await t.pronta(500); }
/** Clica e espera a tela nova: a máquina cheia demora a trocar de endereço */
export async function abre(t, rota, alvo, texto) {
  const antes = t.rota();
  await t.clicar(alvo, texto);
  await t.pg.waitForURL((u) => rota.test(u.pathname + u.search), { timeout: 8000 }).catch(() => {});
  t.certo(rota.test(t.rota()), `${texto ?? alvo} ${t.rota() === antes ? "não sai da tela" : `abre ${t.rota()}`}`);
  await t.pronta(400);
}
/** Faz e diz se o aviso apareceu: ele some sozinho antes de a tela assentar */
export async function comAviso(t, texto, faz) {
  const viu = t.pg.getByText(texto).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
  await faz(); t.certo(await viu, `não aparece o aviso "${texto}"`);
}
const RESUMO = /contagens\/c[a-z0-9]+(\?|$)/, CONTAR = /contagens\/c[a-z0-9]+\/contar/;
const coluna = async (t, nome) => { const c = await t.colunas(); t.certo(c.includes(nome), `não há a coluna ${nome}; a tabela tem ${c.join(", ")}`); return c.indexOf(nome); };
const nomeUnico = (n) => `Robô ${n} ${Date.now().toString(36)}`;
const fusivel = "Fusível térmico 10 A";

/** Preenche a etapa Dados e continua para Produtos */
async function dados(t, nome) {
  await t.pg.locator("[data-descricao]").fill(nome);
  await t.clicar("[data-continuar]");
  await t.achar("[data-busca-produtos]").first().waitFor({ timeout: 12000 });
}
async function marcar(t, produto) {
  const b = t.achar("[data-busca-produtos]").first();
  await b.fill(produto);
  await t.pg.waitForFunction(() => document.querySelectorAll("[data-produto-inventario]").length === 1, null, { timeout: 12000 });
  await t.clicar("[data-produto-inventario]");
}
/** Cria um inventário só com o fusível e para na etapa Quantidades */
async function criar(t, nome) {
  await t.ir(NOVO); await dados(t, nome); await marcar(t, fusivel);
  await t.clicar("[data-criar-inventario]");
  await t.achar("[data-quantidade-inventariada]").first().waitFor({ timeout: 15000 });
}
async function excluir(t, nome) {
  await t.ir(LISTA); await pesquisar(t, nome);
  t.certo((await t.menu(acoes(t, nome))).includes("Excluir"), "o menu do inventário novo não tem Excluir");
  await t.clicar("[role=menuitem]", "Excluir");
  await t.clicar("[role=dialog] button, [role=alertdialog] button", /^Excluir/);
  await t.pronta(500);
  t.igual(await acoes(t, nome).count(), 0, "o inventário excluído segue na lista, linhas");
}
async function saldo(t) {
  await t.ir(`/estoque?q=${encodeURIComponent("Fusível")}`);
  const i = (await t.pg.locator("main table").first().locator("thead th").allInnerTexts()).findIndex((x) => /Saldo|Quantidade|Estoque atual|Disponível/i.test(x));
  t.certo(i >= 0, `a Situação de estoque não tem coluna de saldo; tem ${(await t.colunas()).join(", ")}`);
  return Number((await linha(t, fusivel).locator("td").nth(i).innerText()).replace(/[^\d,-]/g, "").replace(",", "."));
}

export default [{
  id: "inventarios", nome: "Inventários", rota: LISTA,
  retrato: {
    menus: [["Ações, concluído", "tbody tr:has-text('Peças do almoxarifado') button", "Ações"], ["Ações, em andamento", "tbody tr:has-text('Peças do carrinho') button", "Ações"], ["Ações, nada contado", "tbody tr:has-text('Peças da bancada') button", "Ações"]],
    cliques: [["Novo inventário", "[data-novo-inventario]"], ["Novo inventário via planilha", "[data-novo-inventario-planilha]"], ["Período", "main button", "Todo o período"], ["Linha", "tbody tr td", "Peças do almoxarifado"]],
    celular: { menus: [], cliques: [["Novo inventário", "[data-novo-inventario]"]] },
  },
  linhas: {
    603: { confere: "O menu Estoque e o título dizem Inventários", rota: "/dashboard", faz: async (t) => {
      const itens = await grupoDoMenu(t, "Estoque");
      t.certo(itens.includes("Inventários"), `o menu Estoque tem ${itens.join(", ")}`);
      await abre(t, /\/estoque\/contagens$/, "aside a", /^\s*Inventários\s*$/); await t.pg.mouse.move(900, 890); t.igual(await titulo(t), "Inventários", "título");
      await t.semTexto(/Contagens|Nova contagem/);
    } },
    604: { confere: "Novo inventário e Novo inventário via planilha no topo, e os dois abrem", faz: async (t) => {
      const topo = await t.textos("[data-novo-inventario], [data-novo-inventario-planilha]");
      t.igual([...topo].sort(), ["Novo inventário", "Novo inventário via planilha"], "botões do topo");
      await abre(t, /contagens\/nova$/, "[data-novo-inventario]"); t.igual(await titulo(t), "Novo inventário", "Novo inventário abre");
      await t.ir(LISTA); await abre(t, /via=planilha/, "[data-novo-inventario-planilha]");
      await t.temTexto(/planilha/i, "body");
    } },
    605: { confere: "Período de criação no alto, e filtra pela criação", faz: async (t) => {
      const [campo, faixa] = [await t.caixa("main label, main span, main p", /^Período de criação$/), await t.caixa("main table")];
      t.certo(campo.y < faixa.y, "o Período de criação não está acima da lista");
      await foraDoMenu(t); await t.clicar("main button", "Todo o período");
      await t.clicar("[role=menuitem], [role=dialog] button, [role=option], [role=menuitemradio], main button, [data-periodo-opcao]", /^Este mês$/);
      t.certo(await t.ha("main tbody tr", "Peças do carrinho"), "o inventário criado neste mês sai da lista");
      await t.clicar("main button[aria-label='Período seguinte']");
      t.certo(!(await t.ha("main tbody tr", "Peças do carrinho")), "no mês seguinte ainda aparece o inventário deste mês");
    } },
    606: { confere: "Faixa Concluídos, Em andamento e Todos, com a contagem, e cada uma filtra", faz: async (t) => {
      const f = (await t.textos("main button")).filter((x) => /^(Concluídos|Em andamento|Todos) \d+$/.test(x));
      t.igual(f.map((x) => x.replace(/ \d+$/, "")), ["Concluídos", "Em andamento", "Todos"], "faixa");
      await t.clicar("main button", /^\s*Em andamento\s*\d+\s*$/);
      t.igual(await t.quantos("main tbody tr"), Number(f[1].match(/\d+$/)[0]), "linhas de Em andamento");
      t.certo(!(await t.ha("main tbody tr", "Peças do almoxarifado")), "o concluído aparece em Em andamento");
      await t.clicar("main button", /^\s*Concluídos\s*\d+\s*$/);
      t.certo(await t.ha("main tbody tr", "Peças do almoxarifado") && !(await t.ha("main tbody tr", "Peças do carrinho")), "Concluídos não separa os concluídos");
    } },
    607: { confere: "Colunas Data do inventário, Data de conclusão, Descrição, Situação e Ações", faz: async (t) =>
      t.ordem(await t.colunas(), ["Data do inventário", "Data de conclusão", "Descrição", "Situação", "Ações"], "colunas") },
    608: { confere: "O concluído mostra a data de conclusão; o em andamento, não", faz: async (t) => {
      const i = await coluna(t, "Data de conclusão");
      const da = async (n) => (await linha(t, n).locator("td").nth(i).innerText()).trim();
      t.certo(/^\d{2}\/\d{2}\/\d{4}$/.test(await da("Peças do almoxarifado")), `o concluído mostra "${await da("Peças do almoxarifado")}"`);
      t.igual(await da("Peças do carrinho"), "—", "data de conclusão do em andamento");
    } },
    609: { confere: "Situações Em andamento e Concluído, sem Processando", decisao: "a conclusão é na hora: não há a situação Processando (proposta a confirmar com o Edione)", faz: async (t) => {
      const i = await coluna(t, "Situação");
      const da = async (n) => (await linha(t, n).locator("td").nth(i).innerText()).trim();
      t.igual([await da("Peças do carrinho"), await da("Peças do almoxarifado")], ["Em andamento", "Concluído"], "situações");
      await t.semTexto(/Processando/);
    } },
    610: { confere: "Menu Ações com Visualizar, Ver resumo e Excluir, e Visualizar e Ver resumo abrem", faz: async (t) => {
      t.ordem(await t.menu(acoes(t, "Peças do almoxarifado")), ["Visualizar", "Ver resumo", "Excluir"], "Ações do concluído");
      await abre(t, /contagens\/c/, "[role=menuitem]", "Visualizar");
      await t.ir(LISTA); await t.menu(acoes(t, "Peças do almoxarifado")); await abre(t, RESUMO, "[role=menuitem]", "Ver resumo");
      t.certo(await t.ha("[data-produtos-resumo]"), `Ver resumo abre ${t.rota()}, sem a tabela do resumo`);
      await t.ir(LISTA);
      for (const n of ["Peças do carrinho", "Peças da bancada"]) { t.ordem(await t.menu(acoes(t, n)), ["Visualizar", "Excluir"], `Ações de ${n}`); await t.esc(); }
    } },
    611: { confere: "Novo inventário em tela cheia, em etapas, com Continuar", rota: NOVO, faz: async (t) => {
      const c = await t.caixa("[role=dialog]"); t.certo(c.width >= 1430 && c.height >= 890, `a janela tem ${Math.round(c.width)}x${Math.round(c.height)}, não a tela cheia`);
      const s = await t.texto("[role=dialog]");
      t.certo(/Dados.*Produtos.*Quantidades.*Resumo/.test(s), "não aparecem as etapas Dados, Produtos, Quantidades e Resumo");
      t.igual(await t.textos("[data-continuar]"), ["Continuar"], "botão do pé");
    } },
    612: { confere: "Descrição obrigatória, que dá nome ao inventário", rota: null, faz: async (t) => {
      await t.ir(NOVO); await t.clicar("[data-continuar]");
      await t.temTexto(/Informe a descrição/, "body");
      t.certo(!(await t.ha("[data-busca-produtos]")), "sem descrição, passa para Produtos");
      const nome = nomeUnico(612); await criar(t, nome);
      await t.ir(LISTA); await pesquisar(t, nome);
      const i = await coluna(t, "Descrição"), veio = (await linha(t, nome).locator("td").nth(i).innerText()).trim();
      await excluir(t, nome); t.igual(veio, nome, "Descrição na lista");
    } },
    613: { confere: "Data do inventário escolhida, que vai para a lista", rota: null, faz: async (t) => {
      const d = new Date(Date.now() - 5 * 864e5).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }), nome = nomeUnico(613);
      await t.ir(NOVO);
      const campo = t.achar("[role=dialog] input[data-input-data]").first();
      await campo.fill(d); await campo.press("Tab");
      await dados(t, nome); await marcar(t, fusivel); await t.clicar("[data-criar-inventario]");
      await t.achar("[data-quantidade-inventariada]").first().waitFor({ timeout: 8000 });
      await t.ir(LISTA); await pesquisar(t, nome);
      const veio = (await linha(t, nome).locator("td").first().innerText()).trim();
      await excluir(t, nome); t.igual(veio, d, "Data do inventário na lista");
    } },
    614: { confere: "Produtos um a um, com pesquisa e filtro por categoria, ou Adicionar todos", rota: NOVO, faz: async (t) => {
      await dados(t, nomeUnico(614));
      const total = async () => Number((await t.texto("[data-total-escolhidos]")).match(/\d+/)?.[0] ?? 0);
      await marcar(t, fusivel); t.igual(await total(), 1, "escolhidos depois de marcar um");
      await t.achar("[data-busca-produtos]").first().fill("");
      const lista = (n) => t.pg.waitForFunction((n) => { const q = document.querySelectorAll("[data-produto-inventario]").length; return n ? q === n : q > 3; }, n, { timeout: 12000 }).catch(() => {});
      await lista(0);
      const antes = await t.quantos("[data-produto-inventario]");
      await t.pg.locator("select[data-filtro-categoria]").selectOption({ label: "Peças de reposição da conferência" }); await lista(3); await t.pronta();
      const com = await t.quantos("[data-produto-inventario]");
      t.certo(com === 3 && antes > com, `com a categoria a lista tem ${com} produtos; sem ela, ${antes}`);
      await t.clicar("[data-adicionar-todos]"); t.igual(await total(), 3, "escolhidos depois de Adicionar todos na categoria");
    } },
    615: { confere: "Quantidade inventariada digitada em tabela, com todos os produtos", faz: async (t) => {
      await t.menu(acoes(t, "Peças do carrinho")); await abre(t, CONTAR, "[role=menuitem]", "Continuar");
      t.ordem(await t.textos("[data-tabela-contar] [role=columnheader]"), ["Produto", "Quantidade inventariada"], "colunas");
      t.igual(await t.quantos("[data-quantidade-inventariada]"), 3, "campos de quantidade");
      const campo = t.achar("[data-quantidade-inventariada]").first(), era = await campo.inputValue();
      await campo.fill("7"); t.igual(await campo.inputValue(), "7", "quantidade digitada");
      await campo.fill(era); await campo.press("Tab"); await t.pronta(500);
    } },
    616: { confere: "Salvar para depois grava, avisa e volta para a lista", rota: null, faz: async (t) => {
      const continuar = async () => { await t.ir(LISTA); await t.menu(acoes(t, "Peças do carrinho")); await abre(t, CONTAR, "[role=menuitem]", "Continuar"); };
      const contado = async () => { const c = t.achar("[data-quantidade-inventariada]"); const i = (await c.evaluateAll((l) => l.map((e) => e.value))).findIndex(Boolean); return c.nth(i); };
      const guardar = async (v) => { const c = await contado(); await c.fill(v); await c.press("Tab"); await abre(t, /contagens(\?|$)/, "[data-salvar-depois]"); };
      await continuar(); t.igual(await t.textos("[data-salvar-depois]"), ["Salvar para depois"], "botão");
      const era = await (await contado()).inputValue(), nova = String(Number(era.replace(",", ".")) + 1);
      await comAviso(t, "Inventário salvo.", () => guardar(nova));
      await continuar(); const ficou = await (await contado()).inputValue(); await guardar(era);
      t.igual(ficou, nova, "quantidade gravada");
    } },
    617: { confere: "Concluir inventário ajusta o saldo na hora", rota: null, faz: async (t) => {
      const nova = (await saldo(t)) === 50 ? 51 : 50, nome = nomeUnico(617);
      await criar(t, nome);
      const c = t.achar("[data-quantidade-inventariada]").first(); await c.fill(String(nova)); await c.press("Tab");
      await abre(t, RESUMO, "[data-continuar]");
      t.igual(await t.textos("[data-concluir]"), ["Concluir inventário"], "botão do resumo");
      await t.clicar("[data-concluir]"); 
      await comAviso(t, "Inventário concluído.", () => t.clicar("[role=dialog] button, [role=alertdialog] button", /^Concluir$/));
      t.igual(await saldo(t), nova, "saldo na Situação de estoque depois de concluir");
    } },
    618: { confere: "Resumo com todos os produtos: quantidade inicial, inventariada e ajuste", faz: async (t) => {
      await t.menu(acoes(t, "Peças do almoxarifado")); await abre(t, RESUMO, "[role=menuitem]", "Ver resumo");
      t.ordem(await t.textos("[data-produtos-resumo] [role=columnheader]"), ["Produto", "Quantidade inicial", /^(Quantidade )?[Ii]nventariada$/, "Ajuste"], "colunas");
      t.igual(await t.quantos("[data-celula=ajuste]"), 3, "produtos no resumo (com diferença, sem diferença e não contado)");
      const a = await t.textos("[data-celula=ajuste]");
      t.certo(a.some((x) => /^\+1\b/.test(x)) && a.some((x) => /^0\b|^—/.test(x)), `ajustes ${JSON.stringify(a)}`);
    } },
    619: { confere: "Exportar planilha em Outras ações do resumo baixa o xlsx", faz: async (t) => {
      await t.menu(acoes(t, "Peças do almoxarifado")); await abre(t, RESUMO, "[role=menuitem]", "Ver resumo");
      const m = await t.menu("[role=dialog] button", "Outras ações"); t.certo(m.includes("Exportar planilha"), `Outras ações tem ${m.join(", ")}`);
      const arq = await t.baixar("[data-exportar-resumo]"); t.certo(/\.xlsx$/.test(arq), `baixou ${arq}`);
    } },
  },
}];
