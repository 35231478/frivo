// @vitest-environment happy-dom
/**
 * Menos toques no app do técnico (contagem de toques da auditoria Field, decisões do Edione de 22/12). Com o banco do
 * aparelho e o motor reais (sem sinal):
 *  b) assinatura: sem nome confirmado em "Acompanhado por", a sugestão fica à vista para usar em UM toque. Nunca entra
 *     sozinha no campo (o nome errado sairia no relatório do cliente);
 *  c) o "Pronto" da câmera de antes, com a foto de antes feita, já inicia a limpeza, com "Desfazer". Fechar no X, faltar
 *     o mínimo de fotos do tipo de OS ou a câmera do celular (que volta a cada foto) não iniciam;
 *  d) a medição vale ao digitar (depois de uma pausa curta), sem sair do campo: o "Falta 1" some;
 *  e) a busca de materiais abre com o que está no veículo (saldo do catálogo), sem digitar nada.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { sugestaoParaAceite } from "@/lib/tecnico/acompanhante";
import { estoqueDoVeiculo, type ProdutoCatalogo } from "@/lib/tecnico/materiais";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import type { FotosMinimas } from "@/lib/tecnico/fotos-minimas";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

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
// O quadro de assinatura: o happy-dom não desenha canvas
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  class QuadroFalso extends React.Component<any> {
    isEmpty() { return true; } clear() {} toData() { return []; } fromData() {} getCanvas() { return document.createElement("canvas"); }
    render() { return React.createElement("canvas", this.props.canvasProps); }
  }
  return { default: QuadroFalso };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const med = (id: string, texto: string, unidade: string, ordem: number) => ({ id, texto, tipoResposta: "MEDICAO", unidade, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });

let minimas: FotosMinimas | null = { antes: 1, depois: 1 };
let itens: unknown[] = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
let respostas: Record<string, unknown> = {};
const retratoEquip = (): RetratoAtividade => {
  const tipoOs = { id: "tLq", nome: "Limpeza química", cor: "#0ea5e9", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true, ...(minimas && { fotosMinimas: minimas }) };
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Limpeza química", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Limpeza", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Limpeza química", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
      equipamentos: [{ vinculoId: "v-eqA", feito: false, observacao: null, equipamento: equip("eqA", "Split Sala 1"), itens, respostas, fotos: [], formulario: null, faltas: vazio, completo: false }],
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }],
    checklistsPorTipo: { te1: itens }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
};
const retratoMateriais = (): RetratoAtividade => {
  const tipoOs = { id: "t1", nome: "Preventiva", cor: "#3b82f6", materiaisAoConcluir: "OPCIONAL" };
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 1, atendidos: 1, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
      equipamentos: [{ vinculoId: "v-eq9", feito: true, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true, equipamento: equip("eq9", "Split Sala 1") }],
      dispensaEquipamento: { motivo: "TIPO", texto: "Não exige." },
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 1, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(), materialPadrao: null,
  } as unknown as RetratoAtividade;
};
const CATALOGO: ProdutoCatalogo[] = [
  { id: "pTubo", codigo: 4, nome: "Tubo de cobre 1/4", unidade: "m", saldo: 0 },
  { id: "pGas", codigo: 2, nome: "Gás R410A", unidade: "kg", saldo: 3.5 },
  { id: "pFita", codigo: 1, nome: "Fita PVC", unidade: "un", saldo: 12 },
  { id: "pCabo", codigo: 3, nome: "Cabo PP 3x2,5", unidade: "m", saldo: null },
];
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

/* ───────── o "aparelho": câmera ao vivo e canvas ───────── */
let aoVivo = true;
function ligarAparelho() {
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: aoVivo ? {
    getUserMedia: async () => { const t = { stop: vi.fn(), getCapabilities: () => undefined, applyConstraints: vi.fn(async () => undefined) }; return { getTracks: () => [t], getVideoTracks: () => [t] }; },
    enumerateDevices: async () => [{ kind: "videoinput", deviceId: "c0" }],
  } : undefined });
  Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: async () => undefined });
  Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { configurable: true, writable: true, value: null });
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => 1080 });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => 1920 });
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { configurable: true, value: () => ({ drawImage: () => undefined }) });
  Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", { configurable: true, value(cb: (b: Blob) => void) { cb(new Blob([new Uint8Array([9])], { type: "image/jpeg" })); } });
}

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  minimas = { antes: 1, depois: 1 }; itens = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)]; respostas = {}; aoVivo = true;
  ligarAparelho();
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
async function esperarAte(cond: () => boolean | Promise<boolean>, msg = "condição") { for (let i = 0; i < 200; i++) { if (await cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const fila = async () => (await banco.fila()).filter((o) => o.tipo !== "visualizada").map((o: any) => ({ tipo: o.tipo, dados: o.dados, itemId: o.itemId }));
const camera = () => $("[data-camera-equipamento]")?.getAttribute("data-camera-equipamento");
const cam = () => $("[data-camera-sequencia]");
async function cameraPronta() { await esperarAte(() => cam()?.getAttribute("data-fase") === "pronta", "câmera ao vivo aberta"); }
async function disparar() { await clicar($("[data-disparar]")); await esperar(); }

async function montar(r: RetratoAtividade, url: string, vista: string, catalogo?: ProdutoCatalogo[]) {
  await banco.guardarRetrato(r, Date.now());
  if (catalogo) await banco.gravar("catalogo", { dados: { produtos: catalogo }, baixadoEm: Date.now() });
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", url);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === vista, `${vista} aberta`);
  await esperar();
}
const abrirEquipamento = () => montar(retratoEquip(), "/tecnico?ver=os&a=aA&e=eqA", "equipamento");

describe("b) assinatura: a sugestão do nome em um toque, nunca sozinha", () => {
  const tela = (o: object) => ({ modo: "SUGERIDO", atual: null, sugestao: null, ...o }) as any;
  it("a sugestão só sem nome confirmado, com a origem; Não usa e sem sugestão: nada", () => {
    expect(sugestaoParaAceite(tela({ sugestao: { nome: " Maria Souza ", funcao: null, origem: "CONTATO" } }))).toEqual({ nome: "Maria Souza", origem: "Contato do cliente" });
    expect(sugestaoParaAceite(tela({ atual: { nome: "João", funcao: null }, sugestao: { nome: "Maria", funcao: null, origem: "CONTATO" } }))).toBeNull();
    expect(sugestaoParaAceite(tela({ modo: "NAO_USA", sugestao: { nome: "Maria", funcao: null, origem: "CONTATO" } }))).toBeNull();
    expect(sugestaoParaAceite(tela({}))).toBeNull();
    expect(sugestaoParaAceite(undefined)).toBeNull();
  });

  it("o campo abre vazio; um toque em 'Usar' preenche (e a sugestão some); apagar o nome traz a sugestão de volta", async () => {
    const { AssinaturaDoCliente } = await import("@/components/os/aceite-assinatura");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(AssinaturaDoCliente, { resumo: "OS-1 · Mercado", aoConfirmar: async () => null, aoCancelar: () => {}, sugestaoNome: { nome: "Maria Souza", origem: "Contato do cliente" } })); });
    const campo = () => $<HTMLInputElement>("input[aria-label='Nome de quem recebeu o serviço']")!;
    expect(campo().value).toBe("");
    const usar = $("[data-usar-sugestao-nome]")!;
    expect([...usar.querySelectorAll("span span")].map((s) => texto(s))).toEqual(["Maria Souza", "Contato do cliente"]);
    expect(usar.getAttribute("aria-label")).toBe("Usar Maria Souza");
    expect(usar.className).toMatch(/min-h-\[44px\]/);
    await clicar(usar);
    expect(campo().value).toBe("Maria Souza");
    expect($("[data-usar-sugestao-nome]")).toBeNull();
    await digitar(campo(), "");
    expect($("[data-usar-sugestao-nome]")).toBeTruthy();
  });
});

