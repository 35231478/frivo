// @vitest-environment happy-dom
/**
 * Projetos / obras (O-3, PR A): a aba Materiais e a obra da nota de compra num DOM de verdade (o servidor é um substituto;
 * as regras e o banco estão em projetos-materiais-regras e projetos-materiais-pg):
 *  - a aba só aparece quando a planilha de custo prevê material do catálogo;
 *  - a tabela (e os cartões do celular), a falta em destaque, os filtros de período e de etapa;
 *  - "Solicitar compra dos faltantes" manda o período; quem só visualiza não compra nem reserva;
 *  - reservar: a OS da etapa sugerida, a quantidade, o erro do servidor no campo;
 *  - a obra da nota: inteira, por item e só leitura.
 * Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2026-12-30T15:00:00.000Z");
let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let respostas: Record<string, { status: number; corpo: unknown }>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  navegacao.push.mockClear(); navegacao.refresh.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    let corpo: any;
    if (init?.body instanceof FormData) corpo = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === "string" ? v : (v as File).name]));
    else corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const escolher = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};
async function montar(elemento: React.ReactElement) {
  if (root) { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; }
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
  await esperar();
}

const OPCOES: OpcoesProjeto = {
  usuarios: [{ id: "uA", nome: "Gabriela (fictícia)" }], tecnicos: [{ id: "tRita", nome: "Rita Campos (fictícia)" }],
  equipes: [{ id: "eqNorte", nome: "Norte" }], tiposOs: [{ id: "toInst", nome: "Instalação" }],
};
const ETAPA = (extra: Partial<Projeto["etapas"][number]> = {}): Projeto["etapas"][number] => ({
  id: "et1", ordem: 1, nome: "Instalação dos aparelhos", descricao: null, peso: 60, dataInicio: "2027-01-15", dataFim: "2027-03-05", tecnicoId: null, equipeId: "eqNorte",
  tipoOsId: "toInst", tecnicoNome: null, equipeNome: "Norte", tipoOsNome: "Instalação", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", valor: null,
  avancoManual: null, avancoManualMotivo: null, avanco: 24, origemAvanco: "QUANTIDADE", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 12 }, ...extra,
});
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Climatização do edifício-sede (fictício)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: "uA",
  clienteNome: "Condomínio Aurora (fictício)", unidadeNome: "Torre A", unidadeEndereco: "Rua Exemplo, 100 — Centro — Goiânia/GO", responsavelNome: "Gabriela (fictícia)",
  dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: null, valorFechado: 480000, formaRecebimento: "MEDICAO", recebimentoObs: "Saldo por medição mensal", planoRecebimento: null,
  situacao: "EM_EXECUCAO", situacaoMotivo: null, situacaoEm: null, incluiSabado: true, incluiDomingo: false, avancoManual: null, avancoManualMotivo: null,
  avanco: 14.4, avancoEhManual: false, avancoCalculado: 14.4, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null },
  etapas: [ETAPA({ id: "et0", ordem: 1, nome: "Infraestrutura", peso: 40, quantidadePrevista: null, unidadeQuantidade: null, avanco: 0, origemAvanco: "SEM_DADOS", execucao: { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 } }), ETAPA({ ordem: 2 })],
  documentos: [], historico: [{ id: "h1", acao: "CRIOU", usuarioNome: "Gabriela (fictícia)", detalhes: "OBR-7 — Climatização", criadoEm: "2026-11-20T12:00:00.000Z" }],
  ...extra,
});
async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string, temMaterial = true) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial, temMaterial }), createElement(Avisos)) }));
}


const LINHA = (extra: Record<string, unknown> = {}) => ({
  produtoId: "tubo", descricao: "Tubo de cobre 1/4 (fictício)", codigo: 10, unidade: "m", controlaEstoque: true,
  previsto: 160, emEstoque: 30, reservado: 0, solicitado: 0, comprado: 0, recebido: 0, usado: 0, saldo: 160, falta: 130, faltaHorizonte: 70,
  etapas: [
    { etapaId: "et0", nome: "Infraestrutura", dataInicio: "2027-01-04", previsto: 100, usado: 0, restante: 100, falta: 70, aReservar: 100, noHorizonte: true },
    { etapaId: "et1", nome: "Instalação dos aparelhos", dataInicio: "2027-02-10", previsto: 60, usado: 0, restante: 60, falta: 60, aReservar: 60, noHorizonte: false },
  ],
  ...extra,
});
const MATERIAIS = (extra: Record<string, unknown> = {}) => ({
  linhas: [
    LINHA(),
    LINHA({ produtoId: "gas", descricao: "Gás R-410A (fictício)", unidade: "kg", controlaEstoque: false, previsto: 12, emEstoque: null, recebido: 8, saldo: 12, falta: 4, faltaHorizonte: 4,
      etapas: [{ etapaId: "et0", nome: "Infraestrutura", dataInicio: "2027-01-04", previsto: 12, usado: 0, restante: 12, falta: 4, aReservar: 12, noHorizonte: true }] }),
    LINHA({ produtoId: "split", descricao: "Split 12.000 BTU/h (fictício)", unidade: "un", previsto: 4, emEstoque: 6, usado: 5, saldo: -1, falta: 0, faltaHorizonte: 0,
      etapas: [{ etapaId: "et1", nome: "Instalação dos aparelhos", dataInicio: "2027-02-10", previsto: 4, usado: 5, restante: 0, falta: 0, aReservar: 0, noHorizonte: false }] }),
  ],
  etapas: [{ id: "et0", nome: "Infraestrutura" }, { id: "et1", nome: "Instalação dos aparelhos" }],
  osAbertas: [{ id: "os2", numero: "OS-1302", etapaId: "et1", data: "2027-02-10" }, { id: "os1", numero: "OS-1301", etapaId: "et0", data: "2027-01-04" }],
  estoque: true, compras: true, horizonte: 0, ...extra,
});
const URL_M = (h = 0) => `/api/projetos/p1/materiais?horizonte=${h}`;
async function abrirMateriais(permissoes: Permissoes = permissoesTotais(), corpo = MATERIAIS()) {
  respostas[`GET ${URL_M(0)}`] = { status: 200, corpo };
  respostas["GET /api/pedidos-compra?projetoId=p1"] = { status: 200, corpo: [] };
  await abrir(PROJETO(), permissoes, "materiais");
}
const linhaDe = (id: string) => $(`[data-material='${id}']`);
const celulas = (id: string) => [...linhaDe(id)!.querySelectorAll("td")].map((td) => texto(td));

describe("a aba Materiais", () => {
  it("só aparece quando a planilha de custo prevê material do catálogo", async () => {
    await abrir(PROJETO(), permissoesTotais(), "materiais", false);
    expect($("[data-aba='materiais']")).toBeNull();
    expect($("[data-materiais-obra]")).toBeNull();
    await abrirMateriais();
    expect(texto($("[data-aba='materiais']"))).toBe("Materiais");
    expect($("[data-materiais-obra]")).toBeTruthy();
  });

  it("a tabela: previsto, em estoque, reservado, solicitado, comprado, recebido, usado, saldo e falta; as etapas de cada material", async () => {
    await abrirMateriais();
    expect(celulas("tubo").slice(0, 10)).toEqual([
      "Tubo de cobre 1/4 (fictício) mInfraestrutura (04/01) 100 · Instalação dos aparelhos (10/02) 60", "160", "30", "0", "0", "0", "0", "0", "160", "130",
    ]);
    // O produto que não controla estoque não tem "em estoque"; o saldo negativo (usou mais) e a falta zerada
    expect(celulas("gas")[2]).toBe("—");
    expect($("[data-material='split'] [data-saldo-material]")!.className).toContain("text-atrasado-texto");
    expect(texto($("[data-material='split'] [data-falta-material]"))).toBe("—");
    expect($("[data-material='tubo'] [data-falta-material]")!.className).toContain("text-atencao-texto");
    // O celular tem os cartões
    expect(texto($("[data-material-cartao='tubo']"))).toContain("Falta 130 m");
    // Os pedidos da obra ficam embaixo (a seção de compras da casa)
    expect(pedidos.some((p) => p.url === "/api/pedidos-compra?projetoId=p1")).toBe(true);
  });

  it("o período pede ao servidor só o que falta nele; a etapa mostra o previsto e a falta dela", async () => {
    await abrirMateriais();
    respostas[`GET ${URL_M(2)}`] = { status: 200, corpo: MATERIAIS({ horizonte: 2 }) };
    await escolher($("[data-filtro-horizonte]"), "2");
    expect(pedidos.at(-1)!.url).toBe(URL_M(2));
    // Só os que faltam no período, com a falta do período: Tubo 70, Gás 4 (o Split some)
    expect($$("[data-material]").map((l) => l.getAttribute("data-material"))).toEqual(["tubo", "gas"]);
    expect(texto($("[data-material='tubo'] [data-falta-material]"))).toBe("70");
    await escolher($("[data-filtro-horizonte]"), "0");
    await escolher($("[data-filtro-etapa]"), "et1");
    expect($$("[data-material]").map((l) => l.getAttribute("data-material"))).toEqual(["tubo", "split"]);
    expect(celulas("tubo").slice(1, 10)).toEqual(["60", "30", "0", "0", "0", "0", "0", "60", "60"]);
  });

  it("Solicitar compra dos faltantes manda o período escolhido e recarrega; sem nada faltando, o botão fica desligado", async () => {
    await abrirMateriais();
    respostas["POST /api/projetos/p1/materiais/compra"] = { status: 201, corpo: { ok: true, acao: "criado", pedido: { id: "pc1", numero: "PCI-3" }, pedidos: [], itens: 2 } };
    respostas[`GET ${URL_M(4)}`] = { status: 200, corpo: MATERIAIS({ horizonte: 4 }) };
    await escolher($("[data-filtro-horizonte]"), "4");
    await clicar($("[data-comprar-faltantes]"));
    const post = pedidos.find((p) => p.metodo === "POST");
    expect([post!.url, post!.corpo]).toEqual(["/api/projetos/p1/materiais/compra", { horizonte: 4 }]);
    expect(texto(document.body)).toContain("Pedido PCI-3 solicitado.");
    expect(pedidos.filter((p) => p.url === URL_M(4)).length).toBe(2);
    await abrirMateriais(permissoesTotais(), MATERIAIS({ linhas: [LINHA({ falta: 0, faltaHorizonte: 0 })] }));
    expect(($("[data-comprar-faltantes]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("quem só visualiza não compra nem reserva; sem Compras ligado, não há o botão", async () => {
    await abrirMateriais(montarPermissoes({ projetos: ["visualizar"] }));
    expect($("[data-comprar-faltantes]")).toBeNull();
    expect($("[data-reservar]")).toBeNull();
    await abrirMateriais(permissoesTotais(), MATERIAIS({ compras: false }));
    expect($("[data-comprar-faltantes]")).toBeNull();
    expect($("[data-reservar='tubo']")).toBeTruthy();
    // O produto que não controla estoque não se reserva
    expect($("[data-reservar='gas']")).toBeNull();
  });

  it("reservar: a OS da etapa vem marcada, a quantidade sugerida; o erro do servidor cai no campo", async () => {
    await abrirMateriais(permissoesTotais(), MATERIAIS({ linhas: [LINHA({ reservado: 5 })] }));
    await clicar($("[data-reservar='tubo']"));
    // A primeira OS aberta de uma etapa do material (a lista vem na ordem do dia); sugere o que a etapa dela ainda usa, até o estoque: min(60, 30) = 30
    expect(($("[data-campo-os-reserva]") as HTMLSelectElement).value).toBe("os2");
    expect(($("[data-campo-quantidade-reserva]") as HTMLInputElement).value).toBe("30");
    // Trocar a OS traz o que a etapa dela ainda usa (Infraestrutura: 100, até o estoque)
    await escolher($("[data-campo-os-reserva]"), "os1");
    expect(($("[data-campo-quantidade-reserva]") as HTMLInputElement).value).toBe("30");
    await digitar($("[data-campo-quantidade-reserva]"), "12,5");
    respostas["POST /api/projetos/p1/materiais/reserva"] = { status: 409, corpo: { erro: "A OS já foi concluída ou cancelada.", campos: { ordemServicoId: "A OS já foi concluída ou cancelada." } } };
    await clicar($("[data-confirmar-reserva]"));
    const post = pedidos.find((p) => p.metodo === "POST");
    expect(post!.corpo).toEqual({ produtoId: "tubo", ordemServicoId: "os1", quantidade: "12,5" });
    const campo = $("[data-campo-os-reserva]")!;
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(texto(document.getElementById(campo.getAttribute("aria-describedby")!.split(" ")[0]))).toBe("A OS já foi concluída ou cancelada.");
    // Quantidade vazia: no campo, sem chamar o servidor
    await digitar($("[data-campo-quantidade-reserva]"), "");
    const antes = pedidos.length;
    await clicar($("[data-confirmar-reserva]"));
    expect(pedidos.length).toBe(antes);
    expect($("[data-campo-quantidade-reserva]")!.getAttribute("aria-invalid")).toBe("true");
    expect($("[data-abrir-separacao]")!.getAttribute("href")).toBe("/estoque/separacao/os1");
  });

  it("reservar por andar: cada OS sugere só o que a etapa dela usa, e a que já separou não vem marcada", async () => {
    const etapa = (id: string, aReservar: number) => ({ etapaId: id, nome: id, dataInicio: "2027-01-04", previsto: 4, usado: 0, restante: 4, falta: 0, aReservar, noHorizonte: true });
    const os = (n: number) => ({ id: `os${n}`, numero: `OS-130${n}`, etapaId: `and${n}`, data: `2027-01-0${n}` });
    await abrirMateriais(permissoesTotais(), MATERIAIS({
      linhas: [LINHA({ previsto: 12, emEstoque: 20, reservado: 4, saldo: 12, etapas: [etapa("and1", 0), etapa("and2", 4), etapa("and3", 4)] })], osAbertas: [os(1), os(2), os(3)],
    }));
    await clicar($("[data-reservar='tubo']"));
    const campo = () => ($("[data-campo-quantidade-reserva]") as HTMLInputElement).value;
    expect(($("[data-campo-os-reserva]") as HTMLSelectElement).value).toBe("os2");
    expect(campo()).toBe("4");
    await escolher($("[data-campo-os-reserva]"), "os1");
    expect(campo()).toBe("");
    // A quantidade digitada não muda ao trocar a OS
    await digitar($("[data-campo-quantidade-reserva]"), "2");
    await escolher($("[data-campo-os-reserva]"), "os3");
    expect(campo()).toBe("2");
  });

  it("reservado com sucesso: avisa e recarrega", async () => {
    await abrirMateriais();
    await clicar($("[data-reservar='tubo']"));
    respostas["POST /api/projetos/p1/materiais/reserva"] = { status: 200, corpo: { avisos: ["Tubo de cobre 1/4 (fictício): saldo ficou negativo."], os: { id: "os2", numero: "OS-1302" } } };
    await clicar($("[data-confirmar-reserva]"));
    expect(texto(document.body)).toContain("Reservado para a OS OS-1302.");
    expect(texto(document.body)).toContain("saldo ficou negativo");
    expect($("[data-reservar-material]")).toBeNull();
    expect(pedidos.filter((p) => p.url === URL_M(0)).length).toBe(2);
  });

  it("a etapa no item de material da planilha de custo (tabela)", async () => {
    respostas["GET /api/projetos/p1/planilhas/custo"] = { status: 200, corpo: { planilha: "CUSTO", capitulos: [{ id: "c1", codigo: "1", nome: "Rede", grupo: "MATERIAL", subtotal: 1200,
      itens: [{ id: "i1", codigo: null, descricao: "Tubo", unidade: "m", quantidade: 100, valorUnitario: 12, etapaId: "et1", origem: "CONTRATO", produtoId: "tubo", cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null }] }],
      total: 1200, valorFechado: 480000, diasPrazo: 80, versao: "v1", medido: null } };
    respostas["GET /api/projetos/p1/planilhas/custo/apoio"] = { status: 200, corpo: { funcoes: [], catalogo: [], podeVerOrigem: false } };
    const { Avisos } = await import("@/components/ui/avisos");
    const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
    await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null,
      createElement(ProjetoTela, { projeto: PROJETO(), opcoes: OPCOES, abaInicial: "custo", resultado: { receita: 480000, origemReceita: "VALOR_FECHADO", grupos: [], custo: 1200, lucro: 478800, margem: 99.8, temCusto: true } }), createElement(Avisos)) }));
    const sel = $("[data-cel='0-0-etapaId']") as HTMLSelectElement;
    expect(sel.value).toBe("et1");
    expect([...sel.options].map((o) => o.textContent)).toEqual(["—", "Infraestrutura", "Instalação dos aparelhos"]);
    expect(texto($("[data-etapa-cartao]"))).toBe("Instalação dos aparelhos");
  });
});

describe("a obra da nota de compra", () => {
  const ITENS: { id: string; numeroItem: number; descricao: string; quantidade: number; unidade: string; projetoId: string | null }[] = [
    { id: "n1", numeroItem: 1, descricao: "TUBO COBRE 1/4", quantidade: 50, unidade: "m", projetoId: null },
    { id: "n2", numeroItem: 2, descricao: "FRETE", quantidade: 1, unidade: "vb", projetoId: null },
  ];
  const OBRAS = [{ id: "p1", rotulo: "OBR-7 — Sede (fictícia)" }, { id: "p2", rotulo: "OBR-8 — Loja (fictícia)" }];
  async function nota(itens = ITENS, podeEditar = true) {
    const { Avisos } = await import("@/components/ui/avisos");
    const { ObraDaNota } = await import("@/components/projetos/obra-da-nota");
    await montar(createElement("div", null, createElement(ObraDaNota, { notaId: "nf1", itens, obras: OBRAS, podeEditar }), createElement(Avisos)));
  }

  it("a nota inteira: todos os itens vão para a obra escolhida", async () => {
    await nota();
    expect(($("[data-campo-obra-nota]") as HTMLSelectElement).value).toBe("");
    await escolher($("[data-campo-obra-nota]"), "p1");
    respostas["PUT /api/compras/notas/nf1/obra"] = { status: 200, corpo: { mudou: true } };
    await clicar($("[data-salvar-obra-nota]"));
    expect(pedidos.at(-1)!.corpo).toEqual({ itens: [{ id: "n1", projetoId: "p1" }, { id: "n2", projetoId: "p1" }] });
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("por item: cada item com a sua obra; a recusa do servidor cai no campo do item", async () => {
    await nota([{ ...ITENS[0], projetoId: "p1" }, ITENS[1]]);
    // Itens com obras diferentes abrem em "Por item"
    expect(($("[data-campo-obra-nota]") as HTMLSelectElement).value).toBe("__por_item__");
    const selects = $$("[data-obra-por-item] select") as HTMLSelectElement[];
    expect(selects.map((s) => s.value)).toEqual(["p1", ""]);
    await escolher(selects[1], "p2");
    respostas["PUT /api/compras/notas/nf1/obra"] = { status: 409, corpo: { erro: "O projeto está inativo. Reative para alterar.", campos: { "itens.1.projetoId": "O projeto está inativo. Reative para alterar." } } };
    await clicar($("[data-salvar-obra-nota]"));
    expect(pedidos.at(-1)!.corpo).toEqual({ itens: [{ id: "n1", projetoId: "p1" }, { id: "n2", projetoId: "p2" }] });
    expect(selects[1].getAttribute("aria-invalid")).toBe("true");
  });

  it("só leitura: a obra ligada; sem obra, nada aparece", async () => {
    await nota([{ ...ITENS[0], projetoId: "p2" }, ITENS[1]], false);
    expect(texto($("[data-obra-nota-leitura]"))).toBe("ObraOBR-8 — Loja (fictícia)");
    await nota(ITENS, false);
    expect($("[data-obra-nota-leitura]")).toBeNull();
  });
});
