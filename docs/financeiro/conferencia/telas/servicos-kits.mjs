// Kits de produtos, Serviços, Categorias de produto, Marcas, Unidades de medida e Locais: linhas 536 a 554 e 568 a 572.
// Usa o kit e os serviços CNF-… de sementes/f.ts. O que a conferência cria se chama "Robô <linha>" e sai no fim.
import { abriu, coluna, peloMenu, pesquisar, semLembranca, titulo } from "./estoque.mjs";
const PRODUTOS = "/estoque/produtos", KITS = `${PRODUTOS}?formato=KIT`, SERVICOS = "/servicos";
const KIT = "Kit de instalação split parede", S1 = "Higienização de dutos com escova", S2 = "Locação de andaime de terceiro", S3 = "Balanceamento de rede de dutos";
const dentro = (t, sel, texto) => t.achar(`[role=dialog] ${sel}`, texto);
/** O campo do formulário aberto, pelo rótulo inteiro (com ou sem o asterisco) */
const campo = (t, rotulo) => t.achar(t.pg.locator("[role=dialog]").last().getByLabel(new RegExp(`^\\s*${rotulo.replace(/[()$]/g, "\\$&")}\\s*\\*?\\s*$`))).first();
const temCampos = async (t, rotulos) => {
  const ha = (await t.textos("[role=dialog] label")).map((x) => x.replace(/\s*\*$/, ""));
  for (const r of rotulos) t.certo(ha.includes(r), `falta o campo ${r}; o formulário tem ${ha.slice(0, 24).join(", ")}`);
};
const cheia = async (t, oque) => { const c = await t.caixa("[role=dialog]"); t.certo(c.width >= 1430 && c.height >= 890, `${oque} abre com ${Math.round(c.width)} x ${Math.round(c.height)}, não em tela cheia`); };
const linha = (t, texto) => t.achar("main tbody tr", texto).first();
const opcoes = (l) => l.locator("option").allInnerTexts().then((x) => x.map((s) => s.trim()));
const reais = (s) => Number(String(s).replace(/[^\d,-]/g, "").replace(",", "."));
const semCaixa = (l) => l.map((x) => x.toLowerCase());

async function novoKit(t) {
  await t.ir(PRODUTOS);
  const menu = await t.menu("main [aria-label='Outros jeitos de novo produto']");
  t.certo(menu.includes("Novo kit de produtos"), `o menu do Novo produto tem ${menu.join(", ")}`);
  await t.clicar("[role=menuitem]", "Novo kit de produtos"); await abriu(t);
  await dentro(t, "[data-secao-itens-kit]").first().waitFor();
}
async function editar(t, rota, nome) {
  await t.ir(rota); await pesquisar(t, nome);
  await t.clicar(linha(t, nome).locator("button[aria-label^='Editar']"));
  t.igual(await abriu(t), `Editar ${nome}`, "o lápis abre");
}
const novoServico = async (t) => { await t.ir(SERVICOS); await t.clicar("main button", "Novo serviço"); t.igual(await abriu(t), "Novo serviço", "o botão abre"); };

/** Tira do cadastro o que a conferência criou com esta marca */
async function limpar(t, rota, marca) {
  for (let i = 0; i < 4; i++) {
    await t.ir(rota); if (!(await t.ha("main tbody tr", marca))) return;
    await t.clicar(linha(t, marca).locator("button"), "Excluir");
    await t.clicar("[role=alertdialog] button, [role=dialog] button", "Excluir");
  }
}
const comLimpeza = (rota, marca, faz) => async (t) => { await limpar(t, rota, marca); try { await faz(t, marca); } finally { await limpar(t, rota, marca); } };
/** Nova …, com o nome: abre em gaveta, grava e aparece na lista com Editar e Excluir */
async function criar(t, rota, botao, campos) {
  await t.ir(rota); await t.clicar("main button", botao);
  t.igual(await abriu(t), botao, "o botão do topo abre");
  for (const [rotulo, v] of campos) await campo(t, rotulo).fill(v);
  await t.clicar("[role=dialog] button", "Salvar");
  await linha(t, campos[0][1]).waitFor().catch(() => t.certo(false, `${campos[0][1]} foi gravado e não aparece na lista`));
  t.ordem(await linha(t, campos[0][1]).locator("button").allInnerTexts(), ["Editar", "Excluir"], "botões da linha");
}
const lista = (id, nome, rota, linhas, botao, daSemente) => ({ id, nome, rota, linhas, retrato: {
  menus: [["Ações da linha", "main tbody button[aria-label^='Ações de'], main tbody button[aria-label^='Mais']"]],
  cliques: [[botao, "main button", botao], ["Editar", `main tbody button[aria-label='Editar ${daSemente}']`], ["Linha", "main tbody tr td:nth-child(2)", daSemente]],
  celular: { menus: [["Ações do cartão", "main [data-cartao] button[aria-label^='Ações'], main [data-cartao] button[aria-label^='Mais'], main li button[aria-label^='Ações']"]], cliques: [[botao, "main button", /Nov[ao]/]] },
} });

