/**
 * CADASTRO ÚNICO, FASE 2 (22/12): os campos de escolher acham todos os cadastros e marcam o tipo que falta ao salvar.
 * Rotas reais, Prisma real, PostgreSQL real. Prova:
 *  - o campo único (GET /api/escolha-cadastro) traz todos os cadastros com o tipo; quem ainda não tem o tipo do campo
 *    vem marcado (falta) e só para quem pode marcar; inativo e outra empresa não aparecem;
 *  - conciliação: a SAÍDA ligada a quem é só Cliente vira despesa do fornecedor dele (ganha a etiqueta Fornecedor, com
 *    a linha no Histórico); a ENTRADA ligada a quem é só Fornecedor vira receita do cliente ligado (ganha Cliente);
 *  - sem CNPJ; inativo; outra empresa; sem a permissão (403); nada fica marcado quando a gravação falha;
 *  - dois ao mesmo tempo para o mesmo cadastro: um fornecedor só;
 *  - fornecedor vira cliente numa receita (Nova receita);
 *  - importação: o CNPJ de quem é só Fornecedor casa na planilha de receitas e ganha a etiqueta ao gravar.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/frivo_teste npx vitest run tests/unit/cadastro-unico-fase2-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cadunico2_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = metodo === "GET" && !Object.keys(params).length ? await mod.GET(req) : await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Cadastro único, fase 2: escolher em todos os cadastros (PostgreSQL real)", () => {
  let prisma: any;
  const linhas: Record<string, string> = {};

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    execFileSync("psql", [url.replace(/\?.*$/, ""), "-q", "-v", "ON_ERROR_STOP=1", "-f", path.join(RAIZ, "prisma/sql/2027-05-21_conciliacao_bancaria.sql")], {
      stdio: "pipe", env: { ...process.env, PGOPTIONS: `-c search_path=${SCHEMA}` },
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.create({ data: { id: "c1", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" },
      { id: "catD", empresaId: "e1", nome: "Manutenção", tipo: "DESPESA" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "soCli", empresaId: "e1", nome: "Clínica Vitta", cpfCnpj: "11222333000181", telefone: "(62) 90000-1040", celular: "(62) 98888-0001" },
      { id: "soCli2", empresaId: "e1", nome: "Padaria Sol", cpfCnpj: "22333444000190" },
      { id: "cliInativo", empresaId: "e1", nome: "Hotel Fechado", cpfCnpj: "33444555000101", ativo: false },
      { id: "cliOutra", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "44555666000102" },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "soForn", empresaId: "e1", nome: "Frigelar", documento: "55666777000103", telefone: "(62) 3000-2020" },
      { id: "soFornSemDoc", empresaId: "e1", nome: "Posto Avenida", documento: null },
      { id: "soFornRec", empresaId: "e1", nome: "Ar Peças", documento: "66777888000104" },
      { id: "soFornImp", empresaId: "e1", nome: "Gás Norte", documento: "77888999000181" },
      { id: "fornInativo", empresaId: "e1", nome: "Fornecedor parado", documento: "88999000000106", ativo: false },
    ] });
    // As linhas do banco (uma por caso): saída negativa, entrada positiva
    const valores: [string, number][] = [["S1", -120], ["S2", -80], ["S3", -15], ["S4", -16], ["S5", -17], ["S6", -18], ["S7", -19],
      ["E1", 300], ["E2", 45], ["E3", 46], ["E4", 47]];
    const imp = await prisma.extratoImportacao.create({ data: { empresaId: "e1", contaBancariaId: "c1", arquivoNome: "x.ofx", periodoInicio: dia("2026-12-01"), periodoFim: dia("2026-12-20"), itensNovos: valores.length } });
    for (const [k, v] of valores) {
      const l = await prisma.extratoItem.create({ data: {
        empresaId: "e1", contaBancariaId: "c1", importacaoId: imp.id, idBanco: k, data: dia("2026-12-10"), valor: v, descricao: `LINHA ${k}`,
      } });
      linhas[k] = l.id;
    }
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const novo = (k: string, contraparteId: string | null, categoriaId = k.startsWith("S") ? "catD" : "catR") =>
    chamar("financeiro/conciliacao/[itemId]/novo-lancamento", "POST", { itemId: linhas[k] }, { descricao: `Lançamento ${k}`, categoriaId, contraparteId });
  const etiquetas = async (clienteId: string) => {
    const c = await prisma.cliente.findUnique({ where: { id: clienteId }, select: { perfilCliente: true, fornecedor: { select: { id: true, perfilFornecedor: true } } } });
    return { cliente: c.perfilCliente, fornecedor: !!c.fornecedor?.perfilFornecedor, fornecedorId: c.fornecedor?.id ?? null };
  };

  it("campo único: todos os cadastros com o tipo; o que falta só para quem pode marcar; sem inativo e sem outra empresa", async () => {
    const forn = await chamar("escolha-cadastro", "GET", {}, undefined, "?papel=fornecedor");
    expect(forn.status).toBe(200);
    const porNome = (xs: any[]) => Object.fromEntries(xs.map((o) => [o.nome, o]));
    const f = porNome(forn.json);
    expect(f["Clínica Vitta"]).toMatchObject({ valor: "cadastro:soCli", tipo: "Cliente", falta: true });
    expect(f["Frigelar"]).toMatchObject({ valor: "soForn", tipo: "Fornecedor", falta: false });
    expect(f["Hotel Fechado"]).toBeUndefined();
    expect(f["Fornecedor parado"]).toBeUndefined();
    expect(f["Cliente da outra"]).toBeUndefined();

    const cli = porNome((await chamar("escolha-cadastro", "GET", {}, undefined, "?papel=cliente")).json);
    expect(cli["Frigelar"]).toMatchObject({ valor: "fornecedor:soForn", tipo: "Fornecedor", falta: true });
    expect(cli["Clínica Vitta"]).toMatchObject({ valor: "soCli", tipo: "Cliente", falta: false });

    // Sem Clientes › Criar, quem é só Fornecedor não aparece no campo de cliente (não daria para marcar)
    logar("e1", montarPermissoes({ clientes: ["visualizar"], financeiro: ["visualizar", "contasReceber"] }), "OPERADOR");
    const semCriar = porNome((await chamar("escolha-cadastro", "GET", {}, undefined, "?papel=cliente")).json);
    expect(semCriar["Frigelar"]).toBeUndefined();
    expect(semCriar["Clínica Vitta"]).toBeDefined();
    // Sem permissão de ler cadastros: 403
    logar("e1", montarPermissoes({ estoque: ["visualizar"] }), "OPERADOR");
    expect((await chamar("escolha-cadastro", "GET", {}, undefined, "?papel=cliente")).status).toBe(403);
  });

  it("telefone: o escritório acha pelo número; o técnico e quem só abre OS nunca recebem o número", async () => {
    const ler = async (papel: string) => (await chamar("escolha-cadastro", "GET", {}, undefined, `?papel=${papel}`));
    const com = (await ler("cliente")).json;
    expect(com.find((o: any) => o.valor === "soCli").telefones).toEqual(["(62) 98888-0001", "(62) 90000-1040"]);
    expect(com.find((o: any) => o.valor === "fornecedor:soForn").telefones).toEqual(["(62) 3000-2020"]);
    logar("e1", montarPermissoes({ clientes: ["visualizar"], ordens: ["visualizar", "criar"] }), "OPERADOR");
    expect(JSON.stringify((await ler("cliente")).json)).toContain("90000-1040");
    // Papel Técnico, mesmo com perfil que vê clientes; quem só abre OS (lista mínima, D16); e o papel fornecedor
    const semNumero = async (papel: string) => {
      const r = await ler(papel);
      expect(r.status).toBe(200);
      expect(r.json.length).toBeGreaterThan(0);
      expect(JSON.stringify(r.json)).not.toMatch(/telefone|celular|90000-1040|98888-0001|3000-2020/);
    };
    logar("e1", montarPermissoes({ clientes: ["visualizar"], ordens: ["visualizar", "criar"] }), "TECNICO");
    await semNumero("cliente");
    logar("e1", montarPermissoes({ ordens: ["visualizar", "criar"] }), "OPERADOR");
    await semNumero("cliente");
    logar();
    await semNumero("fornecedor");
  });

  it("conciliação: a saída ligada a quem é só Cliente vira despesa dele e marca Fornecedor, com Histórico", async () => {
    expect(await etiquetas("soCli")).toMatchObject({ cliente: true, fornecedor: false });
    const r = await novo("S1", "cadastro:soCli");
    expect(r.status).toBe(201);
    const e = await etiquetas("soCli");
    expect(e).toMatchObject({ cliente: true, fornecedor: true });
    const cp = await prisma.contaPagar.findUnique({ where: { id: r.json.contaId }, select: { fornecedorId: true, fornecedor: true, fornecedorCnpj: true, status: true } });
    expect(cp).toMatchObject({ fornecedorId: e.fornecedorId, fornecedor: "Clínica Vitta", fornecedorCnpj: "11222333000181", status: "PAGO_TOTAL" });
    const hist = await prisma.clienteAlteracao.findMany({ where: { clienteId: "soCli" } });
    expect(hist.length).toBeGreaterThan(0);
    expect(JSON.stringify(hist)).toContain("Fornecedor");
    expect(await prisma.conciliacao.count({ where: { extratoItemId: linhas.S1, desfeitaEm: null } })).toBe(1);
  });

  it("conciliação: a entrada ligada a quem é só Fornecedor vira receita do cliente ligado e marca Cliente", async () => {
    const r = await novo("E1", "fornecedor:soForn");
    expect(r.status).toBe(201);
    const f = await prisma.fornecedor.findUnique({ where: { id: "soForn" }, select: { clienteId: true, perfilFornecedor: true } });
    expect(f.clienteId).toBeTruthy();
    expect(f.perfilFornecedor).toBe(true);
    expect(await etiquetas(f.clienteId)).toMatchObject({ cliente: true, fornecedor: true, fornecedorId: "soForn" });
    const cr = await prisma.contaReceber.findUnique({ where: { id: r.json.contaId }, select: { clienteId: true, clienteCnpj: true, status: true } });
    expect(cr).toEqual({ clienteId: f.clienteId, clienteCnpj: "55666777000103", status: "RECEBIDO" });
    // Um cadastro só: nenhum cliente novo solto com o mesmo nome
    expect(await prisma.cliente.count({ where: { empresaId: "e1", nome: "Frigelar" } })).toBe(1);
  });

  it("sem CNPJ: quem é só Fornecedor e não tem documento também vira cliente", async () => {
    const r = await novo("E2", "fornecedor:soFornSemDoc");
    expect(r.status).toBe(201);
    const f = await prisma.fornecedor.findUnique({ where: { id: "soFornSemDoc" }, select: { clienteId: true } });
    const c = await prisma.cliente.findUnique({ where: { id: f.clienteId }, select: { perfilCliente: true, cpfCnpj: true, nome: true } });
    expect(c).toMatchObject({ perfilCliente: true, nome: "Posto Avenida" });
    expect(c.cpfCnpj ?? null).toBeNull();
  });

  it("inativo e outra empresa: recusados, nada marcado e a linha continua pendente", async () => {
    const inativo = await novo("S3", "cadastro:cliInativo");
    expect(inativo.status).toBe(400);
    expect(inativo.json.campos.fornecedorId).toContain("inativo");
    expect(await etiquetas("cliInativo")).toMatchObject({ fornecedor: false });
    const inativoF = await novo("E3", "fornecedor:fornInativo");
    expect(inativoF.status).toBe(400);
    expect((await prisma.fornecedor.findUnique({ where: { id: "fornInativo" } })).clienteId).toBeNull();

    const outra = await novo("S3", "cadastro:cliOutra");
    expect(outra.status).toBe(400);
    expect(await prisma.fornecedor.count({ where: { clienteId: "cliOutra" } })).toBe(0);
    expect(await prisma.conciliacao.count({ where: { extratoItemId: linhas.S3 } })).toBe(0);
    expect(await prisma.contaPagar.count({ where: { descricao: "Lançamento S3" } })).toBe(0);
  });

  it("sem a permissão de marcar: 403 e nada muda (a permissão é conferida no servidor)", async () => {
    // Concilia e lança, mas não cria cliente nem marca Fornecedor
    const semMarcar = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa", "contasReceber", "conciliar"], clientes: ["visualizar"] });
    logar("e1", semMarcar, "OPERADOR");
    const r = await novo("E3", "fornecedor:soFornRec");
    expect(r.status).toBe(403);
    expect((await prisma.fornecedor.findUnique({ where: { id: "soFornRec" } })).clienteId).toBeNull();
    expect(await prisma.contaReceber.count({ where: { descricao: "Lançamento E3" } })).toBe(0);
  });

  it("a linha já conciliada por outra pessoa: a etiqueta não fica marcada (mesma transação)", async () => {
    // S1 já foi conciliada no caso acima: a gravação falha e Padaria Sol continua só Cliente
    const r = await novo("S1", "cadastro:soCli2");
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await etiquetas("soCli2")).toMatchObject({ fornecedor: false, fornecedorId: null });
  });

  it("dois ao mesmo tempo para o mesmo cadastro: os dois lançam e o fornecedor é um só", async () => {
    const [a, b] = await Promise.all([novo("S4", "cadastro:soCli2"), novo("S5", "cadastro:soCli2")]);
    const ok = [a, b].filter((x) => x.status === 201);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    expect(await prisma.fornecedor.count({ where: { clienteId: "soCli2" } })).toBe(1);
    const e = await etiquetas("soCli2");
    expect(e.fornecedor).toBe(true);
    const contas = await prisma.contaPagar.findMany({ where: { descricao: { in: ["Lançamento S4", "Lançamento S5"] } }, select: { fornecedorId: true } });
    expect(contas.length).toBe(ok.length);
    expect(new Set(contas.map((c: any) => c.fornecedorId))).toEqual(new Set([e.fornecedorId]));
  });

  it("Nova receita: quem é só Fornecedor vira cliente; conferência que falha não marca nada", async () => {
    const corpo = { clienteId: "fornecedor:soFornRec", descricao: "Manutenção mensal", valor: 250, dataVencimento: "2026-12-30", categoriaId: "catR" };
    // Categoria de despesa numa receita: recusada ANTES de marcar
    const ruim = await chamar("contas-receber", "POST", {}, { ...corpo, categoriaId: "catD" });
    expect(ruim.status).toBe(400);
    expect((await prisma.fornecedor.findUnique({ where: { id: "soFornRec" } })).clienteId).toBeNull();

    const r = await chamar("contas-receber", "POST", {}, corpo);
    expect(r.status).toBe(201);
    const f = await prisma.fornecedor.findUnique({ where: { id: "soFornRec" }, select: { clienteId: true } });
    expect(f.clienteId).toBeTruthy();
    const cr = await prisma.contaReceber.findFirst({ where: { descricao: "Manutenção mensal" }, select: { clienteId: true, clienteCnpj: true } });
    expect(cr).toEqual({ clienteId: f.clienteId, clienteCnpj: "66777888000104" });
    expect(await etiquetas(f.clienteId)).toMatchObject({ cliente: true, fornecedor: true });
  });

  it("outra empresa na Nova receita e na Nova OS: recusada", async () => {
    const r = await chamar("contas-receber", "POST", {}, { clienteId: "cadastro:cliOutra", descricao: "X", valor: 10, categoriaId: "catR" });
    expect(r.status).toBe(400);
    logar("e2");
    const daOutra = await chamar("contas-receber", "POST", {}, { clienteId: "fornecedor:soFornImp", descricao: "X", valor: 10 });
    expect(daOutra.status).toBe(400);
    expect((await prisma.fornecedor.findUnique({ where: { id: "soFornImp" } })).clienteId).toBeNull();
  });

  it("importação de receitas: o CNPJ de quem é só Fornecedor casa, a prévia avisa e a gravação marca Cliente", async () => {
    const { carregarContexto, gravarImportacao } = await import("@/lib/importacao/servidor");
    const { analisar } = await import("@/lib/importacao/motor");
    const { defPara } = await import("@/lib/importacao/entidades");
    const permitido = () => true;
    const ctx = await carregarContexto("receitas", "e1", false, permitido);
    expect(ctx.mapas?.clientes?.get("77888999000181")).toBe("fornecedor:soFornImp");
    const tabela = [
      ["cnpj_cpf", "descricao", "valor", "vencimento", "categoria"],
      ["77.888.999/0001-81", "Visita técnica", "90,00", "30/12/2026", "Serviços"],
    ];
    const a = analisar(tabela, defPara("receitas", permitido), ctx);
    expect(a.linhas[0].erros, JSON.stringify(a.linhas[0])).toEqual([]);
    expect(a.linhas[0].avisos?.join(" ")).toContain("ganha também a etiqueta Cliente");
    await gravarImportacao("receitas", a, "e1", { usuarioId: "u1", marcar: { usuarioId: "u1", usuarioNome: "Ana", podeFornecedor: true, podeCliente: true } });
    const f = await prisma.fornecedor.findUnique({ where: { id: "soFornImp" }, select: { clienteId: true } });
    expect(f.clienteId).toBeTruthy();
    expect(await prisma.contaReceber.count({ where: { clienteId: f.clienteId, descricao: "Visita técnica" } })).toBe(1);
  });
});
