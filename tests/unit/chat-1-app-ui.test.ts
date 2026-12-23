// @vitest-environment happy-dom
/**
 * CHAT-1 — a tela Chat do APP DO TÉCNICO (a conversa "Escritório", por pessoa) num DOM de verdade, com o banco do
 * aparelho e o motor reais e um servidor simulado (a conversa, o long-polling de novidades e a fila /api/tecnico/sync):
 *  - UMA conversa, "Escritório": os balões com quem respondeu e as etiquetas da OS (agrupadas; "Sem OS");
 *  - o seletor de 1 toque começa na OS padrão do servidor e troca com um toque (sem "Outra OS" no app);
 *  - enviar com OS põe na FILA com a atividade da OS; "Sem OS" põe com SEM_OS; "Enviando…" → ✓; recusada: "Não
 *    enviada" com "Tentar de novo";
 *  - a mensagem nova do escritório chega pelo tempo real; a leitura do próprio técnico não faz a conversa recarregar
 *    em laço;
 *  - o contador do Chat na barra vem de `naoLidas` do tempo real (sem baixar a conversa, que marcaria como lida);
 *  - sem sinal: a conversa guardada no aparelho, com o aviso; escrever vai para a fila;
 *  - a etiqueta abre a execução da OS ("Abrir a OS"); dentro da OS, o "Comentários" leva à conversa já filtrada na OS
 *    (P-09) e o voltar volta para a OS;
 *  - nada de "você"; lerVista/urlDaVista com ver=chat (o endereço do push).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { aplicarComentario, type ComentarioTela } from "@/lib/tecnico/comentarios";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { MSG_CONVERSA_SEM_SINAL } from "@/lib/tecnico/chat";
import type { OsDoDia } from "@/lib/chat/regras";
import type { CartaoTela, NovaOperacao, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
// A21: a foto preparada sem canvas (cada arquivo vira uma foto com o nome dele) e o QR lido só na "qr.jpg"
vi.mock("@/lib/chat/foto-cliente", () => ({ prepararFoto: vi.fn(async (f: File) => ({ ok: true, foto: `data:image/jpeg;base64,F-${f.name}`, miniatura: `data:image/jpeg;base64,M-${f.name}` })) }));
vi.mock("@/lib/qr/leitor", () => ({ lerQrDaFoto: vi.fn(async (f: File) => (f.name === "qr.jpg" ? "tok-qr" : null)) }));

const MEIO_DIA = Date.parse("2026-11-12T18:00:00.000Z"); // 15:00 em Brasília
const HOJE = "2026-11-12";

/* ───────── servidor simulado ───────── */
let online = true;
// CHAT-1.3: o nome e a imagem da conversa que o servidor manda (null = resposta sem eles, como antes)
let identidade: Record<string, unknown> | null = null;
let recusar: string | null = null;
let recusarStatus = 422;
// A marca do tempo real: mensagens · 1ª leitura · a leitura do próprio técnico (não reinicia entre os testes: o laço
// de novidades da aba é um só e lembra a última marca)
let marca = 0;
let leitura = 0;
let esperas = new Set<() => void>();
let pedidos: string[] = [];
let enviadas: any[] = [];
let mensagens: ComentarioTela[] = [];
let osDoDia: OsDoDia[] = [];
let osPadrao: string | null = null;
let naoLidas = 0;
/** A atividade do técnico nas OS da conversa que não são do dia (responder herda a OS da citada) */
let atividadesDasOs: OsDoDia[] = [];
/** As mensagens antigas que só vêm com ?ate= (ir até uma citada fora do que foi carregado) */
let antigas: ComentarioTela[] = [];
/** CHAT-1.1: os equipamentos de cada OS da conversa (corrigir o da foto) */
let equipamentosDasOs: Record<string, { equipamentos: { id: string; titulo: string }[]; emAndamento: string | null }> = {};

const OS_A = { id: "osA", numero: "OS-1", cliente: "Hospital Central" };
const OS_B = { id: "osB", numero: "OS-2", cliente: "Mercado Bom Preço" };
const OS_V = { id: "osV", numero: "OS-9", cliente: "Escola Estadual" }; // de outro dia: sem atividade no aparelho
const msg = (id: string, texto: string, autor: string, criadoEm: string, os: ComentarioTela["os"], extra: Partial<ComentarioTela> = {}): ComentarioTela => ({
  id, clientId: null, texto, autor, origem: "ESCRITORIO", criadoEm, meu: false, os, ...extra,
});
function cenario() {
  osDoDia = [
    { osId: "osA", numero: "OS-1", cliente: "Hospital Central", emAndamento: true, atividadeId: "aA" },
    { osId: "osB", numero: "OS-2", cliente: "Mercado Bom Preço", emAndamento: false, atividadeId: "aB" },
  ];
  osPadrao = "osA";
  naoLidas = 2;
  atividadesDasOs = [];
  antigas = [];
  equipamentosDasOs = {};
  mensagens = [
    msg("m1", "Bom dia, a peça atrasou.", "Ana Souza", "2026-11-12T15:00:00.000Z", OS_A),
    msg("m2", "Peça chega amanhã.", "Carlos Lima", "2026-11-12T15:30:00.000Z", OS_A),
    msg("m3", "Reunião às 17h no escritório.", "Ana Souza", "2026-11-12T16:00:00.000Z", null),
    msg("m4", "Compressor trocado.", "João Silva", "2026-11-12T16:30:00.000Z", OS_B, { origem: "APP", meu: true, clientId: "c4" }),
    msg("m5", "Sobre a OS de ontem: tudo certo.", "Ana Souza", "2026-11-12T17:00:00.000Z", OS_V),
  ];
}
const marcaAtual = () => `${marca}.0.${leitura}`;
/** Algo mudou no servidor: o long-polling responde na hora */
function acordar() { for (const f of [...esperas]) f(); }
function mudarServidor() { marca += 1; acordar(); }

/** D3 (decisões da varredura do chat): a situação da atividade aA (a agendada não começa com a mensagem) */
let statusDaA = "EM_ANDAMENTO";
const statusDe = (atividadeId: string) => (atividadeId === "aA" ? statusDaA : "EM_ANDAMENTO");
/** A agendada com "Cheguei" de hoje: a OS abre, e o serviço ainda não começou */
const avisosDe = (atividadeId: string) => (statusDe(atividadeId) === "AGENDADA" ? { CHEGOU: { em: new Date().toISOString(), status: null } } : {});
const cartao = (atividadeId: string, os: typeof OS_A): CartaoTela => ({
  atividadeId, osId: os.id, osNumero: os.numero, titulo: "Preventiva", tipoOs: null, status: statusDe(atividadeId), prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "09:00",
  duracaoMin: 60, cliente: os.cliente, telefone: null, unidade: "Matriz", endereco: "Av. Paulista", rota: null, descricao: "Preventiva", equipamentos: 0, atendidos: 0, adicionais: 0, avisos: avisosDe(atividadeId),
} as CartaoTela);
const retrato = (atividadeId: string): RetratoAtividade => {
  const os = atividadeId === "aB" ? OS_B : OS_A;
  return {
    cartao: cartao(atividadeId, os),
    execucao: {
      atividade: { id: atividadeId, titulo: "Preventiva", status: statusDe(atividadeId), tipoOs: null }, os: { id: os.id, numero: os.numero, status: "ABERTA", clienteId: "c1", unidadeId: "un1" },
      bloqueada: false, adicionais: [], avisos: avisosDe(atividadeId), materiais: [], comentarios: mensagens.filter((m) => m.os?.id === os.id), equipamentos: [],
      conclusao: { ok: false, semEquipamento: false, pendencias: [], atendidos: 0, naoAtendidos: 0, mensagem: null, dispensa: null },
    },
    equipamentosUnidade: [], checklistsPorTipo: {}, cadastro: null, avisoCliente: null, geradoEm: new Date().toISOString(),
  } as unknown as RetratoAtividade;
};

