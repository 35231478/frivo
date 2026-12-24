// Situação de estoque, Nova movimentação e Movimentações manuais: linhas 573 a 602 e 732.
// Os dados CNF-… vêm de sementes/f.ts. O que a conferência lança leva a marca "Robô <linha>" e sai no fim.
const ESTOQUE = "/estoque", MANUAIS = "/estoque/movimentacoes", NOVA = "/estoque/movimentacoes/nova?tipo=ENTRADA";
const TIPOS = ["Entrada", "Saída", "Transferência", "Ajuste de custo médio"];

/** As listas lembram o filtro do dia: cada linha começa, e cada abertura segue, sem o filtro que outra deixou */
export const semLembranca = (telas) => telas.map((tela) => ({ ...tela, linhas: Object.fromEntries(Object.entries(tela.linhas).map(([n, c]) => [n, { ...c, rota: c.rota ?? tela.rota, faz: async (t) => {
  const ir = t.ir;
  t.ir = async (rota) => { await t.pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (/filtro/i.test(k)) localStorage.removeItem(k); }); return ir.call(t, rota); };
  await t.ir(c.rota ?? tela.rota); await c.faz(t);
} }])) }));
/** Abre uma tela pelo menu lateral, como a pessoa: passa o mouse, abre o grupo e clica no item */
export async function peloMenu(t, grupo, item) {
  await t.pg.mouse.move(700, 500);
  await t.pg.locator("aside").first().hover();
  const g = t.achar("aside button[aria-expanded]", grupo).first();
  await g.waitFor(); await t.pg.waitForTimeout(350);
  if ((await g.getAttribute("aria-expanded")) !== "true") { await g.click(); await t.pg.waitForTimeout(400); }
  const itens = await t.textos("aside a");
  t.certo(itens.includes(item), `o menu ${grupo} não tem ${item}; tem ${itens.join(", ")}`);
  await t.clicar(t.achar("aside a").filter({ hasText: new RegExp(`^\\s*${item}\\s*$`) }));
  await t.pg.mouse.move(900, 890);
  await t.pronta();
}
/** O nome da janela que está abrindo (espera a tela trazer; vazio se nada abre) */
export async function abriu(t) {
  await t.achar("[role=dialog], [role=alertdialog]").first().waitFor({ timeout: 5000 }).catch(() => {});
  await t.pronta();
  return t.janela();
}
export const titulo = (t) => t.texto("[role=dialog] h2, [role=dialog] h1, main h1");
/** Pesquisa na lista e espera as linhas trazerem o texto */
export async function pesquisar(t, texto) {
  const campo = t.achar("main [data-busca]").first();
  await campo.fill(texto); await campo.press("Enter");
  await t.pg.waitForURL((u) => [...u.searchParams.values()].includes(texto), { timeout: 5000 }).catch(() => {});
  await t.pg.waitForFunction((x) => { const l = [...document.querySelectorAll("main tbody tr, main [data-cartao]")].filter((e) => e.offsetParent); return l.length && l.every((e) => e.innerText.toLowerCase().includes(x)); }, texto.toLowerCase(), { timeout: 5000 }).catch(() => {});
  await t.achar("main h1").first().click(); // as sugestões ficam abertas por cima da lista depois do Enter
  await t.pronta(400);
}
/** Escolhe um filtro em Mais filtros e, no campo que abre, uma opção (pelo texto) */
export async function filtrar(t, filtro, opcao) {
  await t.menu("main button", "Mais filtros");
  await t.clicar(t.achar("[role=menuitem]").filter({ hasText: new RegExp(`^\\s*${filtro}`) }));
  if (opcao) { await t.pg.locator("[data-painel-filtros] select").first().selectOption({ label: opcao }); await t.pronta(500); }
}
const numero = (s) => Number(String(s).replace(/[^\d,-]/g, "").replace(",", "."));
/** A coluna (pelo título) das linhas da tabela */
export async function coluna(t, nome) {
  const i = (await t.pg.locator("main table").first().locator("thead th").allInnerTexts()).findIndex((x) => x.replace(/\s+/g, " ").trim().startsWith(nome));
  t.certo(i >= 0, `não há a coluna ${nome}; a tabela tem ${(await t.colunas()).join(", ")}`);
  return (await t.pg.locator(`main table tbody tr > :nth-child(${i + 1})`).allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
}
/** Os quadros da faixa: { rótulo: quantidade }, na ordem */
export const faixa = async (t) => Object.fromEntries((await t.textos("main [data-faixa-quantidade] button, main [data-abas-estoque] button")).map((x) => [x.replace(/\s*[\d.]+$/, ""), numero(x.match(/[\d.]+$/)?.[0])]));
const contador = async (t, rotulo) => numero((await t.textos("main button")).find((x) => new RegExp(`^\\d+ ${rotulo}$`).test(x))?.match(/^\d+/)?.[0] ?? "0");
const linha = (t, texto) => t.achar("main tbody tr", texto).first();
const opcoes = (l) => l.locator("option").allInnerTexts().then((x) => x.map((s) => s.trim()));
const janela = (t, sel) => t.achar(`[role=dialog] ${sel}`);

async function escolherProduto(t, n, nome) {
  await t.clicar(janela(t, `[data-linha-produto="${n}"] button`).first());
  const busca = t.pg.locator("input:focus");
  await busca.fill(nome);
  await t.pg.waitForTimeout(350);
  await t.clicar("[role=option]", nome);
}
/** Lança pela tela; `itens`: [[produto, quantidade]] */
async function lancar(t, { tipo = "ENTRADA", motivo, itens, antes }) {
  await t.ir(`/estoque/movimentacoes/nova?tipo=${tipo}`);
  await janela(t, "[data-observacao]").fill(motivo);
  await antes?.();
  await t.clicar(janela(t, "[data-avancar]"));
  for (const [i, [nome, q]] of itens.entries()) {
    if (i) await t.clicar(janela(t, "[data-adicionar-produto]"));
    await escolherProduto(t, i, nome);
    await janela(t, `[data-linha-produto="${i}"] [data-campo=quantidade]`).fill(String(q));
  }
  await t.clicar(janela(t, "[data-salvar-movimentacao]"));
}
/** Exclui o que a conferência lançou com esta marca */
async function limpar(t, marca) {
  for (let i = 0; i < 8; i++) {
    await t.ir(`${MANUAIS}?periodo=todos&q=${encodeURIComponent(marca)}`);
    const acoes = linha(t, marca).locator("button").filter({ hasText: "Ações" }); // a linha do vazio também repete a marca
    if (!(await t.ha(acoes))) return;
    await t.menu(acoes);
    await t.clicar("[role=menuitem]", "Excluir");
    await t.clicar("[role=alertdialog] button, [role=dialog] button", /^Excluir$/);
  }
}
const comLimpeza = (marca, faz) => async (t) => { await limpar(t, marca); try { await faz(t, marca); } catch (e) { await t.foto(`falha-${marca.replace(/\W+/g, "-")}`); throw e; } finally { await limpar(t, marca); } };

export default semLembranca([{
  id: "situacao-de-estoque", nome: "Situação de estoque", rota: ESTOQUE,
  retrato: {
    menus: [["Mais ações", "main button", /^\s*Mais (ações|opções)\s*$/], ["Exportar", "main button", "Exportar"], ["Nova movimentação", "main [aria-label='Outros jeitos de nova movimentação']"], ["Mais filtros", "main button", "Mais filtros"], ["Ações da linha", "main tbody button", "Ações"]],
    cliques: [["Novo inventário", "main a", "Novo inventário"], ["Cadastro de produto", "main a", "Cadastro de produto"], ["Nova movimentação", "main a", "Nova movimentação"], ["Produto", "main tbody tr a"], ["Editar na lista", "main button", "Editar na lista"]],
    volta: { antes: (t) => pesquisar(t, "Filtro de ar"), abrir: (t) => t.clicar("main tbody tr a") },
    celular: {
      menus: [["Mais ações", "main [data-mais-acoes], main button[aria-label^='Mais']"], ["Mais filtros", "main button", "Mais filtros"], ["Ações do cartão", "main [data-cartao] button[aria-label^='Ações de']"]],
      cliques: [["Produto", "main [data-cartao] a"]],
      volta: { antes: (t) => pesquisar(t, "Filtro de ar"), abrir: (t) => t.clicar("main [data-cartao] a") },
    },
  },
  linhas: {
    573: { confere: "O saldo é separado por local: no produto e no filtro por local", faz: async (t) => {
      await pesquisar(t, "CNF-02");
      await t.clicar("main tbody tr a", "Filtro de ar lavável 12.000");
      const quadro = await t.texto("[data-saldo-por-local]");
      t.certo(/Almoxarifado 24 un/.test(quadro) && /Depósito 2 8 un/.test(quadro), `Saldo por local não separa 24 e 8: ${quadro}`);
      await t.ir(ESTOQUE); await filtrar(t, "Local de estoque", "Depósito 2");
      await pesquisar(t, "CNF-02");
      t.igual(await coluna(t, "Disponível"), ["8"], "Disponível do CNF-02 com o filtro Depósito 2");
    } },
    574: { confere: "Situação de estoque no menu e no título", faz: async (t) => {
      await t.ir("/servicos"); await peloMenu(t, "Estoque", "Situação de estoque");
      t.igual(await titulo(t), "Situação de estoque", "título");
      t.certo(t.rota().startsWith("/estoque"), `o menu abre ${t.rota()}`);
    } },
    575: { confere: "Novo inventário, Cadastro de produto, Exportar e Nova movimentação à vista", faz: async (t) => {
      const topo = await t.textos("main header a, main header button, main [data-cabecalho-lista] a, main [data-cabecalho-lista] button");
      t.ordem(topo.length ? topo : (await t.textos("main a, main button")).slice(0, 12), ["Novo inventário", "Cadastro de produto", "Exportar", "Nova movimentação"], "botões do topo");
      await t.clicar("main a", "Novo inventário");
      t.certo(/^Nov[oa] (inventário|contagem)/.test(await titulo(t)), `Novo inventário abre ${await titulo(t)}`);
    } },
    576: { confere: "Nova movimentação com o tipo na seta, sem escolher o produto antes", faz: async (t) => {
      t.ordem(await t.menu("main [aria-label='Outros jeitos de nova movimentação']"), TIPOS, "seta de Nova movimentação");
      await t.clicar("[role=menuitem]", "Saída");
      t.igual(await abriu(t), "Nova movimentação", "janela aberta");
      t.igual(await janela(t, "[data-tipo-movimentacao]").first().inputValue(), "SAIDA", "tipo já escolhido");
    } },
    577: { confere: "Cadastro de produto abre o cadastro de um produto novo", faz: async (t) => {
      await t.clicar("main a", "Cadastro de produto");
      t.igual(await abriu(t), "Novo produto", "Cadastro de produto abre");
      t.certo(await t.ha(janela(t, "label"), "Nome"), "o cadastro abre sem o campo Nome");
    } },
    578: { confere: "Exportar com as opções na seta, e cada uma baixa o arquivo", faz: async (t) => {
      t.igual(await t.menu("main button", "Exportar"), ["Exportar em PDF", "Exportar em Excel", "Exportar em CSV", "Planilha de saldos para importação"], "Exportar");
      for (const [opcao, fim] of [["Exportar em Excel", "xlsx"], ["Exportar em CSV", "csv"], ["Exportar em PDF", "pdf"]]) {
        if (!(await t.itensDoMenu()).length) await t.menu("main button", "Exportar");
        const nome = await t.baixar("[role=menuitem]", opcao);
        t.certo(nome.endsWith(fim), `${opcao} baixou ${nome}`);
      }
    } },
    579: { confere: "Abre em Disponível, com Reservado, Esgotado e Todos ao lado", faz: async (t) => {
      const f = await faixa(t);
      t.igual(Object.keys(f), ["Disponível", "Reservado", "Esgotado", "Todos"], "faixa");
      t.certo(f.Disponível + f.Esgotado === f.Todos && f.Todos > 0, `os números da faixa não fecham: ${JSON.stringify(f)}`);
      t.certo((await coluna(t, "Disponível")).every((x) => numero(x) > 0), "a lista que abre tem produto sem saldo: não está em Disponível");
      await t.clicar("main [data-abas-estoque] button", "Esgotado");
      t.certo((await coluna(t, "Disponível")).every((x) => numero(x) <= 0), "Esgotado mostra produto com saldo");
    } },
    580: { confere: "Mais filtros com Categoria, Saldo de estoque e Local de estoque, e eles filtram", faz: async (t) => {
      t.ordem(await t.menu("main button", "Mais filtros"), ["Categoria", "Saldo de estoque", "Local de estoque"], "Mais filtros");
      await t.esc();
      await filtrar(t, "Categoria", "Filtros e dutos");
      const nomes = await coluna(t, "Produto");
      t.certo(nomes.length && nomes.every((n) => /Filtro|Duto|Grelha|Difusor/.test(n)), `o filtro Categoria deixou ${nomes.join(", ")}`);
      await t.ir(ESTOQUE); await filtrar(t, "Saldo de estoque", "Abaixo do mínimo");
      t.certo((await coluna(t, "Produto")).some((n) => /24\.000 BTU/.test(n)), "Saldo de estoque: Abaixo do mínimo não traz o filtro de 24.000 BTU/h");
      t.certo((await coluna(t, "Situação")).every((s) => s === "Abaixo do mínimo"), "o filtro Abaixo do mínimo deixa outras situações");
    } },
    581: { confere: "Caixa em cada linha e “0 registros selecionados” sempre à vista", faz: async (t) => {
      await t.temTexto(/0 registros? selecionados?/);
      const [caixas, linhas] = [await t.quantos("main tbody input[type=checkbox]"), await t.quantos("main tbody tr")];
      t.igual(caixas, linhas, "caixas de seleção por linha");
      await t.achar("main tbody input[type=checkbox]").first().check(); await t.achar("main tbody input[type=checkbox]").nth(1).check();
      await t.temTexto(/2 registros selecionados/);
      await t.achar("main thead input[type=checkbox]").first().check();
      await t.temTexto(new RegExp(`${linhas} registros selecionados`));
    } },
    582: { confere: "Edição na lista: Disponível e Custo médio com Salvar e Cancelar, e grava", faz: comLimpeza("Edição em lote", async (t) => {
      await t.ir(`${ESTOQUE}?busca=CNF-11`);
      await t.clicar("main button", "Editar na lista");
      t.igual(await t.textos("[data-barra-edicao] button"), ["Salvar", "Cancelar"], "botões da edição");
      const [saldo, custo] = [t.achar("main tbody [aria-label^='Disponível de'], main tbody [data-editar-saldo]").first(), t.achar("main tbody [data-editar-custo]").first()];
      t.igual([await saldo.count(), await custo.count()], [1, 1], "campos Disponível e Custo médio");
      await saldo.fill("9"); await custo.fill("210,00");
      await t.clicar("main [data-salvar-edicao]"); await t.pronta(600);
      t.igual([await coluna(t, "Disponível"), await coluna(t, "Custo médio")], [["9"], ["210,00"]], "depois de Salvar");
      await t.clicar("main button", "Editar na lista"); await t.clicar("main [data-cancelar-edicao]");
      if (await t.ha("[role=alertdialog] button")) await t.clicar("[role=alertdialog] button", /Descartar|Sair/);
      t.certo(!(await t.ha("[data-barra-edicao]")), "Cancelar não sai da edição");
    }) },
    583: { confere: "Total dos filtrados, com disponível e custo total, seguindo a pesquisa", faz: async (t) => {
      const total = async () => [numero(await t.texto("[data-total-disponivel]")), numero((await t.texto("[data-total-custo]")).replace("R$", ""))];
      const [d0, c0] = await total();
      await pesquisar(t, "Filtro de ar lavável");
      const [d, c] = await total();
      const [saldos, custos] = [(await coluna(t, "Disponível")).map(numero), (await coluna(t, "Custo total")).map(numero)];
      const soma = (l) => Math.round(l.reduce((a, b) => a + b, 0) * 100) / 100;
      t.igual([d, c], [soma(saldos), soma(custos)], "total dos filtrados contra a soma das linhas");
      t.certo(d < d0 && c < c0, "os totais não mudam com a pesquisa");
    } },
    584: { confere: "Colunas na ordem do Conta Azul", faz: async (t) => t.ordem(await t.colunas(),
      ["Produto", "SKU", "Local", "U.M", "Reservado", "Disponível", "Custo médio (R$)", "Custo total (R$)", "Preço de venda (R$)"], "colunas") },
    585: { confere: "SKU, U.M e Preço de venda, com o SKU do cadastro na linha", faz: async (t) => {
      const c = await t.colunas();
      for (const n of ["SKU", "U.M", "Preço de venda (R$)"]) t.certo(c.includes(n), `falta a coluna ${n}; a tabela tem ${c.join(", ")}`);
      await pesquisar(t, "CNF-05");
      t.igual([await coluna(t, "SKU"), await coluna(t, "U.M"), await coluna(t, "Preço de venda")], [["CNF-05"], ["m"], ["38,00"]], "duto flexível");
    } },
    586: { confere: "Ações da linha: entrada, saída, ajuste de custo médio e histórico", faz: async (t) => {
      await pesquisar(t, "CNF-06");
      t.ordem(await t.menu("main tbody button", "Ações"), ["Adicionar entrada", "Adicionar saída", "Adicionar ajuste de custo médio", "Ver histórico de movimentações"], "Ações");
      await t.clicar("[role=menuitem]", "Adicionar ajuste de custo médio");
      t.igual([await abriu(t), await janela(t, "[data-tipo-movimentacao]").first().inputValue()], ["Nova movimentação", "CUSTO_MEDIO"], "Adicionar ajuste de custo médio abre");
      await janela(t, "[data-observacao]").fill("Motivo"); await t.clicar(janela(t, "[data-avancar]"));
      t.certo((await t.texto("[role=dialog] [data-linha-produto]")).includes("Grelha de insuflamento"), "o produto da linha não vem escolhido");
    } },
    587: { confere: "Custo médio, Custo total e Preço de venda ordenam ao clicar no título", faz: async (t) => {
      for (const nome of ["Custo médio", "Custo total", "Preço de venda"]) {
        for (const sentido of [1, -1]) {
          await t.clicar("main thead th button, main thead th a", nome);
          const v = (await coluna(t, nome)).filter((x) => x !== "—").map(numero);
          t.certo(v.every((x, i) => !i || (x - v[i - 1]) * sentido >= 0), `${nome} ${sentido > 0 ? "crescente" : "decrescente"} fora de ordem: ${v.slice(0, 6).join(" ")}…`);
        }
      }
    } },
    588: { confere: "Rodapé com Registros por página, Anterior, Próximo e Ir para página", rota: `${ESTOQUE}?aba=todos&por=25`, faz: async (t) => {
      const p = await t.texto("main [data-paginacao]");
      for (const x of ["Registros por página", "Anterior", "Próximo", "Ir para página"]) t.certo(p.includes(x), `o rodapé não tem ${x}: ${p}`);
      await t.clicar("[data-paginacao] button", "Próximo");
      t.certo(/pagina=2/.test(t.rota()), `Próximo foi para ${t.rota()}`);
      await t.clicar("[data-paginacao] button", "Anterior");
      await t.achar("[data-ir-para] input").first().fill("2"); await t.pg.keyboard.press("Enter"); await t.pronta(500);
      t.certo(/pagina=2/.test(t.rota()), `Ir para página 2 foi para ${t.rota()}`);
      t.certo((await t.texto("[data-paginacao] [data-faixa]")).includes("26"), "a página 2 não começa no 26");
    } },
    589: { confere: "Configurar estoque no menu Estoque", faz: async (t) => {
      await peloMenu(t, "Estoque", "Configurar estoque"); await t.pronta(500);
      const nome = await abriu(t);
      t.certo(/estoque/i.test(nome), `Configurar estoque abre ${nome || t.rota()}`);
    } },
    732: { confere: "Sem estoque e Abaixo do mínimo contam só o que a pesquisa trouxe", faz: async (t) => {
      const antes = [await contador(t, "Sem estoque"), await contador(t, "Abaixo do mínimo")];
      await pesquisar(t, "Filtro de ar");
      const f = await faixa(t), depois = [await contador(t, "Sem estoque"), await contador(t, "Abaixo do mínimo")];
      t.igual([f.Todos, f.Esgotado, ...depois], [4, 1, 1, 1], "Todos, Esgotado, Sem estoque e Abaixo do mínimo com a pesquisa");
      t.certo(antes[0] > 1 && antes[1] > 1, `a lista toda deveria ter mais de um em cada: ${antes}`);
    } },
  },
}, {
  id: "nova-movimentacao", nome: "Nova movimentação", rota: NOVA,
  retrato: { cliques: [["Avançar", "[role=dialog] button", "Avançar"], ["Cancelar", "[role=dialog] button", "Cancelar"]] },
  linhas: {
    590: { confere: "Tela cheia em duas etapas, Dados e Produtos", faz: async (t) => {
      const c = await t.caixa("[role=dialog]");
      t.certo(c.width >= 1430 && c.height >= 890, `a janela tem ${Math.round(c.width)} x ${Math.round(c.height)}`);
      t.certo(await t.ha(janela(t, "[data-etapa-dados]")), "não abre nos Dados");
      await t.clicar(janela(t, "button"), "Avançar");
      t.certo(await t.ha(janela(t, "[data-etapa-produtos]")), "Avançar não leva aos Produtos");
      await t.temTexto(/Dados.*Produtos/, "[role=dialog]");
      await t.clicar(janela(t, "button"), "Voltar");
      t.certo(await t.ha(janela(t, "[data-etapa-dados]")), "Voltar não leva aos Dados");
    } },
    591: { confere: "Vários produtos na mesma movimentação", faz: comLimpeza("Robô 591", async (t, marca) => {
      await lancar(t, { motivo: marca, itens: [["Sensor de temperatura 10K", 3], ["Placa eletrônica universal", 1]] });
      await t.ir(`${MANUAIS}?periodo=todos&q=${encodeURIComponent(marca)}`);
      t.igual([(await coluna(t, "Produto")).sort(), (await coluna(t, "Quantidade")).sort()], [["Placa eletrônica universal", "Sensor de temperatura 10K"], ["+1", "+3"]], "a entrada com dois produtos");
    }) },
    592: { confere: "Data e hora da movimentação, até 90 dias atrás", faz: comLimpeza("Robô 592", async (t, marca) => {
      const dia = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      const data = (n) => async () => {
        const campo = janela(t, "[data-input-data]").first();
        await campo.fill(dia(n)); await campo.press("Tab");
        const h = t.pg.getByLabel("Hora"); await h.first().fill("07:15"); await h.first().press("Tab");
      };
      await lancar(t, { motivo: marca, itens: [["Sensor de temperatura 10K", 2]], antes: data(20) });
      await t.ir(`${MANUAIS}?periodo=todos&q=${encodeURIComponent(marca)}`);
      t.igual(await coluna(t, "Data"), [`${dia(20)} às 07:15`], "data gravada");
      await lancar(t, { motivo: `${marca} velha`, itens: [["Sensor de temperatura 10K", 2]], antes: data(130) });
      await t.temTexto(/90 dias/, "[role=dialog]");
    }) },
    593: { confere: "Local de entrada ou de saída conforme o tipo", faz: async (t) => {
      const tipo = janela(t, "[data-tipo-movimentacao]").first(), locais = async () => (await t.textos("[role=dialog] label")).filter((x) => /^Local/.test(x)).map((x) => x.split(" Almox")[0].split(" Selec")[0].trim());
      for (const [v, r] of [["ENTRADA", ["Local de entrada"]], ["SAIDA", ["Local de saída"]], ["TRANSFERENCIA", ["Local de saída", "Local de entrada"]]]) {
        await tipo.selectOption(v); await t.pg.waitForTimeout(150);
        t.igual(await locais(), r, `campos de local em ${v}`);
      }
      t.ordem((await opcoes(janela(t, "[data-local]").first())).sort(), ["Almoxarifado", "Depósito 2"], "locais para escolher");
    } },
    594: { confere: "Salvar fecha, volta para a lista de origem e avisa", faz: comLimpeza("Robô 594", async (t, marca) => {
      await t.ir(ESTOQUE); await t.menu("main [aria-label='Outros jeitos de nova movimentação']"); await t.clicar("[role=menuitem]", "Entrada"); await abriu(t);
      await janela(t, "[data-observacao]").fill(marca); await t.clicar(janela(t, "[data-avancar]"));
      await escolherProduto(t, 0, "Sensor de temperatura 10K");
      await janela(t, "[data-campo=quantidade]").first().fill("1");
      const b = janela(t, "[data-salvar-movimentacao]").first();
      await b.click();
      await t.pg.getByText("Entrada lançada").first().waitFor({ timeout: 5000 }).catch(() => t.certo(false, "não aparece o aviso Entrada lançada"));
      await t.pronta(500);
      t.igual([await t.janela(), t.rota().split("?")[0]], ["", ESTOQUE], "depois de salvar (janela, tela)");
    }) },
    595: { confere: "O botão de gravar é Salvar", faz: async (t) => {
      await t.clicar(janela(t, "button"), "Avançar");
      t.ordem(await t.textos("[role=dialog] button"), ["Adicionar produto", "Voltar", "Salvar"], "botões da etapa Produtos");
      await t.semTexto(/Lançar/, "[role=dialog]");
      await t.clicar(janela(t, "button"), "Salvar");
      await t.temTexto(/Escolha o produto/, "[role=dialog]");
    } },
    596: { confere: "Transferência em Nova movimentação e na linha, de um local para outro", faz: comLimpeza("Robô 596", async (t, marca) => {
      await t.ir(NOVA);
      t.certo((await opcoes(janela(t, "[data-tipo-movimentacao]").first())).includes("Transferência"), "o Tipo de movimentação não tem Transferência");
      await t.ir(`${ESTOQUE}?busca=CNF-07`);
      await t.menu("main tbody button", "Ações"); await t.clicar("[role=menuitem]", /transferência/); await abriu(t);
      t.igual(await janela(t, "[data-tipo-movimentacao]").first().inputValue(), "TRANSFERENCIA", "tipo pelo Ações da linha");
      await janela(t, "[data-para-local]").selectOption({ label: "Depósito 2" });
      await janela(t, "[data-observacao]").fill(marca); await t.clicar(janela(t, "[data-avancar]"));
      await janela(t, "[data-campo=quantidade]").first().fill("4"); await t.clicar(janela(t, "[data-salvar-movimentacao]"));
      await t.ir(`${ESTOQUE}?busca=CNF-07`); await t.clicar("main tbody tr a", "Difusor");
      t.certo(/Almoxarifado 5 un.*Depósito 2 4 un/.test(await t.texto("[data-saldo-por-local]")), `depois da transferência: ${await t.texto("[data-saldo-por-local]")}`);
    }) },
  },
}, {
  id: "movimentacoes-manuais", nome: "Movimentações manuais", rota: `${MANUAIS}?periodo=todos`,
  retrato: {
    menus: [["Nova movimentação", "main [aria-label='Outros jeitos de nova movimentação']"], ["Mais filtros", "main button", "Mais filtros"], ["Ações da linha", "main tbody button", "Ações"]],
    cliques: [["Linha", "main tbody tr td:nth-child(3)"], ["Nova movimentação", "main a", "Nova movimentação"]],
    volta: { antes: (t) => pesquisar(t, "depósito"), abrir: (t) => t.clicar("main tbody tr td:nth-child(3)") },
    celular: { menus: [["Mais filtros", "main button", "Mais filtros"], ["Ações do cartão", "main [data-cartao] button[aria-label^='Ações de']"]], cliques: [["Cartão", "main [data-cartao] button"]], volta: { antes: (t) => pesquisar(t, "depósito"), abrir: (t) => t.achar("main [data-cartao] button").first().click() } },
  },
  linhas: {
    597: { confere: "Movimentações manuais no menu Estoque, em tela própria", faz: async (t) => {
      await peloMenu(t, "Estoque", "Movimentações manuais");
      t.igual([await titulo(t), t.rota().split("?")[0]], ["Movimentações manuais", MANUAIS], "tela aberta pelo menu");
    } },
    598: { confere: "Nova movimentação no alto, com a seta dos tipos", faz: async (t) => {
      t.certo((await t.caixa("main a", "Nova movimentação")).y < 160, "Nova movimentação não está no alto");
      t.ordem(await t.menu("main [aria-label='Outros jeitos de nova movimentação']"), TIPOS, "seta"); await t.esc();
      await t.clicar("main a", "Nova movimentação");
      t.igual(await abriu(t), "Nova movimentação", "o botão abre");
    } },
    599: { confere: "Faixa com Entradas, Saídas, Transferências, Ajustes de custo médio e Todos, e cada quadro filtra", faz: async (t) => {
      const f = await faixa(t);
      t.igual(Object.keys(f), ["Entradas", "Saídas", "Transferências", "Ajustes de custo médio", "Todos"], "faixa");
      t.certo(Object.values(f).slice(0, 4).every((n) => n > 0) && f.Todos === f.Entradas + f.Saídas + f.Transferências + f["Ajustes de custo médio"], `os números não fecham: ${JSON.stringify(f)}`);
      for (const [quadro, tipo] of [["Transferências", "Transferência"], ["Ajustes de custo médio", "Ajuste de custo médio"], ["Entradas", "Entrada"]]) {
        await t.clicar("main [data-faixa-quantidade] button", quadro);
        const tipos = [...new Set(await coluna(t, "Tipo"))].filter((x) => x !== "Ajuste de saldo");
        t.igual(tipos, [tipo], `tipos no quadro ${quadro}`);
      }
    } },
    600: { confere: "Mais filtros por produto e por local, e eles filtram", faz: async (t) => {
      t.igual(await t.menu("main button", "Mais filtros"), ["Produto", "Local"], "Mais filtros"); await t.esc();
      await filtrar(t, "Local", "Depósito 2");
      const locais = await coluna(t, "Local");
      t.certo(locais.length && locais.every((x) => x.includes("Depósito 2")), `o filtro Local deixou ${locais.join(", ")}`);
      await t.ir(`${MANUAIS}?periodo=todos`); await filtrar(t, "Produto");
      await t.clicar("[data-painel-filtros] [data-filtro-caixa=produto] button:not([data-fechar-filtro])");
      await t.pg.locator("input:focus").fill("Duto flexível"); await t.pg.waitForTimeout(350); await t.clicar("[role=option]", "Duto flexível");
      t.igual([...new Set(await coluna(t, "Produto"))], ["Duto flexível isolado 6 pol (m)"], "o filtro Produto deixou");
    } },
    601: { confere: "Detalhes, Editar e Excluir na movimentação manual, funcionando", faz: comLimpeza("Robô 601", async (t, marca) => {
      await lancar(t, { motivo: marca, itens: [["Grelha de insuflamento", 2]] });
      const lista = `${MANUAIS}?periodo=todos&q=${encodeURIComponent(marca)}`;
      await t.ir(lista);
      t.igual(await t.menu("main tbody button", "Ações"), ["Detalhes", "Editar", "Excluir"], "Ações");
      await t.clicar("[role=menuitem]", "Detalhes");
      t.igual(await abriu(t), "Detalhes da movimentação", "Detalhes abre");
      await t.temTexto(/Tipo Entrada.*Produto Grelha.*Quantidade \+2 un/, "[role=dialog]");
      await t.ir(lista); await t.menu("main tbody button", "Ações"); await t.clicar("[role=menuitem]", "Editar"); await abriu(t);
      await janela(t, "[data-campo=quantidade]").first().fill("5"); await t.clicar(janela(t, "[data-salvar-movimentacao]"));
      await t.ir(lista);
      t.igual(await coluna(t, "Quantidade"), ["+5"], "quantidade depois de Editar");
      await t.menu("main tbody button", "Ações"); await t.clicar("[role=menuitem]", "Excluir");
      await t.clicar("[role=alertdialog] button, [role=dialog] button", /^Excluir$/); await t.pronta(500);
      t.certo(!(await t.ha("main tbody button", "Ações")), "Excluir não tirou a movimentação");
    }) },
    602: { confere: "Ver histórico de movimentações, com o nome Histórico de movimentações na página", rota: `${ESTOQUE}?busca=CNF-05`, faz: async (t) => {
      await t.menu("main tbody button", "Ações"); await t.clicar("[role=menuitem]", "Ver histórico de movimentações");
      await t.pg.waitForURL((u) => /^\/estoque\/\w+$/.test(u.pathname)); await t.pronta();
      await t.temTexto("Histórico de movimentações"); await t.semTexto(/Extrato do estoque/i);
      const h = (await coluna(t, "Tipo")).join(" | ");
      t.certo(/Entrada/.test(h) && /Saída/.test(h), `o histórico do duto não traz a entrada e a saída: ${h}`);
    } },
  },
}]);
