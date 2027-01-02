// @vitest-environment happy-dom
/**
 * Tela central "Notas fiscais de serviço" num DOM de verdade (API simulada, URL simulada):
 *  - cards do período (valores, quantidades, "Medições sem nota" leva às medições, clique filtra a situação);
 *  - período ‹ › e intervalo personalizado; busca, situação e ambiente na URL;
 *  - tabela (desktop) e cartões (celular) com situação, motivo da rejeição, origem e ambiente;
 *  - menu ⋮: só as ações que funcionam no status (PDF/XML, reconsultar, reemitir, cancelar "em breve");
 *  - reconsultar (POST + atualiza), gaveta de detalhes (dados fiscais, discriminação, histórico);
 *  - menu lateral: "Notas fiscais" só com Financeiro › Fiscal.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";
import { MSG_EMITIR_SELECAO } from "@/lib/nfse/central";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import type { DadosCentral, DetalheNota, NotaLinha } from "@/lib/nfse/central-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 }); // tela larga: o menu lateral abre (Leva I: < 1280 px começa recolhido)
const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn(), sp: "", path: "/financeiro/notas-fiscais" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, refresh: nav.refresh, push: nav.push, back: () => {} }),
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.sp),
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
const avisos = vi.hoisted(() => ({ toasts: [] as [string, string][] }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string, t = "sucesso") => { avisos.toasts.push([m, t]); }, confirmar: async () => true }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo?: unknown }[] = [];

beforeAll(async () => { await import("@/components/fiscal/notas-central"); }, 120_000);
beforeEach(() => {
  chamadas.length = 0; avisos.toasts = []; respostas = {};
  nav.replace.mockClear(); nav.refresh.mockClear(); nav.sp = ""; nav.path = "/financeiro/notas-fiscais";
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    // A preferência da tabela (larguras/colunas) não entra na conta: ninguém tem uma guardada
    if (url.startsWith("/api/preferencias/")) return new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } });
    chamadas.push({ url, metodo, ...(init.body ? { corpo: JSON.parse(String(init.body)) } : {}) });
    const r = respostas[`${metodo} ${url}`] ?? { status: 404, corpo: { erro: "Nota não encontrada. Atualize a página." } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = caixa) => el.querySelector(sel) as T | null;
const $$ = (sel: string, el: ParentNode = caixa) => [...el.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const linha = (o: Partial<NotaLinha> & { id: string; status: NotaLinha["status"] }): NotaLinha => ({
  statusLabel: { EM_ABERTO: "Em aberto", ENVIANDO: "Em transmissão", PROCESSANDO: "Em transmissão", CONCLUIDO: "Emitida", REJEITADO: "Falha na emissão", CANCELADO: "Cancelada", INTERROMPIDO: "Interrompida" }[o.status],
  numero: null, autorizadaEm: null, criadoEm: "2026-10-15T15:00:00.000Z", tomadorNome: "Hospital Santa Clara", tomadorCpfCnpj: "60701190000104",
  contratoId: null, origem: "MEDICAO", medicaoId: "m1", medicaoNumero: "MED-2026-0009", medicaoRotulo: null, ordemServicoId: null, osNumero: null, valorServicos: 180,
  ambiente: "HOMOLOGACAO", motivo: null, temPdf: false, temXml: false, rpsNumero: null, rpsSerie: null, temRascunho: false, cancelamentoStatus: null, vendaMantida: null, ...o,
});
const NOTAS: NotaLinha[] = [
  linha({ id: "nA", status: "CONCLUIDO", numero: "2026000122", autorizadaEm: "2026-10-16T13:00:00.000Z", temPdf: true, temXml: true }),
  linha({ id: "nB", status: "CONCLUIDO", numero: "2026000150", origem: "OS", ordemServicoId: "os1", osNumero: "OS-2026-8802", valorServicos: 1450, temPdf: false, temXml: true, ambiente: "PRODUCAO" }),
  linha({ id: "nC", status: "PROCESSANDO", valorServicos: 70 }),
  linha({ id: "nD", status: "REJEITADO", valorServicos: 300, motivo: "E-SP 105: o código de serviço 140601 não é permitido.", medicaoId: "m8", medicaoNumero: "MED-2026-0015" }),
  linha({ id: "nF", status: "CANCELADO", numero: "2026000100", valorServicos: 40 }),
];
const DADOS = (o: Partial<DadosCentral> = {}): DadosCentral => ({
  notas: NOTAS, total: NOTAS.length, pagina: 1, porPagina: 50, temNoLote: true,
  resumo: { aberto: { q: 2, v: 1500 }, transmissao: { q: 1, v: 70 }, emitidas: { q: 2, v: 1630 }, falha: { q: 1, v: 300 }, canceladas: { q: 1, v: 40 }, total: { q: 2, v: 1630 } },
  opcoes: { clientes: [{ value: "c1", label: "Hospital Santa Clara" }], servicos: [{ value: "s1", label: "Instalação split 18k" }] },
  filtros: { q: "", situacao: "", ambiente: "", clienteId: "", servicoId: "", venda: "", numero: "", rps: "", negociacao: "", ordem: "data", dir: "desc", periodo: { tipo: "mes", mes: "2026-03", de: null, ate: null, ref: null, dias: { de: "2026-03-01", ate: "2026-03-31" }, rotulo: "Março de 2026" } },
  ...o,
});
/** `permissoes`: true = administrador; um conjunto = o operador com ele; sem nada, sem o provedor */
async function tela(d: DadosCentral = DADOS(), permissoes?: ReturnType<typeof montarPermissoes> | true) {
  const { NotasCentralView } = await import("@/components/fiscal/notas-central");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const vista = createElement(NotasCentralView, { dados: d });
  const acesso = permissoes === true ? { role: "ADMIN", permissoes: montarPermissoes({}) } : { role: "OPERADOR", permissoes: permissoes! };
  await act(async () => { root.render(permissoes ? createElement(PermissoesProvider, { ...acesso, children: vista }) : vista); });
  await esperar();
}
const linhaTabela = (id: string) => $(`[data-tabela] [data-nota="${id}"]`)!;
async function abrirMenu(id: string) {
  await clicar($('[data-acao="menu"]', linhaTabela(id)));
  return $("[data-menu-acoes]", document)!;
}
const itens = (menu: Element) => $$("[data-item]", menu).map((i) => [i.getAttribute("data-item"), i.hasAttribute("data-desabilitado")]);

