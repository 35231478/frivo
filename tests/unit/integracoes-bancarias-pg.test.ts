/**
 * Integrações bancárias (PR 1 de docs/boletos), PostgreSQL real e rotas reais (o Inter é simulado):
 *  - os cartões: um por banco; Inter com Conectado/Pendente/Erro e o motivo; Itaú em breve; nunca um segredo;
 *  - a conta do Frivo escolhida na gaveta: só conta ativa do Inter da própria empresa; null solta;
 *  - o aviso de pagamento: registrado no banco grava quando; falhou ou segredo novo, fica vazio;
 *  - cada empresa só vê e só muda a própria integração; quem só vê não grava;
 *  - o SQL roda por cima do schema do Prisma sem mudar nada (2x).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/integracoes-bancarias-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_integracoes_bancarias_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ webhook: null as string | null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/inter-api", () => ({
  testarConexaoInter: vi.fn(async () => ({ ok: true })),
  configurarWebhookInter: vi.fn(async () => { if (inter.webhook) throw new Error(inter.webhook); }),
}));

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const texto = await res.text();
  return { status: res.status, texto, json: texto ? JSON.parse(texto) : null };
}
const cartoes = () => chamar("integracoes/bancos", "GET");
const gravar = (corpo: unknown) => chamar("integracoes/inter", "PUT", corpo);
const itau = (metodo: string, corpo?: unknown, banco = "itau") => chamar("integracoes/bancos/[banco]", metodo, corpo, { banco });

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Integrações bancárias — cartões e gaveta (PostgreSQL real)", () => {
  let prisma: any;
  const psqlSql = (arquivo: string) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", arquivo)], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
  });
  const integ = (empresaId: string) => prisma.integracaoInter.findUnique({ where: { empresaId } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["integracoes/inter", "integracoes/bancos", "integracoes/bancos/[banco]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    const { criptografar } = await import("@/lib/crypto");
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: e, cnpj: e === "e1" ? "12345678000190" : "98765432000110", email: `${e}@x.com` } });
    }
    await prisma.contaBancaria.createMany({ data: [
      { id: "k1", empresaId: "e1", nome: "Inter PJ", codigoBanco: "077" },
      { id: "k2", empresaId: "e1", nome: "Inter reserva", codigoBanco: "077" },
      { id: "kBB", empresaId: "e1", nome: "Conta BB", codigoBanco: "001" },
      { id: "kInativa", empresaId: "e1", nome: "Inter antiga", codigoBanco: "077", ativo: false },
      { id: "kOutra", empresaId: "e2", nome: "Inter da outra", codigoBanco: "077" },
      { id: "kItau", empresaId: "e1", nome: "Itaú PJ", codigoBanco: "341" },
      { id: "kItauOutra", empresaId: "e2", nome: "Itaú da outra", codigoBanco: "341" },
    ] });
    await prisma.integracaoInter.createMany({ data: [
      { empresaId: "e1", ativo: true, ambiente: "PRODUCAO", clientId: "cid", clientSecret: criptografar("SEGREDO-DO-CLIENTE"), contaCorrente: "123",
        certificado: criptografar("nao-e-pem"), chavePrivada: criptografar("CHAVE-SECRETA"), webhookSecret: "tk-e1", contaBancariaId: "k1" },
      { empresaId: "e2", ativo: false, clientId: "cid2", webhookSecret: "tk-e2", contaBancariaId: "kOutra" },
    ] });
  }, 240_000);

  beforeEach(() => { logar(); inter.webhook = null; });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("os cartões: Inter Conectado com ambiente, conta e aviso; Itaú não configurado; nenhum segredo volta", async () => {
    const r = await cartoes();
    expect(r.status).toBe(200);
    const [i, itau] = r.json.bancos;
    expect([i.id, i.situacao.codigo, i.situacao.texto, i.ambiente, i.conta]).toEqual(["INTER", "CONECTADO", "Conectado", "PRODUCAO", { id: "k1", nome: "Inter PJ" }]);
    expect([itau.id, itau.disponivel, itau.emite, itau.situacao.codigo, itau.situacao.motivo]).toEqual(["ITAU", true, true, "PENDENTE", "Desligado até a credencial do Itaú ser informada"]);
    for (const proibido of ["SEGREDO-DO-CLIENTE", "CHAVE-SECRETA", "tk-e1", "Inter da outra", (await integ("e1")).clientSecret]) expect(r.texto).not.toContain(proibido);
  });

  it("a outra empresa vê a própria: Pendente porque falta credencial", async () => {
    logar(permissoesTotais(), "e2");
    const i = (await cartoes()).json.bancos[0];
    expect(i.situacao.codigo).toBe("PENDENTE");
    expect(i.situacao.motivo).toBe("Falta Client Secret, certificado e chave privada");
  });

  it("erro na conversa com o banco vira Erro com a causa no cartão", async () => {
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { ultimoErro: "Falha ao obter token (401)" } });
    const i = (await cartoes()).json.bancos[0];
    expect([i.situacao.codigo, i.situacao.motivo]).toEqual(["ERRO", "Falha ao obter token (401)"]);
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { ultimoErro: null } });
  });

  it("a conta do Frivo: só conta ativa do Inter da própria empresa; null solta", async () => {
    expect((await gravar({ contaBancariaId: "kOutra" })).status).toBe(404);
    expect((await gravar({ contaBancariaId: "kBB" })).json.erro).toBe("Escolha uma conta do Banco Inter (077).");
    expect((await gravar({ contaBancariaId: "kInativa" })).status).toBe(400);
    expect((await integ("e1")).contaBancariaId).toBe("k1");
    expect((await gravar({ contaBancariaId: "k2" })).status).toBe(200);
    expect((await integ("e1")).contaBancariaId).toBe("k2");
    expect((await gravar({ contaBancariaId: null })).status).toBe(200);
    expect((await integ("e1")).contaBancariaId).toBeNull();
    expect((await cartoes()).json.bancos[0].conta).toBeNull();
    expect((await integ("e2")).contaBancariaId).toBe("kOutra");
  });

  it("aviso de pagamento: registrado grava quando; falhou fica vazio e o cartão mostra o erro", async () => {
    expect((await gravar({ ambiente: "PRODUCAO" })).json.registradoNoInter).toBe(true);
    expect((await integ("e1")).webhookRegistradoEm).toBeInstanceOf(Date);
    expect((await chamar("integracoes/inter", "GET")).json.webhookRegistradoEm).not.toBeNull();
    inter.webhook = "Falha ao configurar webhook (403)";
    expect((await gravar({ regerarWebhook: true })).json.registradoNoInter).toBe(false);
    expect((await integ("e1")).webhookRegistradoEm).toBeNull();
    expect((await cartoes()).json.bancos[0].situacao.codigo).toBe("ERRO");
  });

  it("quem só vê lê os cartões e não grava", async () => {
    logar(montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await cartoes()).status).toBe(200);
    expect((await gravar({ contaBancariaId: "k1" })).status).toBe(403);
    logar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await cartoes()).status).toBe(403);
  });

  it("o SQL roda por cima do schema do Prisma sem mudar nada (2x)", async () => {
    const antes = await prisma.integracaoInter.findMany({ orderBy: { empresaId: "asc" } });
    psqlSql("2027-06-06_integracao_bancaria_aviso_registrado.sql");
    psqlSql("2027-06-06_integracao_bancaria_aviso_registrado.sql");
    expect(await prisma.integracaoInter.findMany({ orderBy: { empresaId: "asc" } })).toEqual(antes);
  });

  describe("Itaú (integracoes_bancarias)", () => {
    const reg = (empresaId = "e1") => prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: "ITAU" } } });

    it("salva cifrado por empresa; nada de segredo volta; completo e desligado fica Pendente: Desligado", async () => {
      expect((await itau("GET")).json.situacaoBanco.motivo).toBe("Desligado até a credencial do Itaú ser informada");
      const r = await itau("PUT", { ambiente: "SANDBOX", clientId: "cid-itau", clientSecret: "SEGREDO-ITAU", agencia: "1234", conta: "567890", carteira: "109", contaBancariaId: "kItau" });
      expect(r.status).toBe(200);
      const salvo = await reg();
      expect(salvo.clientSecret).not.toContain("SEGREDO-ITAU");
      const { descriptografar, criptografar } = await import("@/lib/crypto");
      expect(descriptografar(salvo.clientSecret)).toBe("SEGREDO-ITAU");
      expect((await itau("GET")).json.situacaoBanco.motivo).toBe("Falta certificado e chave privada");
      // O certificado de verdade é conferido no envio (o PUT recusa o ilegível); aqui entra direto, já cifrado
      await prisma.integracaoBancaria.update({ where: { id: salvo.id }, data: { certificado: criptografar("CERT"), chavePrivada: criptografar("CHAVE-ITAU") } });
      const g = await itau("GET");
      expect([g.json.situacaoBanco.codigo, g.json.situacaoBanco.texto, g.json.temClientSecret, g.json.contaBancariaId]).toEqual(["PENDENTE", "Pendente", true, "kItau"]);
      expect(g.json.situacaoBanco.motivo).toBe("Desligado");
      expect(g.json.contas.map((c: any) => c.id)).toEqual(["kItau"]);
      for (const proibido of ["SEGREDO-ITAU", "CHAVE-ITAU", salvo.clientSecret]) expect(g.texto).not.toContain(proibido);
      const cartao = (await cartoes()).json.bancos[1];
      expect([cartao.situacao.codigo, cartao.ambiente, cartao.conta]).toEqual(["PENDENTE", "SANDBOX", { id: "kItau", nome: "Itaú PJ" }]);
      expect((await cartoes()).texto).not.toContain("SEGREDO-ITAU");
    });

    it("liga em modo teste sem falar com o banco (o aviso só é registrado em Produção); o adaptador do Itaú entra na interface única", async () => {
      expect((await itau("PUT", { ativo: true })).json).toEqual({ ok: true });
      expect((await reg()).ativo).toBe(true);
      // O adaptador do Itaú entra na interface única; o boleto do Itaú vai ao Itaú, o sem banco ao Inter
      const { adaptador, adaptadores, adaptadorDoBoleto } = await import("@/lib/bancos");
      expect(adaptadores().map((a) => a.id)).toEqual(["INTER", "ITAU"]);
      expect(adaptador("ITAU")?.id).toBe("ITAU");
      expect([adaptadorDoBoleto("ITAU").id, adaptadorDoBoleto(null).id]).toEqual(["ITAU", "INTER"]);
      expect((await itau("PUT", { ativo: false })).json).toEqual({ ok: true });
    });

    it("a conta de recebimento: só conta ativa do Itaú da própria empresa; o beneficiário só com números; certificado ilegível recusado", async () => {
      expect((await itau("PUT", { contaBancariaId: "kItauOutra" })).status).toBe(404);
      expect((await itau("PUT", { contaBancariaId: "k1" })).json.erro).toBe("Escolha uma conta do Itaú (341).");
      expect((await itau("PUT", { agencia: "12a4" })).status).toBe(400);
      expect((await itau("PUT", { certificado: "nao-e-pem" })).status).toBe(400);
      expect((await reg()).contaBancariaId).toBe("kItau");
      expect((await reg()).agencia).toBe("1234");
    });

    it("a outra empresa não vê a do e1; o Inter não passa por esta rota; banco desconhecido = 404", async () => {
      logar(permissoesTotais(), "e2");
      const g = await itau("GET");
      expect([g.json.situacaoBanco.motivo, g.json.clientId, g.json.contas.map((c: any) => c.id)]).toEqual(["Desligado até a credencial do Itaú ser informada", "", ["kItauOutra"]]);
      expect(await reg("e2")).toBeNull();
      logar();
      expect((await itau("GET", undefined, "inter")).status).toBe(404);
      expect((await itau("PUT", { clientId: "x" }, "inter")).status).toBe(404);
      expect((await itau("GET", undefined, "bradesco")).status).toBe(404);
      expect((await integ("e1")).clientId).toBe("cid");
    });

    it("quem só vê lê e não grava; sem Configurações, nem lê", async () => {
      logar(montarPermissoes({ configuracoes: ["visualizar"] }));
      expect((await itau("GET")).status).toBe(200);
      expect((await itau("PUT", { clientId: "outro" })).status).toBe(403);
      expect((await itau("POST")).status).toBe(403);
      logar(montarPermissoes({ financeiro: ["visualizar"] }));
      expect((await itau("GET")).status).toBe(403);
      logar();
      expect((await reg()).clientId).toBe("cid-itau");
    });

    it("o SQL da tabela nova roda por cima do schema do Prisma sem mudar nada (2x)", async () => {
      const antes = await prisma.integracaoBancaria.findMany({ orderBy: { id: "asc" } });
      psqlSql("2027-06-08_integracoes_bancarias.sql");
      psqlSql("2027-06-08_integracoes_bancarias.sql");
      expect(await prisma.integracaoBancaria.findMany({ orderBy: { id: "asc" } })).toEqual(antes);
    });
  });
});
