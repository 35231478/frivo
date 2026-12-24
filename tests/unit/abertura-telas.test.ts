// @vitest-environment happy-dom
/**
 * Tempo de abertura das telas (docs/performance-abertura-telas.md):
 *  1. o service worker não baixa de novo a página a cada troca de endereço (cacheOnFrontEndNav desligado) e as regras
 *     dele só usam os caches frivo-* (os que o cacheOnFrontEndNav enchia nunca eram lidos);
 *  2. o link do menu não pré-carrega por aparecer, só com intenção (mouse, foco, dedo), e repassa os eventos da tela;
 *  3. o menu lateral, a barra de baixo do celular e as abas da tela usam esse link;
 *  4. o link de cada registro nas listas (e o botão Editar da linha de clientes) não pré-carrega a ficha;
 *  5. a OS aberta: as abas fora da Geral vêm em arquivo à parte.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const roteador = vi.hoisted(() => ({ prefetch: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => roteador, usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
// O Link do Next fora do App Router: um <a> que mostra o prefetch que recebeu
vi.mock("next/link", () => ({
  default: ({ prefetch, href, children, ...resto }: any) => createElement("a", { href, "data-prefetch": String(prefetch), ...resto }, children),
  useLinkStatus: () => ({ pending: false }),
}));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");

let raiz: Root | null = null;
let caixa: HTMLDivElement;
beforeEach(() => { roteador.prefetch.mockClear(); caixa = document.createElement("div"); document.body.appendChild(caixa); });
afterEach(() => { act(() => raiz?.unmount()); raiz = null; caixa.remove(); document.body.innerHTML = ""; });
async function montar(el: ReactElement) { raiz = createRoot(caixa); await act(async () => { raiz!.render(el); }); }
const disparar = async (el: Element, tipo: string) => { await act(async () => { el.dispatchEvent(new Event(tipo, { bubbles: true })); }); };

describe("1. o service worker", () => {
  it("não baixa a página de novo a cada troca de endereço", () => {
    const cfg = ler("next.config.ts");
    expect(cfg).toMatch(/cacheOnFrontEndNav: false,/);
    expect(cfg).toMatch(/aggressiveFrontEndNavCaching: false,/);
  });

  it("as regras só usam os caches frivo-* (os do cacheOnFrontEndNav não eram lidos por nenhuma)", async () => {
    const { cacheDoServiceWorker } = await import("../../next.config");
    const nomes = cacheDoServiceWorker.map((r) => (r.options as { cacheName?: string } | undefined)?.cacheName).filter(Boolean);
    expect(nomes.length).toBeGreaterThan(0);
    for (const n of nomes) expect(n).toMatch(/^frivo-/);
    // o app do técnico continua guardado para abrir sem sinal
    expect(nomes).toContain("frivo-tecnico");
  });
});

describe("2. o link do menu", () => {
  it("não pré-carrega por aparecer; pré-carrega no mouse, no foco e no toque", async () => {
    const { LinkMenu } = await import("@/components/layout/link-menu");
    await montar(createElement(LinkMenu, { href: "/ordens", "data-teste": "" } as any, "Ordens"));
    const a = document.querySelector("[data-teste]")!;
    expect(a.getAttribute("href")).toBe("/ordens");
    expect(a.getAttribute("data-prefetch")).toBe("false");
    expect(roteador.prefetch).not.toHaveBeenCalled();
    await disparar(a, "mouseover");
    expect(roteador.prefetch).toHaveBeenLastCalledWith("/ordens");
    await disparar(a, "focusin");
    await disparar(a, "touchstart");
    expect(roteador.prefetch).toHaveBeenCalledTimes(3);
  });

  it("os eventos que a tela passa continuam valendo", async () => {
    const { LinkMenu } = await import("@/components/layout/link-menu");
    const aoEntrar = vi.fn(), aoClicar = vi.fn();
    await montar(createElement(LinkMenu, { href: "/clientes", onMouseEnter: aoEntrar, onClick: aoClicar, "data-teste": "" } as any, "Clientes"));
    const a = document.querySelector("[data-teste]") as HTMLElement;
    await disparar(a, "mouseover");
    await act(async () => { a.click(); });
    expect(aoEntrar).toHaveBeenCalledTimes(1);
    expect(aoClicar).toHaveBeenCalledTimes(1);
  });
});

describe("3. quem usa o link do menu", () => {
  it("o menu lateral, a barra de baixo do celular e as abas da tela não usam o Link com pré-carregamento automático", () => {
    for (const f of ["components/layout/sidebar.tsx", "components/layout/mobile-bottom-nav.tsx", "components/layout/abas-da-tela.tsx"]) {
      const fonte = ler(f);
      expect(fonte, f).toContain('import { LinkMenu } from "@/components/layout/link-menu";');
      expect(fonte, f).not.toMatch(/<Link\b/);
    }
  });
});

describe("4. os links dos registros nas listas", () => {
  it("o link para a ficha de cada linha não pré-carrega (eram de 20 a 50 fichas montadas no servidor por abertura)", () => {
    const fontes = ["app/(dashboard)/clientes/page.tsx", "components/financeiro/contas-receber-view.tsx", "app/(dashboard)/equipamentos/equipamentos-lista-client.tsx"];
    for (const f of fontes) {
      const links = ler(f).match(/<Link\b[^>]*?href=\{[^>]*?>/g) ?? [];
      expect(links.length, f).toBeGreaterThan(0);
      for (const l of links) expect(l, f).toContain("prefetch={false}");
    }
  });
});

describe("5. a OS aberta", () => {
  it("as abas fora da Geral vêm em arquivo à parte (next/dynamic), com o aviso de carregando", () => {
    const fonte = ler("components/os/os-detalhe.tsx");
    for (const m of ["os-financeiro", "despesas-campo-os", "os-relatorios", "ficha/formularios-aba", "ficha/historico-os", "os-orcamento"]) {
      expect(fonte, m).toContain(`dynamic(() => import("@/components/os/${m}")`);
      expect(fonte, m).not.toContain(`from "@/components/os/${m}";`);
    }
    expect(fonte).toContain("data-carregando-aba");
  });

  it("a página da OS busca o que depende só da OS de uma vez (Promise.all), não uma leitura depois da outra", () => {
    const fonte = ler("app/(dashboard)/ordens/[id]/page.tsx");
    // as leituras que eram em série estão dentro do Promise.all
    const bloco = fonte.slice(fonte.indexOf("] = await Promise.all(["), fonte.indexOf("const { fatura, notaEmitida, faturamento, nadaACobrar } = cobranca;"));
    for (const x of ["carregarGaleria(", "contasVinculadas(", "contarFormulariosDaOs(", "osJaFaturada(", "configConferencia(", "obraDaOs(", "conversasDaOs(", "avisosChegadaDaOs("]) expect(bloco, x).toContain(x);
    // (duas são da releitura, que só acontece quando o ajuste da abertura mexeu na OS)
    expect(fonte.match(/await /g)?.length ?? 0).toBeLessThan(22);
  });
});
