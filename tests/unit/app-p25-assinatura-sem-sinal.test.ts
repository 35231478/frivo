// @vitest-environment happy-dom
/**
 * P-25 (g4-35) — "Minha assinatura" feita sem sinal fica no aparelho e sobe sozinha (sem banco):
 *  - as regras puras: a op mais nova da fila, o que a tela mostra ("No aparelho", "Não enviada" com o motivo), a que
 *    sumiu da fila porque subiu;
 *  - a op `minhaAssinatura` na fila: o esquema (o mesmo corpo do PUT), não trava nada (a lista exata está em
 *    hotfix-chat-2), o rótulo na Sincronização;
 *  - a tela, com a fila de verdade (IndexedDB falso): sem sinal, salvar guarda no aparelho e mostra "No aparelho"; o
 *    sinal volta, sobe e fica a gravada; recusada, "Não enviada" e o motivo, e Refazer troca a recusada; abrir sem
 *    sinal mostra a última que o aparelho conhece, ou deixa assinar mesmo sem vê-la.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync, travaAtividade } from "@/lib/tecnico/offline/motor";
import { NAO_TRAVAM, esperaRecusada } from "@/lib/tecnico/offline/trava";
import { operacaoSchema } from "@/lib/tecnico/sync";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import {
  MSG_GUARDADA, MSG_RECUSADA, MSG_SALVA, ROTULO_NAO_ENVIADA, ROTULO_NO_APARELHO, assinaturaNaFila, assinaturaNaTela, gravadaAoSumir,
} from "@/lib/tecnico/minha-assinatura-fila";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const quadro = vi.hoisted(() => ({ dados: [] as unknown[][], props: null as any }));
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  class QuadroFalso extends React.Component<any> {
    canvas: HTMLCanvasElement | null = null;
    componentDidMount() { quadro.props = this.props; }
    getCanvas() { return this.canvas!; }
    isEmpty() { return quadro.dados.length === 0; }
    clear() { quadro.dados = []; }
    toData() { return quadro.dados; }
    fromData(d: unknown[][]) { quadro.dados = d; }
    render() { return React.createElement("canvas", { ...this.props.canvasProps, ref: (c: HTMLCanvasElement | null) => { this.canvas = c; } }); }
  }
  return { default: QuadroFalso };
});
const ANTIGA = `data:image/png;base64,${"A".repeat(200)}`;
const NOVA = `data:image/png;base64,${"B".repeat(200)}`;
const OUTRA = `data:image/png;base64,${"C".repeat(200)}`;
const exportada = vi.hoisted(() => ({ valor: "" }));
vi.mock("@/lib/assinatura-quadro", async (orig) => ({ ...(await orig<typeof import("@/lib/assinatura-quadro")>()), exportarAssinatura: () => exportada.valor }));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: avisos.toast, confirmar: vi.fn(async () => true) }));

describe("regras puras", () => {
  const op = (estado: string, seq: number, assinatura = NOVA, erro: string | null = null) => ({ tipo: "minhaAssinatura", estado, seq, erro, dados: { assinatura } });

  it("a op mais nova da fila (as outras gravações não contam)", () => {
    expect(assinaturaNaFila([])).toBeNull();
    expect(assinaturaNaFila([{ tipo: "despesa", estado: "pendente", seq: 9, dados: {} }])).toBeNull();
    expect(assinaturaNaFila([op("erro", 1, ANTIGA, "Motivo."), op("pendente", 2)])).toEqual({ seq: 2, estado: "pendente", assinatura: NOVA, erro: null });
    expect(assinaturaNaFila([op("pendente", 3, OUTRA), op("erro", 2, ANTIGA, "Motivo.")])).toMatchObject({ seq: 3, assinatura: OUTRA });
    expect(assinaturaNaFila([op("erro", 1, ANTIGA, "")])).toEqual({ seq: 1, estado: "erro", assinatura: ANTIGA, erro: MSG_RECUSADA });
  });

  it("o que a tela mostra: a do servidor; a da fila com \"No aparelho\"; a recusada com \"Não enviada\" e o motivo", () => {
    expect(assinaturaNaTela(ANTIGA, null)).toEqual({ assinatura: ANTIGA, rotulo: null, motivo: null });
    expect(assinaturaNaTela(null, null)).toEqual({ assinatura: null, rotulo: null, motivo: null });
    expect(assinaturaNaTela(ANTIGA, { seq: 1, estado: "pendente", assinatura: NOVA, erro: null })).toEqual({ assinatura: NOVA, rotulo: "No aparelho", motivo: null });
    expect(assinaturaNaTela(ANTIGA, { seq: 1, estado: "enviada", assinatura: NOVA, erro: null })).toEqual({ assinatura: NOVA, rotulo: null, motivo: null });
    expect(assinaturaNaTela(ANTIGA, { seq: 1, estado: "erro", assinatura: NOVA, erro: "Sem colaborador." })).toEqual({ assinatura: NOVA, rotulo: "Não enviada", motivo: "Sem colaborador." });
    expect([ROTULO_NO_APARELHO, ROTULO_NAO_ENVIADA]).toEqual(["No aparelho", "Não enviada"]);
  });

  it("a que sumiu da fila: a pendente subiu (vira a gravada); a recusada foi descartada (vale a do servidor)", () => {
    const pend = { seq: 4, estado: "pendente" as const, assinatura: NOVA, erro: null };
    expect(gravadaAoSumir(pend, null)).toBe(NOVA);
    expect(gravadaAoSumir({ ...pend, estado: "enviada" }, null)).toBe(NOVA);
    expect(gravadaAoSumir(pend, pend)).toBeNull();
    expect(gravadaAoSumir(pend, { ...pend, seq: 5, assinatura: OUTRA })).toBeNull();
    expect(gravadaAoSumir({ ...pend, estado: "erro", erro: "x" }, null)).toBeNull();
    expect(gravadaAoSumir(null, null)).toBeNull();
  });

  it("os textos", () => {
    expect(MSG_SALVA).toBe("Assinatura salva.");
    expect(MSG_GUARDADA).toBe("Assinatura guardada no aparelho: sobe quando houver sinal.");
  });
});

describe("a op na fila", () => {
  it("o esquema: o mesmo corpo do PUT (PNG do quadro), nada além disso", () => {
    const base = { id: crypto.randomUUID(), tipo: "minhaAssinatura", atividadeId: "sem-os" };
    expect(operacaoSchema.safeParse({ ...base, dados: { assinatura: NOVA } }).success).toBe(true);
    expect(operacaoSchema.safeParse({ ...base, dados: { assinatura: "data:image/jpeg;base64,xxx" } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dados: { assinatura: NOVA, tecnicoId: "t2" } }).success).toBe(false);
    expect(operacaoSchema.safeParse({ ...base, dados: {} }).success).toBe(false);
  });

  it("recusada, não trava nada (é do cadastro do colaborador) e a despesa sem OS que vem depois segue", () => {
    expect(NAO_TRAVAM.has("minhaAssinatura")).toBe(true);
    expect(travaAtividade({ estado: "erro", tipo: "minhaAssinatura" })).toBe(false);
    expect(esperaRecusada("minhaAssinatura")).toBe(true); // como a despesa: só nada a segura, porque nada sem OS trava
  });

  it("o rótulo na Sincronização: \"Minha assinatura — sem OS\" com o motivo", async () => {
    const { gravacaoRecusada, ROTULO_OPERACAO } = await import("@/components/tecnico/perfil");
    expect(ROTULO_OPERACAO.minhaAssinatura).toBe("Minha assinatura");
    const o = { tipo: "minhaAssinatura", atividadeId: "sem-os", estado: "erro", erro: "Seu usuário não está ligado a um colaborador ativo. Fale com o escritório.", dados: { assinatura: NOVA } } as unknown as OperacaoFila;
    expect(gravacaoRecusada(o, {})).toEqual({ titulo: "Minha assinatura — sem OS", motivo: "Seu usuário não está ligado a um colaborador ativo. Fale com o escritório." });
  });
});

/* ───────── a tela, com a fila de verdade ───────── */
let online = true;
let atual: string | null = null;
let respostaSync: (o: any) => unknown = (o) => ({ id: o.id, ok: true, status: 200, dados: { assinatura: true } });
const enviadas: any[] = [];
const puts: unknown[] = [];
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/assinatura") {
    if ((init?.method ?? "GET") === "PUT") { puts.push(JSON.parse(String(init!.body))); return json({ ok: true }); }
    return json({ assinatura: atual });
  }
  if (url === "/api/tecnico/sync") {
    const ops = JSON.parse(String(init!.body)).operacoes;
    enviadas.push(...ops);
    const resultados = ops.map((o: any) => respostaSync(o));
    for (const [i, o] of ops.entries()) if ((resultados[i] as { ok: boolean }).ok && o.tipo === "minhaAssinatura") atual = o.dados.assinatura;
    return json({ resultados });
  }
  return json({}, 404);
});

