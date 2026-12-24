// DRE Gerencial, Visão de caixa, os dois por centro de custo e a configuração das linhas (124 a 142, 727 e 728).
import { ANO, centavos, escolher, exportar, noCelular, painel, tabela } from "./relatorios-comum.mjs";

const DRE = `/financeiro/relatorios/dre?ano=${ANO}`, VISAO = `/financeiro/relatorios/visao-de-caixa?ano=${ANO}`;
const CONFIG = "/financeiro/relatorios/dre/configurar", CONFIG_VISAO = "/financeiro/relatorios/visao-de-caixa/configurar";
const TAB = "[data-tabela-dre]";
const linha = async (t, comeco) => (await tabela(t, TAB)).linhas.find((l) => l[0].startsWith(comeco));
const nomes = async (t) => (await tabela(t, TAB)).linhas.map((l) => l[0]);
const meses = async (t) => (await tabela(t, TAB)).colunas.slice(1);
/** Escolhe num campo da barra e espera a tabela nova */
const escolha = async (t, campo, valor) => { await t.achar(`[data-escolha="${campo}"] select, select[data-escolha="${campo}"]`).first().selectOption(valor); await t.pg.waitForURL((u) => u.search.includes(valor)); await t.pronta(); };

/** O menu de uma linha da configuração, e o item */
const naLinha = async (t, nome, item) => { await t.clicar(`[data-item-dre]:has(button[aria-label="Ações de ${nome}"]) button[aria-label="Ações de ${nome}"]`); await t.clicar("[role=menuitem]", item); };
const nomear = async (t, nome) => { await t.pg.fill("[data-nome-linha]", nome); await t.clicar("[data-form-nome] button[type=submit]"); };
const itens = (t) => t.pg.locator("[data-item-dre]").evaluateAll((l) => l.map((e) => e.querySelector("span").parentElement.innerText.replace(/\s+/g, " ").trim()));
async function salvarConfig(t) { await t.clicar("[data-salvar-configuracao]"); await t.pg.waitForURL((u) => !u.pathname.endsWith("/configurar"), { timeout: 15_000 }); await t.pronta(); }
async function restaurar(t, rota) { await t.ir(rota); await t.clicar("[data-restaurar-padrao]"); await salvarConfig(t); }
/** Arrasta com o mouse, em passos, como a pessoa */
async function arrastar(t, de, para) {
  await t.pg.locator(para).scrollIntoViewIfNeeded(); await t.pg.locator(de).scrollIntoViewIfNeeded();
  const a = await t.pg.locator(de).boundingBox(), b = await t.pg.locator(para).boundingBox();
  await t.pg.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await t.pg.mouse.down();
  await t.pg.mouse.move(a.x + 30, a.y - 12, { steps: 4 }); await t.pg.mouse.move(b.x + b.width / 3, b.y + 14, { steps: 12 });
  await t.pg.waitForTimeout(250); await t.pg.mouse.up(); await t.pg.waitForTimeout(400);
}
/** Acha a categoria na lista da direita e devolve o lugar dela */
async function lugar(t, nome) { await t.pg.fill("[data-pesquisar-categoria]", nome); await t.pg.waitForTimeout(200); return t.texto(`[data-categoria-config="${nome}"] [data-lugar-categoria]`); }

