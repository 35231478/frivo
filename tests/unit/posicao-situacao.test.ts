/**
 * Frente E, itens 6 e 9 — as regras puras: a posição por cliente ou fornecedor (agrupamento, ordem, centavos, busca e
 * o fornecedor escrito igual), a situação de cada contrato e as etapas e a taxa de aprovação dos orçamentos, e as
 * tabelas do Exportar.
 */
import { describe, expect, it } from "vitest";
import type { ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import { arquivoPosicao, hrefPosicao, ladoPosicaoDaUrl, montarPosicao, tabelaPosicao } from "@/lib/financeiro/posicao-contas";
import { montarSituacaoContratos, situacaoDe, tabelaSituacaoContratos } from "@/lib/financeiro/situacao-contratos";
import { montarSituacaoOrcamentos, motivosDosPerdidos, tabelaSituacaoOrcamentos } from "@/lib/financeiro/situacao-orcamentos";

const HOJE = "2026-12-21";
let n = 0;
const parcela = (p: Partial<ParcelaRelacao>): ParcelaRelacao => ({
  id: `p${++n}`, lado: "receber", data: "", descricao: "", nome: "Cliente", pessoa: "c1", vencimento: HOJE, aberto: 0, baixado: 0, perda: 0, href: "", ...p,
});

describe("Posição de contas por cliente/fornecedor", () => {
  const parcelas = [
    parcela({ nome: "Ária", pessoa: "c1", vencimento: "2026-12-01", aberto: 10_010 }),
    parcela({ nome: "Ária", pessoa: "c1", vencimento: "2026-12-21", aberto: 20, baixado: 500 }),
    parcela({ nome: "Bela", pessoa: "c2", vencimento: null, aberto: 10_030 }),
    parcela({ nome: "—", pessoa: null, vencimento: "2026-11-01", aberto: 99_999 }),
    parcela({ lado: "pagar", nome: "Outro lado", pessoa: "f1", aberto: 1 }),
  ];
  it("um por pessoa, quem mais tem em aberto primeiro e o sem cliente no fim; vencido antes de hoje; sem erro de centavos", () => {
    const p = montarPosicao({ parcelas, lado: "receber", hoje: HOJE });
    expect(p.linhas.map((l) => [l.nome, l.contas, l.vencido, l.aVencer, l.emAberto, l.baixado, l.maiorAtraso, l.proximo])).toEqual([
      // Empate no em aberto: pelo nome
      ["Ária", 2, 100.1, 0.2, 100.3, 5, 20, "2026-12-21"],
      ["Bela", 1, 0, 100.3, 100.3, 0, null, null],
      ["Sem cliente", 1, 999.99, 0, 999.99, 0, 50, null],
    ]);
    expect(p.total).toMatchObject({ contas: 4, emAbertoQtd: 4, vencido: 1100.09, aVencer: 100.5, emAberto: 1200.59, baixado: 5 });
  });

  it("a busca sem acento; o lado da URL dentro dos permitidos; o endereço e o arquivo", () => {
    expect(montarPosicao({ parcelas, lado: "receber", hoje: HOJE, busca: "aria" }).linhas.map((l) => l.nome)).toEqual(["Ária"]);
    expect(ladoPosicaoDaUrl("pagar", ["receber"])).toBe("receber");
    expect(ladoPosicaoDaUrl("pagar", ["receber", "pagar"])).toBe("pagar");
    expect(hrefPosicao({ lado: "pagar", busca: "gás", periodo: "todos" }, "xlsx")).toBe("/api/financeiro/relatorios/posicao-contas?formato=xlsx&lado=pagar&busca=g%C3%A1s&periodo=todos");
    expect(arquivoPosicao("pagar", { de: "2026-01-01", ate: "2026-12-31" })).toBe("posicao-fornecedores-2026");
    expect(arquivoPosicao("receber", null)).toBe("posicao-clientes");
  });

  it("o Exportar: a perda só no receber; a linha do total", () => {
    const r = tabelaPosicao(montarPosicao({ parcelas, lado: "receber", hoje: HOJE }), { rotuloPeriodo: "Todo o período", arquivo: "x" });
    expect(r.secoes[0].colunas.map((c) => c.titulo)).toContain("Perda");
    expect(r.secoes[0].linhas.at(-1)!.celulas.slice(0, 6)).toEqual(["Total", 4, 1100.09, 100.5, 1200.59, 5]);
    const p = tabelaPosicao(montarPosicao({ parcelas, lado: "pagar", hoje: HOJE }), { rotuloPeriodo: "2026", busca: "out", arquivo: "x" });
    expect(p.secoes[0].colunas.map((c) => c.titulo)).not.toContain("Perda");
    expect(p.filtros).toEqual(["Vencimento: 2026", "Fornecedor: out"]);
  });
});

describe("Situação dos contratos", () => {
  const contratos = [
    { id: "k1", numero: "7", cliente: "A", status: "ATIVO", valorMensal: 100 },
    { id: "k2", numero: "12", cliente: "B", status: "ATIVO", valorMensal: null },
    { id: "k3", numero: "3", cliente: "C", status: "ENCERRADO", valorMensal: null },
  ];
  it("vencido manda; depois o que falta receber (a faturar ou a vencer); senão pago; contrato de fora não entra", () => {
    expect(situacaoDe({ cobrancas: 1, aFaturar: 0, aVencer: 0, vencido: 1, recebido: 0, perda: 0, renegociado: 0 })).toBe("vencido");
    expect(situacaoDe({ cobrancas: 1, aFaturar: 1, aVencer: 0, vencido: 0, recebido: 9, perda: 0, renegociado: 0 })).toBe("aberto");
    expect(situacaoDe({ cobrancas: 1, aFaturar: 0, aVencer: 0, vencido: 0, recebido: 0, perda: 0, renegociado: 0 })).toBe("pago");
    // caçada FC3-6: o que não entrou foi dado como perda ou renegociado para outra conta: não é Pago
    expect(situacaoDe({ cobrancas: 1, aFaturar: 0, aVencer: 0, vencido: 0, recebido: 0, perda: 1, renegociado: 0 })).toBe("perda");
    expect(situacaoDe({ cobrancas: 1, aFaturar: 0, aVencer: 0, vencido: 0, recebido: 0, perda: 0, renegociado: 1 })).toBe("perda");
    const s = montarSituacaoContratos({
      contratos, hoje: HOJE,
      cobrancas: [
        { contratoId: "k1", prevista: true, parcela: parcela({ vencimento: "2026-11-01", aberto: 5000 }) }, // previsão atrasada: a faturar
        { contratoId: "k2", prevista: false, parcela: parcela({ vencimento: "2026-12-20", aberto: 1 }) },
        { contratoId: "k3", prevista: false, parcela: parcela({ vencimento: "2026-10-01", baixado: 30_000 }) },
        { contratoId: "k2", prevista: false, parcela: parcela({ vencimento: "2026-12-21", aberto: 700 }) },
        { contratoId: "fora", prevista: false, parcela: parcela({ aberto: 999 }) },
      ],
    });
    expect(s.linhas.map((l) => [l.numero, l.situacao, l.aFaturar, l.aVencer, l.vencido, l.recebido, l.maiorAtraso])).toEqual([
      ["12", "vencido", 0, 7, 0.01, 0, 1], ["7", "aberto", 50, 0, 0, 0, null], ["3", "pago", 0, 0, 0, 300, null],
    ]);
    expect(s.porSituacao).toEqual({ vencido: { contratos: 1, valor: 0.01 }, aberto: { contratos: 1, valor: 50 }, perda: { contratos: 0, valor: 0 }, pago: { contratos: 1, valor: 300 } });
    const t = tabelaSituacaoContratos(montarSituacaoContratos({ contratos, hoje: HOJE, cobrancas: [], situacao: "pago" }), { rotuloPeriodo: "2026", arquivo: "x" });
    expect(t.filtros).toEqual(["Vencimento: 2026", "Cobranças: Pago"]);
    expect(t.secoes[0].linhas).toEqual([]);
  });
});

describe("Situação dos orçamentos", () => {
  const o = (etapa: any, valor: number, criadoEm: string, codigo: string) => ({ id: codigo, codigo, nome: "", cliente: "", vendedor: null, criadoEm, validade: null, etapa, valor });
  it("as etapas na ordem do ciclo, a parte de cada uma e a taxa de aprovação (sem desfecho: sem taxa)", () => {
    const s = montarSituacaoOrcamentos({ orcamentos: [o("CONVERTIDO", 100.1, "2026-01-02", "B"), o("RECUSADO", 0.2, "2026-01-03", "C"), o("RASCUNHO", 50, "2026-01-01", "A")] });
    expect(s.etapas.map((e) => [e.etapa, e.quantidade, e.percentual])).toEqual([["RASCUNHO", 1, 33.3], ["RECUSADO", 1, 33.3], ["CONVERTIDO", 1, 33.3]]);
    expect(s.total).toEqual({ quantidade: 3, valor: 150.3 });
    expect(s.aprovacao).toEqual({ quantidade: 50, valor: 99.8 });
    expect(s.orcamentos.map((x) => x.codigo)).toEqual(["C", "B", "A"]);
    expect(montarSituacaoOrcamentos({ orcamentos: [o("RASCUNHO", 1, "2026-01-01", "A")] }).aprovacao).toEqual({ quantidade: null, valor: null });
    const t = tabelaSituacaoOrcamentos(s, { rotuloPeriodo: "2026", arquivo: "x" });
    expect(t.secoes.map((x) => x.titulo)).toEqual(["Por etapa", "Taxa de aprovação", "Motivos dos perdidos", "Orçamentos"]);
    expect(t.secoes[1].linhas.map((l) => l.celulas)).toEqual([["Em quantidade", 50], ["Em valor", 99.8]]);
  });
  it("motivos dos perdidos: recusados pelo motivo (o mesmo texto soma junto), vencidos à parte e o resto em Outros", () => {
    const m = (motivo: string | null, valor: number, etapa: any = "RECUSADO") => ({ etapa, valor, motivo });
    expect(motivosDosPerdidos([m("Preço acima do orçado", 100), m("preço  acima do orçado.", 50.5), m(null, 10), m("ignorado", 9, "APROVADO"), m("não vale", 7, "EXPIRADO")])).toEqual([
      { motivo: "Preço acima do orçado", quantidade: 2, valor: 150.5 }, { motivo: "Sem motivo informado", quantidade: 1, valor: 10 }, { motivo: "Venceu sem resposta", quantidade: 1, valor: 7 },
    ]);
    const muitos = motivosDosPerdidos(Array.from({ length: 12 }, (_, i) => m(`Motivo ${i}`, 12 - i)));
    expect(muitos).toHaveLength(9);
    expect(muitos.at(-1)).toEqual({ motivo: "Outros 4 motivos", quantidade: 4, valor: 10 });
    expect(motivosDosPerdidos([m("x", 1, "ENVIADO")])).toEqual([]);
  });
});
