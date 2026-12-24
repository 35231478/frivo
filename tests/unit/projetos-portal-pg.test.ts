/**
 * Projetos / obras (O-5, PR B) — as obras no portal do cliente, com Prisma real, PostgreSQL real e as rotas reais: o
 * isolamento por cliente e por empresa, as permissões do portal (o que o portal já esconde continua escondido), o
 * documento visível ao cliente (marcado no escritório, com trilha), as medições com o boletim e a aprovação, e o
 * relatório. Nunca custos. Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-portal-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_portal_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
const TODAS = { verOS: true, verDocumentos: true, verFinanceiro: true, verValores: true, aprovarMedicoes: true };
const contato = (permissoes: Record<string, boolean> = TODAS, clienteId = "c1", empresaId = "e1") => {
  sessao.portal = { user: { id: "ct1", name: "Síndica (fictícia)", clienteId, clienteNome: "Condomínio Aurora (fictício)", empresaId, permissoes } };
  return { empresaId, clienteId, permissoes };
};
const escritorio = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null, texto: tipo.includes("json") ? null : Buffer.from(await res.arrayBuffer()).toString("latin1") };
}
const DOC = "portal/obras/[id]/documentos/[documentoId]", REL = "portal/obras/[id]/relatorio", DOC_ESC = "projetos/[id]/documentos/[documentoId]";

describe.skipIf(!URL_PG)("Projetos O-5, PR B — as obras no portal do cliente (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, emOrcamento: string, cancelada: string, outroCliente: string, docVisivel: string, docOculto: string;
  const projeto = (id: string, numero: string, situacao: string, clienteId = "c1", extra: Record<string, unknown> = {}) =>
    prisma.projeto.create({ data: { id, empresaId: "e1", numero, titulo: `Obra ${numero} (fictícia)`, clienteId, situacao, dataInicio: new Date("2026-11-02"), dataFim: new Date("2027-02-26"), ...extra } });
  const doc = (id: string, visivel: boolean, nome: string) => prisma.projetoDocumento.create({ data: {
    id, empresaId: "e1", projetoId: obra, tipo: "PROJETO", descricao: nome, arquivoNome: `${id}.pdf`, arquivoTipo: "application/pdf", arquivoTamanho: 10, enviadoPorNome: "Gabriela (fictícia)",
    conteudo: "data:application/pdf;base64,JVBERi0xLjQK", visivelCliente: visivel } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([DOC, REL, DOC_ESC].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Loja Brisa (fictícia)", cpfCnpj: "11222333000262" },
    ] });
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.empresaModulo.deleteMany({});
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    escritorio();
    obra = (await projeto("p1", "OBR-1", "EM_EXECUCAO")).id;
    emOrcamento = (await projeto("p2", "OBR-2", "EM_ORCAMENTO")).id;
    cancelada = (await projeto("p3", "OBR-3", "CANCELADO")).id;
    outroCliente = (await projeto("p4", "OBR-4", "EM_EXECUCAO", "c2")).id;
    await projeto("p5", "OBR-5", "EM_EXECUCAO", "c1", { ativo: false });
    await projeto("p6", "OBR-6", "ENTREGUE", "c1", { dataEntrega: new Date("2027-02-20") });
    docVisivel = (await doc("d1", true, "Projeto executivo (fictício)")).id;
    docOculto = (await doc("d2", false, "Planilha de custo interna (fictícia)")).id;
    await prisma.projetoEtapa.create({ data: { empresaId: "e1", projetoId: obra, ordem: 1, nome: "Infraestrutura", peso: 100, quantidadePrevista: 10 } });
    await prisma.projetoCapitulo.create({ data: { empresaId: "e1", projetoId: obra, planilha: "CUSTO", ordem: 1, nome: "Custo (fictício)", grupo: "MATERIAL" } });
    const med = (numero: number, situacao: string) => prisma.projetoMedicao.create({ data: {
      empresaId: "e1", projetoId: obra, numero, situacao, base: "ETAPAS", periodoInicio: new Date("2026-11-01"), periodoFim: new Date("2026-11-30"), valorBruto: 5000, valorLiquido: 4750, tokenPublico: `tokenmedicaoportal${numero}aaaaaaa` } });
    await med(1, "APROVADA"); await med(2, "ENVIADA"); await med(3, "RASCUNHO");
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-9", clienteId: "c1", criadoPorId: "uA", descricao: "OS (fictícia)", status: "AGENDADA", previsaoConclusao: new Date("2099-01-10T12:00:00Z") } });
    await prisma.projetoOs.create({ data: { empresaId: "e1", projetoId: obra, ordemServicoId: os.id, origem: "VINCULADA" } });
  });

  it("a lista: só as obras do cliente da sessão, visíveis (sem a em orçamento, a cancelada e a inativa); a de outro cliente não", async () => {
    const { obrasDoPortal, temObrasNoPortal } = await import("@/lib/projetos/portal-server");
    const a = contato();
    expect((await obrasDoPortal(a))!.map((o) => o.numero).sort()).toEqual(["OBR-1", "OBR-6"]);
    expect(await temObrasNoPortal(a)).toBe(true);
    expect((await obrasDoPortal(contato(TODAS, "c2")))!.map((o) => o.numero)).toEqual(["OBR-4"]);
    // Outra empresa com o mesmo cliente na sessão: nada
    expect(await obrasDoPortal(contato(TODAS, "c1", "e2"))).toEqual([]);
    expect(await temObrasNoPortal(contato(TODAS, "c1", "e2"))).toBe(false);
  });

  it("sem Ver histórico de OS ou com o módulo Projetos desligado: nada de obras", async () => {
    const { obrasDoPortal, obraDoPortal, temObrasNoPortal } = await import("@/lib/projetos/portal-server");
    const sem = contato({ ...TODAS, verOS: false });
    expect(await obrasDoPortal(sem)).toBeNull();
    expect(await obraDoPortal(sem, obra, null)).toBeNull();
    expect(await temObrasNoPortal(sem)).toBe(false);
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "projetos", ativo: false } });
    (await import("@/lib/modulos/servidor")).esquecerModulos();
    expect(await obrasDoPortal(contato())).toBeNull();
    expect((await chamar(REL, "GET", { id: obra })).status).toBe(404);
  });

  it("a obra: o relatório, as próximas OS, o documento visível e as medições (sem o rascunho), nunca custo", async () => {
    const { obraDoPortal } = await import("@/lib/projetos/portal-server");
    const o = (await obraDoPortal(contato(), obra, "https://app.exemplo"))!;
    expect(o.relatorio.obra.numero).toBe("OBR-1");
    expect(o.proximas.map((x) => [x.numero, x.data, x.situacao])).toEqual([["OS-9", "2099-01-10", "Agendada"]]);
    expect(o.documentos).toEqual([{ id: docVisivel, tipo: "Projeto", nome: "Projeto executivo (fictício)", arquivo: "d1.pdf", tamanho: 10, data: expect.any(String), href: `/api/portal/obras/${obra}/documentos/${docVisivel}` }]);
    // A aguardando aprovação abre o boletim com a aprovação; a aprovada, o PDF do boletim
    expect(o.medicoes).toEqual([
      { titulo: "Medição 2", periodo: "01/11/2026 a 30/11/2026", situacao: "Enviada ao cliente", aguardando: true, valor: 4750, href: "/obra/medicao/tokenmedicaoportal2aaaaaaa", aprovar: true },
      { titulo: "Medição 1", periodo: "01/11/2026 a 30/11/2026", situacao: "Aprovada", aguardando: false, valor: 4750, href: "/obra/medicao/tokenmedicaoportal1aaaaaaa/pdf", aprovar: false },
    ]);
    expect(o.relatorio.financeiro).toBeNull();
    expect(JSON.stringify(o)).not.toMatch(/custo|margem|lucro|Planilha de custo interna/i);
    // A obra de outro cliente, a em orçamento e a cancelada não abrem
    for (const id of [outroCliente, emOrcamento, cancelada]) expect(await obraDoPortal(contato(), id, null)).toBeNull();
  });

  it("o que o portal já esconde continua escondido: documentos, financeiro, valores e aprovação", async () => {
    const { obraDoPortal } = await import("@/lib/projetos/portal-server");
    expect((await obraDoPortal(contato({ ...TODAS, verDocumentos: false }), obra, null))!.documentos).toBeNull();
    expect((await obraDoPortal(contato({ ...TODAS, verFinanceiro: false }), obra, null))!.medicoes).toBeNull();
    expect((await obraDoPortal(contato({ ...TODAS, verValores: false }), obra, null))!.medicoes!.map((m) => m.valor)).toEqual([null, null]);
    const semAprovar = (await obraDoPortal(contato({ ...TODAS, aprovarMedicoes: false }), obra, null))!.medicoes!;
    expect(semAprovar.map((m) => [m.aprovar, m.href])).toEqual([[false, "/obra/medicao/tokenmedicaoportal2aaaaaaa/pdf"], [false, "/obra/medicao/tokenmedicaoportal1aaaaaaa/pdf"]]);
    const { portalVeFinanceiroDoRelatorio } = await import("@/lib/projetos/portal-server");
    expect(portalVeFinanceiroDoRelatorio(contato())).toBe(true);
    expect(portalVeFinanceiroDoRelatorio(contato({ ...TODAS, verValores: false }))).toBe(false);
    expect(portalVeFinanceiroDoRelatorio(contato({ ...TODAS, verFinanceiro: false }))).toBe(false);
  });

  it("o documento: só o visível, da obra do cliente, com Ver documentos; o PDF do relatório só da obra do cliente", async () => {
    contato();
    const ok = await chamar(DOC, "GET", { id: obra, documentoId: docVisivel });
    expect([ok.status, ok.tipo]).toEqual([200, "application/pdf"]);
    expect((await chamar(DOC, "GET", { id: obra, documentoId: docOculto })).status).toBe(404);
    expect((await chamar(DOC, "GET", { id: outroCliente, documentoId: docVisivel })).status).toBe(404);
    contato({ ...TODAS, verDocumentos: false });
    expect((await chamar(DOC, "GET", { id: obra, documentoId: docVisivel })).status).toBe(404);
    contato(TODAS, "c2");
    expect((await chamar(DOC, "GET", { id: obra, documentoId: docVisivel })).status).toBe(404);
    expect((await chamar(REL, "GET", { id: obra })).status).toBe(404);
    contato();
    const pdf = await chamar(REL, "GET", { id: obra });
    expect([pdf.status, pdf.tipo, pdf.texto!.slice(0, 5)]).toEqual([200, "application/pdf", "%PDF-"]);
    sessao.portal = null;
    expect((await chamar(REL, "GET", { id: obra })).status).toBe(401);
    // A troca de senha pendente: nada abre
    contato();
    sessao.portal.user.trocarSenha = true;
    expect((await chamar(DOC, "GET", { id: obra, documentoId: docVisivel })).status).toBe(403);
  });

  it("o escritório marca o documento visível ao cliente (com trilha); substituir mantém; sem Editar, 403", async () => {
    escritorio();
    const r = await chamar(DOC_ESC, "PATCH", { id: obra, documentoId: docOculto }, { visivelCliente: true });
    expect(r.json).toEqual({ visivelCliente: true, mudou: true });
    expect((await chamar(DOC_ESC, "PATCH", { id: obra, documentoId: docOculto }, { visivelCliente: true })).json).toEqual({ visivelCliente: true, mudou: false });
    expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "DOCUMENTO_VISIBILIDADE" } })).detalhes).toBe("Projeto: Planilha de custo interna (fictícia) — visível ao cliente no portal");
    const { substituirDocumento } = await import("@/lib/projetos/servidor");
    const novo = await substituirDocumento("e1", obra, docOculto, { nome: "v2.pdf", tipo: "application/pdf", tamanho: 10, conteudo: "data:application/pdf;base64,JVBERi0xLjQK" }, { usuarioId: "uA", usuarioNome: "Gabriela (fictícia)" });
    expect((await prisma.projetoDocumento.findUnique({ where: { id: novo.id } })).visivelCliente).toBe(true);
    expect((await chamar(DOC_ESC, "PATCH", { id: obra, documentoId: novo.id }, { visivelCliente: "sim" })).json.campos).toEqual({ visivelCliente: "Valor inválido. Confira o campo." });
    escritorio(montarPermissoes({ projetos: ["visualizar"] }));
    expect((await chamar(DOC_ESC, "PATCH", { id: obra, documentoId: novo.id }, { visivelCliente: false })).status).toBe(403);
  });
});