const json = (c: unknown, s = 200) => new Response(JSON.stringify(c), { status: s, headers: { "content-type": "application/json" } });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (!online) throw new TypeError("Failed to fetch");
  const u = new URL(url, "http://app.local");
  if (u.pathname === "/api/tecnico/conversas/novidades") {
    const desde = u.searchParams.get("desde");
    if (!desde || desde !== marcaAtual()) return json({ marca: marcaAtual(), mudou: !!desde, naoLidas });
    return new Promise((ok, falha) => {
      const f = () => { esperas.delete(f); ok(json({ marca: marcaAtual(), mudou: true, naoLidas })); };
      esperas.add(f);
      init?.signal?.addEventListener("abort", () => { esperas.delete(f); falha(new DOMException("abortado", "AbortError")); });
    });
  }
  pedidos.push(`${init?.method ?? "GET"} ${url}`);
  if (u.pathname === "/api/tecnico/conversas") {
    // Ler marca como lidas: a leitura do técnico avança (muda a 3ª parte da marca) e o contador zera
    naoLidas = 0; leitura += 1; acordar();
    return json({ mensagens: u.searchParams.get("ate") ? [...antigas, ...mensagens] : mensagens, osDoDia, osPadrao, atividadesDasOs, equipamentosDasOs, ...(identidade && { conversa: identidade }) });
  }
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João Silva" }, dia: HOJE, atividades: [cartao("aA", OS_A), cartao("aB", OS_B)], anteriores: [] });
  if (url.startsWith("/api/tecnico/atividades/")) return json(retrato(decodeURIComponent(url.split("/").pop()!)));
  if (url === "/api/tecnico/sync") {
    const corpo = JSON.parse(String(init!.body));
    enviadas.push(...corpo.operacoes.filter((o: any) => o.tipo !== "visualizada")); // a 1ª abertura (parte 14): teste próprio
    let mudou = false;
    const resultados = corpo.operacoes.map((o: any) => {
      if (o.tipo !== "comentario") return { id: o.id, ok: true, status: 200 };
      if (recusar) return { id: o.id, ok: false, status: recusarStatus, erro: recusar };
      const os = o.atividadeId === SEM_OS ? null : o.atividadeId === "aB" ? OS_B : OS_A;
      mensagens = aplicarComentario(mensagens, o.dados, "2026-11-12T18:00:00.000Z", "João Silva")
        .map((c) => (c.clientId === o.dados.clientId ? { ...c, pendente: undefined, id: c.id ?? `s-${c.clientId}`, os: c.os === undefined ? os : c.os } : c));
      mudou = true;
      return { id: o.id, ok: true, status: 201, dados: {} };
    });
    if (mudou) mudarServidor();
    return json({ resultados });
  }
  return json({}, 404);
});

