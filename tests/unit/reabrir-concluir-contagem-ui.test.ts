// @vitest-environment happy-dom
/**
 * REABRIR OS, item 4 (pedido do Edione, 19/12; caso da OS-4479: concluída no app com 1 de vários aparelhos feito).
 * App de campo, item 1 (versão final, 19/12): o resumo (feitos, com pendência, não atendidos) e a segunda
 * confirmação também com equipamento do local sem registro nesta visita.
 * Com o banco do aparelho e o motor reais, SEM SINAL:
 *  - o Concluir mostra quantos equipamentos foram registrados nesta visita (e de quantos previstos, se a OS tem);
 *  - com "Equipamentos previstos" maior que os registrados, o primeiro toque só pergunta ("Concluir com menos
 *    equipamentos?"); "Voltar e registrar" fecha sem concluir; "Concluir mesmo assim" conclui como antes;
 *  - com "todos os aparelhos" no texto da OS, pergunta enquanto os registrados forem menos que os da unidade;
 *  - sem nada disso, conclui no primeiro toque, como sempre.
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

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z");
const HOJE = "2026-11-12";
const ok = (id: string, texto: string, ordem: number) => ({ id, texto, tipoResposta: "OK_ATENCAO_NA", unidade: null, ordem, pedirFoto: false, pedirObservacao: false, ativo: true, grandeza: null, valorMin: null, valorMax: null });
const ITENS = [ok("i1", "Limpeza dos filtros", 1), ok("i2", "Dreno e bandeja", 2)];
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const r = (extra: object) => ({ status: null, observacao: null, valor: null, unidade: null, audio: false, audioId: null, ...extra });
const equip = (id: string, titulo: string, ambiente: string | null, setor: string | null) => ({
  id, titulo, descricao: "Split", fabricante: "LG", tag: null, numeroSerie: null, local: ambiente, unidade: "Matriz", ativo: true,
  tipo: { id: "te1", nome: "Split Hi-Wall" }, garantiaAte: null, marca: "LG", capacidade: "12000", setor, ambiente,
});
type Eq = { id: string; titulo: string; ambiente: string | null; setor: string | null; respostas?: Record<string, unknown>; aFazer?: boolean };
/** O tipo de OS da atividade (null = sem tipo, como antes) */
let tipoOsTeste: Record<string, unknown> | null = null;
const vinculo = (e: Eq) => {
  if (e.aFazer) return { vinculoId: `v-${e.id}`, feito: false, observacao: null, equipamento: equip(e.id, e.titulo, e.ambiente, e.setor), itens: ITENS, respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false };
  const respostas = (e.respostas ?? { i1: r({ status: "OK" }), i2: r({ status: "OK" }) }) as Record<string, { status: string | null }>;
  const fotos = Object.entries(respostas).filter(([, x]) => x.status === "ATENCAO").map(([itemId]) => ({ id: `f-${e.id}-${itemId}`, clientId: null, itemId, momento: null }));
  return {
    vinculoId: `v-${e.id}`, feito: true, observacao: null, equipamento: equip(e.id, e.titulo, e.ambiente, e.setor),
    itens: ITENS, respostas, fotos, formulario: null, faltas: vazio, completo: true,
  };
};
const execucao = (eqs: Eq[]) => ({
  atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: tipoOsTeste }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
  bloqueada: false, adicionais: [], avisos: {}, materiais: [], comentarios: [],
  equipamentos: eqs.map(vinculo),
  conclusao: { ok: true, semEquipamento: false, pendencias: [], atendidos: eqs.filter((e) => !e.aFazer).length, naoAtendidos: 0, mensagem: null, dispensa: null },
});
const retrato = (eqs: Eq[], cartaoExtra: object = {}, naUnidade: Eq[] = eqs): RetratoAtividade => ({
  cartao: {
    atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
    duracaoMin: 60, iniciadaEm: "2026-11-12T13:00:00.000Z", cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva",
    equipamentos: eqs.length, atendidos: 0, adicionais: 0, avisos: {}, ...cartaoExtra,
  },
  execucao: execucao(eqs),
  equipamentosUnidade: naUnidade.map((e) => ({ ...equip(e.id, e.titulo, e.ambiente, e.setor), tipoEquipamentoId: "te1", qr: null })),
  checklistsPorTipo: { te1: ITENS }, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
} as unknown as RetratoAtividade);

