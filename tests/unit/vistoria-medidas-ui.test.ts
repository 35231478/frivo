// @vitest-environment happy-dom
/**
 * MEDIDAS DA VISTORIA na TELA do app, com o banco do aparelho e o motor reais (sem sinal): medir, corrigir o erro,
 * observação junto, o resumo no Concluir e a leitura depois de concluída.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import type { MedidaAmbiente } from "@/lib/tecnico/medidas";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
type Orc = { precisa: boolean; observacao: string | null; aoConcluir: boolean; medidas?: MedidaAmbiente[] };
const SEM: Orc = { precisa: false, observacao: null, aoConcluir: true };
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
async function escrever(el: HTMLElement | null, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  await act(async () => { el!.focus(); Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event(proto === HTMLSelectElement ? "change" : "input", { bubbles: true })); });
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

const medir = async (v: Record<string, string>) => { for (const [k, x] of Object.entries(v)) await escrever($(`[data-campo-medida=${k}]`), x); await clicar($("[data-salvar-medida]")); };
const SHOWROOM: MedidaAmbiente = { ambiente: "Showroom", area: 40, btu: 24000, metros: 8, aparelhos: 1 };

describe("as medidas da vistoria na OS", () => {
  it("mede um ambiente sem sinal: vai para a fila e já aparece na tela; o segundo leva a lista inteira", async () => {
    await abrir(retrato({ orcamento: SEM }));
    await clicar($("[data-adicionar-ambiente]"));
    await medir({ ambiente: "Showroom", area: "40", btu: "24000", metros: "8" });
    expect(await fila()).toEqual([{ tipo: "precisaOrcamento", dados: { marcado: true, observacao: null, medidas: [SHOWROOM] } }]);
    await esperarAte(() => !$("[data-modal-medida]"), "janela fechada");
    expect(texto($("[data-medida='0']"))).toBe("Showroom40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação");
    await clicar($("[data-adicionar-ambiente]"));
    await medir({ ambiente: "Escritório", metros: "5,5", aparelhos: "2" });
    expect((await fila()).at(-1)!.dados.medidas).toEqual([SHOWROOM, { ambiente: "Escritório", area: null, btu: null, metros: 5.5, aparelhos: 2 }]);
  });

  it("sem o nome do ambiente ou com número inválido: o aviso com o problema, nada gravado", async () => {
    await abrir(retrato({ orcamento: SEM }));
    await clicar($("[data-adicionar-ambiente]"));
    await medir({ metros: "8" });
    expect(texto($("[data-erro-medida=ambiente]"))).toBe("Informe o ambiente.");
    await medir({ ambiente: "Sala", metros: "oito" });
    expect($("[data-erro-medida=metros]")).toBeTruthy();
    expect(await fila()).toEqual([]);
  });

  it("a observação para o orçamento vai junto e não apaga as medidas", async () => {
    await abrir(retrato({ orcamento: { ...SEM, precisa: true, medidas: [SHOWROOM] } }));
    await clicar($("[data-observacao-vistoria]"));
    await escrever($("[data-observacao-orcamento]"), " 2 pontos elétricos ");
    await clicar($("[data-salvar-observacao-vistoria]"));
    expect((await fila())[0].dados).toEqual({ marcado: true, observacao: "2 pontos elétricos", medidas: [SHOWROOM] });
  });

  it("no Concluir: quantos ambientes foram medidos, sem campo repetido", async () => {
    await abrir(retrato({ orcamento: { ...SEM, precisa: true, medidas: [SHOWROOM] } }));
    await clicar($("[data-concluir-atividade]"));
    await esperarAte(() => !!$("[data-ambientes-medidos]"), "o Concluir");
    expect(texto($("[data-ambientes-medidos]"))).toBe("1 ambiente medido");
    expect($("[role=dialog] [data-observacao-orcamento]")).toBeNull();
  });

  it("concluída: só leitura; e a OS que não é vistoria não mostra o cartão", async () => {
    await abrir(retrato({ orcamento: { ...SEM, precisa: true, medidas: [SHOWROOM] }, status: "CONCLUIDA", bloqueada: true }));
    expect($("[data-medida='0']")!.hasAttribute("disabled")).toBe(true);
    expect($("[data-adicionar-ambiente]")).toBeNull();
    act(() => root!.unmount()); root = null; caixa.remove();
    await abrir(retrato({ orcamento: { ...SEM, aoConcluir: false } }));
    expect($("[data-medidas-vistoria]")).toBeNull();
  });
});
