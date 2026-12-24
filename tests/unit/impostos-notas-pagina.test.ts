// @vitest-environment happy-dom
/**
 * Impostos por nota fiscal com um ano de notas: a tela recebe só a página pedida, como os outros relatórios
 * (lib/relatorios/pagina.ts); os cartões e o Total continuam com todas as notas.
 */
import { describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { montarImpostosNotas, type NotaImpostosEntrada } from "@/lib/financeiro/impostos-notas";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import ImpostosNotasPage from "@/app/(dashboard)/financeiro/relatorios/impostos-notas/page";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const sem = { pis: 0, cofins: 0, ir: 0, csll: 0, inss: 0 };
const notas = Array.from({ length: 120 }, (_, i) => ({
  id: `n${i + 1}`, numero: String(i + 1), dia: "2026-03-10", clienteId: "c1", cliente: "Clínica Fictícia", fatura: null,
  valorServicos: 100, desconto: 0, aliquotaIss: 5, issRetido: false, federais: sem,
})) as unknown as NotaImpostosEntrada[];

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: () => {}, replace: vi.fn(), back: () => {} }), redirect: vi.fn(), notFound: vi.fn(),
  usePathname: () => "/financeiro/relatorios/impostos-notas", useSearchParams: () => new URLSearchParams("periodo=ano&pagina=3"),
}));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: async () => ({ user: { empresaId: "e1", permissoes: permissoesTotais(), role: "ADMIN" } }) }));
vi.mock("@/lib/financeiro/impostos-notas-server", () => ({
  impostosNotasDaEmpresa: async () => ({
    periodo: { tipo: "ano", mes: null, de: null, ate: null, ref: null, dias: { de: "2026-01-01", ate: "2026-12-31" }, rotulo: "2026" },
    filtro: null, situacao: "autorizadas", clientes: [], cliente: null, ...montarImpostosNotas(notas),
  }),
}));

describe("Impostos por nota fiscal, uma página por vez", () => {
  it("a terceira página de 120 notas tem as 20 últimas; o Total e os cartões são das 120", async () => {
    const tela = (await ImpostosNotasPage({ searchParams: Promise.resolve({ periodo: "ano", pagina: "3" }) })) as ReactElement;
    const caixa = document.body.appendChild(document.createElement("div")), root = createRoot(caixa);
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), usuarioId: "u1", empresaId: "e1" } as any, tela)); });
    const linhas = [...caixa.querySelectorAll("[data-nota-impostos]")].map((l) => l.getAttribute("data-nota-impostos"));
    expect(linhas).toEqual([...Array.from({ length: 20 }, (_, i) => `n${i + 101}`), "total"]);
    expect(caixa.querySelector('[data-nota-impostos="total"]')!.textContent).toContain("12.000,00");
    expect(caixa.querySelector('[data-cartao-impostos="notas"]')!.textContent).toContain("120");
    expect(caixa.querySelector("[data-paginacao-relatorio]")!.textContent).toContain("120");
    act(() => root.unmount());
  });
});
