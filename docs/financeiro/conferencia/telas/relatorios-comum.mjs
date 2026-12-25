// O que as conferências dos relatórios usam em comum. Não confere nada sozinho.
import { readFileSync } from "node:fs";
export default [];

/** O ano com os lançamentos fictícios da semente (o de 60 dias atrás) */
export const ANO = new Date(Date.now() - 60 * 864e5).getFullYear();
/** "1.234,56" → centavos */
export const centavos = (s) => { const m = String(s).replace(/[−–]/g, "-").match(/-?[\d.]+,\d{2}/); return m ? Math.round(Number(m[0].replace(/\./g, "").replace(",", ".")) * 100) : null; };
export const dia = (desloca = 0) => new Date(Date.now() + desloca * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** A tabela à vista: os títulos e as linhas, em texto */
export const tabela = (t, alvo = "main table") => t.achar(alvo).first().evaluate((tb) => {
  const seco = (e) => e.innerText.replace(/\s+/g, " ").trim();
  return { colunas: [...tb.querySelectorAll("thead tr:last-child > *")].map(seco), linhas: [...tb.querySelectorAll("tbody tr, tfoot tr")].map((l) => [...l.children].map(seco)) };
});

/** Exportar: menu com Imprimir, planilha e CSV; os três saem. Devolve o texto do CSV */
export async function exportar(t, botao = "[data-exportar-relatorio]") {
  t.igual(await t.menu(botao), ["Imprimir (PDF)", "Planilha (Excel)", "CSV"], "itens de Exportar");
  const pdf = await t.achar("[role=menuitem]", "Imprimir").first().evaluate((e) => ({ href: (e.closest("a") ?? e.querySelector("a") ?? e).href, aba: (e.closest("a") ?? e).target }));
  t.certo(pdf.aba === "_blank", "Imprimir não abre em aba nova");
  const r = await t.ctx.request.get(pdf.href);
  t.certo(r.ok() && /pdf/.test(r.headers()["content-type"]) && (await r.body()).length > 1500, `Imprimir devolve ${r.status()} ${r.headers()["content-type"]}`);
  await t.esc();
  let csv = "";
  for (const [item, fim] of [["Planilha (Excel)", "xlsx"], ["CSV", "csv"]]) {
    await t.menu(botao);
    const [d] = await Promise.all([t.pg.waitForEvent("download", { timeout: 20_000 }), t.clicar("[role=menuitem]", item)]);
    t.certo(d.suggestedFilename().endsWith(`.${fim}`), `${item} baixa ${d.suggestedFilename()}`);
    if (fim === "csv") csv = readFileSync(await d.path(), "utf8");
    await t.esc();
  }
  return csv;
}

/** A lista de uma pílula ou engrenagem aberta */
export const painel = "[data-painel-chip]";
/** Abre a pílula, escolhe só esses valores e aplica. Devolve o texto da pílula */
export async function escolher(t, titulo, valores) {
  await t.clicar("main button[data-chip]", titulo);
  await t.achar(painel).waitFor();
  t.certo(await t.ha(`${painel} [data-chip-pesquisar]`), `a lista de ${titulo} não tem Pesquisar`);
  const todos = t.pg.locator(`${painel} [data-chip-todos]`);
  await todos.check(); await todos.uncheck();
  for (const v of valores) {
    await t.pg.fill(`${painel} [data-chip-pesquisar]`, v);
    await t.achar(`${painel} label`, v).first().locator("input").check();
  }
  await t.clicar(`${painel} [data-aplicar-chip]`);
  await t.pronta();
  return t.texto(`main button[data-chip]:has-text("${titulo}")`);
}

/** O retrato do relatório no celular: as ações ficam no botão … e a volta é a seta ao lado do título */
export const noCelular = (...cliques) => ({ menus: [], cliques: [["Mais ações", "[data-mais-do-relatorio]"], ...cliques], volta: { abrir: async (t) => { await t.clicar("[data-voltar-celular]"); } } });
