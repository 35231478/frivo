// @vitest-environment happy-dom
/**
 * Lote 3 da lista de diferenças para o Conta Azul (docs/financeiro/diferencas-conta-azul.csv), o que não cabe nos testes
 * das telas:
 *  - aviso em cartão branco, com o título do tipo; confirmação com o × no canto, que é o mesmo que Cancelar;
 *  - a pesquisa com a lupa de botão só roda no Enter ou no clique;
 *  - a faixa de registros abre a lista de páginas; escolher as colunas é o ⊕ no fim do cabeçalho;
 *  - o lápis do Editar mostra o texto e abre o campo; a gaveta com a seta ← no lugar do ×.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Avisos, confirmar, toast } from "@/components/ui/avisos";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { PaginacaoTopo, paginasDoMenu } from "@/components/listagem/barra-presa";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { CampoLapis } from "@/components/financeiro/lancamento/campo-lapis";
import { Drawer } from "@/components/ui/drawer";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/financeiro/contas-receber", useSearchParams: () => new URLSearchParams(""),
}));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  localStorage.clear();
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => { act(() => raiz.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const desenhar = async (el: React.ReactElement) => { await act(async () => { raiz.render(el); }); await esperar(); };
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (e: Element | null) => { expect(e).not.toBeNull(); await act(async () => { (e as HTMLElement).click(); }); await esperar(); };
const digitar = async (e: Element | null, v: string) => {
  expect(e).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(e, v);
    e!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
};
const enter = (e: Element | null) => act(async () => { e!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); });

describe("avisos e confirmações", () => {
  it("o aviso é um cartão branco com o título do tipo e o texto", async () => {
    await desenhar(createElement(Avisos));
    for (const [tipo, titulo] of [["sucesso", "Sucesso"], ["erro", "Erro"], ["info", "Aviso"]] as const) {
      await act(async () => { toast(`Texto ${tipo}`, tipo); });
      const t = $(`[data-toast=${tipo}]`)!;
      expect(txt(t.querySelector("[data-toast-titulo]"))).toBe(titulo);
      expect(txt(t.querySelector("[data-toast-texto]"))).toBe(`Texto ${tipo}`);
      expect(t.className).toContain("bg-white");
    }
  });

  it("a confirmação tem o × no canto (responde como Cancelar) e o título sem ícone", async () => {
    await desenhar(createElement(Avisos));
    let resposta: boolean | null = null;
    await act(async () => { void confirmar({ titulo: "Excluir a conta?", mensagem: "Texto", perigo: true }).then((r) => { resposta = r; }); });
    const janela = $("[data-confirmacao]")!;
    expect(txt(janela.querySelector("h3"))).toBe("Excluir a conta?");
    expect(janela.querySelector("h3")!.parentElement!.querySelectorAll("svg")).toHaveLength(1);
    await clicar(janela.querySelector("[data-confirmar-fechar]"));
    expect(resposta).toBe(false);
    expect($("[data-confirmacao]")).toBeNull();
  });
});

describe("a lista", () => {
  it("pesquisa com a lupa de botão: digitar não pesquisa; Enter ou o clique na lupa, sim", async () => {
    const mudou = vi.fn();
    await desenhar(createElement(CampoBusca, { valor: "", onChange: mudou, placeholder: "Pesquisar", rotulo: "Pesquisar contas", aoConfirmar: true } as any));
    const campo = $<HTMLInputElement>('input[aria-label="Pesquisar contas"]')!;
    await digitar(campo, "clínica");
    expect(mudou).not.toHaveBeenCalled();
    await enter(campo);
    expect(mudou).toHaveBeenLastCalledWith("clínica");
    await digitar(campo, "hotel");
    await clicar($("[data-pesquisar]"));
    expect(mudou).toHaveBeenLastCalledWith("hotel");
  });

  it("a faixa de registros abre a lista de páginas; a atual vem marcada e só outra página navega", async () => {
    const navegar = vi.fn();
    await desenhar(createElement(PaginacaoTopo, { total: 120, pagina: 2, porPagina: 50, onNavegar: navegar }));
    await clicar($("[data-topo-faixa]"));
    const paginas = $$('[data-item^="topo-pagina-"]');
    expect(paginas.map(txt)).toEqual(["1 - 50", "51 - 100", "101 - 120"]);
    expect(paginas.map((p) => p.hasAttribute("data-pagina-atual"))).toEqual([false, true, false]);
    await clicar(paginas[2]);
    expect(navegar).toHaveBeenCalledTimes(1);
    expect(navegar.mock.calls[0][0]).toMatchObject({ pagina: "3" });
  });

  it("lista muito longa: só as páginas em volta da atual entram no menu", () => {
    expect(paginasDoMenu(1, 200)).toHaveLength(200);
    expect(paginasDoMenu(500, 1000)[0]).toBe(400);
    expect(paginasDoMenu(500, 1000).at(-1)).toBe(600);
  });

  it("colunas: o ⊕ no fim do cabeçalho, sem o botão Colunas em cima; sem coluna de serviço no fim, entra uma só para ele", async () => {
    const texto = (id: string) => ({ id, titulo: id, largura: 160, celula: () => id }) as unknown as ColunaPro;
    const acoes = { id: "acoes", titulo: "Ações", largura: 120, fixa: true, celula: () => null } as unknown as ColunaPro;
    const tabela = (colunas: ColunaPro[]) => createElement(TabelaPro as any, { tela: "teste-lote3", colunas, linhas: [{ id: "1", celulas: { Cliente: "Clínica", Valor: "10", acoes: null } }], colunasNoCabecalho: true });
    await desenhar(tabela([texto("Cliente"), texto("Valor"), acoes]));
    expect($$("[data-colunas-menu]")).toHaveLength(1);
    expect($("thead [data-colunas-menu]")!.getAttribute("aria-label")).toBe("Colunas");
    await desenhar(tabela([texto("Cliente"), texto("Valor")]));
    expect($$("[data-colunas-menu]")).toHaveLength(1);
    expect($("thead th:last-child [data-colunas-menu]")).not.toBeNull();
    expect($$("tbody tr:first-child td")).toHaveLength(3); // a coluna do ⊕ vai até o pé da tabela
    await clicar($("[data-colunas-menu]"));
    expect($$("[data-item-coluna]").map((e) => e.getAttribute("data-item-coluna"))).toEqual(["Cliente", "Valor"]); // ela não entra no menu
  });
});

describe("cabeçalho da tabela (auditoria, linhas 683 e 685)", () => {
  it("financeiro e comercial: título em letra normal, com a ⓘ onde o Conta Azul tem; a lista operacional segue em maiúsculas", async () => {
    const ordenou = vi.fn();
    const colunas = [{ id: "resumo", titulo: "Resumo do lançamento", ordenar: "resumo", dica: "A descrição.", dicaVisivel: true }, { id: "situacao", titulo: "Situação", dica: "Só no passar do mouse." }] as ColunaPro[];
    const tabela = (financeiro: boolean) => createElement(TabelaPro as any, { tela: "teste-titulos", colunas, linhas: [], ordenacao: { ativa: null, dir: "asc", onOrdenar: ordenou }, colunasNoCabecalho: financeiro });
    await desenhar(tabela(true));
    const resumo = $("th[data-coluna=resumo]")!;
    expect(resumo.className).toContain("normal-case");
    expect(resumo.className).not.toContain("uppercase");
    expect(resumo.querySelector("[data-ordenar]")!.className).not.toContain("uppercase");
    const ajuda = resumo.querySelector('button[aria-label^="Ajuda"]')!;
    expect(ajuda.closest("[data-ordenar]")).toBeNull(); // um botão nunca dentro do outro
    await clicar(ajuda);
    expect(ordenou).not.toHaveBeenCalled(); // a ⓘ não ordena
    expect($("th[data-coluna=situacao]")!.querySelector('button[aria-label^="Ajuda"]')).toBeNull();
    expect($("th[data-coluna=situacao]")!.getAttribute("title")).toBe("Só no passar do mouse.");
    await desenhar(tabela(false));
    expect($("th[data-coluna=resumo]")!.className).toContain("uppercase");
  });
});

describe("o Editar e a transferência", () => {
  it("CampoLapis: mostra o texto; o lápis abre o campo; sem texto ou com erro, já abre", async () => {
    const campo = createElement("input", { "aria-label": "Categoria" });
    const el = (texto: string | null, forcar = false, key = "a") => createElement(CampoLapis, { key, rotulo: "Categoria", texto, forcar, children: campo });
    await desenhar(el("Serviços"));
    expect(txt($("[data-lapis-fechado]"))).toBe("Serviços");
    expect($("input")).toBeNull();
    await clicar($("[data-lapis=Categoria]"));
    expect($("[data-lapis-aberto] input")).not.toBeNull();
    await desenhar(el(null, false, "b"));
    expect($("[data-lapis-aberto] input")).not.toBeNull();
    await desenhar(el("Serviços", true, "c"));
    expect($("[data-lapis-aberto] input")).not.toBeNull();
  });

  it("gaveta com a seta ←: a seta fecha, e o × da direita não aparece", async () => {
    const fechou = vi.fn();
    await desenhar(createElement(Drawer, { aberto: true, onFechar: fechou, titulo: "Nova transferência", setaVoltar: true, children: "x" }));
    expect($('[role=dialog] [aria-label="Fechar"]')).toBeNull();
    await clicar($("[data-gaveta-voltar]"));
    expect(fechou).toHaveBeenCalledTimes(1);
  });
});

describe("cartão do celular", () => {
  // Um botão dentro de outro desmonta o cartão no navegador: a ⓘ da perda fica só na tabela
  it("a conta em perda não põe um botão dentro do cartão, que já é um botão", async () => {
    const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
    const conta = {
      id: "p", numero: "CR-1", descricao: "Contrato", valor: 1650, status: "PERDA", valorPerda: 1650, valorRecebido: 0, clienteId: "c1", clienteNome: "Clínica",
      dataVencimento: "2026-12-10T00:00:00.000Z", dataRecebimento: null, formaPagamento: "BOLETO", notas: [], rateio: [],
    };
    const zero = { v: 0, q: 0 };
    await desenhar(createElement(ContasReceberView as any, {
      contas: [conta], clientes: [], categorias: [], interAtivo: false, total: 1, totalFiltrado: 0, abertoFiltrado: 0, pagina: 1, porPagina: 50,
      resumo: { VENCIDO: zero, VENCE_HOJE: zero, A_VENCER: zero, RECEBIDO: zero, PERDA: zero, TOTAL: zero },
      periodo: { tipo: "todos", mes: "2026-12", de: null, ate: null, rotulo: "Todo o período" },
      filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", banco: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "" },
    }));
    expect($("[data-tabela-receber] [data-marca-perda]")).not.toBeNull();
    expect($("[data-cartao-conta=p]")).not.toBeNull();
    expect($$("button button")).toHaveLength(0);
  });
});
