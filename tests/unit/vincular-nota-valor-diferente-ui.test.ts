// @vitest-environment happy-dom
/**
 * Vincular a nota do fornecedor a uma conta que já existe: quando o valor da conta não é o que a nota manda pagar
 * (combinado diferente ou imposto retido), a janela diz os dois valores. Igual, não diz nada.
 */
import { afterEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
afterEach(() => { act(() => root?.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function abrir(nota: object, conta: object) {
  const contas = [{ id: "c1", numero: "CP-10", descricao: "Compra PCI-1", fornecedor: "Parceiro Exemplo", valor: 900, vencimento: null, status: "PENDENTE", parecida: true, ...conta }];
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ contas }), { status: 200, headers: { "Content-Type": "application/json" } })));
  const { VincularConta } = await import("@/components/fiscal/recebidas-acoes");
  const caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(VincularConta, { nota: { id: "n1", serie: "1", numero: "55", emitenteNome: "Parceiro Exemplo", tipo: "NFSE", ...nota } as never, onFechar: () => {} })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  expect(document.querySelector("[data-conta-opcao]")).toBeTruthy();
  return (document.querySelector("[data-valor-diferente]")?.textContent ?? "").replace(/\s+/g, " ");
}

it("retenção na nota: mostra o líquido e que a conta não muda", async () => {
  const t = await abrir({ valor: 900, valorLiquido: 855 }, {});
  expect(t).toContain("R$ 900,00");
  expect(t).toContain("sem a retenção");
  expect(t).toContain("R$ 855,00");
  expect(t).toContain("Contas a pagar");
});

it("combinado diferente, com a conta já paga: acertar com o fornecedor", async () => {
  const t = await abrir({ valor: 950, valorLiquido: null }, { status: "PAGO_TOTAL" });
  expect(t).not.toContain("retenção");
  expect(t).toContain("com o fornecedor");
});

it("combinado diferente, com a conta da compra em aberto: a mudança é na compra, para o custo acompanhar", async () => {
  expect(await abrir({ valor: 950, valorLiquido: null }, {})).toContain("editar a compra");
});

it("mesmo valor: nenhum aviso", async () => {
  expect(await abrir({ valor: 900, valorLiquido: null }, {})).toBe("");
});