/* ───────── montagem ───────── */
let root: Root | undefined; let caixa: HTMLDivElement | undefined; let banco: BancoTecnico; let motor: MotorSync;
beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/chat"), import("@/components/tecnico/execucao"), import("@/components/tecnico/app-tecnico")]);
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; identidade = null; recusar = null; recusarStatus = 422; statusDaA = "EM_ANDAMENTO"; pedidos = []; enviadas = []; esperas = new Set(); fetchFalso.mockClear();
  cenario();
  marca += 1; // o laço da aba lembra a marca do teste anterior: a 1ª pergunta deste já traz o estado novo
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  window.history.replaceState(null, "", "/tecnico");
  vi.spyOn(await import("@/components/ui/avisos"), "toast").mockImplementation(() => {});
});
afterEach(() => {
  fechar();
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const USUARIO = { id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima", podeGravar: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean | Promise<boolean>, msg = "condição") { for (let i = 0; i < 200; i++) { if (await cond()) return; await esperar(1); } throw new Error(`não aconteceu: ${msg}`); }
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: HTMLTextAreaElement | HTMLInputElement | null, valor: string) => {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
function fechar() {
  if (root) act(() => root!.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined; caixa = undefined;
}
async function abrirVistas(endereco: string, config = CONFIG_APP_PADRAO) {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { VistaChat } = await import("@/components/tecnico/chat");
  const { VistaOs } = await import("@/components/tecnico/execucao");
  const { PerfilTecnico } = await import("@/components/tecnico/perfil");
  function Vistas() {
    const v = useVista();
    if (!v) return null;
    // Como na casca do app (app-tecnico.tsx): a conversa, a atividade de origem e o "aberto pelo Comentários" (P-09)
    if (v.ver === "chat") return createElement(VistaChat, { key: `${v.c ?? ""}${v.daOs ? "|os" : ""}`, c: v.c, a: v.a, daOs: v.daOs });
    if (v.ver === "os") return createElement(VistaOs, { key: v.a, atividadeId: v.a, equipamentoId: v.e });
    if (v.ver === "perfil") return createElement(PerfilTecnico, { perfilInicial: {} as never });
    return createElement("div", { "data-vista": v.ver });
  }
  window.history.replaceState(null, "", endereco);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(ProvedorTecnico, { usuario: USUARIO, motorPronto: motor, config, children: createElement(Vistas) })); });
  await esperarAte(() => !!$("[data-vista]") && !$("[data-carregando]") && !$("[data-mensagens] .animate-spin"), "tela");
  await esperar();
}
const balao = (t: string) => $$("[data-mensagem]").find((b) => texto(b).includes(t)) ?? null;
const etiquetas = () => $$("[data-etiqueta-os]").map((e) => e.getAttribute("data-etiqueta-os"));
const opcoes = () => $$("[data-os-opcao]").map((o) => o.getAttribute("data-os-opcao"));
const marcada = () => $$("[data-os-opcao]").filter((o) => o.getAttribute("aria-checked") === "true").map((o) => o.getAttribute("data-os-opcao"));
const pedidosConversa = () => pedidos.filter((p) => p === "GET /api/tecnico/conversas").length;
async function escrever(t: string) {
  await digitar($("[data-texto-mensagem]") as HTMLTextAreaElement, t);
  await clicar($("[data-enviar-mensagem]"));
}
const comentariosNaFila = async () => (await banco.fila()).filter((o) => o.tipo === "comentario");

/* ───────── testes ───────── */
describe("a conversa Escritório", () => {
  it("UMA conversa: balões com quem respondeu, etiquetas da OS só quando a OS muda (agrupadas) e 'Sem OS'; sem 'você'", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    expect($("[data-vista]")!.getAttribute("data-vista")).toBe("chat");
    expect(texto($("[data-chat-titulo]"))).toBe("Escritório");
    // m1 e m2 (mesma OS) agrupam numa etiqueta só; a sem OS, a da OS-2 e a de outro dia têm a sua
    expect(etiquetas()).toEqual(["osA", "sem-os", "osB", "osV"]);
    // A28: o título do trecho numa linha só — o dia, o número e o local (sem unidade, o cliente)
    expect(texto($("[data-etiqueta-os='osA']"))).toBe("Hoje · OS-1 · Hospital Central");
    expect(texto($("[data-etiqueta-os='sem-os']"))).toBe("Hoje · Sem OS");
    expect(texto($("[data-etiqueta-os='osB']"))).toBe("Hoje · OS-2 · Mercado Bom Preço");
    // Um título por trecho: o dia vai junto (não há mais o separador de dia à parte)
    expect($$("[data-dia]").length).toBe(4);
    // Qualquer pessoa do escritório responde: o balão mostra quem
    // O nome e, em cinza, de onde escreveu: cada um no seu espaço, sem "·"
    expect(texto(balao("a peça atrasou")!.querySelector("[data-autor]"))).toBe("Ana Souza escritório");
    expect(texto(balao("a peça atrasou")!.querySelector("[data-autor] span"))).toBe("escritório");
    expect(texto(balao("Peça chega amanhã.")!.querySelector("[data-autor]"))).toBe("Carlos Lima escritório");
    expect($$("[data-autor]").map((a) => texto(a)).join(" ")).not.toContain("·");
    expect(balao("Compressor trocado.")!.getAttribute("data-minha")).toBe("true");
    // Não há mais lista de conversas no app
    expect($("[data-conversa-linha]")).toBeNull();
    expect(pedidos).toEqual(["GET /api/tecnico/conversas"]);
    expect(texto(document.body).toLowerCase()).not.toMatch(/\bvocê\b/);
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).placeholder).toBe("Escreva para o escritório");
    // Ler marcou como lidas (a leitura do técnico mudou a marca): a conversa NÃO recarrega por isso (sem laço)
    await esperar(20);
    expect(pedidosConversa()).toBe(1);
  });

  it("o seletor (1 toque) com as OS do dia + 'Sem OS', sem 'Outra OS'; começa na OS padrão do servidor e troca com um toque", async () => {
    osPadrao = "osB";
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => opcoes().length === 3, "seletor");
    expect(opcoes()).toEqual(["osA", "osB", "sem-os"]);
    // A29: o chip em duas linhas (número e local; o tipo e o cliente embaixo quando há)
    expect($$("[data-chip-linha1]").map((o) => texto(o))).toEqual(["OS-1 · Hospital Central", "OS-2 · Mercado Bom Preço"]);
    expect($("[data-os-opcao='osA']")!.getAttribute("data-estado-os")).toBe("EM_ANDAMENTO");
    expect($("[data-outra-os]")).toBeNull();
    expect(marcada()).toEqual(["osB"]);
    await clicar($("[data-os-opcao='osA']"));
    expect(marcada()).toEqual(["osA"]);
    await clicar($("[data-os-opcao='sem-os']"));
    expect(marcada()).toEqual(["sem-os"]);
    expect($("[data-os-opcao='osB']")!.className).toContain("touch-target");
  });

  it("varredura do chat: sem 'OS › Editar', o campo de escrever dá lugar ao aviso (antes, a fila recusava para sempre)", async () => {
    USUARIO.podeGravar = false;
    try {
      await abrirVistas("/tecnico?ver=chat");
      await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
      expect($("[data-texto-mensagem]")).toBeNull();
      // C9 (auditoria 05/12): escrever vale com OS › Editar OU OS › Concluir — o texto diz as duas
      expect(texto(document.body)).toContain("Para escrever no chat é preciso a permissão OS › Editar ou OS › Concluir.");
    } finally { USUARIO.podeGravar = true; }
  });

  it("sem OS padrão (nada em andamento, nada hoje): começa em 'Sem OS'", async () => {
    osPadrao = null;
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => opcoes().length === 3, "seletor");
    expect(marcada()).toEqual(["sem-os"]);
  });

  it("sem 'Exibir dados do cliente': o nome do cliente não aparece nas etiquetas nem no seletor", async () => {
    await abrirVistas("/tecnico?ver=chat", { ...CONFIG_APP_PADRAO, exibirDadosCliente: false });
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    expect(texto($("[data-etiqueta-os='osA']"))).toBe("Hoje · OS-1");
    expect($$("[data-os-opcao]").map((o) => texto(o))).toEqual(["OS-1", "OS-2", "Sem OS"]);
    expect(texto(document.body)).not.toContain("Hospital");
  });
});

