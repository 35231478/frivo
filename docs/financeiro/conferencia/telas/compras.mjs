// Compras: a lista, a compra nova, o detalhe, o Receber, as Notas de compras e o menu Novo. Linhas 620 a 666.
// Os dados (códigos …-CONF e notas 9102 a 9105 e 771) vêm de sementes/g.ts. O que a conferência grava leva o código
// "ROBO-<linha>-…" e sai no fim, pela exclusão da própria compra.
import { pesquisar, titulo } from "./estoque.mjs";
import { abre, comAviso, foraDoMenu, grupoDoMenu } from "./inventarios.mjs";

const LISTA = "/compras/pedidos?periodo=todos", NOVA = "/compras/pedidos/novo?movimento=", NOTAS = "/estoque/notas";
const FORNECEDOR = "Frio Norte Distribuidora Ltda", FUSIVEL = "Fusível térmico 10 A";
const DETALHE = /\/compras\/pedidos\/c[a-z0-9]+(\?|$)/, FORM = /\/compras\/pedidos\/(novo|c[a-z0-9]+\/editar)/, SO_LISTA = /\/compras\/pedidos(\?|$)/;
const PDF = { name: "comprovante-robo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF") };
const codigo = (n) => `ROBO-${n}-${Date.now().toString(36)}`;
const linha = (t, texto) => t.achar("main tbody tr", texto).first();
const acoes = (t, texto) => linha(t, texto).locator("button", { hasText: "Ações" });
const reais = (s) => Number(String(s).replace(/[^\d,-]/g, "").replace(",", "."));
const dia = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Abre a lista já na compra de código `cod` */
async function achada(t, cod) {
  await t.ir(`${LISTA}&q=${encodeURIComponent(cod)}`);
  t.certo((await t.quantos("[data-linha], [data-cartao]")) === 1, `a pesquisa por ${cod} não traz uma compra só`);
  return t.achar("main tbody tr").first();
}
async function abrirCompra(t, cod, resto = "") {
  await achada(t, cod);
  await t.ir(`/compras/pedidos/${await t.achar("[data-linha], [data-cartao]").first().evaluate((e) => e.dataset.linha ?? e.dataset.cartao)}${resto}`);
}
async function apagar(t, cod) {
  await achada(t, cod);
  const id = await t.pg.locator("[data-linha]").first().getAttribute("data-linha");
  const r = await t.pg.evaluate(async (id) => (await fetch(`/api/exclusao/pedido-compra/${id}`, { method: "DELETE" })).status, id);
  t.certo(r < 300, `a compra ${cod} criada pela conferência não saiu (${r})`);
}
async function combo(t, rotulo, opcao, dentro = "[data-form-compra]") {
  await t.clicar(`${dentro} [role=combobox][aria-label="${rotulo}"]`);
  await t.clicar("[role=option]", opcao);
}
async function fornecedor(t) {
  await t.achar("input[aria-label='Pesquisar fornecedor']").first().fill("Frio Norte");
  await t.clicar("[role=option]", FORNECEDOR);
}
const campo = (t, nome) => t.achar(`[data-item-compra] [data-campo=${nome}]`).first();
async function dinheiro(t, alvo, valor) { const c = t.achar(alvo).first(); await c.fill(valor); await c.press("Tab"); await t.pg.waitForTimeout(150); }
async function data(t, rotulo, valor) { const c = t.achar(`input[aria-label='${rotulo}']`).first(); await c.fill(valor); await c.press("Tab"); }
/** Preenche a compra: fornecedor, código e um item */
async function preencher(t, cod, qtd = "2", valor = "12,35") {
  await fornecedor(t);
  await t.pg.locator("[data-codigo-referencia]").fill(cod);
  await combo(t, "Produto", FUSIVEL);
  await campo(t, "quantidade").fill(qtd);
  await dinheiro(t, "[data-campo=valorEstimado]", valor);
}
async function salvar(t) {
  await t.clicar("[data-salvar-pedido]");
  const repetida = t.achar("[role=alertdialog] button, [role=dialog] button", /^(Salvar mesmo assim|Criar mesmo assim|Continuar)$/).first();
  await t.pg.waitForURL((u) => SO_LISTA.test(u.pathname + u.search), { timeout: 3000 }).catch(async () => { if (await repetida.count()) await repetida.click(); });
  await t.pg.waitForURL((u) => SO_LISTA.test(u.pathname + u.search), { timeout: 8000 }).catch(() => {});
  t.certo(SO_LISTA.test(t.rota()), `depois de salvar fica em ${t.rota()}: ${(await t.textos("[role=alert]")).join("; ")}`);
}
const saldo = async (t) => {
  await t.ir(`/estoque?q=${encodeURIComponent("Fusível")}`);
  const i = (await t.pg.locator("main table").first().locator("thead th").allInnerTexts()).findIndex((x) => /Saldo|Quantidade|Estoque atual|Disponível/i.test(x));
  return reais(await linha(t, FUSIVEL).locator("td").nth(i).innerText());
};
const opcoes = async (t, alvo) => (await t.pg.locator(alvo).locator("option").allInnerTexts()).map((x) => x.trim());
const MOVIMENTOS = ["Cotação de compra", "Pedido recorrente", "Pedido de compra", "Compra", "Cancelada"];
const FAIXA = ["Cotação de compra", "Pedido recorrente", "Pedido de compra", "Compra", "Cancelada", "Todos"];
/** Lança uma compra pronta para as linhas do detalhe: copia uma da semente, troca o código e salva */
async function copiar(t, de, cod, movimento) {
  await achada(t, de);
  await t.menu(acoes(t, /./)); await abre(t, /duplicar=/, "[role=menuitem]", "Clonar");
  await t.pg.locator("[data-codigo-referencia]").fill(cod);
  await t.pg.locator("[data-tipo-movimento]").selectOption({ label: movimento });
  await campo(t, "quantidade").fill("7"); // valor diferente do da semente: as outras conferências acham a compra pelo valor
  if (movimento !== "Cotação de compra") await data(t, "Data prevista para recebimento", dia(3));
  await salvar(t);
}

