// @vitest-environment happy-dom
/**
 * P-10 (varredura do app, g3-11; aprovada pelo Edione 08/12): o equipamento em Atenção ou Parado tem UMA caixa de
 * texto, na tela, com o banco do aparelho e o motor reais (sem sinal):
 *  - Normal ou sem situação: só "Observação (opcional)";
 *  - Atenção/Parado: só "O que está acontecendo" (grava em `necessidade`, como antes);
 *  - a observação já escrita, com o "O que está acontecendo" vazio: a caixa única mostra esse texto e grava na
 *    observação (nada copia, nada apaga), e ele já conta como a descrição (não entra no "Faltam N");
 *  - quem já escreveu nas duas vê as duas; o não atendido continua com o motivo.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { REGRAS_SITUACAO_PADRAO } from "@/lib/tecnico/regras-situacao";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-12-08T15:00:00.000Z");
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const r = (status: string) => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null });
const VISTORIA = { id: "tv", nome: "Vistoria", cor: "#555555", etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false };
let tipoOs: unknown = null;
let eqA: Record<string, unknown> = {};
let bloqueada = false;
const itens = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 101", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Serviço", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: "2026-12-08", hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Demo", telefone: null, unidade: "Matriz", endereco: "Rua Demo, 1", rota: null, descricao: "Serviço", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Serviço", status: bloqueada ? "CONCLUIDA" : "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [], fotosGeraisOutras: 0, regrasSituacao: REGRAS_SITUACAO_PADRAO,
    equipamentos: [
      { vinculoId: "v-eqA", feito: true, observacao: null, equipamento: equip("eqA", "Split Sala 101"), itens, respostas: { i1: r("OK"), i2: r("OK") }, fotos: [], formulario: null, faltas: vazio, completo: true, ...eqA },
      { vinculoId: "v-eqB", feito: false, observacao: null, equipamento: equip("eqB", "Split Sala 102"), itens, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 101"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 102"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: itens }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  tipoOs = null; eqA = {}; bloqueada = false;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  const avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
  vi.spyOn(avisos, "confirmar").mockImplementation(async () => false);
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const fila = async (tipo: string) => (await banco.fila()).filter((o) => o.tipo === tipo).map((o: any) => o.dados);
const bloco = () => $("[data-situacao-equip=checklist]")!;
const opcao = (s: string) => bloco().querySelector<HTMLButtonElement>(`[data-situacao=${s}]`)!;
/** As caixas de texto da aba Checklist (a vistoria e o antes e depois automático têm a observação nela, junto da Situação) */
const caixas = () => $$("[data-painel-etapa=checklist] textarea").map((t) => t.closest("[data-o-que-acontece]") ? `O que está acontecendo (${t.closest("[data-o-que-acontece]")!.getAttribute("data-o-que-acontece")})` : t.closest("[data-secao=observacao-equipamento]") ? "Observação" : "outra");
const caixaUnica = () => bloco().querySelector<HTMLTextAreaElement>("[data-o-que-acontece] textarea")!;

async function abrir() {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA&e=eqA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "tela aberta");
  await esperar();
}
async function escrever(campo: HTMLTextAreaElement, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, v);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); campo.blur(); });
  await esperar();
}

