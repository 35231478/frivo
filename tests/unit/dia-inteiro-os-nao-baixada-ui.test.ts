// @vitest-environment happy-dom
/**
 * UM DIA INTEIRO (23/12): a OS que veio na troca de técnico foi aberta com sinal, o servidor falhou uma vez e o app
 * ficou em "OS fora do celular", sem botão. Agora: com sinal diz o que houve, tem "Tentar de novo" e baixa sozinho.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const RETRATO = {
  cartao: { atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: null, hora: null, cliente: "Cliente", avisos: {}, equipamentos: 0, atendidos: 0, adicionais: 0 },
  execucao: {
    atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "EM_EXECUCAO", clienteId: "c1", unidadeId: null },
    bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], fotosServico: [], equipamentos: [],
    conclusao: { ok: true, semEquipamento: true, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
};

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let online: boolean; let respostas: number[]; let pedidos: number;
const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const esperar = async (ms = 5) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
async function ate(cond: () => boolean, msg: string, ms = 1500) { const fim = Date.now() + ms; while (Date.now() < fim) { if (cond()) return; await esperar(); } throw new Error(`não aconteceu: ${msg}`); }
const semOs = () => $("[data-vista='os-indisponivel']");

beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; pedidos = 0; respostas = [];
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  const pedir = vi.fn(async (u: RequestInfo | URL) => {
    if (!/\/api\/tecnico\/atividades\/aA$/.test(String(u))) return new Response(JSON.stringify({ resultados: [] }), { status: 200 });
    pedidos++;
    const s = respostas.shift() ?? 200;
    return new Response(JSON.stringify(s === 200 ? RETRATO : { erro: "falha" }), { status: s, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", pedir);
  banco = await BancoTecnico.abrir("uT");
  const motor = new MotorSync(banco, { fetch: pedir as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  montar = () => act(async () => { root.render(createElement(ProvedorTecnico, {
    usuario: { id: "uT", nome: "Helena", email: "h@x.com", empresaNome: "E", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(VistaOs, { atividadeId: "aA" }),
  } as any)); });
});
let montar: () => Promise<void>;
afterEach(() => { act(() => root.unmount()); caixa.remove(); banco.fechar(); vi.unstubAllGlobals(); });

describe("a OS que não baixou", () => {
  it("com sinal e o servidor falhando: diz o que houve e o botão baixa de novo", async () => {
    respostas = [500];
    await montar();
    await ate(() => !!semOs(), "aviso");
    expect(semOs()!.textContent).toContain("OS não baixada");
    expect(semOs()!.textContent).not.toContain("Abra uma vez com sinal");
    await act(async () => { $("[data-baixar-de-novo]")!.click(); });
    await ate(() => !semOs() && !!$("[data-vista]"), "a OS abrir");
    expect(pedidos).toBe(2);
  });

  it("ninguém toca: o app tenta sozinho em instantes", async () => {
    respostas = [500];
    await montar();
    await ate(() => !!semOs(), "aviso");
    await ate(() => !semOs() && !!$("[data-vista]"), "a OS abrir sozinha", 4000);
    expect(pedidos).toBe(2);
  });
});
