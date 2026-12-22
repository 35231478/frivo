/**
 * NF-e de produto (PR4): cancelamento e carta de correção — PlugNotas sandbox FALSO no fetch, Prisma real num
 * PostgreSQL real, pelas rotas de verdade. Prova:
 *  - PERMISSÃO: sem Financeiro › Emitir NF-e não cancela nem corrige;
 *  - cancelar: só a emitida, dentro de 24 h, justificativa de 15 a 255; homologado = CANCELADO com a data;
 *    recusa da SEFAZ = a nota segue emitida, com o motivo, e pode pedir de novo; sem resposta = PENDENTE e a consulta
 *    decide; dois pedidos seguidos = um só envio;
 *  - carta: até 30 dias, texto de 15 a 1.000, uma de cada vez, sequência 1, 2…; recusada guarda o motivo; a consulta
 *    só aceita a resposta do texto que enviamos;
 *  - ISOLAMENTO: a empresa B não cancela nem corrige a nota da A.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/nfe-eventos-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_eventos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SANDBOX = "https://api.sandbox.plugnotas.com.br";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (id: string, empresaId: string, quem: "tudo" | "fiscal" = "tudo") => {
  sessao.atual = { user: {
    id, name: id, email: `${id}@x.com`, empresaId, role: quem === "tudo" ? "ADMIN" : "OPERADOR", tecnicoId: null,
    permissoes: quem === "tudo" ? permissoesTotais() : montarPermissoes({ financeiro: ["visualizar", "fiscal"] }),
  } };
};

/* PlugNotas falso: respostas por "MÉTODO caminho"; o resto volta 200 {} */
type Resp = { status: number; corpo?: unknown } | "rede";
const plug = { chamadas: [] as { metodo: string; caminho: string; json?: any }[], respostas: {} as Record<string, Resp> };
function instalarPlug() {
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    if (!url.startsWith(SANDBOX)) return new Response("{}", { status: 404 });
    const caminho = url.slice(SANDBOX.length);
    const metodo = String(init.method ?? "GET");
    plug.chamadas.push({ metodo, caminho, json: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const r = plug.respostas[`${metodo} ${caminho}`] ?? { status: 200, corpo: {} };
    if (r === "rede") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(r.corpo ?? {}), { status: r.status });
  });
}
const enviados = (sufixo: string) => plug.chamadas.filter((c) => c.metodo === "POST" && c.caminho.endsWith(sufixo));

vi.setConfig({ testTimeout: 60_000 });

const JUST = "Nota emitida com o cliente errado";
const CORR = "O endereço de entrega é Rua das Acácias, 200, sala 3";

