// @vitest-environment happy-dom
/**
 * Decisões N8 e N10 do app do técnico (docs/auditoria-pontas-soltas-app-05-12.md) — a regra pura e a tela, num DOM de
 * verdade (banco do aparelho e motor reais, sem sinal):
 *  - N10: serviço extra e foto do serviço de OUTRO (e eu não sou o líder): sem editar/apagar, com "Lançado por Fulano";
 *  - N8: foto do equipamento de outro: sem o X; "Fulano também mexeu neste equipamento às HH:MM" ao abrir o equipamento
 *    e ao gravar uma resposta por cima (sem bloquear: a gravação vai para a fila).
 * O servidor (as mesmas regras, rota a rota) está em decisoes-n8-n10-pg.test.ts.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { avisoColega, podeMexerNaTela, podeMexerNoQueLancou, textoLancadoPor, ultimoToqueNoAparelho } from "@/lib/tecnico/autoria";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

describe("a regra pura (servidor, aparelho e testes)", () => {
  it("podeMexerNoQueLancou: quem lançou, ou o líder quando a regra o inclui; sem autor, só o líder", () => {
    expect(podeMexerNoQueLancou({ usuarioId: "u1" }, "u1")).toBe(true);
    expect(podeMexerNoQueLancou({ usuarioId: "u1" }, "u2")).toBe(false);
    expect(podeMexerNoQueLancou({ usuarioId: "u1", lider: false }, "u2")).toBe(false);
    expect(podeMexerNoQueLancou({ usuarioId: "u1", lider: true }, "u2")).toBe(true);
    expect(podeMexerNoQueLancou({ usuarioId: "u1" }, null)).toBe(false);
    expect(podeMexerNoQueLancou({ usuarioId: "u1", lider: true }, null)).toBe(true);
  });
  it("no aparelho: sem o sinal (retrato antigo, gravado aqui) pode; com `podeMexer: false`, não", () => {
    expect(podeMexerNaTela({})).toBe(true);
    expect(podeMexerNaTela({ podeMexer: true })).toBe(true);
    expect(podeMexerNaTela({ podeMexer: false })).toBe(false);
    expect(textoLancadoPor("Maria Souza")).toBe("Lançado por Maria Souza");
    expect(textoLancadoPor(" ")).toBeNull();
  });
  it("N8: o aviso só quando o colega gravou depois da última gravação deste aparelho", () => {
    const colega = { nome: "Maria Souza", em: "2026-11-12T14:30:00.000Z" }; // 11:30 em Brasília
    expect(avisoColega(colega, null)).toBe("Maria Souza também mexeu neste equipamento às 11:30");
    expect(avisoColega(colega, Date.parse("2026-11-12T14:00:00Z"))).toBe("Maria Souza também mexeu neste equipamento às 11:30");
    expect(avisoColega(colega, Date.parse("2026-11-12T14:31:00Z"))).toBeNull();
    expect(avisoColega(null, null)).toBeNull();
    const op = (o: Record<string, unknown>) => ({ id: "x", atividadeId: "aA", criadoEm: "2026-11-12T10:00:00.000Z", estado: "enviada", tentativas: 0, ...o }) as unknown as OperacaoFila;
    const fila = [
      op({ tipo: "resposta", equipamentoId: "eqA", em: "2026-11-12T14:10:00.000Z" }), op({ tipo: "foto", equipamentoId: "eqA", em: "2026-11-12T14:20:00.000Z" }),
      op({ tipo: "resposta", equipamentoId: "eqB", em: "2026-11-12T15:00:00.000Z" }), op({ tipo: "material", atividadeId: "aA" }),
      op({ tipo: "resposta", atividadeId: "outra", equipamentoId: "eqA", em: "2026-11-12T16:00:00.000Z" }),
    ];
    expect(ultimoToqueNoAparelho(fila, "aA", "eqA")).toBe(Date.parse("2026-11-12T14:20:00Z"));
    expect(ultimoToqueNoAparelho(fila, "aA", "eqC")).toBeNull();
  });
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno", 2)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
const vinculo = (id: string, titulo: string, extra: Record<string, unknown> = {}) =>
  ({ vinculoId: `v-${id}`, feito: true, observacao: null, equipamento: equip(id, titulo), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false, ...extra });

interface Opcoes { equipamentos?: unknown[]; adicionais?: unknown[]; fotosServico?: unknown[] }
/** A1: o equipamento em abas (Antes › Checklist › Depois) é a opção "em abas" do tipo de OS (o padrão é o automático) */
const TIPO_EM_ABAS = { id: "toAbas", nome: "Preventiva", cor: "#555555", etapasEquipamento: "ANTES_DEPOIS_ABAS", abaMateriais: true, checklistGeral: true };
const retrato = (o: Opcoes = {}): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: TIPO_EM_ABAS }, os: { id: "osA", numero: "OS-1", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: o.adicionais ?? [], avisos: {}, materiais: [], comentarios: [], fotosServico: o.fotosServico ?? [],
    equipamentos: o.equipamentos ?? [vinculo("eqA", "Split Sala 1")],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [{ ...equip("eqA", "Split Sala 1"), tipoEquipamentoId: "te1", qr: null }],
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean | Promise<boolean>, msg = "condição") { for (let i = 0; i < 150; i++) { if (await cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const fila = () => banco.fila();
let seq = 0;
async function naFila(o: Record<string, unknown>) {
  await banco.enfileirar({ id: `op-${++seq}-xxxxxxxx`, atividadeId: "aA", criadoEm: new Date().toISOString(), estado: "pendente", tentativas: 0, ...o } as unknown as OperacaoFila);
}

async function abrir(r: RetratoAtividade, e: string | null = null) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { Avisos } = await import("@/components/ui/avisos");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${e ? `&e=${e}` : ""}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor,
      children: [createElement(Avisos, { key: "avisos" }), createElement(Vistas, { key: "vistas" })] }));
  });
  await esperarAte(() => !!$("[data-vista]") && $("[data-vista]")!.getAttribute("data-vista") !== "os-indisponivel", "OS aberta");
  await esperar();
}