describe("enviar", () => {
  it("com OS: entra na FILA com a atividade da OS escolhida, 'Enviando…' com a etiqueta dela; o seletor fica na escolha; com sinal vira ✓", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => marcada().length === 1, "seletor");
    expect(marcada()).toEqual(["osA"]);
    await clicar($("[data-os-opcao='osB']"));
    online = false;
    await escrever("  Cheguei no mercado.  ");
    const fila = await comentariosNaFila();
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ atividadeId: "aB", estado: "pendente", dados: { texto: "Cheguei no mercado.", clientId: expect.any(String) } });
    await esperarAte(() => !!balao("Cheguei no mercado."), "balão pendente");
    const b = balao("Cheguei no mercado.")!;
    expect(b.getAttribute("data-estado")).toBe("enviando");
    expect(b.querySelector("[data-estado-icone]")!.getAttribute("aria-label")).toContain("Enviando…");
    expect(etiquetas().at(-1)).toBe("osB"); // a de outro dia (osV) vinha antes: a nova leva a etiqueta da OS-2
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).value).toBe("");
    expect(marcada()).toEqual(["osB"]); // depois de enviar, fica na mesma escolha
    // O sinal volta: sobe sozinho; a conversa recarrega e a mensagem fica Enviada (✓), uma vez só
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => balao("Cheguei no mercado.")?.getAttribute("data-estado") === "enviada", "enviada (✓)");
    expect(enviadas.filter((o) => o.tipo === "comentario").map((o) => o.atividadeId)).toEqual(["aB"]);
    expect($$("[data-mensagem]").filter((m) => texto(m).includes("Cheguei no mercado."))).toHaveLength(1);
    expect(marcada()).toEqual(["osB"]);
  });

  it("'Sem OS': entra na fila com SEM_OS, aparece sob a etiqueta 'Sem OS' e sobe (sem retrato de atividade)", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => marcada().length === 1, "seletor");
    await clicar($("[data-os-opcao='sem-os']"));
    online = false;
    await escrever("Preciso de uniforme novo.");
    expect(await comentariosNaFila()).toMatchObject([{ atividadeId: SEM_OS, estado: "pendente", dados: { texto: "Preciso de uniforme novo." } }]);
    await esperarAte(() => balao("uniforme novo")?.getAttribute("data-estado") === "enviando", "enviando");
    expect(etiquetas().at(-1)).toBe("sem-os");
    expect(marcada()).toEqual(["sem-os"]);
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => balao("uniforme novo")?.getAttribute("data-estado") === "enviada", "enviada (✓)");
    expect(enviadas.filter((o) => o.tipo === "comentario").map((o) => o.atividadeId)).toEqual([SEM_OS]);
    expect(pedidos.some((p) => p.includes(`/api/tecnico/atividades/${SEM_OS}`))).toBe(false);
    expect(await comentariosNaFila()).toEqual([]);
    expect($$("[data-mensagem]").filter((m) => texto(m).includes("uniforme novo"))).toHaveLength(1);
  });

  it("recusada pelo servidor (regra): o MOTIVO à vista e, em vez de \"Tentar de novo\", Enviar sem OS / Trocar a OS / Descartar", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => marcada().length === 1, "seletor");
    recusar = "Atividade bloqueada pelo escritório.";
    await escrever("Preciso da senha do quadro.");
    await act(async () => { await motor.aguardar(); });
    await esperarAte(() => balao("Preciso da senha")?.getAttribute("data-estado") === "falhou", "falhou");
    const b = balao("Preciso da senha")!;
    expect(texto(b.querySelector("[data-falhou]"))).toBe("Não enviada");
    // o porquê no balão (antes ficava só na dica, que o celular não mostra)
    expect(texto(b.querySelector("[data-motivo-recusa]"))).toBe("Atividade bloqueada pelo escritório.");
    expect(b.querySelector("[data-tentar-de-novo]")).toBeNull();
    expect(texto(b.querySelector("[data-enviar-sem-os]"))).toBe("Enviar sem OS");
    expect(texto(b.querySelector("[data-descartar]"))).toBe("Descartar");
    // Enviar sem OS: a MESMA mensagem (o mesmo clientId) sobe sem OS; a recusada sai da fila
    recusar = null;
    await clicar(b.querySelector("[data-enviar-sem-os]"));
    await act(async () => { await motor.aguardar(); });
    await esperarAte(() => balao("Preciso da senha")?.getAttribute("data-estado") === "enviada", "reenviada sem OS");
    const env = enviadas.filter((o) => o.tipo === "comentario");
    expect(env.map((o) => o.atividadeId)).toEqual(["aA", SEM_OS]);
    expect(new Set(env.map((o) => o.dados.clientId)).size).toBe(1);
    expect((await comentariosNaFila()).filter((o) => o.estado === "erro")).toEqual([]);
  });

  it("recusada: \"Trocar a OS\" mostra as outras OS do dia e reenvia na escolhida; \"Descartar\" tira do aparelho (nunca subiu)", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => marcada().length === 1, "seletor");
    recusar = "Esta atividade não está atribuída.";
    await escrever("Chego em dez minutos.");
    await escrever("Mensagem errada.");
    await act(async () => { await motor.aguardar(); });
    await esperarAte(() => balao("Mensagem errada")?.getAttribute("data-estado") === "falhou" && balao("Chego em dez")?.getAttribute("data-estado") === "falhou", "as duas recusadas");
    recusar = null;
    const b = balao("Chego em dez")!;
    await clicar(b.querySelector("[data-trocar-os]"));
    expect([...b.querySelectorAll("[data-trocar-para]")].map((e) => e.getAttribute("data-trocar-para"))).toEqual(["osB"]); // sem a OS que recusou
    await clicar(b.querySelector("[data-trocar-para='osB']"));
    await act(async () => { await motor.aguardar(); });
    await esperarAte(() => balao("Chego em dez")?.getAttribute("data-estado") === "enviada", "reenviada na OS-2");
    expect(enviadas.filter((o) => o.tipo === "comentario" && o.dados.texto === "Chego em dez minutos.").map((o) => o.atividadeId)).toEqual(["aA", "aB"]);
    // g4-09: descartar pergunta antes; "Voltar" mantém a mensagem (e a fila)
    const pergunta = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await clicar(balao("Mensagem errada")!.querySelector("[data-descartar]"));
    expect(pergunta).toHaveBeenCalledWith("Ela não chegou ao escritório.");
    expect(balao("Mensagem errada")?.getAttribute("data-estado")).toBe("falhou");
    expect((await comentariosNaFila()).some((o) => o.dados.texto === "Mensagem errada.")).toBe(true);
    await clicar(balao("Mensagem errada")!.querySelector("[data-descartar]"));
    pergunta.mockRestore();
    await esperarAte(() => !balao("Mensagem errada"), "descartada");
    expect((await comentariosNaFila()).some((o) => o.dados.texto === "Mensagem errada.")).toBe(false);
  });
});

describe("a recusa da OS que não é dele (o print do Zé em Perfil › Sincronização)", () => {
  it("o porquê no balão; a mensagem recusada NÃO segura o serviço da OS; Perfil: \"Não enviadas\", \"Mensagem do chat — OS\" e o começo", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => marcada().length === 1, "seletor");
    recusar = "Esta atividade não está atribuída a este colaborador. Fale com o escritório."; recusarStatus = 403;
    await escrever("Opa, chego às dez com a escada.");
    await act(async () => { await motor.aguardar(); });
    await esperarAte(() => balao("Opa, chego")?.getAttribute("data-estado") === "falhou", "falhou");
    const b = balao("Opa, chego")!;
    // (d) o motivo ali mesmo, sem "você", e as três saídas
    expect(texto(b.querySelector("[data-motivo-recusa]"))).toBe("Esta OS é de outro colaborador.");
    expect(["[data-enviar-sem-os]", "[data-trocar-os]", "[data-descartar]"].map((s) => !!b.querySelector(s))).toEqual([true, true, true]);
    // a OS da mensagem fica guardada no aparelho (para dizer qual é), mas NÃO sobe (o servidor recusa campo a mais)
    expect((await comentariosNaFila())[0]).toMatchObject({ osNumero: "OS-1", estado: "erro" });
    expect(enviadas.filter((o) => o.tipo === "comentario").every((o) => !("osNumero" in o))).toBe(true);
    // (c) o serviço da MESMA OS segue: checklist e conclusão sobem com a mensagem recusada na fila
    recusar = null;
    await motor.registrar([
      { tipo: "resposta", atividadeId: "aA", equipamentoId: "eqA", itemId: "i1", dados: { status: "OK" } },
      { tipo: "concluir", atividadeId: "aA", dados: {} },
    ] as NovaOperacao[]);
    await act(async () => { await motor.aguardar(); });
    expect(enviadas.filter((o) => o.atividadeId === "aA" && o.tipo !== "comentario").map((o) => o.tipo)).toEqual(["resposta", "concluir"]);
    // e uma gravação esperando (sem sinal) na mesma OS não vira "as que esperam esta"
    online = false;
    await motor.registrar([{ tipo: "resposta", atividadeId: "aA", equipamentoId: "eqA", itemId: "i2", dados: { status: "OK" } }] as NovaOperacao[]);
    const { irPara } = await import("@/components/tecnico/contexto");
    await act(async () => { irPara({ ver: "perfil" }); });
    // PR B: a Sincronização é uma tela do Perfil — P-24: abre pela linha Sincronização, em Conta
    await esperarAte(() => !!$("[data-linha-perfil='sincronizacao']"), "Perfil");
    await clicar($("[data-linha-perfil='sincronizacao']"));
    await esperarAte(() => !!$("[data-recusadas]"), "Perfil › Sincronização");
    const painel = $("[data-recusadas]")!;
    // (a) ninguém do escritório recusou: foi regra do sistema
    expect(texto(painel.querySelector("[data-titulo-recusadas]"))).toBe("Não enviadas");
    expect(texto(painel)).toContain("Não aceitas pelo sistema."); // g4-32: curto
    expect(texto(painel)).not.toMatch(/pelo escritório/i);
    // (b) qual mensagem é
    const item = painel.querySelector("[data-recusada='comentario']")!;
    // g4-12: duas linhas, sem a corrente com "·"
    expect(texto(item.querySelector("[data-rotulo-recusada]"))).toBe("Mensagem do chat — OS-1");
    expect(texto(item.querySelector("[data-trecho-recusada]"))).toBe("“Opa, chego às dez com a escada.”");
    expect(texto(item.querySelector("[data-motivo-recusada]"))).toBe("Esta OS é de outro colaborador.");
    // (c) nada de "as próximas esperam esta", nem "Descartar todas desta OS"
    expect(texto(item)).not.toContain("esperam esta");
    expect(item.querySelector("[data-descartar-da-os]")).toBeNull();
    expect(texto(painel)).not.toMatch(/\bvocê\b/i);
    // e leva ao Chat, onde se resolve
    await clicar(item.querySelector("[data-abrir-chat]"));
    await esperarAte(() => !!$("[data-vista='chat']") || !!balao("Opa, chego"), "de volta ao Chat");
  });
});

