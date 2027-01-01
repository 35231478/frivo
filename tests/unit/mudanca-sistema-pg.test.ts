/**
 * Mudança de sistema — as planilhas do sistema anterior pelas rotas reais, com o Prisma real num PostgreSQL real
 * (schema descartável via `prisma db push`). Dados fictícios.
 *  - contas financeiras com o saldo inicial (banco pelo código, a padrão é uma só), o plano de categorias e os centros
 *    entram pela planilha e saem pelo desfazer;
 *  - a planilha de pessoas: quem é só fornecedor não vira cliente; quem é só cliente não vira fornecedor;
 *  - a planilha entra inteira ou não entra: sem tempo para terminar, nada fica; o desfazer anda em partes e só marca o
 *    lote no fim.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/mudanca-sistema-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";
import { corrigindoErros } from "../util/importacao-corrigida";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mudanca_sistema_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => {}) }));
vi.setConfig({ testTimeout: 120_000 });

const logar = () => { sessao.atual = { user: { id: "u1", name: "Marta", email: "marta@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
const fmt = (d: string) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const CNPJ_A = "11222333000181", CNPJ_F = "11444777000161", CNPJ_AMBOS = "45723174000110";

const csv = (linhas: (string | number)[][], nome = "planilha.csv") => new File([gerarCsv(linhas.map((l) => l.map(String)))], nome, { type: "text/csv" });
async function enviarPlanilha(entidade: string, arquivo: File, etapa: "previa" | "confirmar" = "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const importar = corrigindoErros(enviarPlanilha);
async function desfazer(id: string) {
  const mod = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
  const res: Response = await mod.POST(new Request(`http://localhost/api/importacao/lotes/${id}/desfazer`, { method: "POST" }), { params: Promise.resolve({ id }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}

describe.skipIf(!URL_PG)("mudança de sistema (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await Promise.all([import("@/app/api/importacao/[entidade]/route"), import("@/app/api/importacao/lotes/[id]/desfazer/route")]);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["importacaoLote", "contaReceberRecebimento", "contaReceberEvento", "contaReceber", "numeracao", "contaBancaria", "centroCusto", "categoriaFinanceira", "unidade", "cliente", "fornecedor", "empresaModulo", "usuario", "empresa"])
      await prisma[m].deleteMany({});
    esquecerModulos();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Polar (fictícia)", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Marta", email: "marta@x.com", senha: "x" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "gR", empresaId: "e1", nome: "Receitas operacionais", tipo: "RECEITA", grupo: true },
      { id: "catS", empresaId: "e1", nome: "Receitas de Serviços", tipo: "RECEITA" },
      { id: "catX", empresaId: "e2", nome: "Contratos de manutenção", tipo: "RECEITA" },
    ] });
    logar();
  });

  it("contas com o saldo inicial, categorias e centros: entram pela planilha, a padrão é uma só, e o desfazer tira", async () => {
    await prisma.contaBancaria.create({ data: { id: "cbAntiga", empresaId: "e1", nome: "Conta antiga", padrao: true } });
    const contas = await importar("contas-bancarias", csv([
      ["Nome da conta", "Banco", "Agência", "Conta", "Saldo inicial", "Data do saldo inicial", "Padrão"],
      ["Banrisul Movimento", "041", "1234", "56789-0", "12.345,67", "30/11/2026", "Sim"],
      ["Cartão Empresarial", "", "", "", "-1.500,00", "30/11/2026", "Não"],
      ["Conta Errada", "", "", "", "doze mil", "31/02/2026", ""],
    ]));
    expect(contas.json).toMatchObject({ criados: 2, comErro: 1 });
    const banri = await prisma.contaBancaria.findFirst({ where: { empresaId: "e1", nome: "Banrisul Movimento" } });
    expect(banri).toMatchObject({ codigoBanco: "041", agencia: "1234", conta: "56789-0", padrao: true });
    expect(Number(banri.saldoInicial)).toBe(12345.67);
    expect(banri.saldoInicialEm.toISOString().slice(0, 10)).toBe("2026-11-30");
    expect(Number((await prisma.contaBancaria.findFirst({ where: { nome: "Cartão Empresarial" } })).saldoInicial)).toBe(-1500);
    // A padrão é uma só por empresa
    expect((await prisma.contaBancaria.findUnique({ where: { id: "cbAntiga" } })).padrao).toBe(false);

    const cats = await importar("categorias-financeiras", csv([
      ["Tipo", "Categoria pai", "Nome da categoria"],
      ["Receita", "Receitas operacionais", "Contratos de manutenção"],
      ["Receita", "Receitas operacionais", "Receitas de Serviços"],
      ["Transferência", "", "Entre contas"],
    ]));
    expect(cats.json).toMatchObject({ criados: 1, atualizados: 1, comErro: 0 });
    expect(cats.json.fora.map((f: any) => f.linha)).toEqual([4]);
    expect(await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Contratos de manutenção" } })).toMatchObject({ tipo: "RECEITA", grupo: false, grupoId: "gR" });
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: "catS" } })).grupoId).toBe("gR");

    const centros = await importar("centros-custo", csv([["Centro de custo", "Ativo"], ["Manutenção", "Sim"], ["Antigo", "Não"]]));
    expect(centros.json).toMatchObject({ criados: 1, comErro: 0 });
    expect(centros.json.fora[0].erros[0]).toMatch(/^Inativo no sistema anterior/);

    // O desfazer apaga o que a planilha criou (o que ela só atualizou fica)
    for (const r of [contas, cats, centros]) expect((await desfazer(r.json.loteId)).json).toMatchObject({ ok: true, restantes: 0 });
    expect(await prisma.contaBancaria.count({ where: { empresaId: "e1" } })).toBe(1);
    expect(await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Contratos de manutenção" } })).toBeNull();
    expect(await prisma.categoriaFinanceira.findUnique({ where: { id: "catS" } })).not.toBeNull();
    expect(await prisma.centroCusto.count({ where: { empresaId: "e1" } })).toBe(0);
  });

  it("Caçada U3: a planilha não marca como padrão a conta que a tela recusa (cartão, inativa); a caixinha que já é a padrão passa", async () => {
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbCartao", empresaId: "e1", nome: "Cartão da empresa", tipo: "CARTAO_CREDITO" },
      { id: "cbVelha", empresaId: "e1", nome: "Conta encerrada", tipo: "CORRENTE", ativo: false },
      { id: "cbCaixa", empresaId: "e1", nome: "Caixa", tipo: "CAIXINHA", padrao: true },
    ] });
    const cab = ["Nome da conta", "Padrão"];
    for (const nome of ["Cartão da empresa", "Conta encerrada"]) {
      const r = await importar("contas-bancarias", csv([cab, [nome, "Sim"]]));
      expect(r.json, nome).toMatchObject({ criados: 0, atualizados: 0 });
    }
    expect((await prisma.contaBancaria.findMany({ where: { padrao: true } })).map((c: any) => c.id)).toEqual(["cbCaixa"]);
    expect((await importar("contas-bancarias", csv([cab, ["Caixa", "Sim"], ["Cartão da empresa", "Não"]]))).json).toMatchObject({ atualizados: 2, comErro: 0 });
    expect((await prisma.contaBancaria.findMany({ where: { padrao: true } })).map((c: any) => c.id)).toEqual(["cbCaixa"]);
  });

  it("planilha de pessoas: só fornecedor não vira cliente; só cliente não vira fornecedor; os dois entram nas duas", async () => {
    const pessoas = () => csv([
      ["Nome", "CPF/CNPJ", "Tipo de pessoa", "Perfil"],
      ["Clínica Alfa (fictícia)", fmt(CNPJ_A), "Jurídica", "Cliente"],
      ["Gás Frio (fictício)", fmt(CNPJ_F), "Jurídica", "Fornecedor"],
      ["Elétrica Volt (fictícia)", fmt(CNPJ_AMBOS), "Jurídica", "Cliente e fornecedor"],
    ], "pessoas.csv");
    const f = await importar("fornecedores", pessoas());
    expect(f.json).toMatchObject({ criados: 2, comErro: 0 });
    const c = await importar("clientes", pessoas());
    expect(c.json).toMatchObject({ criados: 2, comErro: 0 });
    expect(c.json.fora).toEqual([{ linha: 3, rotulo: "Gás Frio (fictício)", erros: ["A coluna perfil diz Fornecedor: não entra como cliente. Importe a mesma planilha em Fornecedores."] }]);
    expect((await prisma.cliente.findMany({ where: { empresaId: "e1" }, orderBy: { nome: "asc" } })).map((x: any) => x.nome)).toEqual(["Clínica Alfa (fictícia)", "Elétrica Volt (fictícia)"]);
    expect((await prisma.fornecedor.findMany({ where: { empresaId: "e1" }, orderBy: { nome: "asc" } })).map((x: any) => x.nome)).toEqual(["Elétrica Volt (fictícia)", "Gás Frio (fictício)"]);

    // Sem a coluna perfil, o CNPJ do fornecedor numa planilha de clientes é erro (com a saída)
    const sem = await importar("clientes", csv([["nome", "cnpj_cpf"], ["Gás Frio", fmt(CNPJ_F)]]), "previa");
    expect(sem.json.analise.linhas[0].erros[0]).toBe("cnpj_cpf: é do fornecedor “Gás Frio (fictício)”, que não é cliente. Se ele também é cliente, acrescente a coluna perfil com “Cliente e fornecedor”.");
    // Cadastro único, fase 2: a receita no CNPJ dele entra com o aviso (ganha o tipo Cliente ao gravar); a prévia não muda nada
    const receita = () => csv([["cnpj_cpf", "descricao", "valor", "vencimento", "categoria"], [fmt(CNPJ_F), "Serviço", "100,00", "10/01/2027", "Receitas de Serviços"]]);
    const rec = await importar("receitas", receita(), "previa");
    expect(rec.json.analise.linhas[0].erros).toEqual([]);
    expect(rec.json.analise.linhas[0].avisos.join(" ")).toMatch(/Gás Frio \(fictício\)/);
    expect(await prisma.cliente.count({ where: { empresaId: "e1" } })).toBe(2);
    // Sem a permissão de criar cliente, a linha é recusada e diz o porquê
    const todas = permissoesTotais();
    sessao.atual.user.permissoes = { ...todas, clientes: { ...(todas as any).clientes, criar: false } };
    const semPermissao = await importar("receitas", receita(), "previa");
    expect(semPermissao.json.analise.linhas[0].erros.join(" ")).toMatch(/é do fornecedor “Gás Frio \(fictício\)”/);
  });

  it("planilha grande: sem tempo para terminar, nada entra; com tempo, entra inteira; enviar de novo não duplica; o desfazer anda em partes", async () => {
    await prisma.cliente.create({ data: { id: "cA", empresaId: "e1", nome: "Clínica Alfa (fictícia)", cpfCnpj: fmt(CNPJ_A), tipoPessoa: "JURIDICA" } });
    const servidor = await import("@/lib/importacao/servidor");
    const { analisar } = await import("@/lib/importacao/motor");
    const { IMPORTACOES } = await import("@/lib/importacao/entidades");
    const linhas = [["cnpj_cpf", "descricao", "valor", "vencimento", "categoria"], ...Array.from({ length: 60 }, (_, i) => [fmt(CNPJ_A), `Mensalidade ${i + 1}`, "150,00", "10/01/2027", "Receitas de Serviços"])];
    const ctx = await servidor.carregarContexto("receitas", "e1", false, () => true);
    const analise = analisar(linhas, IMPORTACOES.receitas, ctx);
    // Sem tempo: a transação inteira volta, sem conta, sem evento e sem lote
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION ${SCHEMA}.demora() RETURNS trigger AS $$ BEGIN PERFORM pg_sleep(0.05); RETURN NEW; END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER demora BEFORE INSERT ON ${SCHEMA}.contas_receber FOR EACH ROW EXECUTE FUNCTION ${SCHEMA}.demora()`);
    await expect(servidor.gravarImportacao("receitas", analise, "e1", { usuarioId: "u1", arquivo: "contas_a_receber.csv", tempoMs: 1 })).rejects.toThrow(/não terminou a tempo\. Nada foi gravado\./);
    await prisma.$executeRawUnsafe(`DROP TRIGGER demora ON ${SCHEMA}.contas_receber`);
    expect([await prisma.contaReceber.count(), await prisma.contaReceberEvento.count(), await prisma.importacaoLote.count()]).toEqual([0, 0, 0]);

    const r1 = await servidor.gravarImportacao("receitas", analise, "e1", { usuarioId: "u1", arquivo: "contas_a_receber.csv" });
    expect(r1.criados).toBe(60);
    const lote1 = await prisma.importacaoLote.findUnique({ where: { id: r1.loteId }, include: { _count: { select: { itens: true } } } });
    expect(lote1).toMatchObject({ criados: 60, _count: { itens: 60 } });
    expect(new Set((await prisma.contaReceber.findMany({ select: { numero: true } })).map((c: any) => c.numero)).size).toBe(60);

    // O mesmo arquivo de novo: tudo fica de fora, nada duplica
    const r2 = await importar("receitas", csv(linhas), "previa");
    r2.json.fora = r2.json.analise.linhas.filter((l: any) => l.status === "fora");
    expect(r2.json.fora).toHaveLength(60);
    expect(r2.json.fora[0].erros[0]).toMatch(/^Já lançada: CR-/);
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1", excluidaEm: null } })).toBe(60);

    // O desfazer em partes: sem tempo, uma por ida; o lote só fica desfeito quando não falta nada
    const { desfazerLote } = await import("@/lib/importacao/lotes");
    const dctx = { empresaId: "e1", pode: () => true, temModulo: () => true, usuarioId: "u1" };
    const d1 = await desfazerLote(r1.loteId!, { ...dctx, orcamentoMs: 0 });
    expect(d1).toMatchObject({ apagados: 1, restantes: 59 });
    expect((await prisma.importacaoLote.findUnique({ where: { id: r1.loteId } })).desfeitoEm).toBeNull();
    const d2 = await desfazer(r1.loteId!);
    expect(d2.json).toMatchObject({ ok: true, apagados: 59, restantes: 0 });
    expect((await prisma.importacaoLote.findUnique({ where: { id: r1.loteId } })).desfeitoEm).not.toBeNull();
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1", excluidaEm: null } })).toBe(0);
  });

  it("cliente inativo entra inativo, a conferência conta, e a conta em aberto dele entra normal", async () => {
    await prisma.cliente.create({ data: { id: "cJa", empresaId: "e1", nome: "Já Aqui", cpfCnpj: CNPJ_AMBOS, tipoPessoa: "JURIDICA" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", padrao: true } });
    const planilha = csv([["Nome", "CNPJ/CPF", "Situação"], ["Clínica Alfa", CNPJ_A, "Inativo"], ["Mercado Novo", CNPJ_F, "Ativo"], ["Já Aqui Ltda", CNPJ_AMBOS, "Inativo"]]);
    const p = await enviarPlanilha("clientes", planilha, "previa");
    expect(p.json.analise.nota).toBe("1 cliente entra inativo, como no sistema anterior.");
    expect(p.json.analise.linhas[0].avisos).toEqual(["Inativo no sistema anterior: entra inativo."]);
    const r = await enviarPlanilha("clientes", planilha);
    expect(r.json).toMatchObject({ criados: 2, atualizados: 1 });
    expect(r.json.observacoes).toContain("1 cliente entrou inativo, como no sistema anterior.");
    const situacao = Object.fromEntries((await prisma.cliente.findMany({ where: { empresaId: "e1" } })).map((c: any) => [c.cpfCnpj.replace(/\D/g, ""), c.ativo]));
    // O que já estava no Frivo fica com a situação daqui
    expect(situacao).toEqual({ [CNPJ_A]: false, [CNPJ_F]: true, [CNPJ_AMBOS]: true });
    const contas = await enviarPlanilha("receitas", csv([["Nome do cliente", "Descrição", "Valor", "Emissão", "Vencimento", "Categoria"], ["Clínica Alfa", "Manutenção", "350,00", "20/12/2026", "10/01/2027", "Receitas de Serviços"]]));
    expect(contas.json).toMatchObject({ criados: 1, comErro: 0 });
    const conta = await prisma.contaReceber.findFirstOrThrow({ where: { empresaId: "e1" }, include: { cliente: true } });
    expect([conta.cliente.nome, conta.cliente.ativo, conta.dataCompetencia.toISOString().slice(0, 10)]).toEqual(["Clínica Alfa", false, "2026-12-20"]);
    expect((await desfazer(contas.json.loteId)).json.ok).toBe(true);
    // Sem nenhum inativo, a conferência não diz nada
    expect((await enviarPlanilha("clientes", csv([["Nome", "CNPJ/CPF", "Situação"], ["Mercado Novo", CNPJ_F, "Ativo"]]), "previa")).json.analise.nota).toBeUndefined();
  });
});
