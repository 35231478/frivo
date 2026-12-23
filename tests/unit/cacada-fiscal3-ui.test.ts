// @vitest-environment happy-dom
/**
 * Caçada fiscal, 3ª volta (docs/varredura/cacada-fiscal3.md), a tela:
 *  - FC3-8: no "Em aberto" (orçamentos sem nota) o Exportar fica apagado com o porquê (antes: baixava todas as notas);
 *  - FC3-9: "Abrir as regras fiscais" e "Abrir Série e numeração" abrem a aba certa (antes: sempre Naturezas).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";
import type { DadosCentralNfe } from "@/lib/nfe/central-nfe-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const nav = vi.hoisted(() => ({ sp: "tipo=nfe" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/notas-fiscais", useSearchParams: () => new URLSearchParams(nav.sp),
  redirect: (url: string) => { throw Object.assign(new Error("NEXT_REDIRECT"), { url }); },
}));
vi.mock("@/components/ui/avisos", () => ({ toast: () => {}, confirmar: async () => true }));
vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null, itens: [], total: 0 }), { status: 200, headers: { "Content-Type": "application/json" } })));

let root: Root;
let caixa: HTMLDivElement;
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string, el: ParentNode = document) => el.querySelector(sel) as HTMLElement | null;

const DADOS = (situacao: string): DadosCentralNfe => ({
  notas: [], pendentes: [], total: 0, pagina: 1, porPagina: 50, semNcm: 0, passos: [],
  resumo: {
    aberto: { q: 3, v: 4200 }, pendentes: { q: 0, v: 0 }, transmissao: { q: 0, v: 0 }, emitidas: { q: 5, v: 9000 }, falha: { q: 0, v: 0 },
    canceladas: { q: 0, v: 0 }, total: { q: 5, v: 9000 },
  },
  filtros: { q: "", situacao, periodo: { tipo: "mes", mes: "2026-12", de: null, ate: null, rotulo: "Dezembro de 2026" } },
} as unknown as DadosCentralNfe);

async function montar(el: React.ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const permissoes = montarPermissoes({ financeiro: ["visualizar", "fiscal", "emitirNfe"] });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", empresaId: "e1" } as any, el)); });
  await esperar();
}

async function menuExportar(situacao: string) {
  nav.sp = situacao ? `tipo=nfe&situacao=${situacao}` : "tipo=nfe";
  const { NfeCentralView } = await import("@/components/fiscal/nfe-central");
  await montar(createElement(NfeCentralView, { dados: DADOS(situacao) }));
  await act(async () => { $("[data-acoes-nfe]")!.click(); });
  await esperar();
  const csv = $('[data-item="exportar-csv"]')!;
  return { apagado: csv.hasAttribute("data-desabilitado"), texto: csv.getAttribute("title") ?? "" };
}

describe("Caçada fiscal 3: a tela", () => {
  it("FC3-8: no Em aberto o Exportar fica apagado com o porquê; nas outras situações, liberado", async () => {
    const aberto = await menuExportar("aberto");
    expect(aberto.apagado).toBe(true);
    expect(aberto.texto).toContain("Em aberto lista orçamentos, não notas");
    act(() => root.unmount());
    expect((await menuExportar("")).apagado).toBe(false);
  });

  it("FC3-9: /configuracoes/nfe-produto?aba=regras leva a aba da NF-e (nfe=regras), e a gaveta abre nela", async () => {
    const { default: Page } = await import("@/app/(dashboard)/configuracoes/nfe-produto/page");
    const destino = await (Page as any)({ searchParams: Promise.resolve({ aba: "regras" }) }).catch((e: any) => e.url);
    expect(destino).toMatch(/[?&]nfe=regras$/);
    nav.sp = "aba=fiscal&secao=nfe-produto&nfe=series";
    const { NfeProdutoConfig } = await import("@/components/fiscal/nfe-produto-config");
    await montar(createElement(NfeProdutoConfig, { podeEditar: true }));
    expect($("[data-aba-nfe]")?.getAttribute("data-aba-nfe")).toBe("series");
  });
});
