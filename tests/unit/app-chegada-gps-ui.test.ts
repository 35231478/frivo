// @vitest-environment happy-dom
/**
 * CHEGADA PELO GPS (segunda rodada do app, item 5) — o app num DOM de verdade, com o banco do aparelho de verdade
 * (IndexedDB via fake-indexeddb), o motor de sincronização real, o Meu dia real e a pergunta real. O GPS é simulado
 * (quem acompanha a posição é trocado pelo teste), e o servidor também.
 *  - dentro do raio de uma OS de hoje que espera o "Cheguei": "Chegou a <unidade>?" com "Registrar chegada" e "Agora não";
 *  - "Registrar chegada" é o MESMO "Cheguei" (op avisoCliente CHEGOU na fila, sem sinal também) e entra na OS;
 *  - "Agora não": some e não volta para aquela atividade naquele dia (nem reabrindo o app);
 *  - fora do raio, OS já chegada, OS de outro dia, pedido travando: nada;
 *  - P-01: "Não usar" (sem rastreamento e raio 0) ou raio 0: o GPS nem é acompanhado e nada aparece; "Só na chegada"
 *    (sem rastreamento, raio > 0): pergunta, sem rastreio para o mapa;
 *  - app em segundo plano: a notificação do sistema (uma vez), com a mesma pergunta;
 *  - unidade sem posição: o "Cheguei" leva a posição do aparelho (só com o rastreamento ligado e GPS bom).
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync } from "@/lib/tecnico/offline/motor";
import { Rastreio } from "@/lib/tecnico/offline/rastreio";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import { CHAVE_RECUSAS_CHEGADA } from "@/lib/tecnico/chegada-gps";
import { raioNoAparelho } from "@/lib/tecnico/localizacao-modo";
import type { CartaoTela } from "@/lib/tecnico/offline/tipos";
import type { Coordenadas } from "@/lib/tecnico/geo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));

const MEIO_DIA = Date.parse("2026-11-12T15:00:00.000Z"); // 12:00 em Brasília
const HOJE = "2026-11-12";
const LOCAL = { lat: -23.5, lng: -46.6 };
const ROTA = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(`${LOCAL.lat},${LOCAL.lng}`)}`;
const ROTA_ESCRITA = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent("Rua A, 10 São Paulo/SP")}`;
/** ~55 m do local (dentro dos 150 m) */
const PERTO: Coordenadas = { lat: -23.5005, lng: -46.6, precisao: 12 };
/** ~1,1 km do local */
const LONGE: Coordenadas = { lat: -23.51, lng: -46.6, precisao: 12 };

let online = true;
let enviadas: any[] = [];
let cartoes: Record<string, Partial<CartaoTela>> = {};
function cartao(id: string): CartaoTela {
  return {
    atividadeId: id, osId: `os-${id}`, osNumero: `OS-${id}`, titulo: "Preventiva", tipoOs: null, status: "AGENDADA", prioridade: "NORMAL",
    dataAgendada: null, dia: HOJE, hora: "13:00", duracaoMin: 60, cliente: "Hospital Santa Luzia", telefone: null, unidade: "Loja Centro",
    endereco: "Av. Paulista, 1000, São Paulo/SP", rota: ROTA, descricao: "Preventiva mensal", equipamentos: 1, atendidos: 0, adicionais: 0, avisos: {},
    ...cartoes[id],
  } as CartaoTela;
}
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  if (!online) throw new TypeError("Failed to fetch");
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "João" }, dia: HOJE, atividades: Object.keys(cartoes).map(cartao), anteriores: [] });
  if (url === "/api/tecnico/sync") {
    const corpo = JSON.parse(String(init!.body));
    enviadas.push(...corpo.operacoes);
    return json({ resultados: corpo.operacoes.map((o: any) => ({ id: o.id, ok: true, status: 201, dados: o.tipo === "avisoCliente" ? { evento: o.dados.evento, em: o.em, status: "ENVIADO", jaEstava: false, aviso: null } : {} })) });
  }
  return json({}, 404);
});

