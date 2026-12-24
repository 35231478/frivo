// @vitest-environment happy-dom
/** O rodapé da tela cheia (components/ui/rodape-acoes) no celular: nenhuma ação sai da tela */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { RodapeAcoes } from "@/components/ui/rodape-acoes";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/" }));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
const montar = async (e: React.ReactElement) => { const d = document.body.appendChild(document.createElement("div")), r = createRoot(d); await act(async () => r.render(e)); return { d, sair: () => act(async () => r.unmount()) }; };

describe("o rodapé da tela cheia no celular", () => {
  const botoes = (...n: string[]) => n.map((t) => createElement("button", { key: t }, t));
  it("três ações descem de linha em vez de sair da tela; até duas ficam lado a lado, e a que não existe não conta", async () => {
    const { d, sair } = await montar(createElement("div", null,
      createElement(RodapeAcoes, { dados: { "data-tres": "" }, children: botoes("Descartar", "Salvar rascunho", "Confirmar e lançar") }),
      createElement(RodapeAcoes, { dados: { "data-duas": "" }, children: [false, ...botoes("Editar", "Receber")] })));
    const fila = (s: string) => d.querySelector(`[data-${s}] > div`)!.className;
    expect(fila("tres")).toContain("max-sm:flex-wrap");
    expect(fila("duas")).not.toContain("flex-wrap");
    await sair();
  });
});
