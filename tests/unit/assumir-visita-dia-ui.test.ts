// @vitest-environment happy-dom
/** Assumir visita (24/12): no Hoje, a visita assumida tem UMA linha, a do dia, com o "Desfazer" no próprio cartão. Dados fictícios. */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

const HOJE = "2026-11-12";
const cartao = (id: string, hora: string) => ({
  atividadeId: id, osId: `os-${id}`, osNumero: `OS-${id}`, titulo: "Atendimento", tipoOs: "Orçamento/Vistoria", status: "AGENDADA", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora,
  duracaoMin: 60, telefone: null, cliente: "Padaria Fictícia", unidade: null, endereco: "", rota: null, descricao: "", equipamentos: 1, atendidos: 0, adicionais: 0, chamado: false, orientacao: "", avisos: {},
});
const visita = (id: string, assumida: boolean) => ({
  atividadeId: id, osNumero: `OS-${id}`, hora: "14:00", cliente: "Padaria Fictícia", unidade: null, cidade: null, tipoOs: "Orçamento/Vistoria", colega: { id: "tB", nome: "Bruno" }, assumida,
});
let online = true, doDia: unknown[] = [], daEquipe: unknown[] = [];
const enviados: any[] = [];
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Ana" }, dia: HOJE, atividades: doDia, anteriores: [], daEquipe });
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    enviados.push(...operacoes);
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let raiz: Root, caixa: HTMLDivElement, banco: BancoTecnico, motor: MotorSync;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function ate(cond: () => boolean, oque: string) {
  for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${oque}`);
}

beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2026-11-12T15:00:00.000Z"));
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviados.length = 0; window.localStorage.clear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => { act(() => raiz.unmount()); document.body.innerHTML = ""; banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); });

async function abrir() {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { MeuDia } = await import("@/components/tecnico/meu-dia");
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  const usuario = { id: "uT", nome: "Ana", email: "ana@exemplo.com", empresaNome: "Clima Fictícia", podeGravar: true };
  await act(async () => { raiz.render(createElement(ProvedorTecnico, { usuario, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(MeuDia) })); });
  await ate(() => $$("[data-cartao]").length > 0, "o dia na tela");
  await esperar();
}
const vezes = (texto: string) => document.body.textContent!.split(texto).length - 1;
const tocar = async (s: string) => { expect($$(s)[0], s).toBeTruthy(); await act(async () => { $$(s)[0].click(); }); };

describe("a visita assumida no Hoje", () => {
  it("uma linha só: o cartão abre a OS e tem o Desfazer; as do próprio dia não têm", async () => {
    doDia = [cartao("a", "13:00"), cartao("b", "14:00")]; daEquipe = [visita("b", true), visita("c", false)];
    await abrir();
    expect(vezes("OS-b")).toBe(1);
    expect($$("[data-abrir-equipe]")[0].textContent).toContain("(1)");
    const c = $$("[data-secao-depois] [data-cartao='b']")[0];
    expect(c.querySelector("[data-com-quem]")!.textContent).toBe("Assumida de Bruno");
    expect($$("[data-acao-visita='desfazer']")).toHaveLength(1);
    await tocar("[data-cartao='b'] [data-corpo-cartao]");
    expect(window.location.search).toContain("a=b");
  });

  it("a próxima do dia, em destaque, também", async () => {
    doDia = [cartao("b", "14:00")]; daEquipe = [visita("b", true)];
    await abrir();
    expect(vezes("OS-b")).toBe(1);
    expect($$("[data-destaque='b']")).toHaveLength(1);
    expect($$("[data-acao-visita='desfazer']")).toHaveLength(1);
  });

  it("Desfazer sem sinal: sai do dia na hora e volta à lista da equipe, uma vez só; assumir de novo devolve ao dia", async () => {
    doDia = [cartao("a", "13:00"), cartao("b", "14:00")]; daEquipe = [visita("b", true)];
    await abrir();
    online = false;
    await tocar("[data-acao-visita='desfazer']");
    await ate(() => !$$("[data-cartao='b']").length, "sair do dia");
    await tocar("[data-abrir-equipe]");
    expect(vezes("OS-b")).toBe(1);
    expect($$("[data-visita-equipe='b'] [data-com-quem]")[0].textContent).toBe("Com Bruno");
    await tocar("[data-acao-visita='assumir']");
    await ate(() => $$("[data-cartao='b']").length === 1, "voltar ao dia");
    expect(vezes("OS-b")).toBe(1);
    expect(enviados.filter((o) => /Visita/.test(o.tipo))).toHaveLength(0);
  });

  it("assumida sem sinal: a tela não diz que não há mais nada hoje", async () => {
    doDia = [cartao("a", "13:00")]; daEquipe = [visita("c", false)];
    await abrir();
    expect(document.body.textContent).toContain("Nada mais agendado hoje");
    online = false;
    await tocar("[data-abrir-equipe]");
    await tocar("[data-acao-visita='assumir']");
    await ate(() => document.body.textContent!.includes("Assumida, aguardando sinal"), "a visita à espera");
    expect(document.body.textContent).not.toContain("Nada mais agendado hoje");
  });
});
