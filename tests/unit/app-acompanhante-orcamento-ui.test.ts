// @vitest-environment happy-dom
/**
 * Item 4 (2ª rodada do app) — a TELA Concluir com o banco do aparelho e o motor reais (sem sinal):
 *  - "Acompanhado por" já vem com a sugestão do retrato (sem chamada nova); Confirmar é um toque; Trocar abre vazio;
 *    sem o toque nada sobe; o confirmado vai junto do "concluir" e abre preenchido na assinatura do cliente;
 *  - "Precisa de orçamento" já marcado com equipamento em Atenção/Parado ("Sugestão 1 em Atenção"); desmarcado, reabrir
 *    o Concluir não remarca;
 *  - o tipo de OS com as opções desligadas: sem o campo e sem a marcação automática (como antes).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { AcompanhanteTela } from "@/lib/tecnico/acompanhante";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  class QuadroFalso extends React.Component<any> {
    getCanvas() { return document.createElement("canvas"); }
    isEmpty() { return true; }
    clear() {}
    toData() { return []; }
    fromData() {}
    render() { return React.createElement("canvas", this.props.canvasProps); }
  }
  return { default: QuadroFalso };
});

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string, situacao?: string) => ({
  vinculoId: `v-${id}`, feito: true, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true,
  equipamento: { id, titulo, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null },
  ...(situacao && { situacao }),
});
const SUGERIDO: AcompanhanteTela = { modo: "SUGERIDO", atual: null, sugestao: { nome: "Maria Souza", funcao: "Zeladora", origem: "ULTIMA_VISITA", em: "2026-11-05T17:00:00.000Z" } };
const retrato = (o: { acompanhante?: AcompanhanteTela | null; situacao?: string; pelaSituacao?: boolean } = {}): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: 2, atendidos: 2, adicionais: 0, avisos: {},
  },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
    equipamentos: [equip("e1", "Split Sala 1", o.situacao), equip("e2", "Split Sala 2")],
    dispensaEquipamento: { motivo: "TIPO", texto: "Não exige." },
    conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 2, naoAtendidos: 0, mensagem: null, dispensa: null },
    orcamento: { precisa: false, observacao: null, aoConcluir: false, pelaSituacao: o.pelaSituacao ?? true },
    ...(o.acompanhante !== null && { acompanhante: o.acompanhante ?? SUGERIDO }),
  },
  // A última atividade da OS: concluir aqui é a hora da confirmação do cliente (assinatura)
  aceite: { situacao: null, nome: null, confirmadoEm: null, osConcluida: false, ultimaDaOs: true },
  equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear(); localStorage.clear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(async () => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
  const { guardarRascunhoAcompanhante } = await import("@/lib/tecnico/acompanhante");
  const { guardarDesmarcouOrcamento } = await import("@/lib/tecnico/orcamento-situacao");
  guardarRascunhoAcompanhante("aA", null); guardarDesmarcouOrcamento("aA", false); localStorage.clear();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar(2);
}
const fila = async () => (await banco.fila()).filter((o) => o.tipo !== "visualizada").map((o) => ({ tipo: o.tipo, dados: (o as any).dados }));

async function abrir(r: RetratoAtividade) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]"), "OS aberta");
  await esperar();
}
const abrirConcluir = async () => { await clicar($("[data-acao-principal='concluir']") ?? $("[data-concluir-atividade]")); await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir aberto"); };
const fecharConcluir = async () => { await clicar($("[role=dialog] button[aria-label='Fechar']")); await esperarAte(() => !$("[data-confirmar-conclusao]"), "Concluir fechado"); };
const concluir = async () => { await clicar($("[data-confirmar-conclusao]")); await esperarAte(() => !$("[data-confirmar-conclusao]"), "concluído"); };
const concluirNaFila = async () => (await fila()).find((o) => o.tipo === "concluir")?.dados;

describe("Concluir: Acompanhado por", () => {
  it("já vem com quem acompanhou a última visita (sem sinal); sem o toque, nada sobe com o concluir", async () => {
    await abrir(retrato());
    await abrirConcluir();
    const secao = $("[data-acompanhante-conclusao]")!;
    expect(secao.getAttribute("data-acompanhante-conclusao")).toBe("sugestao");
    expect(texto(secao.querySelector("h3"))).toBe("Acompanhado por");
    expect(texto(secao.querySelector("[data-acompanhante-texto]")?.parentElement ?? null)).toBe("Maria Souza Zeladora Última visita 05/11");
    expect([...secao.querySelectorAll("button")].map((b) => texto(b))).toEqual(["Confirmar", "Trocar"]);
    // Padrão visual: rótulo e nome, sem parágrafo de instrução
    expect(secao.querySelectorAll("p")).toHaveLength(0);
    expect(fetchApp).not.toHaveBeenCalled(); // nada de chamada nova no Concluir: tudo veio no retrato
    await concluir();
    expect(await concluirNaFila()).not.toHaveProperty("acompanhante");
  });

  it("Confirmar é um toque: vai junto do concluir e a assinatura do cliente abre com o MESMO nome", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-acompanhante-confirmar]"));
    expect($("[data-acompanhante-conclusao]")!.getAttribute("data-acompanhante-conclusao")).toBe("confirmado");
    expect(texto($("[data-acompanhante-confirmado]"))).toBe("Confirmado");
    expect($("[data-acompanhante-confirmar]")).toBeNull();
    await concluir();
    expect(await concluirNaFila()).toMatchObject({ acompanhante: { nome: "Maria Souza", funcao: "Zeladora" } });
    // Um campo só: a confirmação do cliente (assinatura) já abre com o nome
    await esperarAte(() => !!$("[data-aceite-assinar]"), "confirmação do cliente");
    await clicar($("[data-aceite-assinar]"));
    expect($<HTMLInputElement>("input[aria-label='Nome de quem recebeu o serviço']")!.value).toBe("Maria Souza");
  });

  it("Trocar abre vazio para outra pessoa (o digitado vale); Cancelar volta à sugestão", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-acompanhante-trocar]"));
    expect($<HTMLInputElement>("[data-acompanhante-nome]")!.value).toBe("");
    await clicar($("[data-acompanhante-cancelar]"));
    expect(texto($("[data-acompanhante-texto]"))).toBe("Maria Souza");
    await clicar($("[data-acompanhante-trocar]"));
    await digitar($("[data-acompanhante-nome]"), "  João Lima ");
    await digitar($("[data-acompanhante-funcao]"), "Síndico");
    await concluir();
    expect(await concluirNaFila()).toMatchObject({ acompanhante: { nome: "João Lima", funcao: "Síndico" } });
  });

  it("fechar e reabrir o Concluir mantém o toque do técnico", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-acompanhante-confirmar]"));
    await fecharConcluir();
    await abrirConcluir();
    expect($("[data-acompanhante-conclusao]")!.getAttribute("data-acompanhante-conclusao")).toBe("confirmado");
  });

  it("sem sugestão (Em branco ou nada no cadastro): o campo vazio; o que ele digitar vale", async () => {
    await abrir(retrato({ acompanhante: { modo: "EM_BRANCO", atual: null, sugestao: null } }));
    await abrirConcluir();
    expect($("[data-acompanhante-conclusao]")!.getAttribute("data-acompanhante-conclusao")).toBe("digitado");
    expect($("[data-acompanhante-cancelar]")).toBeNull();
    await digitar($("[data-acompanhante-nome]"), "Ana");
    await concluir();
    expect(await concluirNaFila()).toMatchObject({ acompanhante: { nome: "Ana", funcao: null } });
  });
});

describe("Concluir: Precisa de orçamento pela situação", () => {
  it("equipamento em Atenção: já vem marcado, com a sugestão em rótulo; sobe ANTES da conclusão", async () => {
    await abrir(retrato({ situacao: "COM_RESTRICAO" }));
    await abrirConcluir();
    expect($<HTMLInputElement>("[data-marcar-orcamento]")!.checked).toBe(true);
    expect(texto($("[data-orcamento-porque]"))).toBe("Sugestão 1 em Atenção");
    await concluir();
    const f = await fila();
    expect(f.map((o) => o.tipo)).toEqual(["precisaOrcamento", "concluir"]);
    expect(f[0].dados).toEqual({ marcado: true, observacao: null });
  });

  it("desmarcado pelo técnico: reabrir o Concluir não remarca; conclui sem pedir orçamento", async () => {
    await abrir(retrato({ situacao: "PARADO" }));
    await abrirConcluir();
    expect(texto($("[data-orcamento-porque]"))).toBe("Sugestão 1 Parado");
    await clicar($("[data-marcar-orcamento]"));
    expect($<HTMLInputElement>("[data-marcar-orcamento]")!.checked).toBe(false);
    expect($("[data-orcamento-porque]")).toBeNull();
    await fecharConcluir();
    await abrirConcluir();
    expect($<HTMLInputElement>("[data-marcar-orcamento]")!.checked).toBe(false);
    await concluir();
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
  });

  it("tudo Normal: desmarcado, sem sugestão", async () => {
    await abrir(retrato());
    await abrirConcluir();
    expect($<HTMLInputElement>("[data-marcar-orcamento]")!.checked).toBe(false);
    expect($("[data-orcamento-porque]")).toBeNull();
  });
});

describe("Empresa com as opções desligadas no tipo de OS", () => {
  it("Não usa e Orçamento pela situação = Não: sem o campo, caixa desmarcada (como antes)", async () => {
    await abrir(retrato({ acompanhante: { modo: "NAO_USA", atual: null, sugestao: null }, situacao: "COM_RESTRICAO", pelaSituacao: false }));
    await abrirConcluir();
    expect($("[data-acompanhante-conclusao]")).toBeNull();
    expect($<HTMLInputElement>("[data-marcar-orcamento]")!.checked).toBe(false);
    await concluir();
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
    expect(await concluirNaFila()).not.toHaveProperty("acompanhante");
  });

  it("retrato antigo (sem o dado novo): nada aparece nem é marcado", async () => {
    const r = retrato({ acompanhante: null, situacao: "COM_RESTRICAO" });
    delete (r.execucao.orcamento as { pelaSituacao?: boolean }).pelaSituacao;
    await abrir(r);
    await abrirConcluir();
    expect($("[data-acompanhante-conclusao]")).toBeNull();
    expect($<HTMLInputElement>("[data-marcar-orcamento]")!.checked).toBe(false);
  });
});