describe("c) o Pronto da câmera de antes inicia a limpeza, com Desfazer", () => {
  it("'Tirar foto de antes' › foto › Pronto: limpeza iniciada (a câmera passa a Depois, a tela vai ao checklist)", async () => {
    await abrirEquipamento();
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    await disparar();
    await clicar($("[data-concluir-camera]"));
    await esperarAte(async () => (await fila()).some((o) => o.tipo === "iniciarLimpeza"), "a limpeza iniciada");
    expect((await fila()).map((o) => o.tipo)).toEqual(["foto", "iniciarLimpeza"]);
    await esperarAte(() => camera() === "DEPOIS", "a câmera em Depois");
    expect($("[data-etapa='checklist']")!.getAttribute("aria-selected")).toBe("true");
    expect($("[data-iniciar-limpeza]")).toBeNull();
    expect(texto($("[data-faixa-desfazer]"))).toContain("Limpeza iniciada");
  });

  it("Desfazer volta a sem início: a câmera em Antes e o 'Iniciar limpeza' de volta (a gravação sobe junto)", async () => {
    await abrirEquipamento();
    await clicar($("[data-camera-equipamento] button"));
    await cameraPronta();
    await disparar();
    await clicar($("[data-concluir-camera]"));
    await esperarAte(() => camera() === "DEPOIS", "iniciou");
    await clicar([...$("[data-faixa-desfazer]")!.querySelectorAll("button")].find((b) => texto(b) === "Desfazer"));
    await esperarAte(() => camera() === "ANTES", "a câmera de volta em Antes");
    expect((await fila()).map((o) => [o.tipo, o.dados ?? null])).toEqual([["foto", expect.anything()], ["iniciarLimpeza", null], ["iniciarLimpeza", { desfazer: true }]]);
    expect(texto($("[data-iniciar-limpeza]"))).toBe("Iniciar limpeza");
  });

  it("fechar no X não inicia; abaixo do mínimo do tipo (2 de antes) o Pronto também não", async () => {
    await abrirEquipamento();
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    await disparar();
    await clicar($("[data-fechar-camera]"));
    await esperar();
    expect((await fila()).map((o) => o.tipo)).toEqual(["foto"]);
    expect(camera()).toBe("ANTES");
    if (root) act(() => root!.unmount());
    caixa.remove(); document.body.innerHTML = ""; root = null;
    banco.fechar(); (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uT"); motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
    minimas = { antes: 2, depois: 1 };
    await abrirEquipamento();
    await clicar($("[data-tirar-foto-antes] button"));
    await cameraPronta();
    await disparar();
    await clicar($("[data-concluir-camera]"));
    await esperar();
    expect((await fila()).map((o) => o.tipo)).toEqual(["foto"]);
    expect(texto($("[data-tirar-foto-antes]"))).toBe("Tirar foto de antes");
  });

  it("câmera do celular (sem câmera ao vivo): cada foto volta à tela e não inicia sozinha (o técnico pode tirar mais de antes)", async () => {
    aoVivo = false; ligarAparelho();
    await abrirEquipamento();
    const input = $("[data-tirar-foto-antes] input[data-foto-input]")!;
    await act(async () => {
      Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1, 2, 3])], "foto.jpg", { type: "image/jpeg" })] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await esperarAte(() => !!$("[data-iniciar-limpeza]"), "o passo Iniciar limpeza");
    expect((await fila()).map((o) => o.tipo)).toEqual(["foto"]);
  });

  it("a operação: o desfazer é aceito (estrito) e, no aparelho, volta a sem início", () => {
    const base = { id: "8a6e0b7e-4f1c-4d7a-9a52-2b1f0c3d4e5f", atividadeId: "aA", equipamentoId: "eqA", tipo: "iniciarLimpeza" };
    expect(operacaoSchema.safeParse(base).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dados: { desfazer: true } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dados: { desfazer: false } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dados: { desfazer: true, em: "x" } }).success).toBe(false);
    const op = (o: object, seq: number) => ({ seq, criadoEm: "2026-11-12T14:00:00.000Z", estado: "pendente", tentativas: 0, ...base, ...o }) as unknown as OperacaoFila;
    const limpeza = (ops: OperacaoFila[]) => estadoDaAtividade(retratoEquip(), ops).equipamentos[0].limpezaIniciadaEm ?? null;
    expect(limpeza([op({ em: "2026-11-12T14:05:00.000Z" }, 1)])).toBe("2026-11-12T14:05:00.000Z");
    expect(limpeza([op({ em: "2026-11-12T14:05:00.000Z" }, 1), op({ dados: { desfazer: true } }, 2)])).toBeNull();
    expect(limpeza([op({ em: "2026-11-12T14:05:00.000Z" }, 1), op({ dados: { desfazer: true } }, 2), op({ em: "2026-11-12T14:09:00.000Z" }, 3)])).toBe("2026-11-12T14:09:00.000Z");
  });
});