describe("cards e cabeçalho", () => {
  it("título, a faixa do Conta Azul com a quantidade no rótulo e o valor; 'Em aberto' filtra a própria lista", async () => {
    await tela();
    expect(txt($("h1"))).toBe("Notas fiscais de serviço");
    const card = (id: string) => [txt($(`[data-card="${id}"] [data-card-valor]`)), txt($(`[data-card="${id}"] [data-card-qtd]`))];
    // a ordem do Conta Azul: Em aberto, Em transmissão, Emitidas, Com falha, Canceladas e Total do período
    expect($$("[data-cards] [data-card]").map((c) => [c.getAttribute("data-card"), txt($("[data-card-rotulo]", c))])).toEqual([
      ["aberto", "Em aberto (2)"], ["transmissao", "Em transmissão (1)"], ["emitidas", "Emitidas (2)"], ["falha", "Com falha (1)"], ["canceladas", "Canceladas (1)"], ["periodo", "Total do período (7)"],
    ]);
    expect(card("aberto")).toEqual(["R$ 1.500,00", "(2)"]);
    expect(card("transmissao")).toEqual(["R$ 70,00", "(1)"]);
    expect(card("emitidas")).toEqual(["R$ 1.630,00", "(2)"]);
    expect(card("falha")).toEqual(["R$ 300,00", "(1)"]);
    expect(card("canceladas")).toEqual(["R$ 40,00", "(1)"]);
    // Total do período: a soma das cinco partes, como no Conta Azul
    expect(card("periodo")).toEqual(["R$ 3.540,00", "(7)"]);
    expect($('[data-card="periodo"]')!.getAttribute("aria-pressed")).toBe("true"); // sem filtro de situação, é a parte marcada
    // FIN-70: sem o card "Total emitido", que repetia "Emitidas"
    expect($('[data-card="total"]')).toBeNull();
    // As faturas em aberto estão na lista: a parte filtra, como as outras (antes levava a Faturas)
    expect($('[data-card="aberto"]')!.hasAttribute("href")).toBe(false);
    await clicar($('[data-card="aberto"]'));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?situacao=aberto");
  });

  it("clicar num card filtra a situação; clicar de novo tira o filtro", async () => {
    await tela();
    await clicar($('[data-card="falha"]'));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?situacao=falha");
    await act(async () => root.unmount()); caixa.remove();
    await tela(DADOS({ filtros: { ...DADOS().filtros, situacao: "falha" } }));
    expect($('[data-card="falha"]')!.getAttribute("aria-pressed")).toBe("true");
    nav.sp = "situacao=falha";
    await clicar($('[data-card="falha"]'));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais");
  });

  it("com uma situação filtrada, 'Total do período' volta para todas", async () => {
    await tela(DADOS({ filtros: { ...DADOS().filtros, situacao: "falha" } }));
    nav.sp = "situacao=falha";
    await clicar($('[data-card="periodo"]'));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais");
  });

  it("dica ⓘ: texto curto ao tocar (sem bloco de texto na tela)", async () => {
    await tela();
    const botao = $('[data-card-caixa="aberto"] [data-dica]')!;
    await clicar(botao);
    const balao = document.getElementById(botao.getAttribute("aria-describedby")!)!;
    expect([balao.hidden, txt(balao), botao.getAttribute("aria-label")]).toEqual([false, "Faturas do período prontas para virar nota: aprovadas, com o pedido do cliente recebido, ainda sem NFS-e.", "Ajuda: Em aberto"]);
  });
});

describe("período, busca e filtros (na URL)", () => {
  it("‹ › troca o mês; o mês corrente sai da URL", async () => {
    await tela();
    expect(txt($("[data-mes-rotulo]"))).toBe("Março de 2026");
    await clicar($("[data-mes-anterior]"));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?mes=2026-02");
    await clicar($("[data-mes-seguinte]"));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?mes=2026-04");
    await clicar($("[data-periodo-menu]"));
    expect($("[data-todo-periodo]")).not.toBeNull(); // a central também aceita "Todo o período" (nota antiga)
  });

  it("período personalizado: de/até → Aplicar (sai o mês); 'Este mês' tira o intervalo", async () => {
    nav.sp = "mes=2026-03";
    await tela();
    await clicar($("[data-periodo-menu]"));
    await clicar($("[data-alternar-periodo]"));
    const campos = $$('[data-intervalo] [data-input-data]') as HTMLInputElement[];
    expect(campos).toHaveLength(2);
    expect(($("[data-aplicar-intervalo]") as HTMLButtonElement).disabled).toBe(true);
    const digitar = async (el: HTMLInputElement, v: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("blur", { bubbles: true }));
    });
    await digitar(campos[0], "05/03/2026");
    await digitar(campos[1], "20/03/2026");
    await esperar();
    await clicar($("[data-aplicar-intervalo]"));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?de=2026-03-05&ate=2026-03-20");
    await clicar($("[data-periodo-menu]"));
    await clicar($("[data-periodo-opcao=mes]"));
    expect(ultimaUrl()).toMatch(/^\/financeiro\/notas-fiscais\?mes=\d{4}-\d{2}$/); // "Este mês" explícito na URL
  });

  it("intervalo ativo: mostra o rótulo e o menu já abre nos campos preenchidos", async () => {
    await tela(DADOS({ filtros: { ...DADOS().filtros, periodo: { tipo: "intervalo", mes: null, de: "2026-03-05", ate: "2026-03-20", ref: null, dias: { de: "2026-03-05", ate: "2026-03-20" }, rotulo: "05/03/2026 a 20/03/2026" } } }));
    expect($("[data-periodo]")!.getAttribute("data-periodo")).toBe("intervalo");
    expect(txt($("[data-periodo-rotulo]"))).toBe("05/03/2026 a 20/03/2026");
    await clicar($("[data-periodo-menu]"));
    expect(($$('[data-intervalo] [data-input-data]') as HTMLInputElement[]).map((i) => i.value)).toEqual(["05/03/2026", "20/03/2026"]);
  });

  it("busca ao vivo (debounce) e os selects de situação e ambiente", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await tela();
    const busca = $("[data-busca]") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, "Hospital");
      busca.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?q=Hospital");
    vi.useRealTimers();
    await clicar($("[data-mais-filtros]")); await clicar($("[data-filtro-opcao=situacao]")); // o select aparece ao escolher no menu
    const sel = async (s: string, v: string) => act(async () => {
      const el = $(s) as HTMLSelectElement;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await sel("[data-filtro-situacao]", "transmissao");
    expect(ultimaUrl()).toContain("situacao=transmissao");
    await clicar($("[data-mais-filtros]")); await clicar($("[data-filtro-opcao=ambiente]"));
    await sel("[data-filtro-ambiente]", "PRODUCAO");
    expect(ultimaUrl()).toContain("ambiente=PRODUCAO");
    expect($$("[data-filtro-situacao] option").map(txt)).toEqual(["Todas as situações", "Em aberto", "Em transmissão", "Emitidas", "Com falha", "Canceladas"]);
  });

  it("Mais filtros: cliente, serviço, números (venda, NFS-e e RPS) e tipo de negociação vão para a URL", async () => {
    await tela();
    await clicar($("[data-mais-filtros]"));
    expect($$("[data-filtro-opcao]").map((o) => o.getAttribute("data-filtro-opcao"))).toEqual(expect.arrayContaining(["situacao", "cliente", "servico", "venda", "numero", "rps", "negociacao", "ambiente"]));
    await clicar($("[data-filtro-opcao=numero]"));
    const campo = $('[data-filtro-texto="Número da NFS-e"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, " 2026000122 ");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { campo.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?numero=2026000122");
    await clicar($("[data-mais-filtros]")); await clicar($("[data-filtro-opcao=negociacao]"));
    const sel = $("[data-filtro-negociacao]") as HTMLSelectElement;
    expect($$("option", sel).map(txt)).toEqual(["Todos os tipos", "Venda avulsa", "Contrato"]);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, "contrato");
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(ultimaUrl()).toContain("negociacao=contrato");
  });

  it("vazio: o cabeçalho da tabela continua, com o texto pesquisado e 'Limpar pesquisa'", async () => {
    await tela(DADOS({ notas: [], total: 0, filtros: { ...DADOS().filtros, q: "xyz" } }));
    expect($$("[data-tabela] th").map(txt)).toEqual(expect.arrayContaining(["Cliente", "Valor (R$)"]));
    expect(txt($("[data-tabela-vazia]"))).toContain("Nenhum resultado para “xyz”.Escolha outro período.Limpar pesquisa");
    await clicar([...caixa.querySelectorAll("button")].find((b) => txt(b) === "Limpar pesquisa")!);
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais");
  });
});

