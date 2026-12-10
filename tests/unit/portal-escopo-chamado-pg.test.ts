/**
 * PC-03 (portal do cliente): quem só abre chamados acompanha só o que ELE abriu, em todo lugar que mostra um chamado ou
 * uma OS, num PostgreSQL real (schema descartável):
 *  - a página do chamado (/portal/chamados/[id]): o do outro contato do mesmo cliente é 404; o próprio abre;
 *  - a foto do chamado (/api/portal/chamados/[id]/fotos/[anexoId]): a mesma regra, 404 fora do escopo;
 *  - as confirmações de serviço pendentes (Início, novo chamado e a trava do "confirmar antes de abrir"): só as do que
 *    ele abriu. Quem tem "Ver OS" continua vendo e confirmando tudo do cliente.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-escopo-chamado-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_escopo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
// notFound() do Next vira um erro com nome: o teste confere o 404 da página por ele
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (fn: () => void) => { void fn; } }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));

vi.setConfig({ testTimeout: 60_000 });

const SO_ABRE = { abrirChamados: true };
const VE_TUDO = { verOS: true, abrirChamados: true };
const entrar = (id: string, permissoes: Record<string, boolean>) => {
  sessao.portal = { user: { id, empresaId: "e1", clienteId: "c1", clienteNome: "Clínica", email: null, permissoes } };
};
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe.skipIf(!URL_PG)("PC-03: o escopo do contato no chamado do portal (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11222333000262" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctPaula", empresaId: "e1", clienteId: "c1", nome: "Paula" },
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui" },
      { id: "ctGestor", empresaId: "e1", clienteId: "c1", nome: "Gestora" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Recepção" } });

    const criada = new Date(Date.now() - 3 * 864e5);
    const os = (id: string, numero: string, extra: Record<string, unknown>) => prisma.ordemServico.create({ data: {
      id, numero, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", unidadeId: "un1", prioridade: "NORMAL",
      origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", criadoEm: criada, ...extra,
    } });
    // Um chamado aberto por cada contato, cada um com a foto da abertura
    await os("osPaula", "OS-201", { contatoOrigemId: "ctPaula", descricao: "Split da sala da Paula pingando" });
    await os("osRui", "OS-202", { contatoOrigemId: "ctRui", descricao: "Ar do consultório do Rui parado" });
    await prisma.osAnexo.createMany({ data: [
      { id: "fotoPaula", ordemServicoId: "osPaula", nome: "paula.png", tipo: "image/png", tamanho: 70, conteudo: PNG, criadoEm: criada },
      { id: "fotoRui", ordemServicoId: "osRui", nome: "rui.png", tipo: "image/png", tamanho: 70, conteudo: PNG, criadoEm: criada },
    ] });
    // Um serviço concluído de cada um, à espera da confirmação
    await os("osPaulaFeita", "OS-203", { contatoOrigemId: "ctPaula", status: "CONCLUIDA", dataConclusao: new Date(), descricao: "Limpeza da sala da Paula" });
    await os("osRuiFeita", "OS-204", { contatoOrigemId: "ctRui", status: "CONCLUIDA", dataConclusao: new Date(), descricao: "Limpeza do consultório do Rui" });
    await prisma.osAceite.createMany({ data: [
      { empresaId: "e1", ordemServicoId: "osPaulaFeita", token: "tok-paula" },
      { empresaId: "e1", ordemServicoId: "osRuiFeita", token: "tok-rui" },
    ] });
    // Da outra empresa (nunca abre)
    await prisma.ordemServico.create({ data: {
      id: "osE2", numero: "OS-900", empresaId: "e2", clienteId: "c2", criadoPorId: "u2", descricao: "Da outra empresa", prioridade: "NORMAL", origem: "PORTAL_CLIENTE",
    } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const detalhe = async (id: string) => {
    const { default: Detalhe } = await import("@/app/(portal)/portal/(protegido)/chamados/[id]/page");
    return renderToStaticMarkup(await Detalhe({ params: Promise.resolve({ id }) }) as any);
  };
  const foto = async (osId: string, anexoId: string) => {
    const { GET } = await import("@/app/api/portal/chamados/[id]/fotos/[anexoId]/route");
    const res = await GET(new NextRequest(`http://localhost/api/portal/chamados/${osId}/fotos/${anexoId}`), { params: Promise.resolve({ id: osId, anexoId }) });
    return res.status;
  };

  it("página do chamado: quem só abre chamados abre o próprio e recebe 404 no do outro contato", async () => {
    entrar("ctPaula", SO_ABRE);
    expect(await detalhe("osPaula")).toContain("Split da sala da Paula pingando");
    await expect(detalhe("osRui")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(detalhe("osE2")).rejects.toThrow("NEXT_NOT_FOUND");

    entrar("ctRui", SO_ABRE);
    expect(await detalhe("osRui")).toContain("Ar do consultório do Rui parado");
    await expect(detalhe("osPaula")).rejects.toThrow("NEXT_NOT_FOUND");

    // Com "Ver OS", todos os chamados do cliente (e nada da outra empresa)
    entrar("ctGestor", VE_TUDO);
    expect(await detalhe("osPaula")).toContain("Split da sala da Paula pingando");
    expect(await detalhe("osRui")).toContain("Ar do consultório do Rui parado");
    await expect(detalhe("osE2")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("foto do chamado: 200 no próprio, 404 no do outro contato (mesmo com os ids certos)", async () => {
    entrar("ctPaula", SO_ABRE);
    expect(await foto("osPaula", "fotoPaula")).toBe(200);
    expect(await foto("osRui", "fotoRui")).toBe(404);
    // a foto do outro pendurada no chamado próprio também não sai
    expect(await foto("osPaula", "fotoRui")).toBe(404);

    entrar("ctGestor", VE_TUDO);
    expect(await foto("osPaula", "fotoPaula")).toBe(200);
    expect(await foto("osRui", "fotoRui")).toBe(200);
  });

  it("confirmações pendentes: no Início e no novo chamado, só as do que o contato abriu; com 'Ver OS', todas", async () => {
    const { default: Inicio } = await import("@/app/(portal)/portal/(protegido)/dashboard/page");
    const { default: Novo } = await import("@/app/(portal)/portal/(protegido)/chamados/novo/page");
    // As pendências que a tela do novo chamado recebe (o componente de aviso, pelas props)
    const pendenciasDoNovo = async () => {
      const achar = (n: any): any => {
        if (!n || typeof n !== "object") return null;
        if (n.props && Array.isArray(n.props.pendencias)) return n.props.pendencias;
        for (const f of [n.props?.children].flat()) { const r = achar(f); if (r) return r; }
        return null;
      };
      return (achar(await Novo({ searchParams: Promise.resolve({}) })) as { token: string }[]).map((p) => p.token).sort();
    };

    entrar("ctPaula", SO_ABRE);
    const inicio = renderToStaticMarkup(await Inicio({}));
    expect(inicio).toContain("tok-paula");
    expect(inicio).not.toContain("tok-rui");
    expect(inicio).not.toContain("OS-204");
    expect(await pendenciasDoNovo()).toEqual(["tok-paula"]);

    entrar("ctGestor", VE_TUDO);
    const todas = renderToStaticMarkup(await Inicio({}));
    expect(todas).toContain("tok-paula");
    expect(todas).toContain("tok-rui");
    expect(await pendenciasDoNovo()).toEqual(["tok-paula", "tok-rui"]);
  });

  it("'confirmar antes de abrir chamado': a trava conta só o que o contato pode confirmar", async () => {
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", portalAceiteObrigatorio: true }, update: { portalAceiteObrigatorio: true } });
    const { POST } = await import("@/app/api/portal/chamados/route");
    const abrir = async () => (await POST(new NextRequest("http://localhost/api/portal/chamados", {
      method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.7" },
      body: JSON.stringify({ unidadeId: "un1", descricao: "Ar não liga de jeito nenhum", urgencia: "NORMAL" }),
    }))).status;

    // O Rui tem o serviço dele por confirmar: travado
    entrar("ctRui", SO_ABRE);
    expect(await abrir()).toBe(409);
    // Confirmado o dele, abre, mesmo com o serviço da Paula ainda pendente (que ele nem vê)
    await prisma.osAceite.update({ where: { ordemServicoId: "osRuiFeita" }, data: { situacao: "CONFIRMADO" } });
    expect(await abrir()).toBeLessThan(300);

    // Quem vê todas as OS continua cobrado pelo que está pendente no cliente (o da Paula)
    entrar("ctGestor", VE_TUDO);
    expect(await abrir()).toBe(409);
  });
});