describe("d) a medição vale ao digitar", () => {
  it("digitou a última medição sem sair do campo: depois da pausa, grava e o 'Falta 1' some", async () => {
    itens = [ok("i1", "Limpeza dos filtros", 1), med("iCor", "Corrente", "A", 2)];
    respostas = { i1: { status: "OK", observacao: null, valor: null } };
    await abrirEquipamento();
    await clicar($("[data-etapa='checklist']"));
    const campo = $<HTMLInputElement>("[data-item='iCor'] input[data-campo-medicao]")!;
    expect(texto($("[data-concluir-equipamento]"))).toContain("Falta 1");
    await digitar(campo, "6,8");
    expect(document.activeElement).toBe(campo);
    await esperarAte(async () => (await fila()).some((o) => o.tipo === "resposta"), "a medição gravada");
    expect((await fila()).filter((o) => o.tipo === "resposta").map((o) => [o.itemId, o.dados])).toEqual([["iCor", { valor: 6.8 }]]);
    await esperarAte(() => !texto($("[data-concluir-equipamento]")).includes("Falta"), "o Falta 1 sumiu");
    expect(document.activeElement).toBe(campo);
    expect(campo.value).toBe("6,8");
    // sair do campo com o mesmo número não grava de novo
    await act(async () => { campo.blur(); });
    await esperar();
    expect((await fila()).filter((o) => o.tipo === "resposta")).toHaveLength(1);
  });

  it("número inválido ou campo apagado só contam ao sair do campo (com o aviso de sempre)", async () => {
    itens = [med("iCor", "Corrente", "A", 1)];
    await abrirEquipamento();
    await clicar($("[data-etapa='checklist']"));
    const campo = $<HTMLInputElement>("[data-item='iCor'] input[data-campo-medicao]")!;
    await digitar(campo, "6,8,1");
    await new Promise((r) => setTimeout(r, 700)); await esperar();
    expect((await fila()).filter((o) => o.tipo === "resposta")).toHaveLength(0);
    await act(async () => { campo.blur(); }); await esperar();
    expect(texto($("[data-item='iCor']"))).toContain("Número inválido");
  });
});