/* ───────── o GPS simulado ───────── */
let ouvinte: ((c: Coordenadas) => void) | null = null;
let observacoes = 0;
const observar = (aoLer: (c: Coordenadas) => void) => { observacoes++; ouvinte = aoLer; return () => { if (ouvinte === aoLer) ouvinte = null; }; };
let estadoPermissao: PermissionState | "indisponivel" = "granted";
const permissao = async () => estadoPermissao;
let visivel = true;
let notificacoes: { titulo: string; atividadeId: string }[] = [];
const notificar = async (titulo: string, atividadeId: string) => { notificacoes.push({ titulo, atividadeId }); return true; };
/** O GPS do aparelho para o "Cheguei" (navigator.geolocation / permissions) */
let leituraCheguei: Coordenadas | null = { lat: -23.55, lng: -46.63, precisao: 18 };

let root: Root; let caixa: HTMLDivElement; let banco: BancoTecnico; let motor: MotorSync;

beforeAll(async () => {
  await Promise.all([import("@/components/tecnico/contexto"), import("@/components/tecnico/meu-dia"), import("@/components/tecnico/chegada-gps"), import("@/components/ui/avisos")]);
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  online = true; enviadas = []; ouvinte = null; observacoes = 0; estadoPermissao = "granted"; visivel = true; notificacoes = [];
  // a leitura do "Cheguei" é perto do local (longe, o "Cheguei" de sempre pergunta "Longe do endereço da OS")
  leituraCheguei = { lat: -23.5004, lng: -46.6001, precisao: 18 };
  cartoes = { aA: {} };
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  Object.defineProperty(window.navigator, "permissions", { configurable: true, value: { query: async () => ({ state: estadoPermissao === "indisponivel" ? "prompt" : estadoPermissao }) } });
  Object.defineProperty(window.navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (ok: (p: unknown) => void, erro: () => void) => {
        if (!leituraCheguei) { erro(); return; }
        ok({ coords: { latitude: leituraCheguei.lat, longitude: leituraCheguei.lng, accuracy: leituraCheguei.precisao } });
      },
      watchPosition: () => 1, clearWatch: () => undefined,
    },
  });
  window.localStorage.clear();
  banco = await BancoTecnico.abrir("uT");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => {
  if (root) act(() => root.unmount());
  caixa?.remove(); document.body.innerHTML = "";
  root = undefined as unknown as Root;
  banco.fechar(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks();
});

const USUARIO = { id: "uT", nome: "João Silva", email: "joao@clima.com", empresaNome: "Clima Total", podeGravar: true };
const LIGADO: ConfigApp = { ...CONFIG_APP_PADRAO, rastrearLocalizacao: true };
const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function esperarAte(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 150; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const pergunta = () => $("[data-chegada-gps]");
const chegadas = () => enviadas.filter((o) => o.tipo === "avisoCliente" && o.dados.evento === "CHEGOU");
/** O aparelho informa uma posição (como o watchPosition faria) */
const andar = async (c: Coordenadas) => { expect(ouvinte, "o GPS está sendo acompanhado").toBeTruthy(); await act(async () => { ouvinte!(c); }); await esperar(); };
/** Rastreio do Mapa (o do contexto) com GPS e rede simulados: não interfere na pergunta */
let rastreiosCriados = 0;
const criarRastreio = (m: MotorSync) => (rastreiosCriados++, new Rastreio(m.banco, { ler: async () => null, fetch: (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch, permissao: async () => "granted", bateria: async () => null, online: () => online }));

async function abrir(config: ConfigApp = LIGADO, usuario: typeof USUARIO = USUARIO) {
  const { ProvedorTecnico, useVista } = await import("@/components/tecnico/contexto");
  const { MeuDia } = await import("@/components/tecnico/meu-dia");
  const { HostChegada } = await import("@/components/tecnico/chegada-gps");
  const { Avisos } = await import("@/components/ui/avisos");
  function Vistas() {
    const v = useVista();
    if (!v) return null;
    return v.ver === "os" ? createElement("div", { "data-vista": "os", "data-os": v.a }) : createElement(MeuDia);
  }
  // a mesma condição da casca do app (P-01: Só na chegada e Acompanhar, com raio)
  const host = raioNoAparelho(config) > 0
    // a releitura por tempo fica longe (1 min): a lista chega pelo aviso do Meu dia e pela fila, como no app
    ? createElement(HostChegada, { key: "chegada", observar, permissao, notificar, visivel: () => visivel, releituraMs: 60_000 })
    : null;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ProvedorTecnico, { usuario, config, motorPronto: motor, criarRastreio, children: [createElement(Avisos, { key: "avisos" }), createElement(Vistas, { key: "vistas" }), host] }));
  });
  await esperarAte(() => !!$("[data-vista='dia']") && !!$("[data-cartao]"), "Meu dia com a OS");
  await esperar();
}
async function reabrir(config: ConfigApp = LIGADO) {
  act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
  window.history.replaceState(null, "", "/tecnico");
  motor = new MotorSync(banco, { fetch: fetchFalso as unknown as typeof fetch, online: () => online, agora: () => Date.now() });
  await abrir(config);
}

