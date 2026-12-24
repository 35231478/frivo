// Extrato, Competência e o que as listas têm em comum (Pesquisar, ⊕ das colunas, cabeçalho logo depois dos filtros). Dados da semente c.ts.
const hoje = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
const MES = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth() - 1, 1)).toISOString().slice(0, 7);
const EXT = `/financeiro/extrato?mes=${MES}`, COMP = `/financeiro/competencia?mes=${MES}`, CAT = "/financeiro/categorias", CEN = "/financeiro/centros-custo", HIST = "/financeiro/historico";
const rgb = (c) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const verde = (c) => { const [r, g, b] = rgb(c); return g > r + 20 && g > b + 20; };
const vermelho = (c) => { const [r, g, b] = rgb(c); return r > g + 60 && r > b + 60; };
const azul = (c) => { const [r, , b] = rgb(c); return b > r + 40; };
/** A cor do número de cada quadro da faixa de totais */
const coresDaFaixa = (t) => t.pg.evaluate(() => {
  const saida = {};
  for (const e of document.querySelectorAll("main *")) {
    const m = e.children.length === 0 && e.textContent.trim().match(/^(Receitas em aberto|Receitas realizadas|Despesas em aberto|Despesas realizadas|Total do período|Receitas|Despesas) \(R\$\)$/);
    if (!m) continue;
    let q = e; while (q && !/\d,\d\d/.test(q.innerText)) q = q.parentElement;
    const n = [...q.querySelectorAll("*")].reverse().find((x) => x.children.length === 0 && /\d,\d\d$/.test(x.textContent.trim()));
    if (n && !(m[1] in saida)) saida[m[1]] = getComputedStyle(n).color;
  }
  return saida;
});
const linhaExtrato = (t, texto) => t.achar("[data-linha-extrato]", texto).first();
/** Passa por várias telas e junta o que falta em cada uma */
async function emCada(t, telas, conferir) {
  const faltas = [];
  for (const [nome, rota] of telas) { await (typeof rota === "function" ? rota(t) : t.ir(rota)); const f = await conferir(nome).catch((e) => { if (/closed|refused/i.test(e.message)) throw e; return e.message.split("\n")[0]; }); if (f) faltas.push(`${nome}: ${f}`); }
  t.certo(!faltas.length, faltas.join("; "));
}
/** O campo Pesquisar da lista: tem a lupa em botão à direita? tem o rótulo em cima? */
const pesquisa = (t) => t.pg.evaluate(() => {
  const ver = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const campo = [...document.querySelectorAll("main input")].find((e) => ver(e) && /^Pesquis|Descrição ou valor/.test(e.placeholder)); if (!campo) return null;
  const c = campo.getBoundingClientRect(), caixa = campo.closest("[data-campo-busca]") ?? campo.closest("[data-busca-caixa]") ?? campo.parentElement, k = caixa.getBoundingClientRect();
  const botao = [...caixa.querySelectorAll("button")].find((b) => ver(b) && b.querySelector("svg") && b.getBoundingClientRect().x >= c.x + c.width / 2 && b.getBoundingClientRect().right >= k.right - 8);
  const rotulo = [...document.querySelectorAll("main span, main label")].find((e) => ver(e) && /^Pesquis/.test(e.innerText?.trim() ?? "") && !e.contains(campo) && Math.abs(e.getBoundingClientRect().x - k.x) < 12 && c.y - e.getBoundingClientRect().bottom < 16 && c.y >= e.getBoundingClientRect().bottom - 2);
  return { botao: !!botao, rotulo: !!rotulo };
});
const conciliacao = async (t) => { await t.ir("/financeiro/contas-financeiras"); await t.ir(await t.pg.evaluate(() => [...document.querySelectorAll("a[href*='/contas-financeiras/']")].find((a) => a.closest("tr, li")?.innerText.includes("Banco Aurora"))?.getAttribute("href").split("?")[0]) + `?mes=${MES}&aba=pendentes`); };

