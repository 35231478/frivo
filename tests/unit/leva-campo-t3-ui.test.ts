// @vitest-environment happy-dom
/**
 * Leva teste de campo 05/12 — T3 EQUIPAMENTO, a tela do app num DOM de verdade, com o banco do aparelho de verdade
 * (IndexedDB via fake-indexeddb) e o motor de sincronização real:
 *  - (7) a marca na lista da OS e no topo do equipamento; o nome abre a ficha em leitura (sem sinal também).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import type { ConfigApp } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const imagem = vi.hoisted(() => ({
  reduzir: vi.fn(async (f: File, _lado: number, _q: number) => ({ imagem: { dataUrl: `data:image/jpeg;base64,/9j/${f.name}`, largura: 10, altura: 10, bytes: 9 }, qualidade: {} })),
}));
vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  FOTO_ETIQUETA: { ladoMax: 1600, qualidade: 0.82 },
  reduzirImagem: imagem.reduzir,
  aplicarMarcaDagua: vi.fn(async (d: string) => d),
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
// A câmera do leitor não existe no teste: um botão "lê" o valor que o teste escolher; o "extra" do leitor fica à mão
const qr = vi.hoisted(() => ({ valor: "" }));
vi.mock("@/components/os/scanner-qr", async () => {
  const { createElement: h, Fragment } = await import("react");
  return {
    ScannerQR: ({ onLer, extra, titulo }: { onLer: (v: string) => void; extra?: unknown; titulo?: string }) =>
      h("div", { "data-scanner-falso-caixa": "", "data-titulo": titulo ?? "" }, h("button", { type: "button", "data-scanner-falso": "", onClick: () => onLer(qr.valor) }, "ler"), h(Fragment, null, extra as never)),
  };
});

// A foto da etiqueta pode ter um QR e códigos de barras: o teste escolhe o que a leitura no aparelho acha nela
const fotoQr = vi.hoisted(() => ({ valor: null as string | null, barras: [] as string[] }));
vi.mock("@/lib/qr/leitor", async (orig) => ({
  ...(await orig<typeof import("@/lib/qr/leitor")>()),
  lerQrDaFoto: vi.fn(async () => fotoQr.valor),
  lerCodigosDaFoto: vi.fn(async () => ({ qr: fotoQr.valor, barras: fotoQr.barras })),
}));

/* ───────── dados ───────── */
const item = (id: string, texto: string) => ({ id, texto, pedirFoto: false, pedirObservacao: false, ativo: true, ordem: 1, tipoResposta: "OK_ATENCAO_NA" as const, unidade: null });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string, extra: Record<string, unknown> = {}) => ({
  id, titulo, descricao: titulo, fabricante: "Daikin FTXS", tag: null, numeroSerie: null, local: "Sala 1", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" },
  marca: "Daikin", modelo: "FTXS", capacidade: "12000 BTU/h", setor: null, ambiente: "Sala 1", ...extra,
});
const CADASTRO = {
  unidadeId: "un1",
  tipos: [{ valor: "AR_CONDICIONADO_SPLIT", nome: "Split Hi-Wall", tipoEquipamentoId: "te1" }, { valor: "CONDENSADORA", nome: "Condensadora", tipoEquipamentoId: "teCond" }],
  setores: [], ambientes: [],
};
let ajustar: (r: any) => any = (r) => r;
function retrato(atividadeId = "aA"): RetratoAtividade {
  return ajustar({
    cartao: {
      atividadeId, osId: "os1", osNumero: "OS-0001", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: null, hora: "08:30", duracaoMin: 60,
      cliente: "Hospital Santa Luzia", telefone: null, unidade: "Matriz", endereco: "Av. Paulista, 1000, São Paulo/SP", rota: null, descricao: "Preventiva mensal", equipamentos: 1, atendidos: 0, adicionais: 0,
    },
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "os1", numero: "OS-0001", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [],
      equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, equipamento: info("eqA", "Split Sala 1", { numeroSerie: "SER-A", tag: "AC-01", garantiaAte: null }), itens: [item("i1", "Limpeza dos filtros")], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false }],
      conclusao: { ok: false, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null },
    },
    equipamentosUnidade: [
      { ...info("eqA", "Split Sala 1", { numeroSerie: "SER-A", tag: "AC-01" }), tipoEquipamentoId: "te1", qr: { tokenPublico: "tok-eqA", codigo: "QR-1" } },
      { ...info("eqN", "Split do auditório", { numeroSerie: "SERIE-DA-UNIDADE-7", local: "Auditório", ambiente: "Auditório", setor: "Bloco B", marca: "LG", modelo: "S4", capacidade: "18000 BTU/h" }), tipoEquipamentoId: "te1", qr: { tokenPublico: "tok-eqN", codigo: "QR-77" } },
    ],
    checklistsPorTipo: { te1: [item("i1", "Limpeza dos filtros")] },
    cadastro: CADASTRO,
    geradoEm: new Date().toISOString(),
  }) as RetratoAtividade;
}

/* ───────── servidor simulado + aparelho ───────── */
let online = true;
let enviadas: any[] = [];
let pedidos: { url: string; metodo: string; corpo: any }[] = [];
let respostaSerie: unknown = { doCliente: [], outrosClientes: 0 };
let respostaEtiqueta: { status: number; corpo: unknown } = { status: 200, corpo: { legivel: true, campos: {} } };
let respostaSync: (o: any) => { ok: boolean; status: number; dados?: unknown; erro?: string } = (o) => ({ ok: true, status: 200, dados: {} });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  const metodo = String(init?.method ?? "GET");
  pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
  if (url.includes("/serie?")) return json(respostaSerie);
  if (url.endsWith("/etiqueta")) return json(respostaEtiqueta.corpo, respostaEtiqueta.status);
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    enviadas.push(...operacoes);
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ...respostaSync(o) })) });
  }
  return json({}, 404);
});

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;

beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/tecnico/cadastro-equipamento")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; pedidos = []; ajustar = (r) => r; qr.valor = ""; fotoQr.valor = null; fotoQr.barras = []; fetchFalso.mockClear(); imagem.reduzir.mockClear();
  respostaSerie = { doCliente: [], outrosClientes: 0 }; respostaEtiqueta = { status: 200, corpo: { legivel: true, campos: {} } };
  respostaSync = () => ({ ok: true, status: 200, dados: {} });
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online });
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima Total", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 120; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
// app-06 (19/12): as opções de incluir equipamento ficam na folha do "+ Adicionar equipamento"
const opcaoAdicionar = async (sel: string) => { await clicar(document.querySelector("[data-adicionar-equipamento]")); await clicar(document.querySelector(`[data-folha-adicionar] ${sel}`)); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar(2);
}
/** O app pede marca e modelo do equipamento para cadastrar */
const marcaEModelo = async () => { await digitar($("[data-marca]"), "Marca Fictícia"); await digitar($("[data-modelo]"), "MF-1"); };
async function fotografar(input: Element | null, nome: string) {
  expect(input).toBeTruthy();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], nome, { type: "image/jpeg", lastModified: Date.now() })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
/** O que o técnico gravou: ainda na fila do aparelho, ou já recebido pelo servidor */
async function gravadas(tipo: string): Promise<any[]> {
  const vistas = new Set<string>();
  return [...(await banco.fila()), ...enviadas].filter((o: any) => o.tipo === tipo && !vistas.has(o.id) && vistas.add(o.id));
}

async function abrirOs(equipamentoId?: string, config?: ConfigApp) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, motorPronto: motor, ...(config && { config }), children: createElement(VistaOs, { atividadeId: "aA", equipamentoId }) })); });
  await esperarAte(() => !!$("[data-vista]"), "OS carregada");
  await esperar();
}

/* ═════════════════════════ (7) marca e ficha ═════════════════════════ */
describe("(7) a marca na lista e no equipamento; o nome abre a ficha em leitura", () => {
  it("na lista da OS, a marca entra na 2ª linha (A18: a sala em cima, em letra grande; embaixo o tipo, a marca e a TAG)", async () => {
    await abrirOs();
    expect(texto($('[data-equip-linha="eqA"] [data-sala-equip]'))).toBe("Sala 1");
    expect(texto($('[data-equip-linha="eqA"] [data-marca-equip]'))).toBe("Daikin");
    // Item 17: a linha curta — o tipo curto, a marca e o QR da etiqueta (com QR, a TAG fica na ficha e na pesquisa)
    expect(texto($('[data-equip-linha="eqA"] [data-ident-equip]'))).toBe("Split 12.000 · Daikin · QR-1");
    // Com o estado à direita (T1), não cabe tudo a 390 px: a linha quebra em vez de cortar com reticências
    expect($('[data-equip-linha="eqA"] [data-ident-equip]')!.className).toContain("break-words");
    expect($('[data-equip-linha="eqA"] [data-ident-equip]')!.className).not.toMatch(/truncate|line-clamp/);
  });

  it("retrato antigo (sem a marca separada): a linha não inventa nada", async () => {
    ajustar = (r) => ({ ...r, execucao: { ...r.execucao, equipamentos: r.execucao.equipamentos.map((q: any) => ({ ...q, equipamento: { ...q.equipamento, marca: undefined } })) } });
    await abrirOs();
    expect($('[data-equip-linha="eqA"] [data-marca-equip]')).toBeNull();
  });

  it("no topo do equipamento, a marca; tocar no nome abre a ficha em leitura, sem sinal também", async () => {
    await abrirOs("eqA");
    expect(texto($("[data-topo-equipamento] [data-marca-equip]"))).toBe("Daikin");
    online = false;
    await clicar($("[data-abrir-ficha]"));
    const ficha = $('[data-ficha-leitura="eqA"]')!;
    expect(ficha).toBeTruthy();
    const linhas = [...ficha.querySelectorAll("[data-ficha-linha]")].map((l) => [l.getAttribute("data-ficha-linha"), texto(l.querySelector("dd"))]);
    expect(linhas).toEqual([["tipo", "Split"], ["marca", "Daikin"], ["modelo", "FTXS"], ["capacidade", "12.000 BTU/h"], ["serie", "SER-A"], ["tag", "AC-01"], ["qr", "QR-1"], ["ambiente", "Sala 1"], ["unidade", "Matriz"]]);
    expect(ficha.querySelectorAll("input, select, textarea")).toHaveLength(0); // só leitura
    expect(pedidos.filter((p) => p.metodo !== "GET")).toEqual([]);
  });
});

