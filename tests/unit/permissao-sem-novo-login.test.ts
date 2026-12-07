/**
 * Varredura (configurações + permissões): "permissão nova só vale depois de sair e entrar".
 *
 * Papel e permissões já eram os do cadastro de agora nas páginas e APIs (lib/sessao-ativa). O que ainda prendia a
 * pessoa ao acesso do login era o PORTÃO do middleware, que só lê o cookie:
 *  1. no Safari (WebKit, o do iPhone), /sem-permissao buscava /api/auth/session e logo navegava de volta — a navegação
 *     saía com o cookie velho e era barrada de novo: "Sem permissão" mesmo com o acesso concedido (3 de 3 no WebKit);
 *  2. no app do técnico nada regravava o cookie: quem ganhou acesso ao escritório (deixou de ser técnico puro) era
 *     levado de volta ao app em todo endereço do escritório, até sair e entrar.
 * Agora: /api/acesso/renovar regrava o cookie e volta ao endereço NA MESMA resposta (o navegador grava o cookie antes
 * de seguir o redirecionamento); o portão manda o endereço pedido (`de`) também para o app, e a página do app volta no
 * servidor; os redirecionamentos do portão não ficam guardados; o app monta o SincronizarAcesso, como o painel.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { encode } from "next-auth/jwt";
import { NextRequest } from "next/server";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { COOKIE_RENOVOU, destinoAposRenovar, renovarDoApp, rotaRenovarAcesso } from "@/lib/acesso/renovar";
import { destinoModoTecnico, destinoModoTecnicoComRetorno } from "@/lib/tecnico/modo";

const SEGREDO = "segredo-de-teste-permissao-sem-novo-login-0123456789";
process.env.AUTH_SECRET = SEGREDO;
process.env.AUTH_URL = "http://localhost/api/auth";
const COOKIE = "authjs.session-token";

const copia = (p: Permissoes) => JSON.parse(JSON.stringify(p)) as Permissoes;
const comClientes = () => { const p = copia(PRESETS.TECNICO); p.clientes = { ...(p.clientes ?? {}), visualizar: true } as never; return p; };
/** Técnico por perfil (gerente com o perfil de Técnico, ligado a um técnico): modo técnico */
const CARLOS_TECNICO = { role: "GERENTE", permissoes: copia(PRESETS.TECNICO), tecnicoId: "t1" };
/** O mesmo, depois de ganhar Clientes: sai do modo técnico */
const CARLOS_ESCRITORIO = { role: "GERENTE", permissoes: comClientes(), tecnicoId: "t1" };
const MARIA_SEM_ORCAMENTOS = { role: "OPERADOR", permissoes: { dashboard: { visualizar: true }, clientes: { visualizar: true } } as Permissoes, tecnicoId: null };
const MARIA_COM_ORCAMENTOS = { ...MARIA_SEM_ORCAMENTOS, permissoes: { ...MARIA_SEM_ORCAMENTOS.permissoes, orcamentos: { visualizar: true } } as Permissoes };

describe("regras puras", () => {
  it("o portão leva ao app com o endereço pedido (só para a área do escritório)", () => {
    expect(destinoModoTecnicoComRetorno("/clientes")).toBe("/tecnico?aviso=restrito&de=%2Fclientes");
    expect(destinoModoTecnicoComRetorno("/clientes/c1", "?aba=os")).toBe("/tecnico?aviso=restrito&de=%2Fclientes%2Fc1%3Faba%3Dos");
    // o resto do comportamento não muda
    expect(destinoModoTecnicoComRetorno("/")).toBe("/tecnico");
    expect(destinoModoTecnicoComRetorno("/ordens/os1/atividades/a9/executar")).toBe("/tecnico?ver=os&a=a9");
    expect(destinoModoTecnicoComRetorno("/tecnico")).toBeNull();
    expect(destinoModoTecnicoComRetorno("/api/ordens/1")).toBeNull();
    expect(destinoModoTecnico("/clientes")).toBe("/tecnico?aviso=restrito");
    // endereço gigante: sem o `de` (o aviso de sempre)
    expect(destinoModoTecnicoComRetorno(`/clientes/${"x".repeat(600)}`)).toBe("/tecnico?aviso=restrito");
  });

  it("depois de renovar: o endereço pedido se o acesso de agora deixa; senão, a recusa SEM o endereço (sem laço)", () => {
    expect(destinoAposRenovar("/clientes", CARLOS_ESCRITORIO)).toBe("/clientes");
    expect(destinoAposRenovar("/clientes", CARLOS_TECNICO)).toBe("/tecnico?aviso=restrito");
    expect(destinoAposRenovar("/orcamentos", MARIA_COM_ORCAMENTOS)).toBe("/orcamentos");
    expect(destinoAposRenovar("/orcamentos", MARIA_SEM_ORCAMENTOS)).toBe("/sem-permissao");
    expect(destinoAposRenovar("/orcamentos?status=APROVADO", MARIA_COM_ORCAMENTOS)).toBe("/orcamentos?status=APROVADO");
    // sem sessão; endereço de fora ou inválido
    expect(destinoAposRenovar("/clientes", null)).toBe("/sessao-encerrada");
    for (const fora of ["https://outro.site", "//outro.site", "/\\outro", "", null, "/sem-permissao"]) expect(destinoAposRenovar(fora, MARIA_COM_ORCAMENTOS)).toBe("/inicio");
    expect(rotaRenovarAcesso("/orcamentos?status=X")).toBe("/api/acesso/renovar?de=%2Forcamentos%3Fstatus%3DX");
  });

  it("o app volta só quem saiu do modo técnico, só para endereço interno e uma vez (a marca da renovação)", () => {
    expect(renovarDoApp("/clientes", CARLOS_ESCRITORIO, false)).toBe("/api/acesso/renovar?de=%2Fclientes");
    expect(renovarDoApp("/clientes", CARLOS_TECNICO, false)).toBeNull();
    expect(renovarDoApp("/clientes", CARLOS_ESCRITORIO, true)).toBeNull();
    expect(renovarDoApp("https://outro.site", CARLOS_ESCRITORIO, false)).toBeNull();
    expect(renovarDoApp(null, CARLOS_ESCRITORIO, false)).toBeNull();
  });
});

