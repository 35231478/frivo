/**
 * Cadastro de contas bancárias, PostgreSQL real e rotas reais:
 *  - banco escolhido na lista (o nome sai da lista pelo código; código fora da lista = erro no campo); conta antiga
 *    com o banco digitado continua aceita;
 *  - uma conta padrão por empresa (marcar uma desmarca as outras da MESMA empresa); inativa não vira padrão;
 *  - saldo = saldo inicial + recebimentos desde a data (com juros e multa, menos desconto; estorno fora), pela regra
 *    única de lib/financeiro/movimentos (o resto do saldo: fluxo-extrato-f1-saldo-pg);
 *  - excluir: bloqueado com movimento ou com boleto ligado; sem nada, apaga; outra empresa = 404;
 *  - "Emite boleto": só "Configurações › Gerenciar", só Banco Inter, uma conta por empresa; liga cria a integração
 *    desligada; inativar a conta com boleto ligado é bloqueado; a baixa do boleto usa a conta ligada;
 *  - os dois arquivos de SQL rodam por cima do schema do Prisma sem mudar nada (2x).
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/contas-bancarias-cadastro-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_contas_bancarias_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const criar = (corpo: Record<string, unknown>) => chamar("cadastros/[entidade]", "POST", { entidade: "contas-bancarias" }, corpo);
const editar = (id: string, corpo: Record<string, unknown>) => chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "contas-bancarias", id }, corpo);
const excluir = (id: string) => chamar("contas-bancarias/[id]", "DELETE", { id });
const boleto = (id: string, emite: boolean) => chamar("contas-bancarias/[id]/boleto", "PUT", { id }, { emite });
const listar = async () => (await chamar("cadastros/[entidade]", "GET", { entidade: "contas-bancarias" }, undefined, "?pagina=1&por=50&ativo=todos")).json.itens as any[];

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Contas bancárias — cadastro (PostgreSQL real)", () => {
  let prisma: any;
  const psqlSql = (arquivo: string) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", arquivo)], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["cadastros/[entidade]", "cadastros/[entidade]/[id]", "contas-bancarias/[id]", "contas-bancarias/[id]/boleto"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    await prisma.contaBancaria.create({ data: { id: "kOutra", empresaId: "e2", nome: "Padrão da outra", codigoBanco: "077", padrao: true } });
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("banco da lista: o nome vem da lista; código fora da lista é erro no campo; o banco digitado das contas antigas segue aceito", async () => {
    const r = await criar({ nome: "Inter principal", codigoBanco: "077", agencia: "0001", conta: "1234567-8", saldoInicial: "1.000,50", saldoInicialEm: "2026-11-01", padrao: true });
    expect(r.status).toBe(201);
    const c = await prisma.contaBancaria.findUnique({ where: { id: r.json.id } });
    expect([c.codigoBanco, c.banco, Number(c.saldoInicial), c.saldoInicialEm.toISOString().slice(0, 10), c.padrao]).toEqual(["077", "Banco Inter", 1000.5, "2026-11-01", true]);

    const fora = await criar({ nome: "Banco que não existe", codigoBanco: "999" });
    expect(fora.status).toBe(400);
    expect(fora.json.campos?.codigoBanco ?? fora.json.erro).toMatch(/Escolha o banco na lista/);

    const antiga = await criar({ nome: "Bradesco antiga", banco: "Bradesco (237)" });
    expect(antiga.status).toBe(201);
    expect(await prisma.contaBancaria.findUnique({ where: { id: antiga.json.id }, select: { banco: true, codigoBanco: true } })).toEqual({ banco: "Bradesco (237)", codigoBanco: null });
    // Escolher na lista depois troca o nome pelo da lista
    await editar(antiga.json.id, { codigoBanco: "237" });
    expect(await prisma.contaBancaria.findUnique({ where: { id: antiga.json.id }, select: { banco: true, codigoBanco: true } })).toEqual({ banco: "Bradesco", codigoBanco: "237" });
  });

  it("uma conta padrão por empresa: marcar outra desmarca a anterior só na mesma empresa; inativa não vira padrão", async () => {
    const a = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Inter principal" } });
    const b = await criar({ nome: "Itaú", codigoBanco: "341", padrao: true });
    const padroes = async () => (await prisma.contaBancaria.findMany({ where: { padrao: true }, orderBy: { nome: "asc" }, select: { nome: true } })).map((x: any) => x.nome);
    expect(await padroes()).toEqual(["Itaú", "Padrão da outra"]);
    await editar(a.id, { padrao: true });
    expect(await padroes()).toEqual(["Inter principal", "Padrão da outra"]);
    const { contaPadraoDaEmpresa } = await import("@/lib/financeiro/contas-bancarias-server");
    expect(await contaPadraoDaEmpresa("e1")).toBe(a.id);

    await editar(b.json.id, { ativo: false });
    const r = await editar(b.json.id, { padrao: true });
    expect(r.status).toBe(400);
    expect(r.json.erro).toMatch(/inativa não pode ser a padrão/);
    await editar(b.json.id, { ativo: true });
  });

  it("saldo = inicial + o que entrou desde a data (juros e multa somam, desconto tira, estorno fica fora); total das ativas", async () => {
    const a = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Inter principal" } });
    const cr = await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "x", valor: 900, status: "RECEBIDO", contaBancariaId: a.id } });
    const rec = (dados: Record<string, unknown>) => prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: cr.id, contaBancariaId: a.id, ...dados } });
    await rec({ valor: 500, jurosMulta: 10, desconto: 0, data: new Date("2026-11-10T00:00:00Z") });
    await rec({ valor: 400, jurosMulta: 0, desconto: 5.5, data: new Date("2026-11-01T00:00:00Z") });
    await rec({ valor: 999, data: new Date("2026-10-31T00:00:00Z") }); // antes do saldo inicial
    await rec({ valor: 777, data: new Date("2026-11-12T00:00:00Z"), estornadoEm: new Date() });

    const linha = (await listar()).find((i) => i.id === a.id);
    expect([linha.saldo, linha.movimentos, linha.boleto]).toEqual([1905, 5, null]);
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    const s = await saldosDaEmpresa("e1");
    expect([s.ativas, s.emBranco, s.total]).toEqual([1905, 0, 1905]);
    expect((await saldosDaEmpresa("e2")).ativas).toBe(0);
  });

  it("excluir: com movimento é bloqueado (inativar); sem nada apaga; de outra empresa = 404; sem permissão = 403", async () => {
    const a = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Inter principal" } });
    const r = await excluir(a.id);
    expect(r.status).toBe(409);
    expect(r.json.erro).toBe("Excluir bloqueado: 1 cobrança usa esta conta e 4 recebimentos caíram nela. Inative para tirá-la dos lançamentos novos.");

    expect((await excluir("kOutra")).status).toBe(404);
    expect(await prisma.contaBancaria.count({ where: { id: "kOutra" } })).toBe(1);

    const vazia = await criar({ nome: "Cadastrada por engano", codigoBanco: "001" });
    logar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await excluir(vazia.json.id)).status).toBe(403);
    logar();
    expect((await excluir(vazia.json.id)).status).toBe(200);
    expect(await prisma.contaBancaria.count({ where: { id: vazia.json.id } })).toBe(0);
  });

  it("Emite boleto: só quem configura o banco, só Inter, uma conta por empresa; trava inativar e excluir; a baixa usa a conta ligada", async () => {
    const inter2 = await criar({ nome: "Inter reserva", codigoBanco: "077", conta: "1234567-8" });
    const itau = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Itaú" } });

    logar(montarPermissoes({ financeiro: ["visualizar", "contasReceber", "fluxoCaixa"] }));
    expect((await boleto(inter2.json.id, true)).status).toBe(403);
    logar();
    const naoInter = await boleto(itau.id, true);
    expect(naoInter.status).toBe(400);
    expect(naoInter.json.erro).toMatch(/só contas do Banco Inter/);
    expect((await boleto("kOutra", true)).status).toBe(404);

    // Ligar cria a integração desligada (as credenciais vão na tela da integração)
    const liga = await boleto(inter2.json.id, true);
    expect(liga).toMatchObject({ status: 200, json: { boleto: { codigo: "DESLIGADA", texto: "Desligada" } } });
    expect(await prisma.integracaoInter.findUnique({ where: { empresaId: "e1" }, select: { contaBancariaId: true, ativo: true } })).toEqual({ contaBancariaId: inter2.json.id, ativo: false });

    // Ligar em outra conta tira da anterior
    const a = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Inter principal" } });
    await boleto(a.id, true);
    const itens = await listar();
    expect(itens.find((i) => i.id === a.id).boleto?.texto).toBe("Desligada");
    expect(itens.find((i) => i.id === inter2.json.id).boleto).toBeNull();

    // Ligada e ativa: a baixa do boleto cai nela (antes, ia pela conta com o mesmo número, a "Inter reserva")
    await prisma.integracaoInter.update({ where: { empresaId: "e1" }, data: { ativo: true, contaCorrente: "12345678" } });
    const { contaBancariaDoInter } = await import("@/lib/financeiro/boleto-conferir-server");
    expect(await contaBancariaDoInter("e1")).toBe(a.id);
    expect((await listar()).find((i) => i.id === a.id).boleto).toMatchObject({ codigo: "LIGADA", tom: "ok" });

    // Inativar ou excluir a conta do boleto: bloqueado até desligar
    const inativar = await editar(inter2.json.id, { ativo: false });
    expect(inativar.status).toBe(200);
    const bloq = await editar(a.id, { ativo: false });
    expect(bloq.status).toBe(409);
    expect(bloq.json.erro).toMatch(/desligue “Emite boleto” antes de inativar/);
    await prisma.contaReceberRecebimento.deleteMany({ where: { contaBancariaId: a.id } });
    await prisma.contaReceber.updateMany({ where: { contaBancariaId: a.id }, data: { contaBancariaId: null } });
    expect((await excluir(a.id)).json.erro).toBe("Excluir bloqueado: o boleto cai nesta conta. Desligue “Emite boleto” antes.");

    // Desligar solta a conta; sem vínculo, a baixa volta à regra antiga (a única conta ativa do Inter)
    expect(await boleto(a.id, false)).toMatchObject({ status: 200, json: { boleto: null } });
    expect(await prisma.integracaoInter.findUnique({ where: { empresaId: "e1" }, select: { contaBancariaId: true } })).toEqual({ contaBancariaId: null });
    expect(await contaBancariaDoInter("e1")).toBe(a.id);
    // A venda e a compra ainda sem conta lançada também guardam a conta
    const cli = await prisma.cliente.findFirst({ where: { empresaId: "e1" }, select: { id: true } });
    await prisma.orcamento.create({ data: { id: "orcCB", empresaId: "e1", clienteId: cli.id, criadoPorId: "u1", totalGeral: 10, codigo: "ORC-CB", nome: "Split", tokenPublico: "tk-cb", contaBancariaId: a.id } });
    await prisma.pedidoCompraInterno.create({ data: { id: "pcCB", empresaId: "e1", numero: "PC-CB", solicitanteId: "u1", contaBancariaId: a.id } });
    expect((await excluir(a.id)).json.erro).toBe("Excluir bloqueado: 1 orçamento recebe nela e 1 compra será paga por ela. Inative para tirá-la dos lançamentos novos.");
    await prisma.orcamento.delete({ where: { id: "orcCB" } });
    await prisma.pedidoCompraInterno.delete({ where: { id: "pcCB" } });
    expect((await excluir(a.id)).status).toBe(200);
  });

  it("os dois arquivos de SQL rodam por cima do schema do Prisma sem mudar nada (2x)", async () => {
    const forma = () => prisma.$queryRawUnsafe(`
      SELECT table_name || '.' || column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '-') AS c
      FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name IN ('contas_bancarias', 'integracoes_inter') ORDER BY 1`);
    const restricoes = () => prisma.$queryRawUnsafe(`
      SELECT conname::text || ':' || contype::text AS c FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace
        AND conrelid IN ('${SCHEMA}.contas_bancarias'::regclass, '${SCHEMA}.integracoes_inter'::regclass) ORDER BY 1`);
    const indices = () => prisma.$queryRawUnsafe(`SELECT indexname AS c FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename IN ('contas_bancarias', 'integracoes_inter') ORDER BY 1`);
    const antes = [await forma(), await restricoes(), await indices()];
    for (let i = 0; i < 2; i++) { psqlSql("2027-05-12_contas_bancarias_cadastro.sql"); psqlSql("2027-05-12_contas_bancarias_cadastro_preencher.sql"); }
    expect([await forma(), await restricoes(), await indices()]).toEqual(antes);
  });
});

/** A parte comentada "Conferência X" do arquivo, como SQL que roda */
function conferencia(arquivo: string, letra: string): string {
  const linhas = readFileSync(arquivo, "utf8").split("\n");
  const ini = linhas.findIndex((l) => l.startsWith(`-- Conferência ${letra}`));
  const fim = linhas.findIndex((l, i) => i > ini && (l.trim() === "--" || (l.startsWith("-- Conferência") && i > ini)));
  return linhas.slice(ini + 1, fim === -1 ? undefined : fim).map((l) => l.replace(/^-- ?/, "")).join("\n");
}

