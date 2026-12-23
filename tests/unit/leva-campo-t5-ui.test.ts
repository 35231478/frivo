// @vitest-environment happy-dom
/**
 * T5 (leva de campo 05/12) — DESVINCULAR equipamento da OS, nas telas do app (DOM de verdade, com o banco do aparelho e
 * o motor reais):
 *  - o ⋯ do equipamento: "Desvincular desta OS" (continua cadastrado no local), separado do "Desfazer cadastro" (N6);
 *  - o arrasto da linha para a esquerda só REVELA o botão; tocar fora fecha; no previsto, revela "Não atendido";
 *  - sem nada lançado: sai na hora, com "Desfazer" (ainda no aparelho, sai da fila; já enviado, vincula de novo);
 *  - com algo lançado: a pergunta com o que existe e as três saídas (mover, apagar, voltar);
 *  - colega no equipamento: quem não é o responsável só vê o aviso;
 *  - sem sinal: vai para a fila (na ordem) e sobe quando o sinal volta.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { msgSoResponsavel } from "@/lib/tecnico/desvincular";
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const MEIO_DIA = Date.parse("2026-12-05T15:00:00.000Z");
const HOJE = "2026-12-05";
const vazio = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
const info = (id: string, titulo: string) => ({ id, titulo, descricao: "Split", fabricante: "Marca", tag: null, numeroSerie: null, local: "Sala", unidade: "Matriz", ativo: true, tipo: null, garantiaAte: null });
const MEU = { emCampo: true, porMim: true, colegas: [] as string[] };
const PREVISTO = { emCampo: false, porMim: false, colegas: [] as string[] };
const equipTela = (id: string, titulo: string, extra: Record<string, unknown> = {}) =>
  ({ vinculoId: `v-${id}`, feito: false, observacao: null, equipamento: info(id, titulo), itens: [], respostas: {}, fotos: [], formulario: null, faltas: vazio, completo: false, ...extra });
const resp = (status: string) => ({ status, observacao: null, valor: null, unidade: null, audio: false, audioId: null });
const fotos = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, clientId: null, itemId: null, momento: null, pendente: false }));

function retrato(equipamentos: unknown[], { lider = false, desligado = false, unidade = [] as unknown[] } = {}): RetratoAtividade {
  return {
    cartao: {
      atividadeId: "aA", osId: "osA", osNumero: "OS-1", titulo: "Preventiva", tipoOs: null, status: "EM_ANDAMENTO", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
      duracaoMin: 60, cliente: "Cliente Exemplo", telefone: null, unidade: "Matriz", endereco: "Rua Exemplo, 1", rota: null, descricao: "Preventiva", equipamentos: equipamentos.length, atendidos: 0, adicionais: 0, avisos: {},
      iniciadaEm: "2026-12-05T14:00:00.000Z",
    },
    execucao: {
      atividade: { id: "aA", titulo: "Preventiva", status: "EM_ANDAMENTO", tipoOs: null }, os: { id: "osA", numero: "OS-1", status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: { CHEGUEI: "2026-12-05T14:00:00.000Z" }, materiais: [], comentarios: [], equipamentos,
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: unidade, checklistsPorTipo: {}, cadastro: null,
    desvincular: desligado ? null : { lider },
    avisoCliente: null, aceite: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
}

/* ───────── servidor simulado ───────── */
let online = false;
const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const fetchApp = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (!online) throw new TypeError("Failed to fetch");
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body)) as { operacoes: { id: string }[] };
    return json({ resultados: operacoes.map((o) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root | null = null; let caixa: HTMLDivElement | undefined; let banco: BancoTecnico; let motor: MotorSync;
let avisos: typeof import("@/components/ui/avisos");
beforeAll(async () => { await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/execucao")]); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = false; fetchApp.mockClear();
  vi.stubGlobal("fetch", fetchApp);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  (Element.prototype as any).scrollIntoView = function () {};
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchApp as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  avisos = await import("@/components/ui/avisos");
  vi.spyOn(avisos, "toast").mockImplementation(() => {});
});
afterEach(async () => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = ""; root = null;
  (await import("@/components/tecnico/desvincular")).fecharDesfazer();
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const esperar = async (k = 8) => { for (let i = 0; i < k; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean | Promise<boolean>, msg = "condição") { for (let i = 0; i < 150; i++) { if (await cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const naFila = async () => (await banco.fila()).filter((o) => o.tipo === "desvincularEquipamento").map((o) => ("dados" in o ? o.dados : null));
const linhas = () => [...document.body.querySelectorAll("[data-equip-linha]")].map((b) => b.getAttribute("data-equip-linha"));
const USUARIO = { id: "uT", nome: "João Silva", email: "t@x.com", empresaNome: "Empresa", podeGravar: true };

async function montar(r: RetratoAtividade, endereco = "/tecnico?ver=os&a=aA") {
  await banco.guardarRetrato(r, Date.now());
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  function Vistas() {
    const v = useVista();
    return v?.ver === "os" ? createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e }) : null;
  }
  window.history.replaceState(null, "", endereco);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(Vistas) })); });
  await esperar();
}
const abrirLista = async (r: RetratoAtividade) => { await montar(r); await esperarAte(() => !!$("[data-lista-equipamentos]"), "lista da OS"); };
const abrirEquipamento = async (r: RetratoAtividade, id: string) => {
  await montar(r, `/tecnico?ver=os&a=aA&e=${id}`);
  await esperarAte(() => $("[data-vista]")?.getAttribute("data-vista") === "equipamento", "equipamento aberto");
};

/** Arrasta a linha para a esquerda (dx < 0) com o dedo */
async function arrastar(id: string, dx: number) {
  const alvo = $(`[data-linha-arrastavel="${id}"] > div:last-child`)!;
  expect(alvo).toBeTruthy();
  const ev = (tipo: string, x: number) => new PointerEvent(tipo, { bubbles: true, clientX: x, clientY: 100, pointerType: "touch", pointerId: 1 });
  await act(async () => { alvo.dispatchEvent(ev("pointerdown", 300)); });
  for (const p of [0.3, 0.7, 1]) await act(async () => { alvo.dispatchEvent(ev("pointermove", 300 + dx * p)); });
  await act(async () => { alvo.dispatchEvent(ev("pointerup", 300 + dx)); });
  await esperar(2);
}

describe("T5: o ⋯ do equipamento", () => {
  it("\"Desvincular desta OS\" (continua no local) e \"Desfazer cadastro\" lado a lado; sem nada lançado, sai na hora e volta à OS com o Desfazer", async () => {
    await abrirEquipamento(retrato([equipTela("q1", "Split novo", { desvinculo: MEU, cadastradoPorMim: true }), equipTela("q2", "Split antigo", { desvinculo: PREVISTO })]), "q1");
    await clicar($("[data-mais-acoes-equipamento]"));
    expect(texto($("[data-desvincular-equipamento]"))).toBe("Desvincular desta OSContinua cadastrado na unidade");
    expect(texto($("[data-desfazer-cadastro]"))).toBe("Desfazer cadastro");
    await clicar($("[data-desvincular-equipamento]"));
    await esperarAte(async () => (await naFila()).length === 1, "na fila");
    expect(await naFila()).toEqual([{ equipamentoId: "q1", modo: "desvincular" }]);
    await esperarAte(() => !!$("[data-lista-equipamentos]"), "voltou à OS");
    expect(linhas()).toEqual(["q2"]);
    expect(texto($("[data-faixa-desfazer]"))).toBe("DesvinculadoDesfazer");
  });

  it("o previsto não tem o desvincular no ⋯ (fica o não atendido); com a empresa desligada, também não", async () => {
    await abrirEquipamento(retrato([equipTela("q1", "Split previsto", { desvinculo: PREVISTO })]), "q1");
    await clicar($("[data-mais-acoes-equipamento]"));
    expect($("[data-desvincular-equipamento]")).toBeNull();
    expect($("[data-nao-atendido]")).toBeTruthy();
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    await abrirEquipamento(retrato([equipTela("q1", "Split meu", { desvinculo: MEU })], { desligado: true }), "q1");
    await clicar($("[data-mais-acoes-equipamento]"));
    expect($("[data-desvincular-equipamento]")).toBeNull();
  });
});

describe("T5: o arrasto da linha", () => {
  it("revela o botão sem desvincular; tocar fora fecha; tocar na linha aberta só fecha (não abre o equipamento)", async () => {
    await abrirLista(retrato([equipTela("q1", "Split sala", { desvinculo: MEU }), equipTela("q2", "Split hall", { desvinculo: PREVISTO })]));
    await arrastar("q1", -150);
    expect(texto($('[data-acao-arraste="q1"]'))).toBe("Desvincular");
    expect($('[data-linha-arrastavel="q1"]')!.hasAttribute("data-aberta")).toBe(true);
    expect(await naFila()).toEqual([]);
    // Tocar fora fecha
    await act(async () => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); });
    await esperar(2);
    expect($('[data-acao-arraste="q1"]')).toBeNull();
    // Arrasto curto não abre
    await arrastar("q1", -30);
    expect($('[data-linha-arrastavel="q1"]')!.hasAttribute("data-aberta")).toBe(false);
    // Aberta, o toque na linha só fecha
    await arrastar("q1", -150);
    await clicar($('[data-equip-linha="q1"]'));
    expect($("[data-vista]")?.getAttribute("data-vista")).not.toBe("equipamento");
    expect($('[data-linha-arrastavel="q1"]')!.hasAttribute("data-aberta")).toBe(false);
  });

  it("o botão revelado desvincula (sem nada lançado, na hora) e o Desfazer devolve — ainda no aparelho, a operação sai da fila", async () => {
    await abrirLista(retrato([equipTela("q1", "Split sala", { desvinculo: MEU }), equipTela("q2", "Split hall", { desvinculo: PREVISTO })]));
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    await esperarAte(async () => (await naFila()).length === 1, "na fila");
    expect(linhas()).toEqual(["q2"]);
    await clicar($("[data-desfazer]"));
    await esperarAte(async () => (await naFila()).length === 0, "saiu da fila");
    await esperarAte(() => linhas().includes("q1"), "voltou à lista");
    expect($("[data-faixa-desfazer]")).toBeNull();
    // Nada a subir quando o sinal volta
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    expect(fetchApp.mock.calls.filter(([u]) => u === "/api/tecnico/sync")).toHaveLength(0);
  });

  it("Desfazer depois de enviado: vincula de novo pela fila", async () => {
    online = true;
    await abrirLista(retrato([equipTela("q1", "Split sala", { desvinculo: MEU })], { unidade: [{ ...info("q1", "Split sala"), tipoEquipamentoId: null, qr: null }] }));
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    await esperarAte(async () => (await banco.fila()).some((o) => o.tipo === "desvincularEquipamento" && o.estado === "enviada"), "enviado");
    await clicar($("[data-desfazer]"));
    await esperarAte(async () => (await banco.fila()).some((o) => o.tipo === "vincular"), "vincular na fila");
    expect((await banco.fila()).filter((o) => o.tipo === "vincular").map((o) => ("equipamentoIds" in o ? o.equipamentoIds : null))).toEqual([["q1"]]);
    await esperarAte(() => linhas().includes("q1"), "voltou à lista");
  });

  it("no previsto, revela \"Não atendido\" (o motivo, como no ⋯)", async () => {
    await abrirLista(retrato([equipTela("q2", "Split hall", { desvinculo: PREVISTO })]));
    await arrastar("q2", -150);
    expect(texto($('[data-acao-arraste="q2"]'))).toBe("Não atendido");
    await clicar($('[data-acao-arraste="q2"]'));
    expect($("[data-modal-nao-atendido]")).toBeTruthy();
    expect(await naFila()).toEqual([]);
  });
});