const OS: Eq[] = [
  { id: "e1", titulo: "Split 1", ambiente: "Sala 101", setor: "Bloco A" },
  { id: "e2", titulo: "Split 2", ambiente: "Sala 102", setor: "Bloco A" },
];

const fetchApp = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
let root: Root | null = null; let caixa: HTMLDivElement | null = null; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  tipoOsTeste = null;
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
const desmontar = () => { if (root) act(() => root!.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = null; caixa = null; };
afterEach(() => { desmontar(); banco.fechar(); localStorage.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((res) => setTimeout(res, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") { for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg} — ${texto().slice(0, 1500)}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const area = () => $<HTMLTextAreaElement>("[role=dialog] [data-resumo-escritorio] textarea")!;
const botao = () => $<HTMLButtonElement>("[data-confirmar-conclusao]")!;
const concluidas = async () => (await banco.fila()).filter((o) => o.tipo === "concluir").map((o: any) => o.dados);
const USUARIO = { id: "uT", nome: "Técnico", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

async function abrir(eqs: Eq[] = OS, cartaoExtra: object = {}, naUnidade: Eq[] = eqs, config = CONFIG_APP_PADRAO, op: { antes?: boolean } = {}) {
  await banco.guardarRetrato(retrato(eqs, cartaoExtra, naUnidade), Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() { const v = useVista(); return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e, fim: v.fim }) : null; }
  window.history.replaceState(null, "", "/tecnico?ver=os&a=aA");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, children: createElement(Vistas) })); });
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "os", "OS aberta");
  await esperar();
  if (!$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
  await clicar($("[data-concluir-atividade]"));
  if (op.antes) { await esperarAte(() => !!$("[data-antes-de-concluir]"), "Antes de concluir"); return; }
  await esperarAte(() => !!area(), "Concluir aberto");
}

import { TIPOS_OS_PADRAO } from "@/lib/empresa/padroes";
import {
  avisaNaoAtendidosDoTipo, motivoSegundaConfirmacao, pedeTodosOsAparelhos, registradosNaVisita, resumoDaVisita, semRegistroNoLocal, textoRegistrados, textoResumoDaVisita,
} from "@/lib/tecnico/conferir-conclusao";

describe("item 4: regras puras da segunda confirmação", () => {
  it("'todos os aparelhos' e variações; textos comuns não", () => {
    for (const t of ["Preventiva em todos os aparelhos", "limpar TODAS AS EVAPORADORAS do 2º andar", "todos os 6 splits", "todos os equipamentos da sala", "todas as máquinas"])
      expect(pedeTodosOsAparelhos(t), t).toBe(true);
    for (const t of ["Preventiva", "Split da recepção pingando", "todos os dias", null, undefined, "todo aparelho novo"])
      expect(pedeTodosOsAparelhos(t), String(t)).toBe(false);
  });
  it("contagem e texto", () => {
    expect(registradosNaVisita([{ feito: true }, { feito: false }, { feito: true }])).toBe(2);
    expect(registradosNaVisita(undefined)).toBe(0);
    expect(textoRegistrados(1, 6)).toBe("Equipamentos registrados nesta visita: 1 de 6 previstos");
    expect(textoRegistrados(2, null)).toBe("Equipamentos registrados nesta visita: 2");
    expect(textoRegistrados(1, 1)).toBe("Equipamentos registrados nesta visita: 1 de 1 previsto");
  });
  it("quando pedir: previsto acima dos registrados; 'todos' abaixo da unidade (ou sem a lista)", () => {
    expect(motivoSegundaConfirmacao({ registrados: 1, previsto: 6 })).toBe("A OS prevê 6 equipamentos e só 1 foi registrado nesta visita.");
    expect(motivoSegundaConfirmacao({ registrados: 0, previsto: 2 })).toBe("A OS prevê 2 equipamentos e nenhum foi registrado nesta visita.");
    expect(motivoSegundaConfirmacao({ registrados: 6, previsto: 6 })).toBeNull();
    expect(motivoSegundaConfirmacao({ registrados: 7, previsto: 6 })).toBeNull();
    expect(motivoSegundaConfirmacao({ registrados: 1, textos: ["todos os aparelhos"], naUnidade: 3 })).toBe("A OS pede todos os aparelhos (o local tem 3 equipamentos) e 1 foi registrado nesta visita.");
    expect(motivoSegundaConfirmacao({ registrados: 3, textos: ["todos os aparelhos"], naUnidade: 3 })).toBeNull();
    expect(motivoSegundaConfirmacao({ registrados: 2, textos: ["todos os aparelhos"], naUnidade: null })).toBe("A OS pede todos os aparelhos e 2 foram registrados nesta visita.");
    expect(motivoSegundaConfirmacao({ registrados: 1, textos: ["Preventiva"], naUnidade: 3 })).toBeNull();
  });
});

