// @vitest-environment happy-dom
/**
 * O campo de equipe do contrato, do plano e do item: "(indisponível)" só quando a lista chegou e o gravado não está nela.
 * Lista carregando ou que falhou (sem rede, erro do servidor) mostra o nome, sem afirmar que a equipe foi inativada.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CampoExecutor, useOpcoesExecutor } from "@/components/pmoc/pmoc-executor-campo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

function Campo() {
  return createElement(CampoExecutor, { rotulo: "Equipe da preventiva", valor: "e:n", vazio: "Sem equipe", onChange: () => {}, atual: { valor: "e:n", nome: "Equipe Norte" }, opcoes: useOpcoesExecutor() });
}
async function opcoes(equipes: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string) => (String(url).includes("equipes") ? equipes() : Promise.resolve(Response.json([])))));
  const caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(Campo)); await new Promise((r) => setTimeout(r, 20)); });
  return [...caixa.querySelectorAll("option")].map((o) => o.textContent);
}

describe("Equipe gravada no campo", () => {
  it("a lista chegou com a equipe: uma opção só, sem aviso", async () => {
    expect(await opcoes(async () => Response.json([{ id: "n", nome: "Norte" }]))).toEqual(["Sem equipe", "Equipe Norte"]);
  });
  it("a lista chegou sem a equipe: indisponível", async () => {
    expect(await opcoes(async () => Response.json([]))).toEqual(["Sem equipe", "Equipe Norte (indisponível)"]);
  });
  it.each([
    ["carregando", () => new Promise<Response>(() => {})],
    ["sem rede", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["erro do servidor", async () => Response.json({ error: "x" }, { status: 500 })],
  ])("%s: só o nome", async (_, equipes) => {
    expect(await opcoes(equipes)).toEqual(["Sem equipe", "Equipe Norte"]);
  });
});
