// @vitest-environment happy-dom
/**
 * P-02 e P-17 (varredura do app, g1-30 e g1-04), com o app de verdade (AppTecnico, o banco do aparelho via
 * fake-indexeddb, o motor real):
 *  - P-02: o Meu dia não tem mais o cartão "Primeiros dias" (nem com aviso obrigatório pela empresa, o padrão de
 *    fábrica). Instalar e ativar as notificações continuam no guia do primeiro acesso, em Perfil › Primeiro acesso e
 *    em Perfil › Avisos (nada se perde);
 *  - P-17: com uma OS em andamento, a seguinte perde o destaque de próxima e o "Cheguei" da linha (Meu dia e o grupo
 *    de hoje da Agenda); terminada a em andamento, volta como antes.
 * Dados fictícios.
 */
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { CHAVE_PRIMEIROS_DIAS } from "@/lib/tecnico/primeiros-dias";
import { textoLgpd, versaoLgpd, type PrimeiroAcessoServidor } from "@/lib/tecnico/primeiro-acesso";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => {}), useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/tecnico", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/os/scanner-qr", () => ({ ScannerQR: () => null }));
vi.mock("@/components/perfil/perfil-client", () => ({ PerfilClient: () => null, redimensionar: async () => "data:image/jpeg;base64,AAAA" }));
// O aparelho: notificações desligadas (o servidor tem push) e o app fora da tela de início
const push = vi.hoisted(() => ({ estado: { situacao: "inativo", chave: "k" } as any, instalado: false, ativar: vi.fn(async (_k: string) => null as string | null) }));
vi.mock("@/lib/push", async (orig) => ({
  ...(await orig<object>()),
  estadoDoAparelho: async () => push.estado, appInstalado: () => push.instalado, ativarNesteAparelho: (k: string) => push.ativar(k),
}));

const MEIO_DIA = Date.parse("2027-01-04T13:00:00.000Z"); // segunda, 10:00 em Brasília
const HOJE = "2027-01-04";
const os = (atividadeId: string, hora: string, status: string, extra: object = {}) => ({
  atividadeId, osId: `os-${atividadeId}`, osNumero: `OS-${atividadeId}`, titulo: "Preventiva", tipoOs: null, status, prioridade: "NORMAL", dataAgendada: null, dia: HOJE, hora,
  duracaoMin: null, cliente: "Mercado Exemplo", telefone: null, unidade: `Loja ${atividadeId}`, endereco: "Rua Exemplo, 1", rota: null, descricao: "", equipamentos: 0, atendidos: 0,
  adicionais: 0, pausa: null, local: { chave: `e:${atividadeId}`, nome: `Loja ${atividadeId}` }, ...extra,
});

let atividades: unknown[] = [];
const fetchFalso = vi.fn(async (url: string, init?: RequestInit) => {
  const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { "content-type": "application/json" } });
  if (url === "/api/tecnico/meu-dia") return json({ tecnico: { id: "t1", nome: "Carlos" }, dia: HOJE, atividades, anteriores: [] });
  if (url.startsWith("/api/tecnico/agenda")) return json({ tecnico: { id: "t1", nome: "Carlos" }, dias: [{ dia: HOJE, atividades }], anteriores: [] });
  if (url === "/api/tecnico/sync") {
    const { operacoes } = JSON.parse(String(init!.body));
    return json({ resultados: operacoes.map((o: any) => ({ id: o.id, ok: true, status: 200, dados: {} })) });
  }
  return json({}, 404);
});

let root: Root | undefined; let caixa: HTMLDivElement;
beforeAll(async () => { await Promise.all([import("@/components/tecnico/app-tecnico"), import("@/components/ui/avisos")]); }, 120_000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MEIO_DIA);
  (globalThis as any).indexedDB = new IDBFactory();
  atividades = []; fetchFalso.mockClear();
  push.estado = { situacao: "inativo", chave: "k" }; push.instalado = false; push.ativar.mockClear();
  vi.stubGlobal("fetch", fetchFalso);
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => true });
  Object.defineProperty(window.navigator, "userAgent", { configurable: true, get: () => "Mozilla/5.0 (Linux; Android 14)" });
  // Sem GPS e sem câmera neste "aparelho": os dois itens ficam indisponíveis (não entram no guia)
  Object.defineProperty(window.navigator, "geolocation", { configurable: true, value: undefined });
  Object.defineProperty(window.navigator, "mediaDevices", { configurable: true, value: undefined });
  window.history.replaceState(null, "", "/tecnico");
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = undefined; caixa?.remove(); document.body.innerHTML = "";
  vi.unstubAllGlobals(); vi.useRealTimers();
});

