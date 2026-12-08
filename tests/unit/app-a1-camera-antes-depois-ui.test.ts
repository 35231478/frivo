// @vitest-environment happy-dom
/**
 * A1 — CÂMERA GUIADA COM ANTES E DEPOIS AUTOMÁTICO, na tela, com o banco do aparelho e o motor reais (sem sinal):
 *  - uma câmera só por equipamento (no rodapé); a aba Fotos mostra os grupos Antes e Depois com a contagem;
 *  - a primeira sequência vai para ANTES; "Iniciar limpeza" grava na fila, segue para o checklist e as fotos seguintes
 *    vão para DEPOIS; de volta ao equipamento com fotos de antes, a câmera já está em DEPOIS;
 *  - a foto no grupo errado muda de grupo arrastando (mouse e toque segurado) e pelo menu da foto ("Mover para…");
 *  - a foto de outra pessoa e a atividade encerrada não mudam de grupo;
 *  - o tipo "em abas" e a vistoria continuam como antes (sem a câmera do rodapé).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { SEGURAR_MS } from "@/components/tecnico/fotos-antes-depois";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/imagem-cliente", async () => {
  const { vi: v } = await import("vitest");
  return {
    FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
    reduzirImagem: v.fn(async (f: Blob) => ({ imagem: { dataUrl: "data:image/jpeg;base64,/9j/FOTO", largura: 10, altura: 10, bytes: f.size }, qualidade: {} })),
    aplicarMarcaDagua: async (d: string) => d,
    dataUrlParaArquivo: (_d: string, nome: string) => new File([new Uint8Array([1])], nome, { type: "image/jpeg" }),
  };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const tipo = (etapasEquipamento: string) => ({ id: "to1", nome: "Higienização", cor: "#555555", etapasEquipamento, abaMateriais: true, checklistGeral: true });
let fotosEqA: unknown[] = [];
let tipoOs: unknown = null;
let bloqueada = false;
let limpezaEqA: string | null = null;
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Higienização", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Higienização", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Higienização", status: bloqueada ? "CONCLUIDA" : "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada, adicionais: [], avisos: {}, materiais: [], comentarios: [],
    equipamentos: [
      { vinculoId: "v-eqA", feito: false, observacao: null, equipamento: equip("eqA", "Split Sala 1"), itens: ITENS, respostas: {}, fotos: fotosEqA, formulario: null, faltas: vazio, completo: false, ...(limpezaEqA && { limpezaIniciadaEm: limpezaEqA }) },
      { vinculoId: "v-eqB", feito: false, observacao: null, equipamento: equip("eqB", "Split Sala 2"), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 2"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  fotosEqA = []; tipoOs = null; bloqueada = false; limpezaEqA = null;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function foto(input: Element | null) {
  expect(input).not.toBeNull();
  await act(async () => {
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" })] });
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
const etapa = () => $("[data-etapas-equipamento] [aria-selected=true]")?.getAttribute("data-etapa");
const fila = () => banco.fila();
const fotosNaFila = async () => (await fila()).filter((o: any) => o.tipo === "foto").map((o: any) => o.dados.momento);
/** g3-51: com 0 fotos o número não aparece (só o título e "Sem fotos") */
const contagem = (m: string) => ($(`[data-contagem-grupo=${m}]`) ? texto($(`[data-contagem-grupo=${m}]`)) : $(`[data-grupo-vazio=${m}]`) ? "0" : "?");
const camera = () => $("[data-camera-equipamento]");
const disparar = () => foto($("[data-camera-equipamento] input[data-foto-input]"));

async function abrir(e = "eqA") {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA&e=${e}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "equipamento aberto");
  await esperar();
}

