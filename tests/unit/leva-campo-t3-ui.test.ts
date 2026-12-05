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
  online = true; enviadas = []; pedidos = []; ajustar = (r) => r; qr.valor = ""; fetchFalso.mockClear(); imagem.reduzir.mockClear();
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
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  await esperar(2);
}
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

async function abrirOs(equipamentoId?: string) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA", equipamentoId }) })); });
  await esperarAte(() => !!$("[data-vista]"), "OS carregada");
  await esperar();
}

/* ═════════════════════════ (7) marca e ficha ═════════════════════════ */
describe("(7) a marca na lista e no equipamento; o nome abre a ficha em leitura", () => {
  it("na lista da OS, a marca entra na 2ª linha (junto da TAG, do local e do tipo)", async () => {
    await abrirOs();
    expect(texto($('[data-equip-linha="eqA"] [data-marca-equip]'))).toBe("Daikin");
    expect([...$('[data-equip-linha="eqA"] [data-ident-equip]')!.children].map((s) => texto(s))).toEqual(["TAG AC-01", "Sala 1", "Split", "Daikin"]);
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