describe("N10: serviço extra e foto do serviço de outro", () => {
  it("foto do serviço: a do colega sem excluir nem editar a legenda, com 'Lançado por'; a minha, com os dois", async () => {
    await abrir(retrato({ fotosServico: [
      { id: "fsMinha", clientId: null, equipamentoId: null, legenda: "Placa", podeMexer: true, criadoPor: "Técnico" },
      { id: "fsDela", clientId: null, equipamentoId: null, legenda: "Quadro", podeMexer: false, criadoPor: "Maria Souza" },
    ] }));
    await clicar($("[data-aba='fotos']"));
    const [minha, dela] = $$("[data-foto-servico]");
    expect(minha.querySelector("[data-excluir-foto]")).toBeTruthy();
    expect(minha.querySelector("[data-legenda-editar-abrir]")).toBeTruthy();
    expect(minha.querySelector("[data-lancado-por]")).toBeNull();
    expect(dela.querySelector("[data-excluir-foto]")).toBeNull();
    expect(dela.querySelector("[data-legenda-editar-abrir]")).toBeNull();
    expect(texto(dela.querySelector("[data-lancado-por]"))).toBe("Lançado por Maria Souza");
  });

  it("serviço extra do colega: a linha diz quem lançou e abre só para consulta (sem salvar, sem tirar, sem X nas fotos)", async () => {
    await abrir(retrato({ adicionais: [
      { id: "adDela", clientId: null, descricao: "Limpeza da grelha", equipamentoId: null, cobrancaDecidida: false, fotos: [{ id: "fa1", clientId: null, podeMexer: false }], criadoPor: "Maria Souza", podeMexer: false },
      { id: "adMeu", clientId: null, descricao: "Troca do controle", equipamentoId: null, cobrancaDecidida: false, fotos: [{ id: "fa2", clientId: null, podeMexer: true }], criadoPor: "Técnico", podeMexer: true },
    ] }));
    await clicar($("[data-aba='extras']"));
    const [dela, meu] = $$("[data-adicional]");
    expect(texto(dela)).toContain("Lançado por Maria Souza");
    expect(texto(meu)).not.toContain("Lançado por");
    await clicar(dela);
    expect($("[data-modal-adicional][data-somente-leitura]")).toBeTruthy();
    expect(texto($("[data-modal-adicional] [data-lancado-por]"))).toBe("Lançado por Maria Souza");
    expect($("[data-salvar-adicional]")).toBeNull();
    expect($("[data-tirar-adicional]")).toBeNull();
    expect($("[data-modal-adicional] [data-excluir-foto]")).toBeNull();
    expect($("[data-adicional-avaliado]")).toBeNull(); // não é a trava do escritório
  });

  it("o meu (ou eu líder: podeMexer) segue editável, com o tirar", async () => {
    await abrir(retrato({ adicionais: [
      { id: "adDela", clientId: null, descricao: "Limpeza da grelha", equipamentoId: null, cobrancaDecidida: false, fotos: [{ id: "fa1", clientId: null, podeMexer: true }], criadoPor: "Maria Souza", podeMexer: true },
    ] }));
    await clicar($("[data-aba='extras']"));
    expect(texto($("[data-adicional]"))).not.toContain("Lançado por");
    await clicar($("[data-adicional]"));
    expect($("[data-modal-adicional][data-somente-leitura]")).toBeNull();
    expect($("[data-salvar-adicional]")).toBeTruthy();
    expect($("[data-tirar-adicional]")).toBeTruthy();
    expect($("[data-modal-adicional] [data-excluir-foto]")).toBeTruthy();
  });
});

