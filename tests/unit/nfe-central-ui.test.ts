// @vitest-environment happy-dom
/**
 * NF-e de produto (PR5) — a aba NF-e da central de notas e os arquivos/e-mail da nota, num DOM de verdade:
 *  - cartões pendentes, em transmissão, emitidas, com falha e canceladas, com valor e quantidade; clique filtra;
 *  - a lista: situação, motivo da falha legível com o atalho para corrigir, carta e cancelamento pendentes;
 *  - menu ⋮: abrir a venda, os arquivos que existem (os outros apagados com o motivo), e-mail só com Emitir NF-e;
 *  - cartão Pendentes: os orçamentos sem NF-e com "Emitir NF-e";
 *  - e-mail: vem com os e-mails de cobrança, mostra os envios, recusa inválido sem enviar, envia e fecha.
 * PR7 (conferida com a referência): cartões Canceladas, Pendentes, Emitidas e Total; colunas Série - NF, Emissão,
 * Cliente/Fornecedor, Tipo, Situação e Valor; por nota DANFE, XML, carta de correção e cancelar (os diálogos do PR4);
 * Nova ▾ (venda, outras naturezas); Ações ▾ (contador, exportar); a configuração em 3 passos.
 * Diferenças do Conta Azul 428 a 435: Valor é a última antes de Ações; devolução (Entrada, com a nota que cita), prévia
 * do DANFE antes de emitir, cancelar com a pergunta da venda, envio das notas ao contador; compra e remessa avulsas só para a empresa em teste.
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
const avisos = vi.hoisted(() => ({ toasts: [] as string[], perguntas: [] as string[], aceita: true }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => { avisos.toasts.push(m); }, confirmar: async (o: { mensagem: string }) => { avisos.perguntas.push(o.mensagem); return avisos.aceita; } }));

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
  canceladaEm: null, cancelamentoJustificativa: null, ultimaCorrecao: null, temArquivos: o.status === "CONCLUIDO" || o.status === "CANCELADO",
  origemTipo: "ORCAMENTO", tipo: "Saída", entrada: false, finalidade: 1, devolve: null, devolucoes: [], vendaMantida: null, vendaPendente: false, naturezaNome: "Venda de mercadoria", protocolo: null, tentativa: 0, correcoes: [], ...o,
});
const HA_2H = new Date(Date.now() - 2 * 3600_000).toISOString();
const CCE = { id: "c1", sequencia: 1, correcao: "Corrige o endereço de entrega.", status: "CONCLUIDO", motivo: null, criadoEm: HA_2H };
const PASSOS_OK = [
  { id: "empresa", titulo: "Dados da empresa", ok: true, texto: "CNPJ 11.222.333/0001-81 · Simples Nacional · SP", link: "/configuracoes/dados-fiscais", rotuloLink: "Abrir Dados fiscais" },
  { id: "ie-numeracao", titulo: "Inscrição estadual e numeração", ok: true, texto: "IE 110042490114 · Série 001, próxima nota 15", link: "/configuracoes/nfe-produto", rotuloLink: "Abrir NF-e de produto" },
  { id: "certificado", titulo: "Certificado digital", ok: true, texto: "A1 válido até 12/03/2027", link: "/configuracoes/dados-fiscais", rotuloLink: "Abrir Dados fiscais" },
] as DadosCentralNfe["passos"];
const NOTAS = [
  linha({ id: "nA", status: "CONCLUIDO", numero: 12, autorizadaEm: HA_2H, chave: "35261212345678000190550010000000121000000121", ultimaCorrecao: { sequencia: 1, status: "CONCLUIDO" }, correcoes: [CCE] }),
  linha({ id: "nB", status: "REJEITADO", numero: 13, valorTotal: 40, motivo: "Rejeição 778: Informado NCM inexistente", atalho: { link: "/configuracoes/nfe-produto", rotulo: "Abrir as regras fiscais" } }),
  linha({ id: "nC", status: "CANCELADO", numero: 11, valorTotal: 900 }),
  linha({ id: "nD", status: "CONCLUIDO", numero: 14, cancelamentoStatus: "PENDENTE" }),
];
const DADOS = (o: Partial<DadosCentralNfe> = {}): DadosCentralNfe => ({
  notas: NOTAS, pendentes: [], total: NOTAS.length, pagina: 1, porPagina: 50, semNcm: 0, passos: PASSOS_OK, avulsa: false,
  resumo: {
    aberto: { q: 2, v: 1000 }, pendentes: { q: 1, v: 40 }, transmissao: { q: 0, v: 0 }, emitidas: { q: 2, v: 3700 }, falha: { q: 1, v: 40 },
    canceladas: { q: 1, v: 900 }, total: { q: 4, v: 4640 },
  },
  filtros: { q: "", situacao: "", periodo: { tipo: "mes", mes: "2026-12", de: null, ate: null, ref: null, dias: { de: "2026-12-01", ate: "2026-12-31" }, rotulo: "Dezembro de 2026" } },
  ...o,
});
async function tela(d: DadosCentralNfe = DADOS(), quem: "emitir" | "fiscal" | "admin" = "emitir") {
  const { NfeCentralView } = await import("@/components/fiscal/nfe-central");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const permissoes = montarPermissoes({
    financeiro: quem === "fiscal" ? ["visualizar", "fiscal"] : ["visualizar", "fiscal", "emitirNfe"],
    ...(quem === "admin" ? { configuracoes: ["visualizar", "gerenciar"] } : {}),
  });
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
  it("cartões na ordem da referência: Canceladas, Pendentes, Emitidas e Total do período; o clique filtra", async () => {
    await tela();
    expect(txt($("h1"))).toBe("Notas fiscais de produto");
    expect($$("[data-card]").map((c) => c.getAttribute("data-card"))).toEqual(["canceladas", "pendentes", "emitidas", "total"]);
    expect(txt($('[data-card="pendentes"] [data-card-qtd]'))).toBe("1 nota · 1 com falha");
    expect(txt($('[data-card="emitidas"] [data-card-valor]'))).toBe("R$ 3.700,00");
    expect(txt($('[data-card="total"] [data-card-valor]'))).toBe("R$ 4.640,00");
    expect(txt($('[data-card="total"] [data-card-qtd]'))).toBe("4 notas");
    await clicar($('[data-card="pendentes"]'));
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toContain("situacao=pendentes");
  });

  it("colunas da referência: Série - NF, Emissão, Cliente/Fornecedor, Tipo, Situação, Valor por último; busca por cliente ou NF", async () => {
    await tela();
    const cab = $$("[data-tabela-nfe] thead th").map(txt).filter(Boolean);
    expect(cab.slice(0, 7)).toEqual(["Série - NF", "Emissão", "Cliente/Fornecedor", "Tipo", "Situação", "Venda", "Valor (R$)"]);
    expect(txt($("[data-serie-nf]", linhaTabela("nA")))).toBe("001 - 12");
    expect(txt($("[data-tipo-nfe]", linhaTabela("nA")))).toBe("Saída");
    expect(($('input[placeholder="Pesquisar no período selecionado"]') as HTMLInputElement | null)).toBeTruthy();
  });

  it("lista: motivo da falha legível com o atalho; carta e cancelamento pendentes", async () => {
    await tela();
    const b = linhaTabela("nB");
    expect(txt($("[data-motivo]", b))).toBe("Rejeição 778: Informado NCM inexistente");
    expect($("[data-atalho]", b)?.getAttribute("href")).toBe("/configuracoes/nfe-produto");
    expect(txt($("[data-atalho]", b))).toBe("Abrir as regras fiscais");
    expect(txt(linhaTabela("nA"))).toMatch(/Carta de correção 1/);
    expect(txt(linhaTabela("nD"))).toMatch(/Cancelamento aguardando a SEFAZ/);
    expect(txt(linhaTabela("nA"))).toMatch(/001 - 12/);
  });

  it("menu da nota: DANFE, XML, carta de correção, cancelar; o que não vale fica apagado com o porquê", async () => {
    await tela();
    let m = await abrirMenu("nA");
    expect(itens(m)).toEqual([
      ["arquivo-pdf", false], ["arquivo-xml", false], ["arquivo-cce-pdf", false], ["arquivo-cce-xml", false],
      ["cce", false], ["devolver", false], ["cancelar", false], ["email", false], ["origem", false],
    ]);
    expect(txt($('[data-item="arquivo-pdf"]', m))).toBe("DANFE");
    expect($('[data-item="arquivo-pdf"]', m)?.getAttribute("href")).toBe("/api/fiscal/nfe/nA/arquivo?tipo=pdf");
    await clicar($('[data-acao="menu"]', linhaTabela("nA")));
    m = await abrirMenu("nB");
    expect(itens(m)).toEqual([["previa", false], ["arquivo-xml", true], ["cce", true], ["devolver", true], ["cancelar", true], ["email", true], ["origem", false]]);
    expect($('[data-item="cancelar"]', m)?.getAttribute("title")).toBe("Só a nota emitida pode ser cancelada.");
    expect(txt($('[data-item="previa"]', m))).toBe("Pré-visualizar DANFE");
    expect($('[data-item="previa"]', m)?.getAttribute("href")).toBe("/api/fiscal/nfe/nB/previa");
    await clicar($('[data-acao="menu"]', linhaTabela("nB")));
    m = await abrirMenu("nC");
    const c = itens(m).map((i) => i[0]);
    expect(c).toContain("arquivo-cancelamento-xml");
    expect(c).not.toContain("cancelar");
    act(() => root.unmount());
    await tela(DADOS(), "fiscal");
    m = await abrirMenu("nA");
    expect(itens(m).map((i) => i[0])).toEqual(["arquivo-pdf", "arquivo-xml", "arquivo-cce-pdf", "arquivo-cce-xml", "origem"]);
  });

  it("cancelar pela lista: o diálogo do PR4, a justificativa vai ao servidor e a lista recarrega", async () => {
    rotas["POST /api/fiscal/nfe/nA/cancelar"] = { status: 200, corpo: { nota: { id: "nA", status: "CANCELADO", serie: 1, numero: 12, chave: null, protocolo: null, motivo: null, autorizadaEm: HA_2H, valorTotal: 1850, destNome: "x", tentativa: 0, cancelamentoStatus: "CONCLUIDO", correcoes: [] } } };
    await tela();
    nav.refresh.mockClear();
    await clicar($('[data-item="cancelar"]', await abrirMenu("nA")));
    expect($("[data-cancelar-nfe]")).toBeTruthy();
    expect(txt($("[data-prazo-cancelamento]"))).toMatch(/Prazo para cancelar/);
    const campo = $("[data-campo=justificativa]") as HTMLTextAreaElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, "Nota emitida com o cliente errado"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-acao=cancelar-nfe]"));
    expect(pedidos.find((p) => p.metodo === "POST" && p.url === "/api/fiscal/nfe/nA/cancelar")?.corpo).toEqual({ justificativa: "Nota emitida com o cliente errado" });
    expect(avisos.toasts).toEqual(["NF-e cancelada."]);
    expect(nav.refresh).toHaveBeenCalled();
    expect($("[data-cancelar-nfe]")).toBeNull();
  });

  const textoJustificativa = async (v: string) => {
    const campo = $("[data-campo=justificativa]") as HTMLTextAreaElement;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, v); campo.dispatchEvent(new Event("input", { bubbles: true })); });
  };
  it("cancelar pergunta: começa em Só a nota; a nota e a venda mostra o que sai, pede a confirmação e manda venda", async () => {
    rotas["GET /api/fiscal/nfe/nA/cancelar"] = { status: 200, corpo: { venda: { itens: ["Orçamento ORC-2410", "Conta a receber REC-9 · R$ 1.850,00"], bloqueio: null } } };
    rotas["POST /api/fiscal/nfe/nA/cancelar"] = { status: 200, corpo: { nota: { id: "nA", status: "CANCELADO", eventos: [{ status: "CANCELADA", mensagem: "Venda cancelada com a nota." }] } } };
    await tela();
    await clicar($('[data-item="cancelar"]', await abrirMenu("nA")));
    expect(($("[data-opcao=nota]") as HTMLInputElement).checked).toBe(true);
    expect($("[data-venda-itens]")).toBeNull();
    await clicar($("[data-opcao=venda]"));
    expect($$("[data-venda-itens] li").map(txt)).toEqual(["Orçamento ORC-2410", "Conta a receber REC-9 · R$ 1.850,00"]);
    await textoJustificativa("Nota emitida com o cliente errado");
    expect(txt($("[data-acao=cancelar-nfe]"))).toBe("Cancelar NF-e e venda");
    avisos.aceita = false;
    await clicar($("[data-acao=cancelar-nfe]"));
    expect(avisos.perguntas.at(-1)).toMatch(/Orçamento ORC-2410; Conta a receber REC-9/);
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
    avisos.aceita = true;
    await clicar($("[data-acao=cancelar-nfe]"));
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo).toEqual({ justificativa: "Nota emitida com o cliente errado", venda: true });
    expect(avisos.toasts).toEqual(["NF-e e venda canceladas."]);
  });

  it("cancelar com a venda travada: a opção fica apagada com o motivo, e a nota sai sozinha", async () => {
    rotas["GET /api/fiscal/nfe/nA/cancelar"] = { status: 200, corpo: { venda: { itens: ["Conta a receber REC-9 · R$ 1.850,00"], bloqueio: "A conta REC-9 já tem recebimento." } } };
    await tela();
    await clicar($('[data-item="cancelar"]', await abrirMenu("nA")));
    expect(($("[data-opcao=venda]") as HTMLInputElement).disabled).toBe(true);
    expect(txt($("[data-venda-bloqueada]"))).toBe("A conta REC-9 já tem recebimento.");
    expect(txt($("[data-acao=cancelar-nfe]"))).toBe("Cancelar NF-e");
  });

  it("a nota cancelada com a venda mantida mostra o porquê; com a venda pendente, tem Atualizar situação", async () => {
    await tela(DADOS({ notas: [linha({ id: "nM", status: "CANCELADO", vendaMantida: "A nota foi cancelada, mas a venda não. A conta REC-9 já tem recebimento." }), linha({ id: "nP", status: "CANCELADO", numero: 2, vendaPendente: true })] }));
    expect(txt($("[data-venda-mantida]", linhaTabela("nM")))).toMatch(/a venda não\. A conta REC-9/);
    expect(itens(await abrirMenu("nP")).some(([i]) => i === "atualizar")).toBe(true);
  });

  it("devolução: abre com o que dá para devolver, pede o CFOP, recusa acima, envia as quantidades; a de entrada cita a nota e não tem Devolver", async () => {
    rotas["GET /api/fiscal/nfe/nA/devolucao"] = { status: 200, corpo: { nota: { id: "nA", rotulo: "001 - 12", cliente: "Escola (fictícia)" }, pendencias: [], itens: [
      { ordem: 1, descricao: "Compressor", quantidade: 3, devolvida: 1, disponivel: 2, valorUnitario: 500, cfopVenda: "5102", cfopUsual: "1202" },
      { ordem: 2, descricao: "Brinde", quantidade: 1, devolvida: 0, disponivel: 1, valorUnitario: 10, cfopVenda: "5910", cfopUsual: null },
    ] } };
    rotas["POST /api/fiscal/nfe/nA/devolucao"] = { status: 200, corpo: { nota: { id: "nZ", status: "CONCLUIDO", motivo: null } } };
    await tela(DADOS({ notas: [...NOTAS, linha({ id: "nE", status: "CONCLUIDO", numero: 20, origem: null, origemTipo: "DEVOLUCAO", tipo: "Entrada", entrada: true, finalidade: 4, naturezaNome: "Devolução de venda", devolve: "001 - 12" })] }));
    expect(txt($("[data-tipo-nfe]", linhaTabela("nE")))).toBe("Entrada");
    expect(txt(linhaTabela("nE"))).toMatch(/Devolução de venda 001 - 12/);
    expect(itens(await abrirMenu("nE")).some(([i]) => i === "devolver")).toBe(false);
    await clicar($('[data-acao="menu"]', linhaTabela("nE")));
    await clicar($('[data-item="devolver"]', await abrirMenu("nA")));
    const [q1, q2] = $$("[data-devolver-nfe] [data-qtd]") as HTMLInputElement[], [c1, c2] = $$("[data-devolver-nfe] [data-cfop]") as HTMLInputElement[];
    expect([q1.value, q2.value, c1.value, c2.value]).toEqual(["2", "1", "", ""]);
    expect($$("[data-cfop-usual]").map((e) => txt(e))).toEqual(["Venda 5102, usual 1202", "Venda 5910"]);
    expect(txt($("[data-total-devolucao]"))).toBe("R$ 1.010,00");
    // O CFOP a tela pede: vazio não emite
    expect(($("[data-acao=emitir-devolucao]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(c1, "1202"); await digitar(q2, "0");
    expect(($("[data-acao=emitir-devolucao]") as HTMLButtonElement).disabled).toBe(false);
    await digitar(q1, "2,5");
    expect(txt($("[data-item-devolucao='1']"))).toMatch(/Até 2/);
    expect(($("[data-acao=emitir-devolucao]") as HTMLButtonElement).disabled).toBe(true);
    await digitar(q1, "1");
    await clicar($("[data-acao=emitir-devolucao]"));
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo).toEqual({ itens: [{ ordem: 1, quantidade: 1, cfop: "1202" }] });
    expect(avisos.toasts).toEqual(["NF-e de devolução emitida."]);
    expect($("[data-devolver-nfe]")).toBeNull();
  });

  it("devolução com falha: Enviar de novo pela lista, com o mesmo número", async () => {
    rotas["PUT /api/fiscal/nfe/nR/devolucao"] = { status: 200, corpo: { nota: { id: "nR", status: "PROCESSANDO" } } };
    await tela(DADOS({ notas: [linha({ id: "nR", status: "REJEITADO", origem: null, origemTipo: "DEVOLUCAO", tipo: "Entrada", entrada: true, finalidade: 4 })] }));
    await clicar($('[data-item="reenviar"]', await abrirMenu("nR")));
    expect(pedidos.filter((p) => p.metodo === "PUT")).toHaveLength(1);
    expect(avisos.toasts).toEqual(["Devolução enviada de novo. Aguardando a SEFAZ."]);
  });

  it("carta de correção pela lista: começa com o texto da última registrada", async () => {
    await tela();
    await clicar($('[data-item="cce"]', await abrirMenu("nA")));
    expect(($("textarea") as HTMLTextAreaElement).value).toBe("Corrige o endereço de entrega.");
  });

  it("Nova ▾: venda pelo orçamento abre Em aberto; remessa e compra avulsas ficam fora; sem Emitir NF-e, sem o botão", async () => {
    await tela();
    await clicar($("[data-nova-nfe]"));
    const m = $("[data-menu-acoes]")!;
    expect(itens(m)).toEqual([["nova-venda", false], ["nova-venda-receita", false], ["nova-naturezas", false]]);
    expect(txt($('[data-item="nova-venda"]', m))).toBe("Venda: orçamento aprovado (2)");
    expect($('[data-item="nova-venda-receita"]', m)?.getAttribute("href")).toBe("/financeiro/contas-receber");
    expect($('[data-item="nova-naturezas"]', m)?.getAttribute("href")).toBe("/configuracoes/nfe-produto");
    await clicar($('[data-item="nova-venda"]', m));
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toContain("situacao=aberto");
    act(() => root.unmount());
    await tela(DADOS(), "fiscal");
    expect($("[data-nova-nfe]")).toBeNull();
  });

  const ABERTURA = {
    tipo: "COMPRA", ufEmitente: "SP", pedeIbsCbs: false, pendencias: [], series: [{ id: "s1", serie: 1, proximoNumero: 15, padrao: true }],
    clientes: [], fornecedores: [{ id: "f1", nome: "Peças Exemplo (fictícia)", documento: "11444777000161", uf: "SP" }],
  };
  it("Nova ▾ com a empresa em teste: Compra e Remessa; a janela abre com CFOP e tributos vazios e diz o que falta", async () => {
    await tela(DADOS({ avulsa: true }));
    await clicar($("[data-nova-nfe]"));
    const m = $("[data-menu-acoes]")!;
    expect(itens(m).map(([id]) => id)).toEqual(["nova-venda", "nova-venda-receita", "nova-compra", "nova-remessa", "nova-naturezas"]);
    rotas["GET /api/fiscal/nfe/avulsa?tipo=COMPRA"] = { status: 200, corpo: ABERTURA };
    await clicar($('[data-item="nova-compra"]', m));
    await esperar();
    const j = $('[data-nfe-avulsa="COMPRA"]')!;
    for (const c of ["natureza", "consumidor", "cfop", "csosn", "cstPis", "cstCofins"]) expect([c, ($(`[data-campo="${c}"]`, j) as HTMLInputElement).value]).toEqual([c, ""]);
    await clicar($('[data-acao="emitir-avulsa"]'));
    expect(txt($("[data-pendencias-nfe]"))).toMatch(/Escolha o fornecedor\..*Informe a natureza da operação\..*Escolha se é consumidor final\..*informe o CFOP, escolha o CSOSN, escolha o CST do PIS, escolha o CST da COFINS/);
    expect(pedidos.filter((p) => p.metodo === "POST")).toEqual([]);
    // O segundo item também nasce vazio; copiar do primeiro é um clique da pessoa
    await digitar($('[data-campo="cfop"]', j) as HTMLInputElement, "1556");
    await clicar($('[data-acao="mais-produto"]', j));
    const cfops = () => $$('[data-campo="cfop"]', j).map((x) => (x as HTMLInputElement).value);
    expect(cfops()).toEqual(["1556", ""]);
    await clicar($('[data-acao="copiar-tributos"]', j));
    expect(cfops()).toEqual(["1556", "1556"]);
  });

  it("avulsa com falha: Corrigir e enviar de novo abre a nota com o que tinha; sem a chave, não aparece; nunca devolução de venda", async () => {
    const nota = linha({ id: "nV", status: "REJEITADO", origem: null, origemTipo: "COMPRA", tipo: "Entrada", entrada: true, numero: 20, motivo: "CFOP inválido" });
    await tela(DADOS({ notas: [nota] }));
    expect(itens(await abrirMenu("nV")).map(([id]) => id)).not.toContain("corrigir-avulsa");
    act(() => root.unmount());
    await tela(DADOS({ notas: [nota, linha({ id: "nR", status: "CONCLUIDO", origem: null, origemTipo: "REMESSA" })], avulsa: true }));
    expect(itens(await abrirMenu("nR")).map(([id]) => id)).not.toContain("devolver");
    act(() => root.unmount());
    await tela(DADOS({ notas: [nota], avulsa: true }));
    rotas["GET /api/fiscal/nfe/nV/avulsa"] = { status: 200, corpo: { abertura: ABERTURA, nota: {
      tipo: "COMPRA", pessoa: { tipo: "FORNECEDOR", id: "f1" }, naturezaNome: "Compra para uso", consumidorFinal: false, serieId: "s1", serie: 1, numero: 20, motivo: "CFOP inválido",
      itens: [{ produtoId: "p1", quantidade: 2, valorUnitario: 10, cfop: "1556", csosn: "102", aliquotaCreditoSn: null, cstPis: "70", cstCofins: "70" }],
      valorFrete: 0, valorDesconto: 0, informacoesComplementares: null, transporte: { modalidadeFrete: 9 } } } };
    rotas["PUT /api/fiscal/nfe/nV/avulsa"] = { status: 200, corpo: { nota: { id: "nV", status: "CONCLUIDO", motivo: null } } };
    await clicar($('[data-item="corrigir-avulsa"]', await abrirMenu("nV")));
    await esperar();
    expect(txt($("[data-motivo-nfe]"))).toBe("CFOP inválido");
    expect(($('[data-nfe-avulsa] [data-campo="cfop"]') as HTMLInputElement).value).toBe("1556");
    expect(txt($("[data-total-avulsa]"))).toMatch(/20,00/);
    await clicar($('[data-acao="emitir-avulsa"]'));
    await esperar();
    const [p] = pedidos.filter((x) => x.metodo === "PUT");
    expect(p.corpo).toMatchObject({ tipo: "COMPRA", pessoa: { tipo: "FORNECEDOR", id: "f1" }, consumidorFinal: false, itens: [{ cfop: "1556", cstPis: "70" }] });
    expect(avisos.toasts).toEqual(["NF-e de compra emitida."]);
  });

  it("Ações ▾: planilha com os filtros da tela; contador só para quem gerencia as configurações", async () => {
    nav.sp = "tipo=nfe&mes=2026-12&q=escola&pagina=2";
    await tela();
    await clicar($("[data-acoes-nfe]"));
    let m = $("[data-menu-acoes]")!;
    expect($('[data-item="exportar-xlsx"]', m)?.getAttribute("href")).toBe("/api/fiscal/nfe/exportar?mes=2026-12&q=escola&formato=xlsx");
    expect($('[data-item="exportar-csv"]', m)?.getAttribute("href")).toBe("/api/fiscal/nfe/exportar?mes=2026-12&q=escola&formato=csv");
    expect(itens(m).find((i) => i[0] === "contador")).toEqual(["contador", true]);
    act(() => root.unmount());
    await tela(DADOS(), "admin");
    await clicar($("[data-acoes-nfe]"));
    m = $("[data-menu-acoes]")!;
    expect(txt($('[data-item="contador"]', m))).toBe("Enviar NF-e ao contador");
    // Abre a confirmação com o período da tela, a quantidade e quem recebe; só envia no botão
    const url = "/api/fiscal/nfe/contador?mes=2026-12&q=escola";
    rotas[`GET ${url}`] = { status: 200, corpo: { periodo: "Dezembro de 2026", emitidas: 3, canceladas: 1, homologacao: true, destinatarios: [{ nome: "Rui", email: "rui@contador.exemplo" }], impede: null } };
    rotas[`POST ${url}`] = { status: 200, corpo: { enviados: ["rui@contador.exemplo"], falhas: [], notas: 4 } };
    await clicar($('[data-item="contador"]', m));
    expect(txt($("[data-enviar-contador] dl"))).toBe("PeríodoDezembro de 2026Emitidas3Canceladas1Pararui@contador.exemplo");
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
    await clicar($("[data-acao=enviar-contador]"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.url)).toEqual([url]);
    expect(avisos.toasts).toEqual(["NF-e enviadas a rui@contador.exemplo."]);
    expect($("[data-enviar-contador]")).toBeNull();
    nav.sp = "tipo=nfe";
  });

  it("configuração em 3 passos: recolhida quando configurada; aberta com o que falta e o atalho; aviso da SEFAZ", async () => {
    await tela();
    expect($("[data-config-nfe]")?.getAttribute("data-config-nfe")).toBe("pronta");
    expect(($("[data-config-nfe]") as HTMLDetailsElement).open).toBe(false);
    expect(txt($("[data-config-nfe] summary"))).toMatch(/Configurações para a emissão da nota fiscal ?Configurada/);
    act(() => root.unmount());
    const falta = PASSOS_OK.map((p) => (p.id === "certificado" ? { ...p, ok: false, texto: "O certificado venceu em 01/12/2026." } : p));
    await tela(DADOS({ passos: falta }));
    expect(($("[data-config-nfe]") as HTMLDetailsElement).open).toBe(true);
    expect($$("[data-passo-nfe]").map((p) => [p.getAttribute("data-passo-nfe"), p.getAttribute("data-ok")])).toEqual([["empresa", "sim"], ["ie-numeracao", "sim"], ["certificado", "nao"]]);
    expect(txt($("[data-passo-nfe=certificado]"))).toBe("3. Certificado digitalO certificado venceu em 01/12/2026.Abrir Dados fiscais");
    expect($("[data-passo-nfe=certificado] a")?.getAttribute("href")).toBe("/configuracoes/dados-fiscais");
    expect(txt($("[data-config-nfe] summary"))).toMatch(/Falta configurar \(1\)/);
    expect(txt($("[data-aviso-sefaz]"))).toMatch(/credenciada na SEFAZ do estado/);
  });

  it("Em aberto (Nova › Venda): os orçamentos sem NF-e com Emitir NF-e e a volta para as notas", async () => {
    await tela(DADOS({ notas: [], total: 2, filtros: { ...DADOS().filtros, situacao: "aberto" },
      pendentes: [{ id: "o9", codigo: "ORC-2417", nome: "Venda de compressores", cliente: "Clínica Vitta (fictícia)", valorProdutos: 500, atualizadoEm: "2026-12-10T12:00:00.000Z", link: "/orcamentos/o9?aba=cobranca" }] }));
    expect(txt($("[data-pendente=o9]"))).toMatch(/ORC-2417 · Clínica Vitta/);
    expect($("[data-pendente=o9] [data-previa-pendente]")?.getAttribute("href")).toBe("/api/fiscal/nfe/previa?orcamento=o9");
    expect($("[data-pendente=o9] [data-emitir-pendente]")?.getAttribute("href")).toBe("/orcamentos/o9?aba=cobranca");
    expect(txt($("[data-em-aberto-nfe]"))).toMatch(/^Orçamentos aprovados sem NF-e ?Ver as notas/);
    await clicar($("[data-acao=voltar-notas]"));
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).not.toContain("situacao=");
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
  it("aviso só quando algum produto dos orçamentos sem NF-e está sem NCM, com o link para a lista filtrada", async () => {
    await tela();
    expect($("[data-sem-ncm]")).toBeNull();
    act(() => root.unmount());
    await tela(DADOS({ semNcm: 2 }));
    expect(txt($("[data-sem-ncm]"))).toBe("2 produtos dos orçamentos sem NF-e estão sem NCM. Preencher o NCM");
    expect($("[data-acao=produtos-sem-ncm]")?.getAttribute("href")).toMatch(/^\/configuracoes\?aba=\w+&secao=produtos&ncm=sem$/);
  });

  it("caçada NF-e N-5: a nota em transmissão (e o cancelamento pendente) tem Atualizar situação, que pergunta de novo e recarrega", async () => {
    const emTransmissao = linha({ id: "nT", status: "PROCESSANDO", numero: 15, valorTotal: 120 });
    await tela(DADOS({ notas: [...NOTAS, emTransmissao], total: NOTAS.length + 1 }));
    let menu = await abrirMenu("nT");
    expect(itens(menu).find(([i]) => i === "atualizar")).toEqual(["atualizar", false]);
    rotas["GET /api/fiscal/nfe/nT"] = { status: 200, corpo: { nota: { id: "nT", status: "CONCLUIDO" } } };
    nav.refresh.mockClear();
    await clicar($('[data-item="atualizar"]', menu));
    expect(pedidos.filter((p) => p.url === "/api/fiscal/nfe/nT")).toHaveLength(1);
    expect(avisos.toasts).toContain("Situação atualizada.");
    expect(nav.refresh).toHaveBeenCalled();
    // o cancelamento aguardando a SEFAZ também; a emitida sem nada pendente não tem (o menu aberto por último)
    const ultimoMenu = () => $$("[data-menu-acoes]").at(-1)!;
    await abrirMenu("nD");
    expect(itens(ultimoMenu()).some(([i]) => i === "atualizar")).toBe(true);
    await abrirMenu("nA");
    expect(itens(ultimoMenu()).some(([i]) => i === "atualizar")).toBe(false);
  });
});