describe("24/12: o sinal de menos (o teclado de números do iPhone não tem)", () => {
  const gravadas = async () => (await fila()).filter((o) => o.tipo === "resposta").map((o) => o.dados);
  const sinal = (id: string) => $(`[data-item='${id}'] [data-sinal-de-menos]`);
  it("na câmara fria: antes ou depois do número, um toque; na corrente e no insuflamento não aparece", async () => {
    itens = [med("iCam", "Temperatura da câmara ao chegar", "°C", 1), med("iIns", "Temperatura de insuflamento", "°C", 2), med("iCor", "Corrente", "A", 3)];
    await abrirEquipamento();
    await clicar($("[data-etapa='checklist']"));
    expect([!!sinal("iCam"), !!sinal("iIns"), !!sinal("iCor")]).toEqual([true, false, false]);
    const campo = $<HTMLInputElement>("[data-item='iCam'] input[data-campo-medicao]")!;
    await clicar(sinal("iCam"));
    expect([campo.value, document.activeElement === campo, sinal("iCam")!.getAttribute("aria-pressed")]).toEqual(["-", true, "true"]);
    await new Promise((r) => setTimeout(r, 700)); await esperar();
    expect(await gravadas()).toEqual([]); // só o sinal não é resposta
    await digitar(campo, "-18");
    await esperarAte(async () => (await gravadas()).length === 1, "gravou");
    await act(async () => { campo.blur(); }); await esperar();
    await clicar(sinal("iCam")); // já gravado: troca e grava na hora
    await esperarAte(async () => (await gravadas()).at(-1)?.valor === 18, "trocou o sinal");
    expect(campo.value).toBe("18");
  });
  it("só o sinal, sem número: ao sair, o campo volta a vazio, sem erro e sem gravar", async () => {
    itens = [med("iCam", "Temperatura interna da câmara", "°C", 1)];
    await abrirEquipamento();
    await clicar($("[data-etapa='checklist']"));
    await clicar(sinal("iCam"));
    const campo = $<HTMLInputElement>("[data-item='iCam'] input[data-campo-medicao]")!;
    await act(async () => { campo.blur(); }); await esperar();
    expect(campo.value).toBe("");
    expect(texto($("[data-item='iCam']"))).not.toContain("inválido");
    expect(await gravadas()).toEqual([]);
  });
});