describe("tempo real e contador", () => {
  it("a mensagem nova do escritório aparece na conversa aberta sem tocar em nada, com a etiqueta da OS dela", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    await esperar(6);
    mensagens = [...mensagens, msg("m9", "Pode fechar a OS.", "Carlos Lima", "2026-11-12T18:00:00.000Z", OS_A)];
    mudarServidor();
    await esperarAte(() => !!balao("Pode fechar a OS."), "chegou");
    expect(etiquetas().at(-1)).toBe("osA");
    expect(texto(balao("Pode fechar a OS.")!.querySelector("[data-autor]"))).toBe("Carlos Lima escritório");
  });

  async function abrirApp(endereco = "/tecnico", usuario: Record<string, unknown> = USUARIO) {
    window.history.replaceState(null, "", endereco);
    const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    const perfilInicial = { nome: "João Silva", email: "joao@clima.com", avatar: null, empresaNome: "Clima", perfilNome: null, cargo: "Técnico" };
    await act(async () => { root!.render(createElement(AppTecnico, { usuario: usuario as any, config: CONFIG_APP_PADRAO, perfilInicial })); });
    await esperarAte(() => !!$("[data-nav]"), "app");
  }
  const botoes = () => $$("[data-nav]").map((b) => b.getAttribute("data-nav"));

  it("barra: o Chat com o contador de `naoLidas` do tempo real, em qualquer vista, sem baixar a conversa (que marcaria como lida)", async () => {
    await abrirApp();
    expect(botoes()).toEqual(["dia", "agenda", "chat", "perfil"]);
    const chat = $("[data-nav='chat']")!;
    expect(texto(chat)).toContain("Chat");
    expect(chat.className).toContain("touch-target");
    await esperarAte(() => chat.querySelector("[data-nao-lidas]")?.textContent === "2", "contador");
    expect(chat.querySelector("[data-nao-lidas]")!.getAttribute("aria-label")).toBe("2 mensagens não lidas");
    // Barra em cápsula (PR E): a pílula no canto do ícone, com um anel branco que a separa do vidro
    expect(chat.querySelector("[data-nao-lidas]")!.className).toMatch(/\babsolute\b.*\brounded-full\b|\brounded-full\b.*\babsolute\b/);
    expect(chat.querySelector("[data-nao-lidas]")!.className).toContain("ring-white");
    // Chegou mensagem com o app no Meu dia. Aparelho fraco (22/12): o contador pergunta com pausa (o rádio descansa),
    // e acompanha na hora quando o técnico volta para o app (ou chega o push da mensagem)
    await esperar(6);
    naoLidas = 5;
    mudarServidor();
    await esperar(6);
    expect(chat.querySelector("[data-nao-lidas]")?.textContent).toBe("2");
    window.dispatchEvent(new Event("focus"));
    await esperarAte(() => chat.querySelector("[data-nao-lidas]")?.textContent === "5", "contador ao voltar para o app");
    expect($("[data-vista]")!.getAttribute("data-vista")).toBe("dia");
    expect(pedidos).not.toContain("GET /api/tecnico/conversas");
    // Abrir o chat lê (marca como lidas): o contador apaga
    await clicar(chat);
    expect(window.location.search).toBe("?ver=chat");
    expect(chat.getAttribute("aria-current")).toBe("page");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "conversa");
    await esperarAte(() => !chat.querySelector("[data-nao-lidas]"), "contador zerado");
    fechar();
    await abrirApp("/tecnico", { ...USUARIO, desempenho: true });
    expect(botoes()).toEqual(["dia", "agenda", "chat", "desempenho", "perfil"]);
    expect($("[data-nav='dia']")!.parentElement!.className).toContain("grid-cols-5");
  });

  it("o push abre /tecnico?ver=chat direto na conversa (o endereço antigo com &os= também), com o Chat marcado na barra", async () => {
    await abrirApp("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "conversa");
    expect($("[data-nav='chat']")!.getAttribute("aria-current")).toBe("page");
    fechar();
    await abrirApp("/tecnico?ver=chat&os=osA");
    await esperarAte(() => !!$("[data-chat-conversa]") && texto($("[data-chat-titulo]")) === "Escritório", "conversa pelo endereço antigo");
  });
});

describe("sem sinal", () => {
  it("a conversa guardada no aparelho, com o aviso de que é da última sincronização; escrever vai para a fila", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    expect($("[data-aviso-aparelho]")).toBeNull();
    fechar();
    online = false;
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "conversa guardada");
    expect(texto($("[data-aviso-aparelho]"))).toMatch(/^Sem sinal: conversa da última sincronização \(às \d\d:\d\d\)\.$/);
    expect(etiquetas()).toEqual(["osA", "sem-os", "osB", "osV"]);
    expect(marcada()).toEqual(["osA"]);
    await escrever("Sem sinal aqui.");
    expect(await comentariosNaFila()).toMatchObject([{ atividadeId: "aA", estado: "pendente" }]);
    await esperarAte(() => balao("Sem sinal aqui.")?.getAttribute("data-estado") === "enviando", "enviando");
  });

  it("nunca aberta neste aparelho: diz por quê e deixa escrever (Sem OS)", async () => {
    online = false;
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => !!$("[data-aviso-aparelho]"), "aviso");
    expect(texto($("[data-aviso-aparelho]"))).toBe(MSG_CONVERSA_SEM_SINAL);
    expect(opcoes()).toEqual(["sem-os"]);
    expect(marcada()).toEqual(["sem-os"]);
    await escrever("Chego em 20 minutos.");
    expect(await comentariosNaFila()).toMatchObject([{ atividadeId: SEM_OS }]);
    await esperarAte(() => balao("Chego em 20 minutos.")?.getAttribute("data-estado") === "enviando", "enviando");
  });
});