/** A caixa de cada grupo na tela (o happy-dom não mede): Antes em cima, Depois embaixo */
function medirGrupos() {
  const caixaDe = (top: number) => () => ({ left: 0, top, right: 390, bottom: top + 150, width: 390, height: 150, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  $("[data-grupo-fotos=ANTES]")!.getBoundingClientRect = caixaDe(200);
  $("[data-grupo-fotos=DEPOIS]")!.getBoundingClientRect = caixaDe(400);
}
const ponteiro = (tipo: string, x: number, y: number, pointerType = "mouse") =>
  new PointerEvent(tipo, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType, pointerId: 1, button: 0 });
async function arrastar(alvo: HTMLElement, de: [number, number], para: [number, number], pointerType = "mouse", segurar = false) {
  await act(async () => { alvo.dispatchEvent(ponteiro("pointerdown", de[0], de[1], pointerType)); });
  if (segurar) await act(async () => { await new Promise((r) => setTimeout(r, SEGURAR_MS + 50)); });
  await act(async () => { window.dispatchEvent(ponteiro("pointermove", de[0], de[1] + 20, pointerType)); });
  await act(async () => { window.dispatchEvent(ponteiro("pointermove", para[0], para[1], pointerType)); });
  await act(async () => { window.dispatchEvent(ponteiro("pointerup", para[0], para[1], pointerType)); });
  await act(async () => { alvo.click(); }); // o clique que o navegador dispara no fim do arrasto (é engolido)
  await esperar();
}

describe("uma câmera por equipamento; o grupo vem do passo", () => {
  it("abre em Fotos com os dois grupos e a contagem; a câmera é uma só (no rodapé), e a primeira sequência vai para Antes", async () => {
    await abrir();
    expect($$("[data-etapas-equipamento] [role=tab]").map((t) => texto(t))).toEqual(["Fotos", "Checklist e medições"]);
    expect(etapa()).toBe("antesDepois");
    expect([contagem("ANTES"), contagem("DEPOIS")]).toEqual(["0", "0"]);
    expect(texto($("[data-grupo-fotos=ANTES] h2"))).toBe("Antes");
    expect(texto($("[data-grupo-fotos=DEPOIS] h2"))).toBe("Depois");
    expect(texto($("[data-grupo-vazio=ANTES]"))).toBe("Sem fotos");
    // uma câmera só: nenhuma câmera nos grupos, a do rodapé diz para onde vai a foto
    expect($$("[data-painel-etapa=antesDepois] [data-foto-input], [data-painel-etapa=antesDepois] [data-botao-camera]")).toEqual([]);
    expect($$("[data-camera-equipamento]").length).toBe(1);
    expect(camera()!.closest("[data-rodape-equipamento]")).toBeTruthy();
    expect(camera()!.getAttribute("data-camera-equipamento")).toBe("ANTES");
    expect(texto(camera())).toBe("Antes");
    await disparar(); await disparar();
    expect(await fotosNaFila()).toEqual(["ANTES", "ANTES"]);
    await esperarAte(() => contagem("ANTES") === "2", "duas fotos em Antes");
    expect(contagem("DEPOIS")).toBe("0");
    // a mesma câmera também na aba do checklist (ainda Antes: a limpeza não começou)
    await clicar($("[data-etapa='checklist']"));
    expect(camera()!.getAttribute("data-camera-equipamento")).toBe("ANTES");
    await disparar();
    expect(await fotosNaFila()).toEqual(["ANTES", "ANTES", "ANTES"]);
  });

  it("'Iniciar limpeza' grava na fila (sem sinal), segue para o checklist e as próximas fotos vão para Depois", async () => {
    tipoOs = { id: "t1", nome: "Higienização", cor: "#3b82f6" }; // QA-60: com tipo de OS, o passo diz limpeza
    await abrir();
    await disparar();
    expect(texto($("[data-iniciar-limpeza]"))).toBe("Iniciar limpeza");
    expect($("[data-avancar-etapa]")).toBeNull(); // o passo da aba Fotos é o "Iniciar limpeza"
    await clicar($("[data-iniciar-limpeza]"));
    const ops = (await fila()).filter((o: any) => o.tipo === "iniciarLimpeza");
    expect(ops.map((o: any) => [o.atividadeId, o.equipamentoId])).toEqual([["aA", "eqA"]]);
    expect(etapa()).toBe("checklist");
    await esperarAte(() => camera()?.getAttribute("data-camera-equipamento") === "DEPOIS", "câmera em Depois");
    expect(texto(camera())).toBe("Depois");
    await disparar();
    expect(await fotosNaFila()).toEqual(["ANTES", "DEPOIS"]);
    await clicar($("[data-etapa='antesDepois']"));
    expect([contagem("ANTES"), contagem("DEPOIS")]).toEqual(["1", "1"]);
    expect($("[data-iniciar-limpeza]")).toBeNull();
    expect(texto($("[data-limpeza-iniciada]"))).toBe("Limpeza iniciada 12:00");
    expect(texto($("[data-avancar-etapa]"))).toBe("Continuar: checklist");
    // a aba Fotos ganha o ponto com antes e depois
    expect($("[data-etapa='antesDepois']")!.hasAttribute("data-feita")).toBe(true);
  });

  it("de volta ao equipamento que já tem fotos de antes: a câmera já está em Depois, sem 'Iniciar limpeza'", async () => {
    fotosEqA = [{ id: "f1", clientId: null, itemId: null, momento: "ANTES", legenda: null }];
    await abrir();
    expect(camera()!.getAttribute("data-camera-equipamento")).toBe("DEPOIS");
    await clicar($("[data-etapa='antesDepois']"));
    expect($("[data-iniciar-limpeza]")).toBeNull();
    expect($("[data-limpeza-iniciada]")).toBeNull();
    await disparar();
    expect(await fotosNaFila()).toEqual(["DEPOIS"]);
  });

  it("'Iniciar limpeza' tocado em outro aparelho (veio no retrato): Depois, com o horário", async () => {
    tipoOs = { id: "t1", nome: "Higienização", cor: "#3b82f6" };
    limpezaEqA = "2026-11-12T14:20:00.000Z";
    await abrir();
    expect(camera()!.getAttribute("data-camera-equipamento")).toBe("DEPOIS");
    expect(texto($("[data-limpeza-iniciada]"))).toBe("Limpeza iniciada 11:20");
  });

  it("QA-60: OS sem tipo, o mesmo passo diz 'Iniciar atendimento' e grava igual; depois, 'Atendimento iniciado'", async () => {
    await abrir();
    await disparar();
    expect(texto($("[data-iniciar-limpeza]"))).toBe("Iniciar atendimento");
    await clicar($("[data-iniciar-limpeza]"));
    expect((await fila()).filter((o: any) => o.tipo === "iniciarLimpeza")).toHaveLength(1);
    await esperarAte(() => camera()?.getAttribute("data-camera-equipamento") === "DEPOIS", "câmera em Depois");
    await clicar($("[data-etapa='antesDepois']"));
    expect(texto($("[data-limpeza-iniciada]"))).toBe("Atendimento iniciado 12:00");
    expect(texto($("[data-painel-etapa='antesDepois']"))).not.toMatch(/limpeza/i);
  });
});

describe("a correção: mover a foto entre Antes e Depois", () => {
  beforeEach(() => {
    fotosEqA = [
      { id: "f1", clientId: null, itemId: null, momento: "ANTES", legenda: null },
      { id: "f2", clientId: null, itemId: null, momento: "ANTES", legenda: null },
    ];
  });

  it("pelo menu da foto (sem arrastar): 'Mover para Depois' grava na fila e a foto muda de grupo na hora", async () => {
    await abrir();
    await clicar($("[data-etapa='antesDepois']"));
    const f2 = $$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[1];
    expect(f2.getAttribute("aria-label")).toBe("Foto 2 de Antes: mover para Depois");
    expect(f2.className).toContain("w-20");
    await clicar(f2);
    expect(texto($("[data-menu-foto]"))).toBe("Mover para Depois");
    await clicar($("[data-mover-foto=DEPOIS]"));
    expect((await fila()).filter((o: any) => o.tipo === "fotoMomento").map((o: any) => o.dados)).toEqual([{ id: "f2", momento: "DEPOIS" }]);
    await esperarAte(() => contagem("DEPOIS") === "1", "foi para Depois");
    expect(contagem("ANTES")).toBe("1");
    // e de volta, pelo menu da foto em Depois
    await clicar($("[data-grupo-fotos=DEPOIS] [data-foto-grupo]"));
    expect(texto($("[data-menu-foto]"))).toBe("Mover para Antes");
    await clicar($("[data-mover-foto=ANTES]"));
    await esperarAte(() => contagem("ANTES") === "2", "voltou para Antes");
  });

  it("arrastando com o mouse: soltar sobre Depois move; soltar no próprio grupo ou fora não move", async () => {
    await abrir();
    await clicar($("[data-etapa='antesDepois']"));
    medirGrupos();
    await arrastar($$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[0], [40, 250], [40, 260]);
    await arrastar($$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[0], [40, 250], [40, 900]);
    expect((await fila()).filter((o: any) => o.tipo === "fotoMomento")).toEqual([]);
    expect($("[data-menu-foto]")).toBeNull(); // o clique do fim do arrasto não abre o menu
    await arrastar($$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[0], [40, 250], [40, 450]);
    expect((await fila()).filter((o: any) => o.tipo === "fotoMomento").map((o: any) => o.dados)).toEqual([{ id: "f1", momento: "DEPOIS" }]);
    await esperarAte(() => contagem("DEPOIS") === "1", "arrastou para Depois");
    expect($("[data-menu-foto]")).toBeNull();
    expect($("[data-foto-no-dedo]")).toBeNull();
  });

  it("no meio do arrasto: a foto de origem fica marcada, a foto segue o ponteiro e o grupo de destino acende", async () => {
    await abrir();
    await clicar($("[data-etapa='antesDepois']"));
    medirGrupos();
    const f1 = $$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[0];
    await act(async () => { f1.dispatchEvent(ponteiro("pointerdown", 40, 250)); });
    await act(async () => { window.dispatchEvent(ponteiro("pointermove", 40, 270)); });
    expect($("[data-grupo-fotos=ANTES]")!.hasAttribute("data-alvo")).toBe(true); // ainda sobre o próprio grupo
    await act(async () => { window.dispatchEvent(ponteiro("pointermove", 60, 450)); });
    expect($$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[0].hasAttribute("data-arrastando")).toBe(true);
    expect($$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[1].hasAttribute("data-arrastando")).toBe(false);
    expect($("[data-grupo-fotos=DEPOIS]")!.hasAttribute("data-alvo")).toBe(true);
    expect($("[data-grupo-fotos=DEPOIS]")!.className).toContain("ring-primary-400");
    expect($("[data-grupo-fotos=ANTES]")!.hasAttribute("data-alvo")).toBe(false);
    const fantasma = $<HTMLImageElement>("[data-foto-no-dedo]")!;
    expect([fantasma.style.left, fantasma.style.top]).toEqual(["28px", "410px"]);
    await act(async () => { window.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 })); });
    await esperar();
    expect($("[data-foto-no-dedo]")).toBeNull();
    expect($("[data-grupo-fotos] [data-alvo]")).toBeNull();
    expect((await fila()).filter((o: any) => o.tipo === "fotoMomento")).toEqual([]); // cancelado: nada muda
  });

  it("no toque: segurar e arrastar move; deslizar sem segurar é rolar a tela (não move)", async () => {
    await abrir();
    await clicar($("[data-etapa='antesDepois']"));
    medirGrupos();
    await arrastar($$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[0], [40, 250], [40, 450], "touch", false);
    expect((await fila()).filter((o: any) => o.tipo === "fotoMomento")).toEqual([]);
    await arrastar($$("[data-grupo-fotos=ANTES] [data-foto-grupo]")[0], [40, 250], [40, 450], "touch", true);
    expect((await fila()).filter((o: any) => o.tipo === "fotoMomento").map((o: any) => o.dados)).toEqual([{ id: "f1", momento: "DEPOIS" }]);
  });

  it("a foto de outra pessoa não muda de grupo (só quem tirou, como excluir); atividade encerrada: nada se move e sem câmera", async () => {
    fotosEqA = [{ id: "f1", clientId: null, itemId: null, momento: "ANTES", legenda: null, podeMexer: false }, { id: "f2", clientId: null, itemId: null, momento: "ANTES", legenda: null }];
    await abrir();
    await clicar($("[data-etapa='antesDepois']"));
    expect($$("[data-grupo-fotos=ANTES] [data-foto-equip]").map((d) => !!d.querySelector("[data-foto-grupo]"))).toEqual([false, true]);
    if (root) act(() => root!.unmount());
    caixa.remove(); root = null;
    bloqueada = true;
    await abrir();
    await clicar($("[data-etapa='antesDepois']"));
    expect($$("[data-foto-grupo]")).toEqual([]);
    expect(camera()).toBeNull();
    expect($("[data-iniciar-limpeza]")).toBeNull();
  });
});

