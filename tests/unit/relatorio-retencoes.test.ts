/**
 * 17/12, item 6 — o relatório de retenções e a DRE (regras puras):
 *  - por mês (os 12 do ano ou só o pedido), por cliente (do maior total) e as faturas por data, com os totais no centavo;
 *  - o período filtra pela competência; ano e mês inválidos voltam ao padrão;
 *  - o Excel tem as três abas, com cabeçalho, linhas e total;
 *  - na DRE, a receita bruta vira o valor da nota, as retenções saem em Deduções (grupo próprio, imposto a imposto) e o
 *    resultado não muda.
 */
import { describe, expect, it } from "vitest";
import { calcularRetencoes } from "@/lib/financeiro/retencoes";
import {
  categoriasDeRetencao, diasDoPeriodo, hrefExportarRetencoes, hrefRetencoes, lerAnoRetencoes, lerMesRetencoes, montarRelatorioRetencoes,
  movimentosDeRetencao, planilhaRetencoes, ROTULO_GRUPO_RETENCOES_DRE, rotuloLancamento, type ItemRetencao,
  brutoDoItem, descontoDoItem, liquidoDoItem, lerFiltroRetencoes, rotuloNotaDoItem, situacaoDoItem,
} from "@/lib/financeiro/relatorio-retencoes";
import { montarDre } from "@/lib/financeiro/dre";

const item = (p: { id: string; dia: string; cliente: string; base: number; r: Parameters<typeof calcularRetencoes>[1] }): ItemRetencao => {
  const d = calcularRetencoes(p.base, p.r);
  return {
    contaId: `cr-${p.id}`, medicaoId: p.id, numero: `MED-${p.id}`, dia: p.dia, clienteId: p.cliente, cliente: `Cliente ${p.cliente}`,
    categoriaId: "catServ", centroCustoId: null, base: d.bruto, linhas: d.linhas, total: d.total,
  };
};
const ITENS = [
  item({ id: "1", dia: "2026-03-10", cliente: "A", base: 1000, r: { ir: 1.5, pis: 0.65, cofins: 3, csll: 1 } }), // 61,50
  item({ id: "2", dia: "2026-03-20", cliente: "B", base: 3000, r: { iss: 5 } }), // 150,00
  item({ id: "3", dia: "2026-07-05", cliente: "A", base: 333.33, r: { ir: 1.5, inss: 11 } }), // 5,00 + 36,67
  item({ id: "4", dia: "2025-12-31", cliente: "A", base: 9999, r: { iss: 5 } }), // outro ano: fora
];

