// @vitest-environment happy-dom
/**
 * Item 16 (2ª rodada do app) — FOTOS MÍNIMAS POR EQUIPAMENTO na tela, com o banco do aparelho e o motor reais (sem
 * sinal; tudo calculado no aparelho a partir do retrato + fila):
 *  - o contador da OS (aba, bloco) conta o atendido sem foto (P-18) e diz embaixo quais salas estão sem as fotos; o
 *    chip continua dizendo o que falta;
 *  - o Próximo do equipamento abaixo do mínimo: o aviso curto com as salas sem foto (esta e as atendidas antes), cada
 *    uma um atalho; "Seguir sem foto" segue e marca o atendido;
 *  - o Concluir: a lista das salas sem foto antes do resumo; "Concluir mesmo assim" só com a permissão (Supervisor) e
 *    ausente sem ela (Técnico); o atalho abre o equipamento;
 *  - mínimo 0 (a empresa desligou): sem aviso, o contador como antes.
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
const equip = (id: string, sala: string, fotos: ReturnType<typeof f>[], feito = true) => ({
  vinculoId: `v-${id}`, feito, observacao: null, itens: [], respostas: {}, fotos, formulario: null, faltas: vazio, completo: true,
  equipamento: { id, titulo: `Split ${sala}`, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null, ambiente: sala, setor: "Bloco A" },
});
/** Sala 101 com as duas fotos; 102 só com a de depois; 103 sem nenhuma; 104 (opcional) ainda a fazer */
const retrato = (o: { fotosMinimas?: FotosMinimas; comAFazer?: boolean; tipoOs?: null } = {}): RetratoAtividade => {
  const tipoOs = o.tipoOs === null ? null : {
    id: "tHig", nome: "Higienização", cor: "#0ea5e9", etapasEquipamento: "ANTES_DEPOIS", abaMateriais: true, checklistGeral: true,
    fotosMinimas: o.fotosMinimas ?? { antes: 1, depois: 1 },
  };
  const equipamentos = [
    // No caso do Próximo (com uma a fazer), a Sala 102 é a que está aberta: ainda não marcada como atendida
    equip("e1", "Sala 101", [f("f1", "ANTES"), f("f2", "DEPOIS")]), equip("e2", "Sala 102", [f("f3", "DEPOIS")], !o.comAFazer), equip("e3", "Sala 103", []),
    ...(o.comAFazer ? [equip("e4", "Sala 104", [], false)] : []),
  ];
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Higienização", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Higienização",
      equipamentos: equipamentos.length, atendidos: 3, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Higienização", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos, dispensaEquipamento: null,
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: 3, naoAtendidos: o.comAFazer ? 1 : 0, mensagem: null, dispensa: null },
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
const fila = async () => (await banco.fila()).map((o) => ({ tipo: o.tipo, equipamentoId: (o as any).equipamentoId, dados: (o as any).dados }));
const vista = () => $("[data-vista]")?.getAttribute("data-vista");

async function abrir(r: RetratoAtividade, o: { e?: string; permissoes?: Permissoes; role?: string } = {}) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", `/tecnico?ver=os&a=aA${o.e ? `&e=${o.e}` : ""}`);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: o.role ?? "TECNICO", permissoes: o.permissoes ?? PRESETS.TECNICO, children:
      createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) }) }));
  });
  await esperarAte(() => vista() === (o.e ? "equipamento" : "os"), "tela aberta");
  await esperar();
}
const desmontar = async () => { act(() => root!.unmount()); root = null; caixa.remove(); };
const salasDoAviso = () => $$("[data-aviso-fotos-minimas] [data-sala-sem-foto]").map((c) => `${texto(c.querySelector("[data-sala-equip]"))}: ${texto(c.querySelector("[data-falta-foto]"))}`);

