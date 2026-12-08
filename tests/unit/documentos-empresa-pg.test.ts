/**
 * Licitações, fase 1 (decisão de 08/12): os Documentos da empresa nas rotas e regras de verdade, sobre PostgreSQL.
 *
 * O que se prova:
 *  - o módulo nasce DESLIGADO: sem a linha em empresa_modulos, a API recusa (403) até para o administrador;
 *  - permissão (Documentos da empresa): 401 sem sessão, 403 sem Criar/Editar/Excluir;
 *  - empresa: o documento, o arquivo, o responsável e a renovação de outra empresa são 404;
 *  - cadastro: o nome vem do tipo ("Outro" pede o nome); a validade antes da emissão é recusada; arquivo pelos BYTES;
 *  - renovar: o anterior sai da lista (ANTERIOR) e fica no histórico; renovar o mesmo de novo é 409; excluir o novo
 *    devolve o anterior à lista;
 *  - Sites de emissão: o da empresa vale no Emitir; vazio volta ao padrão; endereço que não é http(s) é recusado;
 *  - avisos: vencido e vencendo (nos dias da empresa) entram nas Pendências só com o módulo ligado.
 * Dados fictícios. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_docemp_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** 10/03/2027, 12:00 em Brasília */
const AGORA = new Date("2027-03-10T15:00:00.000Z");
const DIA = 86_400_000;

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Empresa", role, permissoes, tecnicoId: null } };
};

const ROTAS = {
  lista: "api/documentos-empresa",
  doc: "api/documentos-empresa/[id]",
  arquivo: "api/documentos-empresa/[id]/arquivo",
  config: "api/documentos-empresa/config",
} as const;

const PDF = new Uint8Array([...new TextEncoder().encode("%PDF-1.4\n"), ...new Uint8Array(200).fill(0x20)]);
const pdf = (nome = "certidao.pdf") => new File([PDF], nome, { type: "application/pdf" });
const formulario = (campos: Record<string, string | File | null | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) if (v != null) f.set(k, v);
  return f;
};

