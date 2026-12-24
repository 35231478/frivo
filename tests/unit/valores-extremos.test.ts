/**
 * Caçada, 40ª volta: valores extremos. O robô trocou, um de cada vez, cada campo que as telas gravam. O que não cabia no
 * banco voltava como erro 500 ("Não foi possível salvar. Tente de novo."), sem dizer qual campo corrigir.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { contratoSchema, equipamentoSchema, medicaoSchema, orcamentoSchema, pagamentoContaPagarSchema, pedidoCompraSchema, tecnicoSchema, veiculoManutencaoSchema, veiculoSchema } from "@/lib/validations";
import { artSchema } from "@/lib/arts/art";
import { motivoEncargosInvalidos, motivoParcelasInvalidas } from "@/lib/financeiro/renegociacao";
import { transferenciaSchema } from "@/lib/financeiro/transferencias";
import { problemaDosItens } from "@/lib/contratos/itens";
import { MSG_QTD_ALTA, MSG_TOTAL_ALTO, MSG_VALOR_ALTO, QTD_MAX, VALOR_MAX } from "@/lib/valor-minimo";
import { fraseDoErro } from "@/lib/forms/erros";
import { erroDeValidacao } from "@/lib/forms/erros-server";

/** As mensagens do campo (só dele: o resto do corpo pode faltar) */
const erros = (s: z.ZodTypeAny, corpo: unknown, campo: string) => {
  const r = s.safeParse(corpo);
  return r.success ? [] : r.error.issues.filter((i) => i.path.join(".") === campo).map((i) => i.message);
};
const GIGANTE = 999_999_999_999;

describe("número que não cabe no banco: recusa clara, no campo", () => {
  const linha = { descricao: "Limpeza", quantidade: 1, valorUnitario: 100 };
  it.each([
    ["orçamento, serviço", orcamentoSchema, "servicos"], ["orçamento, produto", orcamentoSchema, "produtos"],
    ["contrato", contratoSchema, "itens"], ["fatura", medicaoSchema, "itens"],
  ] as [string, z.ZodTypeAny, string][])("%s: quantidade e valor unitário", (_, schema, lista) => {
    expect(erros(schema, { [lista]: [{ ...linha, quantidade: GIGANTE }] }, `${lista}.0.quantidade`)[0]).toMatch(/^Quantidade alta demais\./);
    expect(erros(schema, { [lista]: [{ ...linha, valorUnitario: GIGANTE }] }, `${lista}.0.valorUnitario`)[0]).toMatch(/^Valor alto demais\./);
    expect(erros(schema, { [lista]: [linha] }, `${lista}.0.quantidade`)).toEqual([]);
  });
  it("cada linha cabe, mas a soma não", () => {
    const l = { ...linha, quantidade: 50_000, valorUnitario: 1_000_000 };
    expect(erros(orcamentoSchema, { servicos: [l] }, "servicos")).toEqual([MSG_TOTAL_ALTO]);
    expect(erros(pedidoCompraSchema, { itens: [{ descricao: "Tubo", quantidade: 50_000, valorEstimado: 1_000_000 }] }, "itens")).toEqual([MSG_TOTAL_ALTO]);
    expect(problemaDosItens([{ servicoId: null, descricao: "Limpeza", quantidade: 1_000, valorUnitario: 1_000_000 }], { tipo: null, valor: null })?.erro).toBe(MSG_TOTAL_ALTO);
  });
  it("compra: quantidade e valor", () => {
    expect(erros(pedidoCompraSchema, { itens: [{ descricao: "Tubo", quantidade: GIGANTE }] }, "itens.0.quantidade")).toEqual([MSG_QTD_ALTA]);
    expect(erros(pedidoCompraSchema, { itens: [{ descricao: "Tubo", valorEstimado: GIGANTE }] }, "itens.0.valorEstimado")).toEqual([MSG_VALOR_ALTO]);
  });
  it("contrato: a tela confere antes de enviar", () => {
    const p = (muda: object) => problemaDosItens([{ servicoId: null, descricao: "Limpeza", quantidade: 1, valorUnitario: 100, ...muda }], { tipo: null, valor: null });
    expect(p({ quantidade: GIGANTE })).toEqual({ campo: "itens.0.quantidade", erro: MSG_QTD_ALTA });
    expect(p({ valorUnitario: GIGANTE })).toEqual({ campo: "itens.0.valorUnitario", erro: MSG_VALOR_ALTO });
    expect(p({ quantidade: 12, valorUnitario: 99_000 })).toBeNull();
  });
  it("desconto do orçamento e da fatura, valor da ART, multa do pagamento e km do veículo", () => {
    expect(erros(orcamentoSchema, { descontoServicos: GIGANTE }, "descontoServicos")[0]).toMatch(/^Desconto alto demais/);
    expect(erros(medicaoSchema, { descontoValor: GIGANTE }, "descontoValor")[0]).toMatch(/^Desconto alto demais/);
    expect(erros(artSchema, { clienteId: "c1", numero: "1", valor: String(GIGANTE) }, "valor")).toEqual([MSG_VALOR_ALTO]);
    expect(erros(pagamentoContaPagarSchema, { multa: GIGANTE }, "multa")).toEqual([MSG_VALOR_ALTO]);
    expect(erros(veiculoSchema, { quilometragemAtual: GIGANTE }, "quilometragemAtual")[0]).toMatch(/^Quilometragem alta demais/);
    expect(erros(veiculoSchema, { quilometragemAtual: "245.000" }, "quilometragemAtual")).toEqual([]);
  });
  it("renegociação: juros, multa e parcela; transferência diz que o valor é alto, e não que falta", () => {
    expect(motivoEncargosInvalidos(3600, { juros: GIGANTE })).toBe(MSG_VALOR_ALTO);
    expect(motivoEncargosInvalidos(VALOR_MAX, { multa: 1 })).toBe(MSG_VALOR_ALTO);
    expect(motivoEncargosInvalidos(3600, { juros: 120, multa: 72 })).toBeNull();
    expect(motivoParcelasInvalidas([{ vencimento: "2027-01-10", valor: 100, juros: GIGANTE }])).toMatch(/^Parcela 1: valor alto demais/);
    expect(erros(transferenciaSchema, { contaOrigemId: "a", contaDestinoId: "b", descricao: "x", data: "2026-12-20", valor: GIGANTE }, "valor")).toEqual([MSG_VALOR_ALTO]);
  });
  it("o maior valor que o banco guarda continua passando", () => {
    expect(erros(orcamentoSchema, { servicos: [{ ...linha, valorUnitario: VALOR_MAX }] }, "servicos.0.valorUnitario")).toEqual([]);
    expect(erros(orcamentoSchema, { servicos: [{ ...linha, quantidade: QTD_MAX }] }, "servicos.0.quantidade")).toEqual([]);
  });
});