export default [{
  id: "extrato", nome: "Extrato", rota: EXT,
  retrato: {
    menus: [["Nova", "main button", /^\s*Nova\s*$/], ["Relatórios", "main [data-relatorios], main button", /^\s*Relatórios\s*$/], ["Importar", "main button", /^\s*Importar\s*$/], ["Mais filtros", "main button", /^\s*Mais filtros\s*$/], ["Ações da linha", "[data-linha-extrato] button", /^\s*Ações\s*$/]],
    cliques: [["Abrir a linha", "[data-linha-extrato][data-realizada]", /Aluguel — /]],
    celular: { menus: [["Mais filtros", "main button", /^\s*Mais filtros\s*$/]], cliques: [["Abrir o cartão", "[data-cartao-linha] a, [data-cartao-linha] button"]] },
  },
  linhas: {
    675: { confere: "Receitas em verde e despesas em vermelho, em aberto e realizadas; total em azul", faz: async (t) => {
      const c = await coresDaFaixa(t); t.igual(Object.keys(c), ["Receitas em aberto", "Receitas realizadas", "Despesas em aberto", "Despesas realizadas", "Total do período"], "quadros");
      t.certo(verde(c["Receitas em aberto"]) && verde(c["Receitas realizadas"]), `receitas: ${c["Receitas em aberto"]} e ${c["Receitas realizadas"]}`); t.certo(vermelho(c["Despesas em aberto"]) && vermelho(c["Despesas realizadas"]), `despesas: ${c["Despesas em aberto"]} e ${c["Despesas realizadas"]}`);
      t.certo(azul(c["Total do período"]), `total: ${c["Total do período"]}`); t.igual([c["Receitas em aberto"], c["Despesas em aberto"]], [c["Receitas realizadas"], c["Despesas realizadas"]], "cor de em aberto e realizadas");
    } },
    689: { confere: "Pago e Recebido com o ✓", faz: async (t) => {
      const selos = await t.achar("[data-situacao=PAGO], [data-situacao=RECEBIDO]").evaluateAll((l) => l.map((e) => [e.innerText.trim(), !!e.querySelector("svg")])); t.certo(selos.some((s) => s[0] === "Pago") && selos.some((s) => s[0] === "Recebido"), "faltam linhas pagas e recebidas"); t.certo(selos.every((s) => s[1]), "selo sem o ✓");
      t.igual(await linhaExtrato(t, "Aluguel do galpão").locator("[data-situacao] svg").count(), 0, "✓ no lançamento em aberto");
    } },
    690: { confere: "Conta vencida: situação Em aberto e barra vermelha na borda, sem a linha rosada", faz: async (t) => {
      const l = linhaExtrato(t, "Aluguel do galpão"); t.igual(await t.texto(l.locator("[data-situacao]")), "Em aberto", "situação");
      const e = await l.evaluate((tr) => { const td = tr.querySelector("td"), s = getComputedStyle(td); return { sombra: s.boxShadow, borda: s.borderLeftWidth + s.borderLeftColor, fundos: [getComputedStyle(tr).backgroundColor, ...[...tr.children].map((x) => getComputedStyle(x).backgroundColor)] }; });
      t.certo((e.sombra.match(/rgba?\([^)]*\)/g) ?? []).some(vermelho) || vermelho(e.borda), `sem a barra vermelha (${e.sombra})`); t.certo(e.fundos.every((f) => /, 0\)$/.test(f) || !vermelho(f) && Math.max(...rgb(f)) - Math.min(...rgb(f)) < 12), `linha colorida: ${[...new Set(e.fundos)]}`);
    } },
  },
}, {
  id: "competencia", nome: "Competência", rota: COMP,
  retrato: {
    menus: [["Nova", "main button", /^\s*Nova\s*$/], ["Relatórios", "main button", /^\s*Relatórios\s*$/], ["Importar", "main button", /^\s*Importar\s*$/], ["Mais filtros", "main button", /^\s*Mais filtros\s*$/], ["Ações da linha", "[data-linha-competencia] button", /^\s*Ações\s*$/]],
    cliques: [["Abrir a linha", "[data-linha-competencia]", "Aluguel do galpão"]],
    celular: { menus: [["Mais filtros", "main button", /^\s*Mais filtros\s*$/]], cliques: [["Abrir o cartão", "[data-cartao-linha] button"]] },
  },
  linhas: {
    684: { confere: "O nome de cada coluna cabe numa linha", faz: async (t) => {
      await t.temTexto("Competência", "main table thead"); const q = await t.pg.evaluate(() => [...document.querySelectorAll("main table thead th")].flatMap((th) => { const w = document.createTreeWalker(th, NodeFilter.SHOW_TEXT), f = []; while (w.nextNode()) { const n = w.currentNode; if (!n.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); const ys = new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.y))); if (ys.size > 1 || (n.parentElement.scrollWidth > n.parentElement.clientWidth + 1 && getComputedStyle(n.parentElement).overflow === "hidden")) f.push(n.textContent.trim()); } return f; })); t.igual(q.filter((x) => !["Selecionar a página", "Ações"].includes(x)), [], "títulos quebrados ou cortados");
    } },
    691: { confere: "O rótulo do período é Competência", faz: async (t) => {
      const r = await t.pg.evaluate(() => { const b = document.querySelector("main button[aria-label='Período anterior'], main button[aria-label*=anterior]"), c = b.getBoundingClientRect(); return [...document.querySelectorAll("main span, main label")].filter((e) => { const x = e.getBoundingClientRect(); return x.width && x.bottom <= c.y + 2 && c.y - x.bottom < 20 && Math.abs(x.x - c.x) < 14; }).map((e) => e.innerText.trim()).filter(Boolean); });
      t.certo(r.includes("Competência") && !r.includes("Período"), `rótulo: ${r.join(", ") || "nenhum"}`);
    } },
    692: { confere: "O ícone da recorrência vem antes da descrição", faz: async (t) => {
      const l = t.achar("[data-linha-competencia]", "Internet do escritório").first(); const e = await l.evaluate((tr) => { const w = document.createTreeWalker(tr, NodeFilter.SHOW_TEXT); while (w.nextNode() && !w.currentNode.textContent.includes("Internet do escritório")); const r = document.createRange(); r.selectNodeContents(w.currentNode); const x = r.getBoundingClientRect(); return [...tr.querySelectorAll("svg")].map((s) => s.getBoundingClientRect()).map((s) => ({ antes: s.right <= x.x + 2 && x.x - s.right < 12 && Math.abs(s.y + s.height / 2 - x.y - x.height / 2) < 6 })); });
      t.certo(e.some((x) => x.antes), "não há ícone antes da descrição"); const sem = t.achar("[data-linha-competencia]", "Aluguel do galpão").first(); t.certo((await sem.locator("svg").count()) < (await l.locator("svg").count()), "o ícone aparece também sem recorrência");
    } },
  },
}, {
  id: "listas-em-comum", nome: "Listas: pesquisa e colunas", rota: null,
  linhas: {
    677: { confere: "Botão de lupa à direita do campo Pesquisar, em todas as telas da linha", rota: null, faz: (t) => emCada(t, [["Extrato", EXT], ["Competência", COMP], ["Notas fiscais", "/financeiro/notas-fiscais"], ["Orçamentos", "/orcamentos"], ["Contratos", "/contratos"], ["Clientes", "/clientes"], ["Estoque", "/estoque"], ["Categorias", CAT], ["Centros de custo", CEN], ["Conciliação", conciliacao]], async () => { const p = await pesquisa(t); return !p ? "sem o campo Pesquisar" : !p.botao && "a lupa não é um botão à direita do campo"; }) },
    680: { confere: "⊕ no fim do cabeçalho da tabela escolhe as colunas", rota: null, faz: (t) => emCada(t, [["Extrato", EXT], ["Competência", COMP], ["Notas fiscais", "/financeiro/notas-fiscais"], ["Orçamentos", "/orcamentos"], ["Contratos", "/contratos"], ["Clientes", "/clientes"], ["Estoque", "/estoque"], ["Centros de custo", CEN], ["Histórico", HIST]], async () => {
      const b = t.achar("main thead [data-colunas-menu]").first(); if (!(await b.count())) return "não há ⊕ no cabeçalho"; const [c, h] = [await b.boundingBox(), await t.caixa("main thead")]; if (c.x < h.x + h.width - 90) return "o ⊕ não fica no fim do cabeçalho";
      await b.click(); await t.pg.waitForTimeout(250); return !(await t.ha("[role=menu][aria-label=Colunas]")) && "o ⊕ não abre a escolha das colunas";
    }) },
    681: { confere: "O cabeçalho da tabela vem logo depois dos filtros ou da faixa, sem faixa vazia", rota: null, faz: (t) => emCada(t, [["Fluxo de caixa", `/financeiro/fluxo-caixa?mes=${MES}`], ["Contas financeiras", "/financeiro/contas-financeiras"], ["Centros de custo", CEN], ["Histórico", HIST], ["Produtos", "/estoque/produtos"]], async () => {
      const vao = await t.pg.evaluate(() => { const th = document.querySelector("main thead"); if (!th) return null; const y = th.getBoundingClientRect().y; let fim = 0; for (const e of document.querySelectorAll("main *")) { if (th.closest("table").contains(e) || e.contains(th)) continue; const r = e.getBoundingClientRect(); if (r.width && r.height && r.bottom <= y + 1 && (parseFloat(getComputedStyle(e).borderBottomWidth) > 0 || ((e.children.length === 0 || [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || /button|input|select/i.test(e.tagName)) && (e.textContent.trim() || /svg|input|select|button/i.test(e.tagName))))) fim = Math.max(fim, r.bottom); } return Math.round(y - fim); });
      return vao === null ? "sem tabela" : vao > 32 && `${vao} px vazios acima do cabeçalho`;
    }) },
    697: { confere: "Rótulo Pesquisar em cima do campo", rota: null, faz: (t) => emCada(t, [["Categorias", CAT], ["Centros de custo", CEN], ["Orçamentos", "/orcamentos"], ["Contratos", "/contratos"], ["Clientes", "/clientes"], ["Estoque", "/estoque"]], async () => { const p = await pesquisa(t); return !p ? "sem o campo Pesquisar" : !p.rotulo && "sem o rótulo em cima do campo"; }) },
  },
}];