describe("T5: a pergunta com o que existe", () => {
  const comRegistros = (extra: Record<string, unknown> = {}) => equipTela("q1", "Split sala", {
    desvinculo: MEU, feito: true, fotos: fotos(7), respostas: { i1: resp("OK"), i2: resp("ATENCAO"), i3: resp("OK") }, ...extra,
  });

  it("três saídas: Voltar não grava; Desvincular e excluir grava a exclusão", async () => {
    await abrirLista(retrato([comRegistros(), equipTela("q2", "Split hall", { desvinculo: PREVISTO })]));
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    expect(texto($("[data-o-que-existe]"))).toBe("7 fotos e 3 respostas neste equipamento");
    expect([$("[data-mover-equipamento]"), $("[data-desvincular-apagar]"), $("[data-voltar-desvincular]")].map((b) => texto(b)))
      .toEqual(["Mover para outro equipamento", "Desvincular e excluir", "Voltar"]);
    await clicar($("[data-voltar-desvincular]"));
    expect($("[data-pergunta-desvincular]")).toBeNull();
    expect(await naFila()).toEqual([]);
    expect(linhas().sort()).toEqual(["q1", "q2"]);
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    await clicar($("[data-desvincular-apagar]"));
    await esperarAte(async () => (await naFila()).length === 1, "na fila");
    expect(await naFila()).toEqual([{ equipamentoId: "q1", modo: "apagar" }]);
    expect(linhas()).toEqual(["q2"]);
    // Com registros, sem o Desfazer (o escritório recupera)
    expect($("[data-faixa-desfazer]")).toBeNull();
  });

  it("Mover para outro equipamento: os outros da OS; o que tem o mesmo item respondido fica sem escolha", async () => {
    await abrirLista(retrato([
      comRegistros(),
      equipTela("q2", "Split hall", { desvinculo: PREVISTO, respostas: { i9: resp("OK") } }),
      equipTela("q3", "Split copa", { desvinculo: PREVISTO, respostas: { i1: resp("OK") } }),
    ]));
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    await clicar($("[data-mover-equipamento]"));
    expect(($('[data-destino-mover="q3"]') as HTMLButtonElement).disabled).toBe(true);
    expect(texto($('[data-destino-mover="q3"]'))).toContain("Mesmos itens");
    await clicar($('[data-destino-mover="q2"]'));
    await esperarAte(async () => (await naFila()).length === 1, "na fila");
    expect(await naFila()).toEqual([{ equipamentoId: "q1", modo: "mover", destinoId: "q2" }]);
    expect(avisos.toast).toHaveBeenCalledWith("Movido para Split hall");
    // Na tela, já no destino (sem sinal também) — A18: na ordem do relatório (mesma sala: o nome desempata)
    expect(linhas()).toEqual(["q3", "q2"]);
  });

  it("colega no equipamento: quem não é o responsável só vê o aviso; o responsável vê a pergunta com o nome", async () => {
    await abrirLista(retrato([comRegistros({ desvinculo: { ...MEU, colegas: ["Carlos"] } })]));
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    expect(avisos.toast).toHaveBeenCalledWith(msgSoResponsavel(["Carlos"]), "erro");
    expect($("[data-pergunta-desvincular]")).toBeNull();
    act(() => root!.unmount()); root = null; document.body.innerHTML = "";
    await abrirLista(retrato([comRegistros({ desvinculo: { ...MEU, colegas: ["Carlos"] } })], { lider: true }));
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    expect(texto($("[data-colegas-desvincular]"))).toBe("Inclui registros de Carlos");
  });
});

describe("T5: sem sinal", () => {
  it("o desvincular fica na fila, na ordem, e sobe quando o sinal volta", async () => {
    await abrirLista(retrato([equipTela("q1", "Split sala", { desvinculo: MEU }), equipTela("q2", "Split hall", { desvinculo: MEU })]));
    await arrastar("q1", -150);
    await clicar($('[data-acao-arraste="q1"]'));
    await arrastar("q2", -150);
    await clicar($('[data-acao-arraste="q2"]'));
    await esperarAte(async () => (await naFila()).length === 2, "os dois na fila");
    expect((await banco.fila()).filter((o) => o.tipo === "desvincularEquipamento").map((o) => o.estado)).toEqual(["pendente", "pendente"]);
    expect(linhas()).toEqual([]);
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    const enviados = fetchApp.mock.calls.filter(([u]) => u === "/api/tecnico/sync").flatMap(([, init]) => JSON.parse(String(init!.body)).operacoes)
      .filter((o: any) => o.tipo === "desvincularEquipamento").map((o: any) => o.dados.equipamentoId);
    expect(enviados).toEqual(["q1", "q2"]);
  });
});
