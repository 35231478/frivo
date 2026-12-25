// @vitest-environment happy-dom
/**
 * App do colaborador: o formulário vinculado ao TIPO DE OS, uma vez por atividade, SEM SINAL (retrato + fila).
 *  - obrigatório ao iniciar: depois do "Cheguei", o botão é "Responder formulário" e o equipamento espera; a última
 *    resposta leva o início atrás dela na fila;
 *  - obrigatório ao concluir: a folha "Antes de concluir" mostra o formulário com o que falta e o atalho;
 *  - obrigatório ao impedir: "Encerrar sem concluir" mostra o formulário antes.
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


const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
type Obriga = { obrigatorioIniciar?: boolean; obrigatorioConcluir?: boolean; obrigatorioImpedir?: boolean };
let obriga: Obriga = {}; let status = "AGENDADA"; let pausa: Record<string, unknown> | null = null;
const campo = (id: string, label: string, ordem: number, obrigatorio = true) => ({ id, label, tipo: "SIM_NAO", obrigatorio, ordem, opcoes: null, ativo: true });
const retrato = (): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Instalação", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: null, hora: null,
    duracaoMin: 60, cliente: "Cliente Demo", telefone: null, unidade: "Matriz", endereco: "Rua Demo, 1", rota: null, descricao: "Serviço", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: { CHEGOU: new Date().toISOString() },
  },
  execucao: {
    atividade: { id: "aA", titulo: "Instalação", status, tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
    bloqueada: false, adicionais: [], avisos: { CHEGOU: new Date().toISOString() }, materiais: [], comentarios: [], fotosServico: [], fotosGeraisOutras: 0, pausa,
    dispensaEquipamento: { motivo: "TIPO", texto: "Este tipo de OS não exige equipamento." },
    formulariosAtividade: [{ id: "f1", nome: "Laudo", obrigatorioIniciar: false, obrigatorioConcluir: false, obrigatorioImpedir: false, ...obriga, campos: [campo("k1", "Instalação conforme?", 0), campo("k2", "Teste feito?", 1)], respostas: {} }],
    equipamentos: [{ vinculoId: "v1", feito: false, observacao: null, itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: true,
      equipamento: { id: "eqA", titulo: "Split Sala 101", descricao: "Split", fabricante: "Marca Demo", tag: null, numeroSerie: null, local: "Sala 101", unidade: "Matriz", ativo: true, tipo: { id: "te1", nome: "Split" } } }],
    conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 1, mensagem: null, dispensa: null },
  },
  equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear(); localStorage.clear();
  obriga = {}; status = "AGENDADA"; pausa = null;
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  const avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
});
afterEach(async () => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 5)); }); };
async function esperarAte(cond: () => boolean, msg: string) { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const vista = () => $("[data-vista]")?.getAttribute("data-vista");
const tipos = async () => (await banco.fila()).map((o) => o.tipo).filter((t) => t !== "visualizada");
const marcar = async (n: number, v: "Sim" | "Não") => {
  const antes = (await tipos()).length;
  await clicar(document.body.querySelectorAll(`[data-form-atividade] [data-resposta-sim-nao=${v}]`)[n]);
  for (let i = 0; i < 100 && (await tipos()).length === antes; i++) await esperar(1);
  await esperar();
};

async function abrir(url = "/tecnico?ver=os&a=aA") {
  await banco.guardarRetrato(retrato(), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, formularioId: v.f, fim: v.fim, primeiro: v.primeiro }) : null; }
  window.history.replaceState(null, "", url);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => !!vista(), "tela aberta");
  await esperar();
}

describe("formulário do tipo de OS no app, sem sinal", () => {
  it("obrigatório ao iniciar: o equipamento espera, a última resposta leva o início atrás dela", async () => {
    obriga = { obrigatorioIniciar: true };
    await abrir();
    expect(texto($("[data-acao-principal]"))).toBe("Responder formulário");
    expect(texto($("[data-formulario-atividade=f1]"))).toBe("LaudoObrigatório ao iniciar0 de 2");
    await clicar($("[data-equip-linha=eqA]"));
    expect(vista()).toBe("os");
    await clicar($("[data-acao-principal=formulario]"));
    expect(vista()).toBe("formulario-atividade");
    expect(texto($("[data-faltam-respostas]"))).toBe("Respostas obrigatórias em falta: 2");
    await marcar(0, "Sim");
    expect(await tipos()).toEqual(["formularioAtividade"]);
    await marcar(1, "Sim");
    expect(await tipos()).toEqual(["formularioAtividade", "formularioAtividade", "iniciar"]);
    expect($("[data-faltam-respostas]")).toBeNull();
    await clicar($("[data-continuar-formulario]"));
    expect(vista()).toBe("equipamento");
  });

  it("depois do Cheguei, a OS abre no formulário que falta; o endereço do equipamento também espera", async () => {
    obriga = { obrigatorioIniciar: true };
    await abrir("/tecnico?ver=os&a=aA&primeiro=1");
    await esperarAte(() => vista() === "formulario-atividade", "abriu o formulário");
  });

  it("obrigatório ao concluir: a folha mostra o formulário com o que falta e o atalho; não trava o começo", async () => {
    obriga = { obrigatorioConcluir: true }; status = "EM_ANDAMENTO";
    await abrir();
    await clicar($("[data-equip-linha=eqA]"));
    expect(vista()).toBe("equipamento");
    act(() => { window.history.replaceState(null, "", "/tecnico?ver=os&a=aA"); window.dispatchEvent(new PopStateEvent("popstate")); });
    await esperarAte(() => vista() === "os", "voltou para a OS");
    await clicar($("[data-mais-acoes]"));
    await clicar([...document.body.querySelectorAll("[data-menu-os] button")].find((b) => /Concluir/.test(texto(b))));
    await esperarAte(() => !!$("[data-antes-de-concluir]"), "folha aberta");
    expect(texto($("[data-formularios-que-faltam]"))).toContain("Instalação conforme?Teste feito?");
    expect($("[data-seguir-para-concluir]")).toBeNull();
    await clicar($("[data-formularios-que-faltam] [data-formulario-atividade=f1]"));
    await esperarAte(() => vista() === "formulario-atividade", "atalho abre o formulário");
    await marcar(0, "Sim"); await marcar(1, "Não");
    expect(await tipos()).toEqual(["formularioAtividade", "formularioAtividade"]);
  });

  it("obrigatório ao impedir: encerrar sem concluir mostra o formulário antes", async () => {
    obriga = { obrigatorioImpedir: true }; status = "EM_ANDAMENTO";
    pausa = { clientId: "8c1c4c9e-2f5e-4f5f-9d55-0f3a4d7a1b11", motivo: "Falta de peça", impedimento: true, inicio: new Date().toISOString(), observacao: null };
    await abrir();
    await clicar($("[data-encerrar-nao-concluida]"));
    expect($("[data-falta-para-encerrar]")).toBeTruthy();
    expect($("[data-modal-encerrar-visita]")).toBeNull();
    await clicar($("[data-falta-para-encerrar] [data-formulario-atividade=f1]"));
    await marcar(0, "Sim"); await marcar(1, "Sim");
    await clicar($("[data-continuar-formulario]"));
    await esperarAte(() => vista() === "os", "voltou");
    await clicar($("[data-encerrar-nao-concluida]"));
    expect($("[data-modal-encerrar-visita]")).toBeTruthy();
  });
});
