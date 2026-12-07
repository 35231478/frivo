// @vitest-environment happy-dom
/**
 * A26 — CONTINUIDADE ENTRE EQUIPES NA MESMA OS, no escritório, num DOM de verdade (API simulada):
 *  - a nova atividade: "Continuação de X" (quem fez, o resumo, o recado) e os pendentes já marcados; desmarcar tira;
 *  - o "Recado para a próxima equipe": ver, Corrigir e salvar (PUT), a recusa na tela; a cancelada não edita;
 *  - a linha do tempo das atividades: só com 2 ou mais, fechada, na ordem em que aconteceram, com o recado;
 *  - a "Conversa entre as equipes" na OS: lê, escreve (POST na rota da conversa da OS), só leitura quando fechada;
 *  - Equipes › App do colaborador: ligar/desligar a conversa da OS e os dias (0 a 365) vão no salvar.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MSG_CONVERSA_OS_FECHADA } from "@/lib/os/continuidade";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/chat/use-novidades", () => ({ useNovidades: () => {}, avisarNovidades: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => createElement("a", { href, ...p }, children) }));
vi.mock("@/lib/ui/sino", () => ({ atualizarSino: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

let root: Root | undefined;
let respostas: Record<string, { status: number; corpo: unknown } | ((corpo: any) => { status: number; corpo: unknown })>;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await Promise.all([import("@/components/os/continuidade-atividades"), import("@/components/os/comentarios-os"), import("@/components/equipes/app-colaborador-client")]);
}, 120_000);
beforeEach(() => {
  chamadas = [];
  respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : undefined;
    chamadas.push({ url: String(url), metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.includes(" ") ? k.split(" ") : ["GET", k]; return m === metodo && String(url).startsWith(u); })
      .sort((a, b) => b.length - a.length)[0];
    const r0 = chave ? respostas[chave] : { status: 200, corpo: {} };
    const r = typeof r0 === "function" ? r0(corpo) : r0;
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function montar(el: React.ReactElement) {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(el); });
  await esperar(); await esperar();
}
async function clicar(el: Element | null) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); }
async function digitar(el: Element | null, valor: string) {
  const e = el as HTMLTextAreaElement | HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value")!.set!;
  await act(async () => { set.call(e, valor); e.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const escritas = () => chamadas.filter((c) => c.metodo !== "GET");

const ANTERIOR = {
  id: "a1", titulo: "Preventiva", concluidaEm: "2026-11-10T15:00:00.000Z", executores: "Equipe 3: Ana Lima (responsável)",
  resumo: "Limpeza feita no Split Sala.", recado: "Levar escada grande", recadoPor: "Ana Lima", recadoEm: "2026-11-10T15:00:00.000Z",
};
const PENDENTES = [
  { equipamentoId: "eq2", nome: "Split Copa", motivo: "Trocar capacitor", atividade: "Preventiva" },
  { equipamentoId: "eq3", nome: "Split Recepção", motivo: null, atividade: null },
];

describe("a nova atividade: a continuação", () => {
  async function cartao() {
    const { CartaoContinuacao } = await import("@/components/os/continuidade-atividades");
    const escolhas: any[] = [];
    await montar(createElement(CartaoContinuacao, { osId: "os1", onEscolha: (e: any) => escolhas.push(e) }));
    return escolhas;
  }

  it("mostra a anterior (quem fez, o resumo, o recado) e os pendentes já marcados; a escolha vai para o formulário", async () => {
    respostas["/api/ordens/os1/continuidade"] = { status: 200, corpo: { anterior: ANTERIOR, pendentes: PENDENTES } };
    const escolhas = await cartao();
    expect(chamadas[0].url).toBe("/api/ordens/os1/continuidade");
    expect(txt($("[data-continuacao-anterior]"))).toContain("Continuação de Preventiva");
    expect(txt($("[data-continuacao-anterior]"))).toContain("Equipe 3: Ana Lima (responsável)");
    expect(txt($("[data-continuacao-resumo]"))).toBe("Resumo: Limpeza feita no Split Sala.");
    expect(txt($("[data-continuacao-recado]"))).toBe("Recado para a próxima equipe (Ana Lima): Levar escada grande");
    expect($$("[data-pendente]").map((p) => p.getAttribute("data-pendente"))).toEqual(["eq2", "eq3"]);
    expect(txt($('[data-pendente="eq2"]'))).toContain("Trocar capacitor");
    expect(escolhas.at(-1)).toEqual({ atividadeAnteriorId: "a1", equipamentoIds: ["eq2", "eq3"] });
    // desmarcar um pendente e a ligação com a anterior
    await clicar($('[data-pendente="eq3"] input'));
    await clicar($("[data-continuacao-de]"));
    expect(escolhas.at(-1)).toEqual({ atividadeAnteriorId: null, equipamentoIds: ["eq2"] });
    expect(txt(document.body).toLowerCase()).not.toMatch(/\bvocê\b/);
  });

  it("sem anterior nem pendentes (a primeira atividade da OS): nada aparece", async () => {
    respostas["/api/ordens/os1/continuidade"] = { status: 200, corpo: { anterior: null, pendentes: [] } };
    const escolhas = await cartao();
    expect($("[data-cartao-continuacao]")).toBeNull();
    expect(escolhas.at(-1)).toEqual({ atividadeAnteriorId: null, equipamentoIds: [] });
  });
});

describe("o recado para a próxima equipe", () => {
  async function recado(atividade: Record<string, unknown>, podeEditar = true) {
    const { RecadoAtividade } = await import("@/components/os/continuidade-atividades");
    const salvos: any[] = [];
    await montar(createElement(RecadoAtividade, { osId: "os1", atividade: { id: "a1", status: "CONCLUIDA", ...atividade } as any, podeEditar, onSalvo: (r: any) => salvos.push(r) }));
    return salvos;
  }

  it("mostra o recado; Corrigir abre o campo e Salvar manda o PUT da atividade", async () => {
    respostas["PUT /api/ordens/os1/atividades/a1/recado"] = (c) => ({ status: 200, corpo: { recado: c.texto, recadoPor: "Bia", recadoEm: "2026-11-11T10:00:00.000Z" } });
    const salvos = await recado({ recadoProxima: "Levar escada" });
    expect(txt($("[data-texto-recado]"))).toBe("Levar escada");
    await clicar($("[data-editar-recado]"));
    await digitar($("[data-input-recado]"), "Levar escada e capacitor");
    await clicar($("[data-salvar-recado]"));
    expect(escritas()).toEqual([{ url: "/api/ordens/os1/atividades/a1/recado", metodo: "PUT", corpo: { texto: "Levar escada e capacitor" } }]);
    expect(salvos).toEqual([{ recadoProxima: "Levar escada e capacitor", recadoProximaEm: "2026-11-11T10:00:00.000Z" }]);
  });

  it("a recusa do servidor aparece; sem recado e sem poder editar (ou cancelada), nada aparece", async () => {
    respostas["PUT /api/ordens/os1/atividades/a1/recado"] = { status: 409, corpo: { erro: "Atividade cancelada não leva recado." } };
    await recado({ recadoProxima: null });
    expect(txt($("[data-recado-atividade]"))).toContain("Sem recado.");
    await clicar($("[data-editar-recado]"));
    await digitar($("[data-input-recado]"), "x");
    await clicar($("[data-salvar-recado]"));
    expect(txt($("[role='alert']"))).toBe("Atividade cancelada não leva recado.");
    act(() => root!.unmount()); root = undefined;
    await recado({ recadoProxima: null }, false);
    expect($("[data-recado-atividade]")).toBeNull();
    act(() => root!.unmount()); root = undefined;
    await recado({ recadoProxima: "Fica", status: "CANCELADA" });
    expect(txt($("[data-texto-recado]"))).toBe("Fica");
    expect($("[data-editar-recado]")).toBeNull();
  });
});

describe("a linha do tempo das atividades", () => {
  const atv = (id: string, titulo: string, status: string, extra: Record<string, unknown> = {}) => ({ id, titulo, status, tecnico: null, tecnicosEquipe: [], equipe: null, ...extra });

  it("só com 2 ou mais; fechada; aberta, na ordem em que aconteceram, com o recado", async () => {
    const { LinhaDoTempoAtividades } = await import("@/components/os/continuidade-atividades");
    await montar(createElement(LinhaDoTempoAtividades, { atividades: [atv("a1", "Preventiva", "CONCLUIDA")] }));
    expect($("[data-linha-do-tempo-atividades]")).toBeNull();
    act(() => root!.unmount()); root = undefined;
    await montar(createElement(LinhaDoTempoAtividades, { atividades: [
      atv("a3", "Fechamento", "AGENDADA", { dataAgendada: "2026-11-20T12:00:00.000Z" }),
      atv("a1", "Preventiva", "CONCLUIDA", { concluidaEm: "2026-11-10T15:00:00.000Z", recadoProxima: "Levar escada", tecnico: { nome: "Ana Lima" } }),
      atv("a2", "Retorno", "EM_ANDAMENTO", { iniciadaEm: "2026-11-15T09:00:00.000Z" }),
    ] }));
    expect(txt($("[data-abrir-linha-do-tempo]"))).toContain("3 atividades");
    expect($("[data-item-linha-do-tempo]")).toBeNull();
    await clicar($("[data-abrir-linha-do-tempo]"));
    expect($$("[data-item-linha-do-tempo]").map((i) => i.getAttribute("data-item-linha-do-tempo"))).toEqual(["a1", "a2", "a3"]);
    expect(txt($('[data-item-linha-do-tempo="a1"]'))).toContain("Concluída");
    expect(txt($('[data-item-linha-do-tempo="a1"]'))).toContain("Ana Lima");
    expect(txt($('[data-item-linha-do-tempo="a1"] [data-recado-linha-do-tempo]'))).toBe("Recado: Levar escada");
  });
});

describe("a conversa entre as equipes, na OS", () => {
  const msg = (id: string, texto: string, autor: string, meu = false) => ({ id, clientId: id, texto, autor, origem: meu ? "ESCRITORIO" : "APP", criadoEm: "2026-11-12T15:00:00.000Z", meu });

  it("lê a conversa da OS e escreve na rota dela", async () => {
    respostas["/api/ordens/os1/conversa-os"] = { status: 200, corpo: { ativa: true, nome: "Conversa da OS-4475", somenteLeitura: false, diasLeitura: 30, mensagens: [msg("m1", "O disjuntor foi trocado?", "Ana Lima")] } };
    respostas["POST /api/ordens/os1/conversa-os"] = (c) => ({ status: 201, corpo: { mensagem: { ...msg("m2", c.texto, "Bia", true), clientId: c.clientId } } });
    const { ConversaEntreEquipes } = await import("@/components/os/comentarios-os");
    await montar(createElement(ConversaEntreEquipes, { osId: "os1", podeResponder: true }));
    expect(chamadas[0].url).toBe("/api/ordens/os1/conversa-os");
    expect(txt($("[data-conversa-entre-equipes] h3"))).toContain("Conversa entre as equipes");
    expect(txt($("[data-conversa-entre-equipes]"))).toContain("O disjuntor foi trocado?");
    await digitar($("[data-texto-mensagem]"), "Sim, trocado");
    await clicar($("[data-enviar-mensagem]"));
    const post = escritas().find((c) => c.url === "/api/ordens/os1/conversa-os");
    expect(post?.metodo).toBe("POST");
    expect(post?.corpo.texto).toBe("Sim, trocado");
    expect(post?.corpo.paraUsuarioId).toBeUndefined();
    expect(txt($("[data-conversa-entre-equipes]"))).toContain("Sim, trocado");
  });

  it("fechada (OS concluída há mais dos dias): só leitura, com o motivo", async () => {
    respostas["/api/ordens/os1/conversa-os"] = { status: 200, corpo: { ativa: true, nome: "Conversa da OS-4475", somenteLeitura: true, diasLeitura: 30, mensagens: [msg("m1", "Tudo certo", "Ana Lima")] } };
    const { ConversaEntreEquipes } = await import("@/components/os/comentarios-os");
    await montar(createElement(ConversaEntreEquipes, { osId: "os1", podeResponder: true }));
    expect(txt($("[data-somente-leitura]"))).toBe(MSG_CONVERSA_OS_FECHADA);
    expect($("[data-texto-mensagem]")).toBeNull();
  });
});

describe("Equipes › App do colaborador: a conversa da OS", () => {
  async function config(conversaOsInicial?: { ativa: boolean; diasLeitura: number }) {
    const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
    const { paraEdicao } = await import("@/lib/chat/setores");
    await montar(createElement(AppColaboradorClient, { inicial: CONFIG_APP_PADRAO, conversaInicial: { nome: "", imagem: null, padrao: null },
      setoresIniciais: paraEdicao({ setores: [], pessoas: [] }), ...(conversaOsInicial && { conversaOsInicial }) }));
  }
  const salvo = () => chamadas.find((c) => c.url === "/api/configuracoes" && c.metodo === "PUT")?.corpo;

  it("padrão de fábrica: ligada, 30 dias; mudar os dias vai no salvar", async () => {
    await config();
    expect(txt($("[data-conversa-os-config]"))).toContain("Conversa entre as equipes da OS");
    const dias = $("[data-input-dias-conversa-os]") as HTMLInputElement;
    expect(dias.value).toBe("30");
    // salvar sem mexer: o corpo é o de antes (sem os campos da conversa da OS)
    await clicar($("[data-salvar]"));
    expect(Object.keys(salvo() ?? {}).filter((k) => k.startsWith("conversaOs"))).toEqual([]);
    chamadas = [];
    await digitar(dias, "0");
    await clicar($("[data-salvar]"));
    expect(salvo()).toMatchObject({ conversaOsAtiva: true, conversaOsDiasLeitura: 0 });
  });

  it("desligar esconde os dias e vai no salvar; dias fora de 0 a 365 travam o salvar", async () => {
    await config({ ativa: true, diasLeitura: 10 });
    await digitar($("[data-input-dias-conversa-os]"), "400");
    expect(txt($("[data-dias-conversa-os-invalido]"))).toBe("Use de 0 a 365 dias.");
    expect(($("[data-salvar]") as HTMLButtonElement).disabled).toBe(true);
    await digitar($("[data-input-dias-conversa-os]"), "10");
    await clicar($("[data-conversa-os-config] [role='switch']"));
    expect($("[data-input-dias-conversa-os]")).toBeNull();
    await clicar($("[data-salvar]"));
    expect(salvo()).toMatchObject({ conversaOsAtiva: false, conversaOsDiasLeitura: 10 });
  });
});