describe("Relatório de retenções", () => {
  it("ano todo: 12 meses, por cliente do maior total e as faturas por data, no centavo", () => {
    const r = montarRelatorioRetencoes(2026, null, ITENS);
    expect(r.porMes).toHaveLength(12);
    expect(r.porMes[2]).toMatchObject({ mes: 3, faturas: 2, base: 4000, total: 211.5 });
    expect(r.porMes[2].valores).toMatchObject({ iss: 150, ir: 15, pis: 6.5, cofins: 30, csll: 10, inss: 0 });
    expect(r.porMes[6]).toMatchObject({ mes: 7, total: 41.67 });
    expect(r.porMes[6].valores).toMatchObject({ ir: 5, inss: 36.67 });
    expect(r.porMes[0]).toMatchObject({ faturas: 0, total: 0 });
    expect(r.porCliente.map((c) => [c.cliente, c.faturas, c.total])).toEqual([["Cliente B", 1, 150], ["Cliente A", 2, 103.17]]);
    expect(r.itens.map((i) => i.numero)).toEqual(["MED-1", "MED-2", "MED-3"]);
    expect(r.totais).toMatchObject({ faturas: 3, total: 253.17, base: 4333.33 });
  });

  it("um mês só: a linha do mês e só as faturas dele", () => {
    const r = montarRelatorioRetencoes(2026, 7, ITENS);
    expect(r.porMes.map((m) => m.mes)).toEqual([7]);
    expect(r.itens.map((i) => i.numero)).toEqual(["MED-3"]);
    expect(r.totais.total).toBe(41.67);
  });

  it("ano e mês do pedido; período em dias; endereços", () => {
    expect(lerAnoRetencoes("2025", 2026)).toBe(2025);
    expect(lerAnoRetencoes("abc", 2026)).toBe(2026);
    expect(lerAnoRetencoes("1999", 2026)).toBe(2026);
    expect(lerMesRetencoes("2")).toBe(2);
    expect(lerMesRetencoes("13")).toBeNull();
    expect(lerMesRetencoes(undefined)).toBeNull();
    expect(diasDoPeriodo(2024, 2)).toEqual({ de: "2024-02-01", ate: "2024-02-29" });
    expect(diasDoPeriodo(2026, null)).toEqual({ de: "2026-01-01", ate: "2026-12-31" });
    expect(hrefRetencoes({ ano: 2026, mes: 3 })).toBe("/financeiro/relatorios/retencoes?ano=2026&mes=3");
    expect(hrefExportarRetencoes({ ano: 2026 })).toBe("/api/financeiro/relatorios/retencoes?ano=2026");
  });

  it("Excel: a lista das notas (o formato do Conta Azul), por mês e por cliente, com cabeçalho, linhas e total", () => {
    const abas = planilhaRetencoes(montarRelatorioRetencoes(2026, null, ITENS));
    expect(abas.map((a) => a.nome)).toEqual(["Notas", "Por mês", "Por cliente"]);
    // a fatura com o nome do resto do sistema ("Fatura 2026-0210", sem o MED-); a avulsa, o nº da conta
    expect([rotuloLancamento({ medicaoId: "m", numero: "MED-2026-0210" }), rotuloLancamento({ medicaoId: null, numero: "CR-0042" })]).toEqual(["Fatura 2026-0210", "CR-0042"]);
    expect(abas[0].linhas[0]).toEqual(["Data", "Nota fiscal", "Venda", "Cliente", "Valor bruto", "Desconto", "COFINS", "CSLL", "INSS", "IRRF", "ISS retido", "PIS", "Total de impostos retidos", "Valor líquido"]);
    expect(abas[0].linhas[1]).toEqual(["10/03/2026", "Sem nota", "Fatura 1", "Cliente A", 1000, 0, 30, 10, 0, 15, 0, 6.5, 61.5, 938.5]);
    expect(abas[0].linhas.at(-1)).toEqual(["Total", "", "", "", 4333.33, 0, 30, 10, 36.67, 20, 150, 6.5, 253.17, 4080.16]);
    expect(abas[1].linhas[0]).toEqual(["Mês", "Lançamentos", "Valor das notas", "ISS retido", "IR", "PIS", "COFINS", "CSLL", "INSS", "Total retido"]);
    expect(abas[1].linhas[3]).toEqual(["Março/2026", 2, 4000, 150, 15, 6.5, 30, 10, 0, 211.5]);
    expect(abas[1].linhas.at(-1)).toEqual(["Total", 3, 4333.33, 150, 20, 6.5, 30, 10, 36.67, 253.17]);
    expect(abas[2].linhas[1]).toEqual(["Cliente B", 1, 3000, 150, 0, 0, 0, 0, 0, 150]);
    // A receita avulsa (Nova receita, sem fatura) sai com o nº da conta
    const avulsa = planilhaRetencoes(montarRelatorioRetencoes(2026, null, [{ ...ITENS[0], medicaoId: null, numero: "CR-0042" }]));
    expect(avulsa[0].linhas[1].slice(1, 3)).toEqual(["Sem nota", "CR-0042"]);
  });

  it("nota fiscal da linha: as emitidas com o número; senão a situação mais adiantada", () => {
    const n = (...notas: { numero: string | null; status: string }[]) => ({ notas });
    expect(rotuloNotaDoItem(n({ numero: "28732", status: "CONCLUIDO" }), )).toBe("NFS-e 28732");
    expect(rotuloNotaDoItem(n({ numero: "1", status: "CONCLUIDO" }, { numero: "2", status: "CONCLUIDO" }))).toBe("NFS-e 1, 2");
    expect([situacaoDoItem(n({ numero: null, status: "REJEITADO" }, { numero: null, status: "PROCESSANDO" })), rotuloNotaDoItem(n({ numero: null, status: "REJEITADO" }))]).toEqual(["transmissao", "Com falha"]);
    expect([situacaoDoItem(n()), situacaoDoItem({})]).toEqual(["sem", "sem"]);
    expect(situacaoDoItem(n({ numero: "9", status: "CANCELADO" }))).toBe("canceladas");
  });

  it("filtros: situação da nota e cliente (inválidos não filtram); os clientes do período ficam no filtro", () => {
    const comNota = ITENS.map((i, k) => (k === 0 ? { ...i, notas: [{ numero: "10", status: "CONCLUIDO" }] } : i));
    const r = montarRelatorioRetencoes(2026, null, comNota, lerFiltroRetencoes({ situacao: "emitidas" }));
    expect(r.itens.map((i) => i.contaId)).toEqual([comNota[0].contaId]);
    expect(r.totais).toMatchObject({ faturas: 1, total: 61.5 });
    expect(r.clientes.map((c) => c.nome)).toEqual(["Cliente A", "Cliente B"]);
    expect(montarRelatorioRetencoes(2026, null, comNota, lerFiltroRetencoes({ cliente: "B" })).itens).toHaveLength(1);
    expect(lerFiltroRetencoes({ situacao: "xyz", cliente: "  " })).toEqual({ situacao: null, cliente: null });
    // bruto, desconto e líquido por linha
    const it = { ...ITENS[0], bruto: 1100, desconto: 100 };
    expect([brutoDoItem(it), descontoDoItem(it), liquidoDoItem(it), brutoDoItem(ITENS[0])]).toEqual([1100, 100, 938.5, 1000]);
  });
});

