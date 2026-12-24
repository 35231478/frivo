// @vitest-environment happy-dom
/**
 * App do técnico — a SITUAÇÃO e O QUE PRECISA do equipamento, na tela, com o banco do aparelho e o motor reais (sem
 * sinal): o seletor no fim do Checklist (e, na vistoria, também na aba Fotos), a sugestão pelo checklist que o técnico
 * troca, o "O que precisa" com o Ditar, a fila, e nada disso trava o Concluir.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-12-06T15:00:00.000Z");
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const r = (status: string, observacao: string | null = null) => ({ status, observacao, valor: null, unidade: null, audio: false, audioId: null });
const VISTORIA = { id: "tv", nome: "Vistoria", cor: "#555555", etapasEquipamento: "FOTOS", abaMateriais: false, checklistGeral: false };
let tipoOs: unknown = null;
let respostasEqA: Record<string, unknown> = {};
let completoEqA = false;
let eqA: Record<string, unknown> = {};
let bloqueada = false;
const itens = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 101", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Serviço", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: "2026-12-06", hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Demo", telefone: null, unidade: "Matriz", endereco: "Rua Demo, 1", rota: null, descricao: "Serviço", equipamentos: 2, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Serviço", status: bloqueada ? "CONCLUIDA" : "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [], fotosGeraisOutras: 0,
    equipamentos: [
      { vinculoId: "v-eqA", feito: completoEqA, observacao: null, equipamento: equip("eqA", "Split Sala 101"), itens, respostas: respostasEqA, fotos: [], formulario: null, faltas: vazio, completo: completoEqA, ...eqA },
      { vinculoId: "v-eqB", feito: false, observacao: null, equipamento: equip("eqB", "Split Sala 102"), itens, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false },
    ],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 101"), tipoEquipamentoId: "te1", qr: null }, { ...equip("eqB", "Split Sala 102"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: itens }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

/** O reconhecimento de voz do aparelho, de mentira (o mesmo do teste do Ditar) */
class ReconhecedorFalso {
  static ultimo: ReconhecedorFalso | null = null;
  lang = ""; interimResults = false; continuous = true;
  onresult: ((e: any) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: any) => void) | null = null;
  constructor() { ReconhecedorFalso.ultimo = this; }
  start() { /* ouvindo */ }
  stop() { this.onend?.(); }
  falar(t: string) { this.onresult?.({ results: [[{ transcript: t }]] }); }
}

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
let sinal = false;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  tipoOs = null; respostasEqA = {}; completoEqA = false; eqA = {}; bloqueada = false; sinal = false;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => sinal });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  const avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
  vi.spyOn(avisos, "confirmar").mockImplementation(async () => true);
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
  delete (window as any).SpeechRecognition;
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const situacoes = async () => (await banco.fila()).filter((o) => o.tipo === "situacaoEquipamento").map((o: any) => ({ equipamentoId: o.equipamentoId, ...o.dados }));
const bloco = (onde = "checklist") => $(`[data-situacao-equip=${onde}]`)!;
const opcao = (s: string, onde = "checklist") => bloco(onde).querySelector<HTMLButtonElement>(`[data-situacao=${s}]`)!;
const estado = (onde = "checklist") => [...bloco(onde).querySelectorAll<HTMLElement>("[data-situacao]")].map((b) => [b.getAttribute("data-situacao"), b.getAttribute("aria-pressed"), b.hasAttribute("data-sugerida")]);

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