describe("lista", () => {
  it("tabela: situação, número, data, tomador, venda (fatura ou OS, com link), valor e ambiente", async () => {
    await tela();
    const a = linhaTabela("nA");
    expect(txt($("[data-situacao]", a))).toBe("Emitida");
    expect($("[data-situacao]", a)!.getAttribute("data-tom")).toBe("ok");
    expect(txt(a)).toContain("2026000122");
    expect(txt(a)).toContain("16/10/2026"); // data da autorização
    expect(txt(a)).toContain("60.701.190/0001-04");
    expect($("[data-origem] a", a)!.getAttribute("href")).toBe("/financeiro/faturas/m1");
    expect(txt($("[data-valor]", a))).toBe("180,00"); // planilha: R$ no cabeçalho, número à direita e tabular
    expect($("[data-valor]", a)!.className).toContain("tabular-nums");
    expect($("[data-tabela]")!.className).toContain("text-[13px]");
    expect([...caixa.querySelectorAll("[data-tabela] th")].map((t) => txt(t))).toContain("Valor (R$)");
    expect([...caixa.querySelectorAll("[data-tabela] th")].map((t) => txt(t))).toContain("Venda"); // a coluna "Venda" do Conta Azul
    const b = linhaTabela("nB");
    // emitida pela OS: a OS em destaque e a medição (por onde a nota saiu) embaixo
    expect($$("[data-origem] a", b).map((l) => [txt(l), l.getAttribute("href")])).toEqual([["OS OS-2026-8802", "/ordens/os1"], ["Fatura 2026-0009", "/financeiro/faturas/m1"]]);
    expect(txt($("[data-ambiente]", b))).toBe("Produção");
    expect(txt(linhaTabela("nC"))).toContain("15/10/2026"); // ainda não autorizada: a data do envio
    expect($("[data-situacao]", linhaTabela("nC"))!.getAttribute("data-tom")).toBe("atencao");
  });

  it("rejeitada: o motivo aparece na linha", async () => {
    await tela();
    const d = linhaTabela("nD");
    expect($("[data-situacao]", d)!.getAttribute("data-tom")).toBe("atrasado");
    expect(txt($("[data-motivo]", d))).toBe("A prefeitura não aceita o código deste serviço. Confira o código na lista de serviços da cidade.");
    expect($("[data-motivo]", d)!.getAttribute("title")).toBe("E-SP 105: o código de serviço 140601 não é permitido.");
  });

  it("celular: as mesmas notas em cartões (sem tabela cortada)", async () => {
    await tela();
    expect($$("[data-cartoes] [data-nota]").map((e) => e.getAttribute("data-nota"))).toEqual(["nA", "nB", "nC", "nD", "nF"]);
    expect($("[data-tabela]")!.closest(".hidden.md\\:block")).toBeTruthy();
    expect($("[data-cartoes]")!.className).toContain("md:hidden");
    expect($('[data-cartoes] [data-nota="nD"] [data-acao="menu"]')).toBeTruthy();
  });

  it("paginação no padrão", async () => {
    await tela(DADOS({ total: 120, pagina: 2, porPagina: 50 }));
    expect(txt($("[data-faixa]"))).toBe("Mostrando 51–100 de 120 notas");
    await clicar($("[data-pagina-proxima]"));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?pagina=3");
  });
});

