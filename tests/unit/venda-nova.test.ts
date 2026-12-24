/**
 * NOVA VENDA (23/12, comparada com o Conta Azul): as regras puras (título, vencimento sugerido, plano de parcelas), o
 * término personalizado da recorrência, a cópia, o documento e o SQL (só aditivo).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { lerPlano, motivoPlanoDaVenda, planoComValor, planoDaVenda, planoNoTotal, tituloDoFormulario, vencimentoSugerido } from "@/lib/orcamentos/venda";
import { dataTermino, maxOcorrencias, mesesDasOcorrencias, ocorrenciasDosMeses } from "@/lib/orcamentos/recorrencia";
import { orcamentoSchema } from "@/lib/validations";
import { tituloArquivoOrcamento } from "@/lib/orcamentos/proposta";

const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("título da tela pelo tipo", () => {
  it("Orçamento, venda avulsa e venda recorrente", () => {
    expect(tituloDoFormulario("novo", "ORCAMENTO")).toBe("Novo orçamento");
    expect(tituloDoFormulario("novo", "AVULSA")).toBe("Nova venda");
    expect(tituloDoFormulario("novo", "RECORRENTE")).toBe("Nova venda recorrente");
    expect(tituloDoFormulario("editar", "ORCAMENTO", "ORC-2026-0001")).toBe("Editar ORC-2026-0001");
    expect(tituloDoFormulario("editar", "AVULSA", "ORC-2026-0001")).toBe("Editar venda ORC-2026-0001");
  });
  it("o arquivo da venda se chama Venda", () => {
    expect(tituloArquivoOrcamento("ORC-2026-0015", "Hospital", true)).toBe("Venda 2026-0015 - Hospital");
    expect(tituloArquivoOrcamento("ORC-2026-0015", "Hospital")).toBe("Orçamento 2026-0015 - Hospital");
  });
});

describe("vencimento sugerido", () => {
  it("com o dia de faturamento do cliente, o próximo dia dele", () => {
    expect(vencimentoSugerido("2026-12-08", 1, 10)).toBe("2026-12-10");
    expect(vencimentoSugerido("2026-12-23", 1, 10)).toBe("2027-01-10");
  });
  it("sem o dia: à vista na data da venda, parcelada 30 dias depois", () => {
    expect(vencimentoSugerido("2026-12-23", 1, null)).toBe("2026-12-23");
    expect(vencimentoSugerido("2026-12-23", 3, null)).toBe("2027-01-22");
    expect(vencimentoSugerido("", 1, 10)).toBe("");
  });
  it("o dia 1, de fábrica no cadastro, vale como sem dia", () => {
    expect(vencimentoSugerido("2026-12-23", 1, 1)).toBe("2026-12-23");
    expect(vencimentoSugerido("2026-12-23", 3, 1)).toBe("2027-01-22");
    expect(vencimentoSugerido("2026-12-23", 1, 2)).toBe("2027-01-02");
  });
});

describe("parcelas da venda", () => {
  it("divide sem perder centavo e acompanha o total na proporção", () => {
    const plano = planoDaVenda(1000, 3, "2027-01-10");
    expect(plano).toEqual([{ vencimento: "2027-01-10", valor: 333.34 }, { vencimento: "2027-02-10", valor: 333.33 }, { vencimento: "2027-03-10", valor: 333.33 }]);
    const novo = planoNoTotal([{ vencimento: "2027-01-10", valor: 600 }, { vencimento: "2027-02-10", valor: 400 }], 500);
    expect(novo.map((p) => p.valor)).toEqual([300, 200]);
    expect(planoNoTotal(plano, 1000)).toBe(plano);
  });
  it("a entrada digitada redivide o que falta nas seguintes, sem perder centavo; na última ou acima do total, não mexe", () => {
    const v = (p: { valor: number }[]) => p.map((x) => x.valor);
    const plano = planoDaVenda(1000, 4, "2027-01-10");
    const comEntrada = planoComValor(plano, 0, 300, 1000);
    expect(v(comEntrada)).toEqual([300, 233.34, 233.33, 233.33]);
    expect(motivoPlanoDaVenda(1000, comEntrada)).toBeNull();
    expect(v(planoComValor(comEntrada, 1, 100, 1000))).toEqual([300, 100, 300, 300]); // a entrada fica
    expect(v(planoComValor(plano, 3, 10, 1000))).toEqual([250, 250, 250, 10]);
    expect(v(planoComValor(plano, 0, 5000, 1000))).toEqual([5000, 250, 250, 250]);
    expect(comEntrada.map((p) => p.vencimento)).toEqual(plano.map((p) => p.vencimento));
  });

  it("à vista só pede o vencimento; parcelada tem que somar o total", () => {
    expect(motivoPlanoDaVenda(100, [])).toBe("Informe o vencimento.");
    expect(motivoPlanoDaVenda(100, planoDaVenda(100, 1, "2027-01-10"))).toBeNull();
    expect(motivoPlanoDaVenda(0, planoDaVenda(0, 3, "2027-01-10"))).toBeNull();
    expect(motivoPlanoDaVenda(1000, [{ vencimento: "2027-01-10", valor: 600 }, { vencimento: "2027-02-10", valor: 300 }])).toBeTruthy();
  });
  it("o gravado fora do formato não vale", () => {
    expect(lerPlano(null)).toBeNull();
    expect(lerPlano([])).toBeNull();
    expect(lerPlano([{ vencimento: "10/01/2027", valor: 1 }])).toBeNull();
    expect(lerPlano([{ vencimento: "2027-01-10", valor: "10.5" }])).toEqual([{ vencimento: "2027-01-10", valor: 10.5 }]);
  });
});

describe("recorrência: Término em Personalizar (após N ocorrências)", () => {
  it("as ocorrências viram a vigência do contrato, na frequência escolhida, até 120 meses", () => {
    expect(mesesDasOcorrencias(18, 1)).toBe(18);
    expect(mesesDasOcorrencias(9, 2)).toBe(18);
    expect(mesesDasOcorrencias(5, 12)).toBe(60);
    expect(mesesDasOcorrencias(999, 3)).toBe(120);
    expect(mesesDasOcorrencias(0, 1)).toBe(1);
    expect(maxOcorrencias(6)).toBe(20);
    expect([mesesDasOcorrencias(3, 4), mesesDasOcorrencias(2, 18), maxOcorrencias(24)]).toEqual([12, 36, 5]);
    expect(ocorrenciasDosMeses(18, 2)).toBe(9);
    expect(dataTermino("2027-01-01", mesesDasOcorrencias(9, 2))).toBeTruthy();
  });
});

describe("validação e ligação", () => {
  const base = { nome: "x", clienteId: "c1", tipo: "COMUM", servicos: [], produtos: [], ordensServicoIds: [] };
  it("campo ausente fica ausente (a edição não apaga); data e parcelas fora do formato são recusadas", () => {
    const r = orcamentoSchema.safeParse(base);
    if (r.success) for (const c of ["dataVenda", "categoriaId", "centroCustoId", "contaBancariaId", "parcelasPlano", "observacaoPagamento", "observacaoNota"]) expect((r.data as any)[c], c).toBeUndefined();
    const campos = (v: object) => { const x = orcamentoSchema.safeParse({ ...base, ...v }); return x.success ? [] : x.error.issues.map((i) => i.path[0]); };
    expect(campos({ dataVenda: "23/12/2026" })).toContain("dataVenda");
    expect(campos({ parcelasPlano: [{ vencimento: "2027-01-10", valor: -1 }] })).toContain("parcelasPlano");
    expect(campos({ observacaoNota: "x".repeat(501) })).toContain("observacaoNota");
  });
  it("a observação escrita na venda vai para a NFS-e e a NF-e; o contrato recebe a classificação", () => {
    expect(ler("lib/nfse/emissao-server.ts")).toContain("i.orcamento?.observacaoNota ?? i.ordemServico?.orcamentoOrigem?.observacaoNota");
    expect(ler("lib/nfe/emissao-nfe-server.ts")).toContain("carga.observacaoNota?.trim()");
    expect(ler("app/api/orcamentos/[id]/gerar-contrato/route.ts")).toContain("...faturamentoDoContrato(orcamento)");
  });
  it("o SQL só cria: coluna, índice e chave, tudo com IF NOT EXISTS", () => {
    const sql = ler("prisma/sql/2027-07-05_orcamento_venda.sql").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(sql).not.toMatch(/\b(DROP|DELETE FROM|UPDATE "|INSERT|TRUNCATE|RENAME|ALTER COLUMN)\b/i);
    for (const l of sql.split(";").filter((c) => /ADD COLUMN|CREATE INDEX/.test(c))) expect(l).toContain("IF NOT EXISTS");
    const schema = ler("prisma/schema.prisma");
    for (const c of ["data_venda", "categoria_id", "centro_custo_id", "conta_bancaria_id", "parcelas_plano", "observacao_pagamento", "observacao_nota"]) {
      expect(sql, c).toContain(`"${c}"`);
      expect(schema, c).toContain(`@map("${c}")`);
    }
  });
});
