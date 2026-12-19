/**
 * Reforma tributária — a classificação do IBS/CBS do serviço (regras puras):
 *  - as tabelas oficiais geradas (cClassTrib da NFS-e e Anexo VII) são coerentes: o cClassTrib começa pelo CST (E0959),
 *    só códigos marcados para a NFS-e (E0958/E0901);
 *  - classificacaoDoServico: a do serviço vale; sem ela, a da empresa; cIndOp campo a campo; código fora da tabela é ignorado;
 *  - o cadastro do serviço (tela, rota e planilha) aceita só códigos oficiais e grava vazio como "padrão da empresa".
 */
import { describe, expect, it } from "vitest";
import { CCLASSTRIB_NFSE, CSTS_IBSCBS, INDICADORES_OPERACAO, PUBLICACAO_CCLASSTRIB, VERSAO_ANEXO_VII } from "@/lib/nfse/tabelas-ibscbs";
import {
  classTribsDoCst, classificacaoDoServico, cstDe, ehClassTribNfse, ehIndOpNfse, nomeCst, rotuloClassTrib, rotuloCst, rotuloIndOp,
} from "@/lib/nfse/classificacao-ibscbs";
import { CADASTROS, CAMPOS_NFSE_SERVICO } from "@/lib/cadastros/registro";

describe("tabelas oficiais (CFF 30/10/2026 e Anexo VII v1.03.00)", () => {
  it("73 cClassTrib vigentes para a NFS-e, em 12 CSTs; 28 indicadores da operação", () => {
    expect(PUBLICACAO_CCLASSTRIB).toBe("2026-10-30");
    expect(VERSAO_ANEXO_VII).toBe("1.03.00");
    expect(CCLASSTRIB_NFSE).toHaveLength(73);
    expect(CSTS_IBSCBS.map((c) => c.cst)).toEqual(["000", "010", "011", "200", "221", "400", "410", "515", "550", "800", "811", "820"]);
    expect(INDICADORES_OPERACAO).toHaveLength(28);
  });
  it("todo cClassTrib tem 6 dígitos e começa pelo seu CST (regra E0959); todo CST tem ao menos um", () => {
    for (const c of CCLASSTRIB_NFSE) {
      expect(c.codigo).toMatch(/^\d{6}$/);
      expect(c.codigo.slice(0, 3)).toBe(c.cst);
      expect(CSTS_IBSCBS.some((s) => s.cst === c.cst)).toBe(true);
    }
    for (const s of CSTS_IBSCBS) expect(classTribsDoCst(s.cst).length).toBeGreaterThan(0);
    expect(new Set(CCLASSTRIB_NFSE.map((c) => c.codigo)).size).toBe(73);
    expect(new Set(INDICADORES_OPERACAO.map((c) => c.codigo)).size).toBe(28);
  });
  it("só códigos da NFS-e: 000001 sim; 000002, 000003 e 011001 (de outros documentos) não", () => {
    expect(ehClassTribNfse("000001")).toBe(true);
    for (const c of ["000002", "000003", "011001", "200001x", "", null, 1]) expect(ehClassTribNfse(c)).toBe(false);
    for (const i of ["020201", "050101", "050102", "100301"]) expect(ehIndOpNfse(i)).toBe(true);
    for (const i of ["999999", "05010", "", undefined]) expect(ehIndOpNfse(i)).toBe(false);
  });
  it("rótulos da tela", () => {
    expect(cstDe("000001")).toBe("000");
    expect(cstDe("00")).toBeNull();
    expect(nomeCst("000")).toBe("Tributação integral");
    expect(nomeCst("999")).toBeNull();
    expect(rotuloCst("410")).toBe("410 – Imunidade e não incidência");
    expect(rotuloClassTrib("000001")).toMatch(/^000001 – \S/);
    expect(rotuloClassTrib("123456")).toBe("123456");
    expect(rotuloIndOp("050101")).toMatch(/^050101 – .+ \(local: .+\)$/);
    expect(classTribsDoCst(null)).toEqual([]);
    expect(classTribsDoCst("000").every((c) => c.cst === "000")).toBe(true);
  });
});

