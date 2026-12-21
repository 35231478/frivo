/**
 * Erro em produção: TypeError: Cannot read properties of null (reading 'user') em /calendario
 * (`session!.user!.empresaId`). Quando o servidor recusa a sessão (usuário inativado, "Sair" em outro lugar, senha
 * trocada), o cookie ainda passa no middleware (ele só lê o JWT), a página roda com `auth()` null e quebra com 500.
 *
 * Agora as páginas do painel pedem a sessão por lib/acesso/exigir-sessao › exigirSessao: sem sessão, vão para o
 * login (via /sessao-encerrada, que apaga o cookie) e voltam ao mesmo endereço depois de entrar.
 *
 * Aqui roda o caminho inteiro como em produção: middleware real, Auth.js real, a página real de /calendario e a
 * rota real de /sessao-encerrada, com um "navegador" que segue os redirecionamentos e guarda os cookies.
 * E uma trava: nenhum arquivo do (dashboard) volta a usar `session!` nem a chamar `auth()` direto.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import type { Banco } from "./helpers/banco-memoria";
import { permissoesTotais } from "@/lib/permissoes";
import { CABECALHO_CAMINHO, caminhoLocal, destinoSemSessao } from "@/lib/acesso/sem-sessao-pagina";

const SEGREDO = "segredo-de-teste-exigir-sessao-com-32-caracteres";
process.env.AUTH_SECRET = SEGREDO;
process.env.AUTH_URL = "https://frivo.exemplo/api/auth";
const BASE = "https://frivo.exemplo";
const COOKIE = "__Secure-authjs.session-token";

const db = vi.hoisted(() => ({ t: {}, escritas: [], seq: 0 }) as unknown as Banco);
vi.mock("@/lib/prisma", async () => {
  const { criarPrisma } = await import("./helpers/banco-memoria");
  return { prisma: criarPrisma(db, { usuario: (r, T) => ({ empresa: T("empresa").find((e) => e.id === r.empresaId) }) }) };
});

// Os cabeçalhos da requisição que a PÁGINA vê (o que o Next entrega depois do middleware): o teste monta a cada passo
const pedidoDaPagina = vi.hoisted(() => ({ cabecalhos: new Headers() }));
vi.mock("next/headers", async (orig) => ({
  ...(await orig<typeof import("next/headers")>()),
  headers: async () => pedidoDaPagina.cabecalhos,
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => {}, delete: () => {} }),
}));

let middleware: (req: NextRequest, ev: unknown) => Promise<Response>;
let sessaoEncerrada: typeof import("@/app/sessao-encerrada/route").GET;
let CalendarioPage: (p: { searchParams: Promise<Record<string, string | undefined>> }) => Promise<unknown>;
beforeAll(async () => {
  middleware = (await import("@/middleware")).default as never;
  sessaoEncerrada = (await import("@/app/sessao-encerrada/route")).GET;
  CalendarioPage = (await import("@/app/(dashboard)/calendario/page")).default as never;
}, 60_000);

beforeEach(() => {
  db.t = {
    empresa: [{ id: "e1", ativo: true, configuracao: {} }],
    usuario: [{ id: "uA", empresaId: "e1", nome: "Zé", email: "ze@x.com", ativo: true, role: "ADMIN", sessaoAtiva: "nonce-1" }],
  };
});

async function cookieDoLogin() {
  const token = await encode({
    salt: COOKIE, secret: SEGREDO,
    token: { sub: "uA", id: "uA", name: "Zé", email: "ze@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null, sa: "nonce-1", lembrar: true, loginEm: Date.now() },
  });
  return new Map([[COOKIE, token]]);
}

/** O destino de um redirect() do Next (o erro NEXT_REDIRECT leva a URL no digest) */
function destinoDoRedirect(e: unknown): string | null {
  const digest = (e as { digest?: unknown })?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT") ? digest.split(";")[2] : null;
}

/** O que o Next entrega à página: os cabeçalhos do pedido com os que o middleware mandou trocar */
function cabecalhosDepoisDoMiddleware(pedido: NextRequest, res: Response): Headers {
  const h = new Headers(pedido.headers);
  for (const nome of (res.headers.get("x-middleware-override-headers") ?? "").split(",").filter(Boolean)) {
    const valor = res.headers.get(`x-middleware-request-${nome}`);
    if (valor === null) h.delete(nome); else h.set(nome, valor);
  }
  return h;
}