describe("o seletor no fim do Checklist", () => {
  it("Antes / Checklist / Depois: a Situação fecha a aba Checklist (e só ela); sem escolha, a sugestão pelo checklist", async () => {
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    const painel = $("[data-painel-etapa=checklist]")!;
    expect(painel.lastElementChild!.getAttribute("data-situacao-equip")).toBe("checklist");
    expect($$("[data-situacao-equip]")).toHaveLength(1);
    expect($("[data-painel-etapa=antes] [data-situacao-equip]")).toBeNull();
    expect($("[data-painel-etapa=depois] [data-situacao-equip]")).toBeNull();
    expect(texto(bloco().querySelector("h2"))).toBe("Situação");
    expect([...bloco().querySelectorAll("[data-situacao]")].map((b) => texto(b.firstElementChild))).toEqual(["Normal", "Atenção", "Parado"]);
    // um vocabulário só: as palavras do relatório e do escritório, nenhuma outra
    expect(texto(bloco())).not.toMatch(/Funcionando|Com restrição/);
    // nada em atenção: a sugestão é Normal, marcada como sugestão (nada escolhido)
    expect(estado()).toEqual([["FUNCIONANDO", "false", true], ["COM_RESTRICAO", "false", false], ["PARADO", "false", false]]);
    expect([...opcao("FUNCIONANDO").children].map((s) => texto(s))).toEqual(["Normal", "Sugestão"]);
    expect(opcao("FUNCIONANDO").getAttribute("aria-label")).toBe("Normal, sugestão pelo checklist");
    // padrão visual: sem borda tracejada, sem cor chapada, sem frase de instrução
    expect(bloco().innerHTML).not.toMatch(/dashed|bg-success|bg-atencao\b|text-white/);
    expect(texto(bloco())).not.toMatch(/Selecione|Escolha|Informe/);
    expect((await situacoes())).toEqual([]); // a sugestão só aparece: nada vai para a fila
  });

  it("algum item em Atenção: sugere Atenção; o técnico troca, desmarca (volta à sugestão) e a fila leva o que ele via", async () => {
    respostasEqA = { i1: r("OK"), i2: r("ATENCAO", "bandeja com lodo") };
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    expect(estado()).toEqual([["FUNCIONANDO", "false", false], ["COM_RESTRICAO", "false", true], ["PARADO", "false", false]]);
    expect([...opcao("COM_RESTRICAO").children].map((s) => texto(s))).toEqual(["Atenção", "Sugestão"]);
    expect(opcao("COM_RESTRICAO").getAttribute("aria-label")).toBe("Atenção, sugestão pelo checklist");
    expect(opcao("PARADO").hasAttribute("data-sugerida")).toBe(false); // Parado nunca é sugerido
    await clicar(opcao("PARADO"));
    await esperarAte(() => opcao("PARADO").getAttribute("aria-pressed") === "true", "Parado escolhido");
    expect(estado()).toEqual([["FUNCIONANDO", "false", false], ["COM_RESTRICAO", "false", false], ["PARADO", "true", false]]);
    expect(bloco().querySelector("[data-rotulo-sugestao]")).toBeNull();
    // Hotfix iPhone: o escolhido com a cor do que significa (Parado vermelho), letra branca e o check; os outros neutros
    expect(opcao("PARADO").className).toMatch(/\bbg-atrasado\b.*\btext-white\b/);
    expect(opcao("PARADO").querySelector("[data-check-escolhido]")).not.toBeNull();
    for (const s of ["FUNCIONANDO", "COM_RESTRICAO"]) {
      expect(opcao(s).className).toMatch(/\bbg-white\b/);
      expect(opcao(s).className).not.toMatch(/text-white/);
      expect(opcao(s).querySelector("[data-check-escolhido]")).toBeNull();
    }
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => opcao("FUNCIONANDO").getAttribute("aria-pressed") === "true", "Normal escolhido");
    // P-15: Normal escolhido em cinza escuro (só Atenção e Parado com cor)
    expect(opcao("FUNCIONANDO").className).toMatch(/\bbg-ink\b.*\btext-white\b/);
    expect(opcao("FUNCIONANDO").className).not.toMatch(/\bbg-ok\b/);
    expect(opcao("PARADO").className).not.toMatch(/bg-atrasado|text-white/);
    await clicar(opcao("FUNCIONANDO")); // tocar na escolhida desmarca
    await esperarAte(() => opcao("COM_RESTRICAO").hasAttribute("data-sugerida"), "sugestão de volta");
    expect(await situacoes()).toEqual([
      { equipamentoId: "eqA", situacao: "PARADO", antes: { situacao: null, necessidade: null } },
      { equipamentoId: "eqA", situacao: "FUNCIONANDO", antes: { situacao: "PARADO", necessidade: null } },
      { equipamentoId: "eqA", situacao: null, antes: { situacao: "FUNCIONANDO", necessidade: null } },
    ]);
  });

  it("consertado na visita: de Parado para Normal, o defeito escrito vira a observação Resolvido, à vista", async () => {
    respostasEqA = { i1: r("OK"), i2: r("OK") }; eqA = { situacao: "PARADO", necessidade: "Compressor em curto" };
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    await clicar(opcao("FUNCIONANDO"));
    await esperarAte(() => opcao("FUNCIONANDO").getAttribute("aria-pressed") === "true", "Normal escolhido");
    expect(await situacoes()).toEqual([{ equipamentoId: "eqA", situacao: "FUNCIONANDO", necessidade: null, antes: { situacao: "PARADO", necessidade: "Compressor em curto" } }]);
    await esperarAte(() => ($("[data-secao=observacao-equipamento] textarea") as HTMLTextAreaElement | null)?.value === "Resolvido: Compressor em curto", "a observação com o defeito resolvido");
  });

  // Item 9 (A33): o antigo "O que precisa" (sempre à vista, 1 linha) virou "O que está acontecendo", que só abre em
  // Atenção/Parado e cresce com o texto; o resto (grava ao sair, Ditar, 300) continua igual
  it("'O que está acontecendo': abre em Atenção, grava ao sair, com o Ditar (com sinal)", async () => {
    sinal = true;
    (window as any).SpeechRecognition = ReconhecedorFalso;
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    expect(bloco().querySelector("textarea")).toBeNull(); // sem escolha (sugestão Normal): a caixa não aparece
    await clicar(opcao("COM_RESTRICAO"));
    await esperarAte(() => !!bloco().querySelector("[data-o-que-acontece]"), "caixa aberta");
    const campo = bloco().querySelector<HTMLTextAreaElement>("textarea[aria-label='O que está acontecendo']")!;
    expect(campo.getAttribute("rows")).toBe("2");
    expect(campo.hasAttribute("data-cresce")).toBe(true);
    expect(campo.getAttribute("maxlength")).toBe("300");
    await escrever(campo, " troca do capacitor ");
    await esperarAte(() => campo.value === "troca do capacitor", "gravado");
    // o Ditar soma ao que já está escrito e grava ao terminar
    const ditar = bloco().querySelector<HTMLButtonElement>("[data-ditar]")!;
    // g2-47: só o ícone do microfone; o nome do campo vai no aria-label
    expect(texto(ditar)).toBe("");
    expect(ditar.getAttribute("aria-label")).toBe("Ditar: O que está acontecendo");
    await clicar(ditar);
    await act(async () => { ReconhecedorFalso.ultimo!.falar("e limpeza do dreno"); });
    await act(async () => { ReconhecedorFalso.ultimo!.stop(); });
    await esperar();
    expect(await situacoes()).toEqual([
      { equipamentoId: "eqA", situacao: "COM_RESTRICAO", antes: { situacao: null, necessidade: null } },
      { equipamentoId: "eqA", necessidade: "troca do capacitor", antes: { situacao: "COM_RESTRICAO", necessidade: null } },
      { equipamentoId: "eqA", necessidade: "troca do capacitor e limpeza do dreno", antes: { situacao: "COM_RESTRICAO", necessidade: "troca do capacitor" } },
    ]);
  });

  it("opcional: o Concluir não muda (nem 'Faltam N') e concluir sem escolher funciona", async () => {
    respostasEqA = { i1: r("OK"), i2: r("OK") }; completoEqA = true;
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    const antes = texto($("[data-concluir-equipamento]"));
    expect(antes).toMatch(/^Próximo equipamento\s*2 de 2/); // A18: completo, o botão leva ao próximo (com a posição numa linha)
    await clicar(opcao("PARADO"));
    await esperarAte(() => opcao("PARADO").getAttribute("aria-pressed") === "true", "Parado");
    expect(texto($("[data-concluir-equipamento]"))).toBe(antes);
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => window.location.search.includes("e=eqB"), "foi ao próximo");
  });

  it("não atendido: sem a Situação (o motivo diz tudo); atividade concluída: só leitura", async () => {
    eqA = { observacao: "sala trancada" };
    await abrir();
    expect($("[data-situacao-equip]")).toBeNull();
    act(() => root!.unmount()); root = null; caixa.remove();
    eqA = { situacao: "COM_RESTRICAO", necessidade: "limpar o dreno" }; bloqueada = true;
    await abrir();
    await clicar($("[data-etapa=checklist]"));
    expect(estado()).toEqual([["FUNCIONANDO", "false", false], ["COM_RESTRICAO", "true", false], ["PARADO", "false", false]]);
    expect([...bloco().querySelectorAll<HTMLButtonElement>("[data-situacao]")].every((b) => b.disabled)).toBe(true);
    expect(bloco().querySelector<HTMLTextAreaElement>("textarea")!.disabled).toBe(true);
    expect(bloco().querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("limpar o dreno");
  });
});

