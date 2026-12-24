// @vitest-environment happy-dom
/** Impostos por nota fiscal com muitas notas: a tabela sai em lotes e a linha do total soma todas, também as que ainda não aparecem. */
import { afterEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { FEDERAIS, montarImpostosNotas, type Federais } from "@/lib/financeiro/impostos-notas";
import { ImpostosNotasView } from "@/components/financeiro/impostos-notas-view";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro/relatorios/impostos-notas", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
afterEach(() => { act(() => root.unmount()); caixa.remove(); });
const txt = (s: string) => (caixa.querySelector(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const notas = () => caixa.querySelectorAll("[data-nota-impostos]:not([data-nota-impostos=total])").length;

it("250 notas de R$ 100,00 com ISS de 5%: 100 por vez, e o total é sempre o das 250", async () => {
  const federais = Object.fromEntries(FEDERAIS.map((d) => [d.chave, 0])) as unknown as Federais;
  const { linhas, total } = montarImpostosNotas(Array.from({ length: 250 }, (_, i) => ({
    id: `n${i}`, numero: String(i + 1), dia: "2026-06-15", clienteId: "c", cliente: "Clínica Alfa", fatura: null,
    valorServicos: 100, valorDesconto: 0, aliquotaIss: 5, issRetido: false, federais,
  })));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const periodo = periodoTela(lerPeriodo({ de: "2026-01-01", ate: "2026-12-31" }, new Date("2026-12-24T12:00:00Z")));
  await act(async () => root.render(createElement(ImpostosNotasView, { periodo, filtro: null, situacao: "autorizadas", clientes: [], cliente: null, linhas, total } as any)));
  expect(notas()).toBe(100);
  expect(txt("[data-ver-mais-lote]")).toBe("Mostrando 100 de 250Ver mais 100");
  expect(txt("[data-nota-impostos=total]")).toContain("25.000,00");
  expect(txt("[data-nota-impostos=total]")).toContain("1.250,00");
  for (let i = 0; i < 2; i++) await act(async () => (caixa.querySelector("[data-ver-mais]") as HTMLElement).click());
  expect(notas()).toBe(250);
  expect(caixa.querySelector("[data-ver-mais-lote]")).toBeNull();
  expect(txt("[data-nota-impostos=total]")).toContain("25.000,00");
});