describe("a pergunta dentro do raio", () => {
  it("perto do local da OS de hoje: 'Chegou a Loja Centro?' com 'Registrar chegada' (principal) e 'Agora não'; longe, nada", async () => {
    await abrir();
    expect(observacoes).toBe(1);
    await andar(LONGE);
    expect(pergunta()).toBeNull();
    await andar(PERTO);
    // Varredura g1-58: "Chegou em" e a ação com a palavra do botão da linha
    expect(texto($("[data-chegada-titulo]"))).toBe("Chegou em Loja Centro?");
    expect(pergunta()!.getAttribute("aria-label")).toBe("Chegou em Loja Centro?");
    const registrar = $("[data-chegada-registrar]")!;
    expect(texto(registrar)).toBe("Cheguei");
    expect(registrar.className).toContain("bg-acento");
    expect(texto($("[data-chegada-agora-nao]"))).toBe("Agora não");
    // só a pergunta: nenhuma frase explicativa na folha (o título e os dois botões, mais nada)
    expect(pergunta()!.querySelectorAll("p")).toHaveLength(1);
    expect([...pergunta()!.querySelectorAll("button")].map((b) => texto(b))).toEqual(["Cheguei", "Agora não"]);
    expect(texto(pergunta())).toBe("Chegou em Loja Centro?ChegueiAgora não");
    // presa logo acima da barra (app-08: a barra fica inteira dentro da área do app)
    expect(pergunta()!.style.bottom).toBe("calc(var(--tec-barra, 6rem) + 0.5rem)");
    // a comparação fica no aparelho: nada foi enviado
    expect(enviadas).toEqual([]);
    // saiu do raio sem responder: a pergunta some
    await andar(LONGE);
    expect(pergunta()).toBeNull();
  });

  it("'Registrar chegada' é o MESMO 'Cheguei': op avisoCliente CHEGOU na fila, entra na OS e a pergunta não volta", async () => {
    await abrir();
    await andar(PERTO);
    await clicar($("[data-chegada-registrar]"));
    await esperarAte(() => !!$("[data-vista='os']"), "entrou na OS");
    expect($("[data-vista='os']")!.getAttribute("data-os")).toBe("aA");
    await esperarAte(() => chegadas().length === 1, "o Cheguei subiu");
    expect(chegadas()[0]).toMatchObject({ atividadeId: "aA", dados: { evento: "CHEGOU" } });
    // a unidade TEM posição (a rota traz as coordenadas): o toque não leva posição nenhuma
    expect(chegadas()[0].dados.posicaoLocal).toBeUndefined();
    expect(pergunta()).toBeNull();
    // já chegou: o GPS deixa de ser acompanhado e não pergunta de novo
    await esperarAte(() => ouvinte === null, "parou de acompanhar");
  });

  it("sem sinal: 'Registrar chegada' fica na fila do aparelho, entra na OS e sobe quando o sinal volta", async () => {
    await abrir();
    online = false;
    await andar(PERTO);
    await clicar($("[data-chegada-registrar]"));
    await esperarAte(() => !!$("[data-vista='os']"), "entrou na OS");
    expect(chegadas()).toEqual([]);
    expect((await banco.fila()).filter((o) => o.tipo === "avisoCliente")).toHaveLength(1);
    online = true;
    await act(async () => { await motor.sincronizar(true); });
    expect(chegadas()).toHaveLength(1);
  });

  it("'Agora não': some e não volta para esta atividade hoje, nem reabrindo o app (fica no aparelho)", async () => {
    await abrir();
    await andar(PERTO);
    await clicar($("[data-chegada-agora-nao]"));
    expect(pergunta()).toBeNull();
    // a única OS esperando foi recusada: o GPS deixa de ser acompanhado por aqui
    await esperarAte(() => ouvinte === null, "parou de acompanhar");
    expect(pergunta()).toBeNull();
    expect(await banco.ler(CHAVE_RECUSAS_CHEGADA)).toEqual({ aA: HOJE });
    expect(enviadas).toEqual([]);
    await reabrir();
    expect(observacoes).toBe(1); // reabrindo: sem OS esperando a pergunta, o GPS nem é acompanhado
    expect(ouvinte).toBeNull();
    expect(pergunta()).toBeNull();
    // o "Cheguei" do card continua lá
    expect($("[data-cartao='aA'] button[data-cheguei]")).toBeTruthy();
  });

  it("duas OS de hoje: pergunta pela que está dentro do raio; a recusada não impede a outra", async () => {
    cartoes = { aA: {}, aB: { hora: "15:00", unidade: "Loja Norte", rota: `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent("-23.6,-46.7")}` } };
    await abrir();
    await andar(PERTO);
    expect(texto($("[data-chegada-titulo]"))).toBe("Chegou em Loja Centro?");
    await clicar($("[data-chegada-agora-nao]"));
    await andar({ lat: -23.6003, lng: -46.7, precisao: 10 });
    expect(texto($("[data-chegada-titulo]"))).toBe("Chegou em Loja Norte?");
  });

  it("app em segundo plano: a notificação do sistema com a mesma pergunta, uma vez por atividade", async () => {
    await abrir();
    visivel = false;
    await andar(PERTO);
    expect(notificacoes).toEqual([{ titulo: "Chegou em Loja Centro?", atividadeId: "aA" }]);
    await andar(PERTO);
    expect(notificacoes).toHaveLength(1);
    // de volta ao app: a mesma pergunta está lá
    expect(pergunta()).toBeTruthy();
  });

  it("app na frente: sem notificação do sistema (a folha basta)", async () => {
    await abrir();
    await andar(PERTO);
    expect(pergunta()).toBeTruthy();
    expect(notificacoes).toEqual([]);
  });
});