const esperar = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
async function ate(cond: () => boolean, msg = "condição") {
  for (let i = 0; i < 200; i++) { if (cond()) return; await esperar(1); }
  throw new Error(`não aconteceu: ${msg}`);
}
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); }); await esperar(3); };

// Tudo do primeiro acesso feito, menos o que o aparelho diz (notificações e instalar) e a foto
const LGPD = versaoLgpd(textoLgpd({ empresa: "Clima Exemplo", rastrearLocalizacao: false, exigirLocalizacao: false, marcaDaguaCoordenadas: false, lancarDespesas: true, pix: false, textoEmpresa: null }));
const SERVIDOR: PrimeiroAcessoServidor = { dados: true, lgpdVersao: LGPD, pix: false, assinatura: true, trocarSenha: false, pixAplica: false, temColaborador: true };

async function abrirApp({ servidor = null as PrimeiroAcessoServidor | null, esperarPor }: { servidor?: PrimeiroAcessoServidor | null; esperarPor: () => boolean }) {
  const { AppTecnico } = await import("@/components/tecnico/app-tecnico");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const usuario = { id: "uT", nome: "Carlos", email: "c@exemplo.test", empresaNome: "Clima Exemplo", podeGravar: true };
  await act(async () => {
    root!.render(createElement("div", null, createElement(Avisos),
      createElement(AppTecnico, { usuario, config: { ...CONFIG_APP_PADRAO }, perfilInicial: {} as any, primeiroAcesso: servidor })));
  });
  await ate(esperarPor, "o app abrir");
  await esperar(6);
}
const fechar = () => { act(() => root!.unmount()); root = undefined; caixa.remove(); };

describe("P-02: instalar e notificações só no primeiro acesso", () => {
  it("o Meu dia não tem o cartão, mesmo com notificações desligadas, app fora da tela de início e aviso obrigatório (padrão)", async () => {
    atividades = [os("a1", "08:00", "AGENDADA")];
    await abrirApp({ esperarPor: () => !!$("[data-cartao='a1']") });
    await esperar(10);
    expect($("[data-primeiros-dias]")).toBeNull();
    expect($("[data-vista='dia']")!.textContent).not.toMatch(/Notificações desligadas|App não instalado/);
    // nada é gravado no aparelho para o cartão que saiu
    const banco = await BancoTecnico.abrir("uT");
    expect(await banco.ler(CHAVE_PRIMEIROS_DIAS)).toBeNull();
    banco.fechar();
  });

  it("o guia do primeiro acesso continua pedindo as notificações e a instalação (Recomendados, com 'Agora não'); depois, o Meu dia sem cartão", async () => {
    await abrirApp({ servidor: SERVIDOR, esperarPor: () => !!$("[data-guia-primeiro-acesso]") });
    const passo = () => $("[data-guia-primeiro-acesso]")?.getAttribute("data-passo") ?? null;
    expect(passo()).toBe("instalar"); // instalar vem antes: no iPhone, só o app instalado recebe notificações
    expect(texto($("[data-contador-guia]"))).toBe("1 de 3");
    expect($("[data-agora-nao]")).toBeTruthy();
    await clicar($("[data-agora-nao]"));
    await ate(() => passo() === "notificacoes", "o passo das notificações");
    await ate(() => !!$("[data-ativar-notificacoes]"), "o Ativar");
    push.estado = { situacao: "ativo", chave: "k", endpoint: "e" }; // o que o aparelho diz depois de ativar
    await clicar($("[data-ativar-notificacoes]"));
    expect(push.ativar).toHaveBeenCalledWith("k");
    await ate(() => passo() === "foto", "o passo da foto"); // ativou: o guia segue (relê o aparelho)
    await clicar($("[data-agora-nao]"));
    await ate(() => !$("[data-guia-primeiro-acesso]") && !!$("[data-nav='dia']"), "o Meu dia de volta");
    await esperar(6);
    expect($("[data-primeiros-dias]")).toBeNull();
  });

  it("nada se perde: Perfil › Primeiro acesso abre os passos de notificações e instalar; Perfil › Avisos diz o que falta", async () => {
    const banco = await BancoTecnico.abrir("uT");
    await banco.gravar("primeiroAcesso", { dispensados: ["notificacoes", "instalar", "foto"] });
    banco.fechar();
    await abrirApp({ servidor: SERVIDOR, esperarPor: () => !!$("[data-nav='dia']") });
    expect($("[data-guia-primeiro-acesso]")).toBeNull(); // "Agora não" nos três: o guia não volta
    await clicar($("[data-nav='perfil']"));
    await ate(() => !!$("[data-linha-perfil='acesso']"), "a linha no Perfil");
    expect(texto($("[data-linha-perfil='acesso']"))).toContain("Faltam 3");
    await clicar($("[data-linha-perfil='acesso']"));
    await ate(() => !!$("[data-tela-primeiro-acesso]"), "a tela do primeiro acesso");
    expect($("[data-item-primeiro-acesso='notificacoes']")!.getAttribute("data-situacao")).toBe("falta");
    expect($("[data-item-primeiro-acesso='instalar']")!.getAttribute("data-situacao")).toBe("falta");
    await clicar($("[data-item-primeiro-acesso='notificacoes']"));
    await ate(() => !!$("[data-ativar-notificacoes]"), "o Ativar no Perfil");
    fechar();

    window.history.replaceState(null, "", "/tecnico?ver=perfil&sec=avisos");
    await abrirApp({ servidor: SERVIDOR, esperarPor: () => !!$("[data-avisos-porque]") });
    expect(texto($("[data-avisos-exigido]"))).toBe("Exigido pela empresa");
    expect(texto($("[data-avisos-passo]"))).toContain("Instale o app na tela de início.");
  });
});