let root: Root | undefined; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/minha-assinatura")]);
}, 120_000);
beforeEach(async () => {
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; atual = null; enviadas.length = 0; puts.length = 0; quadro.dados = []; exportada.valor = NOVA; avisos.toast.mockClear();
  respostaSync = (o) => ({ id: o.id, ok: true, status: 200, dados: { assinatura: true } });
  fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  (await import("@/components/tecnico/minha-assinatura")).esquecerRascunhoAssinatura();
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined; caixa?.remove(); document.body.innerHTML = "";
  banco.fechar(); vi.unstubAllGlobals();
});

const USUARIO = { id: "uT", nome: "João", email: "joao@x.com", empresaNome: "Clima", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const naFila = async () => (await banco.fila()).filter((o) => o.tipo === "minhaAssinatura");
const assinarNoQuadro = async () => { quadro.dados = [[{ x: 10, y: 10 }, { x: 40, y: 30 }]]; await act(async () => { quadro.props.onEnd(); }); };

async function montar() {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { MinhaAssinatura } = await import("@/components/tecnico/minha-assinatura");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, config: CONFIG_APP_PADRAO, motorPronto: motor, children: createElement(MinhaAssinatura) })); });
  await esperar();
}
const reabrir = async () => { act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = ""; quadro.dados = []; await montar(); };