describe("quando NÃO pergunta", () => {
  it("P-01, 'Não usar' (rastreamento desligado e raio 0): o GPS nem é acompanhado e nada aparece", async () => {
    await abrir({ ...CONFIG_APP_PADRAO, rastrearLocalizacao: false, raioChegadaM: 0 });
    expect(observacoes).toBe(0);
    expect(pergunta()).toBeNull();
  });

  it("P-01, 'Só na chegada' (rastreamento desligado, raio 150): pergunta perto do local, sem rastreio para o mapa", async () => {
    rastreiosCriados = 0;
    await abrir({ ...CONFIG_APP_PADRAO, rastrearLocalizacao: false });
    expect(rastreiosCriados).toBe(0);
    expect(observacoes).toBe(1);
    await andar(PERTO);
    expect(texto($("[data-chegada-titulo]"))).toBe("Chegou em Loja Centro?");
    await clicar($("[data-chegada-registrar]"));
    await esperarAte(() => chegadas().length === 1, "o Cheguei subiu");
    // o "Cheguei" sem posição nenhuma; e o rastreio do mapa nunca ligou
    expect(chegadas()[0].dados).toEqual({ evento: "CHEGOU" });
    expect(rastreiosCriados).toBe(0);
  });

  it("raio 0 (a empresa não quer a pergunta): nada, mesmo com o rastreamento ligado", async () => {
    await abrir({ ...LIGADO, raioChegadaM: 0 });
    expect(observacoes).toBe(0);
    expect(pergunta()).toBeNull();
  });

  it("raio configurado pela empresa: a 55 m pergunta com 150 m, não com 30 m", async () => {
    await abrir({ ...LIGADO, raioChegadaM: 30 });
    await andar({ ...PERTO, precisao: 5 });
    expect(pergunta()).toBeNull();
    await andar({ lat: -23.5002, lng: -46.6, precisao: 5 }); // ~22 m
    expect(pergunta()).toBeTruthy();
  });

  it("localização bloqueada (ou ainda não respondida) no navegador: não pede permissão e não acompanha", async () => {
    estadoPermissao = "denied";
    await abrir();
    expect(ouvinte).toBeNull();
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    estadoPermissao = "prompt";
    await reabrir();
    expect(ouvinte).toBeNull();
  });

  it("OS que já chegou hoje, em andamento, de outro dia, sem posição na rota ou aguardando pedido: sem pergunta e sem GPS", async () => {
    cartoes = {
      aChegou: { avisos: { CHEGOU: { em: new Date(MEIO_DIA - 60_000).toISOString(), status: "ENVIADO" } } },
      aAndamento: { status: "EM_ANDAMENTO" },
      aOntem: { dia: "2026-11-11" },
      aSemPosicao: { rota: ROTA_ESCRITA },
      aPedido: { aguardandoPedido: true },
    };
    await abrir();
    expect(observacoes).toBe(0);
    expect(pergunta()).toBeNull();
  });

  it("visita encerrada sem concluir neste aparelho, ainda sem sinal: não pergunta de novo pela mesma OS (23/12)", async () => {
    await abrir();
    await andar(PERTO);
    expect(pergunta()).toBeTruthy();
    online = false;
    // em horários seguidos, como no celular (o encerramento vem depois da chegada)
    await act(async () => { await motor.registrar([
      { tipo: "avisoCliente", atividadeId: "aA", dados: { evento: "CHEGOU" } },
      { tipo: "pausar", atividadeId: "aA", dados: { clientId: "p1", motivo: "Cliente ausente", impedimento: true } },
      { tipo: "naoConcluida", atividadeId: "aA", dados: { pausaClientId: "p1" } },
    ] as any); });
    await esperar(); await esperar();
    expect(pergunta()).toBeNull();
  });

  it("'A caminho' tocado ainda pergunta (falta o 'Cheguei')", async () => {
    cartoes = { aA: { avisos: { A_CAMINHO: { em: new Date(MEIO_DIA - 600_000).toISOString(), status: "ENVIADO" } } } };
    await abrir();
    await andar(PERTO);
    expect(pergunta()).toBeTruthy();
  });
});

