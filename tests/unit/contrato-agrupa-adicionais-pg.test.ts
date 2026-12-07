/**
 * "Agrupa adicionais na fatura" no contrato, num PostgreSQL real:
 *  - os dois arquivos de SQL rodados de verdade (duas vezes cada): a coluna nasce nula e vazia; a cópia preenche só
 *    os contratos vazios com o valor do cliente e não troca o que já foi escolhido;
 *  - a fatura única do mês (gerarMedicaoDeContratos) lê a opção do contrato e, com o contrato vazio, a do cliente.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-agrupa-adicionais-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const COLUNA = path.join(RAIZ, "prisma/sql/2027-05-01_contrato_agrupa_adicionais.sql");
const COPIA = path.join(RAIZ, "prisma/sql/2027-05-01_contrato_agrupa_adicionais_copiar.sql");

describe.skipIf(!URL_PG)("SQL: agrupa adicionais no contrato (PostgreSQL real)", () => {
  const SCHEMA = `teste_agrupa_sql_${process.pid}`;
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  const sql = (q: string) => psql(["-c", q]);

  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "agrupa_adicionais" BOOLEAN NOT NULL DEFAULT false);
      CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "cliente_id" TEXT NOT NULL REFERENCES "clientes"("id"));
      INSERT INTO "clientes" VALUES ('cSim', true), ('cNao', false);
      INSERT INTO "contratos" VALUES ('k1', 'cSim'), ('k2', 'cNao'), ('k3', 'cSim');
    `);
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("a coluna nasce nula e vazia (rodando 2x); a cópia preenche só os vazios e não troca o escolhido (rodando 2x)", () => {
    psql(["-f", COLUNA]);
    psql(["-f", COLUNA]);
    expect(sql(`SELECT is_nullable || '|' || COALESCE(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'contratos' AND column_name = 'agrupa_adicionais'`)).toBe("YES|-");
    expect(sql(`SELECT count(*) FROM contratos WHERE agrupa_adicionais IS NOT NULL`)).toBe("0");
    // k3 já escolheu no contrato (diferente do cliente): a cópia não troca
    sql(`UPDATE contratos SET agrupa_adicionais = false WHERE id = 'k3'`);
    psql(["-f", COPIA]);
    psql(["-f", COPIA]);
    expect(sql(`SELECT string_agg(id || '=' || agrupa_adicionais::text, ',' ORDER BY id) FROM contratos`)).toBe("k1=true,k2=false,k3=false");
    expect(sql(`SELECT string_agg(id || '=' || agrupa_adicionais::text, ',' ORDER BY id) FROM clientes`)).toBe("cNao=false,cSim=true");
  });
});

describe.skipIf(!URL_PG)("Fatura única: agrupa adicionais pelo contrato (PostgreSQL real)", () => {
  const SCHEMA = `teste_agrupa_fat_${process.pid}`;
  let prisma: any;
  let gerar: typeof import("@/lib/faturamento/medicao-contrato-server").gerarMedicaoDeContratos;
  let n = 0;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ gerarMedicaoDeContratos: gerar } = await import("@/lib/faturamento/medicao-contrato-server"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /** Cliente de fatura única com um contrato e um orçamento aprovado ainda não faturado; devolve os orçamentos na fatura */
  async function faturaDoMes(clienteAgrupa: boolean, contratoAgrupa: boolean | null) {
    const k = ++n;
    const cliente = await prisma.cliente.create({ data: {
      id: `c${k}`, empresaId: "e1", nome: `Rede ${k}`, cpfCnpj: `1122233300${String(k).padStart(4, "0")}`,
      tipoFaturamento: "FATURA_UNICA", agrupaAdicionais: clienteAgrupa,
    } });
    const contrato = await prisma.contrato.create({ data: {
      id: `ct${k}`, empresaId: "e1", clienteId: cliente.id, numero: `CT-${k}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO",
      valorMensal: 1000, dataInicio: new Date("2026-01-01T12:00:00Z"), agrupaAdicionais: contratoAgrupa,
    } });
    const orc = await prisma.orcamento.create({ data: {
      empresaId: "e1", codigo: `ORC-${k}`, nome: "Troca de compressor", clienteId: cliente.id, criadoPorId: "uA", status: "APROVADO",
      totalGeral: 300, totalServicos: 300, tokenPublico: `tok-${k}`,
    } });
    const r = await gerar({ empresaId: "e1", cliente, contratos: [contrato], ano: 2026, mes: 11 });
    expect(r.status).toBe("criada");
    const itens = await prisma.medicaoItem.findMany({ where: { medicao: { clienteId: cliente.id } } });
    return { orc, orcamentos: itens.map((i: any) => i.orcamentoId).filter(Boolean) };
  }

  it("contrato vazio: vale o cliente (o comportamento de hoje, nos dois sentidos)", async () => {
    const sim = await faturaDoMes(true, null);
    expect(sim.orcamentos).toEqual([sim.orc.id]);
    const nao = await faturaDoMes(false, null);
    expect(nao.orcamentos).toEqual([]);
  });

  it("contrato preenchido: vale o contrato, mesmo diferente do cliente", async () => {
    const naoNoContrato = await faturaDoMes(true, false);
    expect(naoNoContrato.orcamentos).toEqual([]);
    const simNoContrato = await faturaDoMes(false, true);
    expect(simNoContrato.orcamentos).toEqual([simNoContrato.orc.id]);
  });
});
