/**
 * Integração bancária (Configurações), PostgreSQL real e rotas reais (o Inter é simulado):
 *  - a leitura traz a conta do boleto, as contas ativas, a situação, o último aviso e o último erro, e nunca um segredo;
 *  - Testar conexão que falha deixa "Com erro" com a causa; o próximo teste que dá certo limpa;
 *  - o aviso do banco (webhook) grava quando e o quê ("boleto pago CR-…"); a conferência que falha vira erro;
 *  - a conferência de todos os boletos: todos falharam = erro; algum deu certo = limpa;
 *  - cada empresa só vê e só muda a própria integração;
 *  - o SQL roda por cima do schema do Prisma sem mudar nada (2x).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/integracao-bancaria-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_integracao_bancaria_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ teste: { ok: true } as { ok: boolean; erro?: string }, situacao: "RECEBIDO", falha: null as string | null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/inter-api", () => ({
  testarConexaoInter: vi.fn(async () => inter.teste),
  configurarWebhookInter: vi.fn(async () => {}),
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  consultarBoletoInter: vi.fn(async () => {
    if (inter.falha) throw new Error(inter.falha);
    return { cobranca: { situacao: inter.situacao, dataSituacao: "2026-12-08", valorTotalRecebido: 100 } };
  }),
}));

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, texto: await res.text() };
}
const ler = async () => { const r = await chamar("integracoes/inter", "GET"); return { status: r.status, json: JSON.parse(r.texto), texto: r.texto }; };
const testar = () => chamar("integracoes/inter", "POST");
const avisar = (token: string, corpo: unknown) => chamar("webhooks/inter", "POST", corpo, `?token=${token}`);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Integração bancária — situação, avisos e erros (PostgreSQL real)", () => {
  let prisma: any;
  const psqlSql = (arquivo: string) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", arquivo)], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
  });
  const integ = (empresaId: string) => prisma.integracaoInter.findUnique({ where: { empresaId }, select: { ultimoErro: true, ultimoErroEm: true, ultimoAvisoTexto: true, ultimoAvisoEm: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    // O CI não tem segredo no ambiente: o do teste cifra o Client Secret de mentira
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["integracoes/inter", "webhooks/inter"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    const { criptografar } = await import("@/lib/crypto");
    for (const [e, nome] of [["e1", "Clima Total"], ["e2", "Outra"]]) {
      await prisma.empresa.create({ data: { id: e, nome, cnpj: e === "e1" ? "12345678000190" : "98765432000110", email: `${e}@x.com` } });
      await prisma.usuario.create({ data: { id: e === "e1" ? "u1" : "u2", empresaId: e, nome: "Ana", email: `${e}-a@x.com`, senha: "x" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Hospital", cpfCnpj: "11222333000181" } });
    }
    await prisma.contaBancaria.createMany({ data: [
      { id: "k1", empresaId: "e1", nome: "Inter PJ", codigoBanco: "077", banco: "Banco Inter", padrao: true },
      { id: "k2", empresaId: "e1", nome: "Conta principal", codigoBanco: "001", banco: "Banco do Brasil" },
      { id: "k3", empresaId: "e1", nome: "Antiga", codigoBanco: "341", banco: "Itaú", ativo: false },
      { id: "kOutra", empresaId: "e2", nome: "Inter da outra", codigoBanco: "077", banco: "Banco Inter" },
    ] });
    await prisma.integracaoInter.createMany({ data: [
      { empresaId: "e1", ativo: true, ambiente: "PRODUCAO", clientId: "cid", clientSecret: criptografar("SEGREDO-DO-CLIENTE"), webhookSecret: "tk-e1", contaBancariaId: "k1" },
      { empresaId: "e2", ativo: true, clientSecret: criptografar("SEGREDO-DA-OUTRA"), webhookSecret: "tk-e2", contaBancariaId: "kOutra" },
    ] });
  }, 240_000);

  beforeEach(() => { logar(); inter.teste = { ok: true }; inter.situacao = "RECEBIDO"; inter.falha = null; });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a leitura: conta do boleto, contas ativas (a padrão primeiro), situação Ligada, sem aviso nem erro; nenhum segredo volta", async () => {
    const r = await ler();
    expect(r.status).toBe(200);
    expect(r.json.contaBancariaId).toBe("k1");
    expect(r.json.contas).toEqual([
      { id: "k1", nome: "Inter PJ", banco: "077 · Banco Inter", codigoBanco: "077" },
      { id: "k2", nome: "Conta principal", banco: "001 · Banco do Brasil", codigoBanco: "001" },
    ]);
    expect(r.json.situacao).toEqual({ codigo: "LIGADA", tom: "ok", texto: "Ligada" });
    expect([r.json.ultimoAviso, r.json.ultimoErro, r.json.temClientSecret]).toEqual([null, null, true]);
    const salvo = (await prisma.integracaoInter.findUnique({ where: { empresaId: "e1" } })).clientSecret;
    for (const proibido of ["SEGREDO-DO-CLIENTE", salvo, "tk-e1", "SEGREDO-DA-OUTRA", "Inter da outra"]) expect(r.texto).not.toContain(proibido);
  });

  it("Testar conexão: falha deixa 'Com erro' com a causa; o próximo teste que dá certo limpa; quem só vê não testa", async () => {
    inter.teste = { ok: false, erro: "Falha ao obter token (401): credencial inválida" };
    expect((await testar()).status).toBe(200);
    const comErro = await ler();
    expect(comErro.json.situacao).toEqual({ codigo: "ERRO", tom: "atrasado", texto: "Com erro", causa: "Falha ao obter token (401): credencial inválida" });
    expect(comErro.json.ultimoErro.texto).toBe("Falha ao obter token (401): credencial inválida");
    expect(Number.isNaN(Date.parse(comErro.json.ultimoErro.em))).toBe(false);
    expect((await integ("e2")).ultimoErro).toBeNull();

    logar(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await testar()).status).toBe(403);
    expect((await ler()).status).toBe(200);

    logar();
    inter.teste = { ok: true };
    await testar();
    const limpo = await ler();
    expect([limpo.json.situacao.codigo, limpo.json.ultimoErro]).toEqual(["LIGADA", null]);
  });

  it("aviso do banco: grava quando e o quê; a conferência que falha vira erro com a causa; outra empresa não é mexida", async () => {
    await prisma.contaReceber.create({ data: {
      id: "cr1", empresaId: "e1", clienteId: "c-e1", numero: "CR-939", descricao: "Mensalidade", valor: 100, status: "A_RECEBER",
      dataVencimento: new Date("2026-12-10T00:00:00Z"), boletoId: "cs-939", boletoStatus: "EMITIDO",
    } });
    const r = await avisar("tk-e1", { codigoSolicitacao: "cs-939", situacao: "RECEBIDO" });
    expect(r.status).toBe(200);
    const depois = await integ("e1");
    expect(depois.ultimoAvisoTexto).toBe("boleto pago CR-939");
    expect(depois.ultimoAvisoEm).not.toBeNull();
    expect((await ler()).json.ultimoAviso.texto).toBe("boleto pago CR-939");
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).boletoStatus).toBe("PAGO");

    await prisma.contaReceber.create({ data: {
      id: "cr2", empresaId: "e1", clienteId: "c-e1", numero: "CR-940", descricao: "Mensalidade", valor: 100, status: "A_RECEBER",
      dataVencimento: new Date("2026-12-10T00:00:00Z"), boletoId: "cs-940", boletoStatus: "EMITIDO",
    } });
    inter.falha = "certificado vencido";
    await avisar("tk-e1", { codigoSolicitacao: "cs-940" });
    expect(await integ("e1")).toMatchObject({ ultimoErro: "certificado vencido", ultimoAvisoTexto: "aviso conferido CR-940" });
    expect(await integ("e2")).toMatchObject({ ultimoErro: null, ultimoAvisoTexto: null });

    // Token de outra empresa não acha a conta da e1: nada muda na e2
    inter.falha = null;
    await avisar("tk-e2", { codigoSolicitacao: "cs-940" });
    expect(await integ("e2")).toMatchObject({ ultimoErro: null, ultimoAvisoTexto: null });
  });

  it("conferência de todos os boletos: todos falharam = erro com a causa; algum deu certo = limpa", async () => {
    const { conferirBoletosEmAberto } = await import("@/lib/financeiro/boleto-conferir-server");
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { ultimoErro: null, ultimoErroEm: null } });
    inter.falha = "Banco fora do ar (503)";
    expect(await conferirBoletosEmAberto("e1")).toMatchObject({ total: 1, erros: 1 });
    expect((await integ("e1")).ultimoErro).toBe("Banco fora do ar (503)");
    expect((await ler()).json.situacao.codigo).toBe("ERRO");

    inter.falha = null;
    inter.situacao = "A_RECEBER";
    expect(await conferirBoletosEmAberto("e1")).toMatchObject({ total: 1, erros: 0 });
    expect((await integ("e1")).ultimoErro).toBeNull();
    // Sem boleto em aberto na e2: nada registrado
    expect(await conferirBoletosEmAberto("e2")).toMatchObject({ total: 0 });
    expect(await integ("e2")).toMatchObject({ ultimoErro: null, ultimoErroEm: null });
  });

  it("cada empresa vê só a sua: e2 lê a própria conta, sem as contas nem o aviso da e1", async () => {
    logar(permissoesTotais(), "e2");
    const r = await ler();
    expect(r.json.contaBancariaId).toBe("kOutra");
    expect(r.json.contas.map((c: any) => c.id)).toEqual(["kOutra"]);
    expect([r.json.ultimoAviso, r.json.ultimoErro]).toEqual([null, null]);
    expect(r.texto).not.toContain("CR-939");
  });

  it("o SQL roda por cima do schema do Prisma sem mudar nada (2x) e não toca nas linhas", async () => {
    const colunas = async () => (await prisma.$queryRawUnsafe(
      `SELECT column_name::text || ':' || data_type::text || ':' || is_nullable::text AS c FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'integracoes_inter' ORDER BY column_name`,
    ) as { c: string }[]).map((x) => x.c);
    const linhas = async () => JSON.stringify(await prisma.integracaoInter.findMany({ orderBy: { empresaId: "asc" } }));
    const [antesC, antesL] = [await colunas(), await linhas()];
    expect(antesC).toEqual(expect.arrayContaining([
      "ultimo_aviso_em:timestamp without time zone:YES", "ultimo_aviso_texto:text:YES", "ultimo_erro:text:YES", "ultimo_erro_em:timestamp without time zone:YES",
    ]));
    psqlSql("2027-05-13_integracao_bancaria_avisos.sql");
    psqlSql("2027-05-13_integracao_bancaria_avisos.sql");
    expect(await colunas()).toEqual(antesC);
    expect(await linhas()).toEqual(antesL);
  });
});