/* ═════════════════════════ Equipamentos da unidade (vincular) ═════════════════════════ */
describe("'Equipamentos da unidade': a sala no título, agrupada por setor, com 'Selecionar todos'", () => {
  const UNIDADE = (r: any) => ({
    ...r,
    equipamentosUnidade: [
      ...r.equipamentosUnidade,
      { ...info("eq10", "Split 10", { setor: "Bloco A", ambiente: "Sala 10", marca: "Gree", tag: "AC-10", capacidade: "9000", tipo: { id: "te1", nome: "Split" } }), tipoEquipamentoId: "te1", qr: null },
      { ...info("eq2", "Split 2", { setor: "Bloco A", ambiente: "Sala 2", marca: "LG", tag: null, capacidade: null, tipo: { id: "te1", nome: "Split" } }), tipoEquipamentoId: "te1", qr: null },
      { ...info("eqS", "Split sem setor", { setor: null, ambiente: "Copa", marca: "Midea", tag: "AC-99" }), tipoEquipamentoId: "te1", qr: null },
    ],
  });

  it("item 17: o mesmo cartão da lista da OS — título = sala; linha curta = tipo curto, marca e TAG; grupos por bloco ('Sem bloco' no fim), sala em ordem natural", async () => {
    ajustar = UNIDADE;
    await abrirOs();
    await opcaoAdicionar("[data-abrir-lista-unidade]");
    expect($$("[data-lista-unidade] [data-grupo-bloco]").map((g) => g.getAttribute("data-grupo-bloco"))).toEqual(["Bloco A", "Bloco B", ""]);
    expect($$('[data-lista-unidade] [data-grupo-bloco="Bloco A"] [data-sala-equip]').map((t) => texto(t))).toEqual(["Sala 2", "Sala 10"]);
    expect(texto($('[data-item-unidade="eq10"] [data-ident-equip]'))).toBe("Split 9.000 · Gree · TAG AC-10");
    expect(texto($('[data-item-unidade="eqN"] [data-sala-equip]'))).toBe("Auditório");
    // com QR na etiqueta, o QR (é o que separa duas salas de mesmo nome)
    expect(texto($('[data-item-unidade="eqN"] [data-ident-equip]'))).toBe("Split 18.000 · LG · QR-77");
    // no modal, o cabeçalho do grupo fica preso no topo do próprio modal; sem andamento, só o nome do bloco
    expect(texto($('[data-lista-unidade] [data-grupo-bloco=""] [data-rotulo-bloco]'))).toBe("Sem setor"); // g2-12
    expect($('[data-lista-unidade] [data-grupo-bloco=""] [data-rotulo-bloco]')!.className).toContain("top-0");
  });

  it("'Selecionar todos' marca os que a busca mostra e vincula todos de uma vez; tocar de novo desmarca", async () => {
    ajustar = UNIDADE;
    await abrirOs();
    await opcaoAdicionar("[data-abrir-lista-unidade]");
    const todos = $("[data-selecionar-todos] input")!;
    await clicar(todos);
    expect($$("[data-lista-unidade] [data-item-unidade] input:checked")).toHaveLength(4);
    await clicar(todos);
    expect($$("[data-lista-unidade] [data-item-unidade] input:checked")).toHaveLength(0);
    // com busca: só os visíveis
    await digitar($('[data-lista-unidade] input[aria-label="Pesquisar equipamento"]'), "bloco a");
    await clicar($("[data-selecionar-todos] input"));
    const botaoVincular = $$("[data-lista-unidade] button").find((b) => /^Vincular/.test(texto(b)))!;
    expect(texto(botaoVincular)).toBe("Vincular 2");
    await clicar(botaoVincular);
    const [v] = await gravadas("vincular");
    expect([...v.equipamentoIds].sort()).toEqual(["eq10", "eq2"]);
  });

  it("'Cadastrar novo equipamento' é um botão secundário comum, sem borda tracejada", async () => {
    await abrirOs();
    await opcaoAdicionar("[data-abrir-lista-unidade]");
    const b = $("[data-lista-unidade] [data-cadastrar-equipamento]")!;
    expect(texto(b)).toBe("Cadastrar equipamento novo"); // app-06: o mesmo nome da opção da folha
    expect(b.className).not.toMatch(/dashed/);
    expect(b.className).toMatch(/border-surface-border/);
  });
});

