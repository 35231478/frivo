// @vitest-environment happy-dom
/**
 * Item 3 (PMOC 12/2026) na aba "Planos de manutenção" do contrato, num DOM de verdade (o servidor é um substituto; as
 * regras e o banco estão em pmoc-varios-locais-pg): o aviso dos locais sem plano, o "Criar planos para os locais sem
 * plano" (um POST só, o aviso do resultado, a tela atualizada), o erro à vista, e sem locais sem plano, sem a ação.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { textoLocaisSemPlano } from "@/components/pmoc/criar-planos-dos-locais";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/contratos/kV", useSearchParams: () => new URLSearchParams() }));

let root: Root | undefined; let caixa: HTMLDivElement | undefined;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined; vi.unstubAllGlobals(); });

const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const ultimoToast = (tipo = "sucesso") => { const l = document.querySelectorAll(`[data-toast='${tipo}'] [data-toast-texto]`); return texto(l[l.length - 1] ?? null); };
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

const PLANOS = [{ id: "pSede", nome: "PMOC 2027 — Sede Centro", status: "PUBLICADO", dataInicio: "2027-01-01", dataExpiracao: "2027-12-31" }];
async function abrir(locaisSemPlano: { contratoId: string; nomes: string[] } | null) {
  const [{ PlanosManutencaoDoContrato }, { Avisos }] = await Promise.all([import("@/components/pmoc/pmoc-do-contrato"), import("@/components/ui/avisos")]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement("div", null, createElement(PlanosManutencaoDoContrato, { planos: PLANOS, novoHref: "/pmoc/novo?clienteId=c1&contratoId=kV", locaisSemPlano }), createElement(Avisos)));
  });
  await esperar();
}

describe("Planos de manutenção do contrato: os locais sem plano", () => {
  it("o texto: um local, até três pelo nome, mais que isso pelo número", () => {
    expect(textoLocaisSemPlano(["Anexo Norte"])).toBe("O local Anexo Norte ainda não tem plano.");
    expect(textoLocaisSemPlano(["Anexo Norte", "Galpão Sul"])).toBe("2 locais ainda não têm plano: Anexo Norte e Galpão Sul.");
    expect(textoLocaisSemPlano(["A", "B", "C"])).toBe("3 locais ainda não têm plano: A, B e C.");
    expect(textoLocaisSemPlano(["A", "B", "C", "D"])).toBe("4 locais ainda não têm plano.");
  });

  it("criar: um POST com o contrato, o aviso do resultado e a tela atualizada", async () => {
    respostas["POST /api/pmocs/do-contrato"] = { status: 201, corpo: {
      criados: [{ id: "n1", nome: "PMOC 2027 — Anexo Norte", local: "Anexo Norte", equipamentos: 2, comCronograma: true }, { id: "n2", nome: "PMOC 2027 — Galpão Sul", local: "Galpão Sul", equipamentos: 1, comCronograma: true }],
      jaTinham: [{ id: "pSede", nome: "PMOC 2027 — Sede Centro", local: "Sede Centro" }],
    } };
    await abrir({ contratoId: "kV", nomes: ["Anexo Norte", "Galpão Sul"] });
    expect(texto($("[data-locais-sem-plano]"))).toContain("2 locais ainda não têm plano: Anexo Norte e Galpão Sul.");
    expect($("[data-novo-plano]")).toBeTruthy();
    await clicar($("[data-criar-planos-dos-locais]"));
    expect(pedidos).toEqual([{ url: "/api/pmocs/do-contrato", metodo: "POST", corpo: { contratoId: "kV" } }]);
    expect(ultimoToast()).toBe("2 planos de manutenção criados em rascunho. Confira e publique.");
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("o erro do servidor aparece e nada atualiza", async () => {
    respostas["POST /api/pmocs/do-contrato"] = { status: 403, corpo: { erro: "Sem permissão para esta ação. Fale com o administrador." } };
    await abrir({ contratoId: "kV", nomes: ["Galpão Sul"] });
    await clicar($("[data-criar-planos-dos-locais]"));
    expect(texto($("[data-erro-criar-planos]"))).toBe("Sem permissão para esta ação. Fale com o administrador.");
    expect(navegacao.refresh).not.toHaveBeenCalled();
  });

  it("sem locais sem plano (ou para quem não cria plano), sem a ação", async () => {
    await abrir(null);
    expect($("[data-criar-planos-dos-locais]")).toBeNull();
    expect($("[data-pmoc-ligado='pSede']")).toBeTruthy();
  });
});
