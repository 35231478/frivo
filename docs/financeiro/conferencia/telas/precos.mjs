// Atualizar preço de venda, Etiqueta de produto e Tabelas de preços: linhas 527 a 535 e 555 a 567.
// Usa os três filtros laváveis e as tabelas de sementes/f.ts. O que muda aqui é desfeito na mesma conferência.
import { abriu, coluna, peloMenu, pesquisar, semLembranca, titulo } from "./estoque.mjs";
const PRODUTOS = "/estoque/produtos", ETIQUETAS = "/configuracoes/produtos/etiquetas", TABELAS = "/estoque/tabelas-preco";
const FILTROS = "Filtro de ar lavável", IMPRESSAO = "Prateleira de filtros";
const valor = (s) => Number(String(s).replace(/[^\d,-]/g, "").replace(",", "."));
const dentro = (t, sel, texto) => t.achar(`[role=dialog] ${sel}`, texto);
const opcoes = (l) => l.locator("option").allInnerTexts().then((x) => x.map((s) => s.trim()));

/** Marca os três filtros na lista de Produtos e escolhe uma ação em lote */
async function emLote(t, acao) {
  await t.ir(PRODUTOS); await pesquisar(t, FILTROS);
  t.igual(await t.quantos("main tbody tr"), 3, "produtos da semente na pesquisa");
  await t.achar("main thead input[type=checkbox]").first().check();
  await t.menu("main button", "Ações em lote");
  await t.clicar("[role=menuitem]", acao);
}
async function abrirReajuste(t) {
  await emLote(t, "Atualizar preço de venda");
  t.igual(await abriu(t), "Atualizar preço de venda", "Ações em lote abre");
  await dentro(t, "[data-previa-linha]").first().waitFor();
}
/** A conta para todos: como, valor e arredondamento; espera a tabela recalcular */
async function conta(t, como, quanto, final) {
  await dentro(t, "[data-reajuste-como]").selectOption({ label: como });
  await dentro(t, "[data-reajuste-valor]").fill(quanto);
  if (final) await dentro(t, "[data-reajuste-arredondar]").selectOption({ label: final });
  await t.pg.waitForTimeout(500); await t.pronta(300);
}
const novos = async (t) => { const l = dentro(t, "[data-novo-preco]"); const v = []; for (const e of await l.all()) v.push(await e.inputValue()); return v; };
/** A linha do filtro de 9.000 BTU/h: custo 22,50 e preço 49,90 */
const linha9 = (t) => dentro(t, "[data-previa-linha]", "9.000 BTU/h").first();

async function abrirImpressao(t) { await t.ir(ETIQUETAS); await t.clicar("[data-impressoes-guardadas] a", IMPRESSAO); await t.achar("[data-opcoes-etiqueta]").first().waitFor(); }
const total = async (t) => (await t.texto("[data-total-etiquetas]"));

