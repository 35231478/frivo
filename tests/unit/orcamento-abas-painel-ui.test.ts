// @vitest-environment happy-dom
/**
 * Varredura 16/12: as abas do orçamento (Geral, Itens, Anexos, Histórico, Ordem de serviço, Cobrança) trocam na tela.
 * Pelo router (Link ?aba=), o clique se perdia muitas vezes no painel aberto pela lista (a navegação da rota
 * interceptada não se completava) e, aberto por link, a troca empilhava um 2º painel. Agora a aba troca na hora,
 * o endereço acompanha (?aba=) e Ctrl/Cmd + clique continua abrindo a aba em outra aba do navegador.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: [] as string[], replace: [] as string[], refresh: 0 }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: (u: string) => nav.replace.push(u), refresh: () => { nav.refresh++; }, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;

beforeAll(async () => {
  await Promise.all([import("@/components/orcamento/painel-orcamento"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(() => { nav.push = []; nav.replace = []; nav.refresh = 0; window.history.replaceState(null, "", "/orcamentos/o1"); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; });

const TOPO = { id: "o1", codigo: "ORC-9", nome: "Teste", atualizadoEm: "16/12/2026 22:07", etapa: "RASCUNHO", tokenPublico: "tk", podeEditar: true };
const PAINEIS = Object.fromEntries(["geral", "itens", "anexos", "historico", "os", "cobranca"].map((id) => [id, createElement("div", { "data-aba-conteudo": id }, `conteúdo ${id}`)]));

async function montar(aba = "geral") {
  const [{ PainelOrcamento }, { PermissoesProvider }] = await Promise.all([import("@/components/orcamento/painel-orcamento"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(PainelOrcamento as any, {
      topo: TOPO, aba, compartilhar: null, paineis: PAINEIS,
      abas: [{ id: "geral" }, { id: "itens", total: 1 }, { id: "anexos", total: 0 }, { id: "historico" }, { id: "os", total: 0 }, { id: "cobranca", total: 0 }],
    }) }));
  });
}
const conteudo = () => [...document.querySelectorAll("[data-aba-conteudo]")].map((e) => e.getAttribute("data-aba-conteudo"));
const ativa = () => document.querySelector("[data-aba][aria-current=page]")?.getAttribute("data-aba");
const clicar = async (id: string, init: MouseEventInit = {}) => {
  const ev = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  await act(async () => { document.querySelector(`[data-aba="${id}"]`)!.dispatchEvent(ev); });
  return ev;
};

describe("abas do orçamento", () => {
  it("abre na aba pedida no endereço e mostra só o conteúdo dela", async () => {
    await montar("itens");
    expect(ativa()).toBe("itens");
    expect(conteudo()).toEqual(["itens"]);
  });

  it("o clique troca a aba na hora, sem o router, e o endereço acompanha", async () => {
    await montar();
    for (const id of ["itens", "anexos", "geral", "os", "cobranca", "historico", "itens"]) {
      const ev = await clicar(id);
      expect(ev.defaultPrevented).toBe(true);
      expect(ativa()).toBe(id);
      expect(conteudo()).toEqual([id]);
      expect(window.location.search).toBe(`?aba=${id}`);
    }
    expect(nav.push).toEqual([]);
    expect(nav.replace).toEqual([]);
  });

  it("Ctrl/Cmd + clique fica com o navegador (abre em outra aba): a tela não troca", async () => {
    await montar();
    const ev = await clicar("itens", { ctrlKey: true });
    expect(ev.defaultPrevented).toBe(false);
    expect(ativa()).toBe("geral");
    expect(document.querySelector('[data-aba="itens"]')!.getAttribute("href")).toBe("?aba=itens");
  });
});
