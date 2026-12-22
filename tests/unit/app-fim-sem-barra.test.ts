import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { espacoNoFimDaTela } from "@/lib/tecnico/fundo-da-tela";

/**
 * Varredura do app (22/12), iPhone: nas telas sem a barra de baixo (checklist do veículo, travas), o fim da página
 * ficava embaixo da barra de gestos do iPhone: o espaço do fim era o da barra do app (0 px sem ela) + 1rem, sem a área
 * segura. Sem a barra, o espaço do fim leva a área segura.
 */
describe("o fim da tela sem a barra de baixo", () => {
  it("sem a barra: a área segura + folga; com a barra: a altura da barra + folga (como antes)", () => {
    expect(espacoNoFimDaTela(true)).toBe("calc(var(--area-segura-baixo, 0px) + 1rem)");
    expect(espacoNoFimDaTela(false)).toBe("calc(var(--tec-barra, 6rem) + 1rem)");
  });
  it("o app usa a regra no <main>", () => {
    expect(readFileSync("components/tecnico/app-tecnico.tsx", "utf8")).toMatch(/paddingBottom: espacoNoFimDaTela\(semBarra\)/);
  });
});