/* ═════════════════════════ (11) o leitor único ═════════════════════════ */
describe("(11) 'Ler etiqueta ou QR': QR da Frivo, código de barras/nº de série, foto da etiqueta — nada trava", () => {
  const abrirLeitor = async () => { await abrirOs(); await opcaoAdicionar("[data-ler-etiqueta]"); };
  const ler = async (valor: string) => { qr.valor = valor; await clicar($("[data-scanner-falso]")); await esperar(); };
  const naUrl = () => new URLSearchParams(window.location.search);

  it("app-06: a opção 'Escanear etiqueta' da folha abre o leitor 'Ler etiqueta ou QR', que oferece fotografar a etiqueta", async () => {
    await abrirOs();
    expect(texto($("[data-incluir-equipamento]"))).not.toContain("Ler QR Code");
    await clicar($("[data-adicionar-equipamento]"));
    expect(texto($("[data-folha-adicionar] [data-ler-etiqueta]"))).toContain("Escanear etiqueta");
    await clicar($("[data-folha-adicionar] [data-ler-etiqueta]"));
    expect($("[data-scanner-falso-caixa]")!.getAttribute("data-titulo")).toBe("Ler etiqueta ou QR");
    expect(texto($("[data-leitor-fotografar]"))).toBe("Fotografar a etiqueta");
    expect($("[data-leitor-fotografar]")!.className).not.toMatch(/dashed/);
    // P-06: a foto da etiqueta segue 'Foto somente pela câmera' (desligada, padrão de fábrica: a galeria vale)
    expect($("[data-leitor-foto-input]")!.getAttribute("capture")).toBeNull();
  });

  it("P-06: com 'Foto somente pela câmera', a etiqueta é só pela câmera; o arquivo antigo é recusado e nada é lido", async () => {
    const { CONFIG_APP_PADRAO } = await import("@/lib/tecnico/config-app");
    await abrirOs(undefined, { ...CONFIG_APP_PADRAO, fotoSomenteCamera: true });
    await opcaoAdicionar("[data-ler-etiqueta]");
    const input = $("[data-leitor-foto-input]")!;
    expect(input.getAttribute("capture")).toBe("environment");
    expect(input.getAttribute("data-somente-camera")).toBe("true");
    await act(async () => {
      Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "velha.jpg", { type: "image/jpeg", lastModified: Date.now() - 3 * 3_600_000 })] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperar();
    expect($("[data-leitor-lendo]")).toBeNull();
    expect($("[data-leitor-fotografar]")).toBeTruthy(); // continua no leitor
  });

  it("QR de equipamento do cliente fora da OS: oferece 'Vincular a esta OS' (nada é gravado antes do toque) e vincula pelo QR", async () => {
    await abrirLeitor();
    await ler("tok-eqN");
    expect($('[data-leitor-resultado="daUnidade"]')).toBeTruthy();
    expect(texto($('[data-leitor-resultado="daUnidade"] [data-titulo-unidade]'))).toBe("Auditório");
    expect(await gravadas("scan")).toEqual([]);
    await clicar($("[data-leitor-vincular]"));
    const [s] = await gravadas("scan");
    expect(s).toMatchObject({ atividadeId: "aA", valor: "tok-eqN" });
  });

  it("QR de equipamento que já está na OS: abre o equipamento, sem gravar nada", async () => {
    await abrirLeitor();
    await ler("tok-eqA");
    await esperarAte(() => naUrl().get("e") === "eqA", "abriu o equipamento");
    expect(await gravadas("scan")).toEqual([]);
    expect(await gravadas("vincular")).toEqual([]);
  });

  it("nº de série (código de barras) de equipamento da unidade: oferece vincular e vincula pela lista", async () => {
    await abrirLeitor();
    await ler("serie-da-unidade-7");
    expect($('[data-leitor-resultado="daUnidade"]')).toBeTruthy();
    await clicar($("[data-leitor-vincular]"));
    const [v] = await gravadas("vincular");
    expect(v.equipamentoIds).toEqual(["eqN"]);
  });

  it("série que não está no aparelho, com sinal: o servidor (só a empresa) avisa outro cliente; cadastrar segue livre, já com a série", async () => {
    respostaSerie = { doCliente: [], outrosClientes: 1 };
    await abrirLeitor();
    await ler("XYZ-999");
    await esperarAte(() => !!$('[data-leitor-resultado="outroCliente"]'), "aviso de outro cliente");
    expect(pedidos.some((p) => p.url.includes("/serie?numero=XYZ-999"))).toBe(true);
    await clicar($("[data-leitor-cadastrar]"));
    expect($("[data-modal-cadastro-equipamento]")).toBeTruthy();
    expect(($("[data-serie]") as HTMLInputElement).value).toBe("XYZ-999");
  });

  it("série de outro local do mesmo cliente: avisa com o local", async () => {
    respostaSerie = { doCliente: [{ id: "x", titulo: "Split antigo", fabricante: "", local: "Loja Norte", ativo: true }], outrosClientes: 0 };
    await abrirLeitor();
    await ler("XYZ-998");
    await esperarAte(() => !!$('[data-leitor-resultado="outroLocal"]'), "aviso de outro local");
    expect(texto($('[data-leitor-resultado="outroLocal"]'))).toContain("Split antigo — Loja Norte");
  });

  // Ajustado na correção: série desconhecida mostra "não encontrado" com "Cadastrar este equipamento" (antes abria o
  // cadastro direto). O cadastro continua pré-preenchido e o servidor confere ao sincronizar.
  it("sem sinal: série desconhecida diz que nada combina e oferece o cadastro pré-preenchido; QR desconhecido vai para a fila", async () => {
    await abrirLeitor();
    online = false;
    await ler("SEM-SINAL-1");
    expect($('[data-leitor-resultado="naoAchou"]')).toBeTruthy();
    expect(texto($("[data-leitor-motivo]"))).toBe("Nenhum equipamento deste local combina com a etiqueta.");
    expect($("[data-modal-cadastro-equipamento]")).toBeNull();
    await clicar($("[data-leitor-cadastrar]"));
    expect($("[data-modal-cadastro-equipamento]")).toBeTruthy();
    expect(($("[data-serie]") as HTMLInputElement).value).toBe("SEM-SINAL-1");
    expect(pedidos.some((p) => p.url.includes("/serie?"))).toBe(false);
    // T1 (19): aberto pela OS, o cadastro é a tela cheia com a barra fina; o voltar dela fecha
    expect($("[data-tela-interna] [data-modal-cadastro-equipamento]")).toBeTruthy();
    // g3-01: com a série vinda da leitura, o voltar pergunta antes de descartar ("Descartar edições?"); aqui: sair
    const perguntar = vi.fn(() => true);
    (window as unknown as { confirm: (m: string) => boolean }).confirm = perguntar;
    try {
      await clicar($("[data-tela-interna] [data-voltar-tela-interna]"));
      expect(perguntar).toHaveBeenCalledTimes(1);
      expect(perguntar).toHaveBeenCalledWith("Todas as edições feitas serão perdidas.");
      await esperarAte(() => !$("[data-modal-cadastro-equipamento]"), "o cadastro fechou");
    } finally { delete (window as unknown as { confirm?: unknown }).confirm; }
    await opcaoAdicionar("[data-ler-etiqueta]");
    await ler("QR-2026-4321");
    const [s] = await gravadas("scan");
    expect(s).toMatchObject({ valor: "QR-2026-4321" });
  });

  // Ajustado na correção: com UM só que combina, abre direto (aqui, o da localização: "Vincular a esta OS"); a lista
  // para escolher ficou para quando há mais de um (testes da correção, abaixo)
  it("foto da etiqueta sem série que bata e um só da mesma marca/modelo na unidade: abre direto o 'Vincular a esta OS'", async () => {
    respostaEtiqueta = { status: 200, corpo: { legivel: true, unidade: "INTERNA", campos: { marca: "lg", modelo: "s-4", numero_serie: null } } };
    await abrirLeitor();
    await fotografar($("[data-leitor-foto-input]"), "etiqueta.jpg");
    await esperarAte(() => !!$('[data-leitor-resultado="daUnidade"]'), "o único que combina");
    expect(imagem.reduzir.mock.calls.some(([f, lado]) => f.name === "etiqueta.jpg" && lado === 1600)).toBe(true);
    expect(texto($('[data-leitor-resultado="daUnidade"] [data-titulo-unidade]'))).toBe("Auditório");
    expect($("[data-leitor-gravar-serie]")).toBeNull(); // a etiqueta não tinha série
    await clicar($("[data-leitor-vincular]"));
    const [v] = await gravadas("vincular");
    expect(v.equipamentoIds).toEqual(["eqN"]);
    expect(await gravadas("gravarSerie")).toEqual([]);
  });

  // Ajustado na correção: antes abria o cadastro direto; agora diz que nada combina e oferece "Cadastrar este equipamento"
  it("foto da etiqueta que não acha nada: 'não encontrado' com os dados lidos e o cadastro pré-preenchido, com a foto da etiqueta", async () => {
    respostaEtiqueta = { status: 200, corpo: { legivel: true, unidade: "INTERNA", campos: { marca: "Gree", modelo: "GWC", numero_serie: "GR-1", capacidade_valor: "9000", capacidade_unidade: "BTU/h" } } };
    await abrirLeitor();
    await fotografar($("[data-leitor-foto-input]"), "etiqueta.jpg");
    await esperarAte(() => !!$('[data-leitor-resultado="naoAchou"]'), "não encontrado");
    expect(texto($("[data-leitor-lido]"))).toBe("Gree · GWC · 9000 BTU/h · série GR-1");
    expect(texto($("[data-leitor-cadastrar]"))).toBe("Cadastrar este equipamento");
    await clicar($("[data-leitor-cadastrar]"));
    await esperarAte(() => !!$("[data-modal-cadastro-equipamento]"), "cadastro aberto");
    expect(($("[data-marca]") as HTMLInputElement).value).toBe("Gree");
    expect(($("[data-modelo]") as HTMLInputElement).value).toBe("GWC");
    expect(($("[data-serie]") as HTMLInputElement).value).toBe("GR-1");
    expect($('[data-modal-cadastro-equipamento] img[alt="foto da etiqueta"]')).toBeTruthy();
  });

  it("foto da etiqueta com um QR da Frivo: vale o QR", async () => {
    fotoQr.valor = "tok-eqN";
    await abrirLeitor();
    await fotografar($("[data-leitor-foto-input]"), "etiqueta.jpg");
    await esperarAte(() => !!$('[data-leitor-resultado="daUnidade"]'), "achou pelo QR da foto");
    expect(pedidos.some((p) => p.url.endsWith("/etiqueta"))).toBe(false);
  });
});

