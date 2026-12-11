/**
 * A32 — Equipamentos › Visão geral, as regras PURAS: os valores do equipamento (lib/equipamento/visao-geral) e a aba
 * que abre (components/equipamentos/equipamento-perfil › resolverAba).
 */
import { describe, expect, it, vi } from "vitest";
import { inicioRecentes, MESES_VALORES_RECENTES, resumirValores, semValores } from "@/lib/equipamento/visao-geral";

vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }));

const HOJE = new Date("2026-12-07T15:00:00.000Z");

describe("A32: os valores do equipamento", () => {
  it("peças cobradas e adicionais Cobrar somam; A avaliar fica à parte; Não cobrar não entra", () => {
    const v = resumirValores(
      [{ valor: 85, data: "2026-11-01T12:00:00.000Z" }, { valor: 40.1, data: "2025-01-01T12:00:00.000Z" }],
      [
        { valor: 120, data: "2026-10-01T12:00:00.000Z", status: "COBRAR" },
        { valor: 0, data: "2026-10-01T12:00:00.000Z", status: "A_AVALIAR" },
        { valor: 50, data: "2026-10-01T12:00:00.000Z", status: "A_AVALIAR" },
        { valor: 300, data: "2026-10-01T12:00:00.000Z", status: "NAO_COBRAR" },
      ],
      HOJE,
    );
    expect(v).toEqual({
      pecas: { total: 125.1, quantidade: 2 },
      adicionais: { total: 120, quantidade: 1 },
      aAvaliar: { total: 50, quantidade: 2 },
      total: 245.1,
      recentes: 205,
    });
    expect(semValores(v)).toBe(false);
  });

  it("centavos sem erro de ponto flutuante; valor inválido conta como zero", () => {
    const v = resumirValores([{ valor: 0.1, data: "2026-12-01" }, { valor: 0.2, data: "2026-12-01" }, { valor: Number.NaN, data: "2026-12-01" }], [], HOJE);
    expect(v.pecas).toEqual({ total: 0.3, quantidade: 3 });
    expect(v.total).toBe(0.3);
  });

  it("os últimos 12 meses: a partir do mesmo dia, 12 meses antes", () => {
    expect(MESES_VALORES_RECENTES).toBe(12);
    expect(inicioRecentes(HOJE).toISOString()).toBe("2025-12-07T15:00:00.000Z");
    const v = resumirValores([{ valor: 10, data: "2025-12-07T15:00:00.000Z" }, { valor: 7, data: "2025-12-07T14:59:59.000Z" }], [], HOJE);
    expect(v.recentes).toBe(10);
  });

  it("nada lançado: semValores (a seção diz 'Nada cobrado neste equipamento')", () => {
    expect(semValores(resumirValores([], [], HOJE))).toBe(true);
    expect(semValores(resumirValores([], [{ valor: 0, data: "2026-12-01", status: "NAO_COBRAR" }], HOJE))).toBe(true);
    expect(semValores(resumirValores([], [{ valor: 0, data: "2026-12-01", status: "A_AVALIAR" }], HOJE))).toBe(false);
  });
});

describe("A32: a aba que abre", () => {
  it("sem aba pedida, a Geral (como no Field); os nomes da tela também valem; ?aba=historico é o do cadastro", async () => {
    const { resolverAba } = await import("@/components/equipamentos/equipamento-perfil");
    expect(resolverAba(undefined)).toBe("dados");
    expect(resolverAba("visao")).toBe("visao");
    expect(resolverAba("geral")).toBe("dados");
    expect(resolverAba("atendimento")).toBe("atendimentos");
    expect(resolverAba("atendimentos")).toBe("atendimentos");
    expect(resolverAba("anexos")).toBe("anexos");
    expect(resolverAba("historico")).toBe("historico");
    expect(resolverAba("qualquer")).toBe("dados");
    // Sem a Visão geral (dados não carregados), a Geral
    expect(resolverAba(undefined, false)).toBe("dados");
    expect(resolverAba("visao", false)).toBe("dados");
  });
});
