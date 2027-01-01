/**
 * App do técnico: "Garantia vence em" segue os dias de aviso da empresa (Configurações), que vão com o equipamento para o
 * aparelho; retrato antigo, sem eles, usa os 30 de fábrica.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SeloGarantia } from "@/components/tecnico/garantia";
import { linhasDaFicha } from "@/lib/tecnico/ficha-equipamento";
import { seloGarantia } from "@/lib/tecnico/garantia";

const DIA = 86_400_000;
const em = (dias: number) => new Date(Date.now() + dias * DIA).toISOString();
const tela = (fim: string, avisoDias?: number) => renderToStaticMarkup(createElement(SeloGarantia, { fim, avisoDias, texto: true }));

describe("garantia no app pelos dias da empresa", () => {
  it("60 dias na empresa: faltando 45, vence em; com 10, ainda em garantia", () => {
    const hoje = new Date("2027-01-12T15:00:00Z"), fim = "2027-02-26T12:00:00Z"; // 45 dias
    expect(seloGarantia(fim, hoje, 60)?.texto).toBe("Garantia vence em 26/02/2027");
    expect(seloGarantia(fim, hoje, 10)?.texto).toBe("Em garantia até 26/02/2027");
    // Retrato antigo: 30 dias
    expect(seloGarantia(fim, hoje)?.situacao).toBe("vigente");
  });

  it("o selo e a linha da ficha leem os dias que vieram com o equipamento", () => {
    expect(tela(em(45), 60)).toContain('data-garantia="vencendo"');
    expect(tela(em(20), 10)).toContain('data-garantia="vigente"');
    expect(tela(em(20))).toContain('data-garantia="vencendo"');
    const e = { id: "e1", titulo: "Split", descricao: "", fabricante: "", tag: null, numeroSerie: null, local: null, unidade: null, ativo: true, tipo: null, garantiaAte: em(45) };
    const linha = (x: object) => linhasDaFicha(x as never).find((l) => l.chave === "garantia")?.valor;
    expect(linha({ ...e, garantiaAvisoDias: 60 })).toMatch(/^Garantia vence em/);
    expect(linha(e)).toMatch(/^Em garantia até/);
  });
});
