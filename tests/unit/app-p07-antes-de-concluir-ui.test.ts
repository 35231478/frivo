// @vitest-environment happy-dom
/**
 * P-07 (varredura do app, g2-37) — "ANTES DE CONCLUIR": uma folha só com tudo o que falta, na tela, com o banco do
 * aparelho e o motor reais, SEM SINAL (tudo calculado no aparelho a partir do retrato + fila):
 *  - a lista junta o equipamento (o incompleto que trava e o a fazer que fica como não atendido), as fotos mínimas e os
 *    materiais a confirmar, numa folha só (nada de "Falta 1" › "Continuar" › "Faltam fotos");
 *  - cada item é um atalho: o equipamento, o equipamento já na etapa das fotos, o passo Materiais do Concluir;
 *  - sem a permissão "Concluir sem as fotos mínimas", não há "Concluir mesmo assim" (e "Tirar as fotos" fica);
 *  - com ela, "Concluir mesmo assim" segue para o Concluir e conclui pela fila;
 *  - o que trava continua travando: com o equipamento incompleto, nem quem tem a permissão segue, e o Concluir aberto
 *    pelo atalho dos materiais não conclui.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { PRESETS, type Permissoes } from "@/lib/permissoes";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const f = (id: string, momento: "ANTES" | "DEPOIS") => ({ id, clientId: null, itemId: null, momento, podeMexer: true });
const OK1 = { id: "i1", texto: "Limpeza do filtro", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null };
const equip = (id: string, sala: string, fotos: ReturnType<typeof f>[], o: { feito?: boolean; itens?: unknown[] } = {}) => ({
  vinculoId: `v-${id}`, feito: o.feito ?? true, observacao: null, itens: o.itens ?? [], respostas: {}, fotos, formulario: null, faltas: vazio, completo: true,
  equipamento: { id, titulo: `Split ${sala}`, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null, ambiente: sala, setor: "Bloco A" },
});
const AMBAS = [f("fa", "ANTES"), f("fd", "DEPOIS")];
/**
 * Higienização (fotos mínimas 1 e 1, Antes › Checklist › Depois em abas, materiais Obrigatório): Sala 101 atendida e
 * completa; Sala 102 atendida sem foto; Sala 103 a fazer. `incompleta101`: a Sala 101 com o checklist por responder.
 */
const retrato = (o: { incompleta101?: boolean } = {}): RetratoAtividade => {
  const tipoOs = {
    id: "tHig", nome: "Higienização", cor: "#0ea5e9", etapasEquipamento: "ANTES_DEPOIS_ABAS", abaMateriais: true, checklistGeral: true,
    fotosMinimas: { antes: 1, depois: 1 }, materiaisAoConcluir: "OBRIGATORIO",
  };
  const equipamentos = [
    equip("e101", "Sala 101", AMBAS, o.incompleta101 ? { itens: [OK1] } : {}),
    equip("e102", "Sala 102", []),
    equip("e103", "Sala 103", [], { feito: false }),
  ];
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Higienização", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Higienização",
      equipamentos: equipamentos.length, atendidos: 2, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Higienização", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos, dispensaEquipamento: null,
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 2, naoAtendidos: 1, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
};
// Sem sinal o tempo todo
const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });

let root: Root | null = null; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  sessionStorage.clear(); localStorage.clear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => false });
  (Element.prototype as any).scrollIntoView = vi.fn();
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll<HTMLElement>(sel)];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const fila = async () => (await banco.fila()).filter((o) => o.tipo !== "visualizada").map((o) => ({ tipo: o.tipo, dados: (o as any).dados }));
const vista = () => $("[data-vista]")?.getAttribute("data-vista");
const titulo = () => texto($("[role=dialog] h3"));

async function abrir(r: RetratoAtividade, o: { permissoes?: Permissoes; role?: string } = {}) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim, fotos: v.fotos }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: o.role ?? "TECNICO", permissoes: o.permissoes ?? PRESETS.TECNICO, children:
      createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) }) }));
  });
  await esperarAte(() => vista() === "os", "OS aberta");
  await esperar();
}
const SUPERVISOR = { role: "OPERADOR", permissoes: PRESETS.SUPERVISOR };
/** Concluir pelo menu (⋯): com equipamento a fazer, o principal é o Próximo */
async function concluir() {
  if (!$("[data-menu-os]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-menu-os] [data-concluir-atividade]"));
  await esperarAte(() => !!$("[data-antes-de-concluir]") || !!$("[data-confirmar-conclusao]"), "Concluir aberto");
}
const cartoes = (sel: string, attr: string) => $$(sel).map((c) => `${c.getAttribute(attr)} ${texto(c.querySelector("[data-sala-equip]"))}`);

