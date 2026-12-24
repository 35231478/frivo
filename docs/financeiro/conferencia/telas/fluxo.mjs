// Fluxo de caixa diário e mensal, e o título das telas do financeiro (122, 143 a 154, 687, 693 a 695).
import { ANO, centavos, escolher, exportar, noCelular, tabela } from "./relatorios-comum.mjs";

const DIARIO = "/financeiro/fluxo-caixa", MENSAL = `${DIARIO}?visao=mensal&ano=${ANO}`, VAZIO = `${DIARIO}?mes=${ANO - 4}-02`;
/** Os valores da linha de maio de Total de recebimentos: a semente tem conta de março com previsão em maio */
const maio = (t, lado) => t.pg.locator(`[data-abrir-lista-valor][aria-label^="Total de recebimentos, mai/${ANO}, ${lado}"]`).first();
const valorDeMaio = async (t, lado) => centavos((await maio(t, lado).innerText()).trim());
const ponto = async (t, alvo, texto) => { const c = await t.caixa(alvo, texto); return { x: c.x, y: c.y, meio: c.x + c.width / 2, baixo: c.y + c.height }; };
const dias = (t) => t.pg.locator("[data-tabela-fluxo] [data-dia-fluxo]").evaluateAll((l) => l.map((e) => [...e.children].map((x) => x.innerText.replace(/\s+/g, " ").trim()).slice(0, 6)));

/** A página do relatório: estrela que grava, volta e o lugar no catálogo */
async function estrelaEVolta(t, id) {
  const estrela = `[data-favoritar-relatorio="${id}"]`;
  const ligada = () => t.pg.locator(estrela).first().getAttribute("aria-pressed");
  const antes = await ligada(); t.certo(antes !== null, `${id} não tem a estrela`);
  await t.clicar(estrela); await t.pg.waitForFunction(([s, a]) => document.querySelector(s)?.getAttribute("aria-pressed") !== a, [estrela, antes]);
  await t.clicar(estrela); await t.pg.waitForFunction(([s, a]) => document.querySelector(s)?.getAttribute("aria-pressed") === a, [estrela, antes]);
  await t.clicar("[data-voltar-relatorios]"); await t.pg.waitForURL((u) => u.pathname === "/financeiro/relatorios");
  await t.pronta();
}