describe("P-10: uma caixa de texto só no equipamento", () => {
  it("vistoria (as duas no Checklist): sem situação e em Normal, só a observação; em Atenção e Parado, só o que está acontecendo", async () => {
    tipoOs = VISTORIA;
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    expect(caixas()).toEqual(["Observação"]);
    await clicar(opcao("COM_RESTRICAO"));
    await esperarAte(() => opcao("COM_RESTRICAO").getAttribute("aria-pressed") === "true", "Atenção escolhida");
    expect(caixas()).toEqual(["O que está acontecendo (necessidade)"]);
    // grava em `necessidade`, como antes (a coluna que o escritório e o relatório leem)
    await escrever(caixaUnica(), "dreno entupido");
    expect((await fila("situacaoEquipamento")).at(-1)).toEqual({ necessidade: "dreno entupido", antes: { situacao: "COM_RESTRICAO", necessidade: null } });
    expect(await fila("equipamento")).toEqual([]);
    await clicar(opcao("PARADO"));
    await esperarAte(() => opcao("PARADO").getAttribute("aria-pressed") === "true", "Parado escolhido");
    expect(caixas()).toEqual(["O que está acontecendo (necessidade)"]);
    expect(caixaUnica().value).toBe("dreno entupido");
    // Normal: a caixa do problema some (o texto fica guardado) e volta a observação
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => opcao("FUNCIONANDO").getAttribute("aria-pressed") === "true", "Normal escolhido");
    expect(caixas()).toEqual(["Observação"]);
  });

  it("g3-11: com a observação já escrita, Atenção não pede o mesmo de novo — a caixa única traz o texto e grava nele", async () => {
    tipoOs = VISTORIA;
    eqA = { observacao: "Dreno com pouca inclinação" };
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    expect(caixas()).toEqual(["Observação"]);
    await clicar(opcao("COM_RESTRICAO"));
    await esperarAte(() => opcao("COM_RESTRICAO").getAttribute("aria-pressed") === "true", "Atenção escolhida");
    expect(caixas()).toEqual(["O que está acontecendo (observacao)"]);
    expect(caixaUnica().value).toBe("Dreno com pouca inclinação");
    // o texto já descreve: nada falta no equipamento (antes, "O que está acontecendo" entrava no "Faltam N")
    expect($("[data-rodape-equipamento] [data-faltam]")).toBeNull();
    // editar grava na observação (o texto fica onde foi escrito; nada copia para a outra coluna)
    await escrever(caixaUnica(), "Dreno com pouca inclinação, água no forro");
    expect(await fila("equipamento")).toEqual([{ observacao: "Dreno com pouca inclinação, água no forro" }]);
    expect((await fila("situacaoEquipamento")).map((d) => Object.keys(d).filter((k) => k !== "antes"))).toEqual([["situacao"]]);
    // de volta a Normal: a mesma observação, na caixa de sempre
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => opcao("FUNCIONANDO").getAttribute("aria-pressed") === "true", "Normal escolhido");
    expect(caixas()).toEqual(["Observação"]);
    expect($<HTMLTextAreaElement>("[data-secao=observacao-equipamento] textarea")!.value).toBe("Dreno com pouca inclinação, água no forro");
  });

  it("nada se perde: quem já escreveu nas duas vê as duas", async () => {
    tipoOs = VISTORIA;
    eqA = { observacao: "Dreno com pouca inclinação", situacao: "COM_RESTRICAO", necessidade: "refazer o caimento do dreno" };
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    expect(caixas().sort()).toEqual(["O que está acontecendo (necessidade)", "Observação"]);
    expect(caixaUnica().value).toBe("refazer o caimento do dreno");
    expect($<HTMLTextAreaElement>("[data-secao=observacao-equipamento] textarea")!.value).toBe("Dreno com pouca inclinação");
  });

  it("o antes e depois automático (padrão de fábrica): as duas no Checklist, uma caixa só", async () => {
    eqA = { observacao: "Dreno com pouca inclinação", situacao: "COM_RESTRICAO" };
    await abrir();
    expect($("[data-etapa=depois]")).toBeNull();
    expect(caixas()).toEqual(["O que está acontecendo (observacao)"]);
    expect(caixaUnica().value).toBe("Dreno com pouca inclinação");
  });

  it("Antes / Checklist / Depois (em abas): em Atenção a aba Depois fica sem a caixa da observação vazia; em Normal ela volta", async () => {
    tipoOs = { id: "ta", nome: "Preventiva", cor: "#555555", etapasEquipamento: "ANTES_DEPOIS_ABAS", abaMateriais: true, checklistGeral: true };
    eqA = { situacao: "PARADO", necessidade: "compressor não parte" };
    await abrir();
    expect($("[data-etapa=depois]")).not.toBeNull();
    expect($("[data-painel-etapa=depois] [data-secao=observacao-equipamento]")).toBeNull();
    expect($<HTMLTextAreaElement>("[data-painel-etapa=checklist] [data-o-que-acontece=necessidade] textarea")!.value).toBe("compressor não parte");
    await clicar($("[data-etapa=checklist]"));
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => !!$("[data-painel-etapa=depois] [data-secao=observacao-equipamento]"), "observação de volta");
    expect($("[data-o-que-acontece]")).toBeNull();
  });

  it("não atendido: a observação é o motivo, sem a Situação (como antes)", async () => {
    eqA = { feito: false, completo: false, respostas: {}, observacao: "sala trancada", situacao: "COM_RESTRICAO" };
    await abrir();
    expect($("[data-situacao-equip]")).toBeNull();
    expect($("[data-secao=observacao-equipamento]")!.textContent).toContain("Motivo do não atendido");
  });
});