const UM: Eq[] = [OS[0]];
const SEIS: Eq[] = Array.from({ length: 6 }, (_, i) => ({ id: `u${i}`, titulo: `Split ${i + 1}`, ambiente: `Sala ${201 + i}`, setor: "Bloco B" }));

describe("item 4: o Concluir do app confere a quantidade (sem sinal)", () => {
  it("sem previsto e sem 'todos': mostra a contagem e conclui no primeiro toque, como antes", async () => {
    await abrir();
    expect(texto($("[data-registrados-conclusao]"))).toBe("Equipamentos registrados nesta visita: 2");
    expect(botao().textContent).toBe("Concluir atividade");
    await clicar(botao());
    expect(await concluidas()).toHaveLength(1);
  });

  it("previsto 6, 1 registrado (o caso da OS-4479): pergunta; 'Voltar e registrar' fecha sem concluir; o segundo toque conclui", async () => {
    await abrir(UM, { equipamentosPrevistos: 6 });
    expect(texto($("[data-registrados-conclusao]"))).toBe("Equipamentos registrados nesta visita: 1 de 6 previstos");
    // 23/12 (um dia inteiro): a pergunta empurrava o "Concluir mesmo assim" para fora da tela; o botão volta para a vista
    const vistos: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { vistos.push(this); };
    try { await clicar(botao()); } finally { Element.prototype.scrollIntoView = original; }
    expect(vistos).toEqual([botao()]);
    expect(await concluidas()).toEqual([]);
    expect(texto($("[data-motivo-segunda-confirmacao]"))).toBe("A OS prevê 6 equipamentos e só 1 foi registrado nesta visita.");
    expect(botao().textContent).toBe("Concluir mesmo assim");
    await clicar($("[data-voltar-registrar]"));
    expect($("[data-confirmar-conclusao]")).toBeNull();
    expect(await concluidas()).toEqual([]);

    if (!$("[data-concluir-atividade]")) await clicar($("[data-mais-acoes]"));
    await clicar($("[data-concluir-atividade]"));
    await esperarAte(() => !!area(), "Concluir aberto de novo");
    expect($("[data-segunda-confirmacao]")).toBeNull(); // abre do começo
    await clicar(botao());
    await clicar(botao());
    expect(await concluidas()).toHaveLength(1);
  });

  it("'todos os aparelhos' na OS com 1 de 6 da unidade registrado: pergunta; com todos registrados, não", async () => {
    await abrir(UM, { descricao: "Preventiva em todos os aparelhos" }, SEIS);
    await clicar(botao());
    expect(await concluidas()).toEqual([]);
    expect(texto($("[data-motivo-segunda-confirmacao]"))).toBe("A OS pede todos os aparelhos (o local tem 6 equipamentos) e 1 foi registrado nesta visita.");
    desmontar(); banco.fechar();
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uT");
    motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
    await abrir(OS, { orientacao: "Limpar todos os splits" }, OS);
    await clicar(botao());
    expect($("[data-segunda-confirmacao]")).toBeNull();
    expect(await concluidas()).toHaveLength(1);
  });
});