describe("e) a busca de materiais abre com o estoque do veículo", () => {
  it("o que está no veículo: saldo positivo, por nome; sem saldo (controle desligado): nada", () => {
    expect(estoqueDoVeiculo(CATALOGO).map((p) => p.id)).toEqual(["pFita", "pGas"]);
    expect(estoqueDoVeiculo(CATALOGO.map((p) => ({ ...p, saldo: null })))).toEqual([]);
    expect(estoqueDoVeiculo(CATALOGO, 1).map((p) => p.id)).toEqual(["pFita"]);
  });

  it("no Concluir, 'Adicionar material' já lista o veículo (um toque acrescenta); ao digitar, a busca de sempre", async () => {
    await montar(retratoMateriais(), "/tecnico?ver=os&a=aA", "os", CATALOGO);
    if (!$("[data-acao-principal='concluir']") && !$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
    await clicar($("[data-acao-principal='concluir']") ?? $("[data-concluir-atividade]"));
    await esperarAte(() => !!$("[data-buscar-material]"), "o passo Materiais");
    await clicar($("[data-buscar-material]"));
    await esperarAte(() => !!$("[data-busca-catalogo]"), "a busca");
    expect(texto($("[data-titulo-no-veiculo]"))).toBe("No veículo");
    expect($$("[data-resultados-material] [data-produto]").map((b) => b.getAttribute("data-produto"))).toEqual(["pFita", "pGas"]);
    expect($$("[data-saldo-veiculo]").map((s) => texto(s))).toEqual(["12 un no veículo", "3,5 kg no veículo"]);
    await digitar($("[data-busca-material]"), "cabo");
    expect($("[data-titulo-no-veiculo]")).toBeNull();
    expect($$("[data-resultados-material] [data-produto]").map((b) => b.getAttribute("data-produto"))).toEqual(["pCabo"]);
    await digitar($("[data-busca-material]"), "");
    await clicar($("[data-produto='pGas']"));
    expect($("[data-linha-material-padrao='geral|pGas']")).toBeTruthy();
  });

  it("na aba Materiais, o 'Adicionar material' também abre com o veículo", async () => {
    await montar(retratoMateriais(), "/tecnico?ver=os&a=aA", "os", CATALOGO);
    const abrirAdicionar = $("[data-adicionar-material]") ?? [...document.body.querySelectorAll("button")].find((b) => texto(b) === "Adicionar material");
    if (!abrirAdicionar) { const aba = [...document.body.querySelectorAll("button,[role=tab]")].find((b) => /^Materiais/.test(texto(b))); await clicar(aba); }
    await clicar($("[data-adicionar-material]") ?? [...document.body.querySelectorAll("button")].find((b) => texto(b) === "Adicionar material"));
    await esperarAte(() => !!$("[data-modal-material]"), "o Adicionar material");
    expect(texto($("[data-titulo-no-veiculo]"))).toBe("No veículo");
    expect($$("[data-modal-material] [data-produto]").map((b) => b.getAttribute("data-produto"))).toEqual(["pFita", "pGas"]);
  });
});