describe("a etiqueta e a execução da OS", () => {
  it("'Abrir a OS' pela etiqueta leva à execução (a atividade dele no dia); OS sem atividade no aparelho não leva a lugar nenhum", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    // A28: o título do trecho é o botão (toque abre; segurar filtra) — só promete "Abrir a OS" onde abre
    const osV = $("[data-etiqueta-os='osV'] button")!;
    expect(osV.getAttribute("title")).not.toBe("Abrir a OS");
    await clicar(osV);
    expect(window.location.search).toBe("?ver=chat");
    expect($("[data-etiqueta-os='osB'] button")!.getAttribute("title")).toBe("Abrir a OS");
    await clicar($("[data-etiqueta-os='osB'] button"));
    expect(window.location.search).toBe("?ver=os&a=aB");
  });

  it("D3: escrever na OS agendada (com o Cheguei) NÃO inicia a atividade: a mensagem não é serviço", async () => {
    statusDaA = "AGENDADA";
    await abrirVistas("/tecnico?ver=os&a=aA");
    // agendada, com o "Cheguei" de hoje: a OS abre e o serviço não começou (os comentários, pelo ícone do topo, que
    // P-09 abre no Chat já na conversa da OS)
    await esperarAte(() => !!$("[data-abrir-comentarios]"), "ícone");
    await clicar($("[data-abrir-comentarios]"));
    await esperarAte(() => !!$("[data-texto-mensagem]") && marcada()[0] === "osA", "campo, na OS");
    await escrever("Chego às 14h.");
    await esperarAte(() => enviadas.some((o) => o.tipo === "comentario"), "a mensagem subiu");
    expect(enviadas.map((o) => o.tipo)).toEqual(["comentario"]);
    expect(enviadas[0].atividadeId).toBe("aA");
  });

  it("dentro da OS: o 'Comentários' (P-09: no lugar da folha) leva à conversa Escritório já filtrada na OS; o X mostra a conversa inteira; o voltar volta para a OS", async () => {
    await abrirVistas("/tecnico?ver=os&a=aA");
    await esperarAte(() => !!$("[data-abrir-comentarios]"), "ícone");
    expect($("[data-barra-interna] [data-abrir-comentarios]")!.className).toContain("touch-target");
    await clicar($("[data-abrir-comentarios]"));
    // varredura do chat: a conversa, mesmo com a lista; A29: com a atividade de origem (a OS dela já vem escolhida)
    expect(window.location.search).toBe("?ver=chat&c=principal&a=aA&daOs=1");
    await esperarAte(() => !!$("[data-filtro-os]") && $$("[data-mensagem]").length === 2, "conversa da OS");
    expect($("[data-filtro-os]")!.getAttribute("data-filtro-os")).toBe("osA");
    expect(texto($("[data-filtro-os-rotulo]"))).toBe("OS-1 · Hospital Central");
    expect($$("[data-mensagem]").map((b) => b.getAttribute("data-mensagem"))).toEqual(["m1", "m2"]);
    await esperarAte(() => marcada()[0] === "osA", "a OS de origem escolhida");
    await clicar($("[data-limpar-filtro-os]"));
    expect($$("[data-mensagem]")).toHaveLength(5);
    expect($("[data-voltar-os-chat]")!.getAttribute("aria-label")).toBe("Voltar para a OS");
    await clicar($("[data-voltar-os-chat]"));
    await esperarAte(() => window.location.search === "?ver=os&a=aA" && !!$("[data-abrir-comentarios]"), "de volta na OS");
  });

  it("aberto pelo Chat da barra (sem o 'Comentários'), a conversa não vem filtrada e o voltar continua indo para as conversas", async () => {
    await abrirVistas("/tecnico?ver=chat&c=principal&a=aA");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "conversa");
    expect($("[data-filtro-os]")).toBeNull();
    expect($("[data-voltar-os-chat]")).toBeNull();
    expect($("[data-voltar-conversas]")!.getAttribute("aria-label")).toBe("Voltar para as conversas");
  });
});

describe("CHAT-1.3: o nome e a imagem da conversa", () => {
  it("padrão (sem configurar): \"Escritório\", o prédio, \"Escreva para o escritório\" e \"escritório\" depois do nome no balão", async () => {
    await abrirVistas("/tecnico?ver=chat");
    expect(texto($("[data-chat-titulo]"))).toBe("Escritório");
    expect($("[data-avatar-conversa]")!.getAttribute("data-avatar-conversa")).toBe("icone");
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).placeholder).toBe("Escreva para o escritório");
    expect(texto(balao("Bom dia, a peça atrasou")!.querySelector("[data-autor]"))).toBe("Ana Souza escritório");
  });

  it("personalizado: o nome no cabeçalho, no campo e no balão (quem respondeu continua); a imagem guardada no aparelho aparece SEM SINAL", async () => {
    const url = "/api/publico/conversa-imagem/e1?v=2";
    identidade = { id: null, nome: "Central Clima Total", personalizado: true, imagem: url };
    // A imagem já baixada (reduzida) fica no banco do aparelho: sem sinal, é ela que aparece
    await banco.gravar("conversa-imagem", { url, imagem: "data:image/png;base64,QVZBVEFS" });
    await abrirVistas("/tecnico?ver=chat");
    expect(texto($("[data-chat-titulo]"))).toBe("Central Clima Total");
    expect(($("[data-texto-mensagem]") as HTMLTextAreaElement).placeholder).toBe("Escreva para Central Clima Total");
    expect(texto(balao("Bom dia, a peça atrasou")!.querySelector("[data-autor]"))).toBe("Ana Souza Central Clima Total");
    await esperarAte(() => $("[data-avatar-conversa]")?.getAttribute("data-avatar-conversa") === "imagem", "a imagem guardada");
    expect($("[data-avatar-conversa] img")!.getAttribute("src")).toBe("data:image/png;base64,QVZBVEFS");
    // sem sinal: a conversa guardada traz o nome também
    fechar(); online = false;
    await abrirVistas("/tecnico?ver=chat");
    expect(texto($("[data-chat-titulo]"))).toBe("Central Clima Total");
    await esperarAte(() => $("[data-avatar-conversa]")?.getAttribute("data-avatar-conversa") === "imagem", "a imagem sem sinal");
  });

  it("versão nova da imagem e o download falha: fica a guardada (a imagem nunca some)", async () => {
    await banco.gravar("conversa-imagem", { url: "/api/publico/conversa-imagem/e1?v=1", imagem: "data:image/png;base64,QU5USUdB" });
    identidade = { id: null, nome: "Central Clima Total", personalizado: true, imagem: "/api/publico/conversa-imagem/e1?v=2" };
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => !!$("[data-avatar-conversa] img"), "a guardada");
    expect($("[data-avatar-conversa] img")!.getAttribute("src")).toBe("data:image/png;base64,QU5USUdB"); // o download falhou (404 aqui)
  });
});

