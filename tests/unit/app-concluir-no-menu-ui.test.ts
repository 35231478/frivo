// @vitest-environment happy-dom
/**
 * Item 14 (D3, 2ª rodada do app) — "CONCLUIR ATIVIDADE" NO FIM DO MENU e o "FALTAM N", na tela, com o banco do aparelho
 * e o motor reais (sem sinal: tudo calculado no aparelho a partir do retrato + fila):
 *  - o Concluir é o último item do "Mais opções" (⋯);
 *  - com equipamento a fazer: a folha (P-07: "Antes de concluir"; antes, "Faltam N") com a lista curta por bloco com os
 *    chips, (i), Continuar e Voltar, sem gravar nada; o atalho abre o equipamento; Voltar fecha; Continuar abre o
 *    Concluir de sempre e conclui pela fila;
 *  - sem pendência: o Concluir direto (o botão principal e o menu nas outras abas);
 *  - respeita: OS dispensada de equipamento (direto), Concluir que já trava (P-07: a trava e os a fazer na mesma
 *    folha, sem Continuar), pausa (sem o Concluir no menu) e só leitura (sem o menu de execução);
 *  - com as fotos mínimas (item 16): P-07, os a fazer e o Faltam fotos (os atendidos) na mesma folha, nunca a mesma
 *    lista duas vezes.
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
import type { FotosMinimas } from "@/lib/tecnico/fotos-minimas";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const f = (id: string, momento: "ANTES" | "DEPOIS") => ({ id, clientId: null, itemId: null, momento, podeMexer: true });
const OK1 = { id: "i1", texto: "Limpeza do filtro", tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem: 1, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null };
const equip = (id: string, sala: string, fotos: ReturnType<typeof f>[], o: { feito?: boolean; observacao?: string; itens?: unknown[]; bloco?: string } = {}) => ({
  vinculoId: `v-${id}`, feito: o.feito ?? true, observacao: o.observacao ?? null, itens: o.itens ?? [], respostas: {}, fotos, formulario: null, faltas: vazio, completo: true,
  equipamento: { id, titulo: `Split ${sala}`, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null, ambiente: sala, setor: o.bloco ?? "Bloco A" },
});
const AMBAS = [f("fa", "ANTES"), f("fd", "DEPOIS")];
type Cena = {
  fotosMinimas?: FotosMinimas; /** Sala 102 atendida sem foto (o Faltam fotos dela, com o mínimo ligado) */ semFoto102?: boolean;
  /** Sem nada a fazer (103 e 104 atendidas) */ tudoFeito?: boolean; /** 104 marcada como não atendida (o resto atendido) */ naoAtendida104?: boolean;
  /** Sala 101 atendida mas com o checklist por responder (o Concluir trava) */ incompleta101?: boolean;
  dispensa?: boolean; pausada?: boolean; bloqueada?: boolean;
};
/** Higienização: Sala 101 e 102 atendidas; Sala 103 (Bloco A) e Sala 001 (Bloco B) a fazer */
const retrato = (o: Cena = {}): RetratoAtividade => {
  const tipoOs = { id: "tHig", nome: "Higienização", cor: "#0ea5e9", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true, fotosMinimas: o.fotosMinimas ?? { antes: 0, depois: 0 } };
  const equipamentos = [
    equip("e101", "Sala 101", AMBAS, o.incompleta101 ? { itens: [OK1] } : {}),
    equip("e102", "Sala 102", o.semFoto102 ? [] : AMBAS),
    equip("e103", "Sala 103", o.tudoFeito ? AMBAS : [], { feito: !!o.tudoFeito }),
    equip("e001", "Sala 001", o.tudoFeito ? AMBAS : [], { feito: !!o.tudoFeito, bloco: "Bloco B", ...(o.naoAtendida104 && { observacao: "Sala trancada" }) }),
  ];
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Higienização", tipoOs: null, status: o.bloqueada ? "CONCLUIDA" : "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Higienização",
      equipamentos: equipamentos.length, atendidos: 2, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Higienização", status: o.bloqueada ? "CONCLUIDA" : "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: !!o.bloqueada, adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos,
      dispensaEquipamento: o.dispensa ? { motivo: "TIPO", texto: "O tipo de OS Higienização não exige equipamento." } : null,
      ...(o.pausada && { pausa: { clientId: "p1", motivo: "Falta de peça", impedimento: true, inicio: "2026-11-12T14:00:00.000Z", observacao: null, pendente: false } }),
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 2, naoAtendidos: 2, mensagem: null, dispensa: null },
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
  (Element.prototype as any).scrollIntoView = function () {};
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