describe("app de campo, item 1: o resumo e o local sem registro", () => {
  const v = (id: string, feito: boolean, completo: boolean) => ({ feito, completo, equipamento: { id } });
  it("resumo: feitos, com pendência e não atendidos (marcados ou nunca tocados)", () => {
    const r = resumoDaVisita([v("a", true, true), v("b", true, true), v("c", true, false), v("d", false, false), v("e", false, true)]);
    expect(r).toEqual({ feitos: 2, comPendencia: 1, naoAtendidos: 2 });
    expect(textoResumoDaVisita(r)).toBe("2 feitos · 1 com pendência · 2 não atendidos");
    expect(textoResumoDaVisita({ feitos: 1, comPendencia: 0, naoAtendidos: 1 })).toBe("1 feito · 1 não atendido");
    expect(textoResumoDaVisita(resumoDaVisita([]))).toBe("");
  });
  it("sem registro: os do local que nem entraram na visita; sem o local, zero", () => {
    expect(semRegistroNoLocal(["a", "b", "x", "y"], [v("a", true, true), v("b", false, false)])).toBe(2);
    expect(semRegistroNoLocal(["a"], [v("a", true, true), v("novo", true, true)])).toBe(0);
    expect(semRegistroNoLocal(null, [v("a", true, true)])).toBe(0);
    expect(semRegistroNoLocal([], [])).toBe(0);
  });
  it("a segunda confirmação: o previsto e o 'todos' primeiro; depois o local sem registro", () => {
    expect(motivoSegundaConfirmacao({ registrados: 1, semRegistro: 1 })).toBe("1 equipamento deste local está sem registro nesta visita.");
    expect(motivoSegundaConfirmacao({ registrados: 2, semRegistro: 5 })).toBe("5 equipamentos deste local estão sem registro nesta visita.");
    expect(motivoSegundaConfirmacao({ registrados: 2, semRegistro: 0 })).toBeNull();
    // 23/12 (um dia inteiro): o previsto da OS foi atendido: os outros do local não são dela
    expect(motivoSegundaConfirmacao({ registrados: 1, previsto: 1, semRegistro: 2 })).toBeNull();
    expect(motivoSegundaConfirmacao({ registrados: 1, previsto: 1, semRegistro: 2, textos: ["todos os aparelhos"], naUnidade: 3 })).toMatch(/pede todos os aparelhos/);
    expect(motivoSegundaConfirmacao({ registrados: 1, previsto: 3, semRegistro: 5 })).toBe("A OS prevê 3 equipamentos e só 1 foi registrado nesta visita.");
  });

  it("o local tem 6 e a visita registrou 2 (o caso da OS-4479): o resumo no topo, pergunta e o segundo toque conclui", async () => {
    await abrir(OS, {}, [...OS, ...SEIS]);
    expect(texto($("[data-resumo-visita]"))).toBe("2 feitos");
    expect($("[data-sem-registro-local]")!.getAttribute("data-sem-registro-local")).toBe("6");
    await clicar(botao());
    expect(await concluidas()).toEqual([]);
    expect(texto($("[data-motivo-segunda-confirmacao]"))).toBe("6 equipamentos deste local estão sem registro nesta visita.");
    await clicar(botao());
    expect(await concluidas()).toHaveLength(1);
  });
});