describe("Minha assinatura pela fila do aparelho", () => {
  it("sem sinal: salvar guarda no aparelho (\"No aparelho\"); o sinal volta, sobe sozinha e fica a gravada", async () => {
    await montar(); // abriu com sinal: sem assinatura, o quadro
    expect($("[data-quadro-minha-assinatura]")).toBeTruthy();
    online = false;
    await assinarNoQuadro();
    await clicar($("[data-salvar-minha-assinatura]"));
    await esperarAte(() => !!$("[data-assinatura-situacao]"), "o estado na tela");
    expect(texto($("[data-assinatura-situacao]"))).toBe("No aparelho");
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(NOVA);
    expect($("[data-erro-minha-assinatura]")).toBeNull();
    expect(avisos.toast).toHaveBeenCalledWith("Assinatura guardada no aparelho: sobe quando houver sinal.");
    const [op] = await naFila();
    expect(op).toMatchObject({ atividadeId: "sem-os", estado: "pendente", dados: { assinatura: NOVA } });
    expect(enviadas).toHaveLength(0);
    expect(puts).toHaveLength(0); // nada pelo PUT: é a fila

    // Saiu da tela e voltou, ainda sem sinal: continua lá, "No aparelho"
    await reabrir();
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(NOVA);
    expect(texto($("[data-assinatura-situacao]"))).toBe("No aparelho");

    // O sinal volta: sobe sozinha, sai da fila e a tela mostra a gravada (sem rótulo)
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => !$("[data-assinatura-situacao]"), "o rótulo sair");
    expect(enviadas.map((o) => [o.tipo, o.atividadeId, o.dados.assinatura])).toEqual([["minhaAssinatura", "sem-os", NOVA]]);
    expect(await naFila()).toEqual([]);
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(NOVA);
    expect($("[data-minha-assinatura]")!.getAttribute("data-assinatura-estado")).toBe("gravada");
  });

  it("com sinal: sobe na hora (\"Assinatura salva.\") e a tela fica com a gravada", async () => {
    atual = ANTIGA;
    await montar();
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(ANTIGA);
    await clicar($("[data-refazer-assinatura]"));
    await assinarNoQuadro();
    await clicar($("[data-salvar-minha-assinatura]"));
    await act(async () => { await motor.aguardar(); });
    await esperarAte(() => enviadas.length === 1 && !$("[data-assinatura-situacao]"), "subir");
    expect(avisos.toast).toHaveBeenCalledWith("Assinatura salva.");
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(NOVA);
    expect(await naFila()).toEqual([]);
  });

  it("recusada pelo servidor: \"Não enviada\" e o motivo; Refazer troca a recusada (ela sai da fila)", async () => {
    const MOTIVO = "Seu usuário não está ligado a um colaborador ativo. Fale com o escritório.";
    respostaSync = (o) => ({ id: o.id, ok: false, status: 404, erro: MOTIVO });
    await montar();
    await assinarNoQuadro();
    await clicar($("[data-salvar-minha-assinatura]"));
    await act(async () => { await motor.aguardar(); });
    await esperarAte(() => texto($("[data-assinatura-situacao]")) === "Não enviada", "a recusa na tela");
    expect(texto($("[data-assinatura-motivo]"))).toBe(MOTIVO);
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(NOVA);
    expect((await naFila()).map((o) => o.estado)).toEqual(["erro"]);
    expect(motor.atual.erros).toBe(1);

    // Refazer: a nova vai para a fila e a recusada sai (não fica esperando na Sincronização)
    respostaSync = (o) => ({ id: o.id, ok: true, status: 200, dados: { assinatura: true } });
    online = false;
    await clicar($("[data-refazer-assinatura]"));
    expect($("[data-quadro-minha-assinatura]")).toBeTruthy();
    exportada.valor = OUTRA;
    await assinarNoQuadro();
    await clicar($("[data-salvar-minha-assinatura]"));
    await esperarAte(() => texto($("[data-assinatura-situacao]")) === "No aparelho", "a nova no aparelho");
    expect((await naFila()).map((o) => [o.estado, (o.dados as { assinatura: string }).assinatura])).toEqual([["pendente", OUTRA]]);
    expect($("[data-assinatura-motivo]")).toBeNull();
    expect(motor.atual.erros).toBe(0);
  });

  it("abrir sem sinal: a última que o aparelho conhece (Refazer vai para a fila); sem nenhuma, dá para assinar mesmo assim", async () => {
    atual = ANTIGA;
    await montar(); // com sinal: a tela guarda a que leu
    online = false;
    await reabrir();
    expect($("[data-minha-assinatura-erro]")).toBeNull();
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(ANTIGA);
    await clicar($("[data-refazer-assinatura]"));
    await assinarNoQuadro();
    await clicar($("[data-salvar-minha-assinatura]"));
    await esperarAte(() => texto($("[data-assinatura-situacao]")) === "No aparelho", "no aparelho");
    expect($("[data-assinatura-atual]")!.getAttribute("src")).toBe(NOVA);

    // Aparelho novo (nada guardado), sem sinal: "Sem sinal." para ver a atual, e o quadro para assinar agora
    act(() => root!.unmount()); caixa.remove(); document.body.innerHTML = "";
    banco.fechar();
    (globalThis as any).indexedDB = new IDBFactory();
    banco = await BancoTecnico.abrir("uT");
    motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
    quadro.dados = [];
    await montar();
    expect(texto($("[data-minha-assinatura-erro]"))).toContain("Sem sinal.");
    expect($("[data-quadro-minha-assinatura]")).toBeTruthy();
    await assinarNoQuadro();
    await clicar($("[data-salvar-minha-assinatura]"));
    await esperarAte(() => texto($("[data-assinatura-situacao]")) === "No aparelho", "no aparelho");
    expect($("[data-minha-assinatura-erro]")).toBeNull();
    expect((await naFila()).map((o) => o.estado)).toEqual(["pendente"]);
  });
});
