// Relatórios de vendas, compras, estoque e pessoal (168 a 179, 730, 731 e 734). Os valores são os da semente: serviço de
// 1.000,00 com 100,00 de desconto só nos serviços, e duas bombas por 500,00 sem desconto.
import { ANO, centavos, noCelular, tabela } from "./relatorios-comum.mjs";

const R = "/financeiro/relatorios", NO_ANO = `periodo=ano&ref=${ANO}-06-01`, consulta = (m) => `${R}/consulta?modelo=${m}&${NO_ANO}`;
const SERVICO = "Limpeza química de serpentina", BOMBA = "Bomba de dreno compacta";
/** Abre pelo catálogo, no grupo certo, e devolve o endereço */
async function peloCatalogo(t, grupo, nome) {
  await t.ir(R); const g = `[data-abrir-grupo="${grupo}"]`; if (await t.ha(`${g}[aria-expanded=false]`)) await t.clicar(g);
  const a = t.pg.locator(`[data-grupo-relatorios="${grupo}"] [data-relatorio] a`).filter({ hasText: new RegExp(`^\\s*${nome.replace(/[()]/g, "\\$&")}\\s*$`) }).first();
  t.certo(await a.count(), `${nome} não está no grupo ${grupo} do catálogo`); await a.click(); await t.pg.waitForURL((u) => u.pathname !== R); await t.pronta();
  t.certo((await t.texto("main h1")).startsWith(nome), `${nome} abre ${await t.texto("main h1")}`);
}
/** A linha que tem todos os textos, como { coluna: valor } */
async function registro(t, ...textos) { const { colunas, linhas } = await tabela(t); const l = linhas.find((x) => textos.every((s) => x.join(" | ").includes(s))); t.certo(l, `nenhuma linha com ${textos.join(", ")}`); return Object.fromEntries(colunas.map((c, i) => [c, l[i]])); }
const temColunas = async (t, lista) => { const c = (await tabela(t)).colunas; const f = lista.filter((x) => !c.some((y) => (x instanceof RegExp ? x.test(y) : y === x))); t.certo(!f.length, `faltam as colunas ${f.join(", ")}; a tela tem ${c.join(", ")}`); return c; };
/** Abre a linha do grupo; a que continua aberta depois de trocar o agrupamento fica como está */
const abrir = async (t, nome) => { if (!(await t.ha("main table [data-abrir-linha][aria-expanded=true]", nome))) await t.clicar("main table [data-abrir-linha]", nome); };
const pelosValores = (r) => [r["Valor bruto"], r.Desconto, r["Valor líquido"]];

