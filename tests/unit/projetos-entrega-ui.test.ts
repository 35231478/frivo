// @vitest-environment happy-dom
/**
 * Projetos / obras (O-5, PR C) — a tela da entrega da obra em DOM real (React de verdade, fetch simulado): a aba Entrega
 * com as seções, o modal "Marcar como entregue" com as três opções, a justificativa no campo e a grade do cadastro em
 * lote (o corpo do pedido e o erro do servidor na linha). Dados fictícios.
 *   npx vitest run tests/unit/projetos-entrega-ui
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import type { ProjetoTela as Projeto, OpcoesProjeto } from "@/lib/projetos/servidor";
import type { EntregaTela } from "@/lib/projetos/entrega-server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1366 });
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/projetos/p1", useSearchParams: () => new URLSearchParams() }));

const AGORA = new Date("2027-03-15T15:00:00.000Z");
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
  equipes: [{ id: "eqNorte", nome: "Norte" }], tiposOs: [{ id: "toStart", nome: "Start-up" }],
};
const PROJETO = (extra: Partial<Projeto> = {}): Projeto => ({
  id: "p1", numero: "OBR-7", titulo: "Climatização do edifício-sede (fictício)", descricao: null, clienteId: "c1", unidadeId: "u1", responsavelId: "uA",
  clienteNome: "Condomínio Aurora (fictício)", unidadeNome: "Torre A", unidadeEndereco: "Rua Exemplo, 100 — Centro — Goiânia/GO", responsavelNome: "Gabriela (fictícia)",
  dataInicio: "2026-12-01", dataFim: "2027-03-30", dataInicioReal: "2026-12-01", dataEntrega: null, valorFechado: 480000, formaRecebimento: null, recebimentoObs: null, planoRecebimento: null,
  situacao: "EM_EXECUCAO", situacaoMotivo: null, situacaoEm: null, incluiSabado: false, incluiDomingo: false, avancoManual: null, avancoManualMotivo: null,
  avanco: 80, avancoEhManual: false, avancoCalculado: 80, ativo: true, criadoEm: "2026-11-20T12:00:00.000Z", aditivos: { total: 0, aprovados: 0, valor: 0, valorVigente: null, prazoOriginal: null },
  etapas: [], documentos: [], historico: [], ...extra,
});
const EQUIP = (id: string, extra: Partial<EntregaTela["equipamentos"][number]> = {}): EntregaTela["equipamentos"][number] => ({
  id, nome: `Split sala ${id} (fictício)`, fabricante: "Marca Polar (fictícia) HW-12", tipo: "Split (fictício)", marca: "Marca Polar (fictícia)", modelo: "HW-12", capacidade: "12.000 BTU/h", numeroSerie: `SN-${id}`, patrimonio: `TAG-${id}`, setor: "Bloco B",
  localizacao: "Sala 1", garantiaAte: null, startup: { estado: "SEM", texto: "Sem start-up", osNumero: null, data: null }, ...extra,
});
const ENTREGA = (extra: Partial<EntregaTela> = {}): EntregaTela => ({
  projeto: { id: "p1", numero: "OBR-7", situacao: "EM_EXECUCAO", ativo: true, unidadeId: "u1", unidadeNome: "Torre A", garantiaMeses: 12, dataEntrega: null, garantiaAte: null },
  equipamentos: [EQUIP("e1", { startup: { estado: "CONCLUIDO", texto: "Concluído em 10/03/2027 (OS-31)", osNumero: "OS-31", data: "2027-03-10" } }), EQUIP("e2")],
  doCampo: [{ ...EQUIP("eqCampo"), osNumero: "OS-12" }].map(({ startup: _s, ...e }) => e),
  linhasContrato: [{ id: "i1", descricao: "Split hi-wall 12.000 BTU/h (fictício)", unidade: "un", quantidade: 2 }],
  pendencias: [
    { id: "pd1", descricao: "Rejunte da casa de máquinas", responsavelId: "uA", responsavelNome: "Gabriela (fictícia)", prazo: "2027-03-10", situacao: "ABERTA", justificativa: null, resolvidaPorNome: null, resolvidaEm: null, criadoPorNome: "Gabriela (fictícia)", criadoEm: "2027-03-01T12:00:00.000Z", vencida: true },
    { id: "pd2", descricao: "Pintura do shaft", responsavelId: null, responsavelNome: null, prazo: null, situacao: "JUSTIFICADA", justificativa: "Pintura a cargo do cliente (fictício).", resolvidaPorNome: "Gabriela (fictícia)", resolvidaEm: "2027-03-02T12:00:00.000Z", criadoPorNome: "Gabriela (fictícia)", criadoEm: "2027-03-01T12:00:00.000Z", vencida: false },
  ],
  termo: null,
  tiposEquipamento: [{ id: "t1", nome: "Split (fictício)" }, { id: "t2", nome: "Cassete (fictício)" }],
  osAbertas: { total: 0, lista: [] }, ...extra,
});
const URL_E = "/api/projetos/p1/entrega";

async function abrir(projeto: Projeto = PROJETO(), permissoes: Permissoes = permissoesTotais(), abaInicial?: string) {
  const { Avisos } = await import("@/components/ui/avisos");
  const [{ ProjetoTela }, { PermissoesProvider }] = await Promise.all([import("@/components/projetos/projeto-tela"), import("@/components/providers/permissoes-provider")]);
  await montar(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement("div", null, createElement(ProjetoTela, { projeto, opcoes: OPCOES, abaInicial }), createElement(Avisos)) }));
}

describe("a aba Entrega", () => {
  it("as seções: os equipamentos da obra, o start-up, as pendências (a vencida marcada) e o termo com a garantia", async () => {
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
    await abrir(PROJETO(), permissoesTotais(), "entrega");
    expect(texto($("[data-aba='entrega']"))).toBe("Entrega");
    expect($("[data-aba='entrega']")!.getAttribute("aria-current")).toBe("page");
    expect(texto($("[data-bloco-equipamentos-obra] h2"))).toBe("Equipamentos da obra");
    expect($$("[data-tabela-equipamentos-obra] [data-equipamento-obra]")).toHaveLength(2);
    expect($$("[data-startup-equipamento]").map((l) => texto(l.querySelector("[data-startup]")))).toEqual(["Concluído em 10/03/2027 (OS-31)", "Sem start-up"]);
    expect($("[data-pendencia='pd1']")!.getAttribute("data-vencida")).toBe("true");
    expect(texto($("[data-pendencia='pd1']"))).toContain("Vencida");
    expect(texto($("[data-pendencia='pd2'] [data-justificativa]"))).toBe("Justificativa: Pintura a cargo do cliente (fictício).");
    expect(texto($("[data-pendencias-abertas]"))).toBe("1 aberta");
    expect(texto($("[data-garantia-obra]"))).toContain("Garantia da obra: 12 meses a partir da entrega");
    expect(texto($("[data-situacao-termo]"))).toBe("Termo ainda não enviado.");
    expect($("[data-ver-termo]")!.getAttribute("href")).toBe("/api/projetos/p1/entrega/termo/pdf");
    // As etiquetas dos equipamentos desta obra, com a volta para a aba Entrega
    expect($("[data-imprimir-etiquetas-obra]")!.getAttribute("href")).toBe("/qrcodes/imprimir?obra=p1&de=%2Fprojetos%2Fp1%3Faba%3Dentrega");
    for (const s of ["[data-cadastrar-equipamentos]", "[data-gerar-startup]", "[data-nova-pendencia]", "[data-enviar-termo]", "[data-anexar-termo]"]) expect($(s), s).toBeTruthy();
  });

  it("sem a permissão, o botão some: só ver; sem criar equipamento; sem criar OS", async () => {
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar"] }), "entrega");
    expect($("[data-bloco-pendencias-obra]")).toBeTruthy();
    for (const s of ["[data-imprimir-etiquetas-obra]", "[data-cadastrar-equipamentos]", "[data-gerar-startup]", "[data-nova-pendencia]", "[data-resolver='pd1']", "[data-enviar-termo]", "[data-editar-garantia]"]) expect($(s), s).toBeNull();
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar", "editar"] }), "entrega");
    expect($("[data-nova-pendencia]")).toBeTruthy();
    expect($("[data-cadastrar-equipamentos]")).toBeNull();
    expect($("[data-gerar-startup]")).toBeNull();
    await abrir(PROJETO(), montarPermissoes({ projetos: ["visualizar", "editar"], equipamentos: ["criar"], ordens: ["criar"] }), "entrega");
    expect($("[data-cadastrar-equipamentos]")).toBeTruthy();
    expect($("[data-gerar-startup]")).toBeTruthy();
  });

  it("justificar sem o texto: o erro no campo, nada vai ao servidor; com o texto, a ação e a lista relida", async () => {
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
    await abrir(PROJETO(), permissoesTotais(), "entrega");
    await clicar($("[data-justificar='pd1']"));
    await clicar($("[data-salvar-justificativa]"));
    const campo = $("[data-campo-justificativa]")!;
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-modal-justificar]"))).toContain("Informe a justificativa.");
    expect(pedidos.filter((p) => p.metodo === "POST")).toHaveLength(0);
    await digitar(campo, "Fica com a construtora (fictícia).");
    const antes = pedidos.filter((p) => p.url === URL_E).length;
    await clicar($("[data-salvar-justificativa]"));
    expect(pedidos.filter((p) => p.metodo === "POST")).toEqual([{ url: "/api/projetos/p1/entrega/pendencias/pd1", metodo: "POST", corpo: { acao: "JUSTIFICAR", justificativa: "Fica com a construtora (fictícia)." } }]);
    expect($("[data-modal-justificar]")).toBeNull();
    expect(pedidos.filter((p) => p.url === URL_E).length).toBe(antes + 1);
  });

  it("a grade em lote: o do campo marcado, a linha do contrato vira duas, repetir para baixo; o corpo do pedido; o erro do servidor na linha", async () => {
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
    await abrir(PROJETO(), permissoesTotais(), "entrega");
    await clicar($("[data-cadastrar-equipamentos]"));
    expect(($("[data-vincular='eqCampo']") as HTMLInputElement).checked).toBe(true);
    await escolher($("[data-linha-contrato]"), "i1");
    await clicar($("[data-adicionar-linha-contrato]"));
    const linhas = () => $$("[data-linha-lote]");
    expect(linhas()).toHaveLength(2);
    expect(linhas().map((l) => texto(l.querySelector("[data-descricao-item]")))).toEqual(["Split hi-wall 12.000 BTU/h (fictício)", "Split hi-wall 12.000 BTU/h (fictício)"]);
    const campo = (i: number, c: string) => linhas()[i].querySelector(`[data-campo-linha='${c}']`);
    await escolher(campo(0, "tipoEquipamentoId"), "t1");
    await digitar(campo(0, "marca"), "Marca Polar (fictícia)");
    await digitar(campo(0, "modelo"), "HW-12");
    await digitar(campo(0, "numeroSerie"), "SN-1");
    await clicar(linhas()[0].querySelector("[data-repetir='0']"));
    expect((campo(1, "marca") as HTMLInputElement).value).toBe("Marca Polar (fictícia)");
    expect((campo(1, "numeroSerie") as HTMLInputElement).value).toBe("");
    expect(linhas()[1].querySelector("[data-repetir]")).toBeNull(); // nada do mesmo item abaixo
    await digitar(campo(1, "numeroSerie"), "SN-CAMPO");
    respostas["POST /api/projetos/p1/entrega/equipamentos"] = { status: 400, corpo: { erro: "Já existe um equipamento com este número de série neste cliente.", campos: { "linha:1.numeroSerie": "Já existe um equipamento com este número de série neste cliente." } } };
    await clicar($("[data-salvar-lote]"));
    const post = pedidos.filter((p) => p.metodo === "POST");
    const l = { itemId: "i1", tipoEquipamentoId: "t1", marca: "Marca Polar (fictícia)", modelo: "HW-12", capacidade: "", patrimonio: "", setor: "", localizacao: "" };
    expect(post).toEqual([{ url: "/api/projetos/p1/entrega/equipamentos", metodo: "POST", corpo: { vincular: ["eqCampo"], linhas: [{ ...l, numeroSerie: "SN-1" }, { ...l, numeroSerie: "SN-CAMPO" }] } }]);
    expect(campo(1, "numeroSerie")!.getAttribute("aria-invalid")).toBe("true");
    expect(campo(0, "numeroSerie")!.getAttribute("aria-invalid")).not.toBe("true");
    expect(texto(linhas()[1])).toContain("Já existe um equipamento com este número de série neste cliente.");
    // A obra sem local: o erro no campo do local
    respostas["POST /api/projetos/p1/entrega/equipamentos"] = { status: 400, corpo: { erro: "Defina o local da obra.", campos: { unidadeId: "Defina o local da obra." } } };
    await clicar($("[data-salvar-lote]"));
    expect($("[data-local-obra]")!.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("o modal da entrega (Marcar como entregue)", () => {
  it("a garantia e as três opções; entregar sem termo manda os meses; a recusa das pendências na faixa", async () => {
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
    await abrir();
    await clicar($("[data-acao-principal='ENTREGUE']"));
    expect($("[data-modal-entrega]")).toBeTruthy();
    expect($("[data-mudar-situacao]")).toBeNull();
    expect(($("[data-campo-garantia-entrega]") as HTMLInputElement).value).toBe("12");
    expect($$("[data-opcao-entrega]").map((b) => texto(b))).toEqual(["Enviar o termo para assinatura", "Anexar o termo assinado", "Entregar sem termo"]);
    await clicar($("[data-opcao-entrega='SEM_TERMO']"));
    respostas["POST /api/projetos/p1/entrega/entregar"] = { status: 409, corpo: { erro: "Resolva ou justifique a pendência aberta." } };
    await clicar($("[data-confirmar-entrega]"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => [p.url, p.corpo])).toEqual([["/api/projetos/p1/entrega/entregar", { garantiaMeses: 12 }]]);
    expect(texto($("[data-modal-entrega]"))).toContain("Resolva ou justifique a pendência aberta.");
    expect(navegacao.refresh).not.toHaveBeenCalled();
    // Os meses inválidos: no campo, sem pedir nada
    await digitar($("[data-campo-garantia-entrega]"), "999");
    await clicar($("[data-confirmar-entrega]"));
    expect($("[data-campo-garantia-entrega]")!.getAttribute("aria-invalid")).toBe("true");
    expect(pedidos.filter((p) => p.metodo === "POST")).toHaveLength(1);
    await digitar($("[data-campo-garantia-entrega]"), "");
    respostas["POST /api/projetos/p1/entrega/entregar"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-confirmar-entrega]"));
    expect(pedidos.filter((p) => p.metodo === "POST").at(-1)!.corpo).toEqual({ garantiaMeses: null });
    expect($("[data-modal-entrega]")).toBeNull();
    expect(navegacao.refresh).toHaveBeenCalled();
  });

  it("o aparelho cadastrado em campo e fora da obra: a janela avisa e liga; depois de entregar, a aba mostra a garantia sem recarregar", async () => {
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
    respostas[`POST ${URL_E}/equipamentos`] = { status: 201, corpo: { criados: 0, vinculados: 1 } };
    await abrir(PROJETO(), permissoesTotais(), "entrega");
    await clicar($("[data-acao-principal='ENTREGUE']"));
    expect(texto($("[data-aviso-do-campo] p"))).toBe("1 equipamento cadastrado em campo fora da obra: fica sem a garantia.");
    await clicar($("[data-ligar-do-campo]"));
    expect(pedidos.find((p) => p.metodo === "POST")).toMatchObject({ url: `${URL_E}/equipamentos`, corpo: { vincular: ["eqCampo"], linhas: [] } });
    expect($("[data-aviso-do-campo]")).toBeNull();
    // A obra passou a Entregue pelo cabeçalho: a aba relê
    const antes = pedidos.filter((p) => p.metodo === "GET" && p.url === URL_E).length;
    const { ProjetoEntrega } = await import("@/components/projetos/projeto-entrega");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const aba = (situacao: Projeto["situacao"]) => createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ProjetoEntrega, { projeto: PROJETO({ situacao }), opcoes: OPCOES, podeEditar: true }) });
    await montar(aba("EM_EXECUCAO"));
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA({ projeto: { ...ENTREGA().projeto, situacao: "ENTREGUE", dataEntrega: "2027-03-15", garantiaAte: "2028-03-15" } }) };
    await act(async () => { root.render(aba("ENTREGUE")); });
    await esperar();
    expect(pedidos.filter((p) => p.metodo === "GET" && p.url === URL_E).length).toBe(antes + 2);
    expect(texto($("[data-garantia-obra]"))).toContain("15/03/2028");
  });

  it("enviar o termo: os canais, com os meses; anexar: quem assinou e o arquivo no campo", async () => {
    respostas[`GET ${URL_E}`] = { status: 200, corpo: ENTREGA() };
    await abrir();
    await clicar($("[data-acao-principal='ENTREGUE']"));
    await clicar($("[data-opcao-entrega='ENVIAR']"));
    expect($$("[data-canal-termo]").map((b) => b.getAttribute("data-canal-termo"))).toEqual(["WHATSAPP", "EMAIL", "LINK"]);
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => {}) } });
    respostas["POST /api/projetos/p1/entrega/termo/enviar"] = { status: 200, corpo: { publicUrl: "http://x/obra/termo/t" } };
    await digitar($("[data-campo-garantia-entrega]"), "24");
    await clicar($("[data-canal-termo='LINK']"));
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => [p.url, p.corpo])).toEqual([["/api/projetos/p1/entrega/termo/enviar", { canal: "LINK", garantiaMeses: 24 }]]);
    expect($("[data-modal-entrega]")).toBeNull();
    await clicar($("[data-acao-principal='ENTREGUE']"));
    await clicar($("[data-opcao-entrega='ANEXAR']"));
    await clicar($("[data-confirmar-anexar]"));
    expect($("[data-campo-signatario]")!.getAttribute("aria-invalid")).toBe("true");
    expect(texto($("[data-modal-entrega]"))).toContain("Informe quem assinou o termo.");
    expect(pedidos.filter((p) => p.url.endsWith("/anexar"))).toHaveLength(0);
  });

  it("com OS aberta: avisa e mostra quais, sem travar a entrega; sem nenhuma, sem aviso", async () => {
    const os = (n: number, extra = {}) => ({ id: `o${n}`, numero: `OS-${n}`, status: "AGENDADA", dia: "2027-02-20", ...extra });
    respostas[`GET ${URL_E}`] = { status: 200, corpo: { ...ENTREGA(), osAbertas: { total: 7, lista: [os(1), os(2, { status: "ABERTA", dia: null }), os(3), os(4), os(5), os(6), os(7)] } } };
    await abrir();
    await clicar($("[data-acao-principal='ENTREGUE']"));
    const aviso = $("[data-aviso-os-abertas='7']");
    expect(texto(aviso)).toContain("7 OS da obra em aberto.");
    expect($$("[data-os-aberta]").map((l) => texto(l))).toEqual(["OS-1 · Agendada · 20/02/2027", "OS-2 · Aberta", "OS-3 · Agendada · 20/02/2027", "OS-4 · Agendada · 20/02/2027", "OS-5 · Agendada · 20/02/2027"]);
    expect(texto(aviso)).toContain("E mais 2.");
    expect(aviso!.querySelector("a")!.getAttribute("href")).toBe("/ordens/o1");
    await clicar($("[data-opcao-entrega='SEM_TERMO']"));
    respostas["POST /api/projetos/p1/entrega/entregar"] = { status: 200, corpo: { ok: true } };
    await clicar($("[data-confirmar-entrega]"));
    expect($("[data-modal-entrega]")).toBeNull();
    respostas[`GET ${URL_E}`] = { status: 200, corpo: { ...ENTREGA(), osAbertas: { total: 0, lista: [] } } };
    await clicar($("[data-acao-principal='ENTREGUE']"));
    expect($("[data-aviso-os-abertas]")).toBeNull();
  });

  it("as outras situações seguem com a mudança de situação de sempre", async () => {
    await abrir(PROJETO({ situacao: "APROVADO" }));
    await clicar($("[data-acao-principal='EM_EXECUCAO']"));
    expect($("[data-mudar-situacao='EM_EXECUCAO']")).toBeTruthy();
    expect($("[data-modal-entrega]")).toBeNull();
  });
});
