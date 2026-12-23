// @vitest-environment happy-dom
/**
 * CAÇA DOS AVISOS (22/12) no navegador e nas regras puras (nada sai da máquina):
 *  - o aparelho que a pessoa desligou não volta sozinho; o revogado de longe também não; "Ativar" volta;
 *  - "Sair" solta o aparelho, e não prende a saída quando o servidor não responde; quem entra na mesma aba leva o aparelho;
 *  - o resumo: limite, contagem, uma tag por tipo, silencioso depois do primeiro;
 *  - TODO destino de aviso (push e sino) abre uma tela que existe.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JANELA_RESUMO_MS, LIMITE_AVULSOS, contarAvisos, decidirEnvio, msgResumo, urlDoResumo } from "@/lib/push/resumo";
import { TIPOS_PUSH } from "@/lib/push/tipos";
import { lerPush } from "@/lib/push/sw";
import { acompanharQueda, estaLido, type LidosDoSino } from "@/lib/alertas/lidos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ ordem: [] as string[] }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async (o: { callbackUrl: string }) => { h.ordem.push(`signOut ${o.callbackUrl}`); }) }));

const CHAVE = "BChaveDoServidorAtual00A";
const RAIZ = path.resolve(__dirname, "../..");
let respostaPost: { status: number; corpo: unknown };
let travar = false;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];

function navegador() {
  const bytes = Uint8Array.from(atob(CHAVE), (c) => c.charCodeAt(0));
  const nav = { inscrita: true };
  const sub = { endpoint: "https://push.exemplo/a1", options: { applicationServerKey: bytes.buffer }, toJSON: () => ({ keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => { nav.inscrita = false; return true; } };
  const pushManager = { getSubscription: async () => (nav.inscrita ? sub : null), subscribe: async () => { nav.inscrita = true; return sub; } };
  vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" });
  vi.stubGlobal("PushManager", class {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ pushManager }) } });
  return nav;
}
const posts = () => chamadas.filter((c) => c.metodo === "POST");

beforeEach(async () => {
  (await import("@/lib/push")).esquecerChaveDoServidor();
  localStorage.clear(); sessionStorage.clear();
  chamadas = []; h.ordem = []; respostaPost = { status: 201, corpo: { ok: true } }; travar = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : undefined });
    h.ordem.push(`${metodo} ${url}`);
    if (travar && metodo === "DELETE") return new Promise<Response>(() => {});
    const r = url === "/api/push/chave" ? { status: 200, corpo: { ligado: true, chave: CHAVE } } : metodo === "POST" ? respostaPost : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

describe("quem desligou não volta a receber", () => {
  it("desativado neste aparelho: abrir o app de novo não religa; 'Ativar' religa", async () => {
    navegador();
    const p = await import("@/lib/push");
    await p.desativarNesteAparelho();
    expect(await p.sincronizarAparelho()).toBe("desativado");
    expect(posts()).toEqual([]);
    expect(await p.ativarNesteAparelho(CHAVE)).toBeNull();
    expect(await p.sincronizarAparelho()).toBe("sincronizado");
    expect(posts().map((c) => c.corpo.automatico ?? false)).toEqual([false, true]); // só a conferência se diz automática
  });

  it("revogado de longe: o servidor recusa a conferência e o aparelho se desliga", async () => {
    const nav = navegador();
    respostaPost = { status: 409, corpo: { erro: "x", revogado: true } };
    const p = await import("@/lib/push");
    expect(await p.sincronizarAparelho()).toBe("desativado");
    expect(nav.inscrita).toBe(false);
  });
});

describe("aparelho dividido", () => {
  it("Sair solta o aparelho ANTES de encerrar a sessão", async () => {
    navegador();
    const { sair } = await import("@/lib/sair");
    await sair();
    expect(h.ordem).toEqual(["DELETE /api/push/subscribe", "signOut /login"]);
  });

  it("servidor sem resposta: a saída não espera mais que o limite", async () => {
    navegador(); travar = true;
    vi.useFakeTimers();
    const { LIMITE_MS, sair } = await import("@/lib/sair");
    const fim = sair("/login?x=1");
    await vi.advanceTimersByTimeAsync(LIMITE_MS + 10);
    await fim;
    expect(h.ordem.at(-1)).toBe("signOut /login?x=1");
  });

  it("outra pessoa entra na mesma aba: o aparelho passa para ela; a mesma pessoa não grava de novo", async () => {
    navegador();
    const { SincronizarPush } = await import("@/components/push/sincronizar-push");
    const abrir = async (usuarioId: string) => {
      const root = createRoot(document.body.appendChild(document.createElement("div")));
      await act(async () => { root.render(createElement(SincronizarPush, { usuarioId })); await new Promise((r) => setTimeout(r, 30)); });
      act(() => root.unmount());
    };
    await abrir("u1"); await abrir("u1");
    expect(posts()).toHaveLength(1);
    await abrir("u2");
    expect(posts()).toHaveLength(2);
  });

  it("nenhum botão Sair chama signOut direto (deixaria o aparelho no nome de quem saiu)", () => {
    const arquivos = (d: string): string[] => readdirSync(d).flatMap((f) => { const c = path.join(d, f); return statSync(c).isDirectory() ? arquivos(c) : /\.tsx?$/.test(c) ? [c] : []; });
    const diretos = ["components", "app"].flatMap((d) => arquivos(path.join(RAIZ, d))).filter((f) => /import \{[^}]*signOut[^}]*\} from "next-auth\/react"/.test(readFileSync(f, "utf8")));
    expect(diretos.map((f) => path.relative(RAIZ, f))).toEqual([]);
  });
});

describe("o resumo", () => {
  it("até o limite, avulso; acima, resumo; toca só no primeiro", () => {
    const u = (n: number) => Array.from({ length: n }, (_, i) => `/ordens/${i}`);
    expect(LIMITE_AVULSOS).toBe(5);
    expect(JANELA_RESUMO_MS).toBe(600_000);
    expect(decidirEnvio("OS_NOVA", u(4), ["/a"])).toEqual({ modo: "avulso" });
    expect(decidirEnvio("OS_NOVA", u(5), ["/a"])).toEqual({ modo: "resumo", total: 6, silencioso: false });
    expect(decidirEnvio("OS_NOVA", u(6), ["/a"])).toEqual({ modo: "resumo", total: 7, silencioso: true });
    expect(decidirEnvio("OS_NOVA", [], u(50))).toEqual({ modo: "resumo", total: 50, silencioso: false });
    expect(decidirEnvio("TESTE", u(50), ["/a"])).toEqual({ modo: "avulso" });
  });

  it("o chat conta por conversa: 30 mensagens numa conversa não viram resumo", () => {
    expect(contarAvisos("OS_COMENTARIO", Array(30).fill("/conversas?c=1"))).toBe(1);
    expect(decidirEnvio("OS_COMENTARIO", Array(30).fill("/conversas?c=1"), ["/conversas?c=1"])).toEqual({ modo: "avulso" });
  });

  it("o aparelho substitui o anterior e só toca quando não é silencioso", () => {
    const q = { restrito: true };
    const a = msgResumo("OS_CANCELADA", 6, ["OS 1 cancelada", "OS 2 cancelada"], q);
    const b = msgResumo("OS_CANCELADA", 7, ["OS 1 cancelada"], q, true);
    expect(a.tag).toBe(b.tag);
    expect(a.corpo).toBe("OS 1 cancelada · OS 2 cancelada e mais 4");
    const opcoes = (m: unknown) => (lerPush(JSON.stringify(m)) as any).opcoes;
    expect(opcoes(a).renotify).toBe(true);
    expect(opcoes(b).renotify).toBe(false);
  });
});

/** O caminho (sem a busca) abre uma página do app? [id] aceita qualquer trecho */
function paginaExiste(url: string): boolean {
  // /financeiro/medicoes/[id] segue para a fatura (next.config, redirects)
  const partes = url.replace(/^\/financeiro\/medicoes\/(?=.)/, "/financeiro/faturas/").split(/[?#]/)[0].split("/").filter(Boolean);
  const abre = (dir: string, i: number): boolean => {
    if (!existsSync(dir)) return false;
    const pastas = readdirSync(dir).filter((f) => statSync(path.join(dir, f)).isDirectory());
    if (i === partes.length && existsSync(path.join(dir, "page.tsx"))) return true;
    return pastas.some((p) => (/^\(.*\)$/.test(p) ? abre(path.join(dir, p), i) : i < partes.length && (p === partes[i] || /^\[.*\]$/.test(p)) && abre(path.join(dir, p), i + 1)));
  };
  return abre(path.join(RAIZ, "app"), 0);
}

describe("o toque abre uma tela que existe", () => {
  it("o resumo de cada tipo, no escritório e no app do colaborador", () => {
    for (const t of TIPOS_PUSH) for (const restrito of [true, false]) expect([t.id, restrito, paginaExiste(urlDoResumo(t.id, { restrito }))]).toEqual([t.id, restrito, true]);
  });

  it("cada aviso do sino e do painel, com um registro e com vários", async () => {
    const { AVISOS_DO_NUMERO } = await import("@/lib/alertas/lidos");
    const { PENDENCIAS } = await import("@/lib/alertas/pendencias");
    const erros: string[] = [];
    for (const n of [1, 3]) {
      // todos os números com n e todos os "registro mais recente" preenchidos
      const dados = Object.fromEntries(Object.entries(AVISOS_DO_NUMERO).flatMap(([campo, id]) => [[campo, n], ...(id ? [[id, "abc123"]] : [])]));
      for (const [id, def] of Object.entries(PENDENCIAS) as [string, { href: (d: any) => string }][]) if (!paginaExiste(def.href(dados))) erros.push(`${id} (${n}): ${def.href(dados)}`);
    }
    const sino = readFileSync(path.join(RAIZ, "components/layout/header.tsx"), "utf8") + readFileSync(path.join(RAIZ, "lib/alertas/destinos-sino.ts"), "utf8");
    const semComentario = sino.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/ .*$/gm, "");
    const escritos = [...semComentario.matchAll(/["`](\/(?!api\/)[a-z][^"`\s]*)["`]/g)].map((m) => m[1].replace(/\$\{[^}]*\}/g, "x")).filter((u) => !/\.(png|svg|ico)/.test(u));
    expect(escritos.length).toBeGreaterThan(10);
    expect([...erros, ...escritos.filter((u) => !paginaExiste(u))]).toEqual([]);
  });

  it("cada caminho escrito nos eventos de push", () => {
    const fonte = readFileSync(path.join(RAIZ, "lib/push/eventos.ts"), "utf8") + readFileSync(path.join(RAIZ, "lib/push/tipos.ts"), "utf8");
    const urls = [...fonte.matchAll(/["`](\/(?!api\/)[a-z][^"`\s]*)["`]/g)].map((m) => m[1].replace(/\$\{[^}]*\}/g, "x")).filter((u) => !/\.(png|svg|ico)/.test(u));
    expect(urls.length).toBeGreaterThan(5);
    expect(urls.filter((u) => !paginaExiste(u))).toEqual([]);
  });
});

describe("o sino zera ao ler e volta a contar o que chega", () => {
  it("leu 3, resolveu os 3, chegaram 2: conta 2 (antes, 2 < 3 parecia lido)", () => {
    const hoje = "2026-12-22", campo = "pmocsVencendo" as const;
    let lidos: LidosDoSino = { [campo]: { assinatura: "3:", dia: hoje } };
    expect(estaLido(lidos, { [campo]: 1 }, campo, hoje)).toBe(true); // resolver parte não desfaz o lido
    lidos = acompanharQueda(lidos, { [campo]: 0 }, hoje)!;
    expect(estaLido(lidos, { [campo]: 2 }, campo, hoje)).toBe(false);
    expect(acompanharQueda({ [campo]: { assinatura: "2:", dia: hoje } }, { [campo]: 2 }, hoje)).toBeNull(); // nada mudou: não grava
  });
});
