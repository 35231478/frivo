/**
 * Clicar no número de um relatório somado abre a lista dos registros que o formam (lib/relatorios/registros.ts). O teste
 * segue o endereço de cada número de volta aos registros, com as regras da própria lista: o total tem de ser o mesmo.
 */
import { describe, expect, it } from "vitest";
import { achatar, filtrar, marcadosDaUrl, montarQuadro, receitaDaUrl, type FiltroMontado, type Receita, type Registro } from "@/lib/relatorios/montador";
import { CAMPOS, type Fonte } from "@/lib/relatorios/fontes";
import { modeloPorId, LIVRES } from "@/lib/relatorios/modelos";
import { hrefDaAnalise, hrefDosRegistros, medidaAbreRegistros, SEPARADOR_NIVEL } from "@/lib/relatorios/registros";

const ANO = { tipo: "ano" as const, mes: null, de: null, ate: null, ref: null, dias: { de: "2026-01-01", ate: "2026-12-31" }, rotulo: "2026" };
const receita = (r: Partial<Receita>): Receita => ({ linhas: [], colunas: ["liquido"], colunaPor: null, detalhe: false, totais: true, grafico: null, ordem: null, ...r });
const venda = (n: number, dia: string, cliente: string, vendedor: string | null, liquido: number, vencido = 0): Registro => ({
  chave: `v${n}`, ids: { venda: `v${n}`, cliente: `id-${cliente}`, vendedor: vendedor && `id-${vendedor}` },
  v: { dia, venda: `Fatura ${n}`, cliente, vendedor, liquido, vencido, recebido: liquido - vencido, bruto: liquido, desconto: 0 },
});
// "Silva, Souza e Cia" tem vírgula no nome: o id e o valor vão codificados
const VENDAS = [
  venda(1, "2026-01-31", "Ana", "Bruno", 100.1, 20), venda(2, "2026-02-01", "Ana", "Bruno", 50.05), venda(3, "2026-02-28", "Silva, Souza e Cia", null, 10, 10),
  venda(4, "2026-12-31", "Beto", "Clara", 0.01), venda(5, "2026-02-14", "Beto", null, 7.77),
];

/** O que a lista mostra no endereço: os registros do período, das pílulas, e o total da coluna */
function abrir(fonte: Fonte, href: string, todos: readonly Registro[]) {
  const sp = Object.fromEntries(new URL(href, "http://x").searchParams), modelo = modeloPorId(sp.modelo)!;
  expect(modelo.fonte).toBe(fonte);
  const doPeriodo = todos.filter((r) => (!sp.de || String(r.v.dia) >= sp.de) && (!sp.ate || String(r.v.dia) <= sp.ate));
  const { registros } = filtrar(CAMPOS[fonte], doPeriodo, marcadosDaUrl(sp));
  return { sp, quadro: montarQuadro(CAMPOS[fonte], registros, receitaDaUrl(sp, modelo.receita)) };
}
const totalDe = (q: ReturnType<typeof montarQuadro>, medida: string) => (medida === "vendas" ? q.registros : q.total![q.colunas.findIndex((c) => c.id === medida)]);

