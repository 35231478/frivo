/**
 * Contas a receber, PR 6: as regras puras da lista (lib/financeiro/lista-receber.ts):
 *  - a ordem da URL e o orderBy do banco (vazias no fim, o desempate de sempre);
 *  - a ordem pela regra (situação pela urgência, a receber pelo saldo, forma pelo nome; vazias no fim);
 *  - "A receber" com "—" na cancelada, na perda e na renegociada;
 *  - a preferência das colunas de antes, trazida para as novas;
 *  - a origem do filtro (o where de cada uma; a que não existe não filtra).
 */
import { describe, expect, it } from "vitest";
import {
  COLUNAS_DESLIGADAS_RECEBER, ORDEM_NA_REGRA, ORIGENS_RECEBER, ROTULO_ORIGEM_FILTRO, condOrigemReceber, lerOrdemReceber,
  migrarPreferenciaReceber, ordemNoBanco, ordenarNaRegra, valorAReceber,
} from "@/lib/financeiro/lista-receber";

const AGORA = new Date("2026-11-15T15:00:00.000Z");
const d = (iso: string) => `${iso}T00:00:00.000Z`;
const linha = (id: string, o: Record<string, unknown> = {}) => ({ id, status: "A_RECEBER", valor: 100, valorRecebido: 0, dataVencimento: d("2026-11-20"), formaPagamento: null as string | null, ...o });

describe("ordem", () => {
  it("a da URL, com o padrão vencimento asc; chave ou direção desconhecida volta ao padrão", () => {
    expect(lerOrdemReceber({})).toEqual({ chave: "vencimento", dir: "asc" });
    expect(lerOrdemReceber({ ordem: "total", dir: "desc" })).toEqual({ chave: "total", dir: "desc" });
    expect(lerOrdemReceber({ ordem: "valor; drop", dir: "x" })).toEqual({ chave: "vencimento", dir: "asc" });
    expect([...ORDEM_NA_REGRA].sort()).toEqual(["aReceber", "forma", "parcela", "situacao"]);
  });

  it("orderBy do banco: a coluna, vazias no fim, e o desempate (vencimento, a mais nova, id)", () => {
    const desempate = [{ dataVencimento: "asc" }, { criadoEm: "desc" }, { id: "asc" }];
    expect(ordemNoBanco({ chave: "vencimento", dir: "asc" })).toEqual(desempate);
    expect(ordemNoBanco({ chave: "vencimento", dir: "desc" })).toEqual([{ dataVencimento: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }, { id: "asc" }]);
    expect(ordemNoBanco({ chave: "total", dir: "desc" })).toEqual([{ valor: "desc" }, ...desempate]);
    expect(ordemNoBanco({ chave: "previsao", dir: "asc" })).toEqual([{ previsaoRecebimento: { sort: "asc", nulls: "last" } }, ...desempate]);
    expect(ordemNoBanco({ chave: "resumo", dir: "asc" })).toEqual([{ descricao: "asc" }, ...desempate]);
  });

  it("situação pela urgência: a vencida há mais tempo primeiro, vence hoje, a vencer, prevista, recebida…; desc inverte", () => {
    const ls = [
      linha("receb", { status: "RECEBIDO" }),
      linha("aVencer"),
      linha("venc5", { status: "ATRASADO", dataVencimento: d("2026-11-10") }),
      linha("hoje", { dataVencimento: d("2026-11-15") }),
      linha("venc30", { status: "ATRASADO", dataVencimento: d("2026-10-16") }),
      linha("prev", { status: "PREVISTO" }),
      linha("canc", { status: "CANCELADO" }),
    ];
    const ids = (o: "asc" | "desc") => ordenarNaRegra(ls, { chave: "situacao", dir: o }, AGORA).map((c) => c.id);
    expect(ids("asc")).toEqual(["venc30", "venc5", "hoje", "aVencer", "prev", "receb", "canc"]);
    expect(ids("desc")).toEqual(["canc", "receb", "prev", "aVencer", "hoje", "venc5", "venc30"]);
  });

  it("a receber pelo saldo, com '—' (cancelada, perda, renegociada) no fim nos dois sentidos; empate fica na ordem de chegada", () => {
    const ls = [
      linha("a", { valor: 300, valorRecebido: 100 }), // falta 200
      linha("canc", { status: "CANCELADO", valor: 999 }),
      linha("b", { valor: 50 }),
      linha("c", { valor: 200 }),
      linha("perda", { status: "PERDA", valor: 999 }),
    ];
    expect(ordenarNaRegra(ls, { chave: "aReceber", dir: "asc" }, AGORA).map((c) => c.id)).toEqual(["b", "a", "c", "canc", "perda"]);
    expect(ordenarNaRegra(ls, { chave: "aReceber", dir: "desc" }, AGORA).map((c) => c.id)).toEqual(["a", "c", "b", "canc", "perda"]);
  });

  it("forma pelo nome que a tela mostra; sem forma no fim", () => {
    const ls = [linha("sem"), linha("pix", { formaPagamento: "PIX" }), linha("bol", { formaPagamento: "BOLETO" })];
    expect(ordenarNaRegra(ls, { chave: "forma", dir: "asc" }, AGORA).map((c) => c.id)).toEqual(["bol", "pix", "sem"]);
    expect(ordenarNaRegra(ls, { chave: "forma", dir: "desc" }, AGORA).map((c) => c.id)).toEqual(["pix", "bol", "sem"]);
  });

  it("valorAReceber: o saldo; null na cancelada, na perda e na renegociada; 0 na recebida", () => {
    expect(valorAReceber({ status: "A_RECEBER", valor: 300, valorRecebido: 100 })).toBe(200);
    expect(valorAReceber({ status: "RECEBIDO", valor: 300, valorRecebido: 300 })).toBe(0);
    for (const status of ["CANCELADO", "PERDA", "RENEGOCIADO"]) expect(valorAReceber({ status, valor: 300 })).toBeNull();
  });
});