const abrirTabela = async (t, nome) => { await t.clicar("main tbody tr td:nth-child(2)", nome); t.igual(await abriu(t), "Detalhes da tabela de preços", `o clique em ${nome} abre`); await dentro(t, "[data-item-tabela], [data-sem-itens]").first().waitFor(); };
const novaTabela = async (t) => { await t.clicar("main button", "Nova tabela de preços"); t.igual(await abriu(t), "Nova tabela de preços", "o botão abre"); await dentro(t, "[data-item-tabela]").first().waitFor(); };
const regra = async (t, sentido, unidade, quanto, final) => {
  await dentro(t, "[data-regra-sentido]").selectOption({ label: sentido });
  await dentro(t, "[data-regra-unidade]").selectOption({ label: unidade });
  await dentro(t, "[data-regra-percentual]").fill(quanto); await t.pg.keyboard.press("Tab");
  if (final) await dentro(t, "[data-regra-arredondar]").selectOption({ label: final });
  await t.pg.waitForTimeout(250);
};
const pesquisarItem = async (t, q) => { await dentro(t, "[data-pesquisa-itens]").fill(q); await t.pg.waitForTimeout(300); };
const precoNaTabela = async (t, q) => { await pesquisarItem(t, q); return t.texto("[role=dialog] [data-item-tabela] [data-valor-final]"); };
const abasItens = async (t) => (await t.textos("[role=dialog] [data-itens-tabela] [role=tab], [role=dialog] [data-itens-tabela] button")).filter((x) => /^(Todos|Itens adicionados) \(/.test(x));

export default semLembranca([{
  id: "atualizar-preco-de-venda", nome: "Atualizar preço de venda", rota: PRODUTOS,
  retrato: { antes: abrirReajuste, cliques: [["Cancelar", "[role=dialog] button", "Cancelar"]], preso: false, larguras: [1440, 390], celular: { antes: async (t) => {
    await t.ir(`${PRODUTOS}?q=${encodeURIComponent(FILTROS)}`);
    for (const c of await t.achar("main [data-cartao] input[type=checkbox]").all()) await c.check();
    await t.menu("main button", "Ações em lote"); await t.clicar("[role=menuitem]", "Atualizar preço de venda"); await abriu(t); await dentro(t, "[data-previa-linha]").first().waitFor();
  } } },
  linhas: {
    527: { confere: "Tela cheia com a tabela dos produtos marcados", faz: async (t) => {
      await abrirReajuste(t);
      const c = await t.caixa("[role=dialog]");
      t.certo(c.width >= 1430 && c.height >= 890, `abre com ${Math.round(c.width)} x ${Math.round(c.height)}, não em tela cheia`);
      t.igual(await dentro(t, "[data-previa-linha]").count(), 3, "produtos na tabela");
    } },
    528: { confere: "Reajuste pela margem sobre a venda ou pela porcentagem sobre o preço", faz: async (t) => {
      await abrirReajuste(t);
      const como = await opcoes(dentro(t, "[data-reajuste-como]").first());
      for (const o of ["Aumentar em %", "Diminuir em %", "Margem sobre a venda"]) t.certo(como.includes(o), `falta ${o}; há ${como.join(", ")}`);
      await conta(t, "Margem sobre a venda", "30");
      t.igual(await linha9(t).locator("[data-novo-preco]").inputValue(), "32,14", "custo 22,50 com margem de 30%");
      await conta(t, "Aumentar em %", "10");
      t.igual(await linha9(t).locator("[data-novo-preco]").inputValue(), "54,89", "49,90 com mais 10%");
    } },
    529: { confere: "Escolha de como o preço novo termina, e ela vale na conta", faz: async (t) => {
      await abrirReajuste(t);
      t.ordem(await opcoes(dentro(t, "[data-reajuste-arredondar]").first()), ["Sem arredondamento", /,00/, /,90/, /,99/], "Arredondamento");
      await conta(t, "Aumentar em %", "10", "Terminar em ,90");
      t.certo((await novos(t)).every((v) => v.endsWith(",90")), `com Terminar em ,90 os preços ficam ${(await novos(t)).join(" ")}`);
    } },
    530: { confere: "Tabela com Custo médio, Margem atual, Preço atual, Nova margem e Novo preço", faz: async (t) => {
      await abrirReajuste(t);
      t.igual(await t.colunas("[role=dialog] table"), ["Produto", "Custo médio", "Margem atual", "Preço atual", "Nova margem (%)", "Novo preço (R$)"], "colunas");
      const l = (await linha9(t).innerText()).replace(/\s+/g, " ");
      t.certo(/22,50.*54,9%.*49,90/.test(l), `a linha do filtro de 9.000 mostra ${l}`);
    } },
    531: { confere: "Nova margem e novo preço digitados linha a linha, gravados só nela", faz: async (t) => {
      await abrirReajuste(t);
      await linha9(t).locator("[data-nova-margem]").fill("50"); await t.pg.waitForTimeout(150);
      t.igual(await linha9(t).locator("[data-novo-preco]").inputValue(), "45,00", "novo preço com a margem de 50% digitada na linha");
      await linha9(t).locator("[data-novo-preco]").fill("99,90"); await t.pg.waitForTimeout(150);
      t.igual(await t.texto("[role=dialog] [data-aplicar-reajuste]"), "Atualizar 1 preço", "botão de gravar");
      await t.clicar("[role=dialog] [data-aplicar-reajuste]");
      try {
        await dentro(t, "[data-reajuste-feito]").first().waitFor();
        const outra = await t.ctx.newPage(); await outra.goto(new URL(`${PRODUTOS}?q=${encodeURIComponent(FILTROS)}`, t.pg.url()).href);
        await outra.locator("main tbody tr").nth(2).waitFor(); const lista = (await outra.locator("main tbody").innerText()).replace(/\s+/g, " "); await outra.close();
        t.certo(lista.includes("99,90") && lista.includes("59,90") && lista.includes("84,90"), `depois de gravar a lista mostra ${lista}`);
      } finally { await t.clicar("[role=dialog] [data-desfazer-reajuste]"); }
    } },
  },
}, {
  id: "etiqueta-de-produto", nome: "Etiqueta de produto", rota: ETIQUETAS,
  retrato: { antes: abrirImpressao, preso: false },
  linhas: {
    532: { confere: "Uma quantidade para cada produto ou a mesma para todos", faz: async (t) => {
      await abrirImpressao(t);
      const modo = t.achar("[data-modo-quantidade]").first();
      t.igual(await opcoes(modo), ["A mesma para todos os produtos", "Uma para cada produto"], "Quantidade de etiquetas");
      t.certo(/18 etiquetas/.test(await total(t)), `5, 12 e 1 dão ${await total(t)}`);
      await t.achar("[data-quantidade-etiqueta]").first().fill("6"); await t.pg.waitForTimeout(150);
      t.certo(/19 etiquetas/.test(await total(t)), `6, 12 e 1 dão ${await total(t)}`);
      await modo.selectOption({ label: "A mesma para todos os produtos" });
      await t.achar("[data-copias]").first().fill("4"); await t.pg.waitForTimeout(150);
      t.certo(/12 etiquetas/.test(await total(t)), `4 de cada um dos três dão ${await total(t)}`);
    } },
    533: { confere: "Três formatos prontos com a prévia do modelo, abertos por Gerar etiquetas", faz: async (t) => {
      const aba = t.ctx.waitForEvent("page"); aba.catch(() => {}); await emLote(t, "Gerar etiquetas");
      const nova = await aba; await nova.waitForURL(/etiquetas/); const u = new URL(nova.url()); await nova.close();
      await t.ir(u.pathname + u.search);
      t.igual(await titulo(t), "Etiquetas de produto", "Gerar etiquetas abre");
      t.igual((await t.textos("[data-modelo-etiqueta] > span:last-child")), ["Nome e preço", "Nome e código de barras", "Preço e código de barras"], "formatos");
      t.igual(await t.pg.locator("[data-modelo-etiqueta] .etiqueta-produto").count(), 3, "prévias dos modelos");
      const barras = () => t.pg.locator("[data-previa-etiquetas] svg[data-ean]").count();
      await t.clicar("[data-modelo-etiqueta=PRECO]"); t.igual(await barras(), 0, "códigos de barras em Nome e preço");
      await t.clicar("[data-modelo-etiqueta=BARRAS]"); t.igual(await barras(), 3, "códigos de barras em Nome e código de barras");
    } },
    534: { confere: "14 ou 21 etiquetas por folha A4, com a medida em mm", faz: async (t) => {
      await abrirImpressao(t);
      const tamanho = t.achar("[data-tamanho]").first(), lista = await opcoes(tamanho);
      t.ordem(lista, [/14 etiquetas \(99,1 × 38,1 mm\)/, /21 etiquetas \(63,5 × 38,1 mm\)/], "Tamanho");
      for (const [n, folhas] of [[14, 2], [21, 1]]) {
        await tamanho.selectOption({ label: lista.find((x) => x.includes(`com ${n} `)) }); await t.pg.waitForTimeout(150);
        t.igual([await t.pg.locator("[data-folha-etiquetas]").count(), await t.pg.locator("[data-folha-etiquetas='1'] .etiqueta-produto").count()], [folhas, Math.min(n, 18)], `folhas e etiquetas na primeira, com ${n} por folha`);
      }
    } },
    535: { confere: "Nome da impressão, guardada para abrir de novo", faz: async (t) => {
      const nome = `Robô 535 ${Date.now() % 1e6}`;
      await abrirImpressao(t);
      await t.achar("[data-quantidade-etiqueta]").first().fill("7");
      await t.achar("[data-nome-impressao]").first().fill(nome); await t.clicar("[data-guardar-impressao]");
      await t.ir(ETIQUETAS);
      t.certo(await t.ha("[data-impressoes-guardadas] a", nome), "a impressão guardada não aparece na lista");
      await t.clicar("[data-impressoes-guardadas] a", nome);
      t.igual([await t.achar("[data-nome-impressao]").first().inputValue(), await t.achar("[data-quantidade-etiqueta]").first().inputValue()], [nome, "7"], "ao abrir de novo");
      await t.clicar(`[aria-label="Excluir a impressão ${nome}"]`); await t.clicar("[role=alertdialog] button, [role=dialog] button", /^Excluir$/); await t.pronta(400);
      t.certo(!(await t.ha("[data-impressoes-guardadas] a", nome)), "Excluir não tirou a impressão da lista");
    } },
  },
}, {
  id: "tabelas-de-precos", nome: "Tabelas de preços", rota: TABELAS,
  retrato: {
    menus: [["Ações da linha", "main tbody button", "Ações"]],
    cliques: [["Nova tabela de preços", "main button", "Nova tabela de preços"], ["Linha", "main tbody tr td:nth-child(2)", "Condomínios"], ["Editar", "main tbody button[aria-label^='Editar']"]],
    volta: { antes: (t) => pesquisar(t, "Condomínios"), abrir: (t) => t.clicar("main tbody tr td:nth-child(2)") },
    celular: { menus: [["Ações do cartão", "main [data-cartao] button[aria-label^='Mais ações'], main [data-cartao] button[aria-label^='Ações']"]], cliques: [["Nova tabela de preços", "main button", /Nova/], ["Cartão", "main [data-cartao] [data-ver-cadastro], main [data-cartao] button"]], volta: undefined },
  },
  linhas: {
    555: { confere: "Tabelas de preços no menu Estoque", faz: async (t) => {
      await t.ir("/estoque"); await peloMenu(t, "Estoque", "Tabelas de preços");
      t.igual([await titulo(t), t.rota()], ["Tabelas de preços", TABELAS], "tela aberta pelo menu");
    } },
    556: { confere: "Todas, Ativas, Agendadas, Rascunhos, Vencidas e Inativas, com a contagem, e cada uma filtra", faz: async (t) => {
      const abas = (await t.textos("main button, main [role=tab]")).filter((x, i, l) => /^[A-Z][a-z]+ ?\(?\d+\)?$/.test(x) && l.indexOf(x) === i);
      t.igual(abas.map((x) => x.replace(/\s*\(?\d+\)?$/, "")), ["Todas", "Ativas", "Agendadas", "Rascunhos", "Vencidas", "Inativas"], "faixa");
      const n = abas.map((x) => valor(x.match(/\d+/)?.[0]));
      t.certo(n.every((x) => x > 0) && n[0] === n.slice(1).reduce((a, b) => a + b), `as contagens não fecham: ${abas.join(", ")}`);
      for (const [aba, nome, situacao] of [["Agendadas", "Hospitais do próximo ano", "Agendada"], ["Rascunhos", "Rede de lojas", "Rascunho"], ["Vencidas", "Promoção de inverno", "Vencida"], ["Inativas", "Tabela da filial antiga", "Inativa"]]) {
        await t.clicar("main button, main [role=tab]", aba);
        const [nomes, sit] = [await coluna(t, "Tabela"), await coluna(t, "Situação")];
        t.certo(nomes.some((x) => x.startsWith(nome)) && sit.every((s) => s === situacao), `${aba} mostra ${nomes.join(", ")} (${sit.join(", ")})`);
      }
    } },
    557: { confere: "A tabela que vale se chama Ativa, na lista e nos detalhes", faz: async (t) => {
      await pesquisar(t, "Condomínios");
      t.igual(await coluna(t, "Situação"), ["Ativa"], "Situação na lista");
      await abrirTabela(t, "Condomínios"); await t.temTexto(/Situação Ativa/, "[role=dialog]"); await t.semTexto(/Vigente/, "[role=dialog]");
    } },
    558: { confere: "Filtro Tipo: com produtos, com serviços e com os dois", faz: async (t) => {
      const campo = t.achar("main select").filter({ hasText: "Com produtos" }).first();
      t.ordem(await opcoes(campo), ["Com produtos", "Com serviços", "Com produtos e serviços"], "Tipo");
      const com = async (x) => { const antes = t.pg.url(); await campo.selectOption({ label: x }); await t.pg.waitForURL((u) => u.href !== antes); await t.pronta(500); return (await coluna(t, "Tabela")).join(" | "); };
      const servicos = await com("Com serviços"), produtos = await com("Com produtos"), dois = await com("Com produtos e serviços");
      t.certo(/Rede de lojas/.test(servicos) && !/Hospitais/.test(servicos), `Com serviços deixou ${servicos}`);
      t.certo(/Hospitais/.test(produtos) && !/Rede de lojas/.test(produtos), `Com produtos deixou ${produtos}`);
      t.certo(/Condomínios/.test(dois) && !/Hospitais|Rede de lojas/.test(dois), `Com produtos e serviços deixou ${dois}`);
    } },
    559: { confere: "Coluna Método de ajuste de preços, com o selo do arredondamento", faz: async (t) => {
      await pesquisar(t, "Condomínios");
      const [m] = await coluna(t, "Método de ajuste de preços");
      t.certo(/\+R\$ 5,30/.test(m) && /Terminar em ,90/.test(m), `Método de ajuste mostra ${m}`);
    } },
    560: { confere: "Botão Ações com o menu na linha", faz: async (t) => {
      const linhas = await t.quantos("main tbody tr");
      t.igual(await t.quantos("main tbody button", "Ações"), linhas, "botões Ações, um por linha");
      t.ordem(await t.menu("main tbody tr:has-text('Condomínios') button", "Ações"), ["Clonar", "Inativar", "Excluir"], "Ações");
      await t.clicar("[role=menuitem]", "Clonar");
      t.igual(await abriu(t), "Clonar Condomínios", "Clonar abre");
    } },
    561: { confere: "O clique na linha abre Detalhes da tabela de preços, com Voltar, Outras ações e Editar", faz: async (t) => {
      await abrirTabela(t, "Condomínios");
      t.ordem(await t.textos("[role=dialog] button"), ["Voltar", "Outras ações", "Editar"], "rodapé");
      t.ordem(await t.menu("[role=dialog] button", "Outras ações"), ["Clonar", "Inativar", "Excluir"], "Outras ações"); await t.esc();
      if (!(await t.janela())) await abrirTabela(t, "Condomínios");
      await t.clicar("[role=dialog] button", "Editar"); await t.pg.waitForTimeout(400);
      t.igual(await t.janela(), "Editar Condomínios", "Editar abre");
    } },
    562: { confere: "Edição em tela cheia", faz: async (t) => {
      await novaTabela(t);
      const c = await t.caixa("[role=dialog]");
      t.certo(c.width >= 1430 && c.height >= 890, `Nova tabela abre com ${Math.round(c.width)} x ${Math.round(c.height)}`);
    } },
    563: { confere: "Regra de ajuste: somar ou subtrair, em % ou em R$", faz: async (t) => {
      await novaTabela(t);
      t.ordem(await opcoes(dentro(t, "[data-regra-sentido]").first()), ["Desconto", "Acréscimo"], "Operação");
      await regra(t, "Acréscimo", "Reais (R$)", "5,30");
      t.igual(await opcoes(dentro(t, "[data-regra-unidade]").first()), ["Percentual (%)", "Reais (R$)"], "Em");
      t.igual(await precoNaTabela(t, "CNF-06"), "R$ 123,30", "118,00 com mais R$ 5,30");
      await regra(t, "Desconto", "Percentual (%)", "10");
      t.igual(await precoNaTabela(t, "CNF-06"), "R$ 106,20", "118,00 com menos 10%");
    } },
    564: { confere: "Arredondamento dos preços pela regra", faz: async (t) => {
      await novaTabela(t); await regra(t, "Desconto", "Percentual (%)", "10");
      t.ordem(await opcoes(dentro(t, "[data-regra-arredondar]").first()), ["Sem arredondamento", /,00/, /,90/, /,99/], "Arredondamento");
      await regra(t, "Desconto", "Percentual (%)", "10", "Terminar em ,90");
      t.igual(await precoNaTabela(t, "CNF-06"), "R$ 106,90", "106,20 terminando em ,90");
    } },
    565: { confere: "Abas Todos e Itens adicionados na mesma tabela", faz: async (t) => {
      await novaTabela(t);
      const [a, b] = await abasItens(t);
      t.certo(/^Todos \(\d+\)$/.test(a) && b === "Itens adicionados (0)", `abas dos itens: ${a}, ${b}`);
      await pesquisarItem(t, "CNF-06"); await t.clicar("[role=dialog] [data-adicionar-item]"); await pesquisarItem(t, "");
      await t.clicar(dentro(t, "[data-itens-tabela] button, [data-itens-tabela] [role=tab]", "Itens adicionados (1)"));
      const itens = await t.textos("[role=dialog] [data-item-tabela]");
      t.certo(itens.length === 1 && /Grelha/.test(itens[0]), `Itens adicionados mostra ${itens.join(" | ")}`);
    } },
    566: { confere: "Preço cadastrado, Preço nesta tabela e Margem, em linhas de tabela", faz: async (t) => {
      await novaTabela(t);
      t.ordem(await t.colunas("[role=dialog] [data-itens-tabela] table"), ["Item", "Preço cadastrado", "Preço nesta tabela", "Margem"], "colunas dos itens");
      await pesquisarItem(t, "CNF-06"); await t.clicar("[role=dialog] [data-adicionar-item]");
      await dentro(t, "[data-preco-item]").first().fill("122,40"); await t.pg.waitForTimeout(150);
      t.igual(await t.texto("[role=dialog] [data-margem-item]"), "50,0%", "margem com o preço 122,40 e o custo 61,20");
    } },
    567: { confere: "Adicionar todos e Remover todos, seguindo a pesquisa", faz: async (t) => {
      await novaTabela(t);
      await pesquisarItem(t, FILTROS); await t.clicar("[role=dialog] [data-adicionar-todos]");
      t.igual((await abasItens(t))[1], "Itens adicionados (3)", "depois de Adicionar todos com a pesquisa");
      await t.clicar("[role=dialog] [data-remover-todos]");
      t.igual((await abasItens(t))[1], "Itens adicionados (0)", "depois de Remover todos");
      await pesquisarItem(t, ""); await t.clicar("[role=dialog] [data-adicionar-todos]");
      const [a, b] = (await abasItens(t)).map((x) => valor(x));
      t.igual(b, a, "Adicionar todos sem pesquisa leva o catálogo inteiro");
    } },
  },
}]);