export default [{
  id: "compras", nome: "Compras", rota: LISTA,
  retrato: {
    menus: [["Novo da tela", "main button[aria-label='Outros jeitos de nova compra']"], ["Gerar compra pela nota", "main button", "Gerar compra pela nota"], ["Mais filtros", "main button", "Mais filtros"],
      ["Ações, pedido", "tbody tr:has-text('423,00') button", "Ações"], ["Ações, compra com nota", "tbody tr:has-text('9102') button", "Ações"], ["Ações, nota sem pedido", "tbody tr:has-text('9103') button", "Ações"], ["Ações, recorrente", "tbody tr:has-text('Válvulas do mês') button", "Ações"],
      ["Enviar", "tbody tr:has-text('423,00') button[data-enviar-linha]"]],
    cliques: [["Nova compra", "[data-nova-compra]"], ["Linha", "tbody tr:has-text('423,00') td:nth-child(6)"], ["Período", "main button", "Todo o período"]],
    volta: { antes: (t) => t.clicar("main button", /^\s*Cotação de compra\s*\d+\s*$/), abrir: (t) => t.clicar("tbody tr td:nth-child(6)") },
    celular: { menus: [["Mais ações", "main button:is([aria-label='Mais ações'], [aria-label='Mais opções'])"]], cliques: [["Nova compra", "[data-nova-compra]"]], volta: undefined },
  },
  linhas: {
    620: { confere: "Pedidos de compra e Notas de compras seguem no grupo Estoque, sem grupo Compras", decisao: "o Edione decidiu manter Pedidos de compra só no Estoque", faz: async (t) => {
      const itens = await grupoDoMenu(t, "Estoque");
      for (const i of ["Pedidos de compra", "Notas de compras"]) t.certo(itens.includes(i), `o menu Estoque não tem ${i}; tem ${itens.join(", ")}`);
      const grupos = await t.textos("aside button[aria-expanded]"); t.certo(!grupos.includes("Compras"), `há um grupo Compras no menu: ${grupos.join(", ")}`);
    } },
    621: { confere: "O título e a contagem da lista dizem Compras", faz: async (t) => {
      t.igual(await titulo(t), "Compras", "título"); await t.temTexto(/Mostrando .* de \d+ compras/); await t.semTexto(/Pedidos de compra/);
    } },
    622: { confere: "Nova compra é o botão principal e abre o formulário em Compra", faz: async (t) => {
      t.igual(await t.textos("[data-nova-compra]"), ["Nova compra"], "botão principal");
      await abre(t, FORM, "[data-nova-compra]"); t.igual(await titulo(t), "Nova compra", "título");
      t.igual(await t.pg.locator("[data-tipo-movimento] option:checked").innerText(), "Compra", "tipo de movimento");
    } },
    623: { confere: "Gerar compra pela nota, com Importar XML manualmente, que abre o envio do XML", faz: async (t) => {
      const m = await t.menu("main button", "Gerar compra pela nota"); t.certo(m.includes("Importar XML manualmente"), `o menu tem ${m.join(", ")}`);
      await t.clicar("[role=menuitem]", "Importar XML manualmente");
      t.certo(/XML/.test(await t.janela()), `abre a janela "${await t.janela()}"`);
      t.certo((await t.pg.locator("[role=dialog] [data-input-xml]").count()) === 1, "a janela não tem onde escolher o XML");
      await t.pg.locator("[data-input-xml]").setInputFiles({ name: "nota.xml", mimeType: "text/xml", buffer: Buffer.from("<x/>") });
      await t.pronta(500); t.certo(await t.ha("[role=dialog] [role=alert]"), "o XML escolhido não é lido (nenhum aviso para um arquivo que não é nota)");
    } },
    624: { confere: "Abre no mês, com o período no alto, e a busca vale dentro dele", rota: "/compras/pedidos", faz: async (t) => {
      const mes = new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).toLowerCase();
      t.certo((await t.textos("main button")).some((x) => x.toLowerCase() === mes), `não abre em ${mes}`);
      t.certo((await t.caixa("main button[aria-label='Período anterior']")).y < (await t.caixa("main table")).y, "o período não está acima da lista");
      await t.temTexto(/Pesquisar no período selecionado/);
      await pesquisar(t, "PED-CONF"); t.igual(await t.quantos("main tbody tr[data-linha]"), 1, "compras achadas no mês");
      await foraDoMenu(t);
      await t.clicar("main button[aria-label='Período anterior']"); t.igual(await t.quantos("main tbody tr[data-linha]"), 0, "a mesma busca no mês anterior");
    } },
    625: { confere: "Faixa com as seis situações e a contagem, e cada uma filtra", faz: async (t) => {
      const f = (await t.textos("main button")).filter((x) => FAIXA.some((n) => new RegExp(`^${n} \\d+$`).test(x)));
      t.igual(f.map((x) => x.replace(/ \d+$/, "")), FAIXA, "faixa");
      for (const i of [2, 4]) {
        await t.clicar("main button", new RegExp(`^\\s*${FAIXA[i]}\\s*\\d+\\s*$`)); await t.pronta(400);
        t.igual([...new Set(await t.textos("main tbody [data-movimento-linha]"))], [FAIXA[i]], `tipos em ${FAIXA[i]}`);
        t.igual(await t.quantos("main tbody tr[data-linha]"), Number(f[i].match(/\d+$/)[0]), `linhas em ${FAIXA[i]}`);
      }
    } },
    626: { confere: "A busca acha pelo valor da compra e pelo número da nota", faz: async (t) => {
      for (const [q, espera] of [["385,00", "Arcel"], ["423", "423,00"], ["9102", "9102"], ["9103", "9103"]]) {
        await pesquisar(t, q); const l = await t.textos("main tbody tr");
        t.certo(l.length > 0 && l.length <= 3 && l.some((x) => x.includes(espera)), `a busca por ${q} traz ${l.length} linhas: ${l.slice(0, 2).join(" / ")}`);
      }
    } },
    627: { confere: "Mais filtros tem Tipo, com Produto ou Serviço, e filtra", faz: async (t) => {
      t.certo((await t.menu("main button", "Mais filtros")).some((x) => x.startsWith("Tipo")), "Mais filtros não tem Tipo");
      await t.clicar("[role=menuitem], [role=menuitemcheckbox]", /^\s*Tipo\s*$/);
      const s = t.achar("[data-painel-filtros] select").first(); t.ordem((await s.locator("option").allInnerTexts()).map((x) => x.trim()), ["Produto", "Serviço"], "opções");
      await s.selectOption({ label: "Serviço" }); await t.pronta(600);
      const l = await t.textos("main tbody tr"); t.certo(l.length > 0 && l.every((x) => / Serviço /.test(x)), `com Serviço a lista tem ${l.slice(0, 3).join(" / ")}`);
    } },
    628: { confere: "Registros selecionados com Excluir, que exclui as marcadas", rota: null, faz: async (t) => {
      const cod = codigo(628); await copiar(t, "COT-CONF", cod, "Cotação de compra"); await achada(t, cod);
      await t.temTexto(/0 registros? selecionados?/i); await linha(t, /./).locator("input[type=checkbox]").check(); await t.temTexto(/1 registros? selecionados?/i);
      await t.clicar("[data-excluir-marcadas]"); await t.clicar("[role=dialog] button, [role=alertdialog] button", /^\s*Excluir/); await t.pronta(800);
      await t.ir(`${LISTA}&q=${cod}`); t.igual(await t.quantos("main tbody tr[data-linha]"), 0, "compras depois de Excluir");
    } },
    629: { confere: "Coluna Valor (R$) com o valor de cada compra", faz: async (t) => {
      t.certo((await t.colunas()).includes("Valor (R$)"), `colunas: ${(await t.colunas()).join(", ")}`);
      t.igual(await linha(t, "9102").locator("[data-valor]").innerText(), "228,40", "valor da compra com a nota 9102");
      const v = await t.textos("main tbody [data-valor]"); t.certo(v.every((x) => /^[\d.]+,\d{2}$/.test(x)), `valores ${v.join("; ")}`);
    } },
    630: { confere: "Colunas Compra e Previsão, com as datas", faz: async (t) => {
      const c = await t.colunas(); t.ordem(c, ["Nº do pedido", "Compra", "Previsão", "Nº da NF", "Fornecedor", "Tipo", "Valor (R$)", "Tipo de movimento", "Ações"], "colunas");
      const l = linha(t, "423,00").locator("td"); for (const n of ["Compra", "Previsão"]) t.certo(/^\d{2}\/\d{2}\/\d{4}$/.test((await l.nth(c.indexOf(n)).innerText()).trim()), `${n} sem data`);
    } },
    631: { confere: "Nº da NF mostra a nota ligada à compra", faz: async (t) => {
      const i = (await t.colunas()).indexOf("Nº da NF"); t.certo(i > 0, "não há a coluna Nº da NF");
      t.certo((await t.textos("main tbody tr")).some((x) => /9102/.test(x) && x.includes("228,40")), "a compra com nota não mostra o número da nota");
    } },
    632: { confere: "Ícone de enviar na linha, com E-mail, WhatsApp e Baixar PDF, em cada linha", decisao: "Decisão do Edione (30/12): a nota sem pedido e o pedido recorrente seguem sem o ícone de enviar", faz: async (t) => {
      t.igual(await t.menu(linha(t, "423,00").locator("button[data-enviar-linha]")), ["E-mail", "WhatsApp", "Baixar PDF"], "menu do ícone");
      const [aba] = await Promise.all([t.ctx.waitForEvent("page", { timeout: 15_000 }), t.clicar("[role=menuitem]", "Baixar PDF")]);
      await aba.waitForLoadState("domcontentloaded"); t.certo(/\/pedido-compra\//.test(aba.url()), `Baixar PDF abre ${aba.url()}`); await aba.close();
      const sem = await t.pg.locator("main tbody tr").evaluateAll((l) => l.filter((e) => !e.querySelector("[data-enviar-linha]")).map((e) => e.dataset.recorrente ? "pedido recorrente" : /^\s*—/.test(e.innerText) ? "nota sem pedido" : e.innerText.trim().split(/\s/)[0]));
      const amais = [...new Set(sem)].filter((x) => x !== "pedido recorrente" && x !== "nota sem pedido");
      t.certo(!amais.length, `sem o ícone: ${amais.join(", ")}`);
    } },
    633: { confere: "Menu Ações com Editar, Clonar e Excluir em toda compra", aberta: "pronta para a compra com nota (#2405); a cancelada ganha Editar no PR #2408, falta entrar na master", faz: async (t) => {
      const falta = [];
      for (const [qual, texto] of [["pedido", "423,00"], ["compra", "123,50"], ["recorrente", "Válvulas do mês"], ["compra com nota", "9102"], ["cancelada", "Cancelada"]]) {
        const m = await t.menu(acoes(t, texto)); await t.esc();
        for (const i of ["Editar", "Clonar", "Excluir"]) if (!m.includes(i)) falta.push(`${qual} sem ${i}`);
      }
      await t.menu(acoes(t, "423,00")); await abre(t, /editar$/, "[role=menuitem]", "Editar");
      t.certo(!falta.length, falta.join("; "));
    } },
    634: { confere: "O recorrente aparece na mesma lista e na faixa Pedido recorrente", faz: async (t) => {
      t.certo(await t.ha("main tbody tr", "Válvulas do mês"), "o recorrente não está em Todos");
      await t.clicar("main button", /^\s*Pedido recorrente\s*\d+\s*$/); await t.pronta(400);
      t.certo(await t.ha("main tbody tr", "Válvulas do mês"), "o recorrente não está em Pedido recorrente");
      t.igual([...new Set(await t.textos("main tbody [data-movimento-linha]"))], ["Pedido recorrente"], "tipos na faixa");
    } },
  },
}, {
  id: "nova-compra", nome: "Nova compra", rota: `${NOVA}COMPRA`,
  // a sugestão de reposição depende do estoque de cada um: sai antes do retrato
  retrato: { antes: async (t) => { t.pg.removeAllListeners("dialog"); t.pg.on("dialog", (d) => d.accept()); // sair do formulário mexido pergunta
    if (await t.ha("button", "Dispensar")) await t.clicar("button", "Dispensar"); }, menus: [], cliques: [["Repetir compra", "[data-repetir-compra] label, [data-repetir-compra] [role=switch]"]], celular: { cliques: [] } }, // no celular, o formulário mexido segura a troca de endereço
  linhas: {
    635: { confere: "Compra de produtos ou de serviços, e a de serviço salva", rota: `${NOVA}COTACAO`, faz: async (t) => {
      t.igual(await t.textos("[data-tipo-compra] [role=radio]"), ["Compra de produtos", "Compra de serviços"], "tipo de compra");
      const cod = codigo(635); await t.clicar("[role=radio]", "Compra de serviços"); await fornecedor(t);
      t.certo(!(await t.ha("[data-item-compra] [aria-label=Produto]")), "a compra de serviço ainda pede Produto");
      await t.pg.locator("[data-codigo-referencia]").fill(cod); await campo(t, "descricao").fill("Revisão da bomba"); await dinheiro(t, "[data-campo=valorEstimado]", "90,00");
      await salvar(t); const l = await (await achada(t, cod)).innerText(); await apagar(t, cod);
      t.certo(/Serviço/.test(l), `na lista a compra sai ${l.replace(/\s+/g, " ")}`);
    } },
    636: { confere: "Os cinco tipos de movimento, trocados a qualquer hora no formulário", aberta: "corrigida no PR #2408, falta entrar na master", faz: async (t) => {
      t.igual(await opcoes(t, "[data-tipo-movimento]"), MOVIMENTOS, "tipos na compra nova");
      const cod = codigo(636); await copiar(t, "COT-CONF", cod, "Cotação de compra");
      try {
        await abrirCompra(t, cod, "/editar"); t.igual(await opcoes(t, "[data-tipo-movimento]"), MOVIMENTOS, "tipos na edição");
        await t.pg.locator("[data-tipo-movimento]").selectOption({ label: "Pedido de compra" }); await data(t, "Data prevista para recebimento", dia(3));
        await t.clicar("[data-salvar-pedido]"); await t.pg.waitForURL((u) => !/editar/.test(u.pathname), { timeout: 8000 });
        t.certo(/Pedido de compra/.test(await (await achada(t, cod)).innerText()), "a cotação não virou pedido de compra");
      } finally { await apagar(t, cod); }
      const falta = [];
      for (const [qual, c] of [["com nota", "PNF-CONF"], ["cancelada", "CAN-CONF"]]) { await abrirCompra(t, c, "/editar"); if (!(await t.ha("[data-tipo-movimento]"))) falta.push(qual); }
      t.certo(!falta.length, `a compra ${falta.join(" e a ")} não abre no formulário`);
    } },
    637: { confere: "Escolher Compra e salvar dá entrada no estoque e gera as contas a pagar", rota: null, faz: async (t) => {
      const antes = await saldo(t), cod = codigo(637); await t.ir(`${NOVA}COMPRA`); await preencher(t, cod, "3", "10,00");
      await combo(t, "Categoria", "Materiais e peças"); await t.pg.locator("[data-condicao-pagamento]").selectOption({ label: "3x" }); await salvar(t);
      const depois = await saldo(t); await abrirCompra(t, cod); const contas = await t.quantos("[data-conta-recebimento]"); await apagar(t, cod);
      t.igual([depois - antes, contas], [3, 3], "entrada no estoque e contas a pagar"); t.igual(await saldo(t), antes, "saldo depois de excluir");
    } },
    638: { confere: "Informações da compra vem antes dos itens, depois o total e o pagamento", faz: async (t) =>
      t.ordem(await t.textos("[data-form-compra] h2"), ["Informações da compra", "Itens da compra", "Total da compra", "Informações de pagamento"], "blocos") },
    639: { confere: "Data da compra obrigatória, com a competência na ajuda", faz: async (t) => {
      t.certo((await t.textos("[data-bloco=informacoes] label")).some((x) => /^Data da compra ?\*$/.test(x)), "Data da compra não é obrigatória");
      t.igual(await t.achar("input[aria-label='Data da compra']").first().inputValue(), dia(0), "vem com hoje");
      await t.clicar("button[aria-label='Ajuda: Data da compra']"); await t.temTexto(/compet[êe]ncia/i, "body");
    } },
    640: { confere: "Código de referência opcional, que aparece no detalhe", faz: async (t) => {
      t.certo((await t.textos("[data-bloco=informacoes] label")).includes("Código de referência"), "não há Código de referência opcional");
      await abrirCompra(t, "CMP-CONF"); await t.temTexto(/Código de referência:? CMP-CONF/);
    } },
    641: { confere: "Documento fiscal vinculado: mostra a nota e deixa ligar pela compra, nova ou já lançada", aberta: "corrigida no PR #2412, falta entrar na master", faz: async (t) => {
      await fornecedor(t); await t.clicar("[data-vincular-nota]");
      await t.clicar(t.pg.locator("[data-nota-disponivel]").filter({ hasText: "9103" }).locator("button")); await t.temTexto(/NF 9103/, "[data-bloco=documento-fiscal]");
      await abrirCompra(t, "PED-CONF", "/editar"); t.certo(await t.ha("[data-bloco=documento-fiscal] [data-vincular-nota]"), "o pedido em edição não tem Vincular nota");
      await abrirCompra(t, "PNF-CONF"); await t.temTexto(/NF 9102/, "[data-painel-pedido]");
      await abrirCompra(t, "CMP-CONF", "/editar"); await t.temTexto(/Documento fiscal vinculado/, "[data-form-compra]");
      t.certo(await t.ha("[data-bloco=documento-fiscal] [data-vincular-nota]"), "a compra já lançada mostra o bloco sem Vincular nota");
    } },
    642: { confere: "Categoria de despesa e centro de custo na compra", faz: async (t) => {
      t.ordem(await t.textos("[data-bloco=informacoes] label"), [/^Centro de custo/, /^Categoria de despesa/], "campos");
      await combo(t, "Categoria", "Materiais e peças"); await combo(t, "Centro de custo", "Almoxarifado central");
      await t.temTexto(/Almoxarifado central.*Materiais e peças/, "[data-bloco=informacoes]");
    } },
    643: { confere: "Total da linha e da compra mudam ao digitar", faz: async (t) => {
      await campo(t, "quantidade").fill("3"); await dinheiro(t, "[data-campo=valorEstimado]", "10,50");
      t.igual(reais(await t.texto("[data-total-item]")), 31.5, "total da linha"); t.igual(reais(await t.texto("[data-total-compra]")), 31.5, "total da compra");
      await campo(t, "quantidade").fill("4"); t.igual(reais(await t.texto("[data-total-compra]")), 42, "total depois de mudar a quantidade");
    } },
    644: { confere: "Desconto, frete, seguro, impostos e outros custos no bloco Total da compra, e entram na conta", faz: async (t) => {
      t.ordem(await t.textos("[data-bloco=total] label"), [/^Desconto/, /^Frete/, /^Seguro/, /^Impostos/, /^Outros custos/], "campos");
      await campo(t, "quantidade").fill("1"); await dinheiro(t, "[data-campo=valorEstimado]", "100,00");
      for (const [c, v] of [["desconto", "10,00"], ["frete", "20,00"], ["impostos", "5,00"]]) await dinheiro(t, `[data-custo=${c}]`, v);
      t.igual(reais(await t.texto("[data-total-compra]")), 115, "total com desconto, frete e impostos");
    } },
    645: { confere: "Forma, condição, vencimento e Editar parcelas, com data e valor de cada uma", faz: async (t) => {
      t.ordem(await t.textos("[data-bloco=pagamento] label"), [/^Forma de pagamento/, /^Condição de pagamento/, /^Vencimento/], "campos");
      await campo(t, "quantidade").fill("1"); await dinheiro(t, "[data-campo=valorEstimado]", "90,00");
      await t.pg.locator("[data-forma-pagamento]").selectOption({ label: "Boleto" }); await t.pg.locator("[data-condicao-pagamento]").selectOption({ label: "3x" });
      await t.clicar("[data-editar-parcelas] summary"); t.igual(await t.quantos("[data-editar-parcelas] input[aria-label^='Vencimento da parcela']"), 3, "vencimentos");
      await dinheiro(t, "input[aria-label='Valor da parcela 1']", "40,00");
      const v = []; for (const n of [1, 2, 3]) v.push(reais(await t.achar(`input[aria-label='Valor da parcela ${n}']`).first().inputValue()));
      t.certo(v[0] === 40, `a parcela 1 fica em ${v[0]} depois de editada`);
    } },
    646: { confere: "Repetir compra dentro do formulário cria o pedido recorrente", rota: `${NOVA}PEDIDO`, faz: async (t) => {
      const cod = codigo(646); await preencher(t, cod); await data(t, "Data prevista para recebimento", dia(3));
      await t.clicar("[data-repetir-compra] [role=switch], [data-repetir-compra] label, [data-repetir-compra] input");
      t.ordem(await t.textos("[data-repeticao-compra] label"), ["Repetir", "Intervalo", /^Próxima data/, "Fim"], "campos da repetição");
      const quantos = async () => { await t.ir("/compras/pedidos?periodo=todos&mov=recorrente"); return t.pg.locator("main tbody [data-recorrente]").evaluateAll((l) => l.map((e) => e.dataset.recorrente)); };
      const aba = t.pg; await combo(t, "Categoria", "Materiais e peças"); await salvar(t); const ids = await quantos();
      const novo = await aba.evaluate(async ({ ids }) => { for (const id of ids) { const l = document.querySelector(`[data-recorrente="${id}"]`); if (!/Válvulas do mês/.test(l.innerText)) return id; } return null; }, { ids });
      if (novo) await aba.evaluate((id) => fetch(`/api/compras/recorrentes/${id}`, { method: "DELETE" }).then((r) => r.status), novo);
      await t.ir(`${LISTA}&q=${cod}`); if (await t.quantos("main tbody tr[data-linha]")) await apagar(t, cod);
      t.certo(novo, "a compra repetida não aparece como pedido recorrente");
    } },
    647: { confere: "Bloco Anexos: o PDF anexado na compra nova aparece no detalhe", rota: `${NOVA}COTACAO`, faz: async (t) => {
      const cod = codigo(647); await preencher(t, cod); await t.pg.locator("[data-anexos-compra] input[type=file]").setInputFiles(PDF);
      await t.temTexto(/comprovante-robo\.pdf/, "[data-anexos-compra]"); await salvar(t); await t.pronta(800);
      await abrirCompra(t, cod); const s = await t.texto(); await apagar(t, cod);
      t.certo(/comprovante-robo\.pdf/.test(s), "o anexo não aparece no detalhe");
    } },
    648: { confere: "Cancelar e Salvar presos no pé, em 1440 e em 390", faz: async (t) => {
      for (const [w, h] of [[1440, 900], [390, 844]]) {
        await t.pg.setViewportSize({ width: w, height: h });
        for (const y of [0, 700, 4000]) {
          await t.rolar(y);
          for (const b of ["Cancelar", "Salvar"]) { const c = await t.caixa("[data-rodape-compra] button", new RegExp(`^\\s*${b}\\s*$`)); t.certo(c.y > h - 140 && c.y + c.height <= h, `em ${w}, rolado ${y}, ${b} está em y=${Math.round(c.y)}`); }
        }
      }
      await abre(t, SO_LISTA, "[data-rodape-compra] button", "Cancelar");
    } },
    649: { confere: "Depois de salvar, volta para a lista com o aviso Compra salva", rota: `${NOVA}COTACAO`, faz: async (t) => {
      const cod = codigo(649); await preencher(t, cod);
      try { await comAviso(t, "Compra salva.", () => salvar(t)); } finally { await apagar(t, cod); }
    } },
    650: { confere: "O pedido de compra entra como previsão no fluxo de caixa", rota: null, faz: async (t) => {
      const noDia = async () => { const [, mes, ano] = dia(20).split("/"); await t.ir(`/financeiro/fluxo-caixa?mes=${ano}-${mes}`); const i = (await t.colunas()).indexOf("Pagamentos"); return reais(await linha(t, dia(20)).locator("td").nth(i).innerText()); };
      await abrirCompra(t, "PED-CONF"); await t.temTexto(new RegExp(`Pagamento previsto: ${dia(20)}`));
      t.certo(await noDia() <= -211.5, `no dia ${dia(20)} o fluxo tem ${await noDia()} de pagamentos`);
      await t.temTexto(/pedidos? de compra/i);
    } },
  },
}, {
  id: "detalhe-da-compra", nome: "Detalhe da compra", rota: LISTA,
  retrato: {
    antes: (t) => abrirCompra(t, "PED-CONF"), menus: [], cliques: [["Editar", "[data-editar-pedido]"], ["Receber", "[data-receber-pedido]"], ["Vincular nota", "[data-vincular-nota]"]],
    celular: { cliques: [["Receber", "main button", "Receber"]] },
  },
  linhas: {
    651: { confere: "Editar abre a compra em tela cheia", faz: async (t) => {
      await abrirCompra(t, "PED-CONF"); await abre(t, /editar$/, "[data-editar-pedido]"); t.igual(await titulo(t), "Editar compra", "título");
      const c = await t.caixa("[role=dialog]"); t.certo(c.width >= 1430 && c.height >= 890, `a janela tem ${Math.round(c.width)}x${Math.round(c.height)}`);
    } },
    652: { confere: "Clonar abre a compra nova com os itens copiados", faz: async (t) => {
      await abrirCompra(t, "PED-CONF"); await t.menu("button", "Outras ações"); await abre(t, /duplicar=/, "[role=menuitem]", "Clonar"); t.igual(await titulo(t), "Nova compra", "título");
      t.igual([await campo(t, "descricao").inputValue(), await campo(t, "quantidade").inputValue(), reais(await t.texto("[data-total-item]"))], ['Válvula de serviço 1/4"', "20", 398], "item copiado");
      t.igual(await t.pg.locator("[data-numero-pedido]").inputValue(), "Gerado ao salvar", "número do pedido");
    } },
    653: { confere: "Excluir também apaga as contas a pagar e a entrada, com ou sem nota", rota: null, faz: async (t) => {
      const cod = codigo(653), antes = await saldo(t); await copiar(t, "CMP-CONF", cod, "Compra"); await abrirCompra(t, cod);
      const contas = await t.pg.locator("[data-conta-recebimento]").evaluateAll((l) => l.map((e) => e.dataset.contaRecebimento)); t.certo(contas.length > 0, "a compra copiada não gerou conta a pagar");
      const naLista = async () => { await t.ir("/financeiro/contas-pagar?periodo=todos"); await pesquisar(t, contas[0]); return t.quantos("main tbody tr", "Frio Norte"); };
      t.certo(await naLista() > 0, `a conta ${contas[0]} da compra não está em Contas a pagar`); await abrirCompra(t, cod);
      await t.menu("button", "Outras ações"); await t.clicar("[role=menuitem]", /^\s*Excluir\s*$/); await t.temTexto(/contas a pagar/i, "[role=dialog], [role=alertdialog]"); await t.clicar("[role=dialog] button, [role=alertdialog] button", /^\s*Excluir\s*$/); await t.pronta(800);
      await t.ir(`${LISTA}&q=${cod}`); t.igual(await t.quantos("main tbody tr[data-linha]"), 0, "compras depois de Excluir");
      t.igual(await naLista(), 0, `linhas da conta ${contas[0]} em Contas a pagar depois de excluir`);
      t.igual(await saldo(t), antes, "saldo depois de excluir");
      await abrirCompra(t, "PNF-CONF"); await t.menu("button", "Outras ações"); await t.clicar("[role=menuitem]", /^\s*Excluir\s*$/); await t.temTexto(/entrada no estoque e as contas a pagar da NF 9102/, "[role=dialog], [role=alertdialog]");
    } },
    654: { confere: "Natureza da operação: se atualiza o estoque e gera o financeiro", faz: async (t) => {
      await abrirCompra(t, "PED-CONF"); await t.temTexto(/Atualiza o estoque: sim · Gera financeiro: sim/, "[data-natureza-operacao]");
      await abrirCompra(t, "SRV-CONF"); await t.temTexto(/Atualiza o estoque: não/, "[data-natureza-operacao]");
    } },
  },
}, {
  id: "receber-compra", nome: "Receber compra", rota: LISTA,
  retrato: { antes: (t) => abrirCompra(t, "PED-CONF", "?receber=1"), menus: [], cliques: [], preso: false },
  linhas: {
    655: { confere: "Data de recebimento escolhida, que aparece no detalhe", rota: null, faz: async (t) => {
      const cod = codigo(655); await copiar(t, "PED-CONF", cod, "Pedido de compra"); await receber(t, cod, true); const s = await t.texto(); await apagar(t, cod);
      t.certo(new RegExp(`Recebimento:? ${dia(-3)}`).test(s), `o detalhe diz ${s.match(/Recebimento:? [^A-Z]*/)?.[0] ?? "nada do recebimento"}`);
    } },
    656: { confere: "Forma de pagamento e conta em Receber", faz: async (t) => {
      await abrirCompra(t, "PED-CONF"); await t.clicar("[data-receber-pedido]"); t.certo(/^Receber /.test(await t.janela()), `Receber abre "${await t.janela()}"`);
      t.ordem(await t.textos("[data-modal-receber-compra] label"), [/^Forma de pagamento/, /^Conta de pagamento/, /^Condição de pagamento/], "campos");
      t.certo((await opcoes(t, "[data-modal-receber-compra] [data-forma-pagamento]")).includes("PIX"), "Forma de pagamento não tem PIX");
      await combo(t, "Conta financeira", "Conta principal", "[data-modal-receber-compra]");
    } },
    657: { confere: "Cada parcela com vencimento e valor próprios", faz: async (t) => {
      await abrirCompra(t, "PED-CONF", "?receber=1"); await t.clicar("[data-modal-receber-compra] [data-editar-parcelas] summary");
      const v = (n) => t.achar(`[data-modal-receber-compra] input[aria-label='Valor da parcela ${n}']`).first(); await v(1).fill("200,00"); await v(1).press("Tab");
      await data(t, "Vencimento da parcela 2", dia(70)); await t.pronta();
      t.igual([reais(await v(1).inputValue()), await t.achar("input[aria-label='Vencimento da parcela 2']").first().inputValue()], [200, dia(70)], "parcelas editadas");
    } },
    658: { confere: "Categoria e centro de custo em Receber, com o que veio do pedido", faz: async (t) => {
      await abrirCompra(t, "PED-CONF", "?receber=1"); const c = await t.pg.locator("[data-modal-receber-compra] [role=combobox]").evaluateAll((l) => l.map((e) => `${e.ariaLabel}: ${e.innerText.trim()}`));
      t.ordem(c, ["Categoria: Materiais e peças", "Centro de custo: Almoxarifado central"], "campos");
    } },
    659: { confere: "Com Gerar financeiro desligado, nenhuma conta é criada", rota: null, faz: async (t) => {
      const cod = codigo(659); await copiar(t, "PED-CONF", cod, "Pedido de compra"); await receber(t, cod, false);
      const [n, s] = [await t.quantos("[data-conta-recebimento]"), await t.texto()]; await apagar(t, cod);
      t.certo(/Recebimento:? \d/.test(s), "a compra não foi recebida"); t.igual(n, 0, "contas a pagar criadas");
    } },
  },
}, {
  id: "notas-de-compras", nome: "Notas de compras", rota: NOTAS,
  retrato: {
    menus: [["Mais ações", "main button", /^\s*Mais (ações|opções)\s*$/], ["Ações, a informar", "tbody tr:has-text('9105') button", "Ações"], ["Ações, importada", "tbody tr:has-text('9104') button", "Ações"], ["Ações, lançada", "tbody tr:has-text('9103') button", "Ações"]],
    cliques: [["Importar NF de compra", "[data-importar-xml]"], ["Linha", "tbody tr:has-text('9104') td"], ["NFS-e", "main button, main a, main [role=tab]", /^\s*NFS-e/]], celular: { menus: [], cliques: [] },
  },
  linhas: {
    660: { confere: "Uma lista só, com NF-e e NFS-e e o informar à Receita, no Estoque e no Financeiro", faz: async (t) => {
      t.igual(await titulo(t), "Notas de compras", "título");
      const abas = (await t.textos("main button, main a, main [role=tab]")).filter((x) => /^NFS?-e\b/.test(x)).map((x) => x.replace(/ .*/, "")); t.igual(abas, ["NF-e", "NFS-e"], "abas");
      t.ordem(await t.menu(acoes(t, "9105")), ["Confirmar operação", "Desconhecer operação", "Operação não realizada"], "Ações da nota a informar"); await t.esc();
      await t.clicar("main button, main a, main [role=tab]", /^\s*NFS-e/); t.certo(await t.ha("main tbody tr", "771"), "a NFS-e tomada não está na aba NFS-e");
      await t.ir("/financeiro/contas-pagar"); const itens = await t.pg.locator("aside a").evaluateAll((l) => l.map((e) => `${e.textContent.trim()}|${e.getAttribute("href")}`));
      t.certo(itens.includes("Notas de compras|/estoque/notas") && !itens.some((x) => /recebidas/i.test(x)), "o menu do Financeiro não leva para Notas de compras");
    } },
    661: { confere: "PDF e XML em cada linha, e os dois abrem", faz: async (t) => {
      const l = linha(t, "9104"); t.igual((await l.locator("[data-arquivos-nota] a").allInnerTexts()).map((x) => x.trim()), ["PDF", "XML"], "arquivos na linha");
      for (const [alvo, tipo] of [["[data-pdf-linha]", /pdf|html/], ["[data-xml-linha]", /xml/]]) {
        const r = await t.ctx.request.get(new URL(await l.locator(alvo).getAttribute("href"), t.pg.url()).href);
        t.certo(r.ok() && tipo.test(r.headers()["content-type"] ?? ""), `${alvo} responde ${r.status()} ${r.headers()["content-type"]}`);
      }
      t.certo(/\.xml$/.test(await t.baixar(l.locator("[data-xml-linha]"))), "XML não baixa");
    } },
    662: { confere: "Abre no mês atual", faz: async (t) => {
      const mes = new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).toLowerCase();
      t.certo((await t.textos("main button")).some((x) => x.toLowerCase() === mes), `não abre em ${mes}`);
    } },
    663: { confere: "Colunas Emissão, Fornecedor, Série - NF, Valor (R$) e Situação, nessa ordem", faz: async (t) => {
      const c = await t.colunas(); t.igual(c.slice(0, 5), ["Emissão", "Fornecedor", "Série - NF", "Valor (R$)", "Situação"], "colunas");
      t.certo(/^1 ?- ?9104$/.test((await linha(t, "9104").locator("td").nth(2).innerText()).trim()), "Série - NF não junta a série e o número");
    } },
    664: { confere: "Categoria e Gerar financeiro no caminho da nota, na tela do Confirmar e lançar", faz: async (t) => {
      await t.menu(acoes(t, "9104")); await abre(t, /notas\/c/, "[role=menuitem]", "Conferir e lançar");
      t.certo(await t.ha("[data-lancar-nota]"), "não há Confirmar e lançar"); await t.temTexto(/Categoria/, "[data-financeiro-nota]");
      await combo(t, "Categoria", "Materiais e peças", "[data-financeiro-nota]");
      t.igual(await t.pg.locator("[data-financeiro-nota] [data-gerar-financeiro]").getAttribute("data-gerar-financeiro"), "sim", "Gerar financeiro ligado");
      await t.clicar("[data-financeiro-nota] [data-gerar-financeiro] [role=switch], [data-financeiro-nota] [data-gerar-financeiro] input, [data-financeiro-nota] [data-gerar-financeiro] label");
      t.certo(!(await t.ha("[data-financeiro-nota] [data-parcelas]")), "desligar Gerar financeiro não tira as parcelas");
    } },
  },
}, {
  id: "novo-registro", nome: "Novo registro e transportadoras", rota: "/dashboard",
  linhas: {
    665: { confere: "Clientes e fornecedores sem Transportadora", decisao: "o Edione tirou Transportadora das telas em 22/12", rota: "/clientes", faz: async (t) => {
      t.igual(await titulo(t), "Clientes e fornecedores", "título"); await t.semTexto(/[Tt]ransportadora/);
    } },
    666: { confere: "Menu Novo com Produto, Serviço, Compra de produto e Fornecedor, com atalho, e os quatro atalhos abrem", faz: async (t) => {
      const m = await t.menu("header button[aria-label=Novo]"); await t.esc();
      for (const i of ["Fornecedor Alt+F", "Produto Alt+X", "Serviço Alt+Q", "Compra de produto Alt+P"]) t.certo(m.includes(i), `o menu Novo não tem ${i}; tem ${m.join(", ")}`);
      for (const [tecla, nome] of [["KeyF", /fornecedor|cadastro/i], ["KeyX", /produto/i], ["KeyQ", /serviço/i], ["KeyP", /compra/i]]) {
        await t.ir("/dashboard"); await t.pg.keyboard.press(`Alt+${tecla}`);
        for (let i = 0; i < 20 && !nome.test(await t.janela()); i++) await t.pg.waitForTimeout(500);
        t.certo(nome.test(await t.janela()), `Alt+${tecla.at(-1)} abre "${await t.janela() || t.rota()}"`);
      }
      t.igual(await t.pg.locator("[data-tipo-movimento] option:checked").innerText(), "Compra", "Compra de produto abre em");
    } },
  },
}];

/** Recebe a compra há três dias e fica no detalhe, com ou sem o financeiro */
async function receber(t, cod, financeiro) {
  await abrirCompra(t, cod, "?receber=1");
  await t.achar("[data-modal-receber-compra]").first().waitFor({ timeout: 8000 }); await data(t, "Data de recebimento", dia(-3));
  if (!financeiro) await t.clicar("[data-modal-receber-compra] [data-gerar-financeiro] [role=switch], [data-modal-receber-compra] [data-gerar-financeiro] input, [data-modal-receber-compra] [data-gerar-financeiro] label");
  await t.clicar("[data-confirmar-receber]"); await t.pg.locator("[data-modal-receber-compra]").waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
  await abrirCompra(t, cod);
}
