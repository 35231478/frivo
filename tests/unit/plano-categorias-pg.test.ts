/**
 * Plano de categorias (Contas a receber, PR 2) com o Prisma real num PostgreSQL real (schema descartável via
 * `prisma db push`), pelas rotas de verdade:
 *  - "Criar o plano padrão": 17 grupos e as categorias; rodar de novo não cria nada; a categoria antiga de mesmo
 *    nome não é duplicada nem mexida; nada vai para outra empresa;
 *  - cadastrar categoria e grupo: grupo do outro lado ou de outra empresa recusa; número do grupo conferido;
 *  - classificar: só as sem tipo, da empresa; nenhuma conta muda;
 *  - excluir: grupo com categoria dentro fica; categoria usada vira inativa; sem uso sai;
 *  - categorias padrão: do lado certo, nunca grupo; inativa não vale; o contrato usa a configurada;
 *  - a conta: grupo nunca, a do outro lado só se ela já tinha (categoriaParaGravar);
 *  - permissão: sem Configurações › gerenciar, gravar = 403 (ler continua).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/plano-categorias-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { PLANO_PADRAO } from "@/lib/financeiro/plano-categorias";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_plano_cat_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: string, metodo: string, corpo?: unknown, params?: Record<string, string>) {
  const mod = await import(`@/app/api/categorias-financeiras/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/categorias-financeiras/${rota}`, {
    method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const res = await mod[metodo](req, params ? { params: Promise.resolve(params) } : undefined);
  return { status: res.status, json: await res.json() };
}

describe.skipIf(!URL_PG)("Plano de categorias (PostgreSQL real)", () => {
  let prisma: any;
  const TOTAL_CATEGORIAS = PLANO_PADRAO.reduce((s, g) => s + g.categorias.length, 0);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" } });
    // As categorias de antes do plano: sem tipo
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "aluguel", empresaId: "e1", nome: "Aluguel" },
      { id: "contratos", empresaId: "e1", nome: "Contratos de manutenção" },
      { id: "usada", empresaId: "e1", nome: "Usada" },
      { id: "daOutra", empresaId: "e2", nome: "Da outra" },
    ] });
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Manutenção", valor: 1850, categoriaId: "contratos" } });
    await prisma.contaReceber.create({ data: { id: "cr2", empresaId: "e1", clienteId: "c1", numero: "CR-2", descricao: "Outra", valor: 10, categoriaId: "usada" } });
    logar();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("criar o plano padrão: 17 grupos e as categorias; de novo não cria nada; a antiga de mesmo nome fica como está; a outra empresa não ganha nada", async () => {
    const r = await chamar("plano-padrao", "POST");
    expect(r.status).toBe(200);
    // "Aluguel" já existe sem tipo: não nasce outra
    expect(r.json).toEqual({ grupos: PLANO_PADRAO.length, categorias: TOTAL_CATEGORIAS - 1 });
    expect(await prisma.categoriaFinanceira.count({ where: { empresaId: "e1", nome: "Aluguel" } })).toBe(1);
    expect(await prisma.categoriaFinanceira.findUnique({ where: { id: "aluguel" } })).toMatchObject({ tipo: null, grupoId: null, grupo: false });
    const g407 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "4.07" } });
    expect(g407).toMatchObject({ grupo: true, tipo: "DESPESA", nome: "Despesas com Imóvel" });
    expect(await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Energia Elétrica" } })).toMatchObject({ tipo: "DESPESA", grupoId: g407.id });
    // Os dois "Empréstimos de Bancos": um em receita (3.03), outro em despesa (5.02)
    expect((await prisma.categoriaFinanceira.findMany({ where: { empresaId: "e1", nome: "Empréstimos de Bancos" }, orderBy: { tipo: "asc" } })).map((c: any) => c.tipo)).toEqual(["DESPESA", "RECEITA"]);
    expect((await chamar("plano-padrao", "POST")).json).toEqual({ grupos: 0, categorias: 0 });
    expect(await prisma.categoriaFinanceira.count({ where: { empresaId: "e2" } })).toBe(1);
  });

  it("GET: o plano inteiro, o uso das que estão A classificar e as usadas (que o DELETE inativa)", async () => {
    const r = await chamar("plano", "GET");
    expect(r.status).toBe(200);
    expect(r.json.itens.some((c: any) => c.id === "daOutra")).toBe(false);
    expect(r.json.uso.contratos).toMatchObject({ contasReceber: 1, contasPagar: 0 });
    expect(r.json.uso.aluguel).toBeUndefined();
    // CF-15: a tela mostra "Inativar" nestas; as sem uso (Aluguel, as do plano padrão) continuam com "Excluir"
    expect([...r.json.usadas].sort()).toEqual(["contratos", "usada"]);
  });

  it("cadastrar: categoria no grupo do mesmo lado; grupo do outro lado, de outra empresa ou número inválido recusa", async () => {
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    const g407 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "4.07" } });
    const ok = await chamar("plano", "POST", { nome: "Venda de peças", tipo: "RECEITA", grupoId: g301.id });
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ nome: "Venda de peças", tipo: "RECEITA", grupo: false, grupoId: g301.id });
    const lado = await chamar("plano", "POST", { nome: "Errada", tipo: "RECEITA", grupoId: g407.id });
    expect(lado).toMatchObject({ status: 400, json: { erro: "O grupo é de despesa. Escolha um grupo do mesmo tipo." } });
    const outraEmp = await prisma.categoriaFinanceira.create({ data: { empresaId: "e2", nome: "G", tipo: "RECEITA", grupo: true, codigo: "3.01" } });
    expect((await chamar("plano", "POST", { nome: "X", tipo: "RECEITA", grupoId: outraEmp.id })).status).toBe(400);
    const grupo = await chamar("plano", "POST", { nome: "Receitas de locação", tipo: "RECEITA", grupo: true, codigo: "3.04" });
    expect(grupo.json).toMatchObject({ grupo: true, codigo: "3.04", grupoId: null });
    expect((await chamar("plano", "POST", { nome: "Ruim", tipo: "RECEITA", grupo: true, codigo: "três" })).json.erro).toBe("Use números separados por ponto, como 3.01.");
    expect((await chamar("plano", "POST", { nome: "", tipo: "RECEITA" })).status).toBe(400);
    expect((await chamar("plano", "POST", { nome: "x", tipo: "OUTRO" })).status).toBe(400);
  });

  it("cadastrar: Enter repetido (5 envios ao mesmo tempo) grava UMA categoria; o nome repetido no grupo = 409 — caçada C-4", async () => {
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    const envios = await Promise.all([1, 2, 3, 4, 5].map(() => chamar("plano", "POST", { nome: "Locação de andaime", tipo: "RECEITA", grupoId: g301.id })));
    expect(envios.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(envios.find((r) => r.status === 409)!.json.erro).toBe('Já existe uma categoria "Locação de andaime" aqui.');
    expect(await prisma.categoriaFinanceira.count({ where: { empresaId: "e1", nome: "Locação de andaime" } })).toBe(1);
    // sem caixa e sem espaço sobrando também é o mesmo nome; em outro grupo ou no outro lado pode
    expect((await chamar("plano", "POST", { nome: "  LOCAÇÃO DE ANDAIME ", tipo: "RECEITA", grupoId: g301.id })).status).toBe(409);
    expect((await chamar("plano", "POST", { nome: "Locação de andaime", tipo: "DESPESA" })).status).toBe(201);
    await prisma.categoriaFinanceira.deleteMany({ where: { empresaId: "e1", nome: "Locação de andaime" } });
  });

  it("caçada FI2-4: renomear ou mover para um nome que já existe no grupo = 409 e nada muda; o próprio nome e o grupo vizinho passam", async () => {
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    const g302 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.02" } });
    const a = (await chamar("plano", "POST", { nome: "Aluguel de escada", tipo: "RECEITA", grupoId: g301.id })).json;
    const b = (await chamar("plano", "POST", { nome: "Aluguel de escada 2", tipo: "RECEITA", grupoId: g301.id })).json;
    const c = (await chamar("plano", "POST", { nome: "Aluguel de escada", tipo: "RECEITA", grupoId: g302.id })).json;
    const ren = await chamar("plano/[id]", "PATCH", { nome: " aluguel DE escada " }, { id: b.id });
    expect([ren.status, ren.json.erro]).toEqual([409, 'Já existe uma categoria "aluguel DE escada" aqui.']);
    expect((await chamar("plano/[id]", "PATCH", { grupoId: g301.id }, { id: c.id })).status).toBe(409);
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: c.id } })).grupoId).toBe(g302.id);
    // o mesmo nome dela mesma (mudando a cor) e um nome livre passam
    expect((await chamar("plano/[id]", "PATCH", { nome: "Aluguel de escada", cor: "#123456" }, { id: a.id })).status).toBe(200);
    expect((await chamar("plano/[id]", "PATCH", { nome: "Aluguel de andaime" }, { id: b.id })).status).toBe(200);
    await prisma.categoriaFinanceira.deleteMany({ where: { id: { in: [a.id, b.id, c.id] } } });
  });

  it("editar: um grupo não muda de lado; categoria troca de grupo só para um do mesmo lado", async () => {
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    const g302 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.02" } });
    expect((await chamar("plano/[id]", "PATCH", { tipo: "DESPESA" }, { id: g301.id })).status).toBe(400);
    const cat = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Venda de peças" } });
    const r = await chamar("plano/[id]", "PATCH", { nome: "Venda de peças e materiais", grupoId: g302.id }, { id: cat.id });
    expect(r.json).toMatchObject({ nome: "Venda de peças e materiais", grupoId: g302.id });
    expect((await chamar("plano/[id]", "PATCH", { codigo: "3.10" }, { id: g302.id })).json).toMatchObject({ codigo: "3.10" });
    expect((await chamar("plano/[id]", "PATCH", { nome: "x" }, { id: "daOutra" })).status).toBe(404);
  });

  it("classificar: só as sem tipo da empresa; a já classificada não muda; nenhuma conta muda", async () => {
    const g407 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "4.07" } });
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    const antes = await prisma.contaReceber.findMany({ orderBy: { id: "asc" } });
    // Grupo do outro lado: recusa tudo (nada gravado)
    const errado = await chamar("classificar", "POST", { itens: [{ id: "aluguel", tipo: "DESPESA", grupoId: g407.id }, { id: "contratos", tipo: "RECEITA", grupoId: g407.id }] });
    expect(errado.status).toBe(400);
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: "aluguel" } })).tipo).toBeNull();
    // De outra empresa: inválida
    expect((await chamar("classificar", "POST", { itens: [{ id: "daOutra", tipo: "DESPESA" }] })).json.erro).toBe("Categoria inválida. Escolha outra.");
    const r = await chamar("classificar", "POST", { itens: [{ id: "aluguel", tipo: "DESPESA", grupoId: g407.id }, { id: "contratos", tipo: "RECEITA", grupoId: g301.id }] });
    expect(r).toMatchObject({ status: 200, json: { classificadas: 2 } });
    expect(await prisma.categoriaFinanceira.findUnique({ where: { id: "aluguel" } })).toMatchObject({ tipo: "DESPESA", grupoId: g407.id });
    // De novo: já classificada, não muda
    expect((await chamar("classificar", "POST", { itens: [{ id: "aluguel", tipo: "RECEITA" }] })).json.classificadas).toBe(0);
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: "aluguel" } })).tipo).toBe("DESPESA");
    expect(await prisma.contaReceber.findMany({ orderBy: { id: "asc" } })).toEqual(antes);
  });

  it("excluir: grupo com categoria fica (409); categoria usada vira inativa; sem uso sai; grupo vazio sai", async () => {
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    const r = await chamar("plano/[id]", "DELETE", undefined, { id: g301.id });
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/^O grupo tem \d+ categorias\. Mova ou exclua as categorias antes\.$/);
    expect((await chamar("plano/[id]", "DELETE", undefined, { id: "usada" })).json).toEqual({ resultado: "inativada" });
    expect(await prisma.categoriaFinanceira.findUnique({ where: { id: "usada" } })).toMatchObject({ ativo: false });
    expect((await prisma.contaReceber.findUnique({ where: { id: "cr2" } })).categoriaId).toBe("usada");
    const livre = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Rendimentos de Aplicações" } });
    expect((await chamar("plano/[id]", "DELETE", undefined, { id: livre.id })).json).toEqual({ resultado: "excluida" });
    expect(await prisma.categoriaFinanceira.findUnique({ where: { id: livre.id } })).toBeNull();
    const vazio = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.04" } });
    expect((await chamar("plano/[id]", "DELETE", undefined, { id: vazio.id })).json).toEqual({ resultado: "excluida" });
  });

  it("excluir: categoria só no contrato, na categoria padrão, na recorrência a receber ou numa regra da conciliação fica (inativa) — caçada C-1", async () => {
    const nova = (id: string) => prisma.categoriaFinanceira.create({ data: { id, empresaId: "e1", nome: `C1 ${id}`, tipo: "RECEITA" } });
    await nova("soContrato"); await nova("soPadrao"); await nova("soRecorrencia"); await nova("soRegra");
    await prisma.contrato.create({ data: { id: "ctC1", empresaId: "e1", clienteId: "c1", numero: "CT-C1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 100, dataInicio: new Date("2026-01-01"), categoriaId: "soContrato" } });
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "OS_AVULSA_C1", categoriaId: "soPadrao" } });
    await prisma.conciliacaoAutomacao.create({ data: { empresaId: "e1", tipo: "RECEITA", texto: "PIX", categoriaId: "soRegra" } });
    const { usoDasCategorias } = await import("@/lib/financeiro/plano-categorias-server");
    await prisma.contaReceberRecorrencia.create({ data: {
      id: "rcC1", empresaId: "e1", clienteId: "c1", descricao: "Mensalidade", valor: 100, diaVencimento: 10,
      primeiroVencimento: new Date("2027-01-10"), competenciaInicial: new Date("2027-01-01"), ocorrencias: 12, categoriaId: "soRecorrencia",
    } });
    await nova("semUso");
    const uso = await usoDasCategorias("e1", ["soContrato", "soPadrao", "soRecorrencia", "soRegra"]);
    expect([uso.get("soContrato")?.contratos, uso.get("soPadrao")?.padroes, uso.get("soRecorrencia")?.recorrenciasReceber, uso.get("soRegra")?.automacoes]).toEqual([1, 1, 1, 1]);
    for (const id of ["soContrato", "soPadrao", "soRecorrencia", "soRegra"]) {
      expect((await chamar("plano/[id]", "DELETE", undefined, { id })).json, id).toEqual({ resultado: "inativada" });
    }
    // antes: a categoria padrão sumia (cascade) e o contrato ficava sem categoria
    expect((await prisma.contrato.findUnique({ where: { id: "ctC1" } })).categoriaId).toBe("soContrato");
    expect(await prisma.categoriaPadrao.count({ where: { empresaId: "e1", operacao: "OS_AVULSA_C1" } })).toBe(1);
    // a sem uso nenhum continua saindo de vez
    expect((await chamar("plano/[id]", "DELETE", undefined, { id: "semUso" })).json).toEqual({ resultado: "excluida" });
    await prisma.contaReceberRecorrencia.delete({ where: { id: "rcC1" } });
    await prisma.categoriaPadrao.deleteMany({ where: { operacao: "OS_AVULSA_C1" } });
    await prisma.conciliacaoAutomacao.deleteMany({ where: { empresaId: "e1" } });
    await prisma.contrato.delete({ where: { id: "ctC1" } });
  });

  it("categorias padrão: do lado certo e nunca grupo; null desliga; inativa não vale; o contrato usa a configurada", async () => {
    const juros = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Juros recebidos" } });
    const jurosPagos = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Juros pagos" } });
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    expect((await chamar("padrao", "PUT", { padroes: { JUROS_RECEBIDOS: jurosPagos.id } })).json.erro).toBe("Juros recebidos: escolha uma categoria de receita.");
    expect((await chamar("padrao", "PUT", { padroes: { JUROS_RECEBIDOS: g301.id } })).json.erro).toBe("Juros recebidos: categoria inválida.");
    expect((await chamar("padrao", "PUT", { padroes: { JUROS_RECEBIDOS: "daOutra" } })).status).toBe(400);
    expect((await chamar("padrao", "PUT", { padroes: { INVENTADA: juros.id } })).json.erro).toBe("Operação inválida. Atualize a página e tente de novo.");
    // Sem tipo ("A classificar") vale dos dois lados
    const ok = await chamar("padrao", "PUT", { padroes: { JUROS_RECEBIDOS: juros.id, CONTRATO: "contratos", MEDICAO: "usada" } });
    expect(ok).toMatchObject({ status: 200, json: { padroes: { JUROS_RECEBIDOS: juros.id, CONTRATO: "contratos", MEDICAO: "usada" } } });
    expect((await chamar("padrao", "PUT", { padroes: { JUROS_RECEBIDOS: null } })).json.padroes).toEqual({ CONTRATO: "contratos", MEDICAO: "usada" });
    expect((await chamar("padrao", "GET")).json.padroes).toEqual({ CONTRATO: "contratos", MEDICAO: "usada" });
    const { categoriaPadraoId } = await import("@/lib/financeiro/plano-categorias-server");
    expect(await categoriaPadraoId(prisma, "e1", "CONTRATO")).toBe("contratos");
    expect(await categoriaPadraoId(prisma, "e1", "MEDICAO")).toBeNull(); // "usada" está inativa
    expect(await categoriaPadraoId(prisma, "e2", "CONTRATO")).toBeNull();
    // As despesas automáticas (componente-comum do pagar, item 5) gravam só categoria de despesa
    expect((await chamar("padrao", "PUT", { padroes: { NOTA_COMPRA: juros.id } })).json.erro).toBe("Nota de compra: escolha uma categoria de despesa.");
    const desp = await chamar("padrao", "PUT", { padroes: { NOTA_COMPRA: jurosPagos.id, DESPESA_CAMPO: jurosPagos.id, VEICULO: jurosPagos.id, COMISSAO: jurosPagos.id } });
    expect(desp.status).toBe(200);
    for (const op of ["NOTA_COMPRA", "DESPESA_CAMPO", "VEICULO", "COMISSAO"]) expect(await categoriaPadraoId(prisma, "e1", op), op).toBe(jurosPagos.id);
  });

  it("sem nenhuma categoria padrão gravada, o contrato usa a regra de antes (a ativa chamada 'Contrato'); gravar fixa; desligar vale", async () => {
    const { categoriaPadraoId, categoriasPadraoDaEmpresa, salvarCategoriasPadrao } = await import("@/lib/financeiro/plano-categorias-server");
    await prisma.categoriaFinanceira.create({ data: { id: "k2velha", empresaId: "e2", nome: "Contrato", ativo: false, criadoEm: new Date("2025-01-01") } });
    await prisma.categoriaFinanceira.create({ data: { id: "k2desp", empresaId: "e2", nome: "Contrato", tipo: "DESPESA", criadoEm: new Date("2025-02-01") } });
    await prisma.categoriaFinanceira.create({ data: { id: "k2", empresaId: "e2", nome: "Contrato", criadoEm: new Date("2026-01-01") } });
    await prisma.categoriaFinanceira.create({ data: { id: "k2nova", empresaId: "e2", nome: "Contrato", criadoEm: new Date("2026-06-01") } });
    await prisma.categoriaFinanceira.create({ data: { id: "m2", empresaId: "e2", nome: "Medições" } });
    // A ativa mais antiga, fora a inativa e a de despesa: a tela mostra essa e as contas de contrato usam essa
    expect(await categoriaPadraoId(prisma, "e2", "CONTRATO")).toBe("k2");
    expect(await categoriaPadraoId(prisma, "e2", "MEDICAO")).toBeNull();
    expect(await categoriaPadraoId(prisma, "e1", "CONTRATO")).toBe("contratos"); // a configurada continua valendo
    expect(await categoriasPadraoDaEmpresa("e2")).toEqual({ CONTRATO: "k2" });
    // A primeira gravação, mesmo de outra operação, fixa a do contrato
    expect(await salvarCategoriasPadrao("e2", { MEDICAO: "m2" })).toEqual({ CONTRATO: "k2", MEDICAO: "m2" });
    // Desligar o contrato depois vale: a regra de antes não volta
    expect(await salvarCategoriasPadrao("e2", { CONTRATO: null })).toEqual({ MEDICAO: "m2" });
    expect(await categoriaPadraoId(prisma, "e2", "CONTRATO")).toBeNull();
    await prisma.categoriaPadrao.deleteMany({ where: { empresaId: "e2" } });
    await prisma.categoriaFinanceira.deleteMany({ where: { id: { in: ["k2velha", "k2desp", "k2", "k2nova", "m2"] } } });
  });

  it("a conta: grupo nunca; a do outro lado só se ela já tinha; sem tipo vale dos dois lados", async () => {
    const { categoriaParaGravar, ErroRefEmpresa } = await import("@/lib/ref-empresa");
    const g301 = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", codigo: "3.01" } });
    const receita = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Receitas de Serviços" } });
    await expect(categoriaParaGravar(g301.id, "e1", null, "RECEITA")).rejects.toThrow("Escolha uma categoria, não um grupo.");
    await expect(categoriaParaGravar("aluguel", "e1", null, "RECEITA")).rejects.toBeInstanceOf(ErroRefEmpresa);
    await expect(categoriaParaGravar("aluguel", "e1", null, "RECEITA")).rejects.toThrow("Esta categoria é de despesa. Escolha uma categoria de receita.");
    expect(await categoriaParaGravar("aluguel", "e1", "aluguel", "RECEITA")).toEqual({ categoriaId: "aluguel", nome: "Aluguel" });
    expect(await categoriaParaGravar(receita.id, "e1", null, "RECEITA")).toEqual({ categoriaId: receita.id, nome: "Receitas de Serviços" });
    await expect(categoriaParaGravar(receita.id, "e1", null, "DESPESA")).rejects.toThrow("Esta categoria é de receita. Escolha uma categoria de despesa.");
    await prisma.categoriaFinanceira.create({ data: { id: "semTipo", empresaId: "e1", nome: "Sem tipo" } });
    expect((await categoriaParaGravar("semTipo", "e1", null, "DESPESA")).categoriaId).toBe("semTipo");
  });

  it("permissão: sem Configurações › gerenciar, gravar = 403 e nada muda; ler continua", async () => {
    const p = permissoesTotais();
    p.configuracoes.gerenciar = false;
    logar(p);
    const antes = await prisma.categoriaFinanceira.count();
    expect((await chamar("plano", "POST", { nome: "Nova", tipo: "RECEITA" })).status).toBe(403);
    expect((await chamar("plano-padrao", "POST")).status).toBe(403);
    expect((await chamar("classificar", "POST", { itens: [{ id: "semTipo", tipo: "RECEITA" }] })).status).toBe(403);
    expect((await chamar("padrao", "PUT", { padroes: {} })).status).toBe(403);
    expect(await prisma.categoriaFinanceira.count()).toBe(antes);
    expect((await chamar("plano", "GET")).status).toBe(200);
    logar();
  });
});
