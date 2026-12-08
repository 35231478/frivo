// @vitest-environment happy-dom
/**
 * Varredura do Financeiro (PR 6b), custo de pessoal:
 *  - FIN-106: o modelo de encargos aparece como "CLT" com a estrela; o "(padrão)" gravado no nome não se repete;
 *  - FIN-105: "Em uso" conta quem usa o padrão do tipo sem ter escolhido o modelo (vem de /api/folha/modelos-uso).
 * A lista em si é o CadastroPadrao (componente compartilhado): aqui só as células desta tela.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { nomeModelo } from "@/lib/folha/nome-modelo";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const capturado = vi.hoisted(() => ({ celula: null as null | ((col: string, m: any) => ReactNode) }));
vi.mock("@/components/cadastros/cadastro-padrao", () => ({
  CadastroPadrao: (p: { celula: (col: string, m: any) => ReactNode }) => { capturado.celula = p.celula; return null; },
}));
vi.mock("@/components/cadastros/editores/editor-modelo-encargos", () => ({ EditorModeloEncargos: () => null }));

let root: Root | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; vi.unstubAllGlobals(); });

const CLT = { id: "m1", nome: "CLT (padrão)", regime: "CLT", padrao: true, ativo: true, itens: [{ nome: "INSS", percentual: 20 }, { nome: "FGTS", percentual: 8 }], _count: { colaboradores: 0 } };
const PJ = { id: "m2", nome: "PJ (padrão)", regime: "PJ", padrao: true, ativo: true, itens: [], _count: { colaboradores: 0 } };
const PROPRIO = { id: "m3", nome: "CLT obra", regime: "CLT", padrao: false, ativo: true, itens: [], _count: { colaboradores: 2 } };
const html = (n: ReactNode) => renderToStaticMarkup(createElement("div", null, n));
const texto = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

async function montar(uso: Record<string, number> | null) {
  vi.stubGlobal("fetch", vi.fn(async () => uso === null
    ? new Response("{}", { status: 500 })
    : new Response(JSON.stringify({ uso }), { status: 200, headers: { "Content-Type": "application/json" } })));
  const { ModelosEncargosTela } = await import("@/components/cadastros/telas/modelos-encargos");
  const caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ModelosEncargosTela)); });
  await act(async () => {});
}

describe("FIN-106: nome do modelo", () => {
  it("tira só o ' (padrão)' do fim; o resto do nome fica", () => {
    expect(nomeModelo("CLT (padrão)")).toBe("CLT");
    expect(nomeModelo("Autônomo (Padrão) ")).toBe("Autônomo");
    expect(nomeModelo("CLT obra")).toBe("CLT obra");
    expect(nomeModelo("Padrão (padrão) da obra")).toBe("Padrão (padrão) da obra");
  });

  it("na lista: 'CLT' com a estrela; o tipo de contrato sem '· padrão'", async () => {
    await montar({});
    const nome = html(capturado.celula!("nome", CLT));
    expect(texto(nome)).toBe("CLT");
    expect(nome).toContain('aria-label="Padrão do tipo de contrato"');
    expect(html(capturado.celula!("nome", PROPRIO))).not.toContain("aria-label");
    expect(texto(html(capturado.celula!("regime", CLT)))).toBe("CLT");
  });
});

describe("FIN-105: Em uso", () => {
  it("conta quem usa o padrão do tipo (vem da rota), e quem não é usado fica '—'", async () => {
    await montar({ m1: 7, m3: 1 });
    expect(texto(html(capturado.celula!("uso", CLT)))).toBe("7 colaboradores");
    expect(texto(html(capturado.celula!("uso", PROPRIO)))).toBe("1 colaborador");
    expect(texto(html(capturado.celula!("uso", PJ)))).toBe("—");
  });

  it("sem a rota (erro), volta à contagem de vínculos explícitos da lista", async () => {
    await montar(null);
    expect(texto(html(capturado.celula!("uso", PROPRIO)))).toBe("2 colaboradores");
    expect(texto(html(capturado.celula!("uso", CLT)))).toBe("—");
  });
});