describe("classificacaoDoServico (a do serviço; sem ela, o padrão da empresa)", () => {
  const empresa = { ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" };
  it("serviço sem classificação usa a da empresa", () => {
    expect(classificacaoDoServico({}, empresa)).toEqual({ cst: "000", classTrib: "000001", indOp: "050101", comTributacao: true, origem: "empresa" });
    expect(classificacaoDoServico(null, empresa)?.origem).toBe("empresa");
  });
  it("a do serviço vale; o cIndOp vem campo a campo", () => {
    const outro = classTribsDoCst("410")[0].codigo;
    expect(classificacaoDoServico({ ibscbsClassTrib: outro }, empresa)).toEqual({ cst: "410", classTrib: outro, indOp: null, comTributacao: false, origem: "servico" });
    expect(classificacaoDoServico({ ibscbsClassTrib: "200001", ibscbsIndOp: "050102" }, empresa)?.indOp).toBe("050102");
    expect(classificacaoDoServico({ ibscbsIndOp: "050102" }, empresa)).toEqual({ cst: "000", classTrib: "000001", indOp: "050102", comTributacao: true, origem: "empresa" });
  });
  it("sem classificação nenhuma = null (a nota sai como hoje); código fora da tabela é ignorado", () => {
    expect(classificacaoDoServico({}, {})).toBeNull();
    expect(classificacaoDoServico({ ibscbsIndOp: "050101" }, null)).toBeNull();
    expect(classificacaoDoServico({ ibscbsClassTrib: "000002" }, empresa)?.classTrib).toBe("000001");
    expect(classificacaoDoServico({ ibscbsClassTrib: "000001", ibscbsIndOp: "999999" }, { ibscbsIndOpPadrao: "888888" })?.indOp).toBeNull();
  });
});

describe("cadastro do serviço: os campos do IBS/CBS (tela, rota e planilha)", () => {
  const { schemaCriar, schemaEditar } = CADASTROS.servicos;
  const base = { nome: "Limpeza de split" };
  it("dois campos na seção fiscal, travados por Financeiro › Fiscal, com 'Padrão da empresa' primeiro", () => {
    const campos = CAMPOS_NFSE_SERVICO.filter((c) => c.key.startsWith("ibscbs"));
    expect(campos.map((c) => [c.key, c.label])).toEqual([
      ["ibscbsClassTrib", "Classificação tributária do IBS/CBS"],
      ["ibscbsIndOp", "Indicador da operação (IBS/CBS)"],
    ]);
    for (const c of campos) expect(c.permissao).toEqual(["financeiro", "fiscal"]);
  });
  it("vazio = null (usa o padrão da empresa), inclusive ao criar sem mandar", () => {
    const r = schemaCriar.parse(base) as Record<string, unknown>;
    expect([r.ibscbsClassTrib, r.ibscbsIndOp]).toEqual([null, null]);
    expect(schemaEditar.parse({ ibscbsClassTrib: "", ibscbsIndOp: "  " })).toMatchObject({ ibscbsClassTrib: null, ibscbsIndOp: null });
  });
  it("aceita códigos oficiais (com espaços em volta) e recusa os de fora da NFS-e", () => {
    expect(schemaEditar.parse({ ibscbsClassTrib: " 000001 ", ibscbsIndOp: "050102" })).toMatchObject({ ibscbsClassTrib: "000001", ibscbsIndOp: "050102" });
    for (const v of ["000002", "011001", "12", "abcdef"]) expect(schemaEditar.safeParse({ ibscbsClassTrib: v }).success).toBe(false);
    for (const v of ["999999", "0501"]) expect(schemaEditar.safeParse({ ibscbsIndOp: v }).success).toBe(false);
  });
});