async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; form?: FormData; json?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/${ROTAS[rota]}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.query ? `?${op.query}` : ""}`, {
    method: metodo,
    headers: op.json !== undefined ? { "Content-Type": "application/json" } : {},
    body: op.form ?? (op.json !== undefined ? JSON.stringify(op.json) : undefined),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "" }) });
  const tipo = res.headers.get("Content-Type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json().catch(() => null) : null, bytes: tipo.includes("json") ? null : new Uint8Array(await res.arrayBuffer()) };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const emDias = (n: number) => iso(new Date(AGORA.getTime() + n * DIA));

describe.skipIf(!URL_PG)("Documentos da empresa (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/documentos-empresa/servidor");
  let modulos: typeof import("@/lib/modulos/servidor");

  async function novo(campos: Record<string, string>, arquivo?: File, empresaId = "e1") {
    como(permissoesTotais(), empresaId);
    const r = await chamar("lista", "POST", { form: formulario({ ...campos, arquivo }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  }
  async function lista(query?: string, empresaId = "e1") {
    como(permissoesTotais(), empresaId);
    const r = await chamar("lista", "GET", { query });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.json;
  }
  async function ligar(empresaId: string, ativo = true) {
    await prisma.empresaModulo.upsert({ where: { empresaId_modulo: { empresaId, modulo: "documentosEmpresa" } }, update: { ativo }, create: { empresaId, modulo: "documentosEmpresa", ativo } });
    modulos.esquecerModulos();
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/documentos-empresa/servidor");
    modulos = await import("@/lib/modulos/servidor");
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa A (fictícia)", cnpj: "00.000.000/0001-00", email: "empresa@exemplo.com" },
      { id: "e2", nome: "Empresa B (fictícia)", cnpj: "00.000.000/0002-00", email: "outra@exemplo.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" },
      { id: "uC", empresaId: "e1", nome: "Caio (fictício, inativo)", email: "caio@exemplo.com", senha: "x", ativo: false },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "beto@exemplo.com", senha: "x" },
    ] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  });

  it("o módulo nasce DESLIGADO: sem a linha, a API recusa (até o administrador); ligado, abre", async () => {
    modulos.esquecerModulos();
    como(permissoesTotais(), "e1", "ADMIN");
    const r = await chamar("lista", "GET");
    expect(r.status).toBe(403);
    expect(r.json.modulo).toBe("documentosEmpresa");
    expect((await chamar("config", "GET")).status).toBe(403);
    await ligar("e1");
    await ligar("e2");
    expect((await chamar("lista", "GET")).status).toBe(200);
  });

  it("permissão: 401 sem sessão; só Visualizar não cria, não edita, não exclui, não configura", async () => {
    sessao.atual = null;
    expect((await chamar("lista", "GET")).status).toBe(401);
    const id = await novo({ tipo: "CNDT" });
    como(montarPermissoes({ documentosEmpresa: ["visualizar"] }));
    expect((await chamar("lista", "GET")).status).toBe(200);
    expect((await chamar("lista", "POST", { form: formulario({ tipo: "CNDT" }) })).status).toBe(403);
    expect((await chamar("doc", "PUT", { id, form: formulario({ tipo: "CNDT" }) })).status).toBe(403);
    expect((await chamar("doc", "DELETE", { id })).status).toBe(403);
    expect((await chamar("config", "PUT", { json: { avisoDias: 10, sites: {} } })).status).toBe(403);
    como(montarPermissoes({ clientes: ["visualizar"] }));
    expect((await chamar("lista", "GET")).status).toBe(403);
    como();
    expect((await chamar("doc", "DELETE", { id })).status).toBe(200);
  });

  it("cadastro: o nome vem do tipo; 'Outro' pede o nome; validade antes da emissão; responsável da empresa e ativo", async () => {
    como();
    let r = await chamar("lista", "POST", { form: formulario({ tipo: "OUTRO" }) });
    expect(r.status).toBe(400);
    expect(r.json.campos.nome).toBe("Informe o nome do documento.");
    r = await chamar("lista", "POST", { form: formulario({ tipo: "INEXISTENTE" }) });
    expect(r.json.campos.tipo).toBe("Escolha o tipo.");
    r = await chamar("lista", "POST", { form: formulario({ tipo: "CNDT", emitidoEm: "2027-03-10", validoAte: "2027-03-01" }) });
    expect(r.json.campos.validoAte).toBe("A validade é antes da emissão.");
    r = await chamar("lista", "POST", { form: formulario({ tipo: "CNDT", responsavelId: "uB" }) });
    expect([r.status, r.json.campos.responsavelId]).toEqual([404, "Escolha uma pessoa da empresa."]);
    r = await chamar("lista", "POST", { form: formulario({ tipo: "CNDT", responsavelId: "uC" }) });
    expect(r.status).toBe(404);

    const id = await novo({ tipo: "CND_FEDERAL", nome: "ignorado", numero: "ABC.123", emitidoEm: emDias(-10), validoAte: emDias(170), responsavelId: "uA" }, pdf());
    const outro = await novo({ tipo: "OUTRO", nome: "Declaração de visita técnica" });
    const { documentos, pessoas } = await lista();
    expect(pessoas).toEqual([{ id: "uA", nome: "Ana (fictícia)" }]);
    const d = documentos.find((x: any) => x.id === id);
    expect(d).toMatchObject({
      tipo: "CND_FEDERAL", nome: "Certidão federal e dívida ativa da União", grupo: "FISCAL", numero: "ABC.123",
      validoAte: emDias(170), responsavelNome: "Ana (fictícia)", situacao: "VALIDO", dias: 170,
      site: "https://servicos.receitafederal.gov.br/servico/certidoes/#/home", arquivo: { nome: "certidao.pdf", tamanho: PDF.length },
    });
    expect(documentos.find((x: any) => x.id === outro)).toMatchObject({ nome: "Declaração de visita técnica", grupo: "OUTROS", situacao: "SEM_VALIDADE", site: null });
    // O arquivo: os bytes de volta; arquivo que não é PDF/imagem pelos BYTES é recusado
    r = await chamar("arquivo", "GET", { id });
    expect(r.status).toBe(200);
    expect(new TextDecoder().decode(r.bytes!.slice(0, 5))).toBe("%PDF-");
    r = await chamar("lista", "POST", { form: formulario({ tipo: "CNDT", arquivo: new File([new TextEncoder().encode("texto qualquer")], "x.pdf", { type: "application/pdf" }) }) });
    expect(r.status).toBe(400);
    expect(r.json.campos.arquivo).toBeTruthy();
    // Editar: muda os campos e mantém o arquivo; trocar o tipo troca o nome
    r = await chamar("doc", "PUT", { id, form: formulario({ tipo: "CND_FEDERAL", numero: "ABC.999", emitidoEm: emDias(-10), validoAte: emDias(5) }) });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const depois = (await lista()).documentos.find((x: any) => x.id === id);
    expect(depois).toMatchObject({ numero: "ABC.999", situacao: "VENCENDO", dias: 5, responsavelId: null, arquivo: { nome: "certidao.pdf" } });
    await prisma.documentoEmpresa.deleteMany({});
  });

  it("empresa: o documento, o arquivo e a renovação de outra empresa são 404; a lista é só da empresa", async () => {
    const id = await novo({ tipo: "CNDT", emitidoEm: emDias(-1), validoAte: emDias(179) }, pdf());
    como(permissoesTotais(), "e2");
    expect((await lista(undefined, "e2")).documentos).toEqual([]);
    expect((await chamar("doc", "PUT", { id, form: formulario({ tipo: "CNDT" }) })).status).toBe(404);
    expect((await chamar("doc", "DELETE", { id })).status).toBe(404);
    expect((await chamar("arquivo", "GET", { id })).status).toBe(404);
    const r = await chamar("lista", "POST", { form: formulario({ tipo: "CNDT", renovaId: id }) });
    expect(r.status).toBe(404);
    expect(await prisma.documentoEmpresa.count({ where: { empresaId: "e2" } })).toBe(0);
    expect(await prisma.documentoEmpresa.count({ where: { id, substituidoPorId: null } })).toBe(1);
    await prisma.documentoEmpresa.deleteMany({});
  });

  it("renovar: o anterior sai da lista e fica no histórico; de novo é 409; excluir o novo devolve o anterior", async () => {
    const velho = await novo({ tipo: "CRF_FGTS", emitidoEm: emDias(-35), validoAte: emDias(-5) }, pdf("crf-antigo.pdf"));
    expect((await lista()).documentos.map((d: any) => d.situacao)).toEqual(["VENCIDO"]);
    const novoId = await novo({ tipo: "CRF_FGTS", emitidoEm: emDias(0), validoAte: emDias(30), renovaId: velho }, pdf("crf.pdf"));
    expect((await lista()).documentos.map((d: any) => [d.id, d.situacao])).toEqual([[novoId, "VALIDO"]]);
    const todos = (await lista("anteriores=1")).documentos;
    expect(todos.map((d: any) => [d.id, d.situacao])).toEqual([[novoId, "VALIDO"], [velho, "ANTERIOR"]]);
    expect(todos[1].substituidoEm).toBeTruthy();
    // O arquivo do anterior continua guardado
    como();
    expect((await chamar("arquivo", "GET", { id: velho })).status).toBe(200);
    // Renovar o mesmo outra vez: 409, e nada é criado
    const r = await chamar("lista", "POST", { form: formulario({ tipo: "CRF_FGTS", renovaId: velho }) });
    expect(r.status).toBe(409);
    expect(await prisma.documentoEmpresa.count()).toBe(2);
    // Excluir o novo: o anterior volta a ser o atual
    expect((await chamar("doc", "DELETE", { id: novoId })).status).toBe(200);
    const volta = (await lista()).documentos;
    expect(volta.map((d: any) => [d.id, d.situacao, d.substituidoEm])).toEqual([[velho, "VENCIDO", null]]);
    await prisma.documentoEmpresa.deleteMany({});
  });

  it("Sites de emissão: o da empresa vale no Emitir; vazio volta ao padrão; só http(s); dias do aviso de 1 a 180", async () => {
    await novo({ tipo: "CND_ESTADUAL" });
    await novo({ tipo: "CNDT" });
    let docs = (await lista()).documentos;
    expect(docs.find((d: any) => d.tipo === "CND_ESTADUAL").site).toBeNull();
    como();
    let r = await chamar("config", "PUT", { json: { avisoDias: 20, sites: { CND_ESTADUAL: "https://sefaz.exemplo.gov.br/certidao", CNDT: "https://outro.exemplo.gov.br/" } } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toEqual({ avisoDias: 20, sites: { CND_ESTADUAL: "https://sefaz.exemplo.gov.br/certidao", CNDT: "https://outro.exemplo.gov.br/" } });
    docs = (await lista()).documentos;
    expect(docs.find((d: any) => d.tipo === "CND_ESTADUAL").site).toBe("https://sefaz.exemplo.gov.br/certidao");
    expect(docs.find((d: any) => d.tipo === "CNDT").site).toBe("https://outro.exemplo.gov.br/");
    r = await chamar("config", "PUT", { json: { avisoDias: 20, sites: { CND_ESTADUAL: "https://sefaz.exemplo.gov.br/certidao", CNDT: "" } } });
    expect(r.json.sites).toEqual({ CND_ESTADUAL: "https://sefaz.exemplo.gov.br/certidao" });
    expect((await lista()).documentos.find((d: any) => d.tipo === "CNDT").site).toBe("https://cndt-certidao.tst.jus.br/");
    r = await chamar("config", "PUT", { json: { avisoDias: 20, sites: { CND_MUNICIPAL: "javascript:alert(1)" } } });
    expect([r.status, r.json.campos["sites.CND_MUNICIPAL"]]).toEqual([400, "Endereço inválido. Use https://…"]);
    r = await chamar("config", "PUT", { json: { avisoDias: 0, sites: {} } });
    expect([r.status, r.json.campos.avisoDias]).toEqual([400, "De 1 a 180 dias."]);
    // A configuração é por empresa: a outra continua no padrão
    como(permissoesTotais(), "e2");
    expect((await chamar("config", "GET")).json).toEqual({ avisoDias: 15, sites: {} });
    await prisma.documentoEmpresa.deleteMany({});
    await prisma.documentoEmpresaConfig.deleteMany({});
  });

  it("avisos: vencido e vencendo (nos dias da empresa) nas Pendências, só com o módulo ligado e só da empresa", async () => {
    await novo({ tipo: "CNDT", validoAte: emDias(-3) });
    await novo({ tipo: "CRF_FGTS", validoAte: emDias(10) });
    await novo({ tipo: "CND_FEDERAL", validoAte: emDias(16) });
    await novo({ tipo: "BALANCO" });
    await novo({ tipo: "CNDT", validoAte: emDias(-1) }, undefined, "e2");
    expect(await srv.contarAvisosDocumentos("e1", AGORA)).toEqual({
      documentosVencidos: 1, documentosVencendo: 1,
      documentoVencido: { id: expect.any(String), nome: "Certidão negativa de débitos trabalhistas", dias: -3 },
      documentoVencendo: { id: expect.any(String), nome: "Certificado de regularidade do FGTS", dias: 10 },
    });
    await prisma.documentoEmpresaConfig.create({ data: { empresaId: "e1", avisoDias: 20 } });
    expect((await srv.contarAvisosDocumentos("e1", AGORA)).documentosVencendo).toBe(2);

    const sino = await import("@/lib/alertas/sino");
    const servidor = await import("@/lib/alertas/sino-server");
    const contar = (permissoes: Permissoes) => servidor.contarSino({ empresaId: "e1", usuarioId: "uA", escopo: sino.escopoDoSino({ permissoes, role: "OPERADOR", restrito: false }), filtroTecnico: {}, agora: AGORA, painel: true });
    // foraDoNumero é a união das partes do painel: lê só os campos dos documentos
    const docs = (x: { foraDoNumero: object }) => x.foraDoNumero as { documentosVencidos?: number; documentosVencendo?: number };
    let c = await contar(montarPermissoes({ documentosEmpresa: ["visualizar"] }));
    expect([docs(c).documentosVencidos, docs(c).documentosVencendo]).toEqual([1, 2]);
    // Fora do número do sino
    const semDocs = await contar(montarPermissoes({ clientes: ["visualizar"] }));
    expect(docs(semDocs).documentosVencidos).toBeUndefined();
    expect(c.total).toBe(semDocs.total);
    // Módulo desligado: nem conta
    await ligar("e1", false);
    c = await contar(montarPermissoes({ documentosEmpresa: ["visualizar"] }));
    expect(docs(c).documentosVencidos).toBeUndefined();
    await ligar("e1", true);
  });
});