/* ───────── o portão (middleware real, token real) ───────── */
async function cookieDe(u: { role: string; permissoes: Permissoes; tecnicoId: string | null }) {
  const token = await encode({ salt: COOKIE, secret: SEGREDO, token: { id: "u1", empresaId: "e1", lembrar: true, loginEm: Date.now(), ...u } });
  return `${COOKIE}=${token}`;
}
async function portao(caminho: string, cookie?: string) {
  const { default: middleware } = await import("@/middleware");
  return (await (middleware as any)(new NextRequest(`http://localhost${caminho}`, { headers: cookie ? { cookie } : {} }), {})) as Response;
}

describe("o portão do middleware", () => {
  it("técnico (cookie do login) pedindo o escritório: vai ao app com o endereço pedido; o redirecionamento não fica guardado", async () => {
    const r = await portao("/clientes", await cookieDe(CARLOS_TECNICO));
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe("http://localhost/tecnico?aviso=restrito&de=%2Fclientes");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("com o cookie já regravado (acesso ao escritório), passa", async () => {
    const r = await portao("/clientes", await cookieDe(CARLOS_ESCRITORIO));
    expect(r.headers.get("location")).toBeNull();
  });

  it("sem permissão (cookie velho): /sem-permissao com o endereço, sem guardar; sem sessão: o login, sem guardar", async () => {
    const r = await portao("/orcamentos", await cookieDe(MARIA_SEM_ORCAMENTOS));
    expect(r.headers.get("location")).toBe("http://localhost/sem-permissao?de=%2Forcamentos");
    expect(r.headers.get("cache-control")).toBe("no-store");
    const s = await portao("/orcamentos");
    expect(s.headers.get("location")).toBe("http://localhost/login?callbackUrl=%2Forcamentos");
    expect(s.headers.get("cache-control")).toBe("no-store");
    expect((await portao("/orcamentos", await cookieDe(MARIA_COM_ORCAMENTOS))).headers.get("location")).toBeNull();
  });

  it("todo redirecionamento do portão passa pelo que não deixa guardar", () => {
    const fonte = readFileSync("middleware.ts", "utf8");
    expect(fonte).not.toMatch(/NextResponse\.redirect\(new URL|return NextResponse\.redirect\(/);
    expect(fonte).toContain('res.headers.set("Cache-Control", "no-store")');
  });
});

/* ───────── /api/acesso/renovar ───────── */
const sessaoDoAuth = vi.hoisted(() => ({ user: null as unknown, setCookie: [] as string[] }));
vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => (sessaoDoAuth.user ? { user: sessaoDoAuth.user } : null)),
  handlers: {
    GET: vi.fn(async (req: Request) => {
      expect(new URL(req.url).pathname).toBe("/api/auth/session");
      const h = new Headers({ "content-type": "application/json" });
      for (const c of sessaoDoAuth.setCookie) h.append("set-cookie", c);
      return new Response(JSON.stringify(sessaoDoAuth.user ? { user: sessaoDoAuth.user } : null), { status: 200, headers: h });
    }),
  },
}));
afterEach(() => { sessaoDoAuth.user = null; sessaoDoAuth.setCookie = []; });

async function renovar(de: string, cookie = "authjs.session-token=velho") {
  const { GET } = await import("@/app/api/acesso/renovar/route");
  return GET(new NextRequest(`http://localhost/api/acesso/renovar?de=${encodeURIComponent(de)}`, { headers: { cookie } }));
}