/** Abre um endereço e segue os redirecionamentos como o navegador (no máximo 10) */
async function abrir(jar: Map<string, string>, caminho: string) {
  let url = new URL(caminho, BASE);
  const passos: string[] = [];
  for (let i = 0; i < 10; i++) {
    passos.push(url.pathname + url.search);
    const pedido = new NextRequest(url, { headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
    let res = await middleware(pedido, {});
    let destino = res.headers.get("location");
    if (!destino && url.pathname === "/sessao-encerrada") {
      res = await sessaoEncerrada(pedido);
      destino = res.headers.get("location");
    } else if (!destino && url.pathname === "/calendario") {
      pedidoDaPagina.cabecalhos = cabecalhosDepoisDoMiddleware(pedido, res);
      try {
        await CalendarioPage({ searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) });
      } catch (e) {
        destino = destinoDoRedirect(e);
        if (!destino) throw e; // o erro 500 de antes: TypeError (reading 'user')
      }
    }
    for (const linha of res.headers.getSetCookie()) {
      const [par, ...attrs] = linha.split(";").map((x) => x.trim());
      const nome = par.slice(0, par.indexOf("="));
      if (attrs.some((a) => a.toLowerCase() === "max-age=0")) jar.delete(nome); else jar.set(nome, par.slice(par.indexOf("=") + 1));
    }
    if (!destino) return { passos, final: url.pathname + url.search };
    url = new URL(destino, BASE);
  }
  throw new Error(`loop de redirecionamento: ${passos.join(" → ")}`);
}

describe("sessão nula numa página do painel: o login, não o erro 500", () => {
  it("/calendario com o usuário inativado depois do login: vai para o login e volta ao mesmo endereço depois", async () => {
    const jar = await cookieDoLogin();
    (db.t as any).usuario[0].ativo = false; // o servidor recusa a sessão; o cookie ainda parece válido ao middleware

    const r = await abrir(jar, "/calendario?mes=12&ano=2026");

    expect(r.passos).toEqual([
      "/calendario?mes=12&ano=2026",
      "/sessao-encerrada?callbackUrl=%2Fcalendario%3Fmes%3D12%26ano%3D2026",
      "/login?sessao=encerrada&callbackUrl=%2Fcalendario%3Fmes%3D12%26ano%3D2026",
    ]);
    // O login aparece (o middleware não devolve para /inicio) e o cookie recusado foi apagado
    expect(new URL(r.final, BASE).pathname).toBe("/login");
    expect(jar.has(COOKIE)).toBe(false);
  });

  it("sem o endereço (fora de uma requisição do middleware): só o login, sem callbackUrl", async () => {
    const { exigirSessao } = await import("@/lib/acesso/exigir-sessao");
    pedidoDaPagina.cabecalhos = new Headers();
    const erro = await exigirSessao().then(() => null, (e) => e);
    expect(destinoDoRedirect(erro)).toBe("/sessao-encerrada");
  });

  it("com sessão: devolve a sessão (empresa e permissões como sempre), sem redirecionar", async () => {
    const { exigirSessao } = await import("@/lib/acesso/exigir-sessao");
    const jar = await cookieDoLogin();
    pedidoDaPagina.cabecalhos = new Headers({ cookie: `${COOKIE}=${jar.get(COOKIE)}` });
    const s = await exigirSessao();
    expect(s.user.empresaId).toBe("e1");
    expect(s.user.role).toBe("ADMIN");
  });
});

describe("o endereço de volta", () => {
  it("o middleware grava o endereço pedido na requisição e troca o que o navegador mandar com esse nome", async () => {
    const pedido = new NextRequest(`${BASE}/privacidade?x=1`, { headers: { [CABECALHO_CAMINHO]: "//evil.exemplo" } });
    const res = await middleware(pedido, {});
    expect(cabecalhosDepoisDoMiddleware(pedido, res).get(CABECALHO_CAMINHO)).toBe("/privacidade?x=1");
    // vai só para a página: não volta ao navegador como cabeçalho da resposta
    expect(res.headers.get(CABECALHO_CAMINHO)).toBeNull();
  });

  it("só caminho local: outro site, // e /\\ não viram destino", () => {
    expect(caminhoLocal("/ordens/abc?aba=1")).toBe("/ordens/abc?aba=1");
    for (const ruim of ["https://evil.exemplo", "//evil.exemplo", "/\\evil.exemplo", "javascript:alert(1)", "", null, "/a b", "/a\nb", `/${"a".repeat(2100)}`]) {
      expect(caminhoLocal(ruim), String(ruim)).toBeNull();
    }
    expect(destinoSemSessao("//evil.exemplo")).toBe("/sessao-encerrada");
    expect(destinoSemSessao("/calendario")).toBe("/sessao-encerrada?callbackUrl=%2Fcalendario");
  });

  it("/sessao-encerrada leva o callbackUrl local para o login e descarta o de outro site", async () => {
    const ok = await sessaoEncerrada(new NextRequest(`${BASE}/sessao-encerrada?callbackUrl=%2Fordens%2Fx`));
    expect(new URL(ok.headers.get("location")!).search).toBe("?sessao=encerrada&callbackUrl=%2Fordens%2Fx");
    const fora = await sessaoEncerrada(new NextRequest(`${BASE}/sessao-encerrada?callbackUrl=https%3A%2F%2Fevil.exemplo`));
    expect(new URL(fora.headers.get("location")!).search).toBe("?sessao=encerrada");
  });
});

/** Todos os .ts/.tsx de uma pasta */
function arquivos(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const p = join(pasta, nome);
    return statSync(p).isDirectory() ? arquivos(p) : /\.tsx?$/.test(nome) ? [p] : [];
  });
}

describe("trava: as páginas do painel pedem a sessão por exigirSessao", () => {
  const painel = arquivos(join(process.cwd(), "app/(dashboard)"));
  const rel = (p: string) => p.slice(process.cwd().length + 1);

  it("nenhum arquivo do (dashboard) usa `session!` (a sessão nula virava erro 500)", () => {
    const comExclamacao = painel.filter((p) => /\bsession!/.test(readFileSync(p, "utf8"))).map(rel);
    expect(comExclamacao).toEqual([]);
  });

  it("nenhum arquivo do (dashboard) chama auth() direto: usa exigirSessao (ou exigirModuloNaPagina, que usa)", () => {
    const comAuth = painel.filter((p) => /\bauth\(\)/.test(readFileSync(p, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ""))).map(rel);
    expect(comAuth).toEqual([]);
  });

  it("rota de API não usa exigirSessao: responde 401, não redirect", () => {
    const apis = arquivos(join(process.cwd(), "app/api")).filter((p) => readFileSync(p, "utf8").includes("exigir-sessao")).map(rel);
    expect(apis).toEqual([]);
  });
});
