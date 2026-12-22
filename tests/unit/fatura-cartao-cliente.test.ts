// @vitest-environment happy-dom
/**
 * Varredura (cartão): a aba Faturas vai para o cliente com dados (FaturasCartaoCliente). Feita no servidor, a marcação
 * grande ia dentro do JanelasConciliacao (cliente) e o Next 15.5 não trocava a tela no clique da aba, das setas e do
 * histórico, nem no refresh depois de pagar a fatura.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { faturasDoCartao, type MovimentoCartao } from "@/lib/financeiro/fatura-cartao";
import { FaturasCartaoCliente, hrefFaturaCartao } from "@/components/financeiro/faturas-cartao-cliente";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/c 1", useSearchParams: () => new URLSearchParams(),
}));

const D = { diaFechamento: 5, diaVencimento: 12 };
const mov = (id: string, dia: string, valor: number): MovimentoCartao => ({
  id, origem: "PAGAMENTO", tipo: "SAIDA", dia, valor, descricao: `Compra ${id}`, nome: "Posto Sol", numero: id, href: "", categoriaId: null, parcela: null,
});

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

describe("aba Faturas no cliente", () => {
  it("os links de cada fatura saem do cartão (com o id codificado)", async () => {
    await act(async () => {
      root.render(createElement(FaturasCartaoCliente, {
        faturas: faturasDoCartao([mov("a", "2026-12-20", 100), mov("b", "2027-01-02", 50)], D, "2027-01-20"),
        mes: "2027-01", cartaoId: "c 1", hrefEditar: null,
      }));
    });
    expect(hrefFaturaCartao("c 1", "2027-02")).toBe("/financeiro/contas-financeiras/c%201?aba=faturas&fatura=2027-02");
    const itens = [...document.querySelectorAll<HTMLElement>("[data-item-fatura]")];
    expect(itens.length).toBeGreaterThan(1);
    for (const a of itens) expect(a.getAttribute("href")).toBe(hrefFaturaCartao("c 1", a.dataset.itemFatura!));
    const setas = [...document.querySelectorAll<HTMLElement>("[data-fatura-anterior], [data-fatura-proxima]")];
    expect(setas.length).toBeGreaterThan(0);
    for (const a of setas) expect(a.getAttribute("href")).toMatch(/^\/financeiro\/contas-financeiras\/c%201\?aba=faturas&fatura=\d{4}-\d{2}$/);
  });

  it("é componente de cliente, e a página usa ele sem função nas props", () => {
    expect(readFileSync("components/financeiro/faturas-cartao-cliente.tsx", "utf8").startsWith('"use client";')).toBe(true);
    const pagina = readFileSync("app/(dashboard)/financeiro/contas-financeiras/[id]/page.tsx", "utf8");
    expect(pagina).not.toContain("<FaturasCartao\n");
    const i = pagina.indexOf("<FaturasCartaoCliente");
    expect(i).toBeGreaterThan(-1);
    const bloco = pagina.slice(i, pagina.indexOf("/>", pagina.indexOf("} : null}", i)));
    expect(bloco).toContain("cartaoId={id}");
    expect(bloco).not.toContain("hrefFatura");
  });
});