/* ═════════════════════════ correção: a OS do defeito de campo ═════════════════════════ */
describe("correção T3: a OS do defeito (15 equipamentos, 11 sem série, 8 ELGIN HEFI18B2FB 18000)", () => {
  const tela = (e: any, feito = false) => ({ vinculoId: `v-${e.id}`, feito, observacao: null, equipamento: e, itens: [item("i1", "Limpeza dos filtros")], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false });
  const elgin = (n: number) => info(`el${n}`, `Split ${n}`, {
    marca: "ELGIN", modelo: "HEFI18B2FB", capacidade: "18000 BTU/h", fabricante: "ELGIN HEFI18B2FB", local: `Sala ${n}`, ambiente: `Sala ${n}`, setor: "Bloco Administrativo",
    tag: n === 3 ? "AC-03" : null,
  });
  const NA_OS = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(elgin),
    info("sp1", "Split copa", { marca: "Springer", modelo: "42MACA12S5", local: "Copa", ambiente: "Copa" }),
    info("lg1", "Split recepção", { marca: "LG", modelo: "S4-Q12", local: "Recepção", ambiente: "Recepção" }),
    info("gr1", "Split arquivo", { marca: "Gree", modelo: "GWC09", capacidade: "9000", local: "Arquivo", ambiente: "Arquivo" }),
    info("ca1", "Split diretoria", { marca: "Carrier", modelo: "42LVCA18", numeroSerie: "CAR-0001", local: "Diretoria", ambiente: "Diretoria" }),
    info("ca2", "Split RH", { marca: "Carrier", modelo: "42LVCA18", numeroSerie: "CAR-0002", local: "RH", ambiente: "RH" }),
    info("dk1", "Split TI", { numeroSerie: "DK-77", local: "TI", ambiente: "TI" }),
    info("md1", "Split compras", { marca: "Midea", modelo: "42AFCB", numeroSerie: "MD-99", local: "Compras", ambiente: "Compras" }),
  ];
  const FORA = info("lf1", "Split sala 20", { marca: "Elgin", modelo: "HEFI-18B2FB", capacidade: "18000", local: "Sala 20", ambiente: "Sala 20", setor: "Bloco Administrativo" });
  const OS_DEFEITO = (r: any) => ({
    ...r,
    cartao: { ...r.cartao, equipamentos: 15 },
    execucao: { ...r.execucao, equipamentos: NA_OS.map((e) => tela(e, e.id === "el2" || e.id === "el5")) },
    equipamentosUnidade: [...NA_OS, FORA].map((e) => ({ ...e, tipoEquipamentoId: "te1", qr: null })),
  });
  const ETIQUETA = (extra: Record<string, unknown> = {}) => ({ status: 200, corpo: { legivel: true, unidade: "INTERNA", campos: { marca: "Elgin", modelo: "HEFI-18B2FB", capacidade_valor: "18000", capacidade_unidade: "BTU/h", numero_serie: null, ...extra } } });
  const naUrl = () => new URLSearchParams(window.location.search);
  const fotografarEtiqueta = async () => {
    ajustar = OS_DEFEITO;
    await abrirOs();
    expect(NA_OS.filter((e) => !e.numeroSerie)).toHaveLength(11);
    await opcaoAdicionar("[data-ler-etiqueta]");
    await fotografar($("[data-leitor-foto-input]"), "etiqueta-elgin.jpg");
  };

  it("etiqueta sem série: '8 equipamentos deste modelo nesta OS' pela sala, pendentes primeiro; depois os da localização", async () => {
    respostaEtiqueta = ETIQUETA();
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="candidatos"]'), "candidatos");
    expect(texto($("[data-candidatos-os] h3"))).toBe("8 equipamentos deste modelo nesta OS");
    expect($$("[data-candidatos-os] [data-titulo-unidade]").map((t) => texto(t))).toEqual(["Sala 1", "Sala 3", "Sala 4", "Sala 6", "Sala 7", "Sala 8", "Sala 2", "Sala 5"]);
    expect(texto($('[data-leitor-candidato="el2"]'))).toContain("Atendido");
    expect(texto($("[data-candidatos-localizacao] h3"))).toBe("1 equipamento deste modelo neste local, fora da OS");
    expect($$("[data-candidatos-localizacao] [data-leitor-candidato]").map((b) => b.getAttribute("data-leitor-candidato"))).toEqual(["lf1"]);
    expect(texto(document.body)).not.toContain("Nenhum equipamento deste local");
    // escolher um da OS abre o equipamento — sem série na etiqueta, nada é gravado
    await clicar($('[data-leitor-candidato="el4"]'));
    await esperarAte(() => naUrl().get("e") === "el4", "abriu o equipamento escolhido");
    expect(await gravadas("gravarSerie")).toEqual([]);
    expect(await gravadas("vincular")).toEqual([]);
  });

  it("o subtítulo do candidato quebra a linha (nunca cortado) e só traz o que diferencia: setor/local e TAG", async () => {
    respostaEtiqueta = ETIQUETA();
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="candidatos"]'), "candidatos");
    const subs = $$("[data-leitor-candidato] [data-subtitulo-candidato]");
    expect(subs).toHaveLength(9);
    for (const s of subs) {
      expect(s.className).not.toMatch(/truncate|ellipsis|line-clamp|whitespace-nowrap/);
      expect(s.className).toMatch(/break-words/);
      expect(texto(s)).not.toMatch(/elgin|hefi|split|btu/i); // o tipo e a marca/modelo estão no cabeçalho da seção
    }
    expect(texto($('[data-leitor-candidato="el1"] [data-subtitulo-candidato]'))).toBe("Bloco Administrativo");
    expect(texto($('[data-leitor-candidato="el3"] [data-subtitulo-candidato]'))).toBe("Bloco Administrativo · TAG AC-03");
    // o título (a sala) também não corta
    expect($('[data-leitor-candidato="el1"] [data-titulo-unidade]')!.className).not.toMatch(/truncate/);
  });

  it("escolher um da localização (fora da OS) vincula pelo fluxo de sempre", async () => {
    respostaEtiqueta = ETIQUETA();
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="candidatos"]'), "candidatos");
    await clicar($('[data-leitor-candidato="lf1"]'));
    const [v] = await gravadas("vincular");
    expect(v.equipamentoIds).toEqual(["lf1"]);
    await esperarAte(() => naUrl().get("e") === "lf1", "abriu o vinculado");
  });

  it("etiqueta com série que não bate: escolhido o equipamento sem série, oferece 'Gravar a série no cadastro' (um toque, pela fila)", async () => {
    respostaEtiqueta = ETIQUETA({ numero_serie: "2206HEFI00123" });
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="candidatos"]'), "candidatos");
    await clicar($('[data-leitor-candidato="el3"]'));
    // nada gravado sozinho: a escolha só mostra a oferta
    expect($('[data-leitor-resultado="naOs"]')).toBeTruthy();
    expect(texto($("[data-leitor-serie-lida]"))).toBe("Etiqueta com nº de série 2206HEFI00123; o cadastro está sem série.");
    expect(await gravadas("gravarSerie")).toEqual([]);
    await clicar($("[data-leitor-gravar-serie]"));
    const [g] = await gravadas("gravarSerie");
    expect(g).toMatchObject({ atividadeId: "aA", equipamentoId: "el3", dados: { numeroSerie: "2206HEFI00123" } });
    await esperarAte(() => naUrl().get("e") === "el3", "abriu o equipamento");
  });

  it("'Abrir sem gravar a série' abre e não grava nada", async () => {
    respostaEtiqueta = ETIQUETA({ numero_serie: "2206HEFI00123" });
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="candidatos"]'), "candidatos");
    await clicar($('[data-leitor-candidato="el1"]'));
    await clicar($("[data-leitor-abrir]"));
    await esperarAte(() => naUrl().get("e") === "el1", "abriu");
    expect(await gravadas("gravarSerie")).toEqual([]);
  });

  it("da localização, com série: 'Vincular e salvar a série no cadastro' vai na fila, o vínculo antes da série", async () => {
    respostaEtiqueta = ETIQUETA({ numero_serie: "2206HEFI00999" });
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="candidatos"]'), "candidatos");
    await clicar($('[data-leitor-candidato="lf1"]'));
    expect($('[data-leitor-resultado="daUnidade"]')).toBeTruthy();
    expect(texto($("[data-leitor-gravar-serie]"))).toBe("Vincular e salvar a série no cadastro");
    await clicar($("[data-leitor-gravar-serie]"));
    const fila = [...(await banco.fila()), ...enviadas].filter((o: any) => o.tipo === "vincular" || o.tipo === "gravarSerie");
    expect(fila.map((o: any) => o.tipo)).toEqual(["vincular", "gravarSerie"]);
    expect(fila[1]).toMatchObject({ equipamentoId: "lf1", dados: { numeroSerie: "2206HEFI00999" } });
  });

  it("sem sinal na hora de gravar: a série fica na fila do aparelho e a tela já a mostra", async () => {
    respostaEtiqueta = ETIQUETA({ numero_serie: "2206HEFI00123" });
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="candidatos"]'), "candidatos");
    online = false;
    await clicar($('[data-leitor-candidato="el6"]'));
    await clicar($("[data-leitor-gravar-serie]"));
    const fila = (await banco.fila()).filter((o: any) => o.tipo === "gravarSerie");
    expect(fila).toHaveLength(1);
    expect(enviadas.filter((o) => o.tipo === "gravarSerie")).toEqual([]);
    await esperarAte(() => naUrl().get("e") === "el6", "abriu");
    // o equipamento aberto, ainda sem sinal: o que o aparelho tem (retrato + fila)
    act(() => root.unmount()); caixa.remove();
    await abrirOs("el6");
    await clicar($("[data-abrir-ficha]"));
    expect(texto($('[data-ficha-leitura="el6"] [data-ficha-linha="serie"] dd'))).toBe("2206HEFI00123");
  });

  it("sem sinal, a foto: o código de barras da etiqueta acha o equipamento; sem ele, 'etiqueta não lida' (não 'não encontrado')", async () => {
    ajustar = OS_DEFEITO;
    await abrirOs();
    online = false;
    fotoQr.barras = ["car0002"];
    await opcaoAdicionar("[data-ler-etiqueta]");
    await fotografar($("[data-leitor-foto-input]"), "etiqueta.jpg");
    await esperarAte(() => naUrl().get("e") === "ca2", "achou pela barra");
    expect(pedidos.some((p) => p.url.endsWith("/etiqueta"))).toBe(false);
    fotoQr.barras = [];
    await opcaoAdicionar("[data-ler-etiqueta]");
    await fotografar($("[data-leitor-foto-input]"), "etiqueta.jpg");
    await esperarAte(() => !!$('[data-leitor-resultado="naoAchou"]'), "sem leitura");
    // A23: antes "Sem sinal: a etiqueta não foi lida no aparelho." — agora a leitura espera o sinal ("Ler de novo" e sozinha)
    expect(texto($("[data-leitor-motivo]"))).toBe("Sem sinal: a etiqueta será lida quando o sinal voltar.");
    expect(texto(document.body)).not.toContain("Nenhum equipamento deste local");
    expect(texto($("[data-leitor-cadastrar]"))).toBe("Cadastrar este equipamento");
  });

  it("com sinal, o código de barras da MESMA foto vale como série (a do texto não bateu)", async () => {
    respostaEtiqueta = ETIQUETA({ marca: "Midea", modelo: "OUTRO", numero_serie: "NAO-BATE" });
    fotoQr.barras = ["MD 99"];
    await fotografarEtiqueta();
    await esperarAte(() => naUrl().get("e") === "md1", "achou pela barra");
  });

  it("um só candidato na OS: abre direto", async () => {
    respostaEtiqueta = ETIQUETA({ marca: "SPRINGER", modelo: "42-maca-12s5" });
    await fotografarEtiqueta();
    await esperarAte(() => naUrl().get("e") === "sp1", "abriu o único");
    expect($('[data-leitor-resultado="candidatos"]')).toBeNull();
  });

  it("'não encontrado' só quando nada da localização combina (mesma marca, outro modelo)", async () => {
    respostaEtiqueta = ETIQUETA({ modelo: "HEFI09B2FB", capacidade_valor: "9000" });
    await fotografarEtiqueta();
    await esperarAte(() => !!$('[data-leitor-resultado="naoAchou"]'), "não encontrado");
    expect(texto($("[data-leitor-motivo]"))).toBe("Nenhum equipamento deste local combina com a etiqueta.");
  });
});