describe("DRE com as retenções em Deduções", () => {
  const categorias = [
    { id: "g301", nome: "Receitas de serviços", grupo: true, codigo: "3.01" },
    { id: "catServ", nome: "Manutenção", grupoId: "g301" },
  ];
  // A conta da fatura 1 entrou pelo líquido (938,50); a 2, por 2.850,00
  const contas = [
    { tipo: "ENTRADA" as const, dia: "2026-03-10", valor: 938.5, categoriaId: "catServ" },
    { tipo: "ENTRADA" as const, dia: "2026-03-20", valor: 2850, categoriaId: "catServ" },
  ];
  const secao = (d: ReturnType<typeof montarDre>, s: string) => (d.linhas.find((l) => l.tipo === "secao" && l.secao.secao === s) as any)?.secao;
  const resultado = (d: ReturnType<typeof montarDre>) => (d.linhas.find((l) => l.tipo === "resultado" && l.resultado === "RESULTADO_LIQUIDO") as any).valores;

  it("receita bruta pelo valor da nota, deduções imposto a imposto, resultado igual", () => {
    const sem = montarDre({ ano: 2026, movimentos: contas, categorias });
    const com = montarDre({ ano: 2026, movimentos: [...contas, ...movimentosDeRetencao(ITENS.slice(0, 2))], categorias: [...categorias, ...categoriasDeRetencao()] });
    expect(secao(sem, "RECEITA_BRUTA").valores[2]).toBe(3788.5);
    expect(secao(com, "RECEITA_BRUTA").valores[2]).toBe(4000);
    const ded = secao(com, "DEDUCOES");
    expect(ded.valores[2]).toBe(-211.5);
    // dentro da numeração da DRE: "02.1 Retenções na fonte (pelo cliente)"
    expect(ded.grupos.map((g: any) => g.rotulo)).toEqual([`02.1 ${ROTULO_GRUPO_RETENCOES_DRE}`]);
    expect(ded.grupos[0].categorias.map((c: any) => [c.rotulo, c.valores[2]])).toEqual([
      ["COFINS", -30], ["CSLL", -10], ["IR", -15], ["ISS retido", -150], ["PIS", -6.5],
    ]);
    expect(resultado(com)).toEqual(resultado(sem));
  });

  it("filtro de centro de custo vale para as retenções (vão no centro da conta)", () => {
    const comCentro = ITENS.slice(0, 1).map((i) => ({ ...i, centroCustoId: "ccA" }));
    const d = montarDre({ ano: 2026, movimentos: movimentosDeRetencao(comCentro), categorias: [...categorias, ...categoriasDeRetencao()], centro: "ccB" });
    expect(d.quantidade).toBe(0);
  });
});
