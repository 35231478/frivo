/**
 * App do técnico (PR5) — "O que levar": o "separei" por dia (só no aparelho) e de qual OS vem cada material.
 * Regras puras: lib/tecnico/separei.
 */
import { describe, expect, it } from "vitest";
import { limparSeparados, marcarSeparado, origensDosMateriais, separadosDoDia, textoSeparados } from "@/lib/tecnico/separei";

const HOJE = "2026-11-12", AMANHA = "2026-11-13", ONTEM = "2026-11-11";
const m = (chave: string, quantidade = 1) => ({ chave, descricao: chave, unidade: "un", quantidade });

describe("separei", () => {
  it("marca e desmarca por dia, sem mudar o guardado; os dias que já passaram saem", () => {
    const antes = { [ONTEM]: ["a"], [AMANHA]: ["x"] };
    const g = marcarSeparado(antes, HOJE, "a", true, HOJE);
    expect(g).toEqual({ [AMANHA]: ["x"], [HOJE]: ["a"] });
    expect(antes).toEqual({ [ONTEM]: ["a"], [AMANHA]: ["x"] }); // não mudou
    expect(marcarSeparado(g, HOJE, "b", true, HOJE)[HOJE]).toEqual(["a", "b"]);
    expect(marcarSeparado(g, HOJE, "a", false, HOJE)).toEqual({ [AMANHA]: ["x"] }); // dia vazio sai
    expect(marcarSeparado(null, HOJE, "a", true, HOJE)).toEqual({ [HOJE]: ["a"] });
    expect(limparSeparados(g, HOJE)).toEqual({ [AMANHA]: ["x"] });
  });

  it("só conta o que ainda está na lista do dia (material que saiu da previsão não conta)", () => {
    const g = { [HOJE]: ["a", "sumiu"] };
    expect([...separadosDoDia(g, HOJE, [m("a"), m("b")])]).toEqual(["a"]);
    expect(separadosDoDia(g, AMANHA, [m("a")]).size).toBe(0);
  });

  it("o texto do progresso", () => {
    expect([textoSeparados(0, 1), textoSeparados(1, 3), textoSeparados(3, 3)]).toEqual(["0 de 1 separado", "1 de 3 separados", "Tudo separado"]);
  });

  it("de qual OS vem cada material: cada OS uma vez, encerrada fora, na ordem do dia", () => {
    const c = (osId: string, osNumero: string, status: string, materiais: ReturnType<typeof m>[]) => ({ osId, osNumero, status, materiais });
    const cartoes = [
      c("o1", "OS-1", "AGENDADA", [m("filtro", 2), m("gas")]),
      c("o2", "OS-2", "CONCLUIDA", [m("fita")]),
      c("o3", "OS-3", "EM_ANDAMENTO", [m("filtro")]),
      c("o1", "OS-1b", "AGENDADA", [m("filtro", 2)]), // a mesma OS de novo: não repete
      c("o4", "OS-4", "AGENDADA", [m("zero", 0)]),
    ];
    expect(Object.fromEntries(origensDosMateriais(cartoes))).toEqual({ filtro: ["OS-1", "OS-3"], gas: ["OS-1"] });
  });
});