describe("ações por status (menu ⋮)", () => {
  it("autorizada com PDF e XML: ver, abrir origem, baixar PDF/XML; cancelar só com a permissão própria", async () => {
    await tela();
    const m = await abrirMenu("nA");
    expect(itens(m)).toEqual([["detalhes", false], ["origem", false], ["pdf", false], ["xml", false], ["cancelar", true]]);
    expect($('[data-item="pdf"]', m)!.getAttribute("href")).toBe("/api/fiscal/notas/nA/arquivo?tipo=pdf");
    expect($('[data-item="pdf"]', m)!.getAttribute("target")).toBe("_blank");
    expect($('[data-item="xml"]', m)!.getAttribute("href")).toBe("/api/fiscal/notas/nA/arquivo?tipo=xml");
    expect(txt($('[data-item="origem"]', m))).toBe("Abrir a fatura 2026-0009");
    // sem a permissão Financeiro › Cancelar NFS-e: desabilitado, com o porquê
    expect($('[data-item="cancelar"]', m)!.getAttribute("title")).toBe("Sem permissão para cancelar NFS-e (Financeiro › Cancelar NFS-e). Fale com o administrador.");
    expect($('[data-item="cancelar"]', m)!.tagName).toBe("SPAN");
  });

  it("autorizada sem o PDF no PlugNotas: PDF desabilitado com o motivo; XML disponível; origem = OS", async () => {
    await tela();
    const m = await abrirMenu("nB");
    expect(itens(m)).toEqual([["detalhes", false], ["origem", false], ["pdf", true], ["xml", false], ["cancelar", true]]);
    expect($('[data-item="pdf"]', m)!.getAttribute("title")).toBe("O PlugNotas ainda não disponibilizou o PDF desta nota.");
    expect($('[data-item="pdf"]', m)!.hasAttribute("href")).toBe(false);
    expect([txt($('[data-item="origem"]', m)), $('[data-item="origem"]', m)!.getAttribute("href")]).toEqual(["Abrir OS OS-2026-8802", "/ordens/os1"]);
  });

  it("em processamento: reconsultar; PDF/XML desabilitados; sem cancelar", async () => {
    await tela();
    const m = await abrirMenu("nC");
    expect(itens(m)).toEqual([["detalhes", false], ["origem", false], ["pdf", true], ["xml", true], ["reconsultar", false]]);
    expect($('[data-item="xml"]', m)!.getAttribute("title")).toBe("Disponível após a autorização da nota.");
  });

  it("rejeitada: corrigir e reemitir (abre a emissão na medição); sem cancelar nem reconsultar", async () => {
    await tela();
    const m = await abrirMenu("nD");
    expect(itens(m)).toEqual([["detalhes", false], ["origem", false], ["reemitir", false], ["excluir", false]]);
    expect($('[data-item="reemitir"]', m)!.getAttribute("href")).toBe("/financeiro/faturas/m8?nfse=emitir#nfse");
  });

  it("rejeitada: Excluir nota confirma, chama o DELETE e recarrega a lista; erro do servidor vira aviso", async () => {
    respostas["DELETE /api/fiscal/notas/nD"] = { status: 200, corpo: { ok: true } };
    await tela();
    await clicar($('[data-item="excluir"]', await abrirMenu("nD")));
    expect(chamadas.filter((c) => c.metodo === "DELETE")).toEqual([{ url: "/api/fiscal/notas/nD", metodo: "DELETE" }]);
    expect(avisos.toasts.at(-1)).toEqual(["Nota com falha excluída.", "sucesso"]);
    expect(nav.refresh).toHaveBeenCalled();
    respostas["DELETE /api/fiscal/notas/nD"] = { status: 409, corpo: { erro: "Só a nota com falha (rejeitada ou interrompida) pode ser excluída." } };
    await clicar($('[data-item="excluir"]', await abrirMenu("nD")));
    expect(avisos.toasts.at(-1)).toEqual(["Só a nota com falha (rejeitada ou interrompida) pode ser excluída.", "erro"]);
  });

  it("cancelada com arquivo no PlugNotas: PDF e XML continuam para baixar", async () => {
    await tela(DADOS({ notas: [linha({ id: "nF", status: "CANCELADO", numero: "2026000100", temPdf: true, temXml: true })] }));
    expect(itens(await abrirMenu("nF"))).toEqual([["detalhes", false], ["origem", false], ["pdf", false], ["xml", false]]);
  });

  it("cancelada sem arquivo no PlugNotas: só ver e abrir a origem", async () => {
    await tela();
    const m = await abrirMenu("nF");
    expect(itens(m)).toEqual([["detalhes", false], ["origem", false], ["pdf", true], ["xml", true]]);
  });

  it("o menu nunca sai da tela: perto do rodapé abre para cima; no alto, para baixo", async () => {
    await tela();
    const botao = $('[data-acao="menu"]', linhaTabela("nF"))!;
    const altura = window.innerHeight;
    botao.getBoundingClientRect = () => ({ top: altura - 60, bottom: altura - 30, right: 900, left: 870, width: 30, height: 30, x: 870, y: altura - 60, toJSON: () => ({}) });
    await clicar(botao);
    let m = $("[data-menu-acoes]", document) as HTMLElement;
    expect([m.style.top, m.style.bottom]).toEqual(["", "64px"]);
    await clicar(m.previousElementSibling);
    botao.getBoundingClientRect = () => ({ top: 100, bottom: 130, right: 900, left: 870, width: 30, height: 30, x: 870, y: 100, toJSON: () => ({}) });
    await clicar(botao);
    m = $("[data-menu-acoes]", document) as HTMLElement;
    expect([m.style.top, m.style.bottom]).toEqual(["134px", ""]);
  });

  it("tabela larga: rola por dentro (TabelaPro) e as ações ficam na última coluna", async () => {
    await tela();
    expect($("[data-tabela-rolagem] .overflow-x-auto table[data-tabela-planilha]")).not.toBeNull();
    expect($$("[data-celula-acoes]").every((c) => c.closest("td")?.getAttribute("data-celula") === "acoes")).toBe(true);
    // O menu vai direto no body, por cima das outras linhas
    const m = await abrirMenu("nA");
    expect(m.parentElement).toBe(document.body);
    expect(m.closest("[data-celula-acoes]")).toBeNull();
  });

  it("menu fecha ao clicar fora", async () => {
    await tela();
    await abrirMenu("nA");
    await clicar($("[data-menu-acoes]", document)!.previousElementSibling);
    expect($("[data-menu-acoes]", document)).toBeNull();
  });

  it("reconsultar: POST na consulta, aviso com o resultado e a lista atualiza; erro vira aviso", async () => {
    respostas["POST /api/fiscal/notas/nC/consultar"] = { status: 200, corpo: { id: "nC", status: "CONCLUIDO" } };
    await tela();
    const m = await abrirMenu("nC");
    await clicar($('[data-item="reconsultar"]', m));
    expect(chamadas).toEqual([{ url: "/api/fiscal/notas/nC/consultar", metodo: "POST" }]);
    expect(avisos.toasts).toEqual([["Nota emitida.", "sucesso"]]);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    respostas["POST /api/fiscal/notas/nC/consultar"] = { status: 502, corpo: { erro: "O PlugNotas não respondeu a tempo. Tente de novo." } };
    await clicar($('[data-item="reconsultar"]', await abrirMenu("nC")));
    expect(avisos.toasts.at(-1)).toEqual(["O PlugNotas não respondeu a tempo. Tente de novo.", "erro"]);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("linha em aberto (a fatura ainda sem NFS-e)", () => {
  const ABERTA = linha({ id: "fatura:m2", status: "EM_ABERTO", medicaoId: "m2", medicaoNumero: "MED-2026-0010", contratoId: "ct9", valorServicos: 1200, ambiente: "" });
  const RASCUNHO = linha({ id: "fatura:m3", status: "EM_ABERTO", statusLabel: "Rascunho", medicaoId: "m3", medicaoNumero: "MED-2026-0011", ambiente: "", temRascunho: true });

  it("Ações: visualizar, emitir pela fatura, ver o contrato, abrir a fatura e excluir; sem PDF nem XML", async () => {
    await tela(DADOS({ notas: [ABERTA] }), true);
    expect(txt($("[data-situacao]", linhaTabela("fatura:m2")))).toBe("Em aberto");
    expect(txt($("[data-negociacao]", linhaTabela("fatura:m2")))).toBe("Contrato");
    const m = await abrirMenu("fatura:m2");
    expect(itens(m)).toEqual([["visualizar", false], ["emitir", false], ["contrato", false], ["origem", false], ["excluir-pronta", false]]);
    // A emissão da fatura abre na própria lista (cliques, tarefa 18)
    await clicar($('[data-item="emitir"]', m));
    expect(chamadas.at(-1)!.url).toBe("/api/fiscal/notas?medicaoId=m2&previa=1");
  });

  it("sem permissão de Faturas, a linha em aberto aparece sem ação (a página da fatura recusaria)", async () => {
    await tela(DADOS({ notas: [ABERTA, NOTAS[0]] }));
    expect($('[data-acao="menu"]', linhaTabela("fatura:m2"))).toBeNull();
    expect($('[data-acao="menu"]', linhaTabela("nA"))).toBeTruthy();
  });

  it("com rascunho: Descartar rascunho confirma, chama o DELETE da fatura e recarrega", async () => {
    respostas["DELETE /api/fiscal/notas/rascunho?medicaoId=m3"] = { status: 200, corpo: { ok: true } };
    await tela(DADOS({ notas: [RASCUNHO] }), true);
    expect(txt($("[data-situacao]", linhaTabela("fatura:m3")))).toBe("Rascunho");
    await clicar($('[data-item="descartar-rascunho"]', await abrirMenu("fatura:m3")));
    expect(chamadas.filter((c) => c.metodo === "DELETE")).toEqual([{ url: "/api/fiscal/notas/rascunho?medicaoId=m3", metodo: "DELETE" }]);
    expect(avisos.toasts.at(-1)).toEqual(["Rascunho descartado.", "sucesso"]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("Excluir nota da pronta para envio: confirma dizendo que a conta continua, chama o DELETE e recarrega", async () => {
    respostas["DELETE /api/fiscal/notas/pronta?medicaoId=m2"] = { status: 200, corpo: { ok: true } };
    await tela(DADOS({ notas: [ABERTA] }), true);
    await clicar($('[data-item="excluir-pronta"]', await abrirMenu("fatura:m2")));
    expect(chamadas.filter((c) => c.metodo === "DELETE")).toEqual([{ url: "/api/fiscal/notas/pronta?medicaoId=m2", metodo: "DELETE" }]);
    expect(avisos.toasts.at(-1)).toEqual(["Nota excluída. A conta a receber continua.", "sucesso"]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("Visualizar NFS-e: mostra a nota sem nada para editar nem enviar, e o botão que passa para a emissão", async () => {
    const vazio = { cpfCnpj: "60701190000104", cep: "01310100", endereco: "Av. Paulista", numero: "1", bairro: "Centro", cidade: "São Paulo", estado: "SP" };
    respostas["GET /api/fiscal/notas?medicaoId=m2&previa=1"] = { status: 200, corpo: { notas: [], rascunho: { discriminacoes: { g: "Texto guardado" }, emails: ["a@x.com"], atualizadoEm: "2026-10-20T12:00:00Z", por: "Ana" }, previa: {
      medicao: { id: "m2", numero: "MED-2026-0010", status: "PC_RECEBIDO", rotulo: "Fatura 10" }, ambiente: "HOMOLOGACAO", ambienteLabel: "Homologação", tomador: { id: "c1", nome: "Hospital", emails: [], ...vazio },
      pendencias: [], itensSemServico: [], jaEmNota: 0, produtos: { quantidade: 0, valor: 0 },
      grupos: [{ chave: "g", rotulo: "14.01", codigoLc116: "14.01", codigoTributacao: "140101", aliquota: 3, retido: false, valorServicos: 1200, valorDesconto: 0, discriminacao: "Sugerido", itens: [{ id: "i1", descricao: "Limpeza", quantidade: 1, valorTotal: 1200, desconto: 0 }] }],
    } } };
    await tela(DADOS({ notas: [ABERTA] }), true);
    await clicar($('[data-item="visualizar"]', await abrirMenu("fatura:m2")));
    const janela = $("[data-ver-nfse]")!;
    expect(janela).toBeTruthy();
    const texto = $("[data-discriminacao]", janela) as HTMLTextAreaElement;
    expect([texto.value, texto.readOnly]).toEqual(["Texto guardado", true]);
    for (const s of ['[data-acao="confirmar-emissao"]', '[data-acao="salvar-rascunho"]', '[data-acao="descartar-rascunho"]']) expect($(s, janela)).toBeNull();
    expect(chamadas.filter((c) => c.metodo !== "GET")).toEqual([]);
    await clicar($('[data-acao="ir-emitir"]', janela));
    expect($("[data-ver-nfse]")).toBeNull();
    expect($("[data-emitir-nfse]")).toBeTruthy();
  });

  it("marcada, libera Emitir notas fiscais, como a com falha", async () => {
    await tela(DADOS({ notas: [ABERTA, ...NOTAS] }), true);
    await clicar($('[data-tabela] [data-selecao-linha="fatura:m2"]'));
    expect(($("[data-barra-selecao] [data-emitir-selecionadas]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("RPS embaixo do número, quando o PlugNotas informou", async () => {
    await tela(DADOS({ notas: [linha({ id: "nA", status: "CONCLUIDO", numero: "2026000122", rpsNumero: "77", rpsSerie: "1" }), NOTAS[1]] }));
    expect(txt($("[data-rps]", linhaTabela("nA")))).toBe("RPS 77");
    expect($("[data-rps]", linhaTabela("nB"))).toBeNull();
  });
});

// 23/12: a tela ponto a ponto com o Conta Azul
describe("como no Conta Azul: seleção, falha na linha, ordem e topo", () => {
  it("a barra fica sempre à vista: 0 registros e Emitir apagado; só a em aberto e a com falha saem, pela fatura delas", async () => {
    await tela(undefined, true);
    const barra = () => $("[data-barra-selecao]")!;
    const emitir = () => $("[data-emitir-selecionadas]", barra()) as HTMLButtonElement;
    expect(txt($("[data-barra-contagem]", barra()))).toBe("0 registros selecionados");
    expect([emitir().disabled, emitir().title]).toEqual([true, MSG_EMITIR_SELECAO.semNota]);
    expect($("[data-barra-selecao-celular]")).toBeNull();
    await clicar($("[data-tabela] [data-selecao-linha=nA]"));
    expect(txt($("[data-barra-contagem]", barra()))).toBe("1 registro selecionado");
    expect([emitir().disabled, emitir().title]).toEqual([true, MSG_EMITIR_SELECAO.semEmissao]);
    await clicar($("[data-tabela] [data-selecao-linha=nD]"));
    expect(emitir().disabled).toBe(false);
    expect($("[data-barra-selecao-celular]")).toBeTruthy();
  });

  it("a linha com falha tem a borda vermelha; as outras não", async () => {
    await tela(undefined, true);
    expect($$("[data-tabela] [data-com-falha]").map((l) => l.getAttribute("data-nota"))).toEqual(["nD"]);
    expect(linhaTabela("nD").className).toContain("shadow-atrasado");
    expect(linhaTabela("nA").className).not.toContain("shadow-atrasado");
  });

  it("Ações: o botão diz Ações; nota de contrato leva ao contrato para quem o vê", async () => {
    await tela(DADOS({ notas: [linha({ id: "nD", status: "REJEITADO", contratoId: "ct9" })] }), true);
    expect(txt($('[data-acao="menu"]', linhaTabela("nD")))).toBe("Ações");
    const m = await abrirMenu("nD");
    expect(itens(m).map(([i]) => i)).toEqual(["detalhes", "contrato", "origem", "reemitir", "excluir"]);
    expect($('[data-item="contrato"]', m)!.getAttribute("href")).toBe("/contratos/ct9");
    expect([txt($('[data-item="detalhes"]', m)), txt($('[data-item="excluir"]', m))]).toEqual(["Visualizar NFS-e", "Excluir nota"]);
  });

  it("Data e Valor ordenam na URL; o topo tem Nova venda, Exportar, Imprimir e Mais opções", async () => {
    await tela(undefined, true);
    const th = (t: string) => $$("[data-tabela] th").find((h) => txt(h).startsWith(t))!;
    await clicar($("button", th("Valor (R$)")));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?ordem=valor");
    await clicar($("button", th("Data")));
    expect(ultimaUrl()).toBe("/financeiro/notas-fiscais?dir=asc");
    expect($("[data-nova-venda]")!.getAttribute("href")).toBe("/financeiro/faturas/nova");
    expect([$("[data-exportar]"), $("[data-imprimir]"), $("[data-mais-acoes-notas]")].every(Boolean)).toBe(true);
  });
});

describe("a nota em tela própria", () => {
  const DETALHE = {
    clienteId: "c1", tomador: null,
    ...linha({ id: "nD", status: "REJEITADO", valorServicos: 300, motivo: "E-SP 105: o código de serviço 140601 não é permitido.", medicaoId: "m8", medicaoNumero: "MED-2026-0015" }),
    codigoVerificacao: null, protocolo: "b0c1-0001", codigoLc116: "14.06", codigoTributacao: "140601", aliquotaIss: 5, issRetido: false,
    valorDesconto: 30, discriminacao: "Instalação de equipamento de ar-condicionado. | Instalação split 18k", emitidaPor: "Administrador",
    contaReceber: { id: "cr1", numero: "CR-2026-0091" },
    itens: [{ descricao: "Instalação split 18k", quantidade: 1, valorTotal: 300, valorDesconto: 30 }],
    eventos: [
      { tipo: "STATUS", status: "REJEITADO", mensagem: "E-SP 105: o código de serviço 140601 não é permitido.", criadoEm: "2026-10-15T15:01:00.000Z", usuario: null },
      { tipo: "ENVIO", status: "PROCESSANDO", mensagem: "Enviada ao PlugNotas (Homologação (testes)).", criadoEm: "2026-10-15T15:00:00.000Z", usuario: "Administrador" },
    ],
  };

  const telaNota = async (n: object, permissoes?: ReturnType<typeof montarPermissoes>) => {
    const { TelaNota } = await import("@/components/fiscal/visualizar-nota");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    const vista = createElement(TelaNota, { nota: n as DetalheNota });
    await act(async () => { root.render(permissoes ? createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: vista }) : vista); });
    await esperar();
  };

  it("Visualizar NFS-e na linha é link para a tela da nota", async () => {
    await tela();
    expect($('[data-item="detalhes"]', await abrirMenu("nD"))!.getAttribute("href")).toBe("/financeiro/notas-fiscais/nD");
  });

  it("nota autorizada: os impostos retidos e o líquido de verdade no painel", async () => {
    await telaNota({ ...DETALHE, status: "CONCLUIDO", motivo: null, valorServicos: 1000, valorDesconto: 0, issRetido: false, retencoes: [{ chave: "ir", rotulo: "IRRF", valor: 15 }, { chave: "inss", rotulo: "INSS", valor: 110 }] });
    const g = $("[data-gaveta-nota]", document.body)!;
    expect($$("[data-retido]", g).map(txt)).toEqual(["IRRF (R$)R$ 15,00", "INSS (R$)R$ 110,00"]);
    expect(txt($('[data-total-nota="subtraem"]', g))).toBe("Impostos que subtraem na nota−R$ 125,00");
    expect(txt($('[data-total-nota="liquido"]', g))).toBe("Valor líquido da notaR$ 875,00");
    expect($("[data-totais-sem-retencoes]", g)).toBeNull();
  });

  it("mostra o motivo, dados fiscais, valores, discriminação, itens, histórico e ações do status", async () => {
    await telaNota(DETALHE);
    const g = $("[data-gaveta-nota]", document.body)!;
    expect(txt($("[data-gaveta-motivo]", g))).toMatch(/^Motivo da rejeiçãoA prefeitura não aceita o código deste serviço\..*E-SP 105: o código de serviço 140601 não é permitido\./);
    // blocos do Conta Azul, com os totais ao lado
    expect($$("[data-bloco-nota]", g).map((b) => b.getAttribute("data-bloco-nota"))).toEqual(["nota", "cliente", "servico", "iss", "retidos", "historico"]);
    expect(txt(g)).toContain("código municipal 140601");
    expect(txt($("[data-gaveta-iss]", g))).toBe("ISS (%)5%");
    expect(txt($('[data-total-nota="liquido"]', g))).toBe("Valor líquido da notaR$ 270,00");
    expect(txt($('[data-total-nota="desconto"]', g))).toBe("Desconto incondicionado−R$ 30,00");
    expect($('[data-total-nota="inss"]', g)).toBeNull(); // nota recusada: as retenções ficam na fatura
    expect($("[data-totais-sem-retencoes]", g)).toBeTruthy();
    expect(txt($("[data-gaveta-discriminacao]", g))).toBe("Instalação de equipamento de ar-condicionado. | Instalação split 18k");
    expect($$("[data-gaveta-historico] li", g).map(txt)).toEqual([
      "15/10/2026 às 12:01 · SistemaE-SP 105: o código de serviço 140601 não é permitido.",
      "15/10/2026 às 12:00 · AdministradorEnviada ao PlugNotas (Homologação (testes)).",
    ]);
    const acoes = $("[data-gaveta-acoes]", document.body)!;
    expect($$("[data-gaveta]", acoes).map((a) => a.getAttribute("data-gaveta"))).toEqual(["reemitir", "origem", "excluir"]);
    expect($('[data-gaveta="reemitir"]', acoes)!.getAttribute("href")).toBe("/financeiro/faturas/m8?nfse=emitir#nfse");
  });

  it("autorizada: PDF, XML e origem no rodapé; sem motivo; RPS com a série", async () => {
    await telaNota({ ...DETALHE, ...linha({ id: "nA", status: "CONCLUIDO", numero: "2026000122", temPdf: true, temXml: true, rpsNumero: "77", rpsSerie: "1" }), motivo: null });
    expect($$("[data-gaveta-acoes] [data-gaveta]", document.body).map((a) => a.getAttribute("data-gaveta"))).toEqual(["pdf", "xml", "origem"]);
    expect($("[data-gaveta-motivo]", document.body)).toBeNull();
    expect(txt($("[data-gaveta-rps]", document.body))).toBe("RPS77 · série 1");
    expect($("[data-gaveta-sem-resposta]", document.body)).toBeNull();
  });

  it("no celular, só a primeira ação fica no rodapé; Abrir origem e as outras vão para Outras ações", async () => {
    await telaNota({ ...DETALHE, ...linha({ id: "nA", status: "CONCLUIDO", numero: "2026000122", temPdf: true, temXml: true }), motivo: null });
    const classe = (k: string) => $(`[data-gaveta-acoes] [data-gaveta="${k}"]`, document.body)!.className.split(" ");
    expect(classe("pdf")).not.toContain("hidden");
    for (const k of ["xml", "origem"]) expect(classe(k)).toEqual(expect.arrayContaining(["hidden", "sm:inline-flex"]));
    const mais = $("[data-nota-mais-acoes]", document.body)!;
    expect(mais.className).toContain("sm:hidden");
    await clicar($("button", mais));
    const itens = $$("[data-menu-acoes] [data-item]", document.body);
    expect(itens.map((i) => [i.getAttribute("data-item"), txt(i)])).toEqual([["xml", "XML"], ["origem", "Abrir origem"]]);
    expect(itens[1].getAttribute("href")).toMatch(/^\/financeiro\//);
  });

  it("Cancelar nota na tela da nota: só com a permissão própria; abre a mesma janela da lista e mostra o pedido em andamento", async () => {
    const emitida = { ...DETALHE, ...linha({ id: "nA", status: "CONCLUIDO", numero: "2026000122" }), motivo: null };
    respostas["GET /api/fiscal/notas/nA/cancelamento"] = { status: 409, corpo: { erro: "Sem dados." } };
    await telaNota(emitida, montarPermissoes({ financeiro: ["visualizar", "fiscal"] }));
    expect($('[data-gaveta="cancelar"]', document.body)).toBeNull();
    act(() => root.unmount());
    await telaNota({ ...emitida, cancelamentoStatus: "EM_ANALISE" }, montarPermissoes({ financeiro: ["visualizar", "fiscal", "cancelarNfse"] }));
    expect(txt($("[data-gaveta-pedido-cancelamento]", document.body))).toBe("Cancelamento em análise");
    await clicar($('[data-gaveta="cancelar"]', document.body));
    expect(chamadas.map((c) => c.url)).toContain("/api/fiscal/notas/nA/cancelamento");
  });

  it("Excluir na tela da nota: confirma, exclui e volta para a lista", async () => {
    respostas["DELETE /api/fiscal/notas/nD"] = { status: 200, corpo: { ok: true } };
    await telaNota(DETALHE);
    await clicar($('[data-gaveta="excluir"]', document.body));
    expect(chamadas).toEqual([{ url: "/api/fiscal/notas/nD", metodo: "DELETE" }]);
    expect(nav.push.mock.calls.length + nav.replace.mock.calls.length).toBeGreaterThan(0);
  });

  it("enviando com aviso do envio (sem resposta ainda): não aparece como 'motivo da rejeição'; reconsultar no rodapé", async () => {
    await telaNota({ ...DETALHE, ...linha({ id: "nC", status: "ENVIANDO" }), motivo: "O PlugNotas não respondeu a tempo. Consultando o status…" });
    expect($("[data-gaveta-nota]", document.body)).toBeTruthy();
    expect($("[data-gaveta-motivo]", document.body)).toBeNull();
    expect($$("[data-gaveta-acoes] [data-gaveta]", document.body).map((a) => a.getAttribute("data-gaveta"))).toEqual(["reconsultar", "origem"]);
    expect(txt($("[data-gaveta-sem-resposta]", document.body))).toBe("A prefeitura ainda não respondeu. O Frivo consulta todo dia: não emita outra nota no lugar desta.");
  });
});

describe("menu lateral", () => {
  // Montado no DOM: a vista (Operacional/Financeiro) segue a rota num efeito
  const menu = async (permissoes: ReturnType<typeof montarPermissoes>) => {
    const { Sidebar } = await import("@/components/layout/sidebar");
    caixa?.remove();
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(Sidebar, { session: { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes } } as any })); });
    await esperar();
    const html = caixa.innerHTML;
    await act(async () => root.unmount());
    return html;
  };
  it("'Notas fiscais' em Financeiro › Fiscal, só com a permissão Fiscal", async () => {
    nav.path = "/financeiro/notas-fiscais";
    const com = await menu(montarPermissoes({ financeiro: ["visualizar", "fiscal"] }));
    expect(com).toContain('href="/financeiro/notas-fiscais"');
    expect(com).toContain(">Notas fiscais<");
    const sem = await menu(montarPermissoes({ financeiro: ["visualizar", "medicoes"] }));
    expect(sem).not.toContain('href="/financeiro/notas-fiscais"');
  });
});

describe("seleção de linhas + painel de totais", () => {
  it("sem seleção: totais do período (como os cards); 3 de 5 marcadas: só a soma delas por situação, realce na linha e no cartão; some ao desmarcar; sem notas não há painel", async () => {
    await tela();
    const valor = (k: string) => txt($(`[data-painel-linha=${k}] [data-painel-valor]`));
    const qtd = (k: string) => txt($(`[data-painel-linha=${k}] [data-painel-qtd]`));
    const painel = () => $("[data-painel-totais]")!;
    expect(painel().getAttribute("data-modo")).toBe("periodo");
    expect(txt($("[data-painel-titulo]"))).toBe("Totais do período");
    expect(txt($("[data-painel-subtitulo]"))).toBe("Março de 2026");
    expect(txt($("[data-painel-total]"))).toBe("R$ 1.630,00");
    expect($$("[data-painel-linha]").map((l) => l.getAttribute("data-painel-linha"))).toEqual(["aberto", "transmissao", "emitidas", "falha", "canceladas"]);
    expect([valor("emitidas"), qtd("emitidas"), valor("falha")]).toEqual(["R$ 1.630,00", "2 notas", "R$ 300,00"]);

    await clicar($("[data-tabela] [data-selecao-linha=nA]"));   // autorizada 180
    await clicar($("[data-tabela] [data-selecao-linha=nC]"));   // processando 70
    await clicar($("[data-cartoes] [data-selecao-linha=nD]"));  // rejeitada 300 (pelo cartão)
    expect(painel().getAttribute("data-modo")).toBe("selecao");
    expect(txt($("[data-painel-titulo]"))).toBe("Total das 3 notas selecionadas");
    expect(txt($("[data-painel-total]"))).toBe("R$ 180,00"); // total emitido: só a autorizada
    expect([valor("transmissao"), qtd("transmissao")]).toEqual(["R$ 70,00", "1 nota"]);
    expect([valor("emitidas"), qtd("emitidas")]).toEqual(["R$ 180,00", "1 nota"]);
    expect([valor("falha"), qtd("falha")]).toEqual(["R$ 300,00", "1 nota"]);
    expect([valor("canceladas"), qtd("canceladas")]).toEqual(["R$ 0,00", "0 notas"]);
    expect($$("[data-tabela] tr[data-selecionada]").map((tr) => tr.getAttribute("data-linha"))).toEqual(["nA", "nC", "nD"]);
    expect($$("[data-cartoes] li[data-selecionada]").map((li) => li.getAttribute("data-nota"))).toEqual(["nA", "nC", "nD"]);
    expect($("[data-tabela] tr[data-linha=nA]")!.className).toContain("bg-primary-50");
    expect($("[data-cartoes] [data-nota=nA]")!.className).toContain("bg-primary-50");
    expect($("[data-tabela] tr[data-linha=nB]")!.hasAttribute("data-selecionada")).toBe(false);

    await clicar($("[data-tabela] [data-selecao-linha=nA]"));
    expect(txt($("[data-painel-titulo]"))).toBe("Total das 2 notas selecionadas");
    expect(txt($("[data-painel-total]"))).toBe("R$ 0,00");
    await clicar($("[data-tabela] [data-selecao-linha=nC]"));
    await clicar($("[data-tabela] [data-selecao-linha=nD]"));
    expect(painel().getAttribute("data-modo")).toBe("periodo");

    await tela(DADOS({ notas: [], total: 0 }));
    expect($("[data-painel-totais]")).toBeNull();
  });
});

describe("Total do período (como no Conta Azul)", () => {
  it("soma as cinco partes, com falha e canceladas inclusive, no centavo", async () => {
    const { totalDoPeriodo } = await import("@/components/fiscal/notas-central");
    const zero = { q: 0, v: 0 };
    const r = { aberto: zero, transmissao: zero, emitidas: { q: 50, v: 1000.1 }, falha: { q: 1, v: 200.2 }, canceladas: { q: 3, v: 0.03 }, total: zero };
    expect(totalDoPeriodo(r)).toEqual({ v: 1200.33, q: 54, legenda: "0 faturas · 54 notas" });
    expect(totalDoPeriodo({ ...r, aberto: { q: 2, v: 10 } })).toEqual({ v: 1210.33, q: 56, legenda: "2 faturas · 54 notas" });
  });
});

describe("cancelar nota autorizada (Financeiro › Cancelar NFS-e)", () => {
  const PERM = montarPermissoes({ financeiro: ["visualizar", "fiscal", "cancelarNfse"] });
  const CTX = (o: Record<string, unknown> = {}) => ({
    nota: {
      id: "nA", numero: "2026000122", status: "CONCLUIDO", tomadorNome: "Hospital Santa Clara", valor: 180, autorizadaEm: "2026-10-16T13:00:00.000Z", ambiente: "HOMOLOGACAO",
      cancelamento: { status: null, codigo: null, motivo: null, resposta: null, pedidoEm: null, efeitos: [] },
    },
    situacao: { pode: true, via: "EMISSOR", substituir: false, prazoAte: "2026-11-16T02:59:59.000Z", foraDoPrazo: false, motivo: null, regra: "Até 30 dias depois da emissão.", cidade: "Senador Canedo/GO" },
    efeitos: [
      { id: "FATURA", rotulo: "Tirar o número da nota da fatura 2026-0009", texto: "A fatura volta a esperar a nota.", disponivel: true, motivo: null },
      { id: "CONTA_RECEBER", rotulo: "Cancelar a conta a receber CR-0001", texto: "Para quando o serviço não será cobrado.", disponivel: false, motivo: "A conta tem boleto ativo: cancele o boleto na conta a receber antes." },
    ],
    venda: { itens: ["Fatura 2026-0009", "Conta a receber CR-0001 · R$ 180,00"], ficam: ["OS 45"], bloqueio: null },
    motivos: [{ codigo: "1", rotulo: "Erro na emissão" }, { codigo: "2", rotulo: "Serviço não prestado" }, { codigo: "9", rotulo: "Outros" }],
    producaoFechada: false,
    ...o,
  });
  const digitar = async (el: Element | null, valor: string) => {
    expect(el).toBeTruthy();
    await act(async () => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor);
      el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    });
    await esperar();
  };

  it("motivo obrigatório, regra da prefeitura, efeito só marcado e confirmação antes de enviar", async () => {
    respostas["GET /api/fiscal/notas/nA/cancelamento"] = { status: 200, corpo: CTX() };
    respostas["POST /api/fiscal/notas/nA/cancelamento"] = { status: 200, corpo: { status: "CONCLUIDO", resposta: null } };
    await tela(DADOS(), PERM);
    const m = await abrirMenu("nA");
    expect($('[data-item="cancelar"]', m)!.hasAttribute("data-desabilitado")).toBe(false);
    await clicar($('[data-item="cancelar"]', m));
    const j = $("[data-cancelar-nfse]", document)!;
    expect(txt($("[data-regra-prefeitura]", j))).toContain("Senador Canedo/GO");
    expect(txt($("[data-prazo]", j))).toMatch(/^Até 30 dias depois da emissão\. Prazo: 15\/11\/2026/);
    // "Só a nota" vem marcada; a conta a receber só sai com a venda
    expect(($('[data-opcao="nota"]', j) as HTMLInputElement).checked).toBe(true);
    expect($('[data-efeito="CONTA_RECEBER"]', j)).toBeNull();
    const seguir = () => $('[data-acao="seguir-cancelamento"]', j) as HTMLButtonElement;
    expect(seguir().disabled).toBe(true);
    await digitar($('[data-campo="codigo-cancelamento"]', j), "1");
    await digitar($('[data-campo="motivo-cancelamento"]', j), "curto");
    expect(seguir().disabled).toBe(true);
    await digitar($('[data-campo="motivo-cancelamento"]', j), "Valor errado: era 1.800,00");
    await clicar($('[data-efeito="FATURA"]', j));
    await clicar(seguir());
    expect(txt($("[data-confirmar-cancelamento]", document))).toContain("Tirar o número da nota da fatura 2026-0009.");
    expect(chamadas.filter((c) => c.metodo === "POST")).toEqual([]); // nada sai antes de confirmar
    await clicar($('[data-acao="confirmar-cancelamento"]', document));
    expect(chamadas.find((c) => c.metodo === "POST")).toEqual({
      url: "/api/fiscal/notas/nA/cancelamento", metodo: "POST",
      corpo: { acao: "cancelar", codigo: "1", motivo: "Valor errado: era 1.800,00", efeitos: ["FATURA"], protocolo: "" },
    });
    expect(avisos.toasts.at(-1)).toEqual(["Nota cancelada.", "sucesso"]);
  });

  it("a nota e a venda: mostra o que sai e o que continua, confirma e avisa; a venda que não pôde sair vira aviso de erro", async () => {
    respostas["GET /api/fiscal/notas/nA/cancelamento"] = { status: 200, corpo: CTX() };
    respostas["POST /api/fiscal/notas/nA/cancelamento"] = { status: 200, corpo: { status: "CONCLUIDO", resposta: null, venda: { status: "CANCELADA", mensagem: "Venda cancelada com a nota." } } };
    await tela(DADOS(), PERM);
    const pedir = async () => {
      await clicar($('[data-item="cancelar"]', await abrirMenu("nA")));
      const j = $("[data-cancelar-nfse]", document)!;
      await clicar($('[data-efeito="FATURA"]', j));
      await clicar($('[data-opcao="venda"]', j));
      expect($("[data-efeitos]", j)).toBeNull();
      expect($$("[data-venda-itens] li", j).map(txt)).toEqual(["Fatura 2026-0009", "Conta a receber CR-0001 · R$ 180,00"]);
      expect(txt($("[data-venda-ficam]", j))).toBe("Continua, para faturar de novo: OS 45.");
      await digitar($('[data-campo="codigo-cancelamento"]', j), "1");
      await digitar($('[data-campo="motivo-cancelamento"]', j), "Valor errado: era 1.800,00");
      await clicar($('[data-acao="seguir-cancelamento"]', j));
      expect(txt($("[data-confirmar-cancelamento]", document))).toContain("A venda só é cancelada depois que a prefeitura confirmar.");
      expect(txt($('[data-acao="confirmar-cancelamento"]', document))).toBe("Cancelar nota e venda");
      await clicar($('[data-acao="confirmar-cancelamento"]', document));
    };
    await pedir();
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({ acao: "cancelar", codigo: "1", motivo: "Valor errado: era 1.800,00", efeitos: [], venda: true, protocolo: "" });
    expect(avisos.toasts.at(-1)).toEqual(["Nota e venda canceladas.", "sucesso"]);
    const mantida = "A nota foi cancelada, mas a venda não. A conta CR-0001 já tem recebimento.";
    respostas["POST /api/fiscal/notas/nA/cancelamento"] = { status: 200, corpo: { status: "CONCLUIDO", resposta: null, venda: { status: "MANTIDA", mensagem: mantida } } };
    await pedir();
    expect(avisos.toasts.at(-1)).toEqual([mantida, "erro"]);
  });

  it("venda paga: a opção vem apagada com o motivo; a venda que ficou aparece na linha da nota cancelada", async () => {
    const bloqueio = "A conta CR-0001 já tem recebimento. Estorne no Contas a Receber antes.";
    respostas["GET /api/fiscal/notas/nA/cancelamento"] = { status: 200, corpo: CTX({ venda: { ...CTX().venda, bloqueio } }) };
    await tela(DADOS({ notas: [NOTAS[0], linha({ id: "nF", status: "CANCELADO", numero: "9", vendaMantida: "A nota foi cancelada, mas a venda não." })] }), PERM);
    expect(txt($('[data-tabela] [data-nota="nF"] [data-venda-mantida]'))).toBe("A nota foi cancelada, mas a venda não.");
    await clicar($('[data-item="cancelar"]', await abrirMenu("nA")));
    const j = $("[data-cancelar-nfse]", document)!;
    expect(($('[data-opcao="venda"]', j) as HTMLInputElement).disabled).toBe(true);
    expect(txt($("[data-venda-bloqueada]", j))).toBe(bloqueio);
    expect(txt($("[data-mudar-valor]", j))).toBe("A nota nova sai com o valor da fatura. Para mudar o valor, cancele a nota e a venda, corrija a cobrança e fature de novo.");
  });

  it("fora do prazo: explica, aponta a prefeitura e registra o cancelamento feito lá", async () => {
    const motivo = "O prazo da prefeitura para cancelar terminou em 15/11/2026. Agora o cancelamento é pedido no portal de NFS-e dela (em geral, com análise do fiscal).";
    respostas["GET /api/fiscal/notas/nA/cancelamento"] = { status: 200, corpo: CTX({ situacao: { ...CTX().situacao, via: "PREFEITURA", foraDoPrazo: true, motivo } }) };
    await tela(DADOS(), PERM);
    await clicar($('[data-item="cancelar"]', await abrirMenu("nA")));
    const j = $("[data-cancelar-nfse]", document)!;
    expect(txt($("[data-pela-prefeitura]", j))).toBe(motivo);
    expect(txt($('[data-acao="seguir-cancelamento"]', j))).toBe("Registrar o cancelamento");
    expect($('[data-campo="protocolo-prefeitura"]', j)).toBeTruthy();
  });

  it("o pedido aparece abaixo da situação na lista", async () => {
    await tela(DADOS({ notas: [linha({ id: "nA", status: "CONCLUIDO", numero: "1", cancelamentoStatus: "EM_ANALISE" })] }));
    expect(txt($('[data-tabela] [data-pedido-cancelamento="EM_ANALISE"]'))).toBe("Cancelamento em análise");
  });
});

describe("02/01: a lista mais cedo na tela", () => {
  const pendencia = (id: string) => ({ id, titulo: `Item ${id}`, detalhe: "Falta enviar.", estado: "DESCONFIGURADO", trava: true, href: "/configuracoes", botao: "Enviar" });
  const aviso = async (ids: string[]) => {
    const { SituacaoEmissao } = await import("@/components/fiscal/situacao-emissao");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    const s = { nivel: "travada", titulo: "Emissão de NFS-e não liberada", ambiente: "Homologação (testes)", hrefConfig: "/configuracoes", certificadoAte: null, pendencias: ids.map(pendencia) };
    await act(async () => { root.render(createElement(SituacaoEmissao, { s } as any)); });
    return $("[role=alert]")!;
  };
  it("uma pendência: o aviso fiscal inteiro continua, numa faixa só no computador", async () => {
    const a = await aviso(["a1"]);
    expect(txt(a)).toContain("Emissão de NFS-e não liberada");
    expect(txt(a)).toContain("Homologação (testes)");
    expect(txt(a)).toContain("Falta enviar.");
    expect(a.className).toContain("xl:flex");
  });
  it("duas pendências: uma por linha, como antes", async () => {
    const a = await aviso(["a1", "im"]);
    expect($$("[data-pendencia-emissao]", a)).toHaveLength(2);
    expect(a.className).not.toContain("xl:flex");
  });
  it("o cartão do celular mantém todos os campos, na mesma ordem", async () => {
    await tela();
    const t = txt($('[data-cartoes] [data-nota="nD"]'));
    const ordem = ["Falha na emissão", "A prefeitura não aceita", "Hospital Santa Clara", "60.701.190/0001-04", "Nº", "R$ 300,00", "Fatura 2026-0015", "Homologação"].map((x) => t.indexOf(x));
    expect(ordem, t).not.toContain(-1);
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
  });
});
