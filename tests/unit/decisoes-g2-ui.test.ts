// @vitest-environment happy-dom
/**
 * Decisões N5, N6 e N11 do app do técnico — as telas, num DOM de verdade, com o banco do aparelho e o motor reais:
 *  - N5: a mensagem ainda "Enviando…" tem "Cancelar envio": some da conversa e da fila; subindo, o toque avisa que já foi;
 *  - N6: no ⋯ do equipamento cadastrado por ele, "Desfazer cadastro" (com confirmação): já no servidor, vira a operação
 *    de desfazer e o equipamento sai da OS na hora; ainda no aparelho, o cadastro sai da fila com o que depende dele;
 *    no equipamento que não é dele, a ação não aparece;
 *  - N11: com a assinatura ainda na fila, "Refazer assinatura" abre o quadro e a nova toma o lugar da velha; depois de
 *    subir, nada de refazer.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MSG_MENSAGEM_JA_FOI } from "@/lib/tecnico/chat";
import { MSG_DESFEITO_APARELHO, MSG_DESFEITO_SERVIDOR } from "@/lib/tecnico/desfazer-cadastro";
import { SEM_OS } from "@/lib/tecnico/despesas";
import type { ComentarioTela } from "@/lib/tecnico/comentarios";
import type { NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
// O quadro de assinatura (canvas) fica de fora: o teste "assina" com um toque e vê o que a tela faz com a assinatura
vi.mock("@/components/os/aceite-assinatura", async () => {
  const { createElement: h, useState } = await import("react");
  return {
    AssinaturaDoCliente: ({ aoConfirmar }: { aoConfirmar: (d: unknown) => Promise<string | null> }) => {
      const [erro, setErro] = useState<string | null>(null);
      return h("div", { "data-quadro-assinatura": true },
        h("button", { type: "button", "data-assinar-stub": true, onClick: async () => setErro(await aoConfirmar({ nome: "Maria Nova", assinatura: "data:image/png;base64,NOVA" })) }, "Confirmar"),
        erro && h("p", { "data-erro-stub": true }, erro));
    },
  };
});

const MEIO_DIA = Date.parse("2026-12-05T15:00:00.000Z");
const HOJE = "2026-12-05";
const E = "11111111-1111-4111-8111-111111111111";
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null });
const equipTela = (id: string, titulo: string, extra: Record<string, unknown> = {}) =>
  ({ vinculoId: `v-${id}`, feito: false, observacao: null, equipamento: info(id, titulo), itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true, ...extra });

function retrato({ status = "EM_ANDAMENTO", equipamentos = [] as unknown[], aceite = null as unknown } = {}): RetratoAtividade {
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: status === "CONCLUIDA" ? "CONCLUIDA" : "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: status === "CONCLUIDA", adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos,
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: { unidadeId: "un1", tipos: [{ valor: "AR_CONDICIONADO_SPLIT", nome: "Split", tipoEquipamentoId: null }], setores: [], ambientes: [] },
    avisoCliente: null, aceite, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}

/* ───────── servidor simulado ───────── */
let online = false;
let segurarSync = false;
let soltarSync: (() => void) | null = null;
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const fetchApp = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (!online) throw new TypeError("Failed to fetch");
  const u = new URL(url, "http://app.local");
  if (u.pathname === "/api/tecnico/conversas/novidades") return new Promise<Response>((_, falha) => { init?.signal?.addEventListener("abort", () => falha(new DOMException("abortado", "AbortError"))); });
  if (u.pathname === "/api/tecnico/conversas") return json({ mensagens: [], osDoDia: [], osPadrao: null });
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body)) as { operacoes: { id: string }[] };
    const resposta = () => json({ resultados: operacoes.map((o) => ({ id: o.id, ok: true, status: 201, dados: {} })) });
    if (segurarSync) return new Promise<Response>((ok) => { soltarSync = () => ok(resposta()); });
    return resposta();
  }
  return json({}, 404);
});

let root: Root | null = null; let caixa: HTMLDivElement | undefined; let banco: BancoTecnico; let motor: MotorSync;
let avisos: typeof import("@/components/ui/avisos");
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/tecnico/chat")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = false; segurarSync = false; soltarSync = null; fetchApp.mockClear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean | Promise<boolean>, msg = "condição") { for (let i = 0; i < 150; i++) { if (await cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const USUARIO = { id: "uT", nome: "João Silva", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

async function montar(endereco: string) {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { VistaChat } = await import("@/components/tecnico/chat");
  function Vistas() {
    const v = useVista();
    if (v?.ver === "os") return createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e });
    if (v?.ver === "chat") return createElement(VistaChat, { c: "principal" });
    return null;
  }
  window.history.replaceState(null, "", endereco);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperar();
}

/* ═════════════ N5 ═════════════ */