describe("o contador da OS: P-18, o atendido conta mesmo sem foto; a falta fica embaixo do contador e no chip", () => {
  it("3 de 3 com o padrão (1 e 1): a aba e o bloco contam; embaixo, as salas sem as fotos; o chip da sala sem foto diz o que falta (g2-01/g2-02)", async () => {
    await abrir(retrato());
    // Direção A: o "3 de 3" fica na barra do cartão do topo; a aba diz quantos são
    expect($("[data-progresso-os]")!.getAttribute("data-progresso-os")).toBe("3/3");
    expect(texto($("[data-atendidos]"))).toBe("3");
    expect(texto($("[data-rotulo-bloco]"))).toMatch(/3 de 3/);
    // P-18: a pendência (a foto que falta) logo embaixo do contador; nada a explicar como "com pendência" no checklist
    expect($("[data-com-pendencia]")).toBeNull();
    expect(texto($("[data-sem-fotos-contador]"))).toBe("Sem as fotos mínimas: Sala 102 e Sala 103");
    expect($("[data-equip-linha='e1'] [data-chip-estado]")!.getAttribute("data-chip-estado")).toBe("feito");
    // g2-01: o atendido sem foto mostra no chip o que falta (antes, "Em andamento")
    const chip2 = $("[data-equip-linha='e2'] [data-chip-estado]")!;
    expect(chip2.getAttribute("data-chip-estado")).toBe("pendente");
    expect(texto(chip2)).toBe("Sem foto de antes");
    // A frase do que falta fica embaixo do nome, na mesma coluna: o nome usa a linha inteira no celular
    expect(chip2!.closest("span.flex-1")!.querySelector("[data-nome-equip]")).toBeTruthy();
    expect(texto($("[data-equip-linha='e3'] [data-chip-estado]"))).toBe("Sem foto de antes e de depois");
    expect($("[data-equip-linha='e3']")!.getAttribute("data-situacao")).toBe("pendente");
  });
  it("mínimo 0 (a empresa desligou) e OS sem tipo: 3 de 3, como antes", async () => {
    await abrir(retrato({ fotosMinimas: { antes: 0, depois: 0 } }));
    // Direção A: o "3 de 3" fica na barra do cartão do topo; a aba diz quantos são
    expect($("[data-progresso-os]")!.getAttribute("data-progresso-os")).toBe("3/3");
    expect(texto($("[data-atendidos]"))).toBe("3");
    expect($("[data-com-pendencia]")).toBeNull();
    expect($("[data-sem-fotos-contador]")).toBeNull();
    act(() => root!.unmount()); root = null; caixa.remove();
    await abrir(retrato({ tipoOs: null }));
    // Direção A: o "3 de 3" fica na barra do cartão do topo; a aba diz quantos são
    expect($("[data-progresso-os]")!.getAttribute("data-progresso-os")).toBe("3/3");
    expect(texto($("[data-atendidos]"))).toBe("3");
  });
});

describe("o Próximo do equipamento abaixo do mínimo", () => {
  it("abre o aviso com as salas sem foto (esta e as atendidas antes), sem gravar nada; o atalho abre a sala", async () => {
    await abrir(retrato({ comAFazer: true }), { e: "e2" });
    const botao = $("[data-concluir-equipamento]")!;
    expect(texto(botao)).toMatch(/^Próximo/);
    expect(texto(botao.querySelector("[data-aviso-fotos]"))).toBe("Sem foto de antes");
    await clicar(botao);
    await esperarAte(() => !!$("[data-aviso-fotos-minimas]"), "aviso");
    expect(texto($("[role=dialog] h3"))).toBe("Faltam fotos");
    expect(salasDoAviso()).toEqual(["Sala 102: Sem foto de antes", "Sala 103: Sem foto de antes e de depois"]);
    expect(texto($("[data-contagem-salas-sem-foto]"))).toBe("2 salas");
    // g2-01: o que falta fica na linha; sem o chip "Em andamento" ao lado
    expect($("[data-aviso-fotos-minimas] [data-chip-estado]")).toBeNull();
    // Curto: sem parágrafo explicando (o porquê fica no (i))
    expect($("[data-aviso-fotos-minimas] [data-dica], [data-aviso-fotos-minimas] button[aria-label*='Fotos mínimas']")).toBeTruthy();
    expect((await fila()).some((o) => o.tipo === "equipamento")).toBe(false);
    // O atalho de outra sala abre o equipamento dela
    await clicar($("[data-sala-sem-foto='e3']"));
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-equipamento") === "e3", "foi para a Sala 103");
    expect($("[data-aviso-fotos-minimas]")).toBeNull();
  });
  it("com a permissão, o botão é “Seguir sem foto”", async () => {
    await abrir(retrato({ comAFazer: true }), { e: "e2", role: "ADMIN" });
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => !!$("[data-seguir-sem-foto]"), "aviso");
    expect(texto($("[data-seguir-sem-foto]"))).toBe("Seguir sem foto");
  });
  it("sem a permissão de concluir sem fotos, o botão diz que elas ficam para depois; ele marca o atendido e segue para o próximo (o contador continua sem contar)", async () => {
    await abrir(retrato({ comAFazer: true }), { e: "e2" });
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => !!$("[data-seguir-sem-foto]"), "aviso");
    expect(texto($("[data-seguir-sem-foto]"))).toBe("Tirar as fotos depois");
    await clicar($("[data-seguir-sem-foto]"));
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-equipamento") === "e4", "foi para a Sala 104");
    expect((await fila()).filter((o) => o.tipo === "equipamento")).toEqual([{ tipo: "equipamento", equipamentoId: "e2", dados: { feito: true } }]);
  });
  it("com as fotos (ou com mínimo 0) segue direto, sem aviso", async () => {
    await abrir(retrato({ comAFazer: true, fotosMinimas: { antes: 0, depois: 0 } }), { e: "e3" });
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-equipamento") === "e4", "seguiu");
    expect($("[data-aviso-fotos-minimas]")).toBeNull();
  });
});