describe("o número abre os registros dele", () => {
  it("cada valor de cada nível e o total batem com o total da lista", () => {
    const linhas = ["vendedor", "cliente"], medidas = ["vendas", "liquido", "vencido", "recebido"];
    const q = montarQuadro(CAMPOS.vendas, VENDAS, receita({ linhas, colunas: medidas }));
    let conferidos = 0;
    for (const l of [...achatar(q.linhas), null]) medidas.forEach((medida, i) => {
      const valor = (l ? l.celulas : q.total!)[i] as number;
      const campos = Object.fromEntries((l?.chave.split(SEPARADOR_NIVEL) ?? []).map((k, n) => [linhas[n], k]));
      expect(totalDe(abrir("vendas", hrefDosRegistros({ fonte: "vendas", periodo: ANO, campos, medida, valor })!, VENDAS).quadro, medida), `${l?.rotulo ?? "Total"} ${medida}`).toBe(valor);
      conferidos += 1;
    });
    expect(conferidos).toBe((3 + 4 + 1) * 4);
  });

  it("o mês vira o período da lista, sem passar do período do relatório", () => {
    const periodo = { ...ANO, tipo: "intervalo" as const, de: "2026-01-15", ate: "2026-02-20", dias: { de: "2026-01-15", ate: "2026-02-20" } };
    const mes = (m: string) => abrir("vendas", hrefDosRegistros({ fonte: "vendas", periodo, campos: { mes: m }, medida: "liquido", valor: 1 })!, VENDAS);
    expect(mes("2026-01").sp).toMatchObject({ de: "2026-01-15", ate: "2026-01-31" });
    expect(mes("2026-02").sp).toMatchObject({ de: "2026-02-01", ate: "2026-02-20" });
    expect(totalDe(mes("2026-02").quadro, "liquido")).toBe(57.82);
    expect(abrir("vendas", hrefDosRegistros({ fonte: "vendas", periodo: ANO, campos: { dia: "2026-02-14" }, medida: "liquido", valor: 1 })!, VENDAS).quadro.registros).toBe(1);
  });

  it("as pílulas, a data e o que o relatório fixa continuam na lista; a medida entra na lista e a ordena", () => {
    const filtros: FiltroMontado[] = [{ id: "cidade", titulo: "Cidade", opcoes: [], marcados: ["Belém"] }, { id: "situacao", titulo: "Situação", opcoes: [], marcados: null }];
    const itens = new URL(hrefDosRegistros({ fonte: "itens-venda", periodo: ANO, filtros, fixos: { tipo: ["Produto"] }, campos: { item: "p1" }, medida: "vencido", valor: 5 })!, "http://x").searchParams;
    expect(Object.fromEntries(itens)).toMatchObject({ modelo: "livre-itens-venda", periodo: "ano", f_cidade: "Bel%C3%A9m", f_tipo: "Produto", f_item: "p1", ordem: "vencido:desc" });
    expect(itens.get("colunas")!.split(",")).toContain("vencido");
    expect(itens.has("f_situacao")).toBe(false);
    const contas = new URL(hrefDosRegistros({ fonte: "lancamentos", periodo: ANO, base: "competencia", campos: { lado: "pagar", pessoa: null }, medida: "aberto", valor: -5 })!, "http://x").searchParams;
    expect(Object.fromEntries(contas)).toMatchObject({ modelo: "livre-lancamentos", base: "competencia", f_lado: "pagar", f_pessoa: "sem", ordem: "aberto:asc" });
  });

  it("sem lista com o mesmo total, sem endereço: campo sem pílula e registro sem data; média, percentual e saldo não abrem", () => {
    expect(hrefDosRegistros({ fonte: "vendas", periodo: ANO, campos: { venda: "Fatura 1" } })).toBeNull();
    expect(hrefDosRegistros({ fonte: "lancamentos", periodo: ANO, campos: { dia: "" } })).toBeNull();
    expect(["liquido", "vendas"].map((m) => medidaAbreRegistros("vendas", m))).toEqual([true, true]);
    // A contagem de outra coisa que não a linha da lista não abre: 12 vendas seriam 15 itens
    expect(medidaAbreRegistros("vendas", "clientes")).toBe(false);
    expect(medidaAbreRegistros("itens-venda", "vendas")).toBe(false);
    expect(medidaAbreRegistros("itens-compra", "notas")).toBe(false);
    expect(medidaAbreRegistros("lancamentos", "lancamentos")).toBe(true);
    expect(["percentual", "ticket", "atraso"].map((m) => medidaAbreRegistros("vendas", m))).toEqual([false, false, false]);
    expect(medidaAbreRegistros("caixa", "saldo")).toBe(false);
    // Toda fonte tem a lista de destino
    expect(LIVRES.map((m) => m.id).sort()).toEqual(Object.keys(CAMPOS).map((f) => `livre-${f}`).sort());
  });

  it("as análises por categoria e por centro abrem os lançamentos da própria análise", () => {
    const q = (o: Parameters<typeof hrefDaAnalise>[0]) => Object.fromEntries(new URL(hrefDaAnalise(o), "http://x").searchParams);
    const filtros: FiltroMontado[] = [{ id: "centro", titulo: "Centro de custo", opcoes: [], marcados: ["c1", "c2"] }];
    expect(q({ periodo: ANO, base: "baixa", filtros, tipo: "despesas", categoria: "cat1", mes: "2026-02" }))
      .toEqual({ visao: "lancamentos", base: "baixa", f_centro: "c1,c2", f_categoria: "cat1", tipo: "despesas", de: "2026-02-01", ate: "2026-02-28" });
    // O centro da linha vale no lugar da pílula; sem categoria e sem centro também abrem
    expect(q({ periodo: ANO, base: "competencia", filtros, centro: null, categoria: null })).toEqual({ visao: "lancamentos", f_centro: "sem", f_categoria: "sem", periodo: "ano" });
  });
});
