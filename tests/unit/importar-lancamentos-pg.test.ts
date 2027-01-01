/**
 * Importar receitas e despesas numa planilha só, com as rotas reais e o Prisma real num PostgreSQL real:
 *  - a prévia não grava e lista o que não existe; confirmar cria só o que foi marcado e lança os dois lados;
 *  - a 2ª rodada não lança em dobro nem repete o cadastro; nada de outra empresa entra;
 *  - quem lança só um lado, e quem não cadastra, fica só com o que pode; o lote único desfaz os dois lados.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/importar-lancamentos-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { gerarCsv, lerPlanilha } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_importar_lancamentos_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Zé", email: "ze@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const CNPJ_A = "11222333000181", CNPJ_NOVO = "45.723.174/0001-10";
const CAB = ["vencimento", "data_da_baixa", "valor", "categoria", "descricao", "cliente_ou_fornecedor", "cnpj_cpf", "centro_de_custo", "conta_financeira"];
const LINHAS = [
  ["10/01/2027", "", "1.250,37", "Receitas de Serviços", "Manutenção", "Clínica Alfa", "", "", ""],
  ["12/01/2027", "", "830,19", "Instalações", "Split", "Mercado Novo", CNPJ_NOVO, "Obra Sul", "Caixa"],
  ["05/01/2026", "05/01/2026", "-154,23", "Combustível", "Diesel", "Posto Beta", "", "", ""],
  ["20/01/2027", "", "-71,90", "Pedágio", "Praça 3", "", "", "Obra Sul", ""],
];
const arquivo = (ls: string[][] = LINHAS, cab = CAB) => new File([gerarCsv([cab, ...ls])], "janeiro.csv", { type: "text/csv" });

async function enviar(campos: Record<string, string | File>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const mod = await import("@/app/api/importacao/lancamentos/route");
  const res = await mod.POST(new NextRequest("http://localhost/api/importacao/lancamentos", { method: "POST", body: fd }));
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
/** Marca tudo o que a prévia diz que falta, com o que faltar de nome e documento em branco */
const tudo = (p: any) => JSON.stringify({ categorias: p.faltam.categorias.map((c: any) => c.chave), centros: p.faltam.centros.map((c: any) => c.chave), pessoas: p.faltam.pessoas.map((x: any) => ({ chave: x.chave })) });
const lote = async (id: string, desfazer = false) => {
  const url = `http://localhost/api/importacao/lotes/${id}`, params = { params: Promise.resolve({ id }) };
  const res: Response = desfazer ? await (await import("@/app/api/importacao/lotes/[id]/desfazer/route")).POST(new Request(url, { method: "POST" }), params) : await (await import("@/app/api/importacao/lotes/[id]/route")).GET(new Request(url), params);
  return { status: res.status, json: (await res.json()) as any };
};

