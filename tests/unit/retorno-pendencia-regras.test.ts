/**
 * Retorno programado (PR 3 de 4): as regras puras da pendência "Confirmar manutenção" e o item no catálogo de Pendências.
 */
import { describe, expect, it } from "vitest";
import {
  ROTULO_PENDENCIA_RETORNO, adiarRetornoSchema, dataLimiteDoAviso, descricaoDoRetorno, desistirRetornoSchema, diasAte,
  somarDias, textoPrazoRetorno, urlConfirmarRetorno, urlDaConfirmacao,
} from "@/lib/retornos/regras";
import { PENDENCIAS, itemPendencia } from "@/lib/alertas/pendencias";
import { escopoDoSino } from "@/lib/alertas/sino";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

describe("datas da pendência", () => {
  it("soma dias e conta até a data (dia civil, virada de mês e de ano)", () => {
    expect(somarDias("2026-12-25", 10)).toBe("2027-01-04");
    expect(somarDias("2027-03-01", -1)).toBe("2027-02-28");
    expect(diasAte("2026-12-09", "2027-01-08")).toBe(30);
    expect(diasAte("2026-12-09", "2026-12-04")).toBe(-5);
  });
  it("o aviso entra até hoje + os dias da empresa; 0 = no próprio dia", () => {
    expect(dataLimiteDoAviso("2026-12-09", 30)).toBe("2027-01-08");
    expect(dataLimiteDoAviso("2026-12-09", 0)).toBe("2026-12-09");
  });
  it("o texto do prazo", () => {
    expect([0, 1, 31, -1, -3].map(textoPrazoRetorno)).toEqual(["hoje", "em 1 dia", "em 31 dias", "há 1 dia", "há 3 dias"]);
  });
});

describe("ações", () => {
  it("Adiar pede uma data válida; Cliente desistiu pede o motivo e só 0, 6 ou 12 meses", () => {
    expect(adiarRetornoSchema.safeParse({ dataPrevista: "2027-02-30" }).success).toBe(false);
    expect(adiarRetornoSchema.safeParse({ dataPrevista: "2027-02-10", extra: 1 }).success).toBe(false);
    expect(adiarRetornoSchema.parse({ dataPrevista: "2027-02-10" })).toEqual({ dataPrevista: "2027-02-10" });
    expect(desistirRetornoSchema.safeParse({ motivo: "  " }).success).toBe(false);
    expect(desistirRetornoSchema.safeParse({ motivo: "Vendeu", avisarDeNovoEmMeses: 3 }).success).toBe(false);
    expect(desistirRetornoSchema.parse({ motivo: " Vendeu o imóvel " })).toEqual({ motivo: "Vendeu o imóvel", avisarDeNovoEmMeses: 0 });
  });
  it("Cliente confirmou abre a Nova OS ou o Novo orçamento com o retorno", () => {
    expect(urlDaConfirmacao("os", "r1")).toBe("/ordens/nova?retornoId=r1");
    expect(urlDaConfirmacao("orcamento", "r1")).toBe("/orcamentos/novo?retornoId=r1");
    expect(descricaoDoRetorno(null, "08/01/2027")).toBe("Manutenção programada (retorno previsto para 08/01/2027).");
  });
});

describe("o item em Pendências", () => {
  const escopo = (p = permissoesTotais(), role = "OPERADOR", restrito = false) => escopoDoSino({ permissoes: p, role, restrito });
  it("só para quem cuida dos retornos, nunca o técnico", () => {
    expect(escopo().retornos).toBe(true);
    expect(escopo({ retornos: { visualizar: true } }).retornos).toBe(false);
    expect(escopo(PRESETS.TECNICO, "TECNICO").retornos).toBe(false);
    expect(escopo(permissoesTotais(), "ADMIN", true).retornos).toBe(false);
  });
  it("rótulo e destino: um só abre ele; vários, a tela inteira", () => {
    expect(PENDENCIAS.retornosAConfirmar).toMatchObject({ area: "operacao", rotulo: ROTULO_PENDENCIA_RETORNO, escopo: "retornos", icone: "retorno" });
    const dados = (n: number, id: string | null) => ({ foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 0, retornosAConfirmar: n, retornoAConfirmarId: id } }) as never;
    expect(itemPendencia("retornosAConfirmar", dados(1, "r1"))).toMatchObject({ valor: 1, href: urlConfirmarRetorno("r1") });
    expect(itemPendencia("retornosAConfirmar", dados(4, null))).toMatchObject({ valor: 4, href: "/retornos/confirmar" });
  });
});