async function abrir(r: RetratoAtividade, o: { permissoes?: Permissoes; role?: string } = {}) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: o.role ?? "TECNICO", permissoes: o.permissoes ?? PRESETS.TECNICO, children:
      createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) }) }));
  });
  await esperarAte(() => vista() === "os", "OS aberta");
  await esperar();
}
const abrirMenu = async () => { if (!$("[data-menu-os]")) await clicar($("[data-mais-acoes]")); await esperarAte(() => !!$("[data-menu-os]"), "menu"); };
const concluirPeloMenu = async () => { await abrirMenu(); await clicar($("[data-menu-os] [data-concluir-atividade]")); };
const pendentes = () => $$("[data-faltam-ao-concluir] [data-pendente-concluir]").map((c) => `${texto(c.querySelector("[data-sala-equip]"))}: ${c.querySelector("[data-chip-estado]")?.getAttribute("data-chip-estado")}`);
const titulo = () => texto($("[role=dialog] h3"));

describe("o menu (⋯) da OS", () => {
  it("“Concluir atividade” é o último item", async () => {
    await abrir(retrato());
    expect($("[data-acao-principal='proximo']")).toBeTruthy();
    await abrirMenu();
    const menu = $("[data-menu-os]")!;
    expect(menu.lastElementChild!.hasAttribute("data-concluir-atividade")).toBe(true);
    expect(texto(menu.lastElementChild)).toBe("Concluir atividade");
    // os outros itens (pausar, orçamento, despesa) vêm antes
    expect(menu.children.length).toBeGreaterThan(1);
    expect($$("[data-menu-os] [data-concluir-atividade]")).toHaveLength(1);
  });
});