export default semLembranca([{
  id: "kit-de-produtos", nome: "Kit de produtos", rota: KITS,
  retrato: {
    menus: [["Outros jeitos de novo produto", "main [aria-label='Outros jeitos de novo produto']"], ["Ações da linha", "main tbody button", "Ações"]],
    cliques: [["Editar", `main tbody button[aria-label='Editar ${KIT}']`], ["Linha", "main tbody tr td:nth-child(2)", KIT]],
    celular: { menus: [["Ações do cartão", "main [data-cartao] button[aria-label^='Ações de']"]], cliques: [] },
  },
  linhas: {
    536: { confere: "O kit fica na lista de Produtos, com o formato Kit", faz: async (t) => {
      await t.ir(PRODUTOS); await pesquisar(t, KIT);
      t.igual([await t.quantos("main tbody tr", KIT), await coluna(t, "Formato")], [1, ["Kit de produtos"]], "o kit em Produtos");
    } },
    537: { confere: "O nome é Kit de produtos", faz: async (t) => {
      await novoKit(t);
      t.igual(await t.texto("[role=dialog] [data-escolher-formato=KIT] > span"), "Kit de produtos", "formato");
      await t.semTexto(/Kit de material/i, "[role=dialog]");
    } },
    538: { confere: "Valor de venda somado dos itens e editável", faz: async (t) => {
      await editar(t, KITS, KIT);
      const venda = campo(t, "Valor de venda (R$)");
      t.igual([await t.texto("[role=dialog] [data-soma-kit] dd"), reais(await venda.inputValue())], ["R$ 107,80", 107.8], "soma dos itens e Valor de venda");
      await dentro(t, "[data-quantidade-item]").nth(1).fill("2"); await t.pg.waitForTimeout(300);
      const soma = (await t.texto("[role=dialog] [data-soma-kit] dd")).replace("R$ ", "");
      t.certo(soma !== "107,80", "a soma não muda com a quantidade");
      t.igual(await venda.inputValue(), soma, "Valor de venda depois de mudar a quantidade");
      await venda.fill("150,00"); await dentro(t, "[data-quantidade-item]").nth(1).fill("3"); await t.pg.waitForTimeout(300);
      t.igual(await venda.inputValue(), "150,00", "Valor de venda digitado, depois de mudar outro item");
    } },
    539: { confere: "Valor unitário e valor total no kit em cada item", faz: async (t) => {
      await editar(t, KITS, KIT);
      t.igual([await dentro(t, "[data-item-kit]").count(), await dentro(t, "[data-valor-item]").count(), await dentro(t, "[data-total-item]").count()], [3, 3, 3], "itens, valores unitários e valores totais");
      const item = await t.texto("[role=dialog] [data-item-kit]");
      t.certo(/Valor unitário \(R\$\)/.test(item) && /Valor total/.test(item), `o item mostra ${item}`);
      await dentro(t, "[data-valor-item]").first().fill("10,00"); await t.pg.waitForTimeout(300);
      t.igual(await t.texto("[role=dialog] [data-total-item]"), "R$ 20,00", "valor total de 2 a 10,00");
    } },
    540: { confere: "Código (SKU), EAN, unidade, centro de custo e fotos", faz: async (t) => {
      await novoKit(t);
      await temCampos(t, ["Código (SKU)", "Código EAN", "Unidade", "Centro de custo"]);
      t.certo(await t.ha("[role=dialog] [data-secao-formulario='Fotos']"), "falta a seção Fotos");
    } },
    541: { confere: "Tela cheia", faz: async (t) => { await novoKit(t); await cheia(t, "Novo kit"); await editar(t, KITS, KIT); await cheia(t, "Editar kit"); } },
    542: { confere: "Ver situação do estoque com o saldo dos itens e quantos kits dá para montar", faz: async (t) => {
      const acoes = await t.menu(linha(t, KIT).locator("button"), "Ações");
      t.certo(acoes.includes("Ver situação do estoque"), `Ações tem ${acoes.join(", ")}`);
      await t.clicar("[role=menuitem]", "Ver situação do estoque"); await abriu(t); await dentro(t, "[data-kits-possiveis]").first().waitFor();
      t.igual(await t.colunas("[data-situacao-kit] table"), ["Produto", "Por kit", "Saldo", "Kits"], "colunas");
      const itens = await t.pg.locator("[data-situacao-kit] tbody tr").evaluateAll((l) => l.map((r) => [...r.cells].map((c) => Number(c.innerText.replace(/[^\d,-]/g, "").replace(",", ".")))));
      t.igual(itens.map((i) => i[3]), itens.map((i) => Math.floor(i[2] / i[1])), "kits por item, pelo saldo");
      t.igual(Number(await t.texto("[data-kits-possiveis]")), Math.min(...itens.map((i) => i[3])), "quantidade potencial de kits");
    } },
    543: { confere: "O botão de gravar é Salvar", faz: async (t) => {
      await novoKit(t);
      const b = await t.textos("[role=dialog] button");
      t.certo(b.includes("Salvar") && !b.includes("Criar"), `os botões do kit novo são ${b.slice(-6).join(", ")}`);
    } },
  },
}, {
  id: "servicos", nome: "Serviços", rota: SERVICOS,
  retrato: {
    menus: [["Mais opções", "main button", "Mais opções"], ["Ações da linha", "main tbody button", "Ações"]],
    cliques: [["Novo serviço", "main button", "Novo serviço"], ["Editar", `main tbody button[aria-label='Editar ${S1}']`], ["Linha", "main tbody tr td:nth-child(2)", S1]],
    volta: { antes: (t) => pesquisar(t, "duto"), abrir: (t) => t.clicar("main tbody tr td:nth-child(2)") },
    celular: { menus: [["Ações do cartão", "main [data-cartao] button[aria-label^='Ações de']"]], cliques: [["Novo serviço", "main button", /Nov[ao]/]], volta: undefined },
  },
  linhas: {
    544: { confere: "Serviços no menu lateral (grupo Comercial)", faz: async (t) => {
      await t.ir("/estoque"); await peloMenu(t, "Comercial", "Serviços");
      t.igual([await titulo(t), t.rota()], ["Serviços", SERVICOS], "tela aberta pelo menu");
    } },
    545: { confere: "Novo serviço e Ações em lote à vista; Exportar em Mais opções", decisao: "Exportar fica em Mais opções, como em Produtos (PR #1577)", faz: async (t) => {
      const b = await t.textos("main button");
      t.certo(b.includes("Novo serviço") && b.some((x) => x.startsWith("Ações em lote")), `à vista há ${b.slice(0, 8).join(", ")}`);
      t.certo((await t.menu("main button", "Mais opções")).includes("Exportar"), "Exportar não está em Mais opções");
    } },
    546: { confere: "Nome do serviço, Código, Tipo, Status, Valor de custo e Valor de venda", faz: async (t) => {
      const c = await t.colunas();
      for (const n of ["Nome do serviço", "Código", "Tipo", "Status", "Valor de custo (R$)", "Valor de venda (R$)"]) t.certo(c.includes(n), `falta a coluna ${n}; a tabela tem ${c.join(", ")}`);
      t.ordem(c, ["Nome do serviço", "Código", "Tipo", "Valor de custo (R$)", "Valor de venda (R$)"], "colunas");
      await pesquisar(t, S1);
      t.igual([await coluna(t, "Código"), await coluna(t, "Valor de custo"), await coluna(t, "Valor de venda"), await coluna(t, "Status")], [["CNF-S1"], ["90,00"], ["240,00"], ["Ativo"]], "o serviço da semente");
    } },
    547: { confere: "Cadastro em tela cheia", faz: async (t) => { await novoServico(t); await cheia(t, "Novo serviço"); await editar(t, SERVICOS, S1); await cheia(t, "Editar serviço"); } },
    548: { confere: "Tipo: Prestado, Tomado ou Prestado e tomado, mostrado na lista", faz: async (t) => {
      const na = {}; for (const s of [S1, S2, S3]) { await pesquisar(t, s); na[s] = (await coluna(t, "Tipo"))[0]; }
      t.igual(na, { [S1]: "Prestado e tomado", [S2]: "Tomado", [S3]: "Prestado" }, "Tipo na lista");
      await novoServico(t);
      t.igual(await opcoes(campo(t, "Tipo")), ["Prestado", "Tomado", "Prestado e tomado"], "Tipo no cadastro");
    } },
    549: { confere: "Interruptor Serviço ativo no formulário, que inativa e reativa ao salvar", faz: async (t) => {
      const mudar = async (rota) => { await editar(t, rota, S3); await t.clicar("[role=dialog] [data-situacao-no-formulario] [role=switch], [role=dialog] [data-situacao-no-formulario] label"); await t.clicar(dentro(t, "button", /^\s*Salvar\s*$/)); await t.pronta(600); };
      const esta = async (aba) => { await t.ir(SERVICOS); await t.clicar("main button, main [role=tab]", aba); await pesquisar(t, S3); return t.ha("main tbody tr", S3); };
      if (await esta("Inativos")) await mudar(t.rota());
      await editar(t, SERVICOS, S3); await t.temTexto("Serviço ativo", "[role=dialog] [data-situacao-no-formulario]");
      await mudar(SERVICOS);
      try { t.certo(await esta("Inativos"), "desligar Serviço ativo e salvar não inativou"); }
      finally { if (await esta("Inativos")) await mudar(t.rota()); }
      t.certo(await esta("Ativos"), "ligar Serviço ativo e salvar não reativou");
    } },
    550: { confere: "Campo Centro de custo", faz: async (t) => {
      await editar(t, SERVICOS, S1); await temCampos(t, ["Centro de custo"]);
      t.certo(await t.ha("[role=dialog] button", "Oficina e estoque"), "o centro de custo gravado não aparece no campo");
    } },
    551: { confere: "Valor de custo no cadastro e na lista", faz: async (t) => {
      await pesquisar(t, S3); t.igual(await coluna(t, "Valor de custo"), ["130,00"], "Valor de custo na lista");
      await editar(t, SERVICOS, S3); t.igual(reais(await campo(t, "Valor de custo (R$)").inputValue()), 130, "Valor de custo no cadastro");
    } },
    552: { confere: "O preço se chama Valor de venda", faz: async (t) => {
      await editar(t, SERVICOS, S3); t.igual(reais(await campo(t, "Valor de venda (R$)").inputValue()), 390, "Valor de venda no cadastro");
      await t.semTexto(/Valor padrão/, "[role=dialog]");
    } },
    553: { confere: "Bloco Impostos municipais com Nova cidade, ISS retido, responsável, ISS e INSS, já no serviço novo", faz: async (t) => {
      await editar(t, SERVICOS, S1);
      await t.temTexto(/Anápolis\/GO.*ISS 3%.*retido.*INSS/, "[role=dialog] [data-servico-municipios]");
      const bloco = await t.texto("[role=dialog] [data-secao-formulario*='iscais']"), botao = await t.texto("[role=dialog] [data-incluir-cidade-servico]");
      await t.clicar("[role=dialog] [data-editar-cidade-servico]");
      const form = await t.texto("[role=dialog] [data-form-cidade-servico]");
      for (const c of ["Cidade", "Alíquota ISS (%)", "Responsável pelo ISS", "Tomador (ISS retido)", "Reter INSS"]) t.certo(form.includes(c), `a cidade não tem ${c}`);
      await novoServico(t);
      t.certo(/impostos municipais/i.test(bloco), "o bloco não se chama Impostos municipais"); t.igual(botao, "Nova cidade", "botão");
      t.certo(await t.ha("[role=dialog] [data-incluir-cidade-servico]", "Nova cidade"), "no serviço novo, a cidade só entra depois de salvar");
    } },
    554: { confere: "Replicar impostos leva a configuração, com as cidades, para outro serviço", faz: async (t) => {
      const semCidade = async () => { await editar(t, SERVICOS, S3); while (await t.ha("[role=dialog] [data-tirar-cidade-servico]")) {
        await t.clicar("[role=dialog] [data-tirar-cidade-servico]");
        await t.clicar("[role=dialog] button, [role=alertdialog] button", "Remover do serviço");
        await t.pronta(500);
      } };
      await semCidade(); await t.ir(SERVICOS); await pesquisar(t, S1);
      await t.menu(linha(t, S1).locator("button"), "Ações"); await t.clicar("[role=menuitem]", "Replicar impostos");
      t.igual(await abriu(t), "Replicar impostos", "a ação abre");
      await t.clicar(dentro(t, "[data-destino]", S3).locator("input")); await t.clicar("[role=dialog] [data-confirmar-replicar]"); await t.pronta(600);
      try {
        await editar(t, SERVICOS, S3);
        await t.temTexto(/Anápolis\/GO.*ISS 3%/, "[role=dialog] [data-servico-municipios]"); await t.temTexto(/14\.01/, "[role=dialog]");
      } finally { await semCidade(); }
    } },
  },
}, lista("categorias-de-produto", "Categorias de produto", "/estoque/categorias-produto", {
  568: { confere: "Categorias de produto no menu Estoque", faz: async (t) => {
    await t.ir("/servicos"); await peloMenu(t, "Estoque", "Categorias de produto");
    t.igual([await titulo(t), t.rota()], ["Categorias de produto", "/estoque/categorias-produto"], "tela aberta pelo menu");
  } },
  569: { confere: "Editar e Excluir com o nome à vista em cada linha", faz: async (t) => {
    await linha(t, "Filtros e dutos").waitFor(); const n = await t.quantos("main tbody tr");
    t.igual([await t.quantos("main tbody button", "Editar"), await t.quantos("main tbody button", "Excluir")], [n, n], "botões Editar e Excluir");
    await t.clicar(linha(t, "Filtros e dutos").locator("button"), "Editar");
    t.igual(await abriu(t), "Editar Filtros e dutos", "Editar abre");
  } },
}, "Nova categoria de produto", "Filtros e dutos"), lista("marcas", "Marcas", "/estoque/marcas", {
  570: { confere: "Marcas com Nova marca, Editar e Excluir, usada no produto", faz: comLimpeza("/estoque/marcas", "Robô 570", async (t, nome) => {
    await criar(t, "/estoque/marcas", "Nova marca", [["Nome", nome]]);
    await t.ir(PRODUTOS); await t.clicar("main button", "Novo produto"); t.igual(await abriu(t), "Novo produto", "o botão abre");
    await temCampos(t, ["Marca"]);
    await t.clicar(t.pg.locator("[role=dialog] label").filter({ hasText: /^\s*Marca\s*$/ }).locator("xpath=..").locator("button"));
    await t.pg.waitForTimeout(400);
    t.certo(await t.ha("[role=option]", nome), `a marca criada não aparece no campo Marca do produto; há ${(await t.textos("[role=option]")).join(", ")}`);
  }) },
}, "Nova marca", "Frigotec"), lista("unidades-de-medida", "Unidades de medida", "/estoque/unidades", {
  571: { confere: "Unidades de medida no menu Estoque, usadas no produto", faz: comLimpeza("/estoque/unidades", "Robô 571", async (t, nome) => {
    await t.ir("/servicos"); await peloMenu(t, "Estoque", "Unidades de medida"); t.igual(await titulo(t), "Unidades de medida", "título");
    await criar(t, "/estoque/unidades", "Nova unidade de medida", [["Nome", nome], ["Sigla", "rb5"]]);
    await t.ir(PRODUTOS); await t.clicar("main button", "Novo produto"); t.igual(await abriu(t), "Novo produto", "o botão abre");
    const o = await opcoes(campo(t, "Unidade"));
    t.certo(o.some((x) => x.includes(nome)), `a unidade criada não aparece no campo Unidade do produto; há ${o.join(", ")}`);
  }) },
}, "Nova unidade de medida", "Barra"), lista("locais-de-estoque", "Locais de estoque", "/estoque/locais", {
  572: { confere: "Nome do local, Descrição, Situação e o local padrão; Novo local de estoque em gaveta", faz: async (t) => {
    await linha(t, "Almoxarifado").waitFor();
    const c = semCaixa(await t.colunas());
    for (const n of ["nome do local", "descrição", "situação", "padrão"]) t.certo(c.includes(n), `falta a coluna ${n}; a tabela tem ${c.join(", ")}`);
    t.certo(/Sim/.test(await linha(t, "Almoxarifado").innerText()), "o Almoxarifado não aparece como padrão");
    await t.clicar("main button", "Novo local de estoque"); t.igual(await abriu(t), "Novo local de estoque", "o botão abre");
    await temCampos(t, ["Nome do local", "Descrição"]);
    const j = await t.caixa("[role=dialog]");
    t.certo(j.x > 400 && Math.round(j.x + j.width) >= 1438, `abre em ${Math.round(j.x)}, com ${Math.round(j.width)} de largura, não em gaveta à direita`);
  } },
}, "Novo local de estoque", "Depósito 2")]);