describe("preferência das colunas de antes", () => {
  it("larguras: Valor vira Total, Em aberto vira A receber; Cliente e Descrição não têm par", () => {
    expect(migrarPreferenciaReceber({ larguras: { valor: 150, emAberto: 120, cliente: 300, descricao: 280, vencimento: 110 } })).toEqual({
      larguras: { total: 150, aReceber: 120, vencimento: 110 },
    });
  });

  it("escondidas: as desligadas de agora + as que ele escondia; a Categoria que ele tinha ligado continua ligada", () => {
    const tinhaCategoria = migrarPreferenciaReceber({ larguras: {}, ocultas: ["situacao", "emAberto", "cliente"] })!;
    expect([...tinhaCategoria.ocultas!].sort()).toEqual(["aReceber", "centro", "competencia", "numero", "previsao", "situacao"]);
    const semCategoria = migrarPreferenciaReceber({ larguras: {}, ocultas: ["categoria"] })!;
    expect([...semCategoria.ocultas!].sort()).toEqual([...COLUNAS_DESLIGADAS_RECEBER].sort());
  });

  it("nada a trazer (sem largura e sem escondidas; a ordem antiga não vem): null", () => {
    expect(migrarPreferenciaReceber({ larguras: {} })).toBeNull();
    expect(migrarPreferenciaReceber({ larguras: { cliente: 300 }, ordem: ["cliente", "valor"] })).toBeNull();
  });
});

describe("origem do filtro", () => {
  it("as sete, com os rótulos da tela; cada uma tem o where; a que não existe não filtra", () => {
    expect(ORIGENS_RECEBER.map((o) => ROTULO_ORIGEM_FILTRO[o])).toEqual(["Lançamento manual", "Contrato", "Fatura", "OS ou orçamento", "Renegociação", "Repetição", "Obra"]);
    for (const o of ORIGENS_RECEBER) expect(condOrigemReceber(o)).not.toBeNull();
    expect(condOrigemReceber("XYZ")).toBeNull();
    expect(condOrigemReceber("")).toBeNull();
  });

  it("a parcela vem pela origem do lançamento (contrato), e a medição avulsa é 'OS ou orçamento'", () => {
    expect(condOrigemReceber("CONTRATO")).toEqual({ OR: [
      { medicaoId: null, orcamentoId: null, contratoId: { not: null } },
      { lancamento: { is: { medicaoId: null, orcamentoId: null, contratoId: { not: null } } } },
    ] });
    expect(JSON.stringify(condOrigemReceber("OS_ORCAMENTO"))).toContain('"avulsa":true');
    expect(JSON.stringify(condOrigemReceber("MEDICAO"))).toContain('"avulsa":false');
  });
});