describe("vistoria: também na aba Fotos", () => {
  it("a Situação aparece na aba Fotos e no fim do Checklist; a escolha numa vale na outra", async () => {
    tipoOs = VISTORIA;
    respostasEqA = { i2: r("ATENCAO", "bandeja com lodo") };
    await abrir();
    expect($$("[data-etapa]").map((b) => b.getAttribute("data-etapa"))).toEqual(["fotos", "checklist"]);
    expect($("[data-painel-etapa=fotos] [data-situacao-equip=fotos]")).toBeTruthy();
    expect($("[data-painel-etapa=checklist]")!.lastElementChild!.getAttribute("data-situacao-equip")).toBe("checklist");
    expect(estado("fotos")).toEqual([["FUNCIONANDO", "false", false], ["COM_RESTRICAO", "false", true], ["PARADO", "false", false]]);
    await clicar(opcao("PARADO", "fotos"));
    await esperarAte(() => opcao("PARADO", "checklist").getAttribute("aria-pressed") === "true", "vale no checklist");
    const campo = bloco("fotos").querySelector<HTMLTextAreaElement>("textarea")!;
    await escrever(campo, "troca do compressor");
    await esperarAte(() => bloco("checklist").querySelector<HTMLTextAreaElement>("textarea")!.value === "troca do compressor", "texto no checklist");
    expect(await situacoes()).toEqual([
      { equipamentoId: "eqA", situacao: "PARADO", antes: { situacao: null, necessidade: null } },
      { equipamentoId: "eqA", necessidade: "troca do compressor", antes: { situacao: "PARADO", necessidade: null } },
    ]);
  });
});