describe("N5: cancelar a mensagem ainda 'Enviando…'", () => {
  const m = (over: Partial<ComentarioTela> = {}): ComentarioTela =>
    ({ id: null, clientId: "c1", texto: "Chego em 10 minutos", autor: "João", origem: "APP", criadoEm: "2026-12-05T15:00:00.000Z", meu: true, pendente: true, os: null, ...over });

  it("o balão: 'Cancelar envio' só na minha pendente e só onde a tela oferece (app)", async () => {
    const { Balao } = await import("@/components/chat/balao");
    const cancelar = vi.fn();
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement("ul", null, createElement(Balao, { m: m(), mostrarAutor: false, onCancelar: cancelar }))); });
    await clicar($("[data-cancelar-envio]"));
    expect(cancelar).toHaveBeenCalledWith(expect.objectContaining({ clientId: "c1" }));
    expect(texto($("[data-cancelar-envio]"))).toBe("Cancelar envio");
    // Enviada, recusada ou sem a ação (escritório): nada
    await act(async () => { root!.render(createElement("ul", null, createElement(Balao, { m: m({ pendente: false, id: "s1" }), mostrarAutor: false, onCancelar: cancelar }))); });
    expect($("[data-cancelar-envio]")).toBeNull();
    await act(async () => { root!.render(createElement("ul", null, createElement(Balao, { m: m({ pendente: false, falhou: "Recusada." }), mostrarAutor: false, onCancelar: cancelar }))); });
    expect($("[data-cancelar-envio]")).toBeNull();
    await act(async () => { root!.render(createElement("ul", null, createElement(Balao, { m: m(), mostrarAutor: false }))); });
    expect($("[data-cancelar-envio]")).toBeNull();
  });

  const escrever = async (t: string) => {
    const campo = $("[data-texto-mensagem]") as HTMLTextAreaElement;
    expect(campo).toBeTruthy();
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, t); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await esperar();
    await clicar($("[data-enviar-mensagem]"));
  };
  const balao = (t: string) => [...document.body.querySelectorAll<HTMLElement>("[data-mensagem]")].find((b) => texto(b).includes(t)) ?? null;

  it("sem sinal: a mensagem na fila é cancelada — some da conversa e da fila (e nunca sobe)", async () => {
    await montar("/tecnico?ver=chat&c=principal");
    await escrever("Chego em 10 minutos");
    await esperarAte(() => !!balao("Chego em 10 minutos"), "balão");
    expect(balao("Chego em 10 minutos")!.getAttribute("data-estado")).toBe("enviando");
    expect((await banco.fila()).map((o) => [o.tipo, o.atividadeId])).toEqual([["comentario", SEM_OS]]);
    await clicar(balao("Chego em 10 minutos")!.querySelector("[data-cancelar-envio]"));
    await esperarAte(() => !balao("Chego em 10 minutos"), "a mensagem sumiu");
    expect(await banco.fila()).toEqual([]);
    expect(avisos.toast).not.toHaveBeenCalledWith(MSG_MENSAGEM_JA_FOI, expect.anything());
    // O sinal voltou: nada sobe
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    expect(fetchApp.mock.calls.filter(([u]) => u === "/api/tecnico/sync")).toHaveLength(0);
  });

  it("já subindo (no lote em envio): o toque avisa que já foi, e ela segue", async () => {
    online = true; segurarSync = true;
    await montar("/tecnico?ver=chat&c=principal");
    await escrever("Peça chegou");
    await esperarAte(() => !!soltarSync, "o envio saiu");
    await clicar(balao("Peça chegou")!.querySelector("[data-cancelar-envio]"));
    expect(avisos.toast).toHaveBeenCalledWith(MSG_MENSAGEM_JA_FOI, "info");
    expect(balao("Peça chegou")).toBeTruthy();
    expect((await banco.fila()).filter((o) => o.tipo === "comentario")).toHaveLength(1);
    soltarSync!();
    await esperarAte(async () => (await banco.fila()).every((o) => o.estado === "enviada"), "subiu");
  });
});

/* ═════════════ N6 ═════════════ */

