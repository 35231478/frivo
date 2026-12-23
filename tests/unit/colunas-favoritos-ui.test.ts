// @vitest-environment happy-dom
/**
 * Lacunas do Conta Azul (colunas e favoritos), num DOM de verdade:
 *  1. o TabelaPro agrupa as linhas (o mês dos Retornos): o título do grupo entra quando o grupo muda, na largura das
 *     colunas visíveis, e acompanha a coluna escondida;
 *  2. a estrela dentro do relatório usa a mesma chave da aba Favoritos (filtros:relatorios) e grava por usuário;
 *  3. Ocorrências, ARTs e Retornos estão no componente único das listas.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");

let raiz: Root | null = null;
let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); localStorage.clear(); });
afterEach(() => { act(() => raiz?.unmount()); raiz = null; caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactElement) { raiz = createRoot(caixa); await act(async () => { raiz!.render(el); }); await esperar(); }
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

describe("1. TabelaPro com grupos", () => {
  it("um título por grupo, antes da primeira linha dele, na largura das colunas visíveis", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const { TabelaPro } = await import("@/components/listagem/tabela-pro");
    const g = (chave: string) => ({ chave, titulo: `Mês ${chave}`, resumo: `resumo ${chave}` });
    await montar(createElement(TabelaPro, {
      tela: "teste-grupos",
      colunas: [{ id: "data", titulo: "Data", largura: 80 }, { id: "cliente", titulo: "Cliente", obrigatoria: true }, { id: "valor", titulo: "Valor", largura: 100 }],
      linhas: [
        { id: "a", grupo: g("2027-01"), celulas: { data: "05/01", cliente: "Alfa", valor: "R$ 10" } },
        { id: "b", grupo: g("2027-01"), celulas: { data: "09/01", cliente: "Beta", valor: "R$ 20" } },
        { id: "c", grupo: g("2027-02"), celulas: { data: "02/02", cliente: "Gama", valor: "R$ 30" } },
      ],
    } as any));
    const corpo = [...$("tbody")!.children] as HTMLElement[];
    expect(corpo.map((tr) => tr.getAttribute("data-grupo") ?? tr.getAttribute("data-linha"))).toEqual(["2027-01", "a", "b", "2027-02", "c"]);
    const titulo = $('[data-grupo="2027-01"] th')!;
    expect(titulo.getAttribute("colspan")).toBe("3");
    expect(titulo.textContent).toContain("Mês 2027-01");
    expect(titulo.textContent).toContain("resumo 2027-01");
    // esconder uma coluna no menu: o título do grupo acompanha
    await clicar($("[data-colunas-menu]"));
    await clicar($('[data-coluna-opcao="valor"]'));
    expect($('[data-grupo="2027-01"] th')!.getAttribute("colspan")).toBe("2");
  });

  it("sem grupo nas linhas, nada muda (as outras telas)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const { TabelaPro } = await import("@/components/listagem/tabela-pro");
    await montar(createElement(TabelaPro, { tela: "teste-sem-grupo", colunas: [{ id: "x", titulo: "X" }], linhas: [{ id: "1", celulas: { x: "um" } }, { id: "2", celulas: { x: "dois" } }] } as any));
    expect($$("tbody [data-grupo]")).toHaveLength(0);
    expect($$("tbody tr")).toHaveLength(2);
  });
});

describe("2. a estrela dentro do relatório", () => {
  it("lê e grava os favoritos de Relatórios (filtros:relatorios), marca e desmarca", async () => {
    const chamadas: [string, string | undefined, unknown][] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push([url, init?.method, init?.body ? JSON.parse(String(init.body)) : undefined]);
      return new Response(JSON.stringify({ valor: { favoritos: ["dre"] } }), { status: 200 });
    }));
    const { TituloComEstrela } = await import("@/components/financeiro/estrela-relatorio");
    await montar(createElement(TituloComEstrela, { id: "baixas", nome: "Análise de pagamentos e recebimentos", children: createElement("h1", null, "Análise") }));
    expect(chamadas[0]).toEqual(["/api/preferencias/filtros:relatorios", undefined, undefined]);
    const estrela = $('[data-favoritar-relatorio="baixas"]')!;
    expect(estrela.getAttribute("aria-pressed")).toBe("false");
    expect(estrela.getAttribute("aria-label")).toBe("Marcar Análise de pagamentos e recebimentos como favorito");
    await clicar(estrela);
    expect($('[data-favoritar-relatorio="baixas"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(chamadas.at(-1)).toEqual(["/api/preferencias/filtros:relatorios", "PUT", { favoritos: ["dre", "baixas"] }]);
    await clicar($('[data-favoritar-relatorio="baixas"]'));
    expect(chamadas.at(-1)).toEqual(["/api/preferencias/filtros:relatorios", "PUT", { favoritos: ["dre"] }]);
  });

  it("os sete relatórios com tela própria têm a estrela, com o id que a lista de Relatórios usa", () => {
    const casos: [string, string[]][] = [
      ["baixas-view.tsx", ['"baixas"']], ["margem-view.tsx", ['"margem"']], ["retencoes-view.tsx", ['"retencoes"']],
      ["inadimplentes-view.tsx", ['"inadimplentes"']], ["relacao-contas-view.tsx", ['"relacao-contas"']],
      ["dre-centros-view.tsx", ['"dre-centro-custo"']], ["dre-view.tsx", ['"dre"', '"visao-de-caixa"']], ["fluxo-mensal-view.tsx", ['"fluxo-mensal"']],
    ];
    const lista = ler("lib/financeiro/relatorios.ts");
    for (const [arq, ids] of casos) {
      const fonte = ler(`components/financeiro/${arq}`);
      // Na moldura e no cabeçalho dos relatórios, a estrela vem deles
      const moldura = fonte.includes("<MolduraRelatorio id="), cabecalho = fonte.includes("<CabecalhoRelatorio id=");
      expect(moldura ? ler("components/relatorios/moldura-relatorio.tsx") : cabecalho ? ler("components/relatorios/cabecalho-relatorio.tsx") : fonte, arq).toMatch(/<TituloComEstrela\s+id=/);
      for (const id of ids) {
        expect(fonte, `${arq} usa ${id}`).toContain(id);
        expect(lista, `${id} existe na lista de Relatórios`).toContain(`id: ${id}`);
      }
    }
  });
});

describe("3. as listas que faltavam no componente único", () => {
  it("Ocorrências, ARTs e Retornos usam o TabelaPro, cada uma com a sua chave de preferência", () => {
    expect(ler("components/ocorrencias/painel-ocorrencias.tsx")).toMatch(/<TabelaPro\s+tela="ocorrencias"/);
    expect(ler("components/arts/arts-tela.tsx")).toMatch(/<TabelaPro\s+tela="arts"/);
    const retornos = ler("app/(dashboard)/retornos/page.tsx");
    expect(retornos).toMatch(/<TabelaPro\s+tela="retornos"/);
    expect(retornos).toContain("grupo: { chave: g.mes");
  });
});