describe("unidade SEM posição: a primeira chegada leva a posição do aparelho", () => {
  it("rastreamento ligado: o 'Cheguei' do card leva posicaoLocal (lat, lng e precisão da leitura)", async () => {
    cartoes = { aA: { rota: ROTA_ESCRITA, localSemPosicao: true } };
    await abrir();
    expect(ouvinte).toBeNull(); // sem posição na rota não há com o que comparar: sem pergunta
    await clicar($("[data-cartao='aA'] button[data-cheguei]"));
    await esperarAte(() => chegadas().length === 1, "o Cheguei subiu");
    expect(chegadas()[0].dados).toEqual({ evento: "CHEGOU", posicaoLocal: { lat: -23.5004, lng: -46.6001, precisao: 18 } });
  });

  it("GPS ruim (precisão acima de 100 m) ou sem leitura: o 'Cheguei' sobe sem posição (nada é gravado no local)", async () => {
    cartoes = { aA: { rota: ROTA_ESCRITA, localSemPosicao: true } };
    leituraCheguei = { lat: -23.55, lng: -46.63, precisao: 450 };
    await abrir();
    await clicar($("[data-cartao='aA'] button[data-cheguei]"));
    await esperarAte(() => chegadas().length === 1, "o Cheguei subiu");
    expect(chegadas()[0].dados).toEqual({ evento: "CHEGOU" });
  });

  it("rastreamento desligado (P-01: 'Só na chegada'): o 'Cheguei' não lê o GPS para o local (nada de posição)", async () => {
    cartoes = { aA: { rota: ROTA_ESCRITA, localSemPosicao: true } };
    const lidas = vi.spyOn(window.navigator.geolocation, "getCurrentPosition");
    await abrir({ ...CONFIG_APP_PADRAO, rastrearLocalizacao: false });
    await clicar($("[data-cartao='aA'] button[data-cheguei]"));
    await esperarAte(() => chegadas().length === 1, "o Cheguei subiu");
    expect(chegadas()[0].dados).toEqual({ evento: "CHEGOU" });
    expect(lidas).not.toHaveBeenCalled();
  });

  it("GPS que demora (dentro do prédio): o botão diz 'Registrando...' na hora, o segundo toque não conta e a chegada sobe uma vez", async () => {
    cartoes = { aA: { rota: ROTA_ESCRITA, localSemPosicao: true } };
    let responder: (() => void) | null = null;
    vi.spyOn(window.navigator.geolocation, "getCurrentPosition").mockImplementation(((_ok: unknown, erro: () => void) => { responder = erro; }) as never);
    await abrir();
    const botao = $<HTMLButtonElement>("[data-cartao='aA'] button[data-cheguei]")!;
    await act(async () => { botao.click(); botao.click(); });
    await esperarAte(() => !!responder, "a leitura do GPS");
    expect(texto(botao)).toBe("Registrando...");
    expect(botao.disabled).toBe(true);
    expect(chegadas()).toHaveLength(0);
    await act(async () => { responder!(); });
    await esperarAte(() => chegadas().length === 1, "o Cheguei subiu");
    await esperar();
    expect(chegadas()).toHaveLength(1);
  });

  it("unidade com posição (localSemPosicao falso): o 'Cheguei' não manda posição", async () => {
    cartoes = { aA: { localSemPosicao: false } };
    await abrir();
    await clicar($("[data-cartao='aA'] button[data-cheguei]"));
    await esperarAte(() => chegadas().length === 1, "o Cheguei subiu");
    expect(chegadas()[0].dados.posicaoLocal).toBeUndefined();
  });
});

