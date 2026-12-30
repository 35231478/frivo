// Relatórios da Análise financeira (155 a 167).
import { ANO, centavos, escolher, exportar, noCelular, painel, tabela } from "./relatorios-comum.mjs";

const NO_ANO = `periodo=ano&ref=${ANO}-06-01`, R = "/financeiro/relatorios";
const CATEGORIAS = `/financeiro/fluxo-caixa/categorias?${NO_ANO}`, CENTROS = `${R}/analise-centros?${NO_ANO}`;
const consulta = (modelo) => `${R}/consulta?modelo=${modelo}&${NO_ANO}`;
const SEIS = [["Análise por categorias", CATEGORIAS], ["Gráfico de receitas e despesas por categoria", `${R}/categorias-mensal?ano=${ANO}`], ["Análise por centros de custo", CENTROS],
  ["Lançamentos por categoria e centro de custo", `${R}/analise-centros?visao=lancamentos&${NO_ANO}`], ["Inadimplentes", `${R}/inadimplentes`], ["Retenções na fonte", `${R}/retencoes?ano=${ANO}`]];
const OUTROS = [["Análise de recebimentos", `${R}/baixas?lado=receber&${NO_ANO}`], ["Posição de contas", `${R}/posicao-contas`], ["Relação de contas", `${R}/relacao-contas`]];
const linhasDe = async (t) => (await tabela(t)).linhas;
/** A lista das baixas: a outra tabela da tela é o resumo por conta */
const BAIXAS = "main table:has(th:text-is('Forma'))";
/** Abre a primeira linha que ainda tem o que abrir e devolve o nome dela e a linha seguinte */
async function abrirNivel(t, nome) { await t.clicar(`main table button[aria-label="Abrir ${nome}"]`); const l = await linhasDe(t), i = l.findIndex((x) => x[0].startsWith(nome)); return [l[i], l[i + 1]]; }