export default [{
  id: "relatorios-vendas", nome: "Relatórios de vendas", rota: `${R}/vendas-relacao?${NO_ANO}`,
  retrato: {
    menus: [["Exportar", "[data-exportar-relatorio]"]], cliques: [["Acessar outro relatório", "[data-acessar-outro]"]],
    volta: { abrir: async (t) => { await t.clicar("[data-voltar-relatorios]"); } },
    celular: noCelular(),
  },
  linhas: {
    168: { confere: "Relação de vendas: uma linha por venda, com nota, cliente, valores, vendedor e negociação", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Relação de vendas"); await t.ir(`${R}/vendas-relacao?${NO_ANO}`);
      await temColunas(t, ["Cliente", "Data", "Nota fiscal", "Negociação", "Vendedor", "Valor bruto", "Desconto", "Valor líquido"]);
      await t.pg.locator("main select", { has: t.pg.locator("option", { hasText: "100" }) }).last().selectOption("100"); await t.pronta(300);
      const r = await registro(t, "88001"); t.igual([r.Vendedor, ...pelosValores(r)], ["Marina Duarte", "1.500,00", "100,00", "1.400,00"], "venda da nota 88001"); t.certo(/Edifício Atrium Office/.test(r.Cliente) && r["Negociação"], "sem cliente ou negociação");
    } },
    169: { confere: "Relação detalhada de serviços prestados com nota e situação, data, cliente, serviço, bruto, desconto, líquido, cidade e vendedor", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Relação detalhada de serviços prestados"); await t.ir(consulta("servicos-detalhe"));
      const c = await temColunas(t, [/^Venda|^Origem|^Descrição/, /^Nota/, /^Situação/, "Data", "Cliente", /Serviço/, "Valor bruto", "Desconto", "Valor líquido", "Cidade", "Vendedor"]);
      const r = await registro(t, SERVICO, "88001"); t.igual(r.Vendedor, "Marina Duarte", "vendedor"); t.certo(/\/[A-Z]{2}|Goiânia/.test(r.Cidade), `cidade: ${r.Cidade} (${c.length} colunas)`);
    } },
    170: { confere: "Relação detalhada de produtos vendidos com quantidade, unitário, bruto, desconto e líquido", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Relação detalhada de produtos vendidos"); await t.ir(consulta("produtos-detalhe"));
      await temColunas(t, [/^Venda|^Origem|^Descrição/, /^Nota/, "Data", "Cliente", /Produto|produto/, "Quantidade", /^Valor unitário/, "Valor bruto", "Desconto", "Valor líquido"]);
      const r = await registro(t, BOMBA, "88001"); t.certo(/^2\b/.test(r.Quantidade) && /250,00/.test(r["Valor unitário"]), `quantidade ${r.Quantidade}, unitário ${r["Valor unitário"]}`);
    } },
    171: { confere: "Custo da mercadoria vendida por item: quantidade, custo médio, unitário médio, custo total e bruto", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Custo da mercadoria vendida (CMV)"); await t.ir(consulta("cmv"));
      const c = await temColunas(t, ["Quantidade", /^Custo médio/, /^Valor unitário/, /^Custo total/, "Valor bruto"]);
      const r = await registro(t, BOMBA), custo = centavos(r[c.find((x) => /^Custo médio/.test(x))]);
      t.certo(/^4\b/.test(r.Quantidade) && r["Valor bruto"] === "1.000,00" && custo > 0 && centavos(r[c.find((x) => /^Custo total/.test(x))]) === custo * 4, `${Object.values(r).join(" | ")}`);
    } },
    172: { confere: "Total de vendas por mês, com as vendas somadas em cada mês", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Total de vendas por mês"); await t.ir(consulta("vendas-mes"));
      const r = await registro(t, `mar/${ANO}`); t.igual(r["Valor líquido"], "2.530,00", `mar/${ANO}`); t.certo((await tabela(t)).linhas.length > 4 && await t.ha("main svg[role=img]"), "sem os meses ou sem o gráfico");
    } },
    173: { confere: "Situação financeira por cliente e serviço", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Situação financeira por cliente e serviço"); await t.ir(consulta("cliente-servico")); await temColunas(t, [/Cliente/, "Baixado", "A vencer", "Vencido"]);
      await abrir(t, "Hotel Ipê Real"); const r = await registro(t, SERVICO); t.igual(r.Baixado, "900,00", `${SERVICO} do Hotel Ipê Real, baixado`);
    } },
    174: { confere: "Produtos por vendedor e por vendedor e cliente", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Produtos por vendedor"); await t.ir(consulta("produtos-vendedor")); await abrir(t, "Marina Duarte"); const r = await registro(t, BOMBA); t.certo(/^4\b/.test(r.Quantidade), `quantidade ${r.Quantidade}`);
      const s = t.pg.locator("main select").filter({ has: t.pg.locator("option", { hasText: "Vendedor e cliente" }) }).first(); t.certo(await s.count(), "não dá para ver por vendedor e cliente");
      await s.selectOption({ label: "Vendedor e cliente" }); await t.pg.waitForFunction(() => /Cliente/.test(document.querySelector("main table thead th")?.innerText ?? ""), null, { timeout: 9000 }).catch(() => t.certo(false, "Vendedor e cliente não muda a tabela")); await t.pronta(); await abrir(t, "Marina Duarte"); t.certo((await tabela(t)).linhas.some((x) => /^Hotel Ipê Real/.test(x[0])), "por vendedor e cliente, o cliente não aparece");
    } },
    175: { confere: "Impostos por nota fiscal e Margem de lucro no grupo Vendas", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Impostos por nota fiscal"); await t.ir(`${R}/impostos-notas?${NO_ANO}`); t.igual((await registro(t, "88001")).ISS.slice(0, 5), "70,00", "ISS da nota 88001"); await peloCatalogo(t, "vendas", "Margem de lucro");
    } },
    176: { confere: "Situação dos contratos com vendedor, recorrência, vigência, parcelas, início, término, último pagamento, líquido, em aberto, pago e vencido", faz: async (t) => {
      await peloCatalogo(t, "vendas", "Situação dos contratos"); await temColunas(t, ["Vendedor", "Recorrência", "Vigência", "Parcelas", "Início", "Término", "Último pagamento", "Valor líquido", "Em aberto", /^(Pago|Recebido)$/, "Vencido"]);
      const r = await registro(t, "CT-40"); t.certo(/Mensal/.test(r["Recorrência"]) && /12 meses/.test(r["Vigência"]) && /^\d{2}\/\d{2}\/\d{4}$/.test(r["Início"]) && Number(r.Parcelas) > 0, Object.values(r).join(" | "));
    } },
    730: { confere: "O desconto só dos serviços não tira valor dos produtos, nos relatórios de venda por item e na Margem", faz: async (t) => {
      await t.ir(consulta("servicos-detalhe")); t.igual(pelosValores(await registro(t, SERVICO, "88001")), ["1.000,00", "100,00", "900,00"], "serviço da fatura");
      await t.ir(consulta("produtos-detalhe")); t.igual(pelosValores(await registro(t, BOMBA, "88001")), ["500,00", "0,00", "500,00"], "produto da fatura");
      await t.ir(`${R}/margem?visao=os&${NO_ANO}`); t.igual((await registro(t, "RB-OS01")).Receita, "500,00", "receita da OS das bombas na Margem");
    } },
  },
}, {
  id: "relatorios-compras", nome: "Relatórios de compras", rota: `${R}/compras-categorias?visao=itens&${NO_ANO}`,
  retrato: { menus: [["Exportar", "[data-exportar-relatorio]"]], cliques: [], volta: { abrir: async (t) => { await t.clicar("[data-voltar-relatorios]"); } }, celular: noCelular() },
  linhas: {
    177: { confere: "Relação das compras e Relação dos produtos comprados, com data, fornecedor, quantidade, unitário, desconto e líquido", faz: async (t) => {
      await peloCatalogo(t, "compras", "Relação das compras"); await t.ir(`${R}/compras-categorias?visao=notas&${NO_ANO}`); await temColunas(t, ["Fornecedor", "Data", /^Valor/]); t.igual((await registro(t, "77001")).Valor, "1.320,00", "nota 77001");
      await peloCatalogo(t, "compras", "Relação dos produtos comprados"); await t.ir(`${R}/compras-categorias?visao=itens&${NO_ANO}`);
      await temColunas(t, ["Produto", "Data", "Fornecedor", "Quantidade", "Valor unitário", "Desconto", "Valor líquido"]); const r = await registro(t, "Contatora 25 A", "77002"); t.igual([r.Quantidade, r["Valor unitário"], r["Valor líquido"]], ["5 un", "92,00", "460,00"], "contatora da nota 77002");
    } },
    178: { confere: "Compras por fornecedor: gráfico por mês e cada mês aberto por fornecedor", faz: async (t) => {
      await peloCatalogo(t, "compras", "Compras por fornecedor"); await t.ir(consulta("compras-fornecedor")); t.certo(await t.ha("main svg[role=img]"), "sem gráfico");
      const mes = (await tabela(t)).linhas[0][0]; await abrir(t, mes); const l = (await tabela(t)).linhas; t.certo(/Alfa Peças|Beta Componentes/.test(l[1][0]), `dentro de ${mes} vem ${l[1][0]}`);
    } },
  },
}, {
  id: "relatorios-estoque", nome: "Relatórios de estoque e de pessoal", rota: `/estoque/relatorios/giro-abc?${NO_ANO}`,
  retrato: { menus: [["Exportar", "[data-exportar-relatorio]"]], cliques: [], volta: { abrir: async (t) => { await t.clicar("[data-voltar-relatorios]"); } }, celular: noCelular() },
  linhas: {
    179: { confere: "Giro de estoque e Curva ABC separados no grupo Estoque", faz: async (t) => {
      await peloCatalogo(t, "estoque", "Giro de estoque"); const giro = (await tabela(t)).colunas.join(); await peloCatalogo(t, "estoque", "Curva ABC"); t.certo((await tabela(t)).colunas.join() !== giro, "os dois mostram a mesma tabela");
    } },
    731: { confere: "A transferência entre locais aparece no histórico do produto, com origem e destino", rota: "/estoque", faz: async (t) => {
      const m = await t.menu("tr:has-text('Contatora 25 A') button", "Ações"); t.certo(m.includes("Ver histórico de movimentações"), `menu: ${m.join(", ")}`); await t.clicar("[role=menuitem]", "Ver histórico"); await t.pg.waitForURL((u) => u.pathname !== "/estoque"); await t.pronta();
      await t.temTexto(/Transferência Almoxarifado → Depósito da obra 2/);
      await t.ir(`/estoque/relatorios/movimentacoes?${NO_ANO}`); await t.temTexto(/Contatora 25 A.*Transferência Almoxarifado → Depósito da obra/);
    } },
    734: { confere: "Pesquisar de Custo de pessoal com largura de campo, não da página", rota: "/financeiro/custo-pessoal", faz: async (t) => { const c = await t.caixa("main input[type=search]"); t.certo(c.width <= 480, `o campo tem ${Math.round(c.width)} px de largura`); } },
  },
}];