describe.skipIf(!URL_PG)("NF-e de produto: cancelamento e carta de correção (PostgreSQL real)", () => {
  let prisma: any;
  let cancelar: typeof import("@/app/api/fiscal/nfe/[id]/cancelar/route");
  let correcao: typeof import("@/app/api/fiscal/nfe/[id]/correcao/route");
  let consulta: typeof import("@/app/api/fiscal/nfe/[id]/route");
  const req = (corpo: unknown) => new Request("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const pedirCancelamento = async (id: string, justificativa: unknown = JUST) => {
    const r = await cancelar.POST(req({ justificativa }), ctx(id));
    return { status: r.status, corpo: await r.json() };
  };
  const pedirCorrecao = async (id: string, texto: unknown = CORR) => {
    const r = await correcao.POST(req({ correcao: texto }), ctx(id));
    return { status: r.status, corpo: await r.json() };
  };
  const consultar = async (id: string) => (await (await consulta.GET(new Request("http://localhost/x"), ctx(id))).json()).nota;

  let seq = 0;
  /** Uma nota emitida (autorizada há `horas`) da empresa e1, com o id do PlugNotas pn-<id> */
  const notaEmitida = async (horas = 1, extra: Record<string, unknown> = {}) => {
    const id = `n${++seq}`;
    await prisma.notaFiscalProduto.create({ data: {
      id, empresaId: "e1", clienteId: "c1", origem: "ORCAMENTO", naturezaNome: "Venda", serie: 1, numero: seq, destCpfCnpj: "11222333000181",
      destNome: "Escola Técnica Exemplo (fictícia)", destIndicadorIe: 9, destUf: "SP", valorProdutos: 1800, valorTotal: 1800,
      status: "CONCLUIDO", plugnotasId: `pn-${id}`, chave: "35261212345678000190550010000000011000000011", protocolo: "135260000000001",
      autorizadaEm: new Date(Date.now() - horas * 3_600_000), ...extra,
    } });
    return id;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-teste";
    delete process.env.PLUGNOTAS_API_URL;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    cancelar = await import("@/app/api/fiscal/nfe/[id]/cancelar/route");
    correcao = await import("@/app/api/fiscal/nfe/[id]/correcao/route");
    consulta = await import("@/app/api/fiscal/nfe/[id]/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190" } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Técnica Exemplo (fictícia)", cpfCnpj: "11222333000181" } });
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(() => { plug.chamadas = []; plug.respostas = {}; instalarPlug(); logar("u1", "e1"); });

  it("PERMISSÃO e ISOLAMENTO: sem Emitir NF-e, ou de outra empresa, nada vai ao PlugNotas", async () => {
    const id = await notaEmitida();
    logar("u9", "e1", "fiscal");
    expect((await pedirCancelamento(id)).status).toBe(403);
    expect((await pedirCorrecao(id)).status).toBe(403);
    logar("u2", "e2");
    expect((await pedirCancelamento(id)).status).toBe(404);
    expect((await pedirCorrecao(id)).status).toBe(404);
    expect(plug.chamadas).toHaveLength(0);
    expect((await prisma.notaFiscalProduto.findUnique({ where: { id } })).cancelamentoStatus).toBeNull();
  });

  it("cancelar: justificativa curta e prazo vencido são recusados antes de enviar", async () => {
    const id = await notaEmitida();
    expect(await pedirCancelamento(id, "curta")).toMatchObject({ status: 400, corpo: { erro: expect.stringMatching(/15 caracteres/) } });
    expect((await pedirCancelamento(id, "x".repeat(256))).status).toBe(400);
    expect((await pedirCancelamento(id, 12)).status).toBe(400);
    const velha = await notaEmitida(25);
    expect(await pedirCancelamento(velha)).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(/24 h.*devolução/) } });
    const processando = await notaEmitida(1, { status: "PROCESSANDO" });
    expect((await pedirCancelamento(processando)).status).toBe(409);
    expect(plug.chamadas).toHaveLength(0);
  });

  it("cancelar: homologado na hora vira CANCELADO com a data, o protocolo e o histórico; não cancela duas vezes", async () => {
    const id = await notaEmitida();
    plug.respostas[`GET /nfe/pn-${id}/cancelamento/status`] = { status: 200, corpo: { data: { status: "CONCLUIDO", protocolo: "135-canc", date: "2026-12-22T10:00:00Z", justificativa: JUST } } };
    const r = await pedirCancelamento(id, `  ${JUST}\n `);
    expect(r).toMatchObject({ status: 200, corpo: { nota: { status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", cancelamentoJustificativa: JUST } } });
    expect(enviados("/cancelamento")[0].json).toEqual({ justificativa: JUST });
    const n = await prisma.notaFiscalProduto.findUnique({ where: { id }, include: { eventos: true } });
    expect(n).toMatchObject({ cancelamentoProtocolo: "135-canc", canceladaPorId: "u1" });
    expect(n.canceladaEm.toISOString()).toBe("2026-12-22T10:00:00.000Z");
    expect(n.eventos.map((e: any) => `${e.tipo}:${e.status}`)).toEqual(expect.arrayContaining(["CANCELAMENTO:PENDENTE", "STATUS:CANCELADO"]));
    expect(await pedirCancelamento(id)).toMatchObject({ status: 409, corpo: { erro: "A nota já está cancelada." } });
    expect(enviados("/cancelamento")).toHaveLength(1);
  });

  it("cancelar: a SEFAZ recusa = a nota segue emitida com o motivo, e pode pedir de novo", async () => {
    const id = await notaEmitida();
    plug.respostas[`GET /nfe/pn-${id}/cancelamento/status`] = { status: 200, corpo: { data: { status: "REJEITADO", respostaSefaz: "Rejeição: NF-e já tem evento de circulação de mercadoria", justificativa: JUST } } };
    const r = await pedirCancelamento(id);
    expect(r.corpo.nota).toMatchObject({ status: "CONCLUIDO", cancelamentoStatus: "REJEITADO", cancelamentoMotivo: expect.stringMatching(/circulação/) });
    // recusa direta do PlugNotas (400) também vira REJEITADO com o motivo, sem o token
    plug.respostas[`POST /nfe/pn-${id}/cancelamento`] = { status: 400, corpo: { error: { message: "Prazo de cancelamento superior ao previsto token-sandbox-teste" } } };
    const r2 = await pedirCancelamento(id);
    expect(r2.corpo.nota).toMatchObject({ status: "CONCLUIDO", cancelamentoStatus: "REJEITADO", cancelamentoMotivo: expect.stringMatching(/Prazo de cancelamento/) });
    expect(JSON.stringify(r2.corpo)).not.toContain("token-sandbox-teste");
    expect(enviados("/cancelamento")).toHaveLength(2);
  });

  it("cancelar sem resposta: fica PENDENTE (não pede de novo), a consulta decide", async () => {
    const id = await notaEmitida();
    plug.respostas[`POST /nfe/pn-${id}/cancelamento`] = "rede";
    plug.respostas[`GET /nfe/pn-${id}/cancelamento/status`] = "rede";
    const r = await pedirCancelamento(id);
    expect(r.corpo.nota).toMatchObject({ status: "CONCLUIDO", cancelamentoStatus: "PENDENTE" });
    expect(await pedirCancelamento(id)).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(/já foi pedido/) } });
    expect((await pedirCorrecao(id)).status).toBe(409);
    expect(enviados("/cancelamento")).toHaveLength(1);
    plug.respostas[`GET /nfe/pn-${id}/cancelamento/status`] = { status: 200, corpo: { data: { status: "CONCLUIDO", protocolo: "135-x" } } };
    expect(await consultar(id)).toMatchObject({ status: "CANCELADO", cancelamentoStatus: "CONCLUIDO" });
  });

  it("dois pedidos ao mesmo tempo: um só vai ao PlugNotas", async () => {
    const id = await notaEmitida();
    plug.respostas[`GET /nfe/pn-${id}/cancelamento/status`] = { status: 200, corpo: { data: { status: "PROCESSANDO" } } };
    const [a, b] = await Promise.all([pedirCancelamento(id), pedirCancelamento(id)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(enviados("/cancelamento")).toHaveLength(1);
  });

  it("carta: sequência 1, 2; uma de cada vez; a consulta registra; recusada guarda o motivo", async () => {
    const id = await notaEmitida(48);
    plug.respostas[`POST /nfe/pn-${id}/cce`] = { status: 200, corpo: { data: { protocolo: "prot-cce" } } };
    plug.respostas[`GET /nfe/pn-${id}/cce/status`] = { status: 200, corpo: { data: { status: "PROCESSANDO", correcao: CORR } } };
    const r = await pedirCorrecao(id, `${CORR}\n`);
    expect(r.corpo.nota.correcoes).toMatchObject([{ sequencia: 1, status: "PENDENTE", correcao: CORR }]);
    expect(enviados("/cce")[0].json).toEqual({ correcao: CORR });
    // uma de cada vez
    expect(await pedirCorrecao(id, `${CORR}; volumes: 2`)).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(/anterior ainda está/) } });
    // a consulta devolve a carta de OUTRO texto: não é a nossa, segue pendente
    plug.respostas[`GET /nfe/pn-${id}/cce/status`] = { status: 200, corpo: { data: { status: "CONCLUIDO", correcao: "Outro texto qualquer de outra carta" } } };
    expect((await consultar(id)).correcoes[0].status).toBe("PENDENTE");
    plug.respostas[`GET /nfe/pn-${id}/cce/status`] = { status: 200, corpo: { data: { status: "CONCLUIDO", correcao: CORR, protocolo: "135-cce-1", date: "2026-12-22T11:00:00Z" } } };
    expect((await consultar(id)).correcoes[0]).toMatchObject({ sequencia: 1, status: "CONCLUIDO" });
    // a segunda carta (leva todas as correções); recusada pela SEFAZ
    const CORR2 = `${CORR}; volumes: 2 caixas`;
    plug.respostas[`GET /nfe/pn-${id}/cce/status`] = { status: 200, corpo: { data: { status: "REJEITADO", correcao: CORR2, mensagemErro: "Rejeição: CC-e com campo não permitido" } } };
    const r2 = await pedirCorrecao(id, CORR2);
    expect(r2.corpo.nota.correcoes[0]).toMatchObject({ sequencia: 2, status: "REJEITADO", motivo: expect.stringMatching(/não permitido/) });
    expect((await prisma.notaFiscalProdutoCce.findFirst({ where: { notaId: id, sequencia: 1 } })).protocolo).toBe("135-cce-1");
    // recusada não trava: a terceira pode ir
    plug.respostas[`GET /nfe/pn-${id}/cce/status`] = { status: 200, corpo: { data: { status: "CONCLUIDO", correcao: CORR2 } } };
    expect((await pedirCorrecao(id, CORR2)).corpo.nota.correcoes[0]).toMatchObject({ sequencia: 3, status: "CONCLUIDO" });
  });

  it("carta: depois de 30 dias, texto curto, nota cancelada = recusado sem enviar", async () => {
    const velha = await notaEmitida(24 * 31);
    expect(await pedirCorrecao(velha)).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(/30 dias/) } });
    const id = await notaEmitida();
    expect((await pedirCorrecao(id, "curta")).status).toBe(400);
    expect((await pedirCorrecao(id, "x".repeat(1001))).status).toBe(400);
    const cancelada = await notaEmitida(1, { status: "CANCELADO" });
    expect((await pedirCorrecao(cancelada)).status).toBe(409);
    expect(plug.chamadas).toHaveLength(0);
  });
});