describe("N8: foto do equipamento e o colega no mesmo equipamento", () => {
  const foto = (id: string, podeMexer?: boolean) => ({ id, clientId: null, itemId: null, momento: "ANTES", legenda: null, ...(podeMexer !== undefined && { podeMexer }) });

  it("a foto do colega não tem o X; a minha (e a de retrato antigo, sem o sinal) tem", async () => {
    await abrir(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1", { fotos: [foto("fMinha", true), foto("fDela", false), foto("fAntiga")] })] }), "eqA");
    await clicar($("[data-etapa='antes']"));
    const fotos = $$("[data-painel-etapa='antes'] [data-foto-equip]");
    expect(fotos.map((f) => !!f.querySelector("[data-excluir-foto]"))).toEqual([true, false, true]);
  });

  it("ao abrir: 'Fulano também mexeu neste equipamento às HH:MM' (o colega gravou depois de mim)", async () => {
    await abrir(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1", { colega: { nome: "Maria Souza", em: "2026-11-12T14:30:00.000Z" } })] }), "eqA");
    expect(texto($("[data-aviso-colega]"))).toBe("Maria Souza também mexeu neste equipamento às 11:30");
  });

  it("gravei no aparelho depois do colega: sem aviso", async () => {
    await naFila({ tipo: "resposta", equipamentoId: "eqA", itemId: "i1", dados: { status: "OK" }, em: "2026-11-12T14:45:00.000Z" });
    await abrir(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1", { colega: { nome: "Maria Souza", em: "2026-11-12T14:30:00.000Z" } })] }), "eqA");
    expect($("[data-aviso-colega]")).toBeNull();
  });

  it("o retrato novo chega com a tela aberta: ao gravar uma resposta por cima, avisa — e a gravação vale", async () => {
    await naFila({ tipo: "resposta", equipamentoId: "eqA", itemId: "i1", dados: { status: "OK" }, em: "2026-11-12T14:00:00.000Z" });
    await abrir(retrato(), "eqA");
    expect($("[data-aviso-colega]")).toBeNull();
    // Chega o retrato em que a Maria gravou às 11:30 (depois da minha das 11:00)
    await banco.guardarRetrato(retrato({ equipamentos: [vinculo("eqA", "Split Sala 1", { colega: { nome: "Maria Souza", em: "2026-11-12T14:30:00.000Z" } })] }), Date.now());
    await act(async () => { await (motor as any).recontar(true); });
    await esperar();
    expect($("[data-aviso-colega]")).toBeNull(); // só avisa ao abrir ou ao gravar
    await clicar($("[data-etapa='checklist']"));
    await clicar($("[data-item='i2'] [data-chip='OK']"));
    await esperarAte(() => !!$("[data-aviso-colega]"), "aviso ao gravar");
    expect(texto($("[data-aviso-colega]"))).toBe("Maria Souza também mexeu neste equipamento às 11:30");
    await esperarAte(async () => (await fila()).some((o: any) => o.tipo === "resposta" && o.itemId === "i2"), "gravou mesmo assim");
  });
});
