// @vitest-environment happy-dom
/**
 * Implantação: a janela com o resultado da importação (criados, avisos, desfazer) fica aberta até a pessoa fechar.
 * Antes, a tela recarregava ao gravar, a etapa virava "feita", o botão mudava de lugar e a janela sumia.
 *   npx vitest run tests/unit/implantacao-janela-resultado-ui
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { montarEtapas, progresso, type Contagens } from "@/lib/implantacao/etapas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/x", useSearchParams: () => new URLSearchParams("") }));

const VAZIO: Contagens = { dadosEmpresa: true, logo: true, tiposOs: 1, usuarios: 1, clientes: 0, unidades: 0, contatos: 0, equipamentos: 0, produtosEstoque: 0, produtosComSaldo: 0, colaboradores: 0, veiculos: 0, contratos: 0, pmocs: 0 };
let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s);
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); };
const previa = { analise: { linhas: [{ linha: 2, status: "criar", rotulo: "Limpeza", erros: [], valores: {} }], resumo: { total: 1, criar: 1, atualizar: 0, erros: 0, avisos: 0 }, colunasIgnoradas: [], colunas: { cabecalho: ["nome"], ligadas: { nome: "nome" }, faltando: [] } } };

beforeEach(async () => {
  nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_u: any, init: any = {}) => {
    const confirmar = init.body instanceof FormData && init.body.get("etapa") === "confirmar";
    return new Response(JSON.stringify(confirmar ? { ok: true, criados: 1, atualizados: 0, loteId: "l1" } : previa), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { PainelImplantacao } = await import("@/components/implantacao/painel-implantacao");
  const etapas = montarEtapas(VAZIO, () => true);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "GESTOR", permissoes: permissoesTotais(), children: createElement(PainelImplantacao, { etapas, progresso: progresso(etapas) }) } as any)); });
  await flush();
});
afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

describe("a janela da importação na Implantação", () => {
  it.each(["clientes", "servicos"])("%s: o resultado fica na tela e a Implantação só recarrega ao fechar", async (entidade) => {
    await clicar($(`[data-acao-principal="importar"] [data-importar="${entidade}"]`));
    const campo = $<HTMLInputElement>("[data-campo=arquivo]")!;
    Object.defineProperty(campo, "files", { configurable: true, value: [new File(["nome\nLimpeza"], "a.csv", { type: "text/csv" })] });
    await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); }); await flush();
    await clicar($("[data-acao=confirmar-importacao]"));
    expect($("[data-resultado]")?.textContent).toContain("Importação concluída");
    expect(nav.refresh).not.toHaveBeenCalled();
    await clicar($('[role=dialog] button[aria-label^="Fechar"]'));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
  it("a etapa Serviços importa a planilha ali mesmo e guarda o link da configuração", () => {
    expect($('[data-etapa=servicos] [data-modelo=servicos]')).toBeTruthy();
    expect($('[data-etapa=servicos] [data-item-clicavel]')).toBeTruthy();
  });
});
