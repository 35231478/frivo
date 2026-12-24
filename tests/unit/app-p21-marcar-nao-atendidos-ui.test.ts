// @vitest-environment happy-dom
/**
 * P-21 (varredura do app, g2-39) — na folha "Antes de concluir" (P-07), o bloco "Ficam como não atendidos" ganha
 * "Marcar como não atendidos": marca os a fazer de uma vez e já grava o motivo, com a MESMA gravação do "Não atendido"
 * de um equipamento (op "equipamento", `feito: false` + a observação), pela fila. Com o banco do aparelho e o motor
 * reais, SEM SINAL:
 *  - o botão fica no bloco, embaixo da lista; "Continuar" continua lá e não marca nada;
 *  - um toque: uma gravação por equipamento a fazer, na ordem da lista, com "Marcado ao concluir a atividade.";
 *  - sem mais nada faltando, a folha dá lugar ao Concluir (com o recado para a próxima equipe e o resumo com o motivo);
 *  - com as fotos ainda travando, a folha fica só com elas;
 *  - o que já tem motivo não entra nem é trocado; sem a fila, o botão não aparece.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { PRESETS } from "@/lib/permissoes";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { MOTIVO_MARCADO_AO_CONCLUIR, ROTULO_MARCAR_NAO_ATENDIDOS, opsMarcarNaoAtendidos } from "@/lib/tecnico/faltam-ao-concluir";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const f = (id: string, momento: "ANTES" | "DEPOIS") => ({ id, clientId: null, itemId: null, momento, podeMexer: true });
const AMBAS = (id: string) => [f(`${id}a`, "ANTES"), f(`${id}d`, "DEPOIS")];
const equip = (id: string, sala: string, fotos: ReturnType<typeof f>[], o: { feito?: boolean; observacao?: string } = {}) => ({
  vinculoId: `v-${id}`, feito: o.feito ?? true, observacao: o.observacao ?? null, itens: [], respostas: {}, fotos, formulario: null, faltas: vazio, completo: true,
  equipamento: { id, titulo: `Split ${sala}`, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: null, unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null, ambiente: sala, setor: "Bloco A", marca: "LG" },
});
/**
 * Higienização (fotos mínimas 1 e 1, materiais Opcional): Sala 101 atendida com as fotos; Sala 103 e 104 a fazer.
 * `semFoto102`: a Sala 102 atendida sem foto. `motivo105`: a Sala 105 já marcada como não atendida.
 */
const retrato = (o: { semFoto102?: boolean; motivo105?: boolean } = {}): RetratoAtividade => {
  const tipoOs = {
    id: "tHig", nome: "Higienização", cor: "#0ea5e9", etapasEquipamento: "ANTES_DEPOIS_ABAS", abaMateriais: true, checklistGeral: true,
    fotosMinimas: { antes: 1, depois: 1 }, materiaisAoConcluir: "OPCIONAL",
  };
  const equipamentos = [
    equip("e101", "Sala 101", AMBAS("e101")),
    ...(o.semFoto102 ? [equip("e102", "Sala 102", [])] : []),
    equip("e103", "Sala 103", [], { feito: false }),
    equip("e104", "Sala 104", [], { feito: false }),
    ...(o.motivo105 ? [equip("e105", "Sala 105", [], { feito: false, observacao: "Sala trancada" })] : []),
  ];
  const atendidos = equipamentos.filter((e) => e.feito).length;
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Higienização", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Mercado Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Higienização",
      equipamentos: equipamentos.length, atendidos, adicionais: 0, avisos: {},
    },
    execucao: {
      atividade: { id: "aA", titulo: "Higienização", status: "EM_ANDAMENTO", tipoOs }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [], equipamentos, dispensaEquipamento: null,
      conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos, naoAtendidos: equipamentos.length - atendidos, mensagem: null, dispensa: null },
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
const fila = async () => (await banco.fila()).filter((o) => o.tipo !== "visualizada").map((o) => ({ tipo: o.tipo, equipamentoId: (o as any).equipamentoId, dados: (o as any).dados }));
const vista = () => $("[data-vista]")?.getAttribute("data-vista");
const titulo = () => texto($("[role=dialog] h3"));
const MARCADO = { feito: false, observacao: "Marcado ao concluir a atividade." };

