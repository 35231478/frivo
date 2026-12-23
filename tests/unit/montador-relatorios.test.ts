/**
 * O montador dos relatórios (Conta Azul, linhas 155 a 178), regras puras: agrupar em níveis, as contas (soma, média como
 * razão de somas, percentual do total, distintos), as colunas por mês, a ordem, as pílulas, a receita na URL e a tabela
 * do Exportar. O total é sempre a soma exata das linhas.
 */
import { describe, expect, it } from "vitest";
import {
  achatar, filtrar, filtrosEmTexto, marcadosDaUrl, marcadosParaUrl, marcarOpcoes, montarQuadro, receitaDaUrl, receitaParaUrl, receitaValida, tabelaDoQuadro,
  MAX_COLUNAS_POR, type Receita, type Registro,
} from "@/lib/relatorios/montador";
import { CAMPOS, CAMPOS_DE_CUSTO, camposDaFonte } from "@/lib/relatorios/fontes";
import { MODELOS, baseDaUrl, hrefModelo, modeloPorId } from "@/lib/relatorios/modelos";

const campos = CAMPOS["itens-venda"];
const reg = (chave: string, v: Registro["v"], ids: Registro["ids"] = {}): Registro => ({ chave, v, ids });
const VENDAS = [
  reg("1", { dia: "2026-03-10", venda: "Fatura 1", cliente: "Ana", vendedor: "Bruno", tipo: "Produto", item: "Filtro", quantidade: 3, bruto: 0.3, desconto: 0, liquido: 0.1 }, { venda: "v1", cliente: "c1" }),
  reg("2", { dia: "2026-01-05", venda: "Fatura 2", cliente: "Ana", vendedor: "Bruno", tipo: "Produto", item: "Gás", quantidade: 1, bruto: 10, desconto: 0, liquido: 0.2 }, { venda: "v2", cliente: "c2" }),
  reg("3", { dia: "2026-01-20", venda: "Fatura 2", cliente: "Beto", vendedor: null, tipo: "Serviço", item: "Limpeza", quantidade: 2, bruto: 50, desconto: 5, liquido: 45 }, { venda: "v2", cliente: "c3" }),
];
const receita = (r: Partial<Receita>): Receita => ({ linhas: [], colunas: ["liquido"], colunaPor: null, detalhe: false, totais: true, grafico: null, ordem: null, ...r });

describe("o quadro", () => {
  it("agrupa pelo id (dois clientes com o mesmo nome são dois), com o sem valor no fim e o total exato", () => {
    const q = montarQuadro(campos, VENDAS, receita({ linhas: ["vendedor", "cliente"], colunas: ["liquido", "quantidade", "vendas"] }));
    expect(q.titulos).toEqual(["Vendedor", "Cliente"]);
    expect(achatar(q.linhas).map((l) => [l.nivel, l.rotulo, ...l.celulas])).toEqual([
      [0, "Bruno", 0.3, 4, 2], [1, "Ana", 0.1, 3, 1], [1, "Ana", 0.2, 1, 1], [0, "Sem vendedor", 45, 2, 1], [1, "Beto", 45, 2, 1],
    ]);
    // A venda v2 tem dois itens e conta uma vez
    expect(q.total).toEqual([45.3, 6, 2]);
  });

  it("a média é soma ÷ soma e o percentual soma 100; sem base, vazio", () => {
    const q = montarQuadro(campos, VENDAS, receita({ linhas: ["tipo"], colunas: ["unitario", "percentual", "custoMedio"] }));
    expect(q.linhas.map((l) => [l.rotulo, l.celulas[0], l.celulas[2]])).toEqual([["Produto", 2.58, null], ["Serviço", 25, null]]);
    expect((q.linhas[0].celulas[1] as number) + (q.linhas[1].celulas[1] as number)).toBeCloseTo(100, 8);
    expect(q.total![0]).toBe(10.05);
  });

  it("o gráfico desenha a primeira medida em dinheiro, mesmo depois de uma contagem; sem nenhuma, a contagem", () => {
    const serie = (colunas: string[]) => montarQuadro(campos, VENDAS, receita({ linhas: ["tipo"], colunas, grafico: "barras" })).grafico!.series[0].id;
    expect(serie(["vendas", "percentual", "liquido"])).toBe("liquido");
    expect(serie(["vendas"])).toBe("vendas");
  });

  it("uma coluna por mês, em ordem, com o total no fim; o que passa do limite soma em Outros", () => {
    const q = montarQuadro(campos, VENDAS, receita({ linhas: ["tipo"], colunaPor: "mes", grafico: "linhas" }));
    expect(q.colunas.map((c) => c.titulo)).toEqual(["jan/2026", "mar/2026", "Total"]);
    expect(q.linhas.map((l) => l.celulas)).toEqual([[0.2, 0.1, 0.3], [45, 0, 45]]);
    expect(q.total).toEqual([45.2, 0.1, 45.3]);
    expect(q.grafico!.pontos).toEqual([{ rotulo: "jan/2026", valores: [45.2] }, { rotulo: "mar/2026", valores: [0.1] }]);
    const muitos = Array.from({ length: 30 }, (_, i) => reg(`m${i}`, { cliente: `C${i}`, tipo: "Produto", liquido: 1 }, { cliente: `c${i}` }));
    const m = montarQuadro(campos, muitos, receita({ linhas: ["tipo"], colunaPor: "cliente" }));
    expect(m.colunas).toHaveLength(MAX_COLUNAS_POR + 1);
    expect(m.colunas.at(-2)!.titulo).toBe("Outros");
    expect(m.linhas[0].celulas.reduce((s: number, v) => s + Number(v), 0)).toBe(60); // 30 nas colunas + 30 no total
  });

  it("a lista de registros: textos e datas viram colunas, a ordem vale para elas; sem totais, sem linha de total", () => {
    const q = montarQuadro(campos, VENDAS, receita({ colunas: ["dia", "cliente", "liquido"], ordem: { campo: "dia", dir: "asc" }, totais: false }));
    expect(q.linhas.map((l) => l.celulas[0])).toEqual(["2026-01-05", "2026-01-20", "2026-03-10"]);
    expect(q.total).toBeNull();
    const porValor = montarQuadro(campos, VENDAS, receita({ linhas: ["cliente"], colunas: ["liquido"], ordem: { campo: "liquido", dir: "desc" } }));
    expect(porValor.linhas.map((l) => l.celulas[0])).toEqual([45, 0.2, 0.1]);
  });

  it("a receita perde o que não existe na fonte ou está fora do lugar", () => {
    expect(receitaValida(campos, receita({ linhas: ["liquido", "cliente", "cliente", "xx"], colunas: ["dia", "liquido", "yy"], colunaPor: "cliente" })))
      .toMatchObject({ linhas: ["cliente"], colunas: ["liquido"], colunaPor: null });
  });
});