describe("menos toques (decisão do Edione, 22/12): a pergunta só no tipo com 'Avisar equipamentos não atendidos'", () => {
  it("regra do tipo: a escolha vale; sem escolha, avisa o que exige equipamento e usa o checklist geral; sem tipo, avisa", () => {
    expect(avisaNaoAtendidosDoTipo({ avisarNaoAtendidos: false, exigeEquipamento: true })).toBe(false);
    expect(avisaNaoAtendidosDoTipo({ avisarNaoAtendidos: true, exigeEquipamento: false })).toBe(true);
    expect(avisaNaoAtendidosDoTipo({ avisarNaoAtendidos: null, exigeEquipamento: true })).toBe(true);
    expect(avisaNaoAtendidosDoTipo({ avisarNaoAtendidos: null, exigeEquipamento: false })).toBe(false);
    // tipo novo de conserto ou vistoria: exige equipamento, mas sem o checklist geral
    expect(avisaNaoAtendidosDoTipo({ avisarNaoAtendidos: null, exigeEquipamento: true, checklistGeral: false })).toBe(false);
    expect(avisaNaoAtendidosDoTipo({ avisarNaoAtendidos: null, exigeEquipamento: true, checklistGeral: true })).toBe(true);
    expect(avisaNaoAtendidosDoTipo(null)).toBe(true);
    // a mesma regra para o nome que for: o nome do tipo não decide nada
    expect(avisaNaoAtendidosDoTipo({ nome: "Manutenção preventiva", avisarNaoAtendidos: false } as never)).toBe(false);
    expect(motivoSegundaConfirmacao({ avisar: false, registrados: 1, previsto: 6, semRegistro: 5, textos: ["todos os aparelhos"] })).toBeNull();
    expect(motivoSegundaConfirmacao({ avisar: true, registrados: 1, semRegistro: 5 })).toBe("5 equipamentos deste local estão sem registro nesta visita.");
  });

  it("cadastro do Tipo de OS (escritório): 'Avisar equipamentos não atendidos' com Padrão, Avisar e Não avisar", async () => {
    const { CADASTROS } = await import("@/lib/cadastros/registro");
    const def = CADASTROS["tipos-os"];
    const campo = def.campos.find((c) => c.key === "avisarNaoAtendidos")!;
    expect(campo.label).toBe("Avisar equipamentos não atendidos");
    expect(campo.opcoes!.map((o) => o.label)).toEqual(["Padrão", "Avisar", "Não avisar"]);
    expect((def.schemaEditar as any).parse({ avisarNaoAtendidos: "false" })).toEqual({ avisarNaoAtendidos: false });
    expect((def.schemaEditar as any).parse({ avisarNaoAtendidos: "true" })).toEqual({ avisarNaoAtendidos: true });
    expect((def.schemaEditar as any).parse({ avisarNaoAtendidos: "" })).toEqual({ avisarNaoAtendidos: null });
    expect((def.schemaCriar as any).parse({ nome: "Novo" }).avisarNaoAtendidos).toBeNull();
    expect((def.schemaEditar as any).safeParse({ avisarNaoAtendidos: "talvez" }).success).toBe(false);
  });

  it("os tipos padrão da empresa nova: ligado na preventiva e no PMOC (os que exigem equipamento), desligado no conserto", () => {
    expect(TIPOS_OS_PADRAO.every((t) => t.avisarNaoAtendidos === t.exigeEquipamento)).toBe(true);
    expect(TIPOS_OS_PADRAO.filter((t) => t.avisarNaoAtendidos).length).toBe(2);
  });

  it("conserto (tipo com 'Não avisar'): o local tem 6 sem registro e a OS prevê 6; conclui no primeiro toque", async () => {
    tipoOsTeste = { id: "tC", nome: "Conserto", cor: "#3b82f6", avisarNaoAtendidos: false };
    await abrir(UM, { equipamentosPrevistos: 6, descricao: "Ver todos os aparelhos" }, [...UM, ...SEIS]);
    await clicar(botao());
    expect($("[data-segunda-confirmacao]")).toBeNull();
    expect(await concluidas()).toHaveLength(1);
  });

  it("preventiva (tipo com 'Avisar'): o mesmo caso pergunta antes de concluir", async () => {
    tipoOsTeste = { id: "tP", nome: "Qualquer nome", cor: "#3b82f6", avisarNaoAtendidos: true };
    await abrir(UM, {}, [...UM, ...SEIS]);
    await clicar(botao());
    expect(await concluidas()).toEqual([]);
    expect(texto($("[data-motivo-segunda-confirmacao]"))).toBe("6 equipamentos deste local estão sem registro nesta visita.");
  });

  it("conserto com vários equipamentos já na OS e um sem atender: a folha 'Antes de concluir' avisa (qualquer tipo)", async () => {
    tipoOsTeste = { id: "tC", nome: "Conserto", cor: "#3b82f6", avisarNaoAtendidos: false };
    await abrir([...OS, { id: "e3", titulo: "Split 3", ambiente: "Sala 103", setor: "Bloco A", aFazer: true }], {}, undefined, CONFIG_APP_PADRAO, { antes: true });
    expect($("[data-ficam-nao-atendidos]")).toBeTruthy();
    expect(texto($("[data-antes-de-concluir]"))).toContain("Split 3");
    expect(await concluidas()).toEqual([]);
  });
});