describe("uma folha só, com equipamento, foto e material faltando", () => {
  it("a lista: os a fazer, as salas sem foto e os materiais, cada um com o seu atalho; nada sobe", async () => {
    await abrir(retrato());
    await concluir();
    expect($$("[role=dialog]")).toHaveLength(1);
    expect(titulo()).toBe("Antes de concluir");
    expect(cartoes("[data-antes-de-concluir] [data-pendente-concluir]", "data-pendente-concluir")).toEqual(["e103 Sala 103"]);
    expect(texto($("[data-ficam-nao-atendidos]"))).toBe("Ficam como não atendidos");
    expect(cartoes("[data-antes-de-concluir] [data-sala-sem-foto]", "data-sala-sem-foto")).toEqual(["e102 Sala 102"]);
    expect(texto($("[data-sala-sem-foto='e102'] [data-falta-foto]"))).toBe("Sem foto de antes e de depois");
    expect(texto($("[data-titulo-aviso-fotos]"))).toBe("Faltam fotos");
    expect(texto($("[data-falta-materiais] p"))).toBe("Materiais");
    expect(texto($("[data-atalho-materiais]"))).toBe("Confirmar os materiais");
    // A ordem: equipamentos, fotos, materiais; sem parágrafo de instrução (um título por bloco)
    const blocos = $$("[data-antes-de-concluir] > div").map((d) => [...d.attributes].map((a) => a.name).find((n) => n.startsWith("data-")) ?? "botoes");
    expect(blocos).toEqual(["data-faltam-ao-concluir", "data-aviso-fotos-minimas", "data-falta-materiais", "botoes"]);
    expect($$("[data-antes-de-concluir] p").map(texto)).toEqual(["Ficam como não atendidos", "Faltam fotos", "Materiais"]);
    // Ainda não é o Concluir
    expect($("[data-confirmar-conclusao]")).toBeNull();
    expect(await fila()).toEqual([]);
  });
  it("com equipamento incompleto: o que falta nele entra na mesma folha, junto das fotos e dos materiais", async () => {
    await abrir(retrato({ incompleta101: true }));
    await concluir();
    expect($$("[role=dialog]")).toHaveLength(1);
    expect(titulo()).toBe("Antes de concluir");
    expect(texto($("[data-titulo-pendencias]"))).toBe("Falta para concluir");
    expect(cartoes("[data-pendencia-concluir]", "data-pendencia-concluir")).toEqual(["e101 Sala 101"]);
    expect($$("[data-pendencia-concluir='e101'] [data-falta-item]").map(texto)).toEqual(["1 item sem resposta (“Limpeza do filtro”)"]);
    expect(cartoes("[data-antes-de-concluir] [data-pendente-concluir]", "data-pendente-concluir")).toEqual(["e103 Sala 103"]);
    expect(cartoes("[data-antes-de-concluir] [data-sala-sem-foto]", "data-sala-sem-foto")).toEqual(["e102 Sala 102"]);
    expect($("[data-atalho-materiais]")).toBeTruthy();
  });
});

