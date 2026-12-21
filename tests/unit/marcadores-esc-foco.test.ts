// @vitest-environment happy-dom
/**
 * ROBO-36 (docs/varredura/robo/acessibilidade.md): no "Adicionar" dos marcadores da OS e do orçamento, fechar a lista
 * com Esc mandava o foco para o início da página. Agora o Esc fecha e devolve o foco ao "Adicionar".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null;
beforeEach(() => { globalThis.fetch = vi.fn(async () => new Response("[]", { status: 200 })) as any; });
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

async function montar(el: React.ReactElement) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  await act(async () => { root = createRoot(caixa); root.render(el); });
}

async function abrirEFecharComEsc() {
  const botao = document.querySelector<HTMLButtonElement>("[data-adicionar-marcador]")!;
  botao.focus();
  await act(async () => { botao.click(); });
  expect(document.querySelector("[aria-label='Pesquisar marcadores']")).not.toBeNull();
  expect(document.activeElement).not.toBe(botao);
  await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(document.querySelector("[aria-label='Pesquisar marcadores']")).toBeNull();
  return botao;
}

describe("ROBO-36: Esc nos marcadores devolve o foco ao Adicionar", () => {
  it("na OS", async () => {
    const { MarcadoresOs } = await import("@/components/os/ficha/marcadores-os");
    await montar(createElement(MarcadoresOs, { osId: "os1", iniciais: [], podeEditar: true }));
    const botao = await abrirEFecharComEsc();
    expect(document.activeElement).toBe(botao);
  });

  it("no orçamento", async () => {
    const { MarcadoresOrcamento } = await import("@/components/orcamento/marcadores-contratante");
    await montar(createElement(MarcadoresOrcamento, { orcamentoId: "o1", iniciais: [], opcoes: [], podeEditar: true }));
    const botao = await abrirEFecharComEsc();
    expect(document.activeElement).toBe(botao);
  });
});