describe("correção T3: setor e ambiente — a grafia que a localização já tem", () => {
  it("'bloco administrativo' grava 'Bloco Administrativo'; 'auditorio' grava 'Auditório'; o novo fica como digitado", async () => {
    ajustar = (r) => ({ ...r, cadastro: { ...r.cadastro, setores: ["Bloco Administrativo", "Bloco B"], ambientes: [] } });
    await abrirCadastro();
    await digitar($("[data-tipo]"), "AR_CONDICIONADO_SPLIT");
    await digitar($("[data-setor]"), "  bloco   administrativo ");
    await digitar($("[data-ambiente]"), "auditorio"); // o ambiente vem da lista da unidade (eqN, "Auditório")
    await marcaEModelo();
    await clicar($("[data-salvar-equipamento]"));
    const [c] = await gravadas("cadastrarEquipamento");
    expect(c.dados).toMatchObject({ setor: "Bloco Administrativo", ambiente: "Auditório" });
  });
  it("setor que a localização não tem: o digitado, aparado", async () => {
    await abrirCadastro();
    await digitar($("[data-tipo]"), "AR_CONDICIONADO_SPLIT");
    await digitar($("[data-setor]"), " Bloco  C ");
    await marcaEModelo();
    await clicar($("[data-salvar-equipamento]"));
    const [c] = await gravadas("cadastrarEquipamento");
    expect(c.dados.setor).toBe("Bloco C");
    expect(c.dados.ambiente).toBeUndefined();
  });
});