export default [{
  id: "analise-categorias", nome: "Análise por categorias", rota: CATEGORIAS,
  retrato: {
    menus: [["Exportar", "[data-exportar-relatorio]"]],
    cliques: [["Categoria", "main button[data-chip]", "Categoria"], ["Abrir uma categoria", 'main table button[aria-label="Abrir Locação de climatizador"]']],
    volta: { abrir: async (t) => { await t.clicar("[data-voltar-relatorios]"); } },
    celular: noCelular(["Categoria", "main button[data-chip]", "Categoria"]),
  },
  linhas: {
    155: { confere: "Cada categoria com Em aberto, Vencido e Baixado", faz: async (t) => {
      t.ordem((await tabela(t)).colunas, [/^Categoria/, "Em aberto", "Vencido", "Baixado", "Total"], "colunas");
      const base = t.pg.locator("select[data-base-periodo]").first(); await base.selectOption({ label: "Vencimento" }); await t.pg.waitForURL(/base=/); await t.pronta();
      const l = (await linhasDe(t)).find((x) => x[0].startsWith("Locação de climatizador")); t.certo(l, "a categoria com conta vencida não aparece");
      t.certo(centavos(l[2]) === 159000 && centavos(l[3]) >= 170000, `Locação de climatizador: vencido ${l[2]}, baixado ${l[3]}`);
    } },
    156: { confere: "Dentro da categoria, os valores por centro de custo", faz: async (t) => {
      const [pai, filho] = await abrirNivel(t, "Locação de climatizador"); t.certo(filho && /Obra Serra Azul/.test(filho[0]), `abaixo de ${pai[0]} vem ${filho?.[0]}`); t.igual(filho[4], "1.700,00", "valor no centro");
      const r = await escolher(t, "Centro de custo", ["Obra Serra Azul"]); t.certo(/Obra Serra Azul/.test(r), `a pílula diz ${r}`); t.certo(!(await linhasDe(t)).some((x) => x[0].startsWith("Contratos de manutenção")), "a pílula Centro de custo não filtra");
    } },
    157: { confere: "Volta para a página Relatórios", faz: async (t) => { await t.clicar("[data-voltar-relatorios]"); await t.pg.waitForURL((u) => u.pathname === R); await t.pronta(); t.certo(/^Relatórios/.test(await t.texto("main h1")), `volta para ${await t.texto("main h1")}`); } },
    158: { confere: "Exportar com Imprimir, planilha e CSV", faz: async (t) => { const c = await exportar(t); t.certo(/Locação de climatizador/.test(c), "o CSV não traz as categorias"); } },
  },
}, {
  id: "analise-centros", nome: "Análise por centros de custo", rota: CENTROS,
  retrato: {
    menus: [["Exportar", "[data-exportar-relatorio]"]],
    cliques: [["Abrir um centro", 'main table button[aria-label="Abrir RB-O Obra Serra Azul"]']],
    volta: { abrir: async (t) => { await t.clicar("[data-voltar-relatorios]"); } },
    celular: noCelular(["Centro de custo", "main button[data-chip]", "Centro de custo"]),
  },
  linhas: {
    159: { confere: "Cada centro aberto por categoria, com Em aberto, Vencido e Baixado", faz: async (t) => {
      const c = (await tabela(t)).colunas; t.ordem(c, [/^Centro de custo/, "Em aberto", "Vencido", "Baixado"], "colunas");
      const [pai, filho] = await abrirNivel(t, "RB-O Obra Serra Azul"); t.certo(pai && filho && /Compra de peças|Locação de climatizador|Venda de/.test(filho[0]), `abaixo de ${pai?.[0]} vem ${filho?.[0]}`);
      for (const k of ["Em aberto", "Vencido", "Baixado"]) t.certo(/^-?[\d.]+,\d{2}$/.test(filho[c.indexOf(k)]), `${k} da categoria: ${filho[c.indexOf(k)]}`);
      t.certo(centavos(pai[c.indexOf("Baixado")]) !== 0, `Baixado do centro: ${pai[c.indexOf("Baixado")]}`);
    } },
  },
}, {
  id: "analise-financeira", nome: "Relatórios da Análise financeira", rota: R,
  linhas: {
    160: { confere: "Filtrar período por com Vencimento, Competência e Baixa em cada relatório, e a troca vale", faz: async (t) => {
      const faltas = [];
      for (const [nome, rota] of [...SEIS, ...OUTROS]) {
        await t.ir(rota); const s = t.pg.locator("select[data-base-periodo], select[data-escolha-base], select").filter({ has: t.pg.locator("option", { hasText: "Competência" }) }).first();
        if (!(await s.count())) { faltas.push(`${nome} não tem a escolha`); continue; }
        const o = (await s.locator("option").allInnerTexts()).map((x) => x.trim());
        if (!["Vencimento", "Competência", "Baixa"].every((x) => o.some((y) => y.startsWith(x)))) { faltas.push(`${nome} oferece ${o.join(", ")}`); continue; }
        const antes = t.pg.url(), atual = await s.inputValue(); await s.selectOption({ index: (await s.locator("option").evaluateAll((l, a) => l.findIndex((e) => e.value !== a), atual)) });
        await t.pg.waitForURL((u) => u.href !== antes, { timeout: 6000 }).catch(() => faltas.push(`${nome} não recarrega na troca`)); await t.pronta();
      }
      t.certo(!faltas.length, faltas.join("; "));
    } },
    161: { confere: "Pílulas Origem do lançamento, Categoria, Centro de custo, Conta e Cliente ou fornecedor, com lista e pesquisa", faz: async (t) => {
      const faltas = [];
      for (const [nome, rota] of [...SEIS, ...OUTROS]) {
        await t.ir(rota); const p = await t.textos("main button[data-chip]"), campos = await t.texto("main");
        // Conta e cliente podem ser um campo ao lado das pílulas (Baixas, Retenções e Posição de contas)
        for (const [n, re] of [["Origem do lançamento", /^(Origem|Origem do lançamento) /], ["Categoria", /^Categoria /], ["Centro de custo", /^Centro de custo /], ["Conta", /^Conta /], ["Cliente ou fornecedor", /^(Cliente|Fornecedor|Cliente ou fornecedor) /]])
          // A Relação de contas segue o print do Conta Azul, que não tem as pílulas de conta e de cliente (lib/financeiro/relacao-contas.ts)
          if (!(nome === "Relação de contas" && /^(Conta|Cliente)/.test(n)) && !p.some((x) => re.test(x)) && !(n.startsWith("Cliente") && await t.ha("[data-busca-posicao]")) && !(await t.pg.locator("main label").filter({ hasText: n === "Conta" ? /^\s*Conta/ : /^\s*Cliente/ }).filter({ has: t.pg.locator("select, input") }).count() && /Conta|Cliente/.test(n))) faltas.push(`${nome} sem ${n}`);
        t.certo(campos, "tela vazia");
        await t.clicar("main button[data-chip]", /^Categoria/); if (!(await t.ha(`${painel} [data-chip-pesquisar]`)) || !(await t.quantos(`${painel} label`))) faltas.push(`${nome}: a pílula Categoria não tem lista com pesquisa`); await t.esc();
      }
      t.certo(!faltas.length, faltas.join("; "));
    } },
    162: { confere: "Análise de recebimentos e Análise de pagamentos separados no catálogo, cada um abre o seu", faz: async (t) => {
      for (const [nome, coluna] of [["Análise de recebimentos", /Cliente/], ["Análise de pagamentos", /Fornecedor/]]) {
        await t.ir(R); await t.clicar('[data-abrir-grupo="analise-financeira"]'); await t.clicar('[data-grupo-relatorios="analise-financeira"] a', nome); await t.pg.waitForURL(/baixas/); await t.pronta();
        t.certo((await t.texto("main h1")).startsWith(nome), `${nome} abre ${await t.texto("main h1")}`);
        const c = (await tabela(t, BAIXAS)).colunas; t.certo(c.some((x) => coluna.test(x)), `${nome}: colunas ${c.join(", ")}`);
      }
    } },
    163: { confere: "Cada baixa com Categoria e Centro de custo, nos dois lados", faz: async (t) => {
      for (const [lado, descricao, categoria, centro] of [["receber", "Assistência técnica mensal", "Venda de serviços técnicos", "RB-C Contratos Norte"], ["pagar", "Conta de energia da sede", "Energia elétrica", "RB-C Contratos Norte"]]) {
        await t.ir(`${R}/baixas?lado=${lado}&${NO_ANO}`); const { colunas: c, linhas: l } = await tabela(t, BAIXAS), [a, b] = [c.indexOf("Categoria"), c.indexOf("Centro de custo")];
        t.certo(a > 0 && b > 0, `colunas: ${c.join(", ")}`); const x = l.find((y) => y.join(" ").includes(descricao)); t.certo(x, `a baixa de ${descricao} não aparece`); t.igual([x[a], x[b]], [categoria, centro], descricao);
      }
    } },
    164: { confere: "Posição de contas: Valor líquido ou Valor bruto, e a troca muda a tabela", rota: `${R}/posicao-contas`, faz: async (t) => {
      const s = t.pg.locator("select[data-valor-posicao]"); t.igual((await s.locator("option").allInnerTexts()).map((x) => x.trim()), ["Valor líquido", "Valor bruto"], "opções");
      const antes = (await linhasDe(t)).map((x) => x.join("|")).join("\n");
      await s.selectOption({ label: "Valor bruto" }); await t.pg.waitForURL(/valor=bruto/); await t.pronta();
      t.certo((await linhasDe(t)).map((x) => x.join("|")).join("\n") !== antes, "nenhum valor muda, mesmo com um recebimento de 300,00 com 12,50 de tarifa");
    } },
    165: { confere: "Relação de lançamentos no caixa: na própria tela, com período, filtros e Exportar", faz: async (t) => {
      await t.clicar('[data-abrir-grupo="analise-financeira"]'); const abas = t.ctx.pages().length;
      await t.pg.locator("main a", { hasText: "Relação de lançamentos no caixa" }).first().click(); await t.pg.waitForURL(/relacao-lancamentos/); await t.pronta(); t.igual(t.ctx.pages().length, abas, "abas abertas");
      await t.ir(consulta("relacao-lancamentos")); t.certo(await t.ha("main button[aria-label='Período anterior']"), "sem a escolha do período"); const antes = await linhasDe(t); t.certo(antes.length > 3, "a lista está vazia");
      await escolher(t, "Categoria", ["Locação de climatizador"]); const l = await linhasDe(t); t.certo(l.length && l.length < antes.length && l.join().includes("Locação de climatizador, 1º lote"), `a pílula deixa ${l.length} linhas`);
      t.certo(/1º lote/.test(await exportar(t)), "o CSV não segue o filtro");
    } },
    166: { confere: "Receitas e despesas por vencimento: gráfico e total por data", faz: async (t) => {
      await t.clicar('[data-abrir-grupo="analise-financeira"]'); await t.clicar("main a", "Receitas e despesas por vencimento"); await t.pg.waitForURL(/vencimento-grafico/); await t.pronta();
      await t.ir(consulta("vencimento-grafico")); t.certo(await t.ha("main svg[role=img]"), "sem gráfico");
      const { colunas, linhas } = await tabela(t); t.ordem(colunas, ["Data", "Receitas", "Despesas"], "colunas"); t.igual(linhas.find((x) => x[0] === `10/03/${ANO}`)?.[1], "1.700,00", `receitas de 10/03/${ANO}`);
    } },
    167: { confere: "Situação financeira por vendedor: vendido, %, a vencer, vencido, baixado, perda e média de dias em atraso", faz: async (t) => {
      await t.clicar('[data-abrir-grupo="analise-financeira"]'); await t.clicar("main a", "Situação financeira por vendedor"); await t.pg.waitForURL(/vendedores-situacao/); await t.pronta();
      await t.ir(consulta("vendedores-situacao")); const { colunas, linhas } = await tabela(t);
      t.ordem(colunas, ["Vendedor", "Valor líquido", "% do total", "A vencer", "Vencido", "Baixado", "Perda", "Média de dias em atraso"], "colunas");
      const m = linhas.find((x) => x[0] === "Marina Duarte"); t.certo(m && centavos(m[2]) >= 280000 && /^\d/.test(m.at(-1)), `Marina Duarte: ${m?.join(" | ")}`);
    } },
  },
}];
