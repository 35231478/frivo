// @vitest-environment happy-dom
/**
 * A busca das listas no celular simples e no 4G (23/12, docs/varredura/velocidade.md): a letra aparece na hora, a
 * resposta que chega no meio da digitação não apaga o que veio depois, e Limpar, voltar e link continuam valendo no campo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, startTransition, Suspense, use, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { DEBOUNCE_BUSCA_MS, useListagemUrl } from "@/components/listagem/use-listagem-url";
import { Enviados } from "@/lib/ui/texto-na-hora";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/lista", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/listagem/use-filtros-lembrados", () => ({ useFiltrosLembrados: () => {} }));

let root: Root; let caixa: HTMLDivElement;
beforeEach(() => { vi.useFakeTimers(); nav.replace.mockReset(); caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.useRealTimers(); });
const campo = () => caixa.querySelector<HTMLInputElement>("[data-busca]")!;
const digitar = (v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo(), v); campo().dispatchEvent(new Event("input", { bubbles: true })); });
const passar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("a lista com a busca no servidor", () => {
  function Lista({ q }: { q: string }) {
    const { busca, setBusca, limpar } = useListagemUrl({ chave: "teste", qAtual: q });
    return createElement("div", null, createElement(CampoBusca, { valor: busca, onChange: setBusca, placeholder: "Pesquisar" }),
      createElement("button", { id: "limpar", onClick: limpar }), createElement("p", { id: "tela" }, busca));
  }
  const abrir = (q: string) => act(() => { root.render(createElement(Lista, { q })); });

  it("busca uma vez depois da última letra e a tela em volta acompanha", async () => {
    abrir(""); digitar("ho"); digitar("hosp");
    expect(campo().value).toBe("hosp"); expect(caixa.querySelector("#tela")!.textContent).toBe("hosp");
    await passar(DEBOUNCE_BUSCA_MS + 10);
    expect(nav.replace.mock.calls.map((c) => c[0])).toEqual(["/lista?q=hosp"]);
    abrir("hosp"); expect(campo().value).toBe("hosp");
  });

  it("link, voltar e filtro lembrado aparecem no campo", async () => {
    abrir("hosp"); expect(campo().value).toBe("hosp");
    abrir("escola"); expect(campo().value).toBe("escola");
    abrir(""); expect(campo().value).toBe("");
  });

  it("Limpar esvazia o campo", async () => {
    abrir("hosp"); act(() => { caixa.querySelector<HTMLElement>("#limpar")!.click(); });
    expect(campo().value).toBe(""); abrir(""); expect(campo().value).toBe("");
  });

  it("apagar tudo busca de novo sem o termo", async () => {
    abrir("hosp"); digitar(""); await passar(DEBOUNCE_BUSCA_MS + 10);
    expect(nav.replace.mock.calls.map((c) => c[0])).toEqual(["/lista"]);
  });

  it("a resposta que chega com a pessoa ainda digitando não apaga as letras novas (4G)", async () => {
    // Como no Next: a navegação põe uma promessa no estado, dentro de uma transição, e a tela antiga fica até ela chegar
    let chegou!: () => void;
    function Rota() {
      const [q, setQ] = useState<string | Promise<string>>("");
      nav.replace.mockImplementation((u: string) => { const v = new URLSearchParams(u.split("?")[1]).get("q") ?? ""; const p = new Promise<string>((ok) => { chegou = () => ok(v); }); startTransition(() => setQ(p)); });
      return createElement(Lista, { q: typeof q === "string" ? q : use(q) });
    }
    act(() => { root.render(createElement(Suspense, { fallback: "carregando" }, createElement(Rota))); });
    digitar("hosp"); await passar(DEBOUNCE_BUSCA_MS + 10);
    digitar("hospit"); chegou(); await passar(50);
    expect(campo().value).toBe("hospit"); // antes, voltava para "hosp"
    digitar("hospital"); await passar(DEBOUNCE_BUSCA_MS + 10); chegou(); await passar(50);
    expect(nav.replace.mock.calls.map((c) => c[0])).toEqual(["/lista?q=hosp", "/lista?q=hospital"]);
    expect(campo().value).toBe("hospital");
  });
});

describe("a resposta atrasada", () => {
  it("o que a própria pessoa mandou é eco; o resto vem de fora e vale no campo", () => {
    const e = new Enviados();
    e.mandar("hosp"); e.mandar("hospital");
    expect(e.ehEco("hosp")).toBe(true); expect(e.ultimo).toBe("hospital");
    expect(e.ehEco("hospital")).toBe(true); expect(e.ehEco("hospital")).toBe(false);
    e.mandar("a"); expect(e.ehEco("veio do link")).toBe(false); expect(e.ultimo).toBeUndefined();
  });

  it("a tela que só confirma uma letra antiga não apaga as novas", () => {
    let mandar!: (v: string) => void; const recebidos: string[] = [];
    function Tela() { const [v, setV] = useState(""); mandar = setV; return createElement(CampoBusca, { valor: v, onChange: (x: string) => { recebidos.push(x); }, placeholder: "Pesquisar" }); }
    act(() => { root.render(createElement(Tela)); });
    digitar("ho"); digitar("hosp"); expect(recebidos).toEqual(["ho", "hosp"]);
    act(() => mandar("ho")); expect(campo().value).toBe("hosp"); // eco atrasado
    act(() => mandar("hosp")); expect(campo().value).toBe("hosp");
    act(() => mandar("")); expect(campo().value).toBe(""); // Limpar, de fora
  });
});