async function abrir(r: RetratoAtividade, permissoes = PRESETS.TECNICO) {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim, fotos: v.fotos }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "TECNICO", permissoes, children:
      createElement(ProvedorTecnico, { usuario: { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true }, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) }) }));
  });
  await esperarAte(() => vista() === "os", "OS aberta");
  await esperar();
}
async function concluir() {
  if (!$("[data-menu-os]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-menu-os] [data-concluir-atividade]"));
  await esperarAte(() => !!$("[data-antes-de-concluir]") || !!$("[data-confirmar-conclusao]"), "Concluir aberto");
}

describe("P-21: Marcar como não atendidos, na folha Antes de concluir (sem sinal)", () => {
  it("o botão fica no bloco, embaixo da lista; 'Continuar' continua e não marca nada", async () => {
    await abrir(retrato());
    await concluir();
    expect(titulo()).toBe("Antes de concluir");
    const bloco = $("[data-faltam-ao-concluir]")!;
    expect([...bloco.querySelectorAll("[data-pendente-concluir]")].map((c) => c.getAttribute("data-pendente-concluir"))).toEqual(["e103", "e104"]);
    const botao = bloco.querySelector<HTMLButtonElement>("[data-marcar-nao-atendidos]")!;
    expect(botao).toBeTruthy();
    expect(texto(botao)).toBe(ROTULO_MARCAR_NAO_ATENDIDOS);
    expect(texto(botao)).toBe("Marcar como não atendidos");
    expect(bloco.lastElementChild).toBe(botao);
    // um título só no bloco (sem parágrafo de instrução)
    expect([...bloco.querySelectorAll("p")].map(texto)).toEqual(["Ficam como não atendidos"]);
    expect(texto($("[data-seguir-para-concluir]"))).toBe("Continuar");
    await clicar($("[data-seguir-para-concluir]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect(await fila()).toEqual([]);
  });

  it("um toque: a gravação do 'Não atendido' em cada a fazer, com o motivo, na ordem; segue para o Concluir com o recado e o resumo", async () => {
    await abrir(retrato());
    await concluir();
    await clicar($("[data-marcar-nao-atendidos]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect(await fila()).toEqual([
      { tipo: "equipamento", equipamentoId: "e103", dados: MARCADO },
      { tipo: "equipamento", equipamentoId: "e104", dados: MARCADO },
    ]);
    // sem mais nada faltando, a folha dá lugar ao Concluir de sempre
    expect(titulo()).toBe("Concluir atividade");
    expect($("[data-antes-de-concluir]")).toBeNull();
    // A26: equipamento não atendido pede o recado para a próxima equipe
    expect($("[data-campo-recado]")).toBeTruthy();
    // o resumo do app já traz os dois; o motivo da marcação em lote não vai para o cliente (24/12)
    const resumo = $<HTMLTextAreaElement>("[data-resumo-escritorio] textarea")!.value;
    expect(resumo.split("\n")[0]).toBe("Higienização de 1 equipamento no local Bloco A.");
    expect(resumo).toMatch(/^2 equipamentos não atendidos: .+\.$/m);
    expect(resumo).not.toMatch(/marcado ao concluir/i);
    await clicar($("[data-confirmar-conclusao]"));
    await esperarAte(() => !$("[data-confirmar-conclusao]"), "concluído");
    expect((await fila()).map((o) => o.tipo)).toEqual(["equipamento", "equipamento", "concluir"]);
  });

  it("marcados, a lista da OS mostra os dois como Não atendido; reabrir o Concluir não mostra mais a folha", async () => {
    await abrir(retrato());
    await concluir();
    await clicar($("[data-marcar-nao-atendidos]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    await clicar($("[role=dialog] button[aria-label='Fechar']"));
    await esperarAte(() => !$("[role=dialog]"), "Concluir fechado");
    expect($("[data-equip-linha='e103']")!.getAttribute("data-situacao")).toBe("nao-atendido");
    expect($("[data-equip-linha='e104']")!.getAttribute("data-situacao")).toBe("nao-atendido");
    // nada mais a fazer: "Concluir atividade" volta a ser o botão principal (fora do menu) e abre direto no Concluir
    expect($("[data-menu-os]")).toBeNull();
    await clicar($("[data-concluir-atividade]"));
    await esperarAte(() => !!$("[data-antes-de-concluir]") || !!$("[data-confirmar-conclusao]"), "Concluir aberto");
    expect($("[data-antes-de-concluir]")).toBeNull();
    expect(titulo()).toBe("Concluir atividade");
  });

  it("com as fotos ainda travando (Técnico sem a permissão), a folha fica só com elas", async () => {
    await abrir(retrato({ semFoto102: true }));
    await concluir();
    await clicar($("[data-marcar-nao-atendidos]"));
    await esperarAte(() => !$("[data-faltam-ao-concluir]"), "bloco saiu");
    expect(titulo()).toBe("Antes de concluir");
    expect($("[data-sala-sem-foto='e102']")).toBeTruthy();
    expect($("[data-marcar-nao-atendidos]")).toBeNull();
    expect(texto($("[data-tirar-as-fotos]"))).toBe("Tirar as fotos");
    expect($("[data-confirmar-conclusao]")).toBeNull();
    expect((await fila()).map((o) => `${o.tipo} ${o.equipamentoId}`)).toEqual(["equipamento e103", "equipamento e104"]);
  });

  it("o já marcado com motivo não entra na lista nem tem o motivo trocado", async () => {
    await abrir(retrato({ motivo105: true }));
    await concluir();
    expect([...$$("[data-faltam-ao-concluir] [data-pendente-concluir]")].map((c) => c.getAttribute("data-pendente-concluir"))).toEqual(["e103", "e104"]);
    await clicar($("[data-marcar-nao-atendidos]"));
    await esperarAte(() => !!$("[data-confirmar-conclusao]"), "Concluir");
    expect((await fila()).map((o) => o.equipamentoId)).toEqual(["e103", "e104"]);
    expect($<HTMLTextAreaElement>("[data-resumo-escritorio] textarea")!.value).toContain("Sala 105 (sala trancada)");
  });
});

describe("P-21: as operações e a folha sem a fila", () => {
  const e = (id: string, feito: boolean, observacao: string | null) => ({ equipamento: { id } as any, feito, observacao });
  it("opsMarcarNaoAtendidos: a op do 'Não atendido' para cada a fazer sem motivo; o atendido e o que tem motivo ficam de fora", () => {
    expect(MOTIVO_MARCADO_AO_CONCLUIR).toBe("Marcado ao concluir a atividade.");
    expect(opsMarcarNaoAtendidos("aA", [e("e1", false, null), e("e2", true, null), e("e3", false, "Sala trancada"), e("e4", false, "  ")])).toEqual([
      { tipo: "equipamento", atividadeId: "aA", equipamentoId: "e1", dados: { feito: false, observacao: "Marcado ao concluir a atividade." } },
      { tipo: "equipamento", atividadeId: "aA", equipamentoId: "e4", dados: { feito: false, observacao: "Marcado ao concluir a atividade." } },
    ]);
    expect(opsMarcarNaoAtendidos("aA", [])).toEqual([]);
  });
  it("sem a fila (sem onMarcarNaoAtendidos), a folha não mostra o botão", async () => {
    const { FolhaAntesDeConcluir } = await import("@/components/tecnico/faltam-ao-concluir");
    const r = retrato();
    const aFazer = (r.execucao.equipamentos as any[]).filter((x) => !x.feito);
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement(FolhaAntesDeConcluir, {
        antes: { incompletos: 0, semEquipamento: false, naoAtendidos: aFazer.length, fotos: 0, materiais: false, podePularFotos: false },
        incompletos: [], semEquipamento: null, naoAtendidos: aFazer, regraFotos: null, salasSemFoto: [],
        onIr() {}, onMateriais() {}, onSeguir() {}, onVoltar() {},
      }));
    });
    expect($("[data-faltam-ao-concluir]")).toBeTruthy();
    expect($("[data-marcar-nao-atendidos]")).toBeNull();
  });
});