describe("o Concluir com sala sem foto", () => {
  const abrirConcluir = async () => {
    await clicar($("[data-acao-principal='concluir']"));
    await esperarAte(() => !!$("[data-aviso-fotos-minimas]") || !!$("[data-confirmar-conclusao]"), "Concluir aberto");
  };
  it("Técnico (sem a permissão): a lista com atalhos, sem “Concluir mesmo assim”; nada sobe", async () => {
    await abrir(retrato());
    await abrirConcluir();
    expect($("[data-confirmar-conclusao]")).toBeNull();
    // P-07: as fotos entram na folha "Antes de concluir" (uma só)
    expect(texto($("[role=dialog] h3"))).toBe("Antes de concluir");
    expect(texto($("[data-titulo-aviso-fotos]"))).toBe("Faltam fotos");
    expect(salasDoAviso()).toEqual(["Sala 102: Sem foto de antes", "Sala 103: Sem foto de antes e de depois"]);
    expect($("[data-concluir-mesmo-assim]")).toBeNull();
    // g2-38: o botão principal "Tirar as fotos" no lugar do texto cinza; o porquê no (i)
    expect(texto($("[data-tirar-as-fotos]"))).toBe("Tirar as fotos");
    expect($("[data-tirar-as-fotos]")!.className).toContain("bg-primary-600");
    expect($("[data-sem-permissao-fotos]")).toBeNull();
    expect($("[data-aviso-fotos-minimas] button[aria-label*='Fotos mínimas']")).toBeTruthy();
    await clicar($("[data-voltar-antes]"));
    expect($("[data-aviso-fotos-minimas]")).toBeNull();
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(false);
  });
  it("o atalho da sala fecha o Concluir e abre o equipamento", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-sala-sem-foto='e2']"));
    await esperarAte(() => vista() === "equipamento" && $("[data-vista]")?.getAttribute("data-equipamento") === "e2", "abriu a Sala 102");
  });
  it("g2-38: “Tirar as fotos” fecha o Concluir e abre a primeira sala que falta", async () => {
    await abrir(retrato());
    await abrirConcluir();
    await clicar($("[data-tirar-as-fotos]"));
    await esperarAte(() => vista() === "equipamento" && $("[data-vista]")?.getAttribute("data-equipamento") === "e2", "abriu a Sala 102");
  });
  it("Supervisor (com a permissão): “Concluir mesmo assim” segue para o resumo e conclui (o servidor registra quem pulou)", async () => {
    await abrir(retrato(), { role: "OPERADOR", permissoes: PRESETS.SUPERVISOR });
    await abrirConcluir();
    expect(texto($("[data-concluir-mesmo-assim]"))).toBe("Concluir mesmo assim");
    expect($("[data-sem-permissao-fotos]")).toBeNull();
    await clicar($("[data-concluir-mesmo-assim]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "resumo");
    expect(texto($("[data-fotos-puladas]"))).toMatch(/^Sem as fotos mínimas: Sala 102 e Sala 103 ?Ver$/);
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => !$("[data-confirmar-conclusao]"), "concluído");
    expect((await fila()).some((o) => o.tipo === "concluir")).toBe(true);
  });
  it("uma pergunta só: “Seguir sem foto” no equipamento já responde; o Concluir abre no resumo, com a linha e o “Ver”", async () => {
    await abrir(retrato({ comAFazer: true }), { e: "e2", role: "ADMIN" });
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => !!$("[data-seguir-sem-foto]"), "aviso");
    await clicar($("[data-seguir-sem-foto]"));
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-equipamento") === "e4", "foi para a Sala 104");
    await desmontar();
    await abrir(retrato(), { role: "ADMIN" });
    await abrirConcluir();
    expect($("[data-aviso-fotos-minimas]")).toBeNull();
    expect(texto($("[data-fotos-puladas]"))).toMatch(/^Sem as fotos mínimas: Sala 102 e Sala 103 ?Ver$/);
    // "Ver" traz a lista de volta, com os atalhos
    await clicar($("[data-ver-fotos-puladas]"));
    expect(salasDoAviso()).toHaveLength(2);
    await clicar($("[data-concluir-mesmo-assim]"));
    expect($("[data-confirmar-conclusao]")).toBeTruthy();
  });
  it("sem a permissão, a resposta do equipamento não dispensa a trava do fim", async () => {
    await abrir(retrato({ comAFazer: true }), { e: "e2" });
    await clicar($("[data-concluir-equipamento]"));
    await esperarAte(() => !!$("[data-seguir-sem-foto]"), "aviso");
    await clicar($("[data-seguir-sem-foto]"));
    await esperarAte(() => $("[data-vista]")?.getAttribute("data-equipamento") === "e4", "foi para a Sala 104");
    await desmontar();
    await abrir(retrato());
    await abrirConcluir();
    expect(salasDoAviso()).toHaveLength(2);
    expect($("[data-concluir-mesmo-assim]")).toBeNull();
  });
  it("mínimo 0: o Concluir abre direto no resumo, como antes", async () => {
    await abrir(retrato({ fotosMinimas: { antes: 0, depois: 0 } }));
    await abrirConcluir();
    expect($("[data-aviso-fotos-minimas]")).toBeNull();
    expect($("[data-confirmar-conclusao]")).toBeTruthy();
  });
});