describe("lerVista / urlDaVista", () => {
  it("ver=chat, ida e volta, com o mesmo endereço do push; o endereço antigo (&os=) abre a mesma conversa", async () => {
    const { lerVista, urlDaVista } = await import("@/components/tecnico/contexto");
    const { urlConversaApp } = await import("@/lib/chat/regras");
    expect(lerVista("?ver=chat")).toEqual({ ver: "chat" });
    expect(lerVista("?ver=chat&os=osA")).toEqual({ ver: "chat" });
    expect(urlDaVista({ ver: "chat" })).toBe("/tecnico?ver=chat");
    expect(urlDaVista({ ver: "chat" })).toBe(urlConversaApp());
    expect(lerVista(new URL(`http://x${urlDaVista({ ver: "chat" })}`).search)).toEqual({ ver: "chat" });
  });
  it("P-09: o Chat aberto pelo 'Comentários' (daOs) vai e volta pelo endereço; sem a atividade de origem, não vale", async () => {
    const { lerVista, urlDaVista } = await import("@/components/tecnico/contexto");
    const v = { ver: "chat", c: "principal", a: "aA", daOs: true } as const;
    expect(urlDaVista(v)).toBe("/tecnico?ver=chat&c=principal&a=aA&daOs=1");
    expect(lerVista("?ver=chat&c=principal&a=aA&daOs=1")).toEqual(v);
    expect(lerVista("?ver=chat&c=principal&daOs=1")).toEqual({ ver: "chat", c: "principal" });
    expect(urlDaVista({ ver: "chat", c: "principal", a: "aA" })).toBe("/tecnico?ver=chat&c=principal&a=aA");
  });
  it("P-09: o voltar da conversa da OS — para o equipamento ou para a OS de onde veio; sem nada embaixo, a OS", async () => {
    const { voltarDaConversaDaOs } = await import("@/components/tecnico/chat");
    expect(voltarDaConversaDaOs("/tecnico?ver=os&a=aA&e=eq1", "aA")).toEqual({ rotulo: "Voltar para o equipamento", vista: { ver: "os", a: "aA", e: "eq1" } });
    expect(voltarDaConversaDaOs("/tecnico?ver=os&a=aA", "aA")).toEqual({ rotulo: "Voltar para a OS", vista: { ver: "os", a: "aA", e: null } });
    expect(voltarDaConversaDaOs(undefined, "aA")).toEqual({ rotulo: "Voltar para a OS", vista: { ver: "os", a: "aA" } });
    expect(voltarDaConversaDaOs("/tecnico", "aA")).toEqual({ rotulo: "Voltar para a OS", vista: { ver: "os", a: "aA" } });
  });
});

/* ───────── responder uma mensagem ───────── */
describe("responder (app): arrastar ou segurar o balão, a OS herdada, a fila", () => {
  const toque = (tipo: string, el: Element, x: number, y = 100) =>
    act(async () => { el.dispatchEvent(new PointerEvent(tipo, { pointerType: "touch", clientX: x, clientY: y, bubbles: true })); });
  async function arrastar(t: string) {
    const el = balao(t)!.querySelector("[data-corpo-balao]")!;
    await toque("pointerdown", el, 10); await toque("pointermove", el, 90); await toque("pointerup", el, 90);
    await esperar();
  }

  it("arrastar para a direita responde; a resposta herda a OS da citada (não a em andamento) e vai na fila com a referência", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    expect(marcada()).toEqual(["osA"]); // a padrão: a em andamento
    await arrastar("Compressor trocado.");
    expect(texto($("[data-citando] [data-citacao-autor]"))).toBe("João Silva");
    expect(marcada()).toEqual(["osB"]);
    online = false; // fica na fila do aparelho para conferir
    await escrever("Foto do compressor em seguida.");
    const [op] = (await comentariosNaFila()).slice(-1);
    expect(op.atividadeId).toBe("aB");
    expect(op.dados).toMatchObject({ texto: "Foto do compressor em seguida.", respostaA: { id: "m4" } });
  });

  it("citada sem OS: a resposta vai Sem OS; cancelar a citação volta à OS de antes", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    await arrastar("Reunião às 17h");
    expect(marcada()).toEqual(["sem-os"]);
    await clicar($("[data-cancelar-citacao]"));
    expect(marcada()).toEqual(["osA"]);
    await arrastar("Reunião às 17h");
    online = false;
    await escrever("Estarei lá.");
    const [op] = (await comentariosNaFila()).slice(-1);
    expect(op.atividadeId).toBe(SEM_OS);
    expect(op.dados.respostaA).toEqual({ id: "m3" });
  });

  it("citada de uma OS de outro dia: a OS dela entra no seletor pela atividade que veio com a conversa", async () => {
    atividadesDasOs = [{ osId: "osV", numero: "OS-9", cliente: "Escola Estadual", emAndamento: false, atividadeId: "aV" }];
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    expect(opcoes()).toEqual(["osA", "osB", "sem-os"]); // sem responder, só as do dia
    await arrastar("Sobre a OS de ontem");
    expect(opcoes()).toEqual(["osA", "osB", "osV", "sem-os"]);
    expect(marcada()).toEqual(["osV"]);
    online = false;
    await escrever("Certo.");
    const [op] = (await comentariosNaFila()).slice(-1);
    expect(op.atividadeId).toBe("aV");
  });

  it("sem atividade do técnico na OS da citada: a resposta vai Sem OS (a citação mostra de onde veio)", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    await arrastar("Sobre a OS de ontem");
    expect(marcada()).toEqual(["sem-os"]);
  });

  it("sem sinal: responde a uma mensagem ainda \"Enviando…\" (pelo clientId); as duas sobem em ordem quando o sinal volta", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 5, "mensagens");
    online = false;
    await escrever("Cheguei no Hospital.");
    const [primeira] = await comentariosNaFila();
    await esperarAte(() => !!balao("Cheguei no Hospital."), "a pendente");
    // segurar abre o menu Responder
    const el = balao("Cheguei no Hospital.")!.querySelector("[data-corpo-balao]")!;
    await toque("pointerdown", el, 10);
    await act(async () => { await new Promise((r) => setTimeout(r, 520)); });
    await toque("pointerup", el, 10);
    await clicar($("[data-menu-responder]"));
    await escrever("Portaria liberou.");
    const fila = await comentariosNaFila();
    expect(fila.map((o) => o.dados.texto)).toEqual(["Cheguei no Hospital.", "Portaria liberou."]);
    expect(fila[1].dados.respostaA).toEqual({ clientId: primeira.dados.clientId });
    // o balão da resposta (ainda no aparelho) já mostra a citação, achada na própria conversa
    await esperarAte(() => !!balao("Portaria liberou.")?.querySelector("[data-citacao]"), "citação na pendente");
    expect(texto(balao("Portaria liberou.")!.querySelector("[data-citacao-texto]"))).toBe("Cheguei no Hospital.");
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    const subiram = enviadas.filter((o) => o.tipo === "comentario").map((o) => o.dados.texto);
    expect(subiram).toEqual(["Cheguei no Hospital.", "Portaria liberou."]); // a citada antes da resposta
  });

  it("tocar na citação de uma antiga fora do que foi carregado: a conversa vem desde ela e vai até ela", async () => {
    antigas = [msg("m0", "Orçamento aprovado pelo cliente.", "Ana Souza", "2026-11-01T12:00:00.000Z", OS_A)];
    mensagens.push(msg("m6", "Pode começar.", "Ana Souza", "2026-11-12T17:30:00.000Z", OS_A,
      { respostaA: { id: "m0", clientId: null, autor: "Ana Souza", meu: false, texto: "Orçamento aprovado pelo cliente.", miniatura: null } }));
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => $$("[data-mensagem]").length === 6, "mensagens");
    await clicar(balao("Pode começar.")!.querySelector("[data-citacao]"));
    await esperarAte(() => !!$("[data-mensagem-id='m0']"), "a antiga");
    expect(pedidos).toContain("GET /api/tecnico/conversas?ate=m0");
    await esperarAte(() => $("[data-mensagem-id='m0']")!.getAttribute("data-destacada") === "true", "destaque");
  });
});