describe.skipIf(!URL_PG)("importar receitas e despesas numa planilha só (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;
  const contar = async () => Promise.all(["contaReceber", "contaPagar", "categoriaFinanceira", "centroCusto", "cliente", "fornecedor", "importacaoLote"].map((m) => prisma[m].count({ where: { empresaId: "e1" } })));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await Promise.all([import("@/app/api/importacao/lancamentos/route"), import("@/app/api/importacao/lotes/[id]/route"), import("@/app/api/importacao/lotes/[id]/desfazer/route")]);
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["importacaoLote", "pagamentoContaPagar", "contaPagarEvento", "contaPagar", "contaReceberRecebimento", "contaReceberEvento", "contaReceber", "numeracao", "contaBancaria", "centroCusto", "categoriaFinanceira", "fornecedor", "cliente", "configuracao", "empresaModulo", "usuario", "empresa"])
      await prisma[m].deleteMany({});
    esquecerModulos();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Zé", email: "ze@x.com", senha: "x" }, { id: "u2", empresaId: "e2", nome: "Ana", email: "ana@x.com", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "cA", empresaId: "e1", nome: "Clínica Alfa", cpfCnpj: CNPJ_A, tipoPessoa: "JURIDICA" }, { id: "cX", empresaId: "e2", nome: "Mercado Novo", cpfCnpj: CNPJ_NOVO, tipoPessoa: "JURIDICA" },
    ] });
    await prisma.fornecedor.createMany({ data: [{ id: "fX", empresaId: "e2", nome: "Posto Beta" }] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "catR", empresaId: "e1", nome: "Receitas de Serviços", tipo: "RECEITA" }, { id: "catD", empresaId: "e1", nome: "Combustível", tipo: "DESPESA" }, { id: "catX", empresaId: "e2", nome: "Pedágio", tipo: "DESPESA" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "b1", empresaId: "e1", nome: "Banco", padrao: true }, { id: "b2", empresaId: "e1", nome: "Caixa" }, { id: "b3", empresaId: "e1", nome: "Outra conta" }, { id: "bX", empresaId: "e2", nome: "Banco de fora", padrao: true },
    ] });
    logar();
  });

  it("a prévia lista o que não existe e não grava; confirmar cria o marcado, lança os dois lados com a conta da tela e registra um lote só", async () => {
    const antes = await contar();
    const p = await enviar({ arquivo: arquivo(), etapa: "previa" });
    expect(p.status).toBe(200);
    expect(await contar()).toEqual(antes);
    // Nada da outra empresa serve: o cliente, o fornecedor e a categoria dela não existem aqui
    expect(p.json.faltam.categorias.map((c: any) => [c.tipo, c.nome])).toEqual([["RECEITA", "Instalações"], ["DESPESA", "Pedágio"]]);
    expect(p.json.faltam.centros.map((c: any) => [c.nome, c.linhas])).toEqual([["Obra Sul", 2]]);
    expect(p.json.faltam.pessoas.map((x: any) => [x.tipo, x.nome, x.documento])).toEqual([["RECEITA", "Mercado Novo", "45723174000110"], ["DESPESA", "Posto Beta", null]]);
    expect(p.json.contas.map((c: any) => c.id)).toEqual(["b1", "b2", "b3"]);

    const r = await enviar({ arquivo: arquivo(), etapa: "confirmar", criar: tudo(p.json), conta: "b3" });
    expect(r.json).toMatchObject({ ok: true, receitas: 2, despesas: 2, baixados: 1, criados: { categorias: 2, centros: 1, clientes: 1, fornecedores: 1 } });
    const receitas = await prisma.contaReceber.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" }, include: { cliente: true, categoriaFinanceira: true, centroCusto: true } });
    expect(receitas.map((c: any) => [c.descricao, Number(c.valor), c.cliente.nome, c.contaBancariaId, c.categoriaFinanceira?.nome, c.centroCusto?.nome ?? null])).toEqual([
      ["Manutenção", 1250.37, "Clínica Alfa", "b3", "Receitas de Serviços", null], ["Split", 830.19, "Mercado Novo", "b2", "Instalações", "Obra Sul"]]);
    expect(receitas[1].cliente).toMatchObject({ empresaId: "e1", cpfCnpj: CNPJ_NOVO, tipoPessoa: "JURIDICA" });
    const despesas = await prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: { numero: "asc" }, include: { fornecedorCadastro: true, pagamentos: true } });
    expect(despesas.map((c: any) => [c.descricao, Number(c.valorTotal), c.status, c.fornecedorCadastro?.nome ?? null, c.contaBancariaId, c.pagamentos.length])).toEqual([["Diesel", 154.23, "PAGO_TOTAL", "Posto Beta", "b3", 1], ["Praça 3", 71.9, "PENDENTE", null, "b3", 0]]);
    expect(despesas[0].fornecedorCadastro.id).not.toBe("fX");
    const l = await prisma.importacaoLote.findUnique({ where: { id: r.json.loteId }, include: { itens: true } });
    expect([l.entidade, l.arquivo, l.usuarioId, l.criados, l.itens.map((i: any) => i.entidade).sort()]).toEqual(["lancamentos", "janeiro.csv", "u1", 4, ["despesas", "despesas", "receitas", "receitas"]]);

    // De novo: nada falta, nada entra em dobro
    const p2 = await enviar({ arquivo: arquivo(), etapa: "previa" });
    expect([p2.json.faltam, p2.json.resumo.criar, p2.json.resumo.erros, p2.json.resumo.fora]).toEqual([{ categorias: [], centros: [], pessoas: [] }, 0, 0, 4]);
    expect((await enviar({ arquivo: arquivo(), etapa: "confirmar" })).status).toBe(400);
  });

  it("tudo ou nada: a linha do desmarcado dá erro, nenhuma entra e nenhum cadastro nasce", async () => {
    const p = await enviar({ arquivo: arquivo(), etapa: "previa" });
    const criar = JSON.parse(tudo(p.json));
    const antes = await contar();
    const r = await enviar({ arquivo: arquivo(), etapa: "confirmar", criar: JSON.stringify({ ...criar, centros: [] }) });
    expect([r.status, r.json.erro, r.json.previa.resumo.erros]).toEqual([400, "2 linhas estão com erro. Nada foi gravado. Corrija a planilha e envie de novo.", 2]);
    expect(await contar()).toEqual(antes);
  });

  it("a linha que falha na hora de gravar desfaz a planilha inteira, com os cadastros que nasceram para ela", async () => {
    const p = await enviar({ arquivo: arquivo(), etapa: "previa" });
    const antes = await contar();
    // A conta da 2ª linha é inativada depois da conferência e antes da gravação
    const servidor = await import("@/lib/importacao/lancamentos-server");
    const { lerCriar } = await import("@/lib/importacao/lancamentos");
    const quem = { id: "u1", nome: "Zé", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais() } as any;
    const conferencia = await servidor.conferirLancamentos(quem, { tabela: lerPlanilha(gerarCsv([CAB, ...LINHAS]) as any, "janeiro.csv", 5e6), leitura: null, criar: lerCriar(tudo(p.json)), contaId: null });
    await prisma.contaBancaria.delete({ where: { id: "b2" } });
    await expect(servidor.gravarLancamentos(quem, conferencia, "janeiro.csv")).rejects.toThrow(/^Linha 3 .*Nada foi gravado\.$/);
    expect(await contar()).toEqual(antes);
  });

  it("quem lança só despesas: a receita dá erro e nem aparece no que falta; sem cadastrar, marcar não cria", async () => {
    logar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    const p = await enviar({ arquivo: arquivo(), etapa: "previa" });
    expect(p.json.faltam.pessoas.map((x: any) => x.tipo)).toEqual(["DESPESA"]);
    expect(p.json.semCriar).toMatchObject({ categorias: expect.stringMatching(/não cadastra categorias/), centros: expect.any(String), clientes: expect.any(String), fornecedores: null });
    const r = await enviar({ arquivo: arquivo(), etapa: "confirmar", criar: tudo(p.json) });
    expect([r.status, r.json.previa.resumo.erros]).toEqual([400, 3]);
    // Só com a despesa que não depende de cadastro que falta, entra
    const so = await enviar({ arquivo: arquivo([LINHAS[2]]), etapa: "confirmar", criar: tudo(p.json) });
    expect(so.json).toMatchObject({ receitas: 0, despesas: 1, criados: { categorias: 0, centros: 0, clientes: 0, fornecedores: 1 } });
    expect(await prisma.contaReceber.count()).toBe(0);
    logar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await enviar({ arquivo: arquivo(), etapa: "previa" })).status).toBe(403);
    sessao.atual = null;
    expect((await enviar({ arquivo: arquivo(), etapa: "previa" })).status).toBe(401);
  });

  it("o cliente cadastrado sem CPF nem CNPJ é achado pelo nome; dois com o mesmo nome pedem para escolher", async () => {
    await prisma.cliente.createMany({ data: [
      { id: "cS", empresaId: "e1", nome: "Condomínio Sol", tipoPessoa: "JURIDICA" },
      { id: "cR1", empresaId: "e1", nome: "Padaria Real", tipoPessoa: "JURIDICA" }, { id: "cR2", empresaId: "e1", nome: "Padaria Real", tipoPessoa: "JURIDICA" },
    ] });
    const linha = (nome: string, doc = "", descricao = "Limpeza") => ["10/01/2027", "", "300,00", "Receitas de Serviços", descricao, nome, doc, "", ""];
    // Com o CNPJ só na planilha, é o mesmo cliente: não nasce outro com o nome dele
    const p = await enviar({ arquivo: arquivo([linha("condominio sol"), linha("Condomínio Sol", CNPJ_NOVO, "Visita")]), etapa: "previa" });
    expect(p.json.faltam.pessoas).toEqual([]);
    expect(p.json.linhas.map((l: any) => [l.status, l.erros])).toEqual([["criar", []], ["criar", []]]);
    const r = await enviar({ arquivo: arquivo([linha("condominio sol"), linha("Condomínio Sol", CNPJ_NOVO, "Visita")]), etapa: "confirmar", criar: tudo(p.json) });
    expect(r.json).toMatchObject({ receitas: 2, criados: { clientes: 0 } });
    expect(await prisma.contaReceber.count({ where: { clienteId: "cS" } })).toBe(2);
    expect((await prisma.cliente.findUnique({ where: { id: "cS" } })).cpfCnpj).toBeNull();

    const d = await enviar({ arquivo: arquivo([linha("Padaria Real")]), etapa: "previa" });
    expect(d.json.linhas[0].erros.join(" ")).toMatch(/há mais de um cliente com o nome “Padaria Real”/);
    expect(d.json.faltam.pessoas).toEqual([]);
  });

  it("o cliente novo respeita o que a empresa exige no cadastro; a conta de outra empresa não vale", async () => {
    await prisma.configuracao.create({ data: { empresaId: "e1", clienteEmailObrigatorio: true } });
    const p = await enviar({ arquivo: arquivo(), etapa: "previa", conta: "bX" });
    expect(p.json.semCriar.clientes).toMatch(/exige e-mail/);
    await prisma.contaBancaria.updateMany({ where: { empresaId: "e1" }, data: { padrao: false } });
    expect(await enviar({ arquivo: arquivo([LINHAS[0], LINHAS[2]]), etapa: "confirmar", criar: tudo(p.json), conta: "bX" })).toMatchObject({ status: 400, json: { erro: "Escolha a conta financeira." } });
    await prisma.contaBancaria.update({ where: { id: "b1" }, data: { padrao: true } });
    expect((await enviar({ arquivo: arquivo(), etapa: "confirmar", criar: tudo(p.json), conta: "bX" })).status).toBe(400);
    const r = await enviar({ arquivo: arquivo([LINHAS[0], LINHAS[2]]), etapa: "confirmar", criar: tudo(p.json), conta: "bX" });
    expect(r.json.criados.clientes).toBe(0);
    expect((await prisma.contaReceber.findFirst({ where: { empresaId: "e1" } })).contaBancariaId).toBe("b1");
  });

  it("desfazer o lote tira os dois lados, estorna a baixa da planilha e deixa a que teve movimento e os cadastros", async () => {
    const p = await enviar({ arquivo: arquivo(), etapa: "previa" });
    const r = await enviar({ arquivo: arquivo(), etapa: "confirmar", criar: tudo(p.json) });
    const mov = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", descricao: "Split" } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: mov.id, valor: 10, data: new Date("2026-01-06"), contaBancariaId: "b1" } });
    const pd = await lote(r.json.loteId);
    expect(pd.json.nota).toMatch(/cada receita e cada despesa/);
    expect([pd.json.apagar.length, pd.json.ficam.length]).toEqual([3, 1]);
    expect((await lote(r.json.loteId, true)).json.apagados).toBe(3);
    expect(await prisma.contaPagar.count({ where: { empresaId: "e1", status: { not: "CANCELADO" } } })).toBe(0);
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1", status: { not: "CANCELADO" } } })).toBe(1);
    expect(await prisma.fornecedor.count({ where: { empresaId: "e1" } })).toBe(1);
    // Outra empresa não vê o lote
    logar(permissoesTotais(), "e2", "u2");
    expect((await lote(r.json.loteId)).status).toBe(404);
  });

  it("planilha só de despesas, sem sinal de menos: cria o fornecedor com o CNPJ e a categoria, e lança as contas", async () => {
    const cab = ["Fornecedor", "CNPJ do fornecedor", "Descrição", "Vencimento", "Valor", "Categoria"];
    const ls = [["Tubos Serra Azul", CNPJ_NOVO, "Tubo de cobre", "05/01/2027", "1.890,10", "Tubulação"], ["Tubos Serra Azul", CNPJ_NOVO, "Conexões", "07/01/2027", "412,37", "Tubulação"], ["Galpão Vista Alegre", "", "Aluguel", "06/01/2027", "2.500,00", "Combustível"]];
    const p = await enviar({ arquivo: arquivo(ls, cab), etapa: "previa" });
    expect([p.json.leitura, p.json.colunasIgnoradas]).toEqual(["DESPESAS", []]);
    expect(p.json.faltam.pessoas.map((x: any) => [x.nome, x.documento])).toEqual([["Galpão Vista Alegre", null], ["Tubos Serra Azul", "45723174000110"]]);
    const r = await enviar({ arquivo: arquivo(ls, cab), etapa: "confirmar", criar: tudo(p.json) });
    expect(r.json).toMatchObject({ ok: true, receitas: 0, despesas: 3, criados: { categorias: 1, fornecedores: 2 } });
    const contas = await prisma.contaPagar.findMany({ where: { empresaId: "e1" }, orderBy: { dataVencimento: "asc" }, include: { fornecedorCadastro: true } });
    expect(contas.map((c: any) => [c.descricao, Number(c.valorTotal), c.fornecedorCadastro?.nome])).toEqual([["Tubo de cobre", 1890.1, "Tubos Serra Azul"], ["Aluguel", 2500, "Galpão Vista Alegre"], ["Conexões", 412.37, "Tubos Serra Azul"]]);
  });

  it("o modelo tem uma receita e uma despesa de exemplo e volta sem erro de leitura; a planilha de erros sai com o motivo", async () => {
    const { GET } = await import("@/app/api/importacao/lancamentos/modelo/route");
    for (const formato of ["xlsx", "csv"]) {
      const res = await GET(new NextRequest(`http://localhost/api/importacao/lancamentos/modelo?formato=${formato}`));
      const buf = Buffer.from(await res.arrayBuffer());
      const t = lerPlanilha(buf, `m.${formato}`, 5e6);
      expect(t.length).toBe(3);
      const p = await enviar({ arquivo: new File([buf], `m.${formato}`), etapa: "previa" });
      expect(p.json.linhas.map((l: any) => l.tipo)).toEqual(["RECEITA", "DESPESA"]);
      expect(p.json.colunasIgnoradas).toEqual([]);
    }
    const { POST } = await import("@/app/api/importacao/lancamentos/erros/route");
    const e = await POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ erros: [{ linha: 4, erros: ["vencimento: obrigatório."], valores: { valor: "-10" } }] }) }));
    const t = lerPlanilha(Buffer.from(await e.arrayBuffer()), "e.xlsx", 5e6);
    expect([t[0].at(-1), t[1].at(-1)]).toEqual(["motivo_do_erro", "vencimento: obrigatório."]);
  });

  it("sem coluna de competência, a conta grava a data da emissão; trocada na conferência, grava o vencimento", async () => {
    const cab = ["Data de emissão", "vencimento", "valor", "categoria", "descricao", "cliente_ou_fornecedor"];
    const ls = [["28/12/2026", "10/01/2027", "1.250,37", "Receitas de Serviços", "Manutenção", "Clínica Alfa"], ["15/12/2026", "20/01/2027", "-71,90", "Combustível", "Diesel", ""]];
    const dia = (d: Date) => d.toISOString().slice(0, 10);
    const gravadas = async () => [dia((await prisma.contaReceber.findFirstOrThrow({ where: { empresaId: "e1", status: { not: "CANCELADO" } } })).dataCompetencia), dia((await prisma.contaPagar.findFirstOrThrow({ where: { empresaId: "e1", status: { not: "CANCELADO" } } })).dataCompetencia)];
    const p = await enviar({ arquivo: arquivo(ls, cab), etapa: "previa" });
    expect(p.json.colunas.ligadas.data_de_competencia).toBe("Data de emissão");
    const r = await enviar({ arquivo: arquivo(ls, cab), etapa: "confirmar" });
    expect(r.json).toMatchObject({ ok: true, receitas: 1, despesas: 1 });
    expect(await gravadas()).toEqual(["2026-12-28", "2026-12-15"]);
    expect((await lote(r.json.loteId, true)).json.apagados).toBe(2);
    const ligacoes = JSON.stringify({ ...p.json.colunas.ligadas, data_de_competencia: null });
    expect((await enviar({ arquivo: arquivo(ls, cab), etapa: "confirmar", ligacoes })).json).toMatchObject({ ok: true, receitas: 1, despesas: 1 });
    expect(await gravadas()).toEqual(["2027-01-10", "2027-01-20"]);
  });
});