describe("P-17: a próxima com outra OS em andamento", () => {
  const dia = (a2: string) => [os("a1", "08:00", "AGENDADA"), os("a2", "09:30", a2), os("a3", "14:00", "AGENDADA")];

  it("com a2 em andamento, a1 perde o destaque e o 'Cheguei' (Meu dia e o grupo de hoje da Agenda); a OS continua abrindo", async () => {
    atividades = dia("EM_ANDAMENTO");
    push.estado = { situacao: "ativo", chave: "k", endpoint: "e" };
    await abrirApp({ esperarPor: () => !!$("[data-cartao='a3']") });
    expect($("[data-proxima]")).toBeNull();
    expect($$("[data-cheguei]")).toHaveLength(0);
    expect($("[data-cartao='a2']")!.getAttribute("data-estado")).toBe("em-andamento");
    expect($("[data-cartao='a1'] [data-corpo-cartao]")).toBeTruthy(); // tocar na linha abre a OS (o Cheguei fica no rodapé dela)
    expect(texto($("[data-resumo-dia]"))).toBe("3 serviços"); // direção A: a quantidade de serviços à direita do "Hoje"
    await clicar($("[data-nav='agenda']"));
    await ate(() => !!$("[data-vista='agenda'] [data-cartao='a3']"), "a Agenda");
    expect($("[data-vista='agenda'] [data-proxima]")).toBeNull();
    expect($$("[data-vista='agenda'] [data-cheguei]")).toHaveLength(0);
  });

  it("a em andamento terminou: tudo volta (a1 é a próxima, com o 'Cheguei')", async () => {
    atividades = dia("CONCLUIDA");
    push.estado = { situacao: "ativo", chave: "k", endpoint: "e" };
    await abrirApp({ esperarPor: () => !!$("[data-cartao='a3']") });
    expect($("[data-proxima]")!.getAttribute("data-cartao")).toBe("a1");
    expect($$("[data-cheguei]").map((b) => b.closest("[data-cartao]")!.getAttribute("data-cartao"))).toEqual(["a1"]);
  });

  it("pausada a em andamento: também volta", async () => {
    atividades = [os("a1", "08:00", "AGENDADA"), os("a2", "09:30", "EM_ANDAMENTO", { pausa: { clientId: "p1", motivo: "Aguardando peça", inicio: "2027-01-04T12:30:00.000Z", impedimento: false } })];
    push.estado = { situacao: "ativo", chave: "k", endpoint: "e" };
    await abrirApp({ esperarPor: () => !!$("[data-cartao='a2']") });
    expect($("[data-proxima]")!.getAttribute("data-cartao")).toBe("a1");
    expect($("[data-cartao='a1'] [data-cheguei]")).toBeTruthy();
  });
});
