/**
 * Contrato público, bloco 1a: os dados do contrato no órgão (lib/contratos/publico), o valor global na execução, o limite
 * de acréscimo por contrato, o documento da fatura e o SQL do PR. O contrato particular não ganha nada. Massa fictícia.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { aniversarioDevido, primeiroAniversario, proximoAniversario } from "@/lib/contratos/reajuste";
import { vencimentoDosContratos } from "@/lib/faturamento/medicao-contrato-server";
import { contratoEhPublico, contratoPublicoSchema, diasDoAteste, limiteDoContrato, publicoParaOFormulario, referenciaDoOrgao, resumoDoPublico } from "@/lib/contratos/publico";
import { avisoDeAcrescimo, comNovoValor } from "@/lib/contratos/acrescimos";
import { comValorGlobal, type Execucao } from "@/lib/contratos/execucao";
import { ExecucaoDoContrato } from "@/components/contratos/execucao-contrato";
import { MedicaoDocumento } from "@/components/medicao/medicao-documento";

const html = (e: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(e).replace(/\u00a0/g, " ");

describe("quando o contrato é público", () => {
  it("vale o que a pessoa marcou; sem marca, o cadastro (cliente órgão público ou licitação)", () => {
    expect(contratoEhPublico(null, true)).toBe(true); expect(contratoEhPublico(null, false)).toBe(false);
    expect(contratoEhPublico(true, false)).toBe(true); expect(contratoEhPublico(false, true)).toBe(false);
  });
});

describe("os dados do órgão", () => {
  const vazio = publicoParaOFormulario(null);
  it("campo em branco grava vazio; percentual e valor têm de ser maiores que zero", () => {
    expect(contratoPublicoSchema.parse({ ...vazio, numeroOrgao: "  ", fiscalContatoId: "" })).toEqual(vazio);
    expect(contratoPublicoSchema.parse({ ...vazio, numeroOrgao: " 12/2027 " }).numeroOrgao).toBe("12/2027");
    for (const x of [{ valorGlobal: 0 }, { limiteAcrescimo: 101 }, { limiteAcrescimo: -5 }, { numeroOrgao: "9".repeat(61) }, { reajusteDataBase: "05/10/2026" }]) expect(contratoPublicoSchema.safeParse({ ...vazio, ...x }).success, JSON.stringify(x)).toBe(false);
  });

  it("o contrato clonado leva o fiscal e o limite; o número, o processo e o valor global são do original", () => {
    const c = { contratoPublico: true, numeroOrgao: "12/2027", processoOrgao: "1", valorGlobal: "120000.50", limiteAcrescimo: "50", fiscalContatoId: "f", gestorContatoId: null, reajusteDataBase: new Date("2026-10-05T00:00:00Z"), vencimentoDoAteste: true };
    expect(publicoParaOFormulario(c)).toMatchObject({ numeroOrgao: "12/2027", valorGlobal: 120000.5, limiteAcrescimo: 50, reajusteDataBase: "2026-10-05" });
    expect(publicoParaOFormulario(c, true)).toEqual({ contratoPublico: true, numeroOrgao: null, processoOrgao: null, valorGlobal: null, limiteAcrescimo: 50, fiscalContatoId: "f", gestorContatoId: null, reajusteDataBase: null, vencimentoDoAteste: true });
  });

  it("a referência que vai na nota; nada quando não há número nem processo, ou quando a pessoa desligou", () => {
    expect(referenciaDoOrgao({ numeroOrgao: "12/2027", processoOrgao: "23080.001" })).toBe("Contrato do órgão nº 12/2027, processo 23080.001");
    expect(referenciaDoOrgao({ processoOrgao: "23080.001" })).toBe("Processo 23080.001");
    for (const c of [null, {}, { contratoPublico: false, numeroOrgao: "12/2027" }]) expect(referenciaDoOrgao(c)).toBeNull();
    expect(resumoDoPublico({ ...vazio, numeroOrgao: "12/2027" })).toBe("Nº 12/2027");
  });
});

describe("o limite de acréscimo de cada contrato", () => {
  const a = (acrescimo: number, limite?: number) => avisoDeAcrescimo({ base: 1000, acrescimo, supressao: 0, limite });
  it("sem limite próprio, 25% (avisa a partir de 20%); com ele, avisa a partir de 80% do limite", () => {
    expect(limiteDoContrato(null)).toBe(25); expect(limiteDoContrato("50.00")).toBe(50);
    expect(a(19.9)).toBeNull(); expect(a(20)).toMatchObject({ passou: false }); expect(a(26)).toMatchObject({ passou: true });
    expect(a(26, 50)).toBeNull(); expect(a(40, 50)).toMatchObject({ passou: false, texto: expect.stringContaining("Perto de 50%") });
    expect(a(51, 50)).toMatchObject({ passou: true, texto: expect.stringContaining("Passa de 50%") });
    expect(comNovoValor({ base: 1000, acrescimo: 30, supressao: 0, limite: 50 }, 1300, 1450)).toMatchObject({ acrescimo: 45, limite: 50 });
  });
});

describe("a data-base do reajuste", () => {
  const c = { dataInicio: "2027-01-11", reajusteMesAniversario: 3 };
  it("os 12 meses contam dela, e o mês é o dela; sem ela, nada muda", () => {
    expect(primeiroAniversario(c)).toEqual({ ano: 2028, mes: 3 });
    const d = { ...c, reajusteDataBase: "2026-10-05" };
    expect(primeiroAniversario(d)).toEqual({ ano: 2027, mes: 10 });
    expect(aniversarioDevido(d, { ano: 2027, mes: 9 })).toBeNull(); expect(aniversarioDevido(d, { ano: 2027, mes: 11 })).toEqual({ ano: 2027, mes: 10 });
    expect(proximoAniversario(d, { ano: 2027, mes: 10 })).toEqual({ ano: 2028, mes: 10 });
  });
});

describe("o prazo contado do ateste", () => {
  const c = { diaFaturamento: 1, diasAposVencimento: 30, ajusteFinsDeSemana: "POSTERGAR" } as never;
  const dia = (x: object, agora: string) => vencimentoDosContratos([{ ...(c as object), ...x } as never], 2027, 2, 1, new Date(agora)).toISOString().slice(0, 10);
  it("vence tantos dias depois da aprovação, em dia útil; sem ele, a regra de sempre", () => {
    expect(dia({ vencimentoDoAteste: true }, "2027-02-19T15:00:00Z")).toBe("2027-03-22"); // 21/03 é domingo
    expect(dia({ vencimentoDoAteste: true, diasAposVencimento: 0 }, "2027-02-18T15:00:00Z")).toBe("2027-03-22"); // sem dias: 30, e 20/03 é sábado
    expect(dia({}, "2027-02-19T15:00:00Z")).toBe("2027-03-03");
    expect(diasDoAteste(null)).toBe(30); expect(diasDoAteste(45)).toBe(45);
  });
});

describe("o valor global na execução", () => {
  const e: Execucao = { contratado: 12000, faturado: 3000, glosa: 0, retido: 0, recebido: 3000, aReceber: 0, saldo: 9000, percentual: 25, parcelas: { faturadas: 3, total: 12 }, encerrado: false };
  it("sem valor global, nada muda", () => expect(comValorGlobal(e, null)).toBe(e));
  it("com ele, o saldo e o percentual são sobre o assinado", () => expect(comValorGlobal(e, 15000)).toMatchObject({ contratado: 15000, saldo: 12000, percentual: 20, soma: { valor: 12000, passou: false } }));
  it("o centavo das parcelas não é diferença; a soma acima do global pede para atualizar", () => {
    expect(comValorGlobal(e, 12000.05).soma).toBeNull();
    const h = html(createElement(ExecucaoDoContrato, { e: comValorGlobal(e, 10000) }));
    expect(h).toContain("Valor global"); expect(h).toContain("Soma das cobranças"); expect(h).toContain("somam mais que o valor global");
    expect(html(createElement(ExecucaoDoContrato, { e }))).not.toContain("Valor global");
  });
  it("contrato sem término: o saldo sai do valor global", () => expect(comValorGlobal({ ...e, contratado: null, saldo: null, percentual: null, parcelas: { faturadas: 3, total: null } }, 6000)).toMatchObject({ saldo: 3000, percentual: 50, soma: null }));
});

describe("o documento da fatura", () => {
  const p = {
    medicao: { numero: "MED-1", tipo: "MENSAL_FIXO", status: "PC_RECEBIDO", criadoEm: new Date("2027-02-01T12:00:00Z"), valorTotal: 100, descontoValor: 0, descontoPercent: 0, valorLiquido: 100, itens: [] },
    empresa: { nome: "Clima Fictícia", cnpj: "11222333000181" }, cliente: { nome: "Prefeitura Fictícia", cpfCnpj: null },
  };
  it("mostra o contrato, o processo e o fiscal; no particular, nenhuma linha", () => {
    const h = html(createElement(MedicaoDocumento, { ...p, orgao: { numero: "12/2027", processo: "23080.001", fiscal: "Rita Fictícia, matrícula 998" } }));
    for (const t of ["12/2027", "23080.001", "Rita Fictícia, matrícula 998"]) expect(h).toContain(t);
    const particular = html(createElement(MedicaoDocumento, p));
    for (const t of ["Processo", "Fiscal<", ">Contrato<"]) expect(particular).not.toContain(t);
  });
});

describe("o SQL do PR", () => {
  const sql = readFileSync("prisma/sql/2027-07-17_contrato_publico_1_dados.sql", "utf8").replace(/--.*$/gm, "");
  it("só acrescenta, e pode rodar de novo", () => {
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER TYPE|ALTER COLUMN)\b(?! (CASCADE|SET))/i);
    expect(sql.match(/ADD COLUMN/g)?.length).toBe(sql.match(/ADD COLUMN IF NOT EXISTS/g)?.length);
    expect(sql.match(/ADD CONSTRAINT/g)?.length).toBe(sql.match(/duplicate_object/g)?.length);
  });
  it("cobre as colunas novas do schema", () => {
    for (const c of ["contrato_publico", "numero_orgao", "processo_orgao", "valor_global", "limite_acrescimo", "fiscal_contato_id", "gestor_contato_id", "matricula", "reajuste_data_base", "vencimento_do_ateste"]) expect(sql, c).toContain(`"${c}"`);
  });
});
