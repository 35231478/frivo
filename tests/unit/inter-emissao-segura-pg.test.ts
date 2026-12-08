/**
 * Boleto do Inter — emissão segura, PostgreSQL real e a rota real (o Inter é simulado):
 *  - nada de endereço inventado: faltando CEP, endereço, cidade, UF ou documento, o boleto não sai, a tela
 *    diz o que completar e nada vai ao banco;
 *  - o pagador vai ao banco com os dados do cadastro (número e bairro vazios não viram "S/N" nem "Centro");
 *  - boleto órfão: o banco emitiu e a gravação falhou — grava fora da transação; não deu, cancela no
 *    banco; nem isso, a mensagem traz o código para cancelar à mão.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/inter-emissao-segura-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inter_emissao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
const inter = vi.hoisted(() => ({ n: 0, prefixo: "cs", emitidos: [] as any[], cancelados: [] as string[], cancelarFalha: false }));
const evento = vi.hoisted(() => ({ falharNaTransacao: false }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/inter-api", () => ({
  carregarConfigInter: vi.fn(async () => ({ ativo: true, config: {} })),
  emitirBoletoInter: vi.fn(async (_e: string, d: any) => {
    inter.emitidos.push(d);
    return { codigoSolicitacao: `${inter.prefixo}-${++inter.n}`, nossoNumero: `nn-${inter.n}`, codigoBarras: "0779", linhaDigitavel: "07790 LINHA" };
  }),
  cancelarBoletoInter: vi.fn(async (_e: string, cs: string) => {
    if (inter.cancelarFalha) throw new Error("fora do ar");
    inter.cancelados.push(cs);
  }),
  consultarBoletoInter: vi.fn(async () => ({})),
  alterarVencimentoBoletoInter: vi.fn(async () => {}),
}));
// A gravação do evento falha dentro da transação (a transação inteira volta); fora dela, grava
vi.mock("@/lib/financeiro/conta-receber-server", async (orig) => {
  const real = await orig<typeof import("@/lib/financeiro/conta-receber-server")>();
  return {
    ...real,
    registrarEventoCR: vi.fn(async (e: any, db?: any) => {
      if (evento.falharNaTransacao && db) { evento.falharNaTransacao = false; throw new Error("tempo da transação esgotado"); }
      return real.registrarEventoCR(e, db);
    }),
  };
});

const logar = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
}

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Boleto do Inter — emissão segura (PostgreSQL real)", () => {
  let prisma: any;
  const novaConta = async (clienteId: string) => {
    const r = await chamar("contas-receber", "POST", {}, { clienteId, descricao: "Manutenção", valor: 700, dataVencimento: "2026-12-20" });
    expect(r.status).toBe(201);
    return r.json.id as string;
  };
  const emitir = (id: string) => chamar("contas-receber/[id]/boleto", "POST", { id }, { vencimento: "2026-12-20" });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-18_contas_receber_parcelas.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    // O banco de dados recusa gravar boletos de código "recusa-..." (simula a queda depois que o banco emitiu)
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `
      CREATE FUNCTION "${SCHEMA}".recusa_boleto() RETURNS trigger AS $$
      BEGIN IF NEW.boleto_id LIKE 'recusa-%' THEN RAISE EXCEPTION 'gravacao recusada'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql;
      CREATE TRIGGER recusa_boleto BEFORE UPDATE ON "${SCHEMA}".contas_receber FOR EACH ROW EXECUTE FUNCTION "${SCHEMA}".recusa_boleto();
    `], { stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["contas-receber", "contas-receber/[id]/boleto"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [
      { id: "cOk", empresaId: "e1", nome: "Hospital", nomeFantasia: "Hospital Central", cpfCnpj: "11.222.333/0001-81", cep: "74000-000", endereco: "Av. Goiás", cidade: "Goiânia", estado: "go" },
      { id: "cSem", empresaId: "e1", nome: "Escola", cpfCnpj: "11444777000161", cidade: "Goiânia" },
    ] });
    await prisma.integracaoInter.create({ data: { empresaId: "e1", ativo: true } });
  }, 240_000);

  beforeEach(() => {
    inter.emitidos = []; inter.cancelados = []; inter.cancelarFalha = false; inter.prefixo = "cs";
    evento.falharNaTransacao = false;
    logar();
  });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("cadastro incompleto: o boleto não sai, a tela diz o que completar e nada vai ao banco", async () => {
    const id = await novaConta("cSem");
    const r = await emitir(id);
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe("Complete o cadastro do cliente para emitir o boleto: CEP, endereço, UF.");
    expect(inter.emitidos).toEqual([]);
    const c = await prisma.contaReceber.findUnique({ where: { id } });
    expect(c.boletoId).toBeNull();
    expect(c.boletoStatus).toBeNull();
  });

  it("cadastro completo: o pagador vai com os dados do cadastro, sem número e bairro inventados", async () => {
    const id = await novaConta("cOk");
    const r = await emitir(id);
    expect(r.status).toBe(201);
    expect(inter.emitidos).toHaveLength(1);
    const p = inter.emitidos[0].pagador;
    expect(p).toMatchObject({ nome: "Hospital Central", cpfCnpj: "11.222.333/0001-81", cep: "74000-000", endereco: "Av. Goiás", cidade: "Goiânia", uf: "go" });
    expect(p.numero).toBeUndefined();
    expect(p.bairro).toBeUndefined();
  });

  it("órfão: a transação falha depois do banco emitir; grava fora dela e o boleto não se perde", async () => {
    const id = await novaConta("cOk");
    evento.falharNaTransacao = true;
    const r = await emitir(id);
    expect(r.status).toBe(201);
    const c = await prisma.contaReceber.findUnique({ where: { id } });
    expect(c.boletoId).toBe(`cs-${inter.n}`);
    expect(c.boletoStatus).toBe("EMITIDO");
    expect(c.boletoLinhaDigitavel).toBe("07790 LINHA");
    expect(inter.cancelados).toEqual([]);
    expect(await prisma.contaReceberEvento.count({ where: { contaReceberId: id, tipo: "BOLETO_EMITIDO" } })).toBe(1);
  });

  it("órfão: não grava de jeito nenhum; cancela no banco e pede para emitir de novo", async () => {
    const id = await novaConta("cOk");
    inter.prefixo = "recusa";
    const r = await emitir(id);
    expect(r.status).toBe(500);
    expect(r.json.erro).toBe("O banco emitiu o boleto, mas o sistema não conseguiu gravar. O boleto foi cancelado no banco: emita de novo.");
    expect(inter.cancelados).toEqual([`recusa-${inter.n}`]);
    expect((await prisma.contaReceber.findUnique({ where: { id } })).boletoId).toBeNull();
  });

  it("órfão: nem grava nem cancela; a mensagem traz o código do boleto no banco", async () => {
    const id = await novaConta("cOk");
    inter.prefixo = "recusa";
    inter.cancelarFalha = true;
    const r = await emitir(id);
    expect(r.status).toBe(500);
    expect(r.json.erro).toContain(`Cancele no Internet Banking do Inter o boleto de código recusa-${inter.n} antes de emitir de novo.`);
    expect((await prisma.contaReceber.findUnique({ where: { id } })).boletoId).toBeNull();
  });
});
