// @vitest-environment happy-dom
/**
 * Cobertura do operacional, VO-11: no modal de inativar, "Não está em uso em nenhum registro." chegava no bloco
 * amarelo "Antes de confirmar, saiba que:", com cara de alerta. Sozinha, a frase vira uma linha neutra; com avisos
 * de verdade, o bloco de alerta continua igual.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { AVISO_SEM_USO, soAvisoSemUso } from "@/lib/cadastros/impacto-textos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }) }));

let root: Root | null = null;
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

async function montar(avisos: string[] | null) {
  const { AvisosImpacto } = await import("@/components/ui/inativar-registro");
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(AvisosImpacto, { avisos })); });
  return caixa;
}

afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

describe("VO-11: o impacto sem uso numa linha neutra", () => {
  it("só \"não está em uso\": linha neutra, sem o bloco de alerta nem o título", async () => {
    const c = await montar([AVISO_SEM_USO]);
    expect(c.querySelector("[data-avisos]")).toBeNull();
    expect(txt(c.querySelector("[data-sem-uso]"))).toBe(AVISO_SEM_USO);
    expect(txt(c)).not.toContain("Antes de confirmar");
  });

  it("com avisos de uso: o bloco de alerta de sempre", async () => {
    const c = await montar(["Em uso: 2 OS.", "Nada é apagado: esses registros seguem com o marcador (como “inativo”); só sai das novas escolhas."]);
    expect(c.querySelector("[data-sem-uso]")).toBeNull();
    expect(txt(c.querySelector("[data-avisos]"))).toContain("Antes de confirmar, saiba que:");
    expect(c.querySelectorAll("[data-avisos] li")).toHaveLength(2);
  });

  it("sem avisos: nada", async () => {
    const c = await montar(null);
    expect(c.innerHTML).toBe("");
  });

  it("soAvisoSemUso só reconhece a frase sozinha", () => {
    expect(soAvisoSemUso([AVISO_SEM_USO])).toBe(true);
    expect(soAvisoSemUso([AVISO_SEM_USO, "Outro aviso."])).toBe(false);
    expect(soAvisoSemUso(["Em uso: 1 OS."])).toBe(false);
    expect(soAvisoSemUso([])).toBe(false);
    expect(soAvisoSemUso(undefined)).toBe(false);
  });

  it("o servidor usa a mesma constante (o texto não se separa da tela)", () => {
    const fonte = readFileSync("lib/cadastros/servidor.ts", "utf8");
    expect(fonte).toContain("[AVISO_SEM_USO]");
    expect(fonte).not.toContain("\"Não está em uso em nenhum registro.\"");
  });
});