describe("tipos de OS sem o automático continuam como hoje", () => {
  it("vistoria: Fotos › Checklist, a câmera da seção, sem grupos nem câmera no rodapé", async () => {
    tipoOs = tipo("FOTOS");
    await abrir();
    expect($$("[data-etapas-equipamento] [role=tab]").map((t) => texto(t))).toEqual(["Fotos", "Checklist e medições"]);
    expect(etapa()).toBe("fotos");
    expect(camera()).toBeNull();
    expect($("[data-grupos-antes-depois]")).toBeNull();
    await foto($("[data-secao='fotos'] input[data-foto-input]"));
    expect(await fotosNaFila()).toEqual([undefined]);
  });

  it("em abas (a empresa não quer o automático): Antes › Checklist › Depois, cada aba com a sua câmera", async () => {
    tipoOs = tipo("ANTES_DEPOIS_ABAS");
    await abrir();
    expect($$("[data-etapas-equipamento] [role=tab]").map((t) => texto(t))).toEqual(["Antes", "Checklist e medições", "Depois"]);
    expect(camera()).toBeNull();
    expect($("[data-grupos-antes-depois]")).toBeNull();
    await foto($("[data-secao='antes'] input[data-foto-input]"));
    await clicar($("[data-etapa='depois']"));
    await foto($("[data-secao='depois'] input[data-foto-input]"));
    expect(await fotosNaFila()).toEqual(["ANTES", "DEPOIS"]);
  });
});