export default [{
  id: "dre", nome: "DRE Gerencial e Visão de caixa", rota: DRE,
  retrato: {
    menus: [["Exportar", "[data-exportar-relatorio]"]],
    cliques: [["Categoria superior", "main button[data-chip]", "Categoria superior"], ["Engrenagem DRE", "[data-titulo-coluna=linhas] button"], ["Um valor", "[data-abrir-valor]"], ["Recolher tudo", "[data-expandir-tudo]"], ["Configurar", "[data-configurar-relatorio]"]],
    volta: { abrir: async (t) => { await t.clicar("[data-abrir-valor]"); await t.clicar("[data-abrir-lancamento]"); } },
    celular: noCelular(["Categoria superior", "main button[data-chip]", "Categoria superior"]),
  },
  linhas: {
    124: { confere: "O relatório se chama DRE Gerencial no catálogo e no título", rota: "/financeiro/relatorios", faz: async (t) => {
      await t.clicar('[data-abrir-grupo="dre"]'); await t.clicar("main a", "DRE Gerencial"); await t.pg.waitForURL(/relatorios\/dre/); await t.pronta();
      t.certo(/^DRE Gerencial/.test(await t.texto("main h1")), `o título é ${await t.texto("main h1")}`);
    } },
    125: { confere: "Setas de ano em volta do ano; a troca recarrega sozinha", faz: async (t) => {
      const [a, r, s] = [await t.caixa("[data-periodo-anterior]"), await t.caixa("[data-periodo-anterior] + *"), await t.caixa("[data-periodo-seguinte]")];
      t.certo(a.x < r.x && r.x < s.x, "as setas não estão em volta do ano");
      await t.clicar("[data-periodo-anterior]"); await t.pg.waitForURL((u) => u.search.includes(`${ANO - 1}`)); await t.pronta();
      t.igual((await meses(t)).at(-1), `Total ${ANO - 1}`, "total depois da seta");
      await t.clicar("[data-periodo-seguinte]"); await t.pg.waitForURL((u) => !u.search.includes(`${ANO - 1}`)); await t.pronta();
      t.igual((await meses(t)).at(-1), `Total ${ANO}`, "total depois de voltar");
    } },
    126: { confere: "Filtrar período por abre em Competência e troca para Vencimento no mesmo relatório", faz: async (t) => {
      await t.temTexto(/Filtrar período por/);
      const campo = t.achar('select[data-escolha="por"], [data-escolha="por"] select').first();
      t.igual(await campo.inputValue(), "competencia", "abre em");
      const antes = (await linha(t, "01T")).join();
      await escolha(t, "por", "vencimento");
      t.certo(/^DRE Gerencial/.test(await t.texto("main h1")), "saiu da DRE");
      t.certo((await linha(t, "01T")).join() !== antes, "a troca para Vencimento não muda os valores");
    } },
    127: { confere: "Periodicidade Mensal, Bimestral, Trimestral, Semestral e Anual, com o mesmo total", faz: async (t) => {
      const campo = t.achar('select[data-escolha="periodicidade"], [data-escolha="periodicidade"] select').first();
      t.igual((await campo.locator("option").allInnerTexts()).map((s) => s.trim()), ["Mensal", "Bimestral", "Trimestral", "Semestral", "Anual"], "opções");
      const total = (await linha(t, "08T")).at(-1), n = (await meses(t)).length;
      for (const [v, max] of [["bimestral", 7], ["trimestral", 5], ["semestral", 3], ["anual", 2]]) {
        await escolha(t, "periodicidade", v);
        const c = await meses(t);
        t.certo(c.length <= max && c.length < n, `${v}: colunas ${c.join(", ")}`);
        t.igual((await linha(t, "08T")).at(-1), total, `total em ${v}`);
      }
    } },
    128: { confere: "Pílula Categoria superior com engrenagem: mostra só os grupos marcados", faz: async (t) => {
      t.certo(await t.ha("main button[data-chip]:has(svg)", "Categoria superior"), "sem a pílula com engrenagem");
      const texto = await escolher(t, "Categoria superior", ["Despesas da sede"]);
      t.certo(/Despesas da sede/.test(texto), `a pílula diz ${texto}`);
      const l = await nomes(t);
      t.certo(l.some((x) => x.includes("Despesas da sede")) && !l.some((x) => x.includes("Receitas com vendas")), `linhas: ${l.join("; ")}`);
    } },
    129: { confere: "Pílula Nome do cliente ou fornecedor, com lista e pesquisa", faz: async (t) => {
      const antes = (await linha(t, "03 "))?.at(-1);
      await escolher(t, "Nome do cliente ou fornecedor", ["Alfa Peças para Refrigeração"]);
      const l = await tabela(t, TAB);
      t.certo(l.linhas.some((x) => x[0] === "Compra de peças"), "o fornecedor escolhido não aparece no resultado");
      t.certo(centavos((await linha(t, "01T")).at(-1)) === 0 && (await linha(t, "03 ")).at(-1) !== antes, "o filtro não muda os valores");
    } },
    130: { confere: "Pílula Centro de custo aceita vários centros de uma vez", faz: async (t) => {
      const total = async () => centavos((await linha(t, "08T"))?.at(-1));
      const soma = [];
      for (const c of [["Obra Serra Azul"], ["Contratos Norte"], ["Obra Serra Azul", "Contratos Norte"]]) { await t.ir(DRE); const p = await escolher(t, "Centro de custo", c); t.certo(c.every((x) => p.includes(x)) || /2/.test(p), `a pílula diz ${p}`); soma.push(await total()); }
      t.certo(soma[0] && soma[1] && soma[2] === soma[0] + soma[1], `um ${soma[0]}, outro ${soma[1]}, os dois ${soma[2]} (centavos)`);
    } },
    131: { confere: "A tabela abre com linha, grupo e categoria à mostra", faz: async (t) => {
      t.ordem(await nomes(t), [/^01 /, /^01\.1 /, "Venda de serviços técnicos", /^01T /, /^02 /], "níveis abertos");
    } },
    132: { confere: "Um ícone só no canto do quadro recolhe e expande", faz: async (t) => {
      const todas = (await nomes(t)).length, b = "[data-expandir-tudo]";
      t.igual(await t.quantos(b), 1, "ícones"); t.certo((await t.caixa(b)).x > 1000, "o ícone não está no canto do quadro");
      await t.clicar(b); const poucas = await nomes(t);
      t.certo(poucas.length < todas && !poucas.some((x) => /^01\.1/.test(x)), "não recolhe"); await t.clicar(b);
      t.igual((await nomes(t)).length, todas, "linhas depois de expandir");
    } },
    133: { confere: "Exportar com Imprimir (PDF), planilha e CSV, com período e filtros, na DRE e na Visão de caixa", faz: async (t) => {
      for (const rota of [DRE, VISAO]) {
        await t.ir(rota); await escolher(t, "Centro de custo", ["Obra Serra Azul"]);
        const csv = await exportar(t);
        t.certo(csv.includes(String(ANO)) && csv.includes("Obra Serra Azul"), `o CSV não diz o período e os filtros: ${csv.slice(0, 200)}`);
      }
    } },
    134: { confere: "Clicar no valor abre os lançamentos que o formam, na DRE e na Visão de caixa", faz: async (t) => {
      for (const rota of [DRE, VISAO]) {
        await t.ir(rota);
        const v = t.achar(`${TAB} tr[data-categoria-dre="Venda de serviços técnicos"] [data-abrir-valor]`).first(), valor = (await v.innerText()).trim();
        await v.dblclick(); await t.achar("[data-lancamento-valor]").first().waitFor();
        t.igual(await t.texto("[data-total-valor]"), valor, "total da janela");
        const soma = (await t.pg.locator("[data-lancamento-valor] td:last-child > span:first-child").allInnerTexts()).reduce((s, x) => s + centavos(x), 0);
        t.igual(soma, centavos(valor), "soma dos lançamentos");
        const antes = t.rota(); await t.clicar("[data-abrir-lancamento]"); await t.pg.waitForURL((u) => u.pathname + u.search !== antes).catch(() => {}); t.certo(t.rota() !== antes, "o lançamento não abre");
      }
    } },
    135: { confere: "Só os meses com movimento e o total", faz: async (t) => {
      const { colunas, linhas } = await tabela(t, TAB);
      t.igual(colunas.at(-1), `Total ${ANO}`, "última coluna");
      t.certo(colunas.length > 3 && colunas.length < 14, `colunas: ${colunas.join(", ")}`);
      const vazia = colunas.slice(1, -1).find((_, i) => linhas.every((l) => !centavos(l[i + 1])));
      t.certo(!vazia, `${vazia} não tem movimento e aparece`);
    } },
    136: { confere: "Linhas 01 a 08, grupos 01.1, 01.2… e um total com T no fim de cada linha, do 01T ao 08T", faz: async (t) => {
      const l = await nomes(t);
      const esperado = Array.from({ length: 8 }, (_, i) => `0${i + 1}`).flatMap((n) => [new RegExp(`^${n} [^(+−-]`), new RegExp(`^${n}T `)]);
      t.ordem(l, esperado, "linhas");
      for (const n of ["01", "02", "04"]) t.certo(l.some((x) => x.startsWith(`${n}.1 `)), `falta o grupo ${n}.1`);
      t.certo(l.some((x) => x.startsWith("02.2 ")), "falta o grupo 02.2");
    } },
    137: { confere: "Engrenagem em DRE, Categoria e Mês de competência, com ordem e lista de valores", faz: async (t) => {
      t.igual(await t.textos("[data-titulo-coluna]"), ["DRE", "Categoria", "Mês de competência"], "títulos");
      for (const k of ["linhas", "categorias", "meses"]) {
        await t.clicar(`[data-titulo-coluna=${k}] button`);
        t.certo(await t.quantos(`${painel} [data-ordem]`) === 2, `${k}: a lista não tem as duas ordens`);
        t.certo(await t.quantos(`${painel} [data-opcao]`) > 2, `${k}: sem lista de valores`);
        await t.clicar(`${painel} [data-cancelar-chip]`);
      }
      const m = await meses(t);
      await t.clicar("[data-titulo-coluna=meses] button"); await t.clicar(`${painel} [data-ordem=za]`); await t.clicar(`${painel} [data-aplicar-chip]`);
      await t.pg.waitForURL(/za/); await t.pronta();
      t.igual((await meses(t)).slice(0, -1), m.slice(0, -1).reverse(), "meses do mais novo ao mais antigo");
      await t.clicar("[data-titulo-coluna=linhas] button"); await t.clicar(`${painel} [data-ordem=za]`); await t.clicar(`${painel} [data-aplicar-chip]`); await t.pronta(600);
      t.certo(/^08/.test((await nomes(t))[0]), `a primeira linha é ${(await nomes(t))[0]}`);
      await t.ir(DRE); await t.clicar("[data-titulo-coluna=categorias] button"); await t.achar(`${painel} label`, "Energia elétrica").first().locator("input").uncheck(); await t.clicar(`${painel} [data-aplicar-chip]`); await t.pronta(600);
      t.certo(!(await nomes(t)).includes("Energia elétrica"), "a categoria desmarcada continua na tabela");
    } },
    138: { confere: "Configurar DRE numa tela só: linhas de um lado, categorias do outro, com arrastar; abre pela engrenagem do grupo", rota: "/financeiro/relatorios", faz: async (t) => {
      await t.clicar("[data-configurar-grupo=dre]"); await t.pg.waitForURL(/dre\/configurar/); await t.pronta();
      const [l, c] = [await t.caixa("[data-lado-linhas]"), await t.caixa("[data-lado-categorias]")];
      t.certo(l.x + l.width <= c.x && Math.abs(l.y - c.y) < 10, "as linhas e as categorias não estão lado a lado");
      t.certo(/04 Despesas/.test(await lugar(t, "Energia elétrica")), `lugar de Energia elétrica: ${await lugar(t, "Energia elétrica")}`);
      await arrastar(t, '[data-categoria-config="Energia elétrica"] [data-arrastar-categoria]', "[data-item-dre] >> nth=0");
      t.certo(/^01 /.test(await lugar(t, "Energia elétrica")), `arrastada para a linha 01, ficou em ${await lugar(t, "Energia elétrica")}`);
    } },
    139: { confere: "A empresa cria, renomeia, move e exclui linha, grupo e total, e a DRE muda", rota: CONFIG, faz: async (t) => {
      try {
        await t.clicar("[data-nova-linha]"); await nomear(t, "Linha em teste");
        await t.clicar("[data-novo-total]"); await nomear(t, "Total em teste");
        await naLinha(t, "Linha em teste", "Renomear"); await nomear(t, "Custos em teste");
        await naLinha(t, "Custos em teste", "Novo grupo"); await nomear(t, "Grupo em teste");
        const onde = async () => (await itens(t)).findIndex((x) => x.includes("Custos em teste")), antes = await onde();
        await naLinha(t, "Custos em teste", "Mover para cima"); t.igual(await onde(), antes - 1, "posição depois de subir");
        await lugar(t, "Energia elétrica");
        await arrastar(t, '[data-categoria-config="Energia elétrica"] [data-arrastar-categoria]', '[data-grupo-proprio="Grupo em teste"]');
        t.certo(/Grupo em teste/.test(await lugar(t, "Energia elétrica")), "a categoria não entra no grupo criado");
        await salvarConfig(t); await t.ir(DRE);
        let l = await nomes(t);
        for (const n of ["Custos em teste", "Grupo em teste", "Total em teste"]) t.certo(l.some((x) => x.includes(n)), `${n} não aparece na DRE`);
        await t.ir(CONFIG); await naLinha(t, "Custos em teste", "Excluir"); if (await t.janela()) await t.clicar("[role=alertdialog] button, [role=dialog] button", /^Excluir$/);
        await naLinha(t, "Total em teste", "Excluir"); await salvarConfig(t); await t.ir(DRE); l = await nomes(t);
        t.certo(!l.some((x) => x.includes("em teste")), `continua na DRE: ${l.filter((x) => x.includes("em teste")).join(", ")}`);
      } finally { await restaurar(t, CONFIG); }
    } },
    140: { confere: "A Visão de caixa tem configuração própria, que não muda a DRE", rota: CONFIG_VISAO, faz: async (t) => {
      await t.temTexto(/Configurar Visão de caixa/, "body");
      try {
        await t.clicar("[data-nova-linha]"); await nomear(t, "Só no caixa");
        await lugar(t, "Energia elétrica"); await arrastar(t, '[data-categoria-config="Energia elétrica"] [data-arrastar-categoria]', '[data-item-dre]:has-text("Só no caixa")');
        await salvarConfig(t);
        await t.ir(VISAO); t.certo((await nomes(t)).some((x) => x.includes("Só no caixa")), "a linha nova não aparece na Visão de caixa");
        await t.ir(DRE); t.certo(!(await nomes(t)).some((x) => x.includes("Só no caixa")), "a linha da Visão de caixa aparece na DRE");
      } finally { await restaurar(t, CONFIG_VISAO); }
    } },
    141: { confere: "Visão de caixa por centro de custo no catálogo, com um centro por coluna", rota: "/financeiro/relatorios", faz: async (t) => {
      await t.clicar('[data-abrir-grupo="visao-caixa"]'); await t.clicar("main a", "Visão de caixa por centro de custo"); await t.pg.waitForURL(/regime=caixa/); await t.pronta();
      await t.ir(`${new URL(t.pg.url()).pathname}?regime=caixa&periodo=ano&ref=${ANO}-06-01`);
      t.certo((await t.texto("main h1")).startsWith("Visão de caixa por centro de custo"), "outro título");
      const { colunas } = await tabela(t, "main table:has([data-valor-dre])");
      for (const c of ["Obra Serra Azul", "Contratos Norte", "Total"]) t.certo(colunas.some((x) => x.includes(c)), `falta a coluna ${c}: ${colunas.join(", ")}`);
    } },
    142: { confere: "DRE por centro de custo com as pílulas Categoria superior, Centro de custo e Cliente ou fornecedor", rota: "/financeiro/relatorios/dre-centro-custo", faz: async (t) => {
      t.ordem((await t.textos("main button[data-chip]")).map((s) => s.replace(/ Todos$/, "")).sort(), [/^Categoria superior/, /^Centro de custo/, /cliente ou fornecedor/i].sort(), "pílulas");
      await escolher(t, "Centro de custo", ["Obra Serra Azul"]);
      const { colunas } = await tabela(t, "main table:has([data-valor-dre])");
      t.certo(colunas.some((x) => x.includes("Obra Serra Azul")) && !colunas.some((x) => x.includes("Contratos Norte")), `colunas: ${colunas.join(", ")}`);
    } },
    727: { confere: "O caminho do alto diz DRE Gerencial, como o título", faz: async (t) => {
      const c = await t.texto("header nav, nav[aria-label*=aminho], header");
      t.certo(/DRE Gerencial/.test(c), `o caminho diz ${c.slice(0, 80)}`);
    } },
    728: { confere: "A etiqueta da Visão de caixa diz Visão de caixa", rota: VISAO, faz: async (t) => {
      t.igual(await t.texto("[data-grupo-relatorio]"), "Visão de caixa", "etiqueta");
    } },
  },
}];
