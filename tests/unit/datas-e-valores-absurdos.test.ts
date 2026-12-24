/** Caçada, 32ª volta: ano digitado errado, valor que não cabe no banco e filtro que não existe na API. */
import { describe, expect, it } from "vitest";
import { StatusOS } from "@prisma/client";
import { contaPagarSchema, contaReceberUpdateSchema, contratoSchema, diaDoCalendario, diaQueExiste } from "@/lib/validations";
import { diaValido } from "@/lib/financeiro/parcelas";
import { diaIsoExiste } from "@/lib/datas/dia-existe";
import { daLista } from "@/lib/listagem/valor-do-endereco";

const erros = (r: { success: boolean; error?: { flatten: () => { fieldErrors: Record<string, string[] | undefined> } } }) => (r.success ? {} : r.error!.flatten().fieldErrors);

describe("ano digitado errado", () => {
  it.each([["diaDoCalendario", diaDoCalendario], ["diaQueExiste", diaQueExiste], ["diaValido", diaValido], ["diaIsoExiste", diaIsoExiste]])("%s recusa o ano 0206 e o 2602", (_n, f) => {
    expect(["0206-01-10", "2602-01-10", "2026-01-10", "1985-01-10"].map((d) => f(d))).toEqual([false, false, true, true]);
  });
  it("contrato: início e término dizem o que conferir", () => {
    const base = { clienteId: "c1", numero: "1", tipo: "MANUTENCAO_PREVENTIVA" };
    const e = erros(contratoSchema.safeParse({ ...base, dataInicio: "0206-01-10", dataFim: "2026-02-31" }));
    expect(e.dataInicio).toEqual(["Data de início inválida. Confira o dia, o mês e o ano."]);
    expect(e.dataFim).toEqual(["Data de término inválida. Confira o dia, o mês e o ano."]);
    expect(erros(contratoSchema.safeParse({ ...base, dataInicio: "2026-01-10", dataFim: "" })).dataFim).toBeUndefined();
  });
});

describe("valor que não cabe na coluna do banco", () => {
  const alto = ["Valor alto demais. Confira os números digitados."];
  it("conta a pagar, conta a receber e contrato recusam no campo, sem erro 500", () => {
    expect(erros(contaPagarSchema.safeParse({ valorTotal: 1e10 })).valorTotal).toEqual(alto);
    expect(erros(contaPagarSchema.safeParse({ valorTotal: 9_999_999_999.99 })).valorTotal).toBeUndefined();
    expect(erros(contaReceberUpdateSchema.safeParse({ valor: 1e10 })).valor).toEqual(alto);
    expect(erros(contratoSchema.safeParse({ valorMensal: 5e8 })).valorMensal).toEqual(alto);
  });
});

it("filtro que não existe na API é ignorado, como na tela", () => {
  expect([daLista("ZZZ", StatusOS), daLista("ABERTA", StatusOS), daLista(null, StatusOS)]).toEqual([null, "ABERTA", null]);
});
