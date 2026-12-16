/**
 * Licitações, fase 1 (decisões de 08/12): o quadro nas rotas e regras de verdade, sobre PostgreSQL.
 *
 * O que se prova:
 *  - o módulo nasce DESLIGADO: sem a linha em empresa_modulos, a API recusa (403) até para o administrador;
 *  - permissão (Licitações, chave "licitacao"): 401 sem sessão, 403 sem Criar/Editar/Excluir; o perfil antigo com a
 *    chave fantasma "licitacoes" não abre nada;
 *  - empresa: o cartão, o PDF e o responsável de outra empresa são 404; a lista só traz os da própria empresa;
 *  - cartão: número, órgão e objeto obrigatórios; valor "1.234,56"; sessão na hora de Brasília; PDF pelos BYTES;
 *  - etapa: mover só entre abertas; encerrar grava o resultado (Perdida pede o motivo); reabrir limpa o resultado;
 *    encerrada não se move (409);
 *  - excluir apaga de vez.
 * Dados fictícios. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_licit_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Empresa", role, permissoes, tecnicoId: null } };
};

const ROTAS = { lista: "api/licitacoes", cartao: "api/licitacoes/[id]", arquivo: "api/licitacoes/[id]/arquivo" } as const;

const PDF = new Uint8Array([...new TextEncoder().encode("%PDF-1.4\n"), ...new Uint8Array(200).fill(0x20)]);
const pdf = (nome = "edital.pdf") => new File([PDF], nome, { type: "application/pdf" });
const formulario = (campos: Record<string, string | File | null | undefined>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) if (v != null) f.set(k, v);
  return f;
};
const BASICO = { numero: "PE 12/2027", orgao: "Prefeitura fictícia", objeto: "Serviço fictício de manutenção predial" };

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

describe.skipIf(!URL_PG)("Licitações: o quadro (PostgreSQL real)", () => {
  let prisma: any;
  let modulos: typeof import("@/lib/modulos/servidor");

  async function novo(campos: Record<string, string> = {}, arquivo?: File, empresaId = "e1") {
    como(permissoesTotais(), empresaId);
    const r = await chamar("lista", "POST", { form: formulario({ ...BASICO, ...campos, arquivo }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  }
  async function lista(query?: string, empresaId = "e1") {
    como(permissoesTotais(), empresaId);
    const r = await chamar("lista", "GET", { query });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return r.json;
  }
  const patch = (id: string, json: unknown) => chamar("cartao", "PATCH", { id, json });
  async function ligar(empresaId: string, ativo = true) {
    await prisma.empresaModulo.upsert({ where: { empresaId_modulo: { empresaId, modulo: "licitacoes" } }, update: { ativo }, create: { empresaId, modulo: "licitacoes", ativo } });
    modulos.esquecerModulos();
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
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
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o módulo nasce DESLIGADO: sem a linha, a API recusa (até o administrador); ligado, abre", async () => {
    modulos.esquecerModulos();
    como(permissoesTotais(), "e1", "ADMIN");
    const r = await chamar("lista", "GET");
    expect(r.status).toBe(403);
    expect(r.json.modulo).toBe("licitacoes");
    expect((await chamar("lista", "POST", { form: formulario(BASICO) })).status).toBe(403);
    expect(await modulos.temModulo("e1", "licitacoes")).toBe(false);
    await ligar("e1");
    await ligar("e2");
    expect((await chamar("lista", "GET")).status).toBe(200);
  });

  it("permissão: 401 sem sessão; só Visualizar não cria, não edita, não move, não exclui; a chave antiga não abre", async () => {
    sessao.atual = null;
    expect((await chamar("lista", "GET")).status).toBe(401);
    const id = await novo();
    como(montarPermissoes({ licitacao: ["visualizar"] }));
    expect((await chamar("lista", "GET")).status).toBe(200);
    expect((await chamar("lista", "POST", { form: formulario(BASICO) })).status).toBe(403);
    expect((await chamar("cartao", "PUT", { id, form: formulario(BASICO) })).status).toBe(403);
    expect((await patch(id, { acao: "mover", etapa: "ANALISE" })).status).toBe(403);
    expect((await chamar("cartao", "DELETE", { id })).status).toBe(403);
    // O perfil gravado com a chave fantasma "licitacoes" (o antigo preset Financeiro) não ganha o módulo novo
    const { permissoesDoUsuario } = await import("@/lib/permissoes");
    const antigo = permissoesDoUsuario({ role: "OPERADOR", perfilAcesso: { ativo: true, permissoes: { licitacoes: { visualizar: true, gerenciar: true } } } });
    como(antigo);
    expect((await chamar("lista", "GET")).status).toBe(403);
    como();
    expect((await chamar("cartao", "DELETE", { id })).status).toBe(200);
  });

  it("cartão: obrigatórios, valor em reais, sessão na hora de Brasília, PDF pelos bytes; editar e tirar o PDF", async () => {
    como();
    const vazio = await chamar("lista", "POST", { form: formulario({}) });
    expect(vazio.status).toBe(400);
    expect(Object.keys(vazio.json.campos).sort()).toEqual(["numero", "objeto", "orgao"]);
    expect((await chamar("lista", "POST", { form: formulario({ ...BASICO, linkEdital: "javascript:alert(1)" }) })).json.campos.linkEdital).toBeTruthy();
    expect((await chamar("lista", "POST", { form: formulario({ ...BASICO, valorEstimado: "abc" }) })).json.campos.valorEstimado).toBeTruthy();
    expect((await chamar("lista", "POST", { form: formulario({ ...BASICO, etapa: "GANHA" }) })).json.campos.etapa).toBeTruthy();
    const falso = new File([new TextEncoder().encode("não sou pdf")], "edital.pdf", { type: "application/pdf" });
    expect((await chamar("lista", "POST", { form: formulario({ ...BASICO, arquivo: falso }) })).json.campos.arquivo).toBeTruthy();

    const id = await novo({ valorEstimado: "1.234.567,89", valorProposta: "1200000", sessaoEm: "2027-04-02T09:30", etapa: "ANALISE", responsavelId: "uA", linkEdital: "https://compras.exemplo.gov.br/edital/12" }, pdf());
    const { licitacoes } = await lista();
    const l = licitacoes.find((x: any) => x.id === id);
    expect(l).toMatchObject({ valorEstimado: 1234567.89, valorProposta: 1200000, sessaoEm: "2027-04-02T12:30:00.000Z", etapa: "ANALISE", responsavelNome: "Ana (fictícia)", arquivo: { nome: "edital.pdf" } });
    const arq = await chamar("arquivo", "GET", { id });
    expect(arq.status).toBe(200);
    expect(new TextDecoder().decode(arq.bytes!.slice(0, 5))).toBe("%PDF-");

    // O responsável inativo ou de outra empresa é recusado
    expect((await chamar("cartao", "PUT", { id, form: formulario({ ...BASICO, responsavelId: "uC" }) })).status).toBe(404);
    expect((await chamar("cartao", "PUT", { id, form: formulario({ ...BASICO, responsavelId: "uB" }) })).status).toBe(404);
    // Editar não muda a etapa; tirar o PDF
    const ed = await chamar("cartao", "PUT", { id, form: formulario({ ...BASICO, numero: "PE 12/2027-A", etapa: "TRIAGEM", removerArquivo: "1" }) });
    expect(ed.status, JSON.stringify(ed.json)).toBe(200);
    const depois = (await lista()).licitacoes.find((x: any) => x.id === id);
    expect(depois).toMatchObject({ numero: "PE 12/2027-A", etapa: "ANALISE", arquivo: null, valorEstimado: null, sessaoEm: null });
    expect((await chamar("arquivo", "GET", { id })).status).toBe(404);
    como();
    await chamar("cartao", "DELETE", { id });
  });

  it("empresa: o cartão, o PDF e a lista de outra empresa não aparecem (404)", async () => {
    const id = await novo({}, pdf(), "e2");
    expect((await lista(undefined, "e1")).licitacoes.map((x: any) => x.id)).not.toContain(id);
    como(permissoesTotais(), "e1");
    expect((await chamar("arquivo", "GET", { id })).status).toBe(404);
    expect((await chamar("cartao", "PUT", { id, form: formulario(BASICO) })).status).toBe(404);
    expect((await patch(id, { acao: "mover", etapa: "ANALISE" })).status).toBe(404);
    expect((await patch(id, { acao: "encerrar", resultado: "DESISTIDA" })).status).toBe(404);
    expect((await chamar("cartao", "DELETE", { id })).status).toBe(404);
    expect(await prisma.licitacao.count({ where: { id } })).toBe(1);
    // As pessoas da lista são só da própria empresa e ativas
    expect((await lista(undefined, "e1")).pessoas.map((p: any) => p.id)).toEqual(["uA"]);
    como(permissoesTotais(), "e2");
    await chamar("cartao", "DELETE", { id });
  });

  it("etapa: mover entre abertas, encerrar (Perdida pede motivo), encerrada não move, reabrir limpa o resultado", async () => {
    const id = await novo();
    como();
    expect((await patch(id, { acao: "mover", etapa: "PERDIDA" })).status).toBe(400);
    expect((await patch(id, { acao: "voar" })).status).toBe(400);
    expect((await patch(id, { acao: "mover", etapa: "DISPUTA" })).status).toBe(200);
    expect((await lista()).licitacoes.find((x: any) => x.id === id).etapa).toBe("DISPUTA");

    const semMotivo = await patch(id, { acao: "encerrar", resultado: "PERDIDA" });
    expect(semMotivo.status).toBe(400);
    expect(semMotivo.json.campos.motivo).toBeTruthy();
    const enc = await patch(id, { acao: "encerrar", resultado: "PERDIDA", motivo: "PRECO", posicao: "3", valorProposta: "98.500,00", vencedor: "Concorrente fictício", valorVencedor: "91.000" });
    expect(enc.status, JSON.stringify(enc.json)).toBe(200);
    expect((await lista()).licitacoes.map((x: any) => x.id)).not.toContain(id);
    const encerradas = await lista("encerradas=1");
    expect(encerradas.licitacoes.find((x: any) => x.id === id)).toMatchObject({ etapa: "PERDIDA", motivo: "PRECO", posicao: 3, valorProposta: 98500, valorVencedor: 91000, vencedor: "Concorrente fictício" });
    expect(encerradas.resumo).toMatchObject({ total: 1, perdidas: 1, porMotivo: { PRECO: 1 } });

    expect((await patch(id, { acao: "mover", etapa: "ANALISE" })).status).toBe(409);
    expect((await patch(id, { acao: "encerrar", resultado: "GANHA" })).status).toBe(409);

    expect((await patch(id, { acao: "reabrir", etapa: "RECURSO" })).status).toBe(200);
    const reaberta = (await lista()).licitacoes.find((x: any) => x.id === id);
    expect(reaberta).toMatchObject({ etapa: "RECURSO", motivo: null, posicao: null, vencedor: null, valorVencedor: null, encerradaEm: null, valorProposta: 98500 });
    expect((await patch(id, { acao: "reabrir", etapa: "TRIAGEM" })).status).toBe(409);

    expect((await patch(id, { acao: "encerrar", resultado: "GANHA", motivo: "PRECO" })).status).toBe(200);
    const ganha = (await lista("encerradas=1")).licitacoes.find((x: any) => x.id === id);
    expect(ganha).toMatchObject({ etapa: "GANHA", motivo: null });
    expect((await lista("encerradas=1")).resumo).toMatchObject({ ganhas: 1, valorGanho: 98500 });

    expect((await chamar("cartao", "DELETE", { id })).status).toBe(200);
    expect(await prisma.licitacao.count({ where: { id } })).toBe(0);
    expect((await chamar("cartao", "DELETE", { id })).status).toBe(404);
  });

  it("o quadro vem da sessão mais próxima para a mais distante; sem sessão por último", async () => {
    const a = await novo({ numero: "A", sessaoEm: "2027-06-10T10:00" });
    const b = await novo({ numero: "B" });
    const c = await novo({ numero: "C", sessaoEm: "2027-05-01T10:00" });
    expect((await lista()).licitacoes.map((x: any) => x.numero)).toEqual(["C", "A", "B"]);
    como();
    for (const id of [a, b, c]) await chamar("cartao", "DELETE", { id });
  });
});
