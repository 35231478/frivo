// @vitest-environment happy-dom
/**
 * Mudar de sistema: a planilha errada se percebe no resultado. O Desfazer fica ali, com a mesma conferência da Implantação,
 * e Importar dados mostra os arquivos já importados. Quem não configura a empresa não vê nenhum dos dois.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const LOTE = { id: "l1", entidade: "clientes", arquivo: "clientes.xlsx", criadoEm: "2026-12-24T10:00:00.000Z", quem: "Zé", criados: 1, atualizados: 0, comErro: 0, avisos: 0, desfeitoEm: null, desfeitoPor: null, apagados: 0, pendentes: 1 };
const PREVIA = { podeAtualizar: true, analise: { linhas: [{ linha: 2, status: "criar", rotulo: "Hospital", erros: [], valores: {} }], resumo: { total: 1, criar: 1, atualizar: 0, erros: 0, avisos: 0 }, colunasIgnoradas: [], colunas: { cabecalho: ["Nome"], ligadas: { nome: "Nome" }, faltando: [] } } };
let root: Root, caixa: HTMLDivElement, pedidos: string[], lotes: any[];
beforeEach(() => {
  pedidos = []; lotes = [LOTE];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push(`${init?.method ?? "GET"} ${url}`);
    const j = url === "/api/importacao/lotes" ? { lotes }
      : url === "/api/importacao/lotes/l1" ? { apagar: [{ entidade: "clientes", id: "c1", rotulo: "Hospital", linha: 2 }], ficam: [], atualizados: [], naoExistem: [] }
      : url === "/api/importacao/lotes/l1/desfazer" ? { apagados: 1, restantes: 0, ficam: [] }
      : (init?.body as FormData).get("etapa") === "previa" ? PREVIA : { ok: true, criados: 1, atualizados: 0, loteId: "l1" };
    return new Response(JSON.stringify(j), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const espera = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const clicar = async (s: string) => { expect($(s), s).not.toBeNull(); await act(async () => { $(s)!.click(); }); await espera(); };
async function montar(el: () => Promise<React.ReactElement>, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const filho = await el();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { permissoes, role: "OPERADOR", children: filho } as any)); });
  await espera();
}
const assistente = async () => createElement((await import("@/components/importacao/importar-planilha")).AssistenteImportacao, { entidade: "clientes" });
const central = async () => createElement((await import("@/components/config/importar-dados-client")).ImportarDadosClient);
async function importar() {
  const input = $("[data-campo='arquivo']") as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [new File(["x"], "clientes.xlsx")], configurable: true });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); }); await espera();
  await clicar("[data-acao='confirmar-importacao']");
}

describe("desfazer no resultado", () => {
  it("mostra o que sai, desfaz e volta para o começo", async () => {
    await montar(assistente);
    await importar();
    expect($("[data-resultado]")).toBeTruthy();
    await clicar("[data-acao='desfazer-importacao']");
    expect($("[data-previa-lote='l1'] [data-grupo='apagar']")!.dataset.n).toBe("1");
    expect($("[data-previa-lote='l1']")!.textContent).not.toMatch(/usuário removido/);
    await clicar("[data-acao='confirmar-desfazer']");
    expect(pedidos).toContain("POST /api/importacao/lotes/l1/desfazer");
    expect([$("[data-resultado]"), $("[data-previa-lote]")]).toEqual([null, null]);
  });
  it("sem Configurações › Gerenciar, não aparece", async () => {
    await montar(assistente, montarPermissoes({ clientes: ["visualizar", "criar", "editar"] }));
    await importar();
    expect($("[data-resultado]")).toBeTruthy();
    expect($("[data-acao='desfazer-importacao']")).toBeNull();
  });
});

describe("Importar dados mostra os arquivos importados", () => {
  it("lista com o Desfazer, e carrega de novo depois dele", async () => {
    await montar(central);
    expect($("[data-lotes]")!.textContent).toMatch(/clientes\.xlsx/);
    await clicar("[data-acao='ver-lote']");
    lotes = [{ ...LOTE, desfeitoEm: "2026-12-24T11:00:00.000Z", apagados: 1, pendentes: 0 }];
    await clicar("[data-acao='confirmar-desfazer']");
    expect($("[data-lote='l1']")!.dataset.loteSituacao).toBe("desfeito");
  });
  it("sem importação nenhuma, ou sem a permissão, a lista não aparece", async () => {
    lotes = [];
    await montar(central);
    expect([$("[data-importar-dados]") !== null, $("[data-lotes]")]).toEqual([true, null]);
    act(() => root.unmount()); caixa.remove(); pedidos = [];
    await montar(central, montarPermissoes({ clientes: ["visualizar", "criar", "editar"] }));
    expect([$("[data-lotes]"), pedidos]).toEqual([null, []]);
  });
});