describe("Perfil › Localização (LGPD: o que a posição faz, dito na tela própria)", () => {
  it("com o rastreamento e o raio: a linha da chegada; raio 0: sem ela", async () => {
    const { ProvedorTecnico } = await import("@/components/tecnico/contexto");
    const { DetalhesLocalizacao } = await import("@/components/tecnico/indicador-localizacao");
    const montar = async (config: ConfigApp) => {
      caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      await act(async () => { root.render(createElement(ProvedorTecnico, { usuario: USUARIO, config, motorPronto: motor, criarRastreio, children: createElement(DetalhesLocalizacao) })); });
      await esperarAte(() => !!$("[data-detalhes-localizacao]"), "detalhes");
    };
    await montar(LIGADO);
    expect(texto($("[data-lgpd-chegada]"))).toBe("A até 150 m do local de uma OS de hoje, o app pergunta pela chegada. A comparação fica no celular. Local sem posição no cadastro recebe a do celular na primeira chegada.");
    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await montar({ ...LIGADO, raioChegadaM: 0 });
    expect($("[data-lgpd-chegada]")).toBeNull();
  });
});

describe("varredura do app (22/12): quando a pergunta não aparece", () => {
  it("com uma OS em andamento (não pausada), não pergunta pela seguinte: a folha cobria a OS e o chat no mesmo local", async () => {
    cartoes = { aA: {}, aB: { status: "EM_ANDAMENTO", hora: "08:00" } };
    await abrir();
    // o GPS nem é acompanhado enquanto há uma OS em andamento
    expect(observacoes).toBe(0);
    expect(pergunta()).toBeNull();
  });

  /*
   * Dia inteiro simulado (2ª rodada, 22/12): com a tela de uma OS aberta (o técnico já escolheu qual), a folha
   * "Chegou em Principal?" cobria o "Cheguei" da própria OS — e, com várias OS no mesmo local, falava da mais perto,
   * que podia ser outra: o toque registrava a chegada na OS errada. Na tela da OS vale o "Cheguei" dela.
   */
  it("com a tela de uma OS aberta, a pergunta não aparece (vale o \"Cheguei\" da própria OS); de volta ao Meu dia, volta", async () => {
    await abrir();
    await andar(PERTO);
    expect(pergunta()).not.toBeNull();
    const { irPara } = await import("@/components/tecnico/contexto");
    await act(async () => { irPara({ ver: "os", a: "aA" }); });
    await esperarAte(() => !!$("[data-vista='os']"), "a OS aberta");
    expect(pergunta()).toBeNull();
    // e o GPS deixa de ser acompanhado para a pergunta (bateria)
    expect(ouvinte).toBeNull();
    await act(async () => { irPara({ ver: "dia" }); });
    await esperarAte(() => !!$("[data-vista='dia']"), "de volta ao Meu dia");
    await andar(PERTO);
    expect(pergunta()).not.toBeNull();
  });

  it("só OS › Visualizar (o acesso não grava): nem GPS, nem pergunta, nem o \"Cheguei\" no cartão", async () => {
    await abrir(LIGADO, { ...USUARIO, podeGravar: false });
    expect(observacoes).toBe(0);
    expect(pergunta()).toBeNull();
    expect($("[data-cheguei]")).toBeNull();
    expect($("[data-aviso='A_CAMINHO']")).toBeNull();
    // o cartão abre a OS para consultar
    expect($("[data-abrir-os]")).toBeTruthy();
  });
});
