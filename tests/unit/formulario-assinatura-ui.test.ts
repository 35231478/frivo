// @vitest-environment happy-dom
/**
 * A pergunta ASSINATURA do formulário: "Assinar" abre o quadro (como no aceite), o desenho fica na resposta e, sem
 * sinal, vai para a fila do aparelho. A resposta antiga, só com o nome, continua aparecendo.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MSG_LEMBRETE_FOTO_PROBLEMA } from "@/lib/tecnico/situacao-equipamento";
import type { RegrasSituacao } from "@/lib/tecnico/regras-situacao";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
let quadroVazio = true;
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  class QuadroFalso extends React.Component<any> {
    getCanvas() { return document.createElement("canvas"); }
    isEmpty() { return quadroVazio; }
    clear() { quadroVazio = true; }
    toData() { return []; }
    fromData() {}
    render() { return React.createElement("canvas", this.props.canvasProps); }
  }
  return { default: QuadroFalso };
});
vi.mock("@/lib/assinatura-quadro", async (original) => ({ ...(await original<object>()), exportarAssinatura: () => PNG }));

const MEIO_DIA = Date.parse("2026-12-06T15:00:00.000Z");
const ok = (id: string, texto: string, ordem: number, extra: Record<string, unknown> = {}) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null, ...extra });
const r = (status: string | null, extra: Record<string, unknown> = {}) => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...extra });
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const OBRIGATORIA: RegrasSituacao = { situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" };
let itens: ReturnType<typeof ok>[] = [];
let respostasEqA: Record<string, unknown> = {};
let eqA: Record<string, unknown> = {};
let regras: RegrasSituacao | undefined = OBRIGATORIA;
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 101", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Serviço", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: "2026-12-06", hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Demo", telefone: null, unidade: "Matriz", endereco: "Rua Demo, 1", rota: null, descricao: "Serviço", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Serviço", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [], fotosGeraisOutras: 0,
    ...(regras && { regrasSituacao: regras }),
    equipamentos: [
      { vinculoId: "v-eqA", feito: false, observacao: null, equipamento: equip("eqA", "Split Sala 101"), itens, respostas: respostasEqA, fotos: [], formulario: null, faltas: vazio, completo: false, ...eqA },
      { vinculoId: "v-eqB", feito: false, observacao: null, equipamento: equip("eqB", "Split Sala 102"), itens, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 101"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 102"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: itens }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
let respostaConfirmar = true;
let confirmar: ReturnType<typeof vi.fn>;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  itens = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
  respostasEqA = {}; eqA = {}; regras = OBRIGATORIA; respostaConfirmar = true;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  const avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
  confirmar = vi.fn(async () => respostaConfirmar);
  vi.spyOn(avisos, "confirmar").mockImplementation(confirmar as never);
});
afterEach(async () => {
  const { fecharDesfazer } = await import("@/components/tecnico/desvincular");
  act(() => fecharDesfazer());
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const fila = () => banco.fila();
async function abrir() {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: `${v.a}-${v.e}`, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA&e=eqA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "tela aberta");
  await esperar();
  await clicar($("[data-etapa=checklist]"));
}
async function escrever(campo: HTMLTextAreaElement | HTMLInputElement, v: string) {
  const proto = campo instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(campo, v);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); campo.blur(); });
  await esperar();
}


const FORM = (respostas: Record<string, unknown> = {}) => ({ id: "fv", nome: "Laudo", obrigatorioConcluir: false, campos: [
  { id: "c1", label: "Assinatura do responsável", tipo: "ASSINATURA", obrigatorio: true, ordem: 0, opcoes: null, ativo: true },
], respostas });
const campo = () => $("[data-campo-form=c1] [data-campo-assinatura]")!;
const doForm = async () => JSON.stringify((await fila()).filter((o: any) => (o.op ?? o).tipo === "formulario"));

describe("pergunta Assinatura no app, sem sinal", () => {
  it("Assinar abre o quadro; o desenho e o nome entram na fila e aparecem na pergunta", async () => {
    itens = []; quadroVazio = true; eqA = { formulario: FORM() };
    await abrir();
    expect(campo().getAttribute("data-campo-assinatura")).toBe("vazia");
    await clicar(campo().querySelector("[data-abrir-quadro]"));
    expect(texto($("[data-modal] h3"))).toBe("Assinatura do responsável");
    // sem desenho: o aviso fica no quadro e nada é gravado
    await clicar($("[data-usar-assinatura]"));
    expect(texto($("[data-erro-quadro]"))).toBe("Falta assinar no quadro.");
    expect(await doForm()).toBe("[]");
    quadroVazio = false;
    await escrever($<HTMLInputElement>("[data-nome-quadro]")!, "Maria Souza");
    await clicar($("[data-usar-assinatura]"));
    await esperarAte(() => campo().getAttribute("data-campo-assinatura") === "assinada", "assinada");
    expect($("[data-quadro-assinatura]")).toBeNull();
    expect(campo().querySelector("img")!.getAttribute("src")).toBe(PNG);
    expect(texto(campo())).toContain("Maria Souza");
    expect(await doForm()).toContain(PNG);
    expect(await doForm()).toContain('"resposta":"Maria Souza"');
  });

  it("a resposta antiga, só com o nome, aparece como texto e pode ser assinada", async () => {
    itens = []; quadroVazio = false; eqA = { formulario: FORM({ c1: { resposta: "João Lima", arquivoUrl: "João Lima" } }) };
    await abrir();
    expect(campo().getAttribute("data-campo-assinatura")).toBe("nome");
    expect(campo().querySelector("img")).toBeNull();
    await clicar(campo().querySelector("[data-abrir-quadro]"));
    expect($<HTMLInputElement>("[data-nome-quadro]")!.value).toBe("João Lima");
    await clicar($("[data-usar-assinatura]"));
    await esperarAte(() => campo().getAttribute("data-campo-assinatura") === "assinada", "assinada");
    expect(texto(campo())).toContain("João Lima");
  });

  it("Remover apaga o desenho e o nome", async () => {
    itens = []; eqA = { formulario: FORM({ c1: { resposta: "", arquivoUrl: PNG } }) };
    await abrir();
    await clicar(campo().querySelector("[data-remover-assinatura]"));
    await esperarAte(() => campo().getAttribute("data-campo-assinatura") === "vazia", "removida");
    expect(await doForm()).toContain('"arquivoUrl":null');
  });
});