/* ───────── CHAT-1.1: o equipamento da foto no app ───────── */
describe("o equipamento da foto (app): corrigir pela fila, sem sinal também", () => {
  const A = { id: "eA", titulo: "Split sala 3" }, B = { id: "eB", titulo: "Split sala 4" };
  beforeEach(() => {
    equipamentosDasOs = { osB: { equipamentos: [A, B], emAndamento: null } };
    mensagens.push(msg("m7", "", "João Silva", "2026-11-12T17:40:00.000Z", OS_B,
      { origem: "APP", meu: true, clientId: "c7", foto: { id: "f7", miniatura: "data:image/jpeg;base64,TUlOSQ==", equipamento: A, origemEquipamento: "ESCOLHA" } }));
  });

  it("tocar na etiqueta e escolher: a correção entra na fila (pela atividade dele naquela OS) e a foto já mostra o novo", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => !!balao("Compressor trocado.") && !!$("[data-mensagem-id='m7'] [data-equipamento-foto]"), "a foto");
    online = false; // fica na fila do aparelho para conferir
    await clicar($("[data-mensagem-id='m7'] [data-equipamento-foto]"));
    await clicar($("[data-seletor-equipamento] [data-opcao-equipamento='eB']")); // A27: o seletor, em portal no body
    const [op] = (await banco.fila()).filter((o) => o.tipo === "fotoChatEquipamento");
    expect(op).toMatchObject({ atividadeId: "aB", dados: { comentario: { id: "m7" }, equipamentoId: "eB" } });
    await esperarAte(() => texto($("[data-mensagem-id='m7'] [data-equipamento-foto]")) === "Split sala 4", "a correção na tela");
    // o sinal voltou: a correção sobe
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    expect(enviadas.some((o) => o.tipo === "fotoChatEquipamento" && o.dados.equipamentoId === "eB")).toBe(true);
  });

  it("sem atividade dele na OS da foto (neste aparelho): não corrige e diz que o escritório corrige", async () => {
    mensagens[mensagens.length - 1] = { ...mensagens[mensagens.length - 1], os: OS_V };
    equipamentosDasOs = { osV: { equipamentos: [A, B], emAndamento: null } };
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => !!$("[data-mensagem-id='m7'] [data-equipamento-foto]"), "a foto");
    await clicar($("[data-mensagem-id='m7'] [data-equipamento-foto]"));
    await clicar($("[data-seletor-equipamento] [data-opcao-equipamento='eB']")); // A27: o seletor, em portal no body
    expect(texto($("[data-mensagem-id='m7'] [data-aviso-balao]"))).toMatch(/o escritório corrige o equipamento/);
    expect((await banco.fila()).filter((o) => o.tipo === "fotoChatEquipamento")).toEqual([]);
  });
});

describe("A21: várias fotos de uma vez (app)", () => {
  const arquivo = (nome: string) => new File(["x"], nome, { type: "image/jpeg", lastModified: Date.now() });
  async function escolherNaGaleria(nomes: string[]) {
    const input = $<HTMLInputElement>("[data-input-foto]")!;
    expect(input).toBeTruthy();
    Object.defineProperty(input, "files", { configurable: true, value: nomes.map(arquivo) });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await esperar();
  }

  it("sem sinal: cada foto entra na fila do aparelho como UMA mensagem, na ordem, na OS escolhida (o texto na 1ª); com sinal, sobem na ordem", async () => {
    await abrirVistas("/tecnico?ver=chat");
    await esperarAte(() => marcada().length === 1, "seletor");
    // galeria liberada (padrão): o botão abre o menu com Câmera e Galeria
    await clicar($("[data-anexar-foto]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).toEqual(["camera", "galeria"]);
    await clicar($("[data-menu-acoes]")!.previousElementSibling); // tocar fora fecha
    expect($("[data-menu-acoes]")).toBeNull();
    online = false;
    await escolherNaGaleria(["1.jpg", "qr.jpg", "3.jpg"]);
    expect($$("[data-foto-escolhida]")).toHaveLength(3);
    await escrever("Antes da limpeza");
    const fila = await comentariosNaFila();
    expect(fila.map((o) => [o.atividadeId, (o.dados as any).texto, (o.dados as any).foto, (o.dados as any).qr])).toEqual([
      ["aA", "Antes da limpeza", "data:image/jpeg;base64,F-1.jpg", undefined],
      ["aA", "", "data:image/jpeg;base64,F-qr.jpg", "tok-qr"],
      ["aA", "", "data:image/jpeg;base64,F-3.jpg", undefined],
    ]);
    expect(fila.map((o) => o.seq)).toEqual([...fila.map((o) => o.seq)].sort((x, y) => (x ?? 0) - (y ?? 0)));
    expect(new Set(fila.map((o) => (o.dados as any).clientId)).size).toBe(3);
    expect($("[data-fila-fotos]")).toBeNull();
    await esperarAte(() => $$("[data-mensagem][data-estado='enviando']").length === 3, "três enviando");
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    await esperarAte(() => enviadas.filter((o) => o.tipo === "comentario").length === 3, "subiram");
    expect(enviadas.filter((o) => o.tipo === "comentario").map((o) => o.dados.foto)).toEqual(["data:image/jpeg;base64,F-1.jpg", "data:image/jpeg;base64,F-qr.jpg", "data:image/jpeg;base64,F-3.jpg"]);
  });

  it("P-06: \"Foto somente pela câmera\" na empresa: o anexo do chat segue com a galeria (é documento)", async () => {
    await abrirVistas("/tecnico?ver=chat", { ...CONFIG_APP_PADRAO, fotoSomenteCamera: true });
    await esperarAte(() => marcada().length === 1, "seletor");
    expect($("[data-input-foto]")).toBeTruthy();
    await clicar($("[data-anexar-foto]"));
    expect($$("[data-menu-acoes] [data-item]").map((i) => i.getAttribute("data-item"))).toEqual(["camera", "galeria"]);
  });
});
