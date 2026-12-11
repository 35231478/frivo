// @vitest-environment happy-dom
/**
 * Leva campo (T4, item 23) — "PRECISA DE ORÇAMENTO" na TELA, com o banco do aparelho e o motor reais (sem sinal):
 *  - no menu "⋯" da OS: marca com observação curta opcional (vai para a fila e vale já na tela), muda e desmarca;
 *  - no "Concluir atividade": a marcação sobe ANTES da conclusão (depois dela o servidor recusa);
 *  - tipo de OS com "Ao concluir, pedir orçamento": sem botão, só o aviso discreto (no menu e no concluir);
 *  - atividade concluída (só leitura) e prévia antes de chegar: sem o botão.
 * E as regras puras (a tela com a fila, a gravação da conclusão só quando muda).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import {
  AVISO_ORCAMENTO_AO_CONCLUIR, OBS_ORCAMENTO_MAX, orcamentoNaTela, precisaOrcamentoSchema,
} from "@/lib/tecnico/precisa-orcamento";
import { operacaoSchema } from "@/lib/tecnico/sync";
import type { OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
type Orc = { precisa: boolean; observacao: string | null; aoConcluir: boolean };
const SEM: Orc = { precisa: false, observacao: null, aoConcluir: false };
const retrato = (o: { orcamento?: Orc; status?: string; bloqueada?: boolean } = {}): RetratoAtividade => {
  const status = o.status ?? "EM_ANDAMENTO";
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Vistoria", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Vistoria", equipamentos: 0, atendidos: 0, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Vistoria", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: !!o.bloqueada, adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos: [],
      // Vistoria: o tipo não exige equipamento (a conclusão sai sem vincular)
      dispensaEquipamento: { motivo: "TIPO", texto: "Vistoria não exige equipamento." },
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
      ...(o.orcamento ? { orcamento: o.orcamento } : {}),
    },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
};
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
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
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function escrever(el: HTMLTextAreaElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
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
const abrirMenu = async () => { if (!$("[data-menu-os]")) await clicar($("[data-mais-acoes]")); };

describe("menu ⋯ da OS: Precisa de orçamento", () => {
  it("marca com a observação: vai para a fila (sem sinal) e a tela já mostra marcado", async () => {
    await abrir(retrato({ orcamento: SEM }));
    await abrirMenu();
    const botao = $("[data-precisa-orcamento]");
    expect(texto(botao)).toBe("Precisa de orçamento");
    expect(botao!.getAttribute("data-precisa-orcamento")).toBe("desmarcado");
    await clicar(botao);
    expect($("[data-desmarcar-orcamento]")).toBeNull(); // ainda não marcado: nada a desmarcar
    // Padrão visual do app: a janela é rótulo e campo, sem parágrafo de instrução ("O escritório recebe o pedido…")
    expect([...document.body.querySelectorAll("[data-modal-orcamento] p")].map((p) => texto(p))).toEqual([]);
    expect(texto($("[data-modal-orcamento]"))).not.toMatch(/escritório/i);
    await escrever($("[data-observacao-orcamento]"), "  Trocar o compressor da condensadora 2  ");
    await clicar($("[data-confirmar-orcamento]"));
    expect(await fila()).toEqual([{ tipo: "precisaOrcamento", dados: { marcado: true, observacao: "Trocar o compressor da condensadora 2" } }]);
    await esperarAte(() => !$("[data-modal-orcamento]"), "modal fechado");
    await abrirMenu();
    expect($("[data-precisa-orcamento]")!.getAttribute("data-precisa-orcamento")).toBe("marcado");
    expect(texto($("[data-orcamento-marcado]"))).toBe("Marcado");
  });

  it("marcado: reabre com a observação e desmarca (até concluir)", async () => {
    await abrir(retrato({ orcamento: { precisa: true, observacao: "Painel elétrico", aoConcluir: false } }));
    await abrirMenu();
    await clicar($("[data-precisa-orcamento='marcado']"));
    expect($<HTMLTextAreaElement>("[data-observacao-orcamento]")!.value).toBe("Painel elétrico");
    expect(texto($("[data-confirmar-orcamento]"))).toBe("Salvar observação");
    await clicar($("[data-desmarcar-orcamento]"));
    expect(await fila()).toEqual([{ tipo: "precisaOrcamento", dados: { marcado: false, observacao: null } }]);
    await abrirMenu();
    expect($("[data-precisa-orcamento]")!.getAttribute("data-precisa-orcamento")).toBe("desmarcado");
  });

  it("tipo de OS com 'Ao concluir, pedir orçamento': sem botão, só o aviso", async () => {
    await abrir(retrato({ orcamento: { ...SEM, aoConcluir: true } }));
    await abrirMenu();
    expect($("[data-precisa-orcamento]")).toBeNull();
    expect(texto($("[data-menu-os] [data-aviso-orcamento-ao-concluir]"))).toBe(AVISO_ORCAMENTO_AO_CONCLUIR);
  });

  it("concluída (só leitura) e prévia antes de chegar: sem o botão", async () => {
    await abrir(retrato({ orcamento: SEM, status: "CONCLUIDA", bloqueada: true }));
    if ($("[data-mais-acoes]")) await abrirMenu();
    expect($("[data-precisa-orcamento]")).toBeNull();
    act(() => root!.unmount()); caixa.remove(); root = null;
    await abrir(retrato({ orcamento: SEM, status: "AGENDADA" }));
    expect($("[data-vista]")!.getAttribute("data-vista")).toBe("os-antes-de-chegar");
    if ($("[data-mais-acoes]")) await abrirMenu();
    expect($("[data-precisa-orcamento]")).toBeNull();
  });
});

describe("Concluir atividade: Precisa de orçamento", () => {
  const abrirConcluir = async () => { await clicar($("[data-acao-principal='concluir']") ?? $("[data-concluir-atividade]")); };

  it("marcado ao concluir: a marcação sobe ANTES da conclusão, com a observação", async () => {
    await abrir(retrato({ orcamento: SEM }));
    await abrirConcluir();
    expect($("[data-observacao-orcamento]")).toBeNull(); // a observação só aparece marcado
    await clicar($("[data-marcar-orcamento]"));
    await escrever($("[data-observacao-orcamento]"), "Isolamento da linha frigorífica");
    await clicar($("[data-confirmar-conclusao]"));
    const f = await fila();
    expect(f.map((o) => o.tipo)).toEqual(["precisaOrcamento", "concluir"]);
    expect(f[0].dados).toEqual({ marcado: true, observacao: "Isolamento da linha frigorífica" });
  });

  it("sem mexer: só a conclusão (nada de gravação a mais); já marcado e desmarcado ao concluir: desmarca antes", async () => {
    await abrir(retrato({ orcamento: SEM }));
    await abrirConcluir();
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
    act(() => root!.unmount()); caixa.remove(); root = null;
    (globalThis as any).indexedDB = new IDBFactory();
    banco.fechar(); banco = await BancoTecnico.abrir("uT2");
    motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
    await abrir(retrato({ orcamento: { precisa: true, observacao: "Painel", aoConcluir: false } }));
    await abrirConcluir();
    const caixaMarcar = $<HTMLInputElement>("[data-marcar-orcamento]")!;
    expect(caixaMarcar.checked).toBe(true);
    await clicar(caixaMarcar);
    await clicar($("[data-confirmar-conclusao]"));
    const f = await fila();
    expect(f.map((o) => o.tipo)).toEqual(["precisaOrcamento", "concluir"]);
    expect(f[0].dados).toEqual({ marcado: false, observacao: null });
  });

  it("tipo com 'Ao concluir, pedir orçamento': o aviso no lugar da caixa", async () => {
    await abrir(retrato({ orcamento: { ...SEM, aoConcluir: true } }));
    await abrirConcluir();
    expect($("[data-marcar-orcamento]")).toBeNull();
    expect(texto($("[role=dialog] [data-aviso-orcamento-ao-concluir]"))).toBe(AVISO_ORCAMENTO_AO_CONCLUIR);
    await clicar($("[data-confirmar-conclusao]"));
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
  });
});

describe("regras puras", () => {
  const op = (dados: unknown, estado = "pendente") => ({ tipo: "precisaOrcamento", dados, estado });
  it("a tela com a fila: a última marcação vale; enviada deixa de ser pendente; recusada não vale", () => {
    expect(orcamentoNaTela(undefined, [])).toEqual(SEM);
    expect(orcamentoNaTela(SEM, [op({ marcado: true, observacao: " x " }), op({ marcado: true, observacao: "y" }, "enviada")])).toEqual({ ...SEM, precisa: true, observacao: "y", pendente: false });
    expect(orcamentoNaTela({ ...SEM, precisa: true, observacao: "a" }, [op({ marcado: false, observacao: "a" })])).toEqual({ ...SEM, precisa: false, observacao: null, pendente: true });
    const r = retrato({ orcamento: SEM });
    const base = { atividadeId: "aA", id: "o1", em: new Date().toISOString(), criadoEm: new Date().toISOString(), tentativas: 0 };
    const marcar = { ...base, tipo: "precisaOrcamento", dados: { marcado: true, observacao: null } } as unknown as OperacaoFila;
    expect(estadoDaAtividade(r, [{ ...marcar, estado: "pendente" } as OperacaoFila]).orcamento?.precisa).toBe(true);
    expect(estadoDaAtividade(r, [{ ...marcar, estado: "erro" } as OperacaoFila]).orcamento?.precisa).toBe(false);
  });
  it("a gravação: estrita, observação curta; a operação na fila do servidor", () => {
    expect(precisaOrcamentoSchema.safeParse({ marcado: true }).success).toBe(true);
    expect(precisaOrcamentoSchema.safeParse({ marcado: true, observacao: "x".repeat(OBS_ORCAMENTO_MAX + 1) }).success).toBe(false);
    expect(precisaOrcamentoSchema.safeParse({ marcado: true, valor: 10 }).success).toBe(false);
    const ok = operacaoSchema.safeParse({ id: "8a6e0b7e-4f1c-4d7a-9a52-2b1f0c3d4e5f", em: new Date().toISOString(), atividadeId: "aA", tipo: "precisaOrcamento", dados: { marcado: true, observacao: "x" } });
    expect(ok.success).toBe(true);
  });
  // Um jeito só com o R5: o campo do tipo é o `pedirOrcamento` dele (o T4 não tem mais o seu)
  it("escritório: o tipo de OS tem UM 'Ao concluir, pedir orçamento', o do R5 (desligado por padrão; o formulário manda texto)", async () => {
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const tipo = CADASTROS["tipos-os"];
    const campos = tipo.campos.filter((c) => c.label === "Ao concluir, pedir orçamento");
    expect(campos).toHaveLength(1);
    expect(campos[0]).toMatchObject({ key: "pedirOrcamento", tipo: "booleano" });
    expect(tipo.campos.find((c) => c.key === "pedirOrcamentoAoConcluir")).toBeUndefined();
    const criar = (extra: Record<string, unknown>) => tipo.schemaCriar.parse({ nome: "Vistoria", ...extra }) as Record<string, unknown>;
    expect(criar({}).pedirOrcamento).toBe(false);
    expect(criar({ pedirOrcamento: "true" }).pedirOrcamento).toBe(true);
  });
});
