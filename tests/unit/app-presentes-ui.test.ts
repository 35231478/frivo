// @vitest-environment happy-dom
/**
 * "Perguntar quem está junto na atividade" (Configurações > App do colaborador) na tela do técnico, com o banco do
 * aparelho e o motor reais, sem sinal: o servidor guardava a resposta e a configuração prometia a pergunta, mas o app
 * nunca perguntava.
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
import { NAO_TRAVAM, iniciaAtividade } from "@/lib/tecnico/offline/trava";
import { perguntaNoApp, type RetratoPresentes } from "@/lib/equipes/presentes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

const AGORA = Date.parse("2026-12-07T15:00:00.000Z");
const HOJE = "2026-12-07";
const ITENS = [{ id: "i1", texto: "Limpeza dos filtros", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null }];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const equip = (id: string, titulo: string, local: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: id.toUpperCase(), numeroSerie: null, local, unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" }, garantiaAte: null });
let presentes: RetratoPresentes | null | undefined;
let status = "EM_ANDAMENTO";
const retrato = (): RetratoAtividade => {
  const eqs = [equip("eq1", "Split Recepção", "Recepção"), equip("eq2", "Split Diretoria", "Diretoria")];
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Corretiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Corretiva", equipamentos: 2, atendidos: 0, adicionais: 0,
      avisos: {}, materiais: [],
    },
    execucao: {
      atividade: { id: "aA", titulo: "Corretiva", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: status === "CONCLUIDA", adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [],
      equipamentos: eqs.map((e) => ({ vinculoId: `v-${e.id}`, feito: false, observacao: null, equipamento: e, itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false })),
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [...eqs, equip("eqC", "Split Copa", "Copa"), equip("eqD", "Split Depósito", "Depósito")].map((e) => ({ ...e, tipoEquipamentoId: "te1", qr: null })),
    checklistsPorTipo: { te1: ITENS },
    cadastro: { unidadeId: "un1", tipos: [], setores: [], ambientes: [] },
    avisoCliente: null, geradoEm: new Date().toISOString(),
    ...(presentes !== undefined && { presentes }),
  } as unknown as RetratoAtividade;
};
const dupla = (over: Partial<RetratoPresentes> = {}): RetratoPresentes => ({
  perguntar: true, informado: false, informadoEm: null, informadoPor: null, eu: "t1",
  pessoas: [{ id: "t1", nome: "Ana Lima", responsavel: true, presente: true, horas: null }, { id: "t2", nome: "Beto Souza", responsavel: false, presente: true, horas: null }],
  ...over,
});
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao"), import("@/components/tecnico/pausa")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear();
  presentes = dupla(); status = "EM_ANDAMENTO";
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
const USUARIO = { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

async function abrir() {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() {
    const v = useVista();
    return v?.ver === "os" ? createElement(VistaOs, { key: `${v.a}:${v.e ?? ""}`, atividadeId: v.a, equipamentoId: v.e, incluir: v.inc ?? null }) : null;
  }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]"), "tela carregada");
  await esperar();
}
const pergunta = () => $("[data-pergunta-presentes]");
const caixaDe = (id: string) => $<HTMLInputElement>(`[data-pessoa="${id}"] input`)!;

describe("Quem está junto?", () => {
  it("com a dupla já marcada; quem não veio é desmarcado; a resposta entra na fila sem sinal e a pergunta some", async () => {
    await abrir();
    expect(texto(pergunta())).toContain("Quem está junto?");
    expect(texto(pergunta())).toContain("Ana Lima (responsável)");
    expect([caixaDe("t1").checked, caixaDe("t2").checked]).toEqual([true, true]);
    expect(caixaDe("t1").disabled).toBe(true); // quem está com o aparelho está na atividade
    await clicar(caixaDe("t2"));
    await clicar($("[data-confirmar-presentes]"));
    await esperarAte(() => !pergunta(), "a pergunta sumiu");
    const ops = (await banco.fila()).filter((o) => o.tipo === "presentes");
    expect(ops.map((o) => [o.atividadeId, (o as any).dados])).toEqual([["aA", { tecnicoIds: ["t1"] }]]);
    // Reaberta sem sinal, com a resposta ainda na fila: não pergunta de novo
    act(() => root!.unmount()); caixa.remove();
    await abrir();
    expect(pergunta()).toBeNull();
  });

  it("a resposta não inicia a atividade agendada (as horas contam do início do serviço)", () => {
    expect(iniciaAtividade([{ tipo: "presentes" }])).toBe(false);
    expect(iniciaAtividade([{ tipo: "presentes" }, { tipo: "resposta" }])).toBe(true);
  });

  it.each<[string, () => void]>([
    ["desligada na empresa ou atividade de uma pessoa só", () => { presentes = dupla({ perguntar: false }); }],
    ["já informada", () => { presentes = dupla({ informado: true }); }],
    ["retrato antigo guardado no aparelho", () => { presentes = undefined; }],
    ["atividade concluída", () => { status = "CONCLUIDA"; }],
  ])("não pergunta: %s", async (_n, preparar) => {
    preparar();
    await abrir();
    expect(pergunta()).toBeNull();
  });

  it("a resposta recusada (a equipe mudou no escritório) volta a perguntar e não segura o serviço", () => {
    const a = { id: "aA", status: "EM_ANDAMENTO" }; const op = { tipo: "presentes", atividadeId: "aA" };
    expect(perguntaNoApp(dupla(), a, [{ ...op, estado: "pendente" }])).toBe(false);
    expect(perguntaNoApp(dupla(), a, [{ ...op, estado: "enviada" }])).toBe(false);
    expect(perguntaNoApp(dupla(), a, [{ ...op, estado: "erro" }])).toBe(true);
    expect(perguntaNoApp(dupla(), a, [{ ...op, atividadeId: "aB", estado: "pendente" }])).toBe(true);
    expect(NAO_TRAVAM.has("presentes")).toBe(true);
  });
});
