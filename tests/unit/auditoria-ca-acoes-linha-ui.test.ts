// @vitest-environment happy-dom
/**
 * Auditoria de padrão Conta Azul (docs/financeiro/auditoria-padrao-ca.md, G4): nas linhas das listas do financeiro o
 * menu abre por um botão "Ações ▾", como no Conta Azul. Fora do `AcoesComBotao` (os cartões do celular, as fichas)
 * segue o ⋮; um menu com gatilho próprio ("Relatórios ▾") não muda.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { Pencil } from "lucide-react";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro/extrato", useSearchParams: () => new URLSearchParams("") }));

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;

async function montar(el: React.ReactElement) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(el); });
}
const menu = (gatilho?: React.ReactNode) => createElement(MenuAcoes, { rotulo: "Ações do lançamento", gatilho, children: (f: () => void) =>
  createElement(ItemMenu, { id: "editar", icone: Pencil, onClick: f, children: "Editar lançamento" }) });

describe("Ações ▾ na linha", () => {
  it("dentro do AcoesComBotao o gatilho é o botão Ações, que abre o mesmo menu", async () => {
    await montar(createElement(AcoesComBotao, null, menu()));
    const b = $('[data-acao="menu"]')!;
    expect(b.textContent).toBe("Ações");
    expect(b.getAttribute("aria-label")).toBe("Ações do lançamento");
    await act(async () => { b.click(); });
    expect($("[data-menu-acoes]")?.textContent).toContain("Editar lançamento");
  });

  it("fora dele segue o ⋮; um gatilho próprio não muda", async () => {
    await montar(createElement("div", null, menu(), createElement(AcoesComBotao, null, menu("Relatórios"))));
    const [solto, proprio] = [...document.querySelectorAll('[data-acao="menu"]')];
    expect(solto.textContent).toBe("");
    expect(solto.querySelector("svg")).toBeTruthy();
    expect(proprio.textContent).toBe("Relatórios");
  });

  it("as quatro listas do financeiro ligam o botão na célula de ações", () => {
    for (const f of ["contas-receber-view", "contas-pagar-view", "extrato-view", "competencia-view"]) {
      expect(readFileSync(`components/financeiro/${f}.tsx`, "utf8"), f).toMatch(/acoes: (?:<AcoesComBotao>|\([^;]*?data-icones-linha>[^;]*?<AcoesComBotao>)/);
    }
  });
});