export default [{
  id: "fluxo-diario", nome: "Fluxo de caixa diário", rota: DIARIO,
  retrato: {
    menus: [["Exportar", "[data-exportar-relatorio]"]],
    cliques: [["Contas", "[data-seletor-contas] button"]],
    volta: { antes: async (t) => { await t.clicar("[data-mes-anterior]"); await t.pg.waitForURL(/mes=/); await t.pronta(); }, abrir: async (t) => { await t.clicar("[data-voltar-relatorios]"); } },
    celular: noCelular(["Contas", "[data-seletor-contas] button"]),
  },
  linhas: {
    122: { confere: "Diário e mensal no grupo Fluxo de caixa do catálogo, com estrela e volta", rota: "/financeiro/relatorios", faz: async (t) => {
      for (const [id, nome] of [["fluxo-diario", /diário/i], ["fluxo-mensal", /mensal/i]]) {
        const g = '[data-abrir-grupo="fluxo-caixa"]';
        if (await t.ha(`${g}[aria-expanded=false]`)) await t.clicar(g);
        await t.clicar('[data-grupo-relatorios="fluxo-caixa"] a', nome); await t.pg.waitForURL(/fluxo-caixa/); await t.pronta();
        await estrelaEVolta(t, id);
      }
    } },
    150: { confere: "Mês, Diário ou Mensal, Conta, nessa ordem", faz: async (t) => {
      const [m, v, c] = [await ponto(t, "[data-mes-rotulo]"), await ponto(t, "[data-alternar-visao]"), await ponto(t, "[data-seletor-contas]")];
      t.certo(m.x < v.x && v.x < c.x && Math.abs(m.y - c.y) < 40, `Mês em x=${m.x}, Diário/Mensal em x=${v.x}, Conta em x=${c.x}`);
      t.igual(await t.textos("[data-alternar-visao] [data-visao]"), ["Diário", "Mensal"], "visões");
    } },
    151: { confere: "Acessar relatório avançado (principal) e Exportar no topo", decisao: "Botões do topo à direita (Edione, 23/12)", faz: async (t) => {
      const [a, e] = [await ponto(t, "[data-relatorio-avancado]", "Acessar relatório avançado"), await ponto(t, "[data-exportar-relatorio]")];
      t.certo(a.x < e.x && a.y < 220 && a.x > 700, `Acessar relatório avançado em x=${a.x}, y=${a.y}; Exportar em x=${e.x}`);
      t.certo((await t.menu("[data-relatorio-avancado]")).length, "Acessar relatório avançado não abre nada"); await t.clicar("[role=menuitem]"); await t.pg.waitForURL((u) => u.pathname !== DIARIO); await t.pronta();
    } },
    152: { confere: "Data, Recebimentos, Pagamentos, Transferências (entrada), Transferências (saída), Saldo final, sem (R$)", faz: async (t) => {
      t.igual((await tabela(t, "[data-tabela-fluxo]")).colunas.filter((c) => c !== "Escolher colunas"), ["Data", "Recebimentos", "Pagamentos", "Transferências (entrada)", "Transferências (saída)", "Saldo final"], "colunas");
    } },
    153: { confere: "Dia sem movimento com 0,00 em todas as colunas e o saldo do dia anterior", faz: async (t) => {
      const l = await dias(t), i = l.findIndex((x, k) => k > 0 && x.slice(1, 5).every((v) => v === "0,00"));
      t.certo(l.length >= 28, `a tabela tem ${l.length} dias`);
      t.certo(!l.flat().some((x) => x === "" || /^[-–—]$/.test(x)), "há célula em branco ou com traço");
      t.certo(i > 0, "nenhum dia sem movimento com 0,00 nas quatro colunas"); t.igual(l[i][5], l[i - 1][5], `saldo de ${l[i][0]}`);
    } },
    154: { confere: "Mês sem movimento mantém o gráfico e a tabela, com o saldo de cada dia", rota: VAZIO, faz: async (t) => {
      const l = await dias(t); t.igual(l.length, new Date(ANO - 4, 2, 0).getDate(), "dias na tabela");
      t.certo(await t.ha("[data-grafico-fluxo-diario]") && await t.quantos("[data-ponto-saldo]") === l.length, "o gráfico saiu da tela");
      t.certo(l.every((x) => x.slice(1, 5).every((v) => v === "0,00") && /^-?[\d.]+,\d{2}$/.test(x[5])), `linha do dia: ${l[0].join(" | ")}`);
    } },
    693: { confere: "Legenda do gráfico centralizada, embaixo dele", faz: async (t) => {
      const g = await t.caixa("[data-grafico-fluxo-diario] svg"), l = await t.pg.locator("[data-legenda]").filter({ visible: true }).first().evaluate((e) => { const c = [...e.children].map((x) => x.getBoundingClientRect()); return { x1: Math.min(...c.map((r) => r.left)), x2: Math.max(...c.map((r) => r.right)), y: c[0].top }; });
      t.certo(l.y >= g.y + g.height - 6, `a legenda está em y=${l.y} e o gráfico acaba em y=${g.y + g.height}`);
      t.certo(Math.abs((l.x1 + l.x2) / 2 - (g.x + g.width / 2)) < 40, `o meio da legenda está em x=${(l.x1 + l.x2) / 2} e o do gráfico em x=${g.x + g.width / 2}`);
    } },
    694: { confere: "Datas do gráfico como 01 dez", faz: async (t) => {
      const d = await t.pg.locator("[data-grafico-fluxo-diario] [aria-hidden=true] > span").evaluateAll((l) => l.map((e) => e.textContent.trim()).filter((x) => /^\d{1,2}\b/.test(x) && !/[,$]/.test(x)));
      t.certo(d.length >= 5 && d.every((s) => /^\d{2} [a-z]{3}\.?$/.test(s.trim())), `datas do eixo: ${d.join(", ") || "nenhuma"}`);
    } },
    695: { confere: "Um ponto do saldo em cada dia", faz: async (t) => { t.igual(await t.quantos("[data-ponto-saldo]"), (await dias(t)).length, "pontos na linha do saldo"); } },
  },
}, {
  id: "fluxo-mensal", nome: "Fluxo de caixa mensal", rota: MENSAL,
  retrato: {
    menus: [["Exportar", "[data-exportar-relatorio]"]],
    cliques: [["Centro de custo", "main button[data-chip]", "Centro de custo"], ["Previsto de maio", `[data-abrir-lista-valor][aria-label^="Total de recebimentos, mai/${ANO}, Previsto"]`]],
    volta: { abrir: async (t) => { await maio(t, "Realizado").click(); } },
    celular: noCelular(["Centro de custo", "main button[data-chip]", "Centro de custo"]),
  },
  linhas: {
    143: { confere: "A conta entra no mês da previsão (vence em março, previsão em maio), também a já paga", faz: async (t) => {
      t.igual(await valorDeMaio(t, "Previsto"), 253000, "Previsto de maio, em centavos"); t.igual(await valorDeMaio(t, "Realizado"), 170000, "Realizado de maio, em centavos");
      const mar = t.pg.locator(`[data-abrir-lista-valor][aria-label^="Total de recebimentos, mar/${ANO}, Previsto"]`);
      t.certo(!(await mar.count()) || centavos(await mar.first().innerText()) === 0, "o valor também está em março, o mês do vencimento");
    } },
    144: { confere: "Realizado abre o Extrato e Previsto abre Contas a receber ou a pagar, direto e com o mesmo total", faz: async (t) => {
      await maio(t, "Previsto").click(); await t.pg.waitForURL((u) => u.pathname === "/financeiro/contas-receber"); await t.pronta(); await t.temTexto(/Total do período \(R\$\) 2\.530,00/);
      await t.ir(MENSAL); await maio(t, "Realizado").click(); await t.pg.waitForURL((u) => u.pathname === "/financeiro/extrato"); await t.pronta(); await t.temTexto(/Receitas realizadas \(R\$\) 1\.700,00/); await t.temTexto(/Locação de climatizador, 1º lote/);
      await t.ir(MENSAL); await t.pg.locator('[data-abrir-lista-valor][aria-label^="Total de pagamentos"][aria-label*="Previsto"]').last().click(); await t.pg.waitForURL((u) => u.pathname === "/financeiro/contas-pagar"); await t.pronta();
      await t.ir(MENSAL); await t.pg.locator('[data-abrir-lista-valor][aria-label^="Total de pagamentos"][aria-label*="Realizado"]').last().click(); await t.pg.waitForURL((u) => u.pathname === "/financeiro/extrato" && /DESPESAS/.test(u.search)); await t.pronta();
    } },
    145: { confere: "Setas do ano e Atualizar; a troca recarrega sozinha", faz: async (t) => {
      const [a, s] = [await ponto(t, "[data-ano-anterior]"), await ponto(t, "[data-ano-seguinte]")]; t.certo(a.x < s.x, "as setas não estão em volta do ano");
      await t.clicar("[data-ano-anterior]"); await t.pg.waitForURL((u) => u.search.includes(`ano=${ANO - 1}`)); await t.pronta();
      t.certo((await t.pg.locator("[data-tabela-mensal] thead").innerText()).includes(String(ANO - 1)), "a tabela não mudou de ano");
      await t.clicar("[data-ano-seguinte]"); await t.pg.waitForURL((u) => u.search.includes(`ano=${ANO}`)); await t.pronta();
      const [r] = await Promise.all([t.pg.waitForRequest((q) => /_rsc|fluxo-caixa/.test(q.url()), { timeout: 5000 }), t.clicar("[data-atualizar-relatorio]")]); t.certo(r, "Atualizar não busca de novo");
      t.certo(!(await t.ha("main button", "Filtrar relatório")), "ainda pede Filtrar relatório");
    } },
    146: { confere: "Pílula Centro de custo ao lado da Conta, e ela filtra a tabela", faz: async (t) => {
      const pilula = await escolher(t, "Centro de custo", ["Contratos Norte"]); t.certo(/Contratos Norte/.test(pilula), `a pílula diz ${pilula}`);
      t.igual(await valorDeMaio(t, "Previsto"), 83000, "Previsto de maio só de Contratos Norte, em centavos");
      const [c, p] = [await ponto(t, "[data-seletor-contas]"), await ponto(t, "main button[data-chip]", "Centro de custo")]; t.certo(Math.abs(c.y - p.y) < 60, `Conta fica na barra do alto (y=${Math.round(c.y)}) e Centro de custo longe dela, acima da tabela (y=${Math.round(p.y)})`);
    } },
    147: { confere: "Exportar com Imprimir, planilha e CSV", faz: async (t) => { const c = await exportar(t); t.certo(/2\.?530,00/.test(c), "o CSV não traz o valor de maio"); } },
    148: { confere: "Coluna Diferença entre Previsto e Realizado", faz: async (t) => {
      await t.pg.selectOption("[data-escolha=ver]", "diferenca"); await t.pg.waitForURL(/ver=diferenca/); await t.pronta();
      t.certo(/Diferença/.test(await t.pg.locator("[data-tabela-mensal] thead").innerText()), "sem a coluna Diferença");
      const l = (await tabela(t, "[data-tabela-mensal]")).linhas.find((x) => /^Total de recebimentos/.test(x[0])); t.certo(l?.some((v) => /830,00/.test(v)), `a linha Total de recebimentos não traz a diferença de maio: ${l?.join(" | ")}`);
    } },
    149: { confere: "Célula sem movimento com 0,00", faz: async (t) => {
      const l = (await tabela(t, "[data-tabela-mensal]")).linhas.filter((x) => x.length > 12);
      const vazias = l.filter((x) => x.slice(1).some((v) => v === "" || /^[-–—]$/.test(v))).map((x) => x[0]);
      t.certo(l.length >= 5, `a tabela tem ${l.length} linhas`); t.certo(!vazias.length, `célula em branco em: ${vazias.join(", ")}`); t.certo(l.some((x) => x.includes("0,00")), "nenhum 0,00");
    } },
  },
}, {
  id: "titulos-financeiro", nome: "Título das telas do financeiro", rota: "/financeiro/extrato",
  linhas: { 687: { confere: "Extrato, Competência, Notas, Fluxo de caixa e Histórico com só o nome no título, sem ícone antes", faz: async (t) => {
    for (const r of ["extrato", "competencia", "notas-fiscais", "fluxo-caixa", "historico"]) {
      await t.ir(`/financeiro/${r}`);
      const [nome, icones] = await t.pg.locator("main h1").first().evaluate((h) => {
        const x = document.createRange(); x.selectNodeContents(h); const no = [...h.childNodes].find((n) => n.textContent.trim()); x.selectNodeContents(no); const texto = x.getBoundingClientRect();
        return [h.innerText.trim(), [...h.parentElement.parentElement.querySelectorAll("svg")].filter((s) => { const q = s.getBoundingClientRect(); return q.width && q.right <= texto.left + 2 && q.bottom > texto.top && q.top < texto.bottom; }).length];
      });
      t.certo(!icones, `${nome} tem ícone antes do título`);
    }
  } } },
}];
