// @vitest-environment happy-dom
/**
 * G1 (teste de campo de 19/12): o Concluir atividade com o resumo pela IA, com o banco do aparelho e o motor reais.
 *  - abre SEMPRE com o texto de base (montado no aparelho); a IA, quando responde, entra no lugar dele;
 *  - sem resposta (sem sinal, erro, sem a IA): fica o de base, sem aviso de erro;
 *  - o técnico mexeu antes de a IA responder (editou, ditou ou marcou "Revisei"): o dele fica;
 *  - só pede com sinal e com tudo desta atividade já enviado (a IA lê o que está no servidor);
 *  - o "Revisei o resumo" e o microfone continuam; concluir grava o texto que está no campo.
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

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const resp = { i1: { status: "OK", observacao: null, valor: null, unidade: null, audio: false, audioId: null } };
const equip = (id: string, setor: string) => ({
  id, titulo: `Split ${id}`, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: setor, unidade: "Matriz", ativo: true,
  tipo: { id: "te1", nome: "Split Hi-Wall" }, garantiaAte: null, marca: "LG", capacidade: "12000", setor, ambiente: null,
});
const EQS = [["e1", "Bloco 01"], ["e2", "Informatica"]] as const;
const execucao = () => ({
  atividade: { id: "aA", titulo: "Higienização", status: "EM_ANDAMENTO", tipoOs: { id: "t", nome: "Higienização química", cor: "#000" } },
  os: { id: "osA", numero: "OS-4479", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
  bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
  equipamentos: EQS.map(([id, setor]) => ({ vinculoId: `v-${id}`, feito: true, observacao: null, situacao: "FUNCIONANDO", equipamento: equip(id, setor), itens: ITENS, respostas: resp, fotos: [], formulario: null, faltas: vazio, completo: true })),
  conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 2, naoAtendidos: 0, mensagem: null, dispensa: null },
});
const retrato = (over: Partial<RetratoAtividade> = {}): RetratoAtividade => ({
  ...over,
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-4479", titulo: "Higienização", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Escola", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Higienização",
    equipamentos: 2, atendidos: 2, adicionais: 0, avisos: {},
  },
  execucao: execucao(),
  equipamentosUnidade: EQS.map(([id, setor]) => ({ ...equip(id, setor), tipoEquipamentoId: "te1", qr: null })),
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);

const BASE = "Higienização química de 2 equipamentos nos locais Bloco 01 e Informatica.\nTodos funcionando normalmente após o serviço.";
const DA_IA = "Higienização química dos 2 equipamentos do Bloco 01 e da Informatica.\nTodos ficaram funcionando normalmente.";

let online = false;
const pedidosIa: string[] = [];
let respostaIa: () => Promise<Response> = async () => new Response(JSON.stringify({ texto: DA_IA }), { status: 200 });
const fetchApp = vi.fn(async (url: string) => {
  if (String(url).includes("/resumo-conclusao")) { pedidosIa.push(String(url)); return respostaIa(); }
  throw new TypeError("Failed to fetch");
});
let root: Root | null = null; let caixa: HTMLDivElement | null = null; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear(); localStorage.clear();
  online = true; pedidosIa.length = 0;
  respostaIa = async () => new Response(JSON.stringify({ texto: DA_IA }), { status: 200 });
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  // O motor não sobe nada aqui (a fila fica como o teste deixar)
  motor = new MotorSync(banco, { fetch: (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
const desmontar = () => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; caixa = null; };
afterEach(() => { desmontar(); banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg} — ${texto().slice(0, 800)}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const area = () => $<HTMLTextAreaElement>("[role=dialog] [data-resumo-escritorio] textarea")!;
const origem = () => $("[data-resumo-escritorio]")!.getAttribute("data-resumo-origem");
async function escrever(el: HTMLTextAreaElement, v: string) {
  await act(async () => { el.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const concluidas = async () => (await banco.fila()).filter((o) => o.tipo === "concluir").map((o: any) => o.dados);
const USUARIO = { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

/** O app de verdade: a OS, o botão Concluir e o Concluir aberto */
async function abrirConcluir(config = CONFIG_APP_PADRAO, over: Partial<RetratoAtividade> = {}) {
  // A OS já foi vista neste aparelho: a fila desta atividade fica vazia (o motor dos testes não envia nada)
  localStorage.setItem("frivo:visualizada:aA", "1");
  await banco.guardarRetrato(retrato(over), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
  if (!$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-concluir-atividade]"));
  await esperarAte(() => !!area(), "Concluir aberto");
}

/** Só o Concluir, com o pedido à IA injetado (controlado pelo teste) */
async function desenharModal(pedir?: () => Promise<string | null>, config = CONFIG_APP_PADRAO) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { ModalConcluir } = await import("@/components/tecnico/execucao");
  const concluiu: string[] = [];
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor,
      children: createElement(ModalConcluir, { x: execucao() as any, onFechar() {}, onConcluir(r: string) { concluiu.push(r); }, pedirResumoIA: pedir }) }));
  });
  await esperar();
  return concluiu;
}

