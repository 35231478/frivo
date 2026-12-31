// @vitest-environment happy-dom
/**
 * Informar recebimento e pagamento pelo celular: o dinheiro vem antes das informações do lançamento, com a conta já
 * escolhida quando a empresa só tem uma. No computador, a ordem do Conta Azul continua.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { contaSugeridaNaBaixa } from "@/lib/financeiro/conta-padrao";
import { resumoDoLancamento } from "@/components/financeiro/detalhe/blocos-informar";
import { PainelInformar } from "@/components/financeiro/detalhe/painel-informar";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("a conta que já vem na baixa", () => {
  const db = (contas: { id: string; padrao?: boolean; tipo?: string }[]) => ({ contaBancaria: { findMany: async () => contas.map((c) => ({ padrao: false, tipo: null, ...c })) } }) as any;
  it("a padrão; sem padrão, a única, sem contar o cartão; com duas, a pessoa escolhe", async () => {
    expect(await contaSugeridaNaBaixa("e1", db([{ id: "a" }, { id: "b", padrao: true }]))).toBe("b");
    expect(await contaSugeridaNaBaixa("e1", db([{ id: "a" }, { id: "c", tipo: "CARTAO_CREDITO" }]))).toBe("a");
    expect(await contaSugeridaNaBaixa("e1", db([{ id: "a" }, { id: "b" }]))).toBeNull();
    expect(await contaSugeridaNaBaixa("e1", db([]))).toBeNull();
  });
});

describe("a ordem no celular", () => {
  it("o dinheiro primeiro, com o cliente e a descrição em cima; o lançamento e o rateio vão para baixo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
    expect(resumoDoLancamento({ pessoa: "Padaria Trigo Novo", descricao: "Limpeza de três splits" })).toBe("Padaria Trigo Novo · Limpeza de três splits");
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => { root!.render(createElement(PainelInformar, {
      aberto: true, tipo: "receita", numero: "CR-1", valorParcela: 540, saldo: 540, inicial: { formaPagamento: null, contaBancariaId: "a" }, motivoValor: () => null,
      onCancelar: () => {}, onConfirmar: async () => null, resumo: "Padaria Trigo Novo · Limpeza de três splits",
      antes: createElement("p", { id: "antes" }), depois: createElement("p", { id: "depois" }),
    })); });
    const ordem = (id: string) => document.getElementById(id)!.parentElement!.className;
    expect([ordem("antes"), ordem("depois")]).toEqual(["max-md:order-1", "max-md:order-2"]);
    expect(document.querySelector("[data-resumo-informar]")!.className).toContain("md:hidden");
  });
});
