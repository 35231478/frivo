// @vitest-environment happy-dom
/**
 * Cobrança C5 — a tela "Despesas possivelmente duplicadas" num DOM de verdade: os grupos (fornecedor, valor,
 * vencimento, as contas com o link do painel da despesa), o "Não são duplicadas" (pergunta, manda o grupo inteiro,
 * avisa e recarrega; apagado sem Fluxo de caixa) e a tela vazia.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, permissoesVazias } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh }), usePathname: () => "/financeiro/contas-pagar/duplicadas", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); refresh.mockReset(); });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

const conta = (id: string, numero: string, status = "PENDENTE") => ({
  id, numero, descricao: `Aluguel ${numero}`, fornecedorId: "f1", fornecedor: "Imobiliária Sul", valor: 1500, vencimento: "2027-02-10",
  status, lancamentoId: null, conferida: false, href: `/financeiro/contas-pagar/${id}`,
});
const GRUPOS = [{ chave: "id:f1|150000|2027-02-10", fornecedor: "Imobiliária Sul", valor: 1500, vencimento: "2027-02-10", contas: [conta("d1", "101"), conta("d2", "102", "PAGO_TOTAL")] }];

async function montar(grupos: unknown[] = GRUPOS, permissoes = permissoesTotais()) {
  const { DespesasDuplicadas } = await import("@/components/financeiro/despesas-duplicadas");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", empresaId: "e1" } as any,
      createElement("div", null, createElement(DespesasDuplicadas, { grupos } as any), createElement(Avisos))));
  });
}

describe("Despesas possivelmente duplicadas: a tela", () => {
  it("o grupo: fornecedor, valor, vencimento e as contas, cada uma abrindo o painel da despesa", async () => {
    await montar();
    expect(txt($("[data-grupo-fornecedor]"))).toBe("Imobiliária Sul");
    expect(txt($("[data-grupo-valor]"))).toBe("R$ 1.500,00");
    expect(txt($("[data-grupo-vencimento]"))).toBe("10/02/2027");
    expect($$("[data-conta-duplicada]").map((li) => li.getAttribute("data-conta-duplicada"))).toEqual(["d1", "d2"]);
    expect($$("[data-abrir-conta]").map((a) => a.getAttribute("href"))).toEqual(["/financeiro/contas-pagar/d1", "/financeiro/contas-pagar/d2"]);
    expect($$("[data-conta-status]").map(txt)).toEqual(["Em aberto", "Pago"]);
    expect($("[data-voltar-contas-pagar]")!.getAttribute("href")).toBe("/financeiro/contas-pagar");
  });

  it("'Não são duplicadas': pergunta, manda o grupo inteiro, avisa e recarrega", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ marcadas: 2 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await montar();
    await clicar($("[data-nao-sao-duplicadas]"));
    expect(txt(document.body)).toContain("Uma conta nova igual traz o aviso de volta");
    const confirmar = $$("button").find((b) => txt(b) === "Não são duplicadas" && !b.hasAttribute("data-nao-sao-duplicadas"));
    await clicar(confirmar!);
    await esperar();
    expect(fetchMock).toHaveBeenCalledWith("/api/financeiro/despesas-duplicadas", expect.objectContaining({ method: "POST", body: JSON.stringify({ contas: ["d1", "d2"] }) }));
    expect(txt(document.body)).toContain("Marcadas como não duplicadas.");
    expect(refresh).toHaveBeenCalled();
  });

  it("a falha avisa e não recarrega", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ erro: "Contas não encontradas." }), { status: 404 })));
    await montar();
    await clicar($("[data-nao-sao-duplicadas]"));
    await clicar($$("button").find((b) => txt(b) === "Não são duplicadas" && !b.hasAttribute("data-nao-sao-duplicadas"))!);
    await esperar();
    expect(txt(document.body)).toContain("Contas não encontradas.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("sem Fluxo de caixa: o botão fica apagado, com o porquê", async () => {
    const p = permissoesVazias(); p.financeiro.visualizar = true;
    await montar(GRUPOS, p);
    const b = $<HTMLButtonElement>("[data-nao-sao-duplicadas]")!;
    expect(b.disabled).toBe(true);
    expect(b.title).toContain("Fluxo de caixa");
  });

  it("nada parecido: a explicação de quando aparece", async () => {
    await montar([]);
    expect(txt($("[data-duplicadas-vazio]"))).toContain("mesmo fornecedor tiverem o mesmo valor e o mesmo vencimento");
  });
});