describe("data que não existe: recusa, em vez de erro 500 ou de virar outro dia", () => {
  it.each([
    [equipamentoSchema, "dataInstalacao"], [equipamentoSchema, "garantiaInicio"], [equipamentoSchema, "garantiaAte"],
    [tecnicoSchema, "dataNascimento"], [tecnicoSchema, "dataAdmissao"], [veiculoSchema, "proximaRevisaoData"], [veiculoSchema, "seguroVencimento"],
    [veiculoManutencaoSchema, "dataRealizacao"], [veiculoManutencaoSchema, "proximaData"], [orcamentoSchema, "validadeEm"], [contratoSchema, "artVencimento"], [contratoSchema, "dataInicio"], [contratoSchema, "dataFim"],
  ] as [z.ZodTypeAny, string][])("%#: %s", (schema, campo) => {
    for (const v of ["abc", "2026-02-30", "99999-12-31", "0206-01-20"]) expect(erros(schema, { [campo]: v }, campo)[0], v).toMatch(/Confira o dia, o mês e o ano\.$/);
    for (const v of ["2026-02-28", "2026-02-28T00:00:00.000Z"]) expect(erros(schema, { [campo]: v }, campo), v).toEqual([]);
    if (campo !== "dataRealizacao" && campo !== "dataInicio") expect(erros(schema, { [campo]: "" }, campo)).toEqual([]);
  });
});

describe("ano do veículo", () => {
  it("quatro números, como a importação já exigia; vazio passa", () => {
    for (const v of ["20266", "999999999999", "ano 22", "22"]) expect(erros(veiculoSchema, { ano: v }, "ano"), v).toEqual(["Ano de fabricação: informe os quatro números, como 2022."]);
    for (const v of ["2022", ""]) expect(erros(veiculoSchema, { ano: v }, "ano"), v).toEqual([]);
  });
});

describe("fraseDoErro: a tela que só tem a faixa do topo diz o que corrigir", () => {
  it("troca o \"Dados inválidos\" pela mensagem do campo, com o nome da linha", async () => {
    const r = medicaoSchema.safeParse({ clienteId: "c1", itens: [{ descricao: "Visita" }, { descricao: "Limpeza", quantidade: GIGANTE }] });
    const corpo = await erroDeValidacao(r.error!).json();
    expect(fraseDoErro(corpo, undefined, (_, i) => ["Visita", "Limpeza"][i])).toMatch(/^Limpeza: Quantidade alta demais\./);
    expect(fraseDoErro(corpo)).toMatch(/^Linha 2: Quantidade alta demais\./);
  });
  it("a frase própria da rota continua valendo", () => {
    expect(fraseDoErro({ erro: "Fatura paga não muda." })).toBe("Fatura paga não muda.");
    expect(fraseDoErro(null, "Não foi possível salvar.")).toBe("Não foi possível salvar.");
    expect(fraseDoErro({ erro: "Dados inválidos. Confira os campos e tente de novo.", campos: { nome: "Informe o nome." } })).toBe("Informe o nome.");
  });
});