describe("N6: desfazer o próprio cadastro de equipamento", () => {
  async function abrirEquipamento(r: RetratoAtividade, ops: NovaOperacao[] = []) {
    await banco.guardarRetrato(r, Date.now());
    if (ops.length) await motor.registrar(ops);
    await montar(`/tecnico?ver=os&a=aA&e=${E}`);
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "equipamento aberto");
  }

  it("cadastrado por ele e já no servidor: ⋯ › Desfazer cadastro (confirmação) vira a operação de desfazer e o equipamento sai da OS", async () => {
    const conf = vi.spyOn(avisos, "confirmar").mockResolvedValue(true);
    await abrirEquipamento(retrato({ equipamentos: [equipTela(E, "Split novo", { cadastradoPorMim: true }), equipTela("eqB", "Split antigo")] }));
    await clicar($("[data-mais-acoes-equipamento]"));
    expect(texto($("[data-desfazer-cadastro]"))).toBe("Desfazer cadastro");
    await clicar($("[data-desfazer-cadastro]"));
    expect(conf).toHaveBeenCalledTimes(1);
    expect((conf.mock.calls[0][0] as any).mensagem).toContain("O equipamento sai desta OS.");
    await esperarAte(async () => (await banco.fila()).some((o) => o.tipo === "desfazerCadastroEquipamento"), "na fila");
    // (sem a "visualizada" da 1ª abertura da OS: parte 14, teste próprio em app-tecnico-ui)
    expect((await banco.fila()).filter((o) => o.tipo !== "visualizada").map((o) => [o.tipo, "dados" in o ? o.dados : null])).toEqual([["desfazerCadastroEquipamento", { equipamentoId: E }]]);
    expect(avisos.toast).toHaveBeenCalledWith(MSG_DESFEITO_SERVIDOR);
    // Volta à OS, e o equipamento já não está nela
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") !== "equipamento", "voltou à OS");
    expect(texto()).not.toContain("Split novo");
    expect(texto()).toContain("Split antigo");
  });

  it("ainda no aparelho: o cadastro e o que foi gravado nele saem da fila; nada sobe", async () => {
    vi.spyOn(avisos, "confirmar").mockResolvedValue(true);
    await abrirEquipamento(retrato({ equipamentos: [equipTela("eqB", "Split antigo")] }), [
      { tipo: "cadastrarEquipamento", atividadeId: "aA", dados: { id: E, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "Dual" } as any },
      { tipo: "equipamento", atividadeId: "aA", equipamentoId: E, dados: { observacao: "Placa ilegível" } } as any,
      { tipo: "equipamento", atividadeId: "aA", equipamentoId: "eqB", dados: { observacao: "Outro" } } as any,
    ]);
    await clicar($("[data-mais-acoes-equipamento]"));
    await clicar($("[data-desfazer-cadastro]"));
    await esperarAte(async () => (await banco.fila()).length === 1, "saíram da fila");
    expect((await banco.fila()).map((o) => ("equipamentoId" in o ? o.equipamentoId : null))).toEqual(["eqB"]);
    expect(avisos.toast).toHaveBeenCalledWith(MSG_DESFEITO_APARELHO);
  });

  it("o equipamento que não é dele (ou com a confirmação recusada): nada muda", async () => {
    const conf = vi.spyOn(avisos, "confirmar").mockResolvedValue(false);
    await abrirEquipamento(retrato({ equipamentos: [equipTela(E, "Split do escritório")] }));
    await clicar($("[data-mais-acoes-equipamento]"));
    expect($("[data-menu-equipamento]")).toBeTruthy();
    expect($("[data-desfazer-cadastro]")).toBeNull();
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    await abrirEquipamento(retrato({ equipamentos: [equipTela(E, "Split novo", { cadastradoPorMim: true })] }));
    await clicar($("[data-mais-acoes-equipamento]"));
    await clicar($("[data-desfazer-cadastro]"));
    expect(conf).toHaveBeenCalledTimes(1);
    expect(await banco.fila()).toEqual([]);
  });
});

/* ═════════════ N11 ═════════════ */

describe("N11: refazer a assinatura antes de sincronizar", () => {
  const ACEITE = { situacao: null, nome: null, confirmadoEm: null, osConcluida: true, ultimaDaOs: true };
  async function abrirOs(ops: NovaOperacao[]) {
    await banco.guardarRetrato(retrato({ status: "CONCLUIDA", aceite: ACEITE, equipamentos: [equipTela("eqB", "Split", { feito: true })] }), Date.now());
    await motor.registrar(ops);
    await montar("/tecnico?ver=os&a=aA");
    await esperarAte(() => !!$("[data-aceite-app]"), "confirmação do cliente");
  }
  const aceite = (nome: string) => ({ tipo: "aceite", atividadeId: "aA", dados: { nome, assinatura: "data:image/png;base64,VELHA" } }) as NovaOperacao;

  it("na fila: 'Refazer assinatura' abre o quadro; a nova toma o lugar da velha", async () => {
    await abrirOs([aceite("Maria Velha")]);
    expect($("[data-aceite-app]")!.getAttribute("data-aceite-app")).toBe("COLHIDO_NO_APARELHO");
    expect(texto($("[data-aceite-app-texto]"))).toContain("Maria Velha");
    await clicar($("[data-aceite-refazer]"));
    expect($("[data-quadro-assinatura]")).toBeTruthy();
    await clicar($("[data-assinar-stub]"));
    await esperarAte(() => texto($("[data-aceite-app-texto]")).includes("Maria Nova"), "a nova");
    const aceites = (await banco.fila()).filter((o) => o.tipo === "aceite");
    expect(aceites.map((o) => (o as any).dados.nome)).toEqual(["Maria Nova"]);
    expect($("[data-quadro-assinatura]")).toBeNull();
  });

  it("já subiu: sem 'Refazer assinatura' (o servidor mantém a primeira)", async () => {
    await abrirOs([aceite("Maria Velha")]);
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(async () => (await banco.fila()).every((o) => o.estado === "enviada"), "subiu");
    await esperar();
    expect($("[data-aceite-app]")!.getAttribute("data-aceite-app")).toBe("COLHIDO_NO_APARELHO");
    expect($("[data-aceite-refazer]")).toBeNull();
  });
});
