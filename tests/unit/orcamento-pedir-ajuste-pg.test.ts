/**
 * PC2-13: "Pedir ajuste" no orçamento, rota real com o Prisma real num PostgreSQL real (schema descartável):
 *  - o cliente pede ajuste no link (o mesmo que o portal abre) com o nome e o comentário: o orçamento volta para rascunho
 *    (o ciclo recomeça como no "Reabrir"), a linha do tempo guarda o pedido com o IP e o responsável recebe o e-mail
 *    com o comentário (escapado);
 *  - validações e as mesmas regras da recusa (só enviado e na validade, 404, 410, um pedido por envio);
 *  - a ficha do escritório mostra o pedido em aberto; reenviado, o pedido sai; a página pública diz "Ajuste pedido";
 *  - multiempresa: o evento e o aviso ficam na empresa do orçamento.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/orcamento-pedir-ajuste-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { permissoesTotais } from "@/lib/permissoes";
import { hojeDiaCivil } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_ajuste_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const resend = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { resend.enviados.push(m); return { data: { id: "x" } }; } }; } }));
const push = vi.hoisted(() => ({ agendados: [] as (() => Promise<unknown>)[] }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: (f: () => Promise<unknown>) => { push.agendados.push(f); } }));
const cabecalhos = vi.hoisted(() => ({ atual: {} as Record<string, string> }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(cabecalhos.atual), cookies: async () => new Map() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => "/orcamentos", useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
}));

const logar = () => { sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@ct.com.br", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } }; };
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ");

async function chamar(rota: string, metodo: string, corpo: unknown, params: Record<string, string>, cab: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost:3000/api/x", { method: metodo, headers: { "Content-Type": "application/json", ...cab }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const pedirAjuste = (token: string, corpo: Record<string, unknown> = {}) =>
  chamar("publico/orcamentos/[token]/ajuste", "POST", { nome: "Juliana Ramos", comentario: "Trocar o filtro G4 pelo F7 e dividir em 3 vezes", ...corpo }, { token }, { "x-forwarded-for": "189.1.2.3" });

const AMANHA = hojeDiaCivil(new Date(), 1);
const ONTEM = hojeDiaCivil(new Date(), -1);

describe.skipIf(!URL_PG)("PC2-13: pedir ajuste no orçamento (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;

  beforeAll(async () => {
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.NEXTAUTH_URL = "https://app.frivo.com.br";
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Refrigeração Ltda", nomeFantasia: "Clima Total", cnpj: "12345678000190", email: "contato@ct.com.br" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.perfilAcesso.create({ data: { id: "pf1", empresaId: "e1", nome: "Comercial", permissoes: { orcamentos: { visualizar: true } } } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@ct.com.br", senha: "x", perfilAcessoId: "pf1" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital Santa Clara S/A", nomeFantasia: "Hospital Santa Clara", cpfCnpj: "22101333000111" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33444555000100" },
    ] });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "orcamentos@ct.com.br", nomeRemetente: "Clima Total" } });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { resend.enviados = []; push.agendados = []; sessao.atual = null; cabecalhos.atual = {}; });

  const criar = (extra: Record<string, unknown> = {}) => {
    n += 1;
    const e2 = extra.empresaId === "e2";
    return prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-2026-${String(n).padStart(4, "0")}`, nome: `Orçamento ${n}`, clienteId: e2 ? "c9" : "c1", criadoPorId: e2 ? "u2" : "u1",
      tokenPublico: `tok-ajuste-${n}`, status: "ENVIADO", enviadoEm: new Date("2026-10-01T12:00:00Z"), visualizadoEm: new Date("2026-10-02T12:00:00Z"), visualizacoes: 3,
      validadeEm: AMANHA, totalServicos: 1000, totalGeral: 1000, ...extra,
    } });
  };
  const eventos = (orcamentoId: string) => prisma.orcamentoEvento.findMany({ where: { orcamentoId }, orderBy: { criadoEm: "asc" } });

  it("volta para rascunho (o ciclo recomeça), grava o pedido com o IP e avisa o responsável com o comentário", async () => {
    const o = await criar();
    const r = await pedirAjuste(o.tokenPublico, { nome: " Juliana Ramos ", comentario: " Trocar o filtro <b>G4</b> pelo F7 " });
    expect(r).toMatchObject({ status: 200, json: { ok: true, status: "RASCUNHO" } });
    expect(await prisma.orcamento.findUnique({ where: { id: o.id } })).toMatchObject({ status: "RASCUNHO", enviadoEm: null, visualizadoEm: null, visualizacoes: 0, recusadoEm: null, assinadoEm: null });
    expect((await eventos(o.id)).at(-1)).toMatchObject({ empresaId: "e1", tipo: "AJUSTE_PEDIDO", detalhe: "Juliana Ramos: Trocar o filtro <b>G4</b> pelo F7", ip: "189.1.2.3", usuarioId: null });
    expect(resend.enviados).toHaveLength(1);
    expect(resend.enviados[0].to).toBe("ana@ct.com.br");
    expect(resend.enviados[0].subject).toContain("Ajuste pedido no orçamento");
    expect(resend.enviados[0].subject).toContain("Hospital Santa Clara");
    expect(resend.enviados[0].html).toContain("Trocar o filtro &lt;b&gt;G4&lt;/b&gt; pelo F7");
    expect(resend.enviados[0].html).not.toContain("<b>G4</b>");
    expect(resend.enviados[0].html).toContain("por Juliana Ramos");
    // O aviso no celular fica agendado para depois da resposta
    expect(push.agendados).toHaveLength(1);
  });

  it("validações e as regras da recusa: só enviado e na validade; um pedido por envio; 404 e 410", async () => {
    const o = await criar();
    expect(await pedirAjuste(o.tokenPublico, { nome: "J" })).toMatchObject({ status: 400, json: { erro: "Informe seu nome." } });
    expect(await pedirAjuste(o.tokenPublico, { comentario: "ok" })).toMatchObject({ status: 400, json: { erro: "Conte o que precisa mudar." } });
    expect((await pedirAjuste(o.tokenPublico, { comentario: "x".repeat(1001) })).status).toBe(400);
    expect((await pedirAjuste(o.tokenPublico, { comentario: "x".repeat(1000) })).status).toBe(200);
    expect(await pedirAjuste(o.tokenPublico)).toMatchObject({ status: 409, json: { erro: "Este orçamento está em revisão na empresa.", jaRespondido: true } });
    for (const [status, resposta] of [["APROVADO", 409], ["REPROVADO", 409], ["RASCUNHO", 409], ["CANCELADO", 400]] as const) {
      expect((await pedirAjuste((await criar({ status })).tokenPublico)).status, status).toBe(resposta);
    }
    const vencido = await criar({ validadeEm: ONTEM });
    expect((await pedirAjuste(vencido.tokenPublico)).status).toBe(410);
    expect((await pedirAjuste("nao-existe")).status).toBe(404);
    // O vencido segue enviado e sem o pedido
    expect((await prisma.orcamento.findUnique({ where: { id: vencido.id } })).status).toBe("ENVIADO");
    expect(await eventos(vencido.id)).toHaveLength(0);
  });

  it("dois pedidos ao mesmo tempo: um passa, o outro sabe que já está em revisão, 409 (troca atômica)", async () => {
    const o = await criar();
    const [a, b] = await Promise.all([pedirAjuste(o.tokenPublico), pedirAjuste(o.tokenPublico)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect((await eventos(o.id)).filter((e: any) => e.tipo === "AJUSTE_PEDIDO")).toHaveLength(1);
  });

  it("o aviso no celular: \"Ajuste pedido\" com quem pediu e o link do orçamento", async () => {
    const { msgAjusteOrcamento } = await import("@/lib/push/tipos");
    expect(msgAjusteOrcamento({ id: "o1", codigo: "ORC-2026-0001", cliente: "Hospital", quem: "Juliana" }))
      .toMatchObject({ titulo: "Ajuste pedido: ORC-2026-0001", corpo: "Hospital · Juliana pediu ajuste pelo link.", url: "/orcamentos/o1" });
  });

  it("a ficha do escritório mostra o pedido em aberto; reenviado, o pedido sai", async () => {
    const o = await criar();
    await pedirAjuste(o.tokenPublico, { comentario: "Dividir em 3 vezes" });
    logar();
    const Ficha = (await import("@/app/(dashboard)/orcamentos/[id]/page")).default;
    const ficha = async (aba?: string) => renderToStaticMarkup(await Ficha({ params: Promise.resolve({ id: o.id }), searchParams: Promise.resolve(aba ? { aba } : {}) } as any));
    const antes = await ficha();
    expect(antes).toContain("data-ajuste-pedido");
    expect(texto(antes)).toContain("O cliente pediu ajuste: Juliana Ramos");
    expect(texto(antes)).toContain("“Dividir em 3 vezes”");
    // A aba Histórico guarda o pedido, com o comentário
    expect(texto(await ficha("historico"))).toContain("Ajuste pedido pelo cliente");
    // A equipe envia de novo: o pedido deixa de estar em aberto
    expect((await chamar("orcamentos/[id]/enviar", "POST", undefined, { id: o.id })).status).toBe(200);
    expect(await ficha()).not.toContain("data-ajuste-pedido");
  });

  it("a página pública: \"Ajuste pedido\" com o comentário, sem os botões de resposta", async () => {
    const o = await criar();
    await pedirAjuste(o.tokenPublico, { comentario: "Dividir em 3 vezes" });
    const Pagina = (await import("@/app/(publico)/orcamento/[token]/page")).default;
    // Para responder: o atalho do topo leva à resposta, que fica no fim do documento
    const aberto = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: (await criar()).tokenPublico }) }));
    expect(aberto).toMatch(/href="#responder"/);
    expect(aberto.indexOf("data-aviso-responder")).toBeLessThan(aberto.indexOf("data-documento-orcamento"));
    expect(aberto.indexOf('id="responder"')).toBeGreaterThan(aberto.indexOf("data-documento-orcamento"));
    const html = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: o.tokenPublico }) }));
    expect(html).toContain("data-aviso-ajuste");
    expect(texto(html)).toMatch(/Ajuste pedido em \d\d\/\d\d\/\d{4} por Juliana Ramos\./);
    expect(texto(html)).toContain("A empresa vai revisar o orçamento e enviar de novo.");
    expect(html).not.toContain("data-resposta-publica");
    expect(texto(html)).not.toContain("ainda não foi enviado");
    // Decisão de 01/01/2027: em rascunho, o cliente vê o aviso do ajuste, sem o documento
    expect(html).not.toContain("data-documento-orcamento");
    expect(html).not.toContain("data-aviso-responder");
    // Quem está logado na empresa vê a prévia. Varredura 23/12: a confirmação do ajuste vem antes do documento
    sessao.atual = { user: { id: "u1", empresaId: "e1" } };
    const previa = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: o.tokenPublico }) }));
    expect(previa).toContain("data-documento-orcamento");
    expect(previa.indexOf("data-aviso-ajuste")).toBeLessThan(previa.indexOf("data-documento-orcamento"));
    // Um rascunho comum segue como era
    const rascunho = await criar({ status: "RASCUNHO" });
    const comum = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ token: rascunho.tokenPublico }) }));
    expect(comum).not.toContain("data-aviso-ajuste");
    expect(texto(comum)).toContain("ainda não foi enviado");
  });

  it("multiempresa: o pedido no orçamento da outra empresa fica nela (evento e aviso)", async () => {
    const o = await criar({ empresaId: "e2" });
    expect((await pedirAjuste(o.tokenPublico)).status).toBe(200);
    expect((await eventos(o.id)).at(-1)).toMatchObject({ empresaId: "e2", tipo: "AJUSTE_PEDIDO" });
    // A outra empresa não tem e-mail configurado: nada sai pelo Resend da e1
    expect(resend.enviados).toHaveLength(0);
  });
});
