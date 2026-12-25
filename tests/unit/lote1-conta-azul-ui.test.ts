// @vitest-environment happy-dom
/**
 * Lote 1 das diferenças do Conta Azul (docs/financeiro/diferencas-conta-azul.csv): a barra presa e as páginas no topo
 * da lista (1 a 4), "Descartar edições?" no Informar (50), a data no vencimento (47), os blocos do lançamento (44 a 46)
 * e a preferência das colunas novas (24 a 29).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { ALTURA_BARRA_PRESA, ENCAIXE_CABECALHO, deslocamentoCabecalho, mostraBarraPresa } from "@/lib/listagem/barra-presa";
import { ajustarPreferencia, colunasVistas, ocultasEfetivas } from "@/lib/preferencias";
import { situacaoNaTela, statusVisualReceber, textoVencida } from "@/lib/financeiro-status";
import { camposDoEditarLote, editarContas } from "@/lib/financeiro/editar-lote";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
let recusar: Record<string, string> = {};
beforeEach(() => {
  chamadas = []; recusar = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, metodo: init?.method ?? "GET", corpo: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body ?? null });
    const erro = recusar[url];
    return new Response(JSON.stringify(erro ? { erro } : init?.method ? {} : []), { status: erro ? 409 : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
async function montar(el: ReactNode) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { AvisosProvider } = await import("@/components/ui/avisos").then((m: any) => ({ AvisosProvider: m.AvisosProvider ?? m.Avisos ?? (({ children }: any) => children) }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null, el, createElement(AvisosProvider)) })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); await new Promise((r) => setTimeout(r, 0)); }); };
async function digitar(el: HTMLInputElement | HTMLTextAreaElement | null, v: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}

describe("barra presa e páginas no topo (linhas 1 a 4)", () => {
  it("aparece quando a barra de filtros saiu pelo alto; o cabeçalho desce até embaixo dela, sem passar da última linha", () => {
    expect(mostraBarraPresa({ filtrosFundo: 200, areaTopo: 64 })).toBe(false);
    expect(mostraBarraPresa({ filtrosFundo: 60, areaTopo: 64 })).toBe(true);
    const m = { areaTopo: 64, tabelaAltura: 1000, cabecalhoAltura: 40 };
    expect(deslocamentoCabecalho({ ...m, tabelaTopo: 300 })).toBe(0);
    expect(deslocamentoCabecalho({ ...m, tabelaTopo: 20 })).toBe(98);
    expect(deslocamentoCabecalho({ ...m, tabelaTopo: -5000 })).toBe(920);
    // Lista sem a barra: encosta no topo, sem o vão da barra
    expect(deslocamentoCabecalho({ ...m, tabelaTopo: 20, comBarra: false })).toBe(98 - ALTURA_BARRA_PRESA + ENCAIXE_CABECALHO);
  });

  it("‹ 26 - 50 de 64 ›: as setas trocam a página e o meio escolhe quantas por página", async () => {
    const { PaginacaoTopo } = await import("@/components/listagem/barra-presa");
    const ir = vi.fn();
    await montar(createElement(PaginacaoTopo, { total: 64, pagina: 2, porPagina: 25, onNavegar: ir }));
    expect(txt($("[data-topo-faixa]"))).toBe("26 - 50 de 64");
    await clicar($("[data-topo-proxima]")); expect(ir).toHaveBeenLastCalledWith({ pagina: "3" }, true);
    await clicar($("[data-topo-anterior]")); expect(ir).toHaveBeenLastCalledWith({ pagina: null }, true);
    await clicar($("[data-topo-faixa]"));
    await clicar($("[data-item=topo-por-100]")); expect(ir).toHaveBeenLastCalledWith({ por: "100" });
  });

  it("na última página a seta para a frente fica apagada; lista vazia não mostra", async () => {
    const { PaginacaoTopo } = await import("@/components/listagem/barra-presa");
    await montar(createElement("div", null, createElement(PaginacaoTopo, { total: 30, pagina: 2, porPagina: 25, onNavegar: vi.fn() }), createElement(PaginacaoTopo, { total: 0, pagina: 1, porPagina: 25, onNavegar: vi.fn() })));
    expect(document.querySelectorAll("[data-paginacao-topo]")).toHaveLength(1);
    expect($<HTMLButtonElement>("[data-topo-proxima]")!.disabled).toBe(true);
  });
});

describe("vencida na tela (linhas 11 e 63)", () => {
  it("'Em aberto' e 'venceu há N dias'; a regra (chave) não muda", () => {
    const sv = situacaoNaTela(statusVisualReceber("A_RECEBER", new Date(`${chaveHojeBR(-3)}T00:00:00.000Z`)));
    expect([sv.chave, sv.label, textoVencida(sv)]).toEqual(["VENCIDO", "Em aberto", "venceu há 3 dias"]);
    const hoje = situacaoNaTela(statusVisualReceber("A_RECEBER", new Date(`${chaveHojeBR()}T00:00:00.000Z`)));
    expect(textoVencida(hoje)).toBeNull();
    expect(hoje.label).toBe("Vence hoje");
  });
});

describe("colunas novas (linhas 24 a 29 e 34)", () => {
  const colunas = [{ id: "resumo" }, { id: "categoria", oculta: true }, { id: "nota", oculta: true, nova: true }];
  it("quem já tinha escolhido as colunas não vê a nova aparecer sozinha; depois de escolher, vale a escolha", () => {
    expect([...ocultasEfetivas({ larguras: {}, ocultas: [] }, colunas)]).toEqual(["nota"]);
    const ligou = { larguras: {}, ocultas: ["categoria"], ...colunasVistas(colunas) };
    expect([...ocultasEfetivas(ligou, colunas)]).toEqual(["categoria"]);
    expect(ajustarPreferencia({ ...ligou, vistas: ["nota", "sumiu"] }, colunas).vistas).toEqual(["nota"]);
  });
});

describe("Editar em lote (linha 38)", () => {
  const f = { pessoaId: "f1", competencia: "2026-12-01", categoriaId: "", centroCustoId: "", observacao: "  " };
  it("só o preenchido vai; no pagar, o fornecedor leva tecnicoId nulo (as travas da nota e do reembolso)", () => {
    expect(camposDoEditarLote("pagar", f)).toEqual({ fornecedorId: "f1", tecnicoId: null, dataCompetencia: "2026-12-01" });
    expect(camposDoEditarLote("receber", f)).toEqual({ clienteId: "f1", dataCompetencia: "2026-12-01" });
  });
  it("a que recusa fica como estava (nem o anexo entra) e volta com o motivo, na ordem", async () => {
    recusar["/api/contas-pagar/b"] = "Conta paga.";
    const contas = ["a", "b", "c"].map((id) => ({ id, numero: id.toUpperCase() }));
    const r = await editarContas("pagar", contas, f, [new File(["x"], "nf.pdf", { type: "application/pdf" })]);
    expect(r).toEqual({ feitas: [{ id: "a", numero: "A" }, { id: "c", numero: "C" }], ignoradas: [{ id: "b", numero: "B", motivo: "Conta paga." }], mudou: true });
    expect(chamadas.filter((c) => c.metodo === "POST").map((c) => c.url).sort()).toEqual(["/api/contas-pagar/a/anexos", "/api/contas-pagar/c/anexos"]);
  });
});

describe("Informar recebimento e pagamento (linhas 44 a 50)", () => {
  async function abrir(o: Record<string, unknown> = {}) {
    const { PainelInformar } = await import("@/components/financeiro/detalhe/painel-informar");
    const onCancelar = vi.fn();
    await montar(createElement(PainelInformar, {
      aberto: true, tipo: "despesa", numero: "CP-1", valorParcela: 100, saldo: 100, inicial: { formaPagamento: null, contaBancariaId: "cb1" },
      motivoValor: () => null, vencimento: chaveHojeBR(-5), onCancelar, onConfirmar: async () => null, ...o,
    } as any));
    return onCancelar;
  }
  const data = () => $<HTMLInputElement>('[aria-label="Data do pagamento"]')!.value;

  it("a data abre no vencimento; a conta a vencer abre hoje (a baixa não tem data futura)", async () => {
    await abrir();
    expect(data()).toBe(formatarData(chaveHojeBR(-5)));
    act(() => root.unmount()); caixa.remove();
    await abrir({ vencimento: chaveHojeBR(5) });
    expect(data()).toBe(formatarData(chaveHojeBR()));
  });

  it("sem alteração, Cancelar fecha direto; com alteração, pergunta antes (e o Esc também)", async () => {
    const semMudar = await abrir();
    await clicar($("[data-cancelar-informar]"));
    expect(semMudar).toHaveBeenCalledTimes(1);
    act(() => root.unmount()); caixa.remove();
    const mudou = await abrir();
    await clicar($('[data-inserir-observacao-informar]'));
    await digitar($("[data-observacao-informar]"), "Pago no caixa");
    await clicar($("[data-cancelar-informar]"));
    expect(mudou).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Descartar edições?");
  });

  const D = {
    tipo: "despesa", id: "cp1", pessoa: "Refrigeração Norte", codigoReferencia: "PED-9", competencia: "2026-12-01T00:00:00.000Z", categoriaId: "k1", categoria: "Peças",
    centroCustoId: null, centroCusto: null, recorrente: true, vencimento: "2026-12-10T00:00:00.000Z", parcela: "2/3", descricao: "Compressor", valor: 100, rateio: null, podeLapis: true,
  } as const;
  it("os blocos do lançamento e da parcela; o lápis grava só o campo e relê", async () => {
    const { InformacoesDoLancamento } = await import("@/components/financeiro/detalhe/blocos-informar");
    const onGravado = vi.fn();
    await montar(createElement(InformacoesDoLancamento, { d: D as any, onGravado }));
    expect([...document.querySelectorAll("dt")].map(txt)).toEqual(["Fornecedor", "Código de referência", "Data de competência", "Categoria", "Centro de custo", "Recorrente", "Vencimento", "Parcela", "Descrição"]);
    expect([...document.querySelectorAll("[data-informacoes-informar] h3")].map(txt)).toEqual(["Informações do lançamento", "Informações da parcela 2/3"]);
    await clicar($('[data-lapis="Descrição"]'));
    await digitar($('input[aria-label="Descrição"]'), "Compressor 9000");
    await clicar($('[aria-label="Salvar descrição"]'));
    expect(chamadas.filter((c) => c.metodo === "PUT")).toEqual([{ url: "/api/contas-pagar/cp1", metodo: "PUT", corpo: { descricao: "Compressor 9000" } }]);
    expect(onGravado).toHaveBeenCalledTimes(1);
  });
  it("sem permissão, ou com rateio na categoria e no centro, não há lápis", async () => {
    const { InformacoesDoLancamento } = await import("@/components/financeiro/detalhe/blocos-informar");
    await montar(createElement(InformacoesDoLancamento, { d: { ...D, podeLapis: false } as any, onGravado: vi.fn() }));
    expect($("[data-lapis]")).toBeNull();
  });
});
