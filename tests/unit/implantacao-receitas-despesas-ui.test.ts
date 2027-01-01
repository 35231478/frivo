// @vitest-environment happy-dom
/**
 * Implantação › Financeiro: um jeito só de importar contas (coordenação, 01/01/2027). Os botões de receitas e de despesas
 * viraram "Importar receitas e despesas", a janela que cria o cliente, o fornecedor, a categoria e o centro que faltam.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { montarEtapas, progresso, type Contagens } from "@/lib/implantacao/etapas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null, caixa: HTMLDivElement;
let PProv: any, MProv: any, PainelImplantacao: any;
beforeAll(async () => {
  ({ PermissoesProvider: PProv } = await import("@/components/providers/permissoes-provider"));
  ({ ModulosProvider: MProv } = await import("@/components/providers/modulos-provider"));
  ({ PainelImplantacao } = await import("@/components/implantacao/painel-implantacao"));
});
const limpar = () => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; };
afterEach(() => { limpar(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => Array.from(document.querySelectorAll(s)) as HTMLElement[];
const clicar = (s: string) => act(async () => { $(s)!.click(); await new Promise((r) => setTimeout(r, 0)); });
const FIN = "[data-etapa='financeiro']";
const lote = (id: string, entidade: string) => ({ id, entidade, arquivo: `${id}.xlsx`, criadoEm: "2027-01-04T12:00:00.000Z", usuario: "Ana", criados: 2, atualizados: 0, desfeitoEm: null }) as any;
async function render(permissoes: Permissoes = permissoesTotais(), lotes: any[] = []) {
  const c: Contagens = { dadosEmpresa: true, logo: true, tiposOs: 1, usuarios: 1, clientes: 1, unidades: 1, contatos: 0, equipamentos: 1, produtosEstoque: 1, produtosComSaldo: 1, colaboradores: 1, veiculos: 1, contratos: 0, pmocs: 0 };
  const etapas = montarEtapas(c, () => true, []);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(MProv, { desligados: [] }, createElement(PProv, { permissoes, role: "OPERADOR" }, createElement(PainelImplantacao, { etapas, progresso: progresso(etapas), lotes })))); });
}

describe("Implantação › Financeiro: receitas e despesas", () => {
  it("um botão e um modelo para as duas; o lote da planilha única e os antigos de um lado só ficam na etapa", async () => {
    await render(permissoesTotais(), [lote("unica", "lancamentos"), lote("velha", "despesas")]);
    expect($$(`${FIN} [data-importar]`).map((b) => b.dataset.importar)).toEqual(["contas-bancarias", "categorias-financeiras", "centros-custo", "fornecedores", "lancamentos"]);
    expect($(`${FIN} [data-importar='lancamentos']`)!.textContent!.trim()).toBe("Importar receitas e despesas");
    expect($$(`${FIN} [data-modelo]`).at(-1)!.getAttribute("href")).toBe("/api/importacao/lancamentos/modelo?formato=xlsx");
    expect($(FIN)!.textContent).toContain("unica.xlsx");
    expect($(FIN)!.textContent).toContain("velha.xlsx");
    expect($("[data-outros-lotes]")).toBeNull();
  });

  it("abre a janela que cria o fornecedor que falta; o resultado leva à lista do que entrou", async () => {
    const previa = {
      leitura: "DESPESAS", linhas: [{ linha: 2, status: "criar", rotulo: "Óleo", erros: [], valores: {}, tipo: "DESPESA" }], resumo: { total: 1, criar: 1, atualizar: 0, erros: 0, avisos: 0 },
      totais: { RECEITA: { quantidade: 0, valor: 0, baixados: 0 }, DESPESA: { quantidade: 1, valor: 10, baixados: 0 } }, colunasIgnoradas: [], colunas: { cabecalho: [], ligadas: {}, faltando: [] },
      faltam: { categorias: [], centros: [], pessoas: [{ chave: "DESPESA|beta", tipo: "DESPESA", nome: "Beta Peças", documento: null, linhas: 1 }] },
      semCriar: { categorias: null, centros: null, clientes: null, fornecedores: null }, contas: [], semSaldo: [], precisaDeConta: false, mesesFechados: [],
    };
    const feito = { ok: true, receitas: 0, despesas: 1, baixados: 0, criados: { categorias: 0, centros: 0, clientes: 0, fornecedores: 1 }, fora: [], observacoes: [], avisos: [], loteId: null };
    vi.stubGlobal("fetch", vi.fn(async (_u: string, o: any) => new Response(JSON.stringify(o.body.get("etapa") === "confirmar" ? feito : previa), { status: 200 })));
    await render();
    await clicar(`${FIN} [data-importar='lancamentos']`);
    const etapa = () => $("[data-importar-lancamentos]")!.dataset.importarLancamentos;
    expect(etapa()).toBe("arquivo");
    const campo = $("[data-campo='arquivo']") as HTMLInputElement;
    Object.defineProperty(campo, "files", { value: [new File(["x"], "pagar.xlsx")], configurable: true });
    await act(async () => { campo.dispatchEvent(new Event("change", { bubbles: true })); await new Promise((r) => setTimeout(r, 0)); });
    await clicar("[data-acao='continuar']");
    expect(etapa()).toBe("pessoas");
    expect(document.body.textContent).toContain("Beta Peças");
    await clicar("[data-acao='continuar']");
    const agora = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(agora + 5000);
    await clicar("[data-acao='confirmar-importacao']");
    expect($("[data-acao='ver-contas-pagar']")!.getAttribute("href")).toBe("/financeiro/contas-pagar");
  });

  it("quem lança só contas a pagar também importa; quem não lança nenhum dos lados não vê o botão", async () => {
    await render(montarPermissoes({ financeiro: ["fluxoCaixa"] }));
    expect($(`${FIN} [data-importar='lancamentos']`)).not.toBeNull();
    limpar();
    await render(montarPermissoes({ clientes: ["criar"] }));
    expect($(`${FIN} [data-importar='lancamentos']`)).toBeNull();
    expect($(`${FIN} [data-modelo='lancamentos']`)).toBeNull();
  });
});
