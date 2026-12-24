// @vitest-environment happy-dom
/** Prova das funções (linha 55): em Notas recebidas, "Mais opções" leva ao pacote do contador; só para quem gerencia */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// Sempre os mesmos: a lista recalcula quando o endereço ou o roteador muda
const nav = vi.hoisted(() => ({ sp: new URLSearchParams(), rt: { push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} } }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.rt,
  usePathname: () => "/financeiro/notas-recebidas", useSearchParams: () => nav.sp,
}));

let root: Root | null = null, caixa: HTMLElement;
async function montar(props: Record<string, unknown>) {
  const { TopoRecebidas } = await import("@/components/fiscal/notas-recebidas");
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ListaUrl as any, { chave: "t", qAtual: "", lembrarFiltros: false }, createElement(TopoRecebidas as any, { total: 0, podeAtualizar: true, ...props }))); });
}
const botao = () => [...document.querySelectorAll("button")].find((b) => /Mais opções/.test(b.textContent ?? "") || /Mais opções/.test(b.getAttribute("aria-label") ?? ""));
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });

describe("Notas recebidas: Enviar ao contador", () => {
  it("quem gerencia as Configurações tem o atalho para o Contador", async () => {
    await montar({ podeContador: true });
    await act(async () => { botao()!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    const a = document.querySelector<HTMLAnchorElement>("[data-enviar-contador]")!;
    expect(a.textContent).toContain("Enviar ao contador");
    expect(a.getAttribute("href")).toContain("secao=contador");
  });
  it("sem a permissão, e sem reprocessar, não há Mais opções", async () => {
    await montar({});
    expect(botao()).toBeUndefined();
  });
});