/* ═════════════════════════ (17) unidade externa ═════════════════════════ */
const modal = () => $("[data-modal-cadastro-equipamento]");
async function abrirCadastro() {
  await abrirOs();
  await opcaoAdicionar("[data-abrir-lista-unidade]");
  await clicar($("[data-cadastrar-equipamento]"));
  expect(modal()).toBeTruthy();
}
const fotoDe = (sel: string) => $(`${sel} [data-foto-input]`) ?? $(`${sel}`)?.querySelector("[data-foto-input]") ?? null;
const etiquetaPrincipal = () => $$("[data-modal-cadastro-equipamento] [data-foto-input]")[0];
const CONDENSADORA = { ...info("cond1", "Condensadora VRF", { local: "Telhado", ambiente: "Telhado", tipo: { id: "teCond", nome: "Condensadora" }, tipoChave: "CONDENSADORA", numeroSerie: "COND-777" }), tipoEquipamentoId: "teCond", qr: null };
const leituraDe = (unidade: string | null, campos: Record<string, string>) => ({ status: 200, corpo: { legivel: true, unidade, campos } });

describe("(17) a unidade externa no cadastro em campo — opcional, recolhida, nunca trava", () => {
  it("começa recolhida (sem borda tracejada); abrir mostra marca, modelo, série, local e a foto da etiqueta; salva junto do cadastro", async () => {
    await abrirCadastro();
    const secao = $("[data-secao-externa-campo]")!;
    expect(secao).toBeTruthy();
    expect(secao.className).not.toMatch(/dashed/);
    // a foto da etiqueta principal também é um botão secundário comum (sem tracejado)
    const botaoEtiqueta = $$("[data-modal-cadastro-equipamento] button").find((b) => texto(b) === "Fotografar a etiqueta")!;
    expect(botaoEtiqueta).toBeTruthy();
    expect(botaoEtiqueta.className).not.toMatch(/dashed/);
    expect($("[data-abrir-externa]")!.getAttribute("aria-expanded")).toBe("false");
    expect($("[data-externa-marca]")).toBeNull();
    // salvar sem abrir: nada da externa vai (opcional)
    await clicar($("[data-abrir-externa]"));
    expect($("[data-abrir-externa]")!.getAttribute("aria-expanded")).toBe("true");
    expect(fotoDe("[data-secao-externa-campo]")).toBeTruthy();
    const botaoFotoExterna = $$("[data-secao-externa-campo] button").find((b) => texto(b) === "Fotografar a etiqueta da externa")!;
    expect(botaoFotoExterna.className).not.toMatch(/dashed/); // botão secundário comum
    expect($("[data-ligada-a-campo]")).toBeNull(); // nenhuma condensadora na unidade: sem "Ligada a"
    await digitar($("[data-tipo]"), "AR_CONDICIONADO_SPLIT");
    await digitar($("[data-externa-marca]"), "LG");
    await digitar($("[data-externa-serie]"), "EXT-9");
    await digitar($("[data-externa-local]"), "Telhado");
    await marcaEModelo();
    await clicar($("[data-salvar-equipamento]"));
    const [c] = await gravadas("cadastrarEquipamento");
    expect(c.dados.externa).toEqual({ marca: "LG", numeroSerie: "EXT-9", local: "Telhado" });
    expect(c.dados.ligadaAId).toBeUndefined();
  });

  it("sem abrir a seção, o cadastro sai como antes (sem externa, sem ligação)", async () => {
    await abrirCadastro();
    await digitar($("[data-tipo]"), "AR_CONDICIONADO_SPLIT");
    await marcaEModelo();
    await clicar($("[data-salvar-equipamento]"));
    const [c] = await gravadas("cadastrarEquipamento");
    expect(c.dados.externa).toBeUndefined();
    expect(c.dados.ligadaAId).toBeUndefined();
  });

  it("a etiqueta fotografada no equipamento era da EXTERNA: os dados vão para a seção dela (que abre), não para o equipamento", async () => {
    respostaEtiqueta = leituraDe("EXTERNA", { marca: "LG", modelo: "ABUW12", numero_serie: "7A1234" });
    await abrirCadastro();
    await fotografar(etiquetaPrincipal(), "etiqueta.jpg");
    await esperarAte(() => !!$("[data-leitura]"), "leitura");
    expect(($("[data-marca]") as HTMLInputElement).value).toBe("");
    expect(($("[data-serie]") as HTMLInputElement).value).toBe("");
    expect($("[data-abrir-externa]")!.getAttribute("aria-expanded")).toBe("true");
    expect(($("[data-externa-marca]") as HTMLInputElement).value).toBe("LG");
    expect(($("[data-externa-modelo]") as HTMLInputElement).value).toBe("ABUW12");
    expect(($("[data-externa-serie]") as HTMLInputElement).value).toBe("7A1234");
    expect(texto($("[data-leitura]"))).toMatch(/unidade externa/i);
  });

  it("a etiqueta fotografada na seção da externa era da INTERNA: vai para os campos do equipamento", async () => {
    respostaEtiqueta = leituraDe("INTERNA", { marca: "Daikin", numero_serie: "IN-55" });
    await abrirCadastro();
    await clicar($("[data-abrir-externa]"));
    await fotografar(fotoDe("[data-secao-externa-campo]"), "externa.jpg");
    await esperarAte(() => (($("[data-serie]") as HTMLInputElement)?.value ?? "") !== "", "série preenchida");
    expect(($("[data-marca]") as HTMLInputElement).value).toBe("Daikin");
    expect(($("[data-externa-marca]") as HTMLInputElement).value).toBe("");
    // a foto pedida foi reduzida a 1600 px (o mesmo caminho do item 6)
    expect(imagem.reduzir.mock.calls.some(([f, lado]) => f.name === "externa.jpg" && lado === 1600)).toBe(true);
  });

  it("o equipamento que JÁ É a condensadora: a seção some e a etiqueta externa vai para os campos dele", async () => {
    respostaEtiqueta = leituraDe("EXTERNA", { marca: "LG", numero_serie: "C-1" });
    await abrirCadastro();
    await digitar($("[data-tipo]"), "CONDENSADORA");
    expect($("[data-secao-externa-campo]")).toBeNull();
    await fotografar(etiquetaPrincipal(), "etiqueta.jpg");
    await esperarAte(() => (($("[data-serie]") as HTMLInputElement)?.value ?? "") !== "", "série preenchida");
    expect(($("[data-marca]") as HTMLInputElement).value).toBe("LG");
  });

  it("multi-split: \"Ligada a\" oferece a condensadora da unidade; ligada, os campos da externa somem e vai só a ligação", async () => {
    ajustar = (r) => ({ ...r, equipamentosUnidade: [...r.equipamentosUnidade, CONDENSADORA] });
    await abrirCadastro();
    await digitar($("[data-tipo]"), "AR_CONDICIONADO_SPLIT");
    await clicar($("[data-abrir-externa]"));
    const sel = $("[data-ligada-a-campo]") as HTMLSelectElement;
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Nenhuma (split 1 para 1)", "Condensadora VRF — Telhado"]);
    await digitar($("[data-externa-marca]"), "esquecido");
    await digitar(sel, "cond1");
    expect($("[data-externa-marca]")).toBeNull();
    await marcaEModelo();
    await clicar($("[data-salvar-equipamento]"));
    const [c] = await gravadas("cadastrarEquipamento");
    expect(c.dados.ligadaAId).toBe("cond1");
    expect(c.dados.externa).toBeUndefined();
  });

  it("a série da externa é a de uma condensadora já cadastrada: oferece ligar a ela em vez de duplicar", async () => {
    ajustar = (r) => ({ ...r, equipamentosUnidade: [...r.equipamentosUnidade, CONDENSADORA] });
    await abrirCadastro();
    await digitar($("[data-tipo]"), "AR_CONDICIONADO_SPLIT");
    await clicar($("[data-abrir-externa]"));
    await digitar($("[data-externa-serie]"), " cond-777 "); // a regra de sempre: sem ligar para maiúsculas e espaços nas pontas
    expect($("[data-externa-ja-cadastrada]")).toBeTruthy();
    await clicar($('[data-ligar-existente="cond1"]'));
    expect(($("[data-ligada-a-campo]") as HTMLSelectElement).value).toBe("cond1");
    await marcaEModelo();
    await clicar($("[data-salvar-equipamento]"));
    const [c] = await gravadas("cadastrarEquipamento");
    expect(c.dados).toMatchObject({ ligadaAId: "cond1" });
    expect(c.dados.externa).toBeUndefined();
  });

  it("a ficha em leitura mostra a unidade externa, a condensadora ligada e, na condensadora, as internas", async () => {
    ajustar = (r) => ({
      ...r,
      execucao: { ...r.execucao, equipamentos: r.execucao.equipamentos.map((q: any) => ({ ...q, equipamento: { ...q.equipamento, externa: { marca: "LG", modelo: "ABUW12", numeroSerie: null, local: "Fachada" }, ligadaAId: "cond1" } })) },
      equipamentosUnidade: [...r.equipamentosUnidade, CONDENSADORA],
    });
    await abrirOs("eqA");
    await clicar($("[data-abrir-ficha]"));
    expect(texto($('[data-ficha-linha="externa"] dd'))).toBe("LG ABUW12, Fachada");
    expect(texto($('[data-ficha-linha="ligadaA"] dd'))).toBe("Condensadora VRF, Telhado");
  });
});