describe("as pílulas e a URL", () => {
  it("a lista vem de antes do filtro; o marcado que não está no período continua valendo", () => {
    const f = filtrar(campos, VENDAS, { vendedor: ["Bruno"] });
    expect(f.registros.map((r) => r.chave)).toEqual(["1", "2"]);
    expect(f.filtros.find((x) => x.id === "vendedor")).toEqual({ id: "vendedor", titulo: "Vendedor", marcados: ["Bruno"], opcoes: [{ valor: "Bruno", rotulo: "Bruno" }, { valor: "sem", rotulo: "Sem vendedor" }] });
    const fora = filtrar(campos, VENDAS, { cliente: ["c99"] });
    expect(fora.registros).toEqual([]);
    expect(filtrosEmTexto(fora.filtros)).toEqual(["Cliente: Fora do período"]);
    expect(filtrar(campos, VENDAS, { vendedor: ["Bruno", "sem"] }).filtros.find((x) => x.id === "vendedor")!.marcados).toBeNull();
    expect(marcarOpcoes([{ valor: "a", rotulo: "A" }], ["b"], () => "Bê")).toEqual({ opcoes: [{ valor: "a", rotulo: "A" }, { valor: "b", rotulo: "Bê" }], marcados: ["b"] });
  });

  it("vai e volta: o nome com vírgula, e só o que muda da receita do modelo", () => {
    expect(marcadosDaUrl({ f_cliente: marcadosParaUrl(["Silva, Filhos", "b"])!, mes: "2026-01" })).toEqual({ cliente: ["Silva, Filhos", "b"] });
    const padrao = receita({ linhas: ["cliente"], grafico: "barras" });
    const nova = { ...padrao, linhas: ["vendedor", "cliente"], grafico: null, totais: false, ordem: { campo: "liquido", dir: "desc" as const } };
    const url = Object.fromEntries(Object.entries(receitaParaUrl(nova, padrao)).filter(([, v]) => v !== null)) as Record<string, string>;
    expect(url).toEqual({ linhas: "vendedor,cliente", grafico: "nao", totais: "0", ordem: "liquido:desc" });
    expect(receitaDaUrl(url, padrao)).toEqual(nova);
    expect(Object.values(receitaParaUrl(padrao, padrao)).every((v) => v === null)).toBe(true);
  });
});

describe("o Exportar e os modelos", () => {
  it("a tabela leva os níveis, a data como na tela e o total", () => {
    const t = tabelaDoQuadro(montarQuadro(campos, VENDAS, receita({ colunas: ["dia", "item", "liquido"], ordem: { campo: "dia", dir: "asc" } })), { titulo: "T", filtros: ["Competência: 2026"], arquivo: "t-2026" });
    expect(t.secoes[0].linhas[0].celulas).toEqual(["05/01/2026", "Gás", 0.2]);
    expect(t.secoes[0].linhas.at(-1)).toMatchObject({ celulas: ["Total (3)", null, 45.3], estilo: "total" });
  });

  it("cada modelo usa só campos da fonte dele, com título e descrição curtos e id único", () => {
    expect(new Set(MODELOS.map((m) => m.id)).size).toBe(MODELOS.length);
    for (const m of MODELOS) {
      expect(receitaValida(CAMPOS[m.fonte], m.receita), m.id).toEqual(m.receita);
      expect(m.sub.length, m.id).toBeLessThan(110);
      for (const a of m.agrupamentos ?? []) expect(receitaValida(CAMPOS[m.fonte], { ...m.receita, linhas: a.linhas }).linhas, `${m.id} ${a.id}`).toEqual(a.linhas);
      expect(hrefModelo(m.id)).toBe(`/financeiro/relatorios/consulta?modelo=${m.id}`);
    }
    expect(modeloPorId("nada")).toBeNull();
    expect([baseDaUrl("baixa"), baseDaUrl("x"), baseDaUrl(null, "baixa")]).toEqual(["baixa", "vencimento", "baixa"]);
  });

  it("quem não vê custo de compra não tem os campos do custo", () => {
    const ids = camposDaFonte("itens-venda", false).map((c) => c.id);
    for (const c of CAMPOS_DE_CUSTO) expect(ids).not.toContain(c);
    expect(camposDaFonte("itens-venda", true).map((c) => c.id)).toEqual(expect.arrayContaining(CAMPOS_DE_CUSTO));
  });
});
