// As diferenças novas achadas na conferência de 24/12 (linhas 736 em diante).
const NOTAS = "/estoque/notas?periodo=todos", VENDA = "/orcamentos/novo?venda=avulsa&item=servico";
/** A tabela rola e o cabeçalho continua à vista, no alto */
async function cabecalhoPreso(t, rota) {
  await t.ir(rota); const th = t.pg.locator("main table thead th").filter({ visible: true }).first(); await th.waitFor();
  const folga = await t.pg.evaluate(() => { const c = document.querySelector("[data-rolagem-pagina]") ?? document.querySelector("main"); return Math.max(c.scrollHeight - c.clientHeight, document.documentElement.scrollHeight - innerHeight); });
  t.igual(await th.evaluate((e) => getComputedStyle(e).position), "sticky", `cabeçalho de ${rota}`);
  if (folga < 200) return;
  await t.rolar(500); const y = (await th.boundingBox()).y; t.certo(y >= 0 && y < 220, `${rota}: ao rolar, o cabeçalho vai para ${Math.round(y)} px`);
}
const antes = (t, l, a, b, nome) => t.certo(l.findIndex((x) => a.test(x)) >= 0 && l.findIndex((x) => a.test(x)) < l.findIndex((x) => b.test(x)), `${nome}: ${l.slice(0, 14).join(", ")}`);
const rotulos = (t) => t.textos("label");

export default [{
  id: "novas-de-relatorios", nome: "Relatórios, diferenças de 24/12", rota: "/financeiro/relatorios",
  linhas: {
    736: { confere: "Retenções na fonte: o desconto só dos serviços", decisao: "Espera o contador: efeito fiscal, a mesma regra vale na nota" },
    737: { confere: "Relação de vendas cabe em 1440, sem rolar para o lado", rota: "/financeiro/relatorios/vendas-relacao", faz: async (t) => {
      const [tem, cabe] = await t.pg.locator("main table").last().evaluate((e) => [e.scrollWidth, e.parentElement.clientWidth]); t.certo(tem <= cabe + 1, `a tabela tem ${tem} px em ${cabe}`);
    } },
    738: { confere: "Análise por categorias pela Baixa: a coluna Em aberto tem ⓘ", rota: "/financeiro/fluxo-caixa/categorias?periodo=ano&ref=2026-06-01", faz: async (t) => {
      const th = t.pg.locator("main table thead th", { hasText: "Em aberto" }).first(); await th.waitFor(); t.certo(await th.locator("button").count(), "sem ⓘ em Em aberto");
    } },
    739: { confere: "No Agendador, o menu acende Relatórios", rota: "/financeiro/agendador", faz: async (t) => {
      const aceso = await t.pg.locator("aside a.bg-acento-claro").evaluateAll((l) => l.map((e) => e.getAttribute("href"))); t.igual([...new Set(aceso)], ["/financeiro/relatorios"], "item aceso");
    } },
    740: { confere: "Inadimplentes: a ordem das abas, da pesquisa e da chamada", decisao: "Decisão do Edione (30/12): os filtros são a mais do Frivo e ficam antes das abas" },
    741: { confere: "Inadimplentes: a coluna Histórico tem ⓘ", rota: "/financeiro/relatorios/inadimplentes", faz: async (t) => {
      const th = t.pg.locator("main table thead th", { hasText: "Histórico" }).first(); await th.waitFor(); t.certo(await th.locator("button").count(), "sem ⓘ em Histórico");
    } },
  },
}, {
  id: "novas-de-vendas", nome: "Vendas e contratos, diferenças de 24/12", rota: VENDA,
  linhas: {
    742: { confere: "Nova venda: Categoria, Centro de custo e Vendedor, nesta ordem", rota: VENDA, faz: async (t) => {
      await t.pg.locator("[data-vendedor-venda]").first().waitFor(); const l = await rotulos(t); antes(t, l, /^Categoria financeira/, /^Centro de custo/, "ordem"); antes(t, l, /^Centro de custo/, /^Vendedor/, "ordem");
    } },
    743: { confere: "Novo contrato: Número antes do Cliente", decisao: "Decisão do Edione (30/12): as datas seguem na Recorrência", rota: "/contratos/novo", faz: async (t) => {
      await t.pg.locator("[data-informacoes-contrato]").first().waitFor(); antes(t, await rotulos(t), /^Número do contrato/, /^Cliente/, "ordem");
    } },
  },
}, {
  id: "novas-de-compras", nome: "Compras e estoque, diferenças de 24/12", rota: NOTAS,
  linhas: {
    744: { confere: "Nota por lançar: Gerar e Vincular à vista na linha", rota: NOTAS, faz: async (t) => {
      const l = t.pg.locator("main tbody tr", { hasText: "9105" }).first(); await l.waitFor(); t.igual((await l.locator("[data-celula=acoes] button").allInnerTexts()).map((x) => x.trim()), ["Gerar", "Vincular", "Ações"], "botões da linha");
    } },
    745: { confere: "Compras: caixa de marcar em toda linha", decisao: "Decisão do Edione (30/12): a nota sem pedido segue sem a caixa de marcar" },
    746: { confere: "O cabeçalho fica preso ao rolar Compras, Notas de compras e Inventários", rota: null, faz: async (t) => { for (const r of ["/compras/pedidos?periodo=todos", NOTAS, "/estoque/contagens"]) await cabecalhoPreso(t, r); } },
    747: { confere: "Um só modelo de rodapé nas listas", decisao: "Espera print de uma lista de cadastro do Conta Azul" },
    748: { confere: "Novo produto: Quantidade reservada e total apagadas", decisao: "Decisão do Edione (30/12): as quantidades só aparecem ao editar" },
  },
}];