describe("/api/acesso/renovar", () => {
  it("regrava o cookie e volta ao endereço NA MESMA resposta (o cookie da sessão não se perde)", async () => {
    sessaoDoAuth.user = CARLOS_ESCRITORIO;
    sessaoDoAuth.setCookie = [`${COOKIE}=novo; Path=/; HttpOnly; SameSite=Lax`];
    const r = await renovar("/clientes");
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe("http://localhost/clientes");
    expect(r.headers.get("cache-control")).toBe("no-store");
    const cookies = r.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith(`${COOKIE}=novo`))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${COOKIE_RENOVOU}=1`) && /Max-Age=20/i.test(c) && /HttpOnly/i.test(c))).toBe(true);
  });

  it("o acesso de agora ainda não deixa: a recusa sem endereço; sem sessão: /sessao-encerrada; de fora: o início", async () => {
    sessaoDoAuth.user = CARLOS_TECNICO;
    expect((await renovar("/clientes")).headers.get("location")).toBe("http://localhost/tecnico?aviso=restrito");
    sessaoDoAuth.user = MARIA_SEM_ORCAMENTOS;
    expect((await renovar("/orcamentos")).headers.get("location")).toBe("http://localhost/sem-permissao");
    sessaoDoAuth.user = null;
    expect((await renovar("/orcamentos")).headers.get("location")).toBe("http://localhost/sessao-encerrada");
    sessaoDoAuth.user = MARIA_COM_ORCAMENTOS;
    expect((await renovar("https://outro.site/x")).headers.get("location")).toBe("http://localhost/inicio");
  });
});

/* ───────── a página do app ───────── */
const cookiesDoPedido = vi.hoisted(() => ({ nomes: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (n: string) => cookiesDoPedido.nomes.includes(n) }) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`redirect ${u}`); }, useRouter: () => ({ refresh: () => {} }), usePathname: () => "/tecnico" }));
vi.mock("@/lib/prisma", () => ({
  prisma: { usuario: { findUnique: async () => ({ avatar: null }) }, tecnico: { findFirst: async () => null }, configuracao: { findUnique: async () => null }, desempenhoParticipante: { count: async () => 0 }, $queryRaw: async () => [] },
}));
afterEach(() => { cookiesDoPedido.nomes = []; });

const nome = (el: ReactElement) => (typeof el.type === "string" ? el.type : (el.type as any).name ?? (el.type as any).displayName);
function achar(no: ReactNode, n: string): ReactElement<any> | null {
  if (Array.isArray(no)) { for (const x of no) { const r = achar(x, n); if (r) return r; } return null; }
  if (!isValidElement(no)) return null;
  const el = no as ReactElement<any>;
  return nome(el) === n ? el : achar(el.props?.children, n);
}
async function abrirApp(user: object, de?: string) {
  sessaoDoAuth.user = { id: "u1", name: "Carlos", email: "c@x.com", empresaId: "e1", empresaNome: "Clima", perfilNome: null, ...user };
  const { default: Pagina } = await import("@/app/tecnico/page");
  return Pagina({ searchParams: Promise.resolve(de ? { de } : {}) });
}

describe("/tecnico: volta ao escritório no servidor e mantém o cookie em dia", () => {
  it("quem já saiu do modo técnico e veio com `de` volta pela renovação (antes do app abrir)", async () => {
    await expect(abrirApp(CARLOS_ESCRITORIO, "/clientes")).rejects.toThrow("redirect /api/acesso/renovar?de=%2Fclientes");
  });

  it("já renovou há pouco (o navegador recusou o cookie novo): abre o app com o aviso, sem laço", async () => {
    cookiesDoPedido.nomes = [COOKIE_RENOVOU];
    const arvore = await abrirApp(CARLOS_ESCRITORIO, "/clientes");
    expect(achar(arvore, "AppTecnico")).toBeTruthy();
  });

  it("técnico de verdade com `de`: o app (o aviso de sempre); o app monta o SincronizarAcesso com o `mudou` da sessão", async () => {
    const arvore = await abrirApp({ ...CARLOS_TECNICO, acessoMudou: true }, "/clientes");
    expect(achar(arvore, "AppTecnico")).toBeTruthy();
    const sinc = achar(arvore, "SincronizarAcesso");
    expect(sinc).toBeTruthy();
    expect(sinc!.props.mudou).toBe(true);
    // técnico com permissão total (papel TECNICO): também
    expect(achar(await abrirApp({ role: "TECNICO", permissoes: permissoesTotais(), tecnicoId: "t1" }), "SincronizarAcesso")).toBeTruthy();
  });
});

describe("as telas usam a renovação (nada de buscar a sessão e logo navegar)", () => {
  it("/sem-permissao (LiberarAcesso) navega pela rota que regrava o cookie", () => {
    const fonte = readFileSync("components/acesso/liberar-acesso.tsx", "utf8");
    expect(fonte).toContain("window.location.replace(rotaRenovarAcesso(destino))");
    expect(fonte).not.toContain('fetch("/api/auth/session"');
  });

  it("o app tira o aviso e o endereço da URL (a volta já foi decidida no servidor)", () => {
    const fonte = readFileSync("components/tecnico/app-tecnico.tsx", "utf8");
    expect(fonte).toContain('url.searchParams.delete("de")');
  });
});
