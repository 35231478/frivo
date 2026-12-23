/**
 * Frivo IA lendo os formulários: as regras puras (qual item é "pressão", o que conta como repetição).
 * A prova contra a tela, no PostgreSQL real, está em tests/unit/frivo-ia-formularios-prova-pg.test.ts.
 */
import { describe, expect, it } from "vitest";
import { itemDaMedida, repeticoes, type AlertaFormulario } from "@/lib/ia/formularios-server";

describe("itemDaMedida: a medida da pergunta acha o item do checklist", () => {
  const succao = { texto: "Pressão de sucção", grandeza: "PRESSAO_SUCCAO", unidade: "psi" };
  const corrente = { texto: "Corrente do compressor", grandeza: null, unidade: "A" };
  const insuflamento = { texto: "Temperatura de insuflamento", grandeza: null, unidade: "°C" };

  it("sem medida, todo item serve", () => {
    expect(itemDaMedida(corrente, undefined)).toBe(true);
  });

  it("pelo começo da palavra, sem acento e no plural", () => {
    expect(itemDaMedida(succao, "pressao")).toBe(true);
    expect(itemDaMedida(succao, "pressões")).toBe(true);
    expect(itemDaMedida(insuflamento, "temperaturas")).toBe(true);
    expect(itemDaMedida(succao, "succao")).toBe(true);
  });

  it("psi e bar contam como pressão; corrente não é pressão", () => {
    expect(itemDaMedida({ texto: "Leitura do manômetro", unidade: "psi" }, "pressão")).toBe(true);
    expect(itemDaMedida({ texto: "Leitura do manômetro", unidade: "bar" }, "pressão")).toBe(true);
    expect(itemDaMedida(corrente, "pressão")).toBe(false);
    expect(itemDaMedida(succao, "corrente")).toBe(false);
  });

  it("todas as palavras da medida precisam estar no item", () => {
    expect(itemDaMedida(succao, "pressão de descarga")).toBe(false);
    expect(itemDaMedida(insuflamento, "temperatura de insuflamento")).toBe(true);
  });
});

describe("repeticoes: o mesmo item marcado em duas ou mais visitas do mesmo equipamento", () => {
  const a = (atividadeId: string, equipamentoId: string, item: string, dia: number, tipo: AlertaFormulario["tipo"] = "atencao"): AlertaFormulario => ({
    tipo, osId: `o-${atividadeId}`, osNumero: `OS-${atividadeId}`, atividadeId, equipamentoId, equipamento: `Equipamento ${equipamentoId}`,
    cliente: "Cliente", formulario: "Checklist do equipamento", item, resposta: tipo === "atencao" ? "Atenção" : "95 psi", faixa: null,
    observacao: null, em: new Date(Date.UTC(2026, 11, dia, 13)),
  });

  it("duas visitas repetem; uma visita só, não", () => {
    const r = repeticoes([a("v1", "e1", "Dreno desobstruído", 5), a("v2", "e1", "Dreno desobstruído", 9), a("v3", "e1", "Filtro limpo", 9)]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ item: "Dreno desobstruído", equipamentoId: "e1" });
    expect(r[0].vezes.map((v) => v.atividadeId)).toEqual(["v1", "v2"]);
  });

  it("o mesmo item na mesma visita conta uma vez", () => {
    expect(repeticoes([a("v1", "e1", "Dreno desobstruído", 5), a("v1", "e1", "Dreno desobstruído", 5)])).toEqual([]);
  });

  it("equipamentos diferentes e tipos diferentes não se somam", () => {
    expect(repeticoes([a("v1", "e1", "Dreno desobstruído", 5), a("v2", "e2", "Dreno desobstruído", 9)])).toEqual([]);
    expect(repeticoes([a("v1", "e1", "Pressão de sucção", 5, "fora_da_faixa"), a("v2", "e1", "Pressão de sucção", 9, "atencao")])).toEqual([]);
  });

  it("o item que mais se repete vem primeiro", () => {
    const r = repeticoes([
      a("v1", "e1", "Filtro limpo", 1), a("v2", "e1", "Filtro limpo", 2),
      a("v1", "e1", "Dreno desobstruído", 1), a("v2", "e1", "Dreno desobstruído", 2), a("v3", "e1", "Dreno desobstruído", 3),
    ]);
    expect(r.map((x) => [x.item, x.vezes.length])).toEqual([["Dreno desobstruído", 3], ["Filtro limpo", 2]]);
  });
});