describe("o atalho leva ao item", () => {
  it("o a fazer: fecha a folha e abre o equipamento", async () => {
    await abrir(retrato());
    await concluir();
    await clicar($("[data-pendente-concluir='e103']"));
    await esperarAte(() => vista() === "equipamento" && $("[data-vista]")?.getAttribute("data-equipamento") === "e103", "abriu a Sala 103");
    expect($("[data-antes-de-concluir]")).toBeNull();
  });
  it("o incompleto: abre o equipamento", async () => {
    await abrir(retrato({ incompleta101: true }));
    await concluir();
    await clicar($("[data-pendencia-concluir='e101']"));
    await esperarAte(() => vista() === "equipamento" && $("[data-vista]")?.getAttribute("data-equipamento") === "e101", "abriu a Sala 101");
  });
  it("a sala sem foto: abre o equipamento já na etapa da foto que falta (Antes), não na última", async () => {
    await abrir(retrato());
    await concluir();
    await clicar($("[data-sala-sem-foto='e102']"));
    await esperarAte(() => vista() === "equipamento" && $("[data-vista]")?.getAttribute("data-equipamento") === "e102", "abriu a Sala 102");
    expect(window.location.search).toContain("fotos=1");
    expect($("[role=tab][data-etapa='antes']")!.getAttribute("aria-selected")).toBe("true");
    expect($("[role=tab][data-etapa='depois']")!.getAttribute("aria-selected")).toBe("false");
  });
  it("o endereço do atalho das fotos (…&fotos=1) vai e volta; sem ele, como antes", async () => {
    const { lerVista, urlDaVista } = await import("@/components/tecnico/contexto");
    expect(urlDaVista({ ver: "os", a: "aA", e: "e1", fotos: true })).toBe("/tecnico?ver=os&a=aA&e=e1&fotos=1");
    expect(lerVista("?ver=os&a=aA&e=e1&fotos=1")).toEqual({ ver: "os", a: "aA", e: "e1", fotos: true });
    expect(lerVista("?ver=os&a=aA&e=e1")).toEqual({ ver: "os", a: "aA", e: "e1" });
  });
  it("os materiais: abre o Concluir no passo Materiais (sem gravar nada)", async () => {
    await abrir(retrato(), SUPERVISOR);
    await concluir();
    await clicar($("[data-atalho-materiais]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect(titulo()).toBe("Concluir atividade");
    expect($("[data-passo-materiais]")!.getAttribute("data-passo-materiais")).toBe("a-confirmar");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(await fila()).toEqual([]);
  });
});

describe("Concluir mesmo assim: só com a permissão", () => {
  it("Técnico (sem a permissão “Concluir sem as fotos mínimas”): sem “Concluir mesmo assim” nem “Continuar”; “Tirar as fotos” abre a sala", async () => {
    await abrir(retrato());
    await concluir();
    expect($("[data-concluir-mesmo-assim]")).toBeNull();
    expect($("[data-seguir-para-concluir]")).toBeNull();
    expect(texto($("[data-tirar-as-fotos]"))).toBe("Tirar as fotos");
    // O porquê no (i) das fotos
    expect($("[data-aviso-fotos-minimas] button[aria-label*='Fotos mínimas']")).toBeTruthy();
    await clicar($("[data-tirar-as-fotos]"));
    await esperarAte(() => vista() === "equipamento" && $("[data-vista]")?.getAttribute("data-equipamento") === "e102", "abriu a Sala 102");
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
  });
  it("“Tirar as fotos” abre a câmera direto, só nas fotos que faltam; fechar volta às fotos e não reabre (24/12)", async () => {
    const trilha = { stop: vi.fn(), getCapabilities: () => ({}), applyConstraints: vi.fn(async () => {}) };
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [trilha], getVideoTracks: () => [trilha] }));
    Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: { getUserMedia, enumerateDevices: async () => [] } });
    Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: async () => undefined });
    Object.defineProperty(HTMLMediaElement.prototype, "srcObject", { configurable: true, writable: true, value: null });
    try {
      await abrir(retrato());
      await concluir();
      const falta = texto($("[data-sala-sem-foto=e102] [data-falta-foto]"));
      await clicar($("[data-tirar-as-fotos]"));
      await esperarAte(() => !!$("[data-camera-sequencia]"), "câmera aberta");
      expect($("[data-vista]")?.getAttribute("data-equipamento")).toBe("e102");
      expect(texto($("[data-rotulo-passo]"))).toBe(/antes/.test(falta) ? "Foto antes" : "Foto depois");
      // O pedido sai do endereço: voltar ou reabrir o app não abre a câmera de novo
      expect(window.location.search).toContain("fotos=1");
      await clicar($("[data-fechar-camera]"));
      await esperarAte(() => !$("[data-camera-sequencia]"), "câmera fechada");
      await esperar();
      expect($("[data-camera-sequencia]")).toBeNull();
      expect(vista()).toBe("equipamento");
      expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
    } finally { Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: undefined }); }
  });
  it("Técnico pelo atalho dos materiais: o Concluir abre, mas as fotos ainda travam (linha com Ver, botão desligado)", async () => {
    await abrir(retrato());
    await concluir();
    await clicar($("[data-atalho-materiais]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    await clicar($("[data-nao-usei-material]"));
    expect($("[data-trava-materiais]")).toBeNull();
    expect(texto($("[data-falta-antes] span"))).toBe("Falta para concluir");
    expect(texto($("[data-falta-antes] [data-ver-antes]"))).toBe("Ver");
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-ver-antes]"));
    expect(titulo()).toBe("Antes de concluir");
    // O material já confirmado sai da lista
    expect($("[data-atalho-materiais]")).toBeNull();
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
  });
  it("Supervisor (com a permissão): “Concluir mesmo assim” segue para o Concluir e conclui pela fila, sem sinal", async () => {
    await abrir(retrato(), SUPERVISOR);
    await concluir();
    expect(texto($("[data-concluir-mesmo-assim]"))).toBe("Concluir mesmo assim");
    expect($("[data-tirar-as-fotos]")).toBeNull();
    await clicar($("[data-concluir-mesmo-assim]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect($("[data-falta-antes]")).toBeNull();
    expect(texto($("[data-fotos-puladas]"))).toMatch(/^Sem as fotos mínimas: Sala 102 ?Ver$/);
    // O material continua obrigatório no passo, como antes
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-nao-usei-material]"));
    expect(($("[data-confirmar-conclusao]") as HTMLButtonElement).disabled).toBe(false);
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => !$("[data-confirmar-conclusao]"), "concluído");
    expect((await fila()).map((o) => o.tipo)).toEqual(["semMaterial", "concluir"]);
  });
  it("Supervisor com equipamento incompleto: o incompleto trava para todos (sem “Concluir mesmo assim”)", async () => {
    await abrir(retrato({ incompleta101: true }), SUPERVISOR);
    await concluir();
    expect($("[data-concluir-mesmo-assim]")).toBeNull();
    expect($("[data-seguir-para-concluir]")).toBeNull();
    expect($("[data-tirar-as-fotos]")).toBeNull();
    expect(texto($("[data-voltar-antes]"))).toBe("Voltar");
    await clicar($("[data-voltar-antes]"));
    expect($("[role=dialog]")).toBeNull();
    expect(await fila()).toEqual([]);
  });
});