describe.skipIf(!URL_PG)("SQL: contas bancárias num banco como o de produção (PostgreSQL real)", () => {
  const SCHEMA_SQL = `teste_contas_bancarias_sql_${process.pid}`;
  const ADITIVO = path.join(RAIZ, "prisma/sql/2027-05-12_contas_bancarias_cadastro.sql");
  const PREENCHER = path.join(RAIZ, "prisma/sql/2027-05-12_contas_bancarias_cadastro_preencher.sql");
  const psql = (args: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", "-F", "|", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA_SQL} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  const sql = (q: string) => psql(["-c", q]);

  beforeAll(() => {
    execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE; CREATE SCHEMA ${SCHEMA_SQL};`]);
    // As duas tabelas como estão hoje em produção (só as colunas que os arquivos leem)
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "contas_bancarias" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id"), "nome" TEXT NOT NULL,
        "banco" TEXT, "agencia" TEXT, "conta" TEXT, "ativo" BOOLEAN NOT NULL DEFAULT true);
      CREATE TABLE "integracoes_inter" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL UNIQUE REFERENCES "empresas"("id"), "conta_corrente" TEXT);
      INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Frio Bom'), ('e3', 'Gelo Já'), ('e4', 'Ar Puro');
      INSERT INTO "contas_bancarias" ("id", "empresa_id", "nome", "banco", "conta", "ativo") VALUES
        ('k1', 'e1', 'Principal', 'Banco Inter (077)', '1234567-8', true),
        ('k2', 'e1', 'Inter reserva', 'inter', '999', true),
        ('k3', 'e1', 'Caixa da loja', NULL, NULL, true),
        ('k4', 'e2', 'Itaú Empresas', 'Itau', NULL, true),
        ('k5', 'e2', 'Banco Inter', NULL, NULL, true),
        ('k6', 'e3', 'Conta do Inter 1', '077', NULL, true),
        ('k7', 'e3', 'Conta do Inter 2', 'Inter', NULL, true),
        ('k8', 'e4', 'Sicredi', 'Sicredi', NULL, false);
      INSERT INTO "integracoes_inter" VALUES ('i1', 'e1', '12345678'), ('i2', 'e2', NULL), ('i3', 'e3', NULL), ('i4', 'e4', NULL);
    `);
  });
  afterAll(() => { execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_SQL} CASCADE;`]); });

  it("aditivo (2x): colunas novas vazias, padrão falso, vínculo único com chave estrangeira; nenhuma linha muda", () => {
    psql(["-f", ADITIVO]);
    psql(["-f", ADITIVO]);
    expect(sql(`SELECT count(*) FILTER (WHERE padrao), count(codigo_banco), count(saldo_inicial), count(*) FROM contas_bancarias`)).toBe("0|0|0|8");
    expect(sql(`SELECT count(conta_bancaria_id) FROM integracoes_inter`)).toBe("0");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conname = 'integracoes_inter_conta_bancaria_id_fkey' AND connamespace = '${SCHEMA_SQL}'::regnamespace`)).toBe("1");
    expect(() => sql(`UPDATE integracoes_inter SET conta_bancaria_id = 'k1' WHERE id IN ('i1', 'i2')`)).toThrow();
  });

  it("preencher (2x): código pelo que foi digitado; o boleto acha a conta pelo número ou pela única do Inter; conferências", () => {
    const antes = sql(conferencia(PREENCHER, "A"));
    expect(antes.split("\n")).toEqual(["contas|0|7|1", "integracoes do Inter (com conta / sem conta)|0|0|4"]);
    psql(["-f", PREENCHER]);
    psql(["-f", PREENCHER]);
    expect(sql(`SELECT string_agg(id || '=' || coalesce(codigo_banco, '-'), ',' ORDER BY id) FROM contas_bancarias`))
      .toBe("k1=077,k2=077,k3=-,k4=341,k5=077,k6=077,k7=077,k8=748");
    // e1: pelo número da conta (há duas do Inter); e2: a única do Inter; e3: duas do Inter e sem número = fica vazio; e4: nenhuma
    expect(sql(`SELECT string_agg(id || '=' || coalesce(conta_bancaria_id, '-'), ',' ORDER BY id) FROM integracoes_inter`)).toBe("i1=k1,i2=k5,i3=-,i4=-");
    expect(sql(conferencia(PREENCHER, "A")).split("\n")).toEqual(["contas|7|0|1", "integracoes do Inter (com conta / sem conta)|2|0|2"]);
    expect(sql(conferencia(PREENCHER, "B"))).toBe("Clima Total|Caixa da loja||t");
    // Nada além das duas colunas
    expect(sql(`SELECT string_agg(id || '=' || coalesce(banco, '-') || '/' || nome, ',' ORDER BY id) FROM contas_bancarias WHERE id IN ('k1', 'k4')`)).toBe("k1=Banco Inter (077)/Principal,k4=Itau/Itaú Empresas");
  });
});