describe("G1: o resumo da conclusão pela IA no app", () => {
  it("com sinal e a fila em dia: abre com o texto de base e a IA entra no lugar dele; concluir grava o da IA", async () => {
    let soltar!: () => void;
    respostaIa = () => new Promise((ok) => { soltar = () => ok(new Response(JSON.stringify({ texto: DA_IA }), { status: 200 })); });
    await abrirConcluir();
    // o de base já está no campo enquanto a IA escreve
    expect(area().value).toBe(BASE);
    expect(origem()).toBe("base");
    expect(texto($("[data-resumo-ia-pedindo]"))).toBe("Melhorando o texto…");
    expect(pedidosIa).toEqual(["/api/tecnico/atividades/aA/resumo-conclusao"]);
    await act(async () => { soltar(); });
    await esperarAte(() => area().value === DA_IA, "texto da IA");
    expect(origem()).toBe("ia");
    expect($("[data-resumo-ia-pedindo]")).toBeNull();
    // Fase 4: o texto da IA é rascunho: o aviso aparece e o Concluir só vai com "Revisei o resumo"
    expect(texto($("[data-resumo-rascunho]"))).toBe("Texto sugerido com o que foi registrado. Confira antes de concluir.");
    expect($("[data-revisar-resumo]")?.getAttribute("data-revisar-resumo")).toBe("falta");
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-marcar-revisado]"));
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluidas()).toEqual([{ resumo: DA_IA }]);
  });

  it("a IA não responde (erro ou sem a IA): fica o texto de base, sem aviso de erro", async () => {
    respostaIa = async () => new Response(JSON.stringify({ erro: "A IA não está ligada nesta instalação.", fallback: true }), { status: 503 });
    await abrirConcluir();
    await esperarAte(() => !$("[data-resumo-ia-pedindo]"), "fim do pedido");
    expect(area().value).toBe(BASE);
    expect(origem()).toBe("base");
    expect(pedidosIa).toHaveLength(1);
    expect(texto($("[role=dialog]"))).not.toMatch(/IA|indisponível|ligada/);
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluidas()).toEqual([{ resumo: BASE }]);
  });

  it("Fase 4: módulo Frivo IA desligado (retrato): nem pede; fica o texto de base, sem aviso de rascunho nem revisão", async () => {
    await abrirConcluir(CONFIG_APP_PADRAO, { modulos: { equipamentos: true, qrcodes: true, frivoIa: false } });
    await esperar();
    expect(pedidosIa).toEqual([]);
    expect(area().value).toBe(BASE);
    expect($("[data-resumo-ia-pedindo]")).toBeNull();
    expect($("[data-resumo-rascunho]")).toBeNull();
    expect($("[data-revisar-resumo]")).toBeNull();
    await clicar($("[data-confirmar-conclusao]"));
    expect(await concluidas()).toEqual([{ resumo: BASE }]);
  });

  it("sem sinal: nem pede; fica o texto de base", async () => {
    online = false;
    await abrirConcluir();
    expect(area().value).toBe(BASE);
    expect($("[data-resumo-ia-pedindo]")).toBeNull();
    expect(pedidosIa).toEqual([]);
  });

  it("com algo desta atividade ainda na fila: não pede (a IA leria o servidor sem o que está no aparelho)", async () => {
    await banco.guardarRetrato(retrato(), Date.now());
    await motor.registrar([{ tipo: "visualizada", atividadeId: "aA" }]);
    await abrirConcluir();
    expect((await banco.fila()).filter((o) => o.estado !== "enviada")).toHaveLength(1);
    expect(area().value).toBe(BASE);
    expect(pedidosIa).toEqual([]);
  });

  it("o técnico escreveu antes de a IA responder: o texto dele fica", async () => {
    let soltar!: (t: string | null) => void;
    const concluiu = await desenharModal(() => new Promise((ok) => { soltar = ok; }));
    expect(area().value).toBe(BASE);
    await escrever(area(), "Limpeza feita nos dois aparelhos.");
    await act(async () => { soltar(DA_IA); });
    await esperar();
    expect(area().value).toBe("Limpeza feita nos dois aparelhos.");
    expect(origem()).toBe("tecnico");
    await clicar($("[data-confirmar-conclusao]"));
    expect(concluiu).toEqual(["Limpeza feita nos dois aparelhos."]);
  });

  it("'Revisei o resumo' marcado antes de a IA responder: o texto revisado fica e a marcação vale", async () => {
    let soltar!: (t: string | null) => void;
    const concluiu = await desenharModal(() => new Promise((ok) => { soltar = ok; }), { ...CONFIG_APP_PADRAO, conclusaoObrigatoria: true });
    await clicar($("[data-marcar-revisado]"));
    await act(async () => { soltar(DA_IA); });
    await esperar();
    expect(area().value).toBe(BASE);
    expect($<HTMLInputElement>("[data-marcar-revisado]")!.checked).toBe(true);
    await clicar($("[data-confirmar-conclusao]"));
    expect(concluiu).toEqual([BASE]);
  });

  it("reabrir o Concluir com os mesmos dados: o texto da IA volta sem pedir de novo", async () => {
    const pedir = vi.fn(async () => DA_IA);
    await desenharModal(pedir);
    await esperarAte(() => area().value === DA_IA, "texto da IA");
    desmontar();
    const pedir2 = vi.fn(async () => "outro");
    await desenharModal(pedir2);
    expect(area().value).toBe(DA_IA);
    expect(pedir2).not.toHaveBeenCalled();
  });
});