describe("com equipamento a fazer: “Faltam N”", () => {
  it("o título, a lista curta por bloco (cada um com o chip), o (i), Seguir e Voltar; nada sobe", async () => {
    await abrir(retrato());
    await concluirPeloMenu();
    await esperarAte(() => !!$("[data-faltam-ao-concluir]"), "Faltam N");
    expect(titulo()).toBe("Antes de concluir"); // P-07 (antes, "Faltam 2")
    expect($("[data-faltam-ao-concluir]")!.getAttribute("data-faltam-ao-concluir")).toBe("2");
    expect(pendentes()).toEqual(["Sala 103: a-fazer", "Sala 001: a-fazer"]);
    expect($$("[data-faltam-ao-concluir] [data-rotulo-bloco]").map(texto)).toEqual(["Bloco A", "Bloco B"]); // g2-12: sem maiúsculas
    expect(texto($("[data-ficam-nao-atendidos]"))).toBe("Ficam como não atendidos");
    // O porquê no (i), sem parágrafo de instrução
    expect($("[data-faltam-ao-concluir] button[aria-label*='Equipamentos a fazer']")).toBeTruthy();
    expect($$("[data-faltam-ao-concluir] p").length).toBe(1);
    expect(texto($("[data-seguir-para-concluir]"))).toBe("Continuar"); // g2-39
    expect(texto($("[data-voltar-antes]"))).toBe("Voltar");
    // P-07: só o aviso (sem fotos nem equipamento incompleto): nada de "Concluir mesmo assim"
    expect($("[data-concluir-mesmo-assim]")).toBeNull();
    // Ainda não é o Concluir
    expect($("[data-confirmar-conclusao]")).toBeNull();
    expect(await fila()).toEqual([]);
  });
  it("o atalho fecha a folha e abre o equipamento", async () => {
    await abrir(retrato());
    await concluirPeloMenu();
    await clicar($("[data-pendente-concluir='e001']"));
    await esperarAte(() => vista() === "equipamento" && $("[data-vista]")?.getAttribute("data-equipamento") === "e001", "abriu a Sala 001");
    expect($("[data-faltam-ao-concluir]")).toBeNull();
  });
  it("Voltar fecha sem abrir o Concluir", async () => {
    await abrir(retrato());
    await concluirPeloMenu();
    await clicar($("[data-voltar-antes]"));
    expect($("[data-faltam-ao-concluir]")).toBeNull();
    expect($("[data-confirmar-conclusao]")).toBeNull();
    expect(await fila()).toEqual([]);
  });
  it("Continuar abre o Concluir de sempre (2 atendidos · 2 não atendidos) e conclui pela fila, sem sinal", async () => {
    await abrir(retrato());
    await concluirPeloMenu();
    await clicar($("[data-seguir-para-concluir]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect($("[data-faltam-ao-concluir]")).toBeNull();
    expect(titulo()).toBe("Concluir atividade");
    // g2-45: a contagem é a primeira linha do resumo (a linha de números à parte saiu)
    expect($("[data-numeros-conclusao]")).toBeNull();
    // G1: o resumo para o cliente começa pelo que foi feito e onde; os não atendidos vêm com o motivo
    const resumo = ($("[data-resumo-escritorio] textarea") as HTMLTextAreaElement).value;
    expect(resumo.split("\n")[0]).toBe("Higienização de 2 equipamentos no local Bloco A.");
    expect(resumo).toMatch(/^2 equipamentos não atendidos: /m);
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => !$("[data-confirmar-conclusao]"), "concluído");
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
  });
  it("Falta 1: com um só a fazer (o outro marcado como não atendido não conta)", async () => {
    await abrir(retrato({ naoAtendida104: true }));
    await concluirPeloMenu();
    await esperarAte(() => !!$("[data-faltam-ao-concluir]"), "Falta 1");
    expect(titulo()).toBe("Antes de concluir");
    expect($("[data-faltam-ao-concluir]")!.getAttribute("data-faltam-ao-concluir")).toBe("1");
    expect(pendentes()).toEqual(["Sala 103: a-fazer"]);
  });
  it("nas outras abas (o principal some) o menu leva ao mesmo Faltam N", async () => {
    await abrir(retrato());
    await clicar($("[role=tab][data-aba='extras']"));
    expect($("[data-acao-principal]")).toBeNull();
    await concluirPeloMenu();
    await esperarAte(() => !!$("[data-faltam-ao-concluir]"), "Faltam N");
    expect(titulo()).toBe("Antes de concluir");
    expect($("[data-faltam-ao-concluir]")!.getAttribute("data-faltam-ao-concluir")).toBe("2");
  });
});

describe("sem pendência: o Concluir direto", () => {
  it("tudo atendido: o botão principal é o Concluir e abre direto (o menu não repete o Concluir)", async () => {
    await abrir(retrato({ tudoFeito: true }));
    await clicar($("[data-acao-principal='concluir']"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect($("[data-faltam-ao-concluir]")).toBeNull();
  });
  it("o que sobrou foi marcado como não atendido: direto", async () => {
    await abrir(retrato({ tudoFeito: true, naoAtendida104: true }));
    await clicar($("[data-acao-principal='concluir']"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect($("[data-faltam-ao-concluir]")).toBeNull();
  });
});

describe("respeita o que já existe", () => {
  it("OS dispensada de equipamento (o tipo não exige): o menu leva direto ao Concluir", async () => {
    await abrir(retrato({ dispensa: true }));
    await concluirPeloMenu();
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect($("[data-faltam-ao-concluir]")).toBeNull();
  });
  it("o Concluir já trava (atendido incompleto): P-07, a trava e os a fazer na mesma folha, sem Continuar", async () => {
    await abrir(retrato({ incompleta101: true }));
    await concluirPeloMenu();
    await esperarAte(() => !!$("[data-pendencias]"), "trava");
    expect($$("[role=dialog]")).toHaveLength(1);
    expect(titulo()).toBe("Antes de concluir");
    expect($$("[data-pendencia-concluir]").map((c) => c.getAttribute("data-pendencia-concluir"))).toEqual(["e101"]);
    // O incompleto não se repete entre os a fazer
    expect(pendentes()).toEqual(["Sala 103: a-fazer", "Sala 001: a-fazer"]);
    expect($("[data-seguir-para-concluir]")).toBeNull();
    expect($("[data-concluir-mesmo-assim]")).toBeNull();
    expect($("[data-confirmar-conclusao]")).toBeNull();
  });
  it("pausada (impedimento): o menu não tem o Concluir (o principal é Retomar)", async () => {
    await abrir(retrato({ pausada: true }));
    expect($("[data-acao-principal='retomar']")).toBeTruthy();
    await abrirMenu();
    expect($("[data-menu-os] [data-concluir-atividade]")).toBeNull();
  });
  it("só leitura (concluída): sem o Concluir em lugar nenhum", async () => {
    await abrir(retrato({ bloqueada: true }));
    if ($("[data-mais-acoes]")) await abrirMenu();
    expect($("[data-concluir-atividade]")).toBeNull();
    expect($("[data-faltam-ao-concluir]")).toBeNull();
  });
});

describe("com as fotos mínimas (item 16): P-07, uma folha só", () => {
  it("os a fazer e o Faltam fotos (os atendidos) na mesma folha: nunca a mesma lista", async () => {
    await abrir(retrato({ fotosMinimas: { antes: 1, depois: 1 }, semFoto102: true }));
    await concluirPeloMenu();
    await esperarAte(() => !!$("[data-faltam-ao-concluir]"), "Faltam N");
    expect($$("[role=dialog]")).toHaveLength(1);
    expect(titulo()).toBe("Antes de concluir");
    expect(pendentes()).toEqual(["Sala 103: a-fazer", "Sala 001: a-fazer"]);
    const salasFotos = $$("[data-aviso-fotos-minimas] [data-sala-sem-foto]").map((c) => c.getAttribute("data-sala-sem-foto"));
    expect(salasFotos).toEqual(["e102"]);
    // Técnico sem a permissão de concluir sem as fotos: as fotos seguram, como no item 16 (nem Continuar)
    expect($("[data-concluir-mesmo-assim]")).toBeNull();
    expect($("[data-seguir-para-concluir]")).toBeNull();
    expect(await fila()).toEqual([]);
  });
  it("só faltam fotos (nada a fazer): só o Faltam fotos, sem o Faltam N", async () => {
    await abrir(retrato({ fotosMinimas: { antes: 1, depois: 1 }, semFoto102: true, tudoFeito: true }));
    await clicar($("[data-acao-principal='concluir']"));
    await esperarAte(() => !!$("[data-aviso-fotos-minimas]"), "Faltam fotos");
    expect($("[data-faltam-ao-concluir]")).toBeNull();
  });
  it("Supervisor: Antes de concluir (a fazer e fotos) › Concluir mesmo assim › conclui", async () => {
    await abrir(retrato({ fotosMinimas: { antes: 1, depois: 1 }, semFoto102: true }), { role: "OPERADOR", permissoes: PRESETS.SUPERVISOR });
    await concluirPeloMenu();
    await esperarAte(() => !!$("[data-concluir-mesmo-assim]"), "Antes de concluir");
    expect($("[data-seguir-para-concluir]")).toBeNull();
    expect(pendentes()).toEqual(["Sala 103: a-fazer", "Sala 001: a-fazer"]);
    await clicar($("[data-concluir-mesmo-assim]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "resumo");
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => !$("[data-confirmar-conclusao]"), "concluído");
    expect((await fila()).map((o) => o.tipo)).toEqual(["concluir"]);
  });
});
