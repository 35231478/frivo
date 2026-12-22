/**
 * PC2-18: as notas fiscais no portal (Faturas), num PostgreSQL real (schema descartável). O cliente vê a NFS-e de
 * produção autorizada (e a cancelada depois, com o selo), com PDF e XML; não vê a de homologação, a que ainda está na
 * prefeitura, a de outro cliente nem a de outra empresa (a rota responde 404 sem dizer qual). O Usuário de local não
 * tem o financeiro: a rota recusa. O arquivo vem do PlugNotas pelo servidor (aqui, um falso).
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-notas-fiscais-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_notas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const est = vi.hoisted(() => ({ portal: null as any, falhar: false, chamadas: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => est.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => est.portal),
}));
vi.mock("@/lib/nfse/plugnotas", async (orig) => {
  const real = await orig<typeof import("@/lib/nfse/plugnotas")>();
  return {
    ...real,
    baixarNfse: vi.fn(async (ambiente: string, tipo: "pdf" | "xml", id: string) => {
      est.chamadas.push(`${ambiente}:${tipo}:${id}`);
      if (est.falhar) throw new real.ErroPlugNotas("PlugNotas fora do ar (token=segredo)", 503);
      return { bytes: new TextEncoder().encode(tipo === "pdf" ? "%PDF-1.4" : "<xml/>"), contentType: tipo === "pdf" ? "application/pdf" : "application/xml" };
    }),
  };
});
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`NEXT_REDIRECT ${u}`); },
  useRouter: () => ({ replace: () => {}, push: () => {}, refresh: () => {} }),
  usePathname: () => "/portal/financeiro",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TODAS = { verOS: true, abrirChamados: true, verDocumentos: true, verEquipamentos: true, verFinanceiro: true, verBoletos: true, aprovarMedicoes: true, verValores: true, enviarPedidoCompra: true };

describe.skipIf(!URL_PG)("notas fiscais no portal (PostgreSQL real)", () => {
  let prisma: any;

  async function entrar(id: string) {
    const { conferirTokenPortal } = await import("@/lib/sessao-portal");
    const t: any = await conferirTokenPortal({ id } as any, false);
    expect(t, `sessão de ${id}`).toBeTruthy();
    est.portal = { user: {
      id, empresaId: "e1", clienteId: "c1", clienteNome: "Colégio", email: null, name: "Contato",
      permissoes: t.permissoes, trocarSenha: false, papel: t.papel ?? null, locais: t.locais ?? [], localPadrao: t.localPadrao ?? null,
    } };
    return est.portal.user;
  }

  async function baixar(id: string, tipo?: string) {
    const { GET } = await import("@/app/api/portal/notas-fiscais/[id]/arquivo/route");
    const url = `http://localhost/api/portal/notas-fiscais/${id}/arquivo${tipo ? `?tipo=${tipo}` : ""}`;
    return GET(new Request(url), { params: Promise.resolve({ id }) });
  }

  async function faturas() {
    const { default: P } = await import("@/app/(portal)/portal/(protegido)/financeiro/page");
    return renderToStaticMarkup(await P() as any);
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Colégio Horizonte (fictício)", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Outro cliente (fictício)", cpfCnpj: "11444777000161", portalAtivo: true },
      { id: "c3", empresaId: "e2", nome: "Cliente da outra empresa (fictício)", cpfCnpj: "11444777000161", portalAtivo: true },
    ] });
    await prisma.unidade.create({ data: { id: "uS", empresaId: "e1", clienteId: "c1", nome: "Unidade Sul" } });
    await prisma.contatoCliente.createMany({ data: [
      { id: "ctCarlos", empresaId: "e1", clienteId: "c1", nome: "Carlos", email: "carlos@x.test", senha: "$2a$04$hash", permissoes: TODAS, papelPortal: "ADMINISTRADOR" },
      { id: "ctRui", empresaId: "e1", clienteId: "c1", nome: "Rui", email: "rui@x.test", senha: "$2a$04$hash", permissoes: TODAS, papelPortal: "LOCAL" },
      { id: "ctPaula", empresaId: "e1", clienteId: "c1", nome: "Paula", email: "paula@x.test", senha: "$2a$04$hash", permissoes: { ...TODAS, verValores: false } },
    ] });
    await prisma.contatoClienteLocal.create({ data: { empresaId: "e1", contatoId: "ctRui", unidadeId: "uS", padrao: true } });
    await prisma.medicao.create({ data: { id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-21", tokenPublico: "tok-m1", status: "NF_EMITIDA" } });

    const base = { origem: "MEDICAO", grupo: "g", discriminacao: "Manutenção", tomadorCpfCnpj: "11222333000181", tomadorNome: "Colégio" };
    await prisma.notaFiscal.createMany({ data: [
      { id: "nOk", empresaId: "e1", clienteId: "c1", medicaoId: "m1", ambiente: "PRODUCAO", status: "CONCLUIDO", numero: "101", plugnotasId: "pn-ok", valorServicos: 1500, autorizadaEm: new Date("2026-12-10T12:00:00Z"), ...base },
      { id: "nCanc", empresaId: "e1", clienteId: "c1", ambiente: "PRODUCAO", status: "CANCELADO", numero: "99", plugnotasId: "pn-canc", valorServicos: 800, autorizadaEm: new Date("2026-11-05T12:00:00Z"), ...base },
      { id: "nHomolog", empresaId: "e1", clienteId: "c1", ambiente: "HOMOLOGACAO", status: "CONCLUIDO", numero: "HOMOLOG-7", plugnotasId: "pn-h", valorServicos: 10, autorizadaEm: new Date(), ...base },
      { id: "nProc", empresaId: "e1", clienteId: "c1", ambiente: "PRODUCAO", status: "PROCESSANDO", numero: "PROC-8", plugnotasId: "pn-p", valorServicos: 20, ...base },
      { id: "nOutroCli", empresaId: "e1", clienteId: "c2", ambiente: "PRODUCAO", status: "CONCLUIDO", numero: "OUTROCLI-5", plugnotasId: "pn-c2", valorServicos: 30, autorizadaEm: new Date(), ...base },
      { id: "nOutraEmp", empresaId: "e2", clienteId: "c3", ambiente: "PRODUCAO", status: "CONCLUIDO", numero: "OUTRAEMP-6", plugnotasId: "pn-e2", valorServicos: 40, autorizadaEm: new Date(), ...base },
    ] });
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => { est.falhar = false; est.chamadas = []; });

  it("a lista traz só as notas de produção autorizadas (ou canceladas) do cliente, a mais recente primeiro", async () => {
    const { notasDoCliente } = await import("@/lib/portal/notas-portal-server");
    const notas = await notasDoCliente("e1", "c1");
    expect(notas.map((n: any) => n.id)).toEqual(["nOk", "nCanc"]);
    expect(notas[0].medicao).toEqual({ numero: "MED-21" });
  });

  it("Faturas mostra a seção com PDF e XML, a fatura de origem e o selo da cancelada; nada de outro cliente, homologação ou em processamento", async () => {
    await entrar("ctCarlos");
    const html = await faturas();
    expect(html).toContain("data-notas-portal");
    expect(html).toContain("NFS-e 101");
    expect(html).toContain("Fatura 21");
    expect(html).toContain("NFS-e 99");
    expect(html).toContain("Cancelada");
    expect(html).toContain("/api/portal/notas-fiscais/nOk/arquivo?tipo=pdf");
    expect(html).toContain("/api/portal/notas-fiscais/nOk/arquivo?tipo=xml");
    expect(html).toMatch(/1\.500,00/);
    for (const fora of ["HOMOLOG-7", "PROC-8", "OUTROCLI-5", "OUTRAEMP-6"]) expect(html).not.toContain(fora);
  });

  it("sem ver valores, a nota aparece sem o valor", async () => {
    await entrar("ctPaula");
    const html = await faturas();
    expect(html).toContain("NFS-e 101");
    expect(html).not.toContain("data-nota-valor");
  });

  it("o Administrador baixa o PDF (na tela) e o XML (arquivo) da nota dele", async () => {
    await entrar("ctCarlos");
    const pdf = await baixar("nOk", "pdf");
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(pdf.headers.get("content-disposition")).toBe('inline; filename="nfse-101.pdf"');
    expect(pdf.headers.get("cache-control")).toBe("private, no-store");
    expect(await pdf.text()).toBe("%PDF-1.4");

    const xml = await baixar("nOk", "xml");
    expect(xml.status).toBe(200);
    expect(xml.headers.get("content-disposition")).toBe('attachment; filename="nfse-101.xml"');
    expect(await xml.text()).toBe("<xml/>");

    const semTipo = await baixar("nCanc");
    expect(semTipo.headers.get("content-type")).toBe("application/pdf");
    expect(est.chamadas).toEqual(["PRODUCAO:pdf:pn-ok", "PRODUCAO:xml:pn-ok", "PRODUCAO:pdf:pn-canc"]);
  });

  it.each(["nHomolog", "nProc", "nOutroCli", "nOutraEmp", "nao-existe"])("a nota %s é 404 e nem chega ao PlugNotas", async (id) => {
    await entrar("ctCarlos");
    const r = await baixar(id, "pdf");
    expect(r.status).toBe(404);
    expect(est.chamadas).toEqual([]);
  });

  it("o Usuário de local não tem o financeiro: a rota recusa e nada é baixado", async () => {
    const u = await entrar("ctRui");
    expect(u.permissoes.verFinanceiro).toBeFalsy();
    const r = await baixar("nOk", "pdf");
    expect(r.status).toBe(403);
    expect(est.chamadas).toEqual([]);
  });

  it("sem sessão é 401; senha provisória é 403", async () => {
    est.portal = null;
    expect((await baixar("nOk")).status).toBe(401);
    await entrar("ctCarlos");
    est.portal.user.trocarSenha = true;
    expect((await baixar("nOk")).status).toBe(403);
  });

  it("o PlugNotas fora do ar vira 502 com uma mensagem sem segredo", async () => {
    await entrar("ctCarlos");
    est.falhar = true;
    const r = await baixar("nOk", "pdf");
    expect(r.status).toBe(502);
    const corpo = await r.json();
    expect(corpo.erro).toBe("Não foi possível carregar o arquivo da nota agora. Tente de novo em instantes.");
    expect(JSON.stringify(corpo)).not.toContain("segredo");
  });
});
