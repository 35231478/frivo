// @vitest-environment happy-dom
/**
 * NF-e de produto (PR5) — a aba NF-e da central de notas e os arquivos/e-mail da nota, num DOM de verdade:
 *  - cartões pendentes, em transmissão, emitidas, com falha e canceladas, com valor e quantidade; clique filtra;
 *  - a lista: situação, motivo da falha legível com o atalho para corrigir, carta e cancelamento pendentes;
 *  - menu ⋮: abrir a venda, os arquivos que existem (os outros apagados com o motivo), e-mail só com Emitir NF-e;
 *  - cartão Pendentes: os orçamentos sem NF-e com "Emitir NF-e";
 *  - e-mail: vem com os e-mails de cobrança, mostra os envios, recusa inválido sem enviar, envia e fecha.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";
import type { DadosCentralNfe, NfeLinha } from "@/lib/nfe/central-nfe-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), sp: "tipo=nfe" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, refresh: nav.refresh, push: nav.push, back: () => {} }),
  usePathname: () => "/financeiro/notas-fiscais", useSearchParams: () => new URLSearchParams(nav.sp),
}));
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => { avisos.toasts.push(m); }, confirmar: async () => true }));

let root: Root;
let caixa: HTMLDivElement;
let rotas: Record<string, { status: number; corpo: unknown }>;
let pedidos: { metodo: string; url: string; corpo: any }[];
beforeEach(() => {
  pedidos = []; avisos.toasts = []; nav.replace.mockClear();
  rotas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.startsWith("/api/preferencias/")) return new Response(JSON.stringify({ valor: null }), { status: 200 });
    const metodo = init.method ?? "GET";
    pedidos.push({ metodo, url, corpo: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const r = rotas[`${metodo} ${url}`] ?? { status: 404, corpo: { erro: "rota não simulada" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string, el: ParentNode = document) => el.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string, el: ParentNode = document) => [...el.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, valor: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}

const linha = (o: Partial<NfeLinha> & { id: string; status: NfeLinha["status"] }): NfeLinha => ({
  statusLabel: { ENVIANDO: "Em transmissão", PROCESSANDO: "Em transmissão", CONCLUIDO: "Emitida", REJEITADO: "Com falha", DENEGADO: "Denegada", CANCELADO: "Cancelada" }[o.status],
  serie: 1, numero: 1, chave: null, autorizadaEm: "2026-12-10T12:00:00.000Z", criadoEm: "2026-12-10T12:00:00.000Z",
  destNome: "Escola Técnica Exemplo (fictícia)", destCpfCnpj: "11222333000181", valorTotal: 1850, ambiente: "HOMOLOGACAO", motivo: null,
  origem: { rotulo: "ORC-2410", link: "/orcamentos/o1?aba=cobranca" }, atalho: null, cancelamentoStatus: null, cancelamentoMotivo: null,
  canceladaEm: null, cancelamentoJustificativa: null, ultimaCorrecao: null, temArquivos: o.status === "CONCLUIDO" || o.status === "CANCELADO", ...o,
});
const NOTAS = [
  linha({ id: "nA", status: "CONCLUIDO", numero: 12, ultimaCorrecao: { sequencia: 1, status: "CONCLUIDO" } }),
  linha({ id: "nB", status: "REJEITADO", numero: 13, valorTotal: 40, motivo: "Rejeição 778: Informado NCM inexistente", atalho: { link: "/configuracoes/nfe-produto", rotulo: "Abrir as regras fiscais" } }),
  linha({ id: "nC", status: "CANCELADO", numero: 11, valorTotal: 900 }),
  linha({ id: "nD", status: "CONCLUIDO", numero: 14, cancelamentoStatus: "PENDENTE" }),
];
const DADOS = (o: Partial<DadosCentralNfe> = {}): DadosCentralNfe => ({
  notas: NOTAS, pendentes: [], total: NOTAS.length, pagina: 1, porPagina: 50, semNcm: 0,
  resumo: { pendentes: { q: 2, v: 1000 }, transmissao: { q: 0, v: 0 }, emitidas: { q: 2, v: 3700 }, falha: { q: 1, v: 40 }, canceladas: { q: 1, v: 900 } },
  filtros: { q: "", situacao: "", periodo: { tipo: "mes", mes: "2026-12", de: null, ate: null, rotulo: "Dezembro de 2026" } },
  ...o,
});
async function tela(d: DadosCentralNfe = DADOS(), quem: "emitir" | "fiscal" = "emitir") {
  const { NfeCentralView } = await import("@/components/fiscal/nfe-central");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const permissoes = montarPermissoes({ financeiro: quem === "emitir" ? ["visualizar", "fiscal", "emitirNfe"] : ["visualizar", "fiscal"] });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", empresaId: "e1" } as any, createElement(NfeCentralView, { dados: d }))); });
  await esperar();
}
const linhaTabela = (id: string) => $(`[data-tabela-nfe] [data-nfe="${id}"]`)!;
async function abrirMenu(id: string) {
  await clicar($('[data-acao="menu"]', linhaTabela(id)) ?? $("button[aria-haspopup=menu]", linhaTabela(id)));
  return $("[data-menu-acoes]")!;
}
const itens = (menu: Element) => $$("[data-item]", menu).map((i) => [i.getAttribute("data-item"), i.hasAttribute("data-desabilitado")]);

describe("aba NF-e", () => {
  it("cartões com valor e quantidade; o clique filtra pela situação", async () => {
    await tela();
    expect(txt($("h1"))).toBe("Notas fiscais de produto");
    expect($$("[data-card]").map((c) => c.getAttribute("data-card"))).toEqual(["pendentes", "transmissao", "emitidas", "falha", "canceladas"]);
    expect(txt($('[data-card="pendentes"] [data-card-qtd]'))).toBe("2 orçamentos sem NF-e");
    expect(txt($('[data-card="emitidas"] [data-card-valor]'))).toBe("R$ 3.700,00");
    await clicar($('[data-card="falha"] button') ?? $('[data-card="falha"]'));
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toContain("situacao=falha");
  });

  it("lista: motivo da falha legível com o atalho; carta e cancelamento pendentes", async () => {
    await tela();
    const b = linhaTabela("nB");
    expect(txt($("[data-motivo]", b))).toBe("Rejeição 778: Informado NCM inexistente");
    expect($("[data-atalho]", b)?.getAttribute("href")).toBe("/configuracoes/nfe-produto");
    expect(txt($("[data-atalho]", b))).toBe("Abrir as regras fiscais");
    expect(txt(linhaTabela("nA"))).toMatch(/Carta de correção 1/);
    expect(txt(linhaTabela("nD"))).toMatch(/Cancelamento aguardando a SEFAZ/);
    expect(txt(linhaTabela("nA"))).toMatch(/001, nº 000\.000\.012/);
  });

  it("menu: arquivos que existem; os outros apagados; e-mail só da emitida e só com Emitir NF-e", async () => {
    await tela();
    let m = await abrirMenu("nA");
    expect(itens(m)).toEqual([["origem", false], ["arquivo-pdf", false], ["arquivo-xml", false], ["arquivo-cce-pdf", false], ["arquivo-cce-xml", false], ["email", false]]);
    expect($('[data-item="arquivo-pdf"]', m)?.getAttribute("href")).toBe("/api/fiscal/nfe/nA/arquivo?tipo=pdf");
    await clicar($('[data-acao="menu"]', linhaTabela("nA")) ?? $("button[aria-haspopup=menu]", linhaTabela("nA")));
    m = await abrirMenu("nB");
    expect(itens(m)).toEqual([["origem", false], ["arquivo-pdf", true], ["arquivo-xml", true], ["email", true]]);
    await clicar($('[data-acao="menu"]', linhaTabela("nB")) ?? $("button[aria-haspopup=menu]", linhaTabela("nB")));
    m = await abrirMenu("nC");
    expect(itens(m).map((i) => i[0])).toContain("arquivo-cancelamento-xml");
    act(() => root.unmount());
    await tela(DADOS(), "fiscal");
    m = await abrirMenu("nA");
    expect(itens(m).map((i) => i[0])).not.toContain("email");
  });

  it("cartão Pendentes: os orçamentos sem NF-e com Emitir NF-e", async () => {
    await tela(DADOS({ notas: [], total: 2, filtros: { ...DADOS().filtros, situacao: "pendentes" },
      pendentes: [{ id: "o9", codigo: "ORC-2417", nome: "Venda de compressores", cliente: "Clínica Vitta (fictícia)", valorProdutos: 500, atualizadoEm: "2026-12-10T12:00:00.000Z", link: "/orcamentos/o9?aba=cobranca" }] }));
    expect(txt($("[data-pendente=o9]"))).toMatch(/ORC-2417 · Clínica Vitta/);
    expect($("[data-pendente=o9] [data-emitir-pendente]")?.getAttribute("href")).toBe("/orcamentos/o9?aba=cobranca");
  });
});

describe("e-mail da NF-e", () => {
  it("vem com os e-mails de cobrança; inválido não envia; envia, avisa e fecha", async () => {
    rotas["GET /api/fiscal/nfe/nA/email"] = { status: 200, corpo: { sugeridos: ["financeiro@escola.exemplo"], envios: [{ para: "compras@escola.exemplo", em: "2026-12-11T10:00:00.000Z" }], pode: { ok: true } } };
    await tela();
    const m = await abrirMenu("nA");
    await clicar($('[data-item="email"]', m));
    expect(($("[data-campo=para]") as HTMLInputElement).value).toBe("financeiro@escola.exemplo");
    expect(txt($("[data-envios]"))).toMatch(/compras@escola\.exemplo/);
    await digitar($("[data-campo=para]") as HTMLInputElement, "financeiro@escola.exemplo, x@");
    expect(($("[data-acao=enviar-email-nfe]") as HTMLButtonElement).disabled).toBe(true);
    await digitar($("[data-campo=para]") as HTMLInputElement, "financeiro@escola.exemplo, compras@escola.exemplo");
    rotas["POST /api/fiscal/nfe/nA/email"] = { status: 200, corpo: { para: ["financeiro@escola.exemplo", "compras@escola.exemplo"] } };
    await clicar($("[data-acao=enviar-email-nfe]"));
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo).toEqual({ para: "financeiro@escola.exemplo, compras@escola.exemplo" });
    expect(avisos.toasts).toEqual(["NF-e enviada para 2 e-mails."]);
    expect($("[data-email-nfe]")).toBeNull();
  });

  it("erro do servidor aparece no diálogo, que fica aberto; cliente sem e-mail avisa", async () => {
    rotas["GET /api/fiscal/nfe/nA/email"] = { status: 200, corpo: { sugeridos: [], envios: [], pode: { ok: true } } };
    await tela();
    await clicar($('[data-item="email"]', await abrirMenu("nA")));
    expect(txt($("[data-sem-email]"))).toMatch(/sem e-mail de cobrança/);
    await digitar($("[data-campo=para]") as HTMLInputElement, "financeiro@escola.exemplo");
    rotas["POST /api/fiscal/nfe/nA/email"] = { status: 422, corpo: { erro: "Destinatário recusado pelo servidor de e-mail" } };
    await clicar($("[data-acao=enviar-email-nfe]"));
    expect(txt($("[data-erro-email]"))).toMatch(/recusado/);
    expect($("[data-email-nfe]")).toBeTruthy();
  });
});

describe("arquivos na nota (aba Cobrança do orçamento)", () => {
  it("emitida: DANFE, XML, carta registrada e Enviar por e-mail; cancelada: XML do cancelamento, sem e-mail", async () => {
    const base = { serie: 1, chave: null, protocolo: null, motivo: null, valorTotal: "1850.00", destNome: "Escola Técnica Exemplo (fictícia)", tentativa: 0, cancelamentoStatus: null, cancelamentoJustificativa: null, cancelamentoMotivo: null, canceladaEm: null };
    rotas["GET /api/fiscal/nfe?origem=ORCAMENTO&id=o1"] = { status: 200, corpo: { notas: [
      { ...base, id: "n1", status: "CONCLUIDO", numero: 12, plugnotasId: "pn-1", autorizadaEm: new Date().toISOString(), correcoes: [{ id: "c1", sequencia: 1, correcao: "x".repeat(20), status: "CONCLUIDO", motivo: null, criadoEm: new Date().toISOString() }] },
      { ...base, id: "n0", status: "CANCELADO", numero: 11, plugnotasId: "pn-0", autorizadaEm: new Date().toISOString(), correcoes: [] },
    ] } };
    const { NfeDaOrigem } = await import("@/components/fiscal/emitir-nfe");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    const permissoes = montarPermissoes({ financeiro: ["visualizar", "fiscal", "emitirNfe"] });
    await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", empresaId: "e1" } as any, createElement(NfeDaOrigem, { origem: { tipo: "ORCAMENTO", id: "o1" } }))); });
    await esperar();
    const blocos = $$("[data-arquivos-nfe]");
    expect(blocos).toHaveLength(2);
    expect($$("[data-arquivo]", blocos[0]).map((a) => a.getAttribute("data-arquivo"))).toEqual(["pdf", "xml", "cce-pdf", "cce-xml"]);
    expect($("[data-arquivo=pdf]", blocos[0])?.getAttribute("href")).toBe("/api/fiscal/nfe/n1/arquivo?tipo=pdf");
    expect($("[data-acao=abrir-email-nfe]", blocos[0])).toBeTruthy();
    expect($$("[data-arquivo]", blocos[1]).map((a) => a.getAttribute("data-arquivo"))).toEqual(["pdf", "xml", "cancelamento-xml"]);
    expect($("[data-acao=abrir-email-nfe]", blocos[1])).toBeNull();
  });
});

describe("produtos sem NCM (PR6)", () => {
  it("aviso só quando algum produto dos orçamentos pendentes está sem NCM, com o link para a lista filtrada", async () => {
    await tela();
    expect($("[data-sem-ncm]")).toBeNull();
    act(() => root.unmount());
    await tela(DADOS({ semNcm: 2 }));
    expect(txt($("[data-sem-ncm]"))).toBe("2 produtos dos orçamentos pendentes estão sem NCM. Preencher o NCM");
    expect($("[data-acao=produtos-sem-ncm]")?.getAttribute("href")).toMatch(/^\/configuracoes\?aba=\w+&secao=produtos&ncm=sem$/);
  });
});

