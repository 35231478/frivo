// @vitest-environment happy-dom
/**
 * Frivo IA no app do técnico, a tela "Perguntar", com o banco do aparelho de verdade (fake-indexeddb):
 *  - Frivo IA desligada: nem o cartão do Meu dia nem a linha da OS aparecem;
 *  - o que está no celular responde sem sinal e sem ir ao servidor, com o que ele já concluiu aqui;
 *  - sem sinal: a pergunta fica guardada e sai sozinha quando o sinal volta; a resposta espera no cartão;
 *  - sinal que cai no meio: guardada também; a que não chega três vezes para de tentar;
 *  - ditado: ao parar de falar, pergunta e lê a resposta; com erro no ditado, o texto fica para conferir;
 *  - resposta comprida: curta na tela, com "Ver tudo"; a linha abre a OS no app; o erro do servidor aparece inteiro.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { MAX_TENTATIVAS, guardar, lerPerguntas, listasDoCelular, mandarGuardadas, saindo } from "@/lib/tecnico/perguntar-guardadas";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));

const AGORA = Date.parse("2026-12-24T15:00:00.000Z"), HOJE = "2026-12-24", AMANHA = "2026-12-25"; // 12:00 em Brasília
const cartao = (id: string, extra: Record<string, unknown> = {}) => ({
  atividadeId: id, osId: `os-${id}`, osNumero: `OS-${id}`, titulo: "Preventiva", tipoOs: { nome: "Preventiva" }, status: "AGENDADA", prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora: "13:00",
  duracaoMin: 60, telefone: null, cliente: `Cliente ${id}`, unidade: null, endereco: "Rua 1, 10", rota: null, descricao: "", equipamentos: 1, atendidos: 0, adicionais: 0, chamado: false, orientacao: "", avisos: {},
  materiais: [{ chave: "d:filtro|un", descricao: "Filtro G4", unidade: "un", quantidade: 2 }], ...extra,
});
const RESPOSTA = { resposta: "Última limpeza em 10/12/2026.", linhas: [{ rotulo: "Cassete, Recepção", href: "/tecnico?ver=os&a=a1" }] };

let online = true; let responder: () => Promise<Response>; let pedidos: any[];
const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (url !== "/api/tecnico/perguntar") return json({}, 404);
  pedidos.push(JSON.parse(String(init!.body)));
  return responder();
});
class Reconhecedor {
  static atual: Reconhecedor | null = null;
  onresult: any; onerror: any; onend: any;
  start() { Reconhecedor.atual = this; } stop() { this.onend?.(); } abort() {}
  ouvir(t: string) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] }); }
}
const faladas: string[] = [];

let root: Root, caixa: HTMLDivElement, banco: BancoTecnico, motor: MotorSync;
beforeAll(async () => { await import("@/components/tecnico/perguntar"); await import("@/components/tecnico/contexto"); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; pedidos = []; faladas.length = 0; saindo.clear(); responder = async () => json(RESPOSTA); fetchFalso.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  (window as any).SpeechRecognition = Reconhecedor;
  (window as any).SpeechSynthesisUtterance = class { constructor(public text: string) {} };
  (globalThis as any).SpeechSynthesisUtterance = (window as any).SpeechSynthesisUtterance;
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { speak: (u: any) => faladas.push(u.text), cancel: () => {}, getVoices: () => [] } });
  window.history.replaceState(null, "", "/tecnico");
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => false, agora: () => Date.now() });
  await banco.gravar("meuDia", { baixadoEm: AGORA - 3_600_000, dados: { dia: HOJE, atividades: [cartao("a1"), cartao("a2", { hora: "15:00" })], anteriores: [] } });
  await banco.gravar("agenda", { baixadoEm: AGORA - 7_200_000, dados: { dias: [{ dia: HOJE, atividades: [cartao("a1")] }, { dia: AMANHA, atividades: [cartao("a3", { dia: AMANHA })] }], anteriores: [], periodo: { ate: "2027-01-06" } } });
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; root = undefined as unknown as Root; banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const texto = (s: string) => ($(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const ate = async (f: () => boolean, m: string) => { for (let i = 0; i < 150; i++) { if (f()) return; await esperar(1); } throw new Error(`não aconteceu: ${m}`); };
const tocar = async (s: string) => { expect($(s), s).toBeTruthy(); await act(async () => { $(s)!.click(); }); await esperar(2); };
async function abrir(o: { perguntar?: boolean; atividadeId?: string } = {}) {
  const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
  const { PerguntarDaOs, PerguntarDoDia } = await import("@/components/tecnico/perguntar");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: "uT", nome: "João Silva", email: "joao@exemplo.test", empresaNome: "Clima", podeGravar: true, perguntar: o.perguntar ?? true };
  await act(async () => { root.render(createElement(ProvedorTecnico, { usuario, config: CONFIG_APP_PADRAO, motorPronto: motor, children: o.atividadeId ? createElement(PerguntarDaOs, { atividadeId: o.atividadeId, className: "" }) : createElement(PerguntarDoDia) })); });
  await esperar();
}
async function perguntar(p: string) {
  const campo = $<HTMLInputElement>("[data-texto-pergunta]")!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, p); campo.dispatchEvent(new Event("input", { bubbles: true })); });
  await tocar("[data-enviar-pergunta]");
}
const sugestao = async (s: string) => { const b = [...document.querySelectorAll<HTMLElement>("[data-sugestoes-pergunta] button")].find((x) => x.textContent === s); expect(b, s).toBeTruthy(); await act(async () => { b!.click(); }); await esperar(2); };
const estado = () => $("[data-resposta-campo]")?.getAttribute("data-resposta-campo");
const voltarSinal = async () => { online = true; await act(async () => { window.dispatchEvent(new Event("online")); }); await esperar(); };
const cairSinal = async () => { online = false; await act(async () => { window.dispatchEvent(new Event("offline")); }); await esperar(2); };

describe("onde aparece", () => {
  it("Frivo IA desligada: nada no Meu dia nem na OS", async () => {
    await abrir({ perguntar: false }); expect($("[data-abrir-perguntar]")).toBeNull();
    act(() => root.unmount()); caixa.remove();
    await abrir({ perguntar: false, atividadeId: "a1" }); expect($("[data-perguntar-os]")).toBeNull();
  });
  it("Meu dia: a folha com microfone grande, campo e sugestões que cabem no toque", async () => {
    await abrir(); await tocar("[data-abrir-perguntar]");
    expect($("[data-falar-pergunta]")!.className).toMatch(/w-20 h-20/);
    expect([...document.querySelectorAll("[data-sugestoes-pergunta] button")].every((b) => b.className.includes("min-h-[44px]"))).toBe(true);
  });
});

describe("do que está no celular", () => {
  it("sem sinal: responde na hora, sem servidor, diz de quando é e abre a OS no app", async () => {
    await abrir(); await cairSinal(); await tocar("[data-abrir-perguntar]"); await sugestao("Próxima visita");
    await ate(() => estado() === "resposta", "resposta do aparelho");
    expect(texto("[data-texto-resposta]")).toBe("Hoje, às 13:00: Cliente a1 (OS-a1).");
    expect(texto("[data-origem-resposta]")).toBe("Do que está guardado no celular, às 11:00.");
    expect([pedidos.length, (await lerPerguntas(banco)).length]).toEqual([0, 0]);
    await tocar("[data-abrir-linha]");
    expect(window.location.search).toBe("?ver=os&a=a1");
    expect($("[data-folha-perguntar]")).toBeNull();
  });
  it("a concluída neste celular, ainda a enviar, já conta como concluída", async () => {
    await motor.registrar([{ tipo: "concluir", atividadeId: "a1", dados: {} } as any]);
    const g = await listasDoCelular(motor, true);
    expect(g!.visitas.find((v) => v.atividadeId === "a1")!.status).toBe("CONCLUIDA");
    await abrir(); await tocar("[data-abrir-perguntar]"); await perguntar("quantas visitas hoje");
    await ate(() => estado() === "resposta", "resposta");
    expect(texto("[data-texto-resposta]")).toBe("Hoje: 2 visitas, 1 concluída.");
    expect(pedidos).toHaveLength(0);
  });
  it("na OS: 'O que levar' é o dela, sem citar número", async () => {
    await abrir({ atividadeId: "a2" }); await tocar("[data-perguntar-os]"); await sugestao("O que levar");
    await ate(() => estado() === "resposta", "resposta");
    expect(texto("[data-texto-resposta]")).toBe("OS-a2: 1 material.");
  });
});

describe("no servidor", () => {
  it("com sinal: vai com a OS aberta e a hora; respondida na tela, não fica guardada; a seguinte leva a conversa", async () => {
    await abrir({ atividadeId: "a1" }); await tocar("[data-perguntar-os]"); await perguntar("quando foi a última limpeza do cassete");
    await ate(() => estado() === "resposta", "resposta");
    expect(pedidos[0]).toEqual({ pergunta: "quando foi a última limpeza do cassete", atividadeId: "a1", em: new Date(AGORA).toISOString() });
    expect(await lerPerguntas(banco)).toEqual([]);
    await perguntar("e a do split"); await ate(() => pedidos.length === 2, "segunda");
    expect(pedidos[1].historico).toEqual([{ papel: "usuario", texto: "quando foi a última limpeza do cassete" }, { papel: "assistente", texto: RESPOSTA.resposta }]);
  });
  it("fechar depois de perguntar não pede para descartar edições", async () => {
    await abrir(); await tocar("[data-abrir-perguntar]"); await perguntar("última limpeza do cassete");
    await ate(() => estado() === "resposta", "resposta");
    await tocar("[aria-label=Fechar]");
    expect($("[data-folha-perguntar]")).toBeNull();
  });
  it("erro do servidor: o texto dele e Tentar de novo; nada fica guardado", async () => {
    responder = async () => json({ erro: "Limite de 40 perguntas por hora atingido. Tente mais tarde." }, 429);
    await abrir(); await tocar("[data-abrir-perguntar]"); await perguntar("última limpeza do cassete");
    await ate(() => estado() === "erro", "erro");
    expect(texto("[data-resposta-campo] [role=alert]")).toBe("Limite de 40 perguntas por hora atingido. Tente mais tarde.");
    expect(await lerPerguntas(banco)).toEqual([]);
    responder = async () => json(RESPOSTA); await tocar("[data-repetir-pergunta]");
    await ate(() => estado() === "resposta", "de novo");
  });
  it("resposta comprida: curta em letra grande e Ver tudo; trecho do manual com a página", async () => {
    responder = async () => json({ resposta: "Filtros lavados e dreno conferido na visita. ".repeat(10), linhas: Array.from({ length: 6 }, (_, i) => ({ rotulo: `Linha ${i}` })), trechos: [{ texto: "E4: sensor", fonte: "Manual, p. 12", href: "/m" }] });
    await abrir(); await tocar("[data-abrir-perguntar]"); await perguntar("o que foi feito no cassete");
    await ate(() => estado() === "resposta", "resposta");
    expect(texto("[data-texto-resposta]").length).toBeLessThanOrEqual(220);
    expect($("[data-texto-resposta]")!.className).toMatch(/text-xl/);
    expect(document.querySelectorAll("[data-linhas-resposta] li")).toHaveLength(4);
    expect(texto("[data-trecho-manual]")).toBe("E4: sensorManual, p. 12");
    await tocar("[data-ver-tudo]");
    expect(document.querySelectorAll("[data-linhas-resposta] li")).toHaveLength(6);
    expect($("[data-ver-tudo]")).toBeNull();
  });
});

describe("sinal fraco", () => {
  it("sem sinal: guardada; o sinal volta, sai sozinha uma vez, e o cartão avisa a resposta", async () => {
    await abrir(); await cairSinal(); await tocar("[data-abrir-perguntar]"); await perguntar("última limpeza do cassete");
    await ate(() => estado() === "guardada", "guardada");
    expect(texto("[data-resposta-campo]")).toContain("Sem sinal: pergunta guardada no celular.");
    expect(texto("[data-situacao-perguntas]")).toBe("1 pergunta espera o sinal");
    await tocar("[aria-label=Fechar]");
    await voltarSinal(); await ate(() => texto("[data-situacao-perguntas]") === "1 resposta pronta", "cartão");
    expect(pedidos).toHaveLength(1);
    await tocar("[data-abrir-perguntar]"); await ate(() => !!$("[data-pergunta-guardada=respondida]"), "na folha");
    expect(texto("[data-pergunta-guardada=respondida]")).toContain(RESPOSTA.resposta);
    // vista, o cartão não avisa de novo; a resposta continua na folha até excluir
    await tocar("[aria-label=Fechar]"); await ate(() => !texto("[data-situacao-perguntas]").includes("pronta"), "vista");
    await tocar("[data-abrir-perguntar]");
    await tocar("[data-apagar-pergunta]"); await ate(() => !$("[data-pergunta-guardada]"), "apagada");
  });
  it("a internet cai no meio: a pergunta não se perde", async () => {
    responder = async () => { throw new TypeError("Failed to fetch"); };
    await abrir(); await tocar("[data-abrir-perguntar]"); await perguntar("última limpeza do cassete");
    await ate(() => estado() === "guardada", "guardada");
    expect(await lerPerguntas(banco)).toMatchObject([{ pergunta: "última limpeza do cassete", tentativas: 1 }]);
  });
  it("a que não chega para na terceira vez, com o motivo; a de ontem não sai; a que já está saindo não vai em dobro", async () => {
    const p = (id: string, em = AGORA) => ({ id, pergunta: `Pergunta ${id}`, atividadeId: null, em: new Date(em).toISOString() });
    const f = vi.fn(async () => { throw new TypeError("x"); });
    await guardar(banco, p("1"));
    for (let i = 0; i < MAX_TENTATIVAS + 2; i++) await mandarGuardadas(banco, f as any);
    expect(f).toHaveBeenCalledTimes(MAX_TENTATIVAS);
    expect((await lerPerguntas(banco))[0].erro).toBe("Sem resposta do servidor. Toque em Tentar de novo.");
    const ok = vi.fn(async () => json(RESPOSTA));
    await guardar(banco, p("velha", AGORA - 24 * 3_600_000)); await guardar(banco, p("saindo")); saindo.add("saindo");
    await mandarGuardadas(banco, ok as any);
    expect(ok).not.toHaveBeenCalled();
    saindo.clear(); await Promise.all([mandarGuardadas(banco, ok as any), mandarGuardadas(banco, ok as any)]);
    expect(ok).toHaveBeenCalledTimes(1);
  });
});

describe("por voz", () => {
  it("falou e parou: a pergunta sai sozinha e a resposta é lida", async () => {
    await abrir(); await tocar("[data-abrir-perguntar]"); await tocar("[data-falar-pergunta]");
    expect(texto("[data-estado-voz]")).toBe("Ouvindo. Toque para parar.");
    await act(async () => { Reconhecedor.atual!.ouvir("próxima visita"); Reconhecedor.atual!.stop(); });
    await ate(() => estado() === "resposta", "resposta");
    expect(faladas.join(" ")).toContain("Cliente a1");
  });
  it("o ditado caiu por falta de sinal: não pergunta pela metade, o texto fica no campo", async () => {
    await abrir(); await tocar("[data-abrir-perguntar]"); await tocar("[data-falar-pergunta]");
    await act(async () => { Reconhecedor.atual!.ouvir("próxima visita"); Reconhecedor.atual!.onerror({ error: "network" }); Reconhecedor.atual!.stop(); });
    await esperar();
    expect(estado()).toBeUndefined();
    expect($<HTMLInputElement>("[data-texto-pergunta]")!.value.toLowerCase()).toContain("próxima visita");
  });
  it("sem sinal: o microfone sai e a tela diz o que usar", async () => {
    await abrir(); await cairSinal(); await tocar("[data-abrir-perguntar]");
    expect($("[data-falar-pergunta]")).toBeNull();
    expect(texto("[data-estado-voz]")).toBe("Sem sinal para ditar: digite ou use o microfone do teclado.");
  });
});
