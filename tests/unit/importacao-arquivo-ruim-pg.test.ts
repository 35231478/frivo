/**
 * Importação de planilha com ARQUIVO RUIM, pelas rotas reais num PostgreSQL real (schema descartável). Dados fictícios.
 * Colunas trocadas, data americana, valor com ponto, CNPJ repetido, linhas vazias, 5 mil linhas e os arquivos do Conta
 * Azul, do Field e do Omie. A regra: o erro diz a linha e o que corrigir, e nada entra pela metade.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/importacao-arquivo-ruim-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarXlsx } from "@/lib/folha/planilha";
import { cnpjValido } from "@/lib/documento";

const URL_PG = process.env.PG_TESTE_URL;
/** A trava da importação é por empresa e vale para o banco inteiro: nome próprio, para não segurar os outros testes */
const EMPRESA = `ruim-${process.pid}`;
const SCHEMA = `teste_arquivo_ruim_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => {}) }));
vi.setConfig({ testTimeout: 120_000 });

type Linhas = (string | number)[][];
const CNPJ_A = "11.222.333/0001-81", CNPJ_B = "11.444.777/0001-61", CNPJ_ZERO = "01.438.784/0001-05";
const xlsx = (...abas: Linhas[]) => new File([new Uint8Array(gerarXlsx(abas.map((linhas, i) => ({ nome: `Aba ${i + 1}`, linhas }))))], "planilha.xlsx");
const texto = (t: string, latin1 = false) => new File([latin1 ? new Uint8Array(Buffer.from(t, "latin1")) : t], "planilha.csv", { type: "text/csv" });
async function enviar(entidade: string, arquivo: File, etapa: "previa" | "confirmar" = "previa") {
  const fd = new FormData();
  fd.append("arquivo", arquivo); fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const erros = (r: any): Record<number, string> => Object.fromEntries(r.json.analise.linhas.filter((l: any) => l.status === "erro").map((l: any) => [l.linha, l.erros.join(" | ")]));

describe.skipIf(!URL_PG)("importação com arquivo ruim (PostgreSQL real)", () => {
  let prisma: any;
  /** Tudo o que uma importação poderia deixar para trás */
  const rastro = async () => Object.fromEntries(await Promise.all(["cliente", "unidade", "fornecedor", "produto", "contaReceber", "contaReceberEvento", "contaReceberRecebimento", "contaPagar", "tecnico", "cargo", "importacaoLote", "importacaoLoteItem"]
    .map(async (m) => [m, await prisma[m].count()])));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/importacao/[entidade]/route");
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    for (const m of ["importacaoLoteItem", "importacaoLote", "contaReceberRecebimento", "contaReceberEvento", "contaReceber", "pagamentoContaPagar", "contaPagar", "numeracao", "contaBancaria", "categoriaFinanceira", "unidade", "cliente", "fornecedor", "produto", "tecnico", "cargo", "usuario", "empresa"])
      await prisma[m].deleteMany({});
    await prisma.empresa.create({ data: { id: EMPRESA, nome: "Polar (fictícia)", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: EMPRESA, nome: "Marta", email: "marta@x.com", senha: "x" } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "catR", empresaId: EMPRESA, nome: "Receitas de Serviços", tipo: "RECEITA" }, { id: "catD", empresaId: EMPRESA, nome: "Combustível", tipo: "DESPESA" }] });
    await prisma.contaBancaria.create({ data: { id: "cb", empresaId: EMPRESA, nome: "Conta principal", padrao: true } });
    await prisma.cliente.create({ data: { id: "cA", empresaId: EMPRESA, nome: "Clínica Alfa (fictícia)", cpfCnpj: CNPJ_A, tipoPessoa: "JURIDICA" } });
    sessao.atual = { user: { id: "u1", name: "Marta", email: "marta@x.com", empresaId: EMPRESA, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  /** Confirma um arquivo com erro: recusa e nada fica no banco */
  async function recusaInteira(entidade: string, arquivo: File, n: number) {
    const antes = await rastro();
    const r = await enviar(entidade, arquivo, "confirmar");
    expect(r.status).toBe(400);
    expect(r.json.erro).toBe(`${n === 1 ? "1 linha está" : `${n} linhas estão`} com erro. Nada foi gravado. Corrija a planilha e envie de novo.`);
    expect(await rastro()).toEqual(antes);
  }
  const CAB = ["cnpj_cpf", "descricao", "valor", "vencimento", "categoria"];
  const receita = (valor: string | number, vencimento: string | number, i = 0) => [CNPJ_A, `Manutenção ${i}`, valor, vencimento, "Receitas de Serviços"];

  it("colunas trocadas: cada linha diz a coluna que não faz sentido, e nada entra", async () => {
    const arq = () => xlsx([["nome", "cnpj_cpf"], ["11.444.777/0001-61", "Mercado Beta"], ["01.438.784/0001-05", "Escola Gama"], ["compras@x.com", "Padaria"]]);
    const e = erros(await enviar("clientes", arq()));
    expect(e[2]).toBe("nome: “11.444.777/0001-61” não parece um nome. Confira se a coluna é a certa. | cnpj_cpf: “Mercado Beta” não é um CNPJ (14 dígitos) nem um CPF (11 dígitos). Corrija o número ou confira se a coluna é a certa.");
    expect(Object.keys(e)).toEqual(["2", "3", "4"]);
    await recusaInteira("clientes", arq(), 3);
    const r = erros(await enviar("receitas", xlsx([CAB, receita("10/01/2027", "1.250,00")])));
    expect(r[2]).toBe("valor: “10/01/2027” não é um número. Escreva como 1250,00. | vencimento: “1.250,00” não é uma data (use dd/mm/aaaa).");
  });

  it("data americana: a que só existe em mês/dia vira erro com a data certa; as que servem dos dois jeitos também não passam caladas", async () => {
    const arq = () => xlsx([CAB, receita("100,00", "12/25/2026", 1), receita("100,00", "03/04/2027", 2), receita("100,00", 46450, 3), receita("100,00", "05/05/2027", 4)]);
    const e = erros(await enviar("receitas", arq()));
    expect(e[2]).toBe("vencimento: “12/25/2026” está em mês/dia/ano. Escreva 25/12/2026.");
    expect(e[3]).toBe("vencimento: “03/04/2027” pode estar com dia e mês trocados, porque a coluna tem datas em mês/dia/ano. Escreva todas em dd/mm/aaaa.");
    expect(e[4]).toMatch(/^vencimento: “\d\d\/\d\d\/2027” pode estar/);
    expect(e[5]).toBeUndefined(); // dia e mês iguais: não há como trocar
    await recusaInteira("receitas", arq(), 3);
    // Uma data digitada errada entre datas brasileiras é só um erro de digitação: as outras valem
    const isolada = erros(await enviar("receitas", xlsx([CAB, receita("1", "25/12/2026", 1), receita("1", "30/12/2026", 2), receita("1", "12/25/2026", 3), receita("1", "03/04/2027", 4)])));
    expect(Object.keys(isolada)).toEqual(["4"]);
    // Sem nenhuma americana, a ambígua é brasileira; a data com hora vale o dia
    const br = await enviar("receitas", xlsx([CAB, receita("1", "03/04/2027", 1), receita("1", "31/12/2026 00:00:00", 2)]), "confirmar");
    expect(br.json).toMatchObject({ criados: 2 });
    expect((await prisma.contaReceber.findFirst({ where: { descricao: "Manutenção 1" } })).dataVencimento.toISOString().slice(0, 10)).toBe("2027-04-03");
    // O ano com dois algarismos vale 20aa até dez anos à frente; depois disso o século fica em dúvida
    expect(erros(await enviar("receitas", xlsx([CAB, receita("1", "03/04/27")])))).toEqual({});
    expect(erros(await enviar("receitas", xlsx([CAB, receita("1", "03/04/98")])))[2]).toBe("vencimento: “03/04/98” está sem o ano completo. Escreva 03/04/2098.");
  });

  it("valor com ponto: 1250.50 entra como mil duzentos e cinquenta e cinquenta; 1.250 ao lado dele é erro, sozinho é milhar", async () => {
    const ok = await enviar("receitas", xlsx([CAB, receita("1250.50", "10/01/2027", 1), receita("R$ 1.250,50", "10/01/2027", 2), receita(1250.5, "10/01/2027", 3)]), "confirmar");
    expect(ok.json).toMatchObject({ criados: 3 });
    expect((await prisma.contaReceber.findMany({ select: { valor: true } })).map((c: any) => Number(c.valor))).toEqual([1250.5, 1250.5, 1250.5]);
    const arq = () => xlsx([CAB, receita("980.50", "10/02/2027", 4), receita("1.250", "10/02/2027", 5), receita("1,250.00", "10/02/2027", 6)]);
    const e = erros(await enviar("receitas", arq()));
    expect(e).toEqual({ 3: "valor: “1.250” pode ser lido de dois jeitos. Escreva com os centavos: 1250,00 ou 1,25." });
    await recusaInteira("receitas", arq(), 1);
    const milhar = await enviar("receitas", xlsx([CAB, receita("1.250", "10/03/2027", 7)]), "confirmar");
    expect(milhar.json).toMatchObject({ criados: 1 });
    expect(Number((await prisma.contaReceber.findFirst({ where: { descricao: "Manutenção 7" } })).valor)).toBe(1250);
  });

  it("CNPJ repetido (com e sem pontuação), sem o zero da frente e em notação científica", async () => {
    const arq = () => xlsx([["nome", "cnpj_cpf"], ["Mercado Beta", CNPJ_B], ["Mercado Beta filial", "11444777000161"], ["Escola Gama", "1,14448E+13"], ["Errado", "11.444.777/0001-62"]]);
    const e = erros(await enviar("clientes", arq()));
    expect(e).toEqual({
      3: "Repete a linha 2 (mesmo CNPJ/CPF): no Frivo é um cliente só. Se é outra filial ou outro local dele, importe como unidade desse cliente (planilha de unidades).",
      4: "cnpj_cpf: o Excel cortou o número (“1,14448E+13”). Formate a coluna como Texto e digite o documento de novo.",
      5: "cnpj_cpf: “11.444.777/0001-62” não é um CNPJ válido, o dígito verificador não confere. Corrija o número.",
    });
    await recusaInteira("clientes", arq(), 3);
    const zero = await enviar("clientes", xlsx([["nome", "cnpj_cpf"], ["Escola Gama", 1438784000105]]), "confirmar");
    expect(zero.json).toMatchObject({ criados: 1 });
    expect((await prisma.cliente.findFirst({ where: { nome: "Escola Gama" } })).cpfCnpj).toBe(CNPJ_ZERO);
  });

  it("linhas vazias no começo, no meio e no fim: a numeração do erro é a da planilha", async () => {
    const r = await enviar("clientes", xlsx([[], [], ["nome", "email"], ["Mercado Beta", ""], [], ["", "", ""], ["Escola Gama", "sem-arroba"], [], []]));
    expect(r.json.analise.resumo).toMatchObject({ total: 2, criar: 1, erros: 1 });
    expect(Object.keys(erros(r))).toEqual(["7"]);
    const csv = await enviar("clientes", texto("nome;email\r\n\r\nMercado Beta;\r\n;;;\r\nEscola Gama;sem-arroba\r\n"));
    expect(Object.keys(erros(csv))).toEqual(["5"]);
  });

  it("uma linha que falha ao gravar desfaz as anteriores, o cargo novo e o lote, e diz qual foi", async () => {
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION ${SCHEMA}.recusa() RETURNS trigger AS $$ BEGIN IF NEW.nome = 'Terceiro' THEN RAISE EXCEPTION 'falhou'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER recusa BEFORE INSERT ON ${SCHEMA}.tecnicos FOR EACH ROW EXECUTE FUNCTION ${SCHEMA}.recusa()`);
    try {
      const antes = await rastro();
      const r = await enviar("colaboradores", xlsx([["cpf", "nome", "cargo"], ["529.982.247-25", "Primeiro", "Mecânico novo"], ["111.444.777-35", "Segundo", ""], ["390.533.447-05", "Terceiro", ""]]), "confirmar");
      expect(r.status).toBe(409);
      expect(r.json).toEqual({ erro: "Linha 4 (Terceiro): Não foi possível gravar esta linha. Gere a prévia de novo. Nada foi gravado.", linha: 4 });
      expect(await rastro()).toEqual(antes);
    } finally { await prisma.$executeRawUnsafe(`DROP TRIGGER recusa ON ${SCHEMA}.tecnicos`); }
  });

  it("arquivo do Conta Azul (contas a receber): título do relatório, total no fim e Windows-1252", async () => {
    const t = ["Relatório de contas a receber;;;;", "Período: 01/01/2027 a 31/01/2027;;;;", "",
      "Nome do cliente;CPF/CNPJ do cliente;Descrição;Valor;Data de vencimento;Categoria",
      `Clínica Alfa (fictícia);${CNPJ_A};Manutenção janeiro;1.250,00;10/01/2027;Receitas de Serviços`,
      `Clínica Alfa (fictícia);${CNPJ_A};Visita técnica;abc;10/01/2027;Receitas de Serviços`, "Total;;;1.250,00;;"];
    const r = await enviar("receitas", texto(t.join("\r\n"), true));
    expect(r.json.analise.resumo).toMatchObject({ total: 3, criar: 1, erros: 1, fora: 1 });
    expect(erros(r)[6]).toMatch(/^valor: “abc” não é um número\./);
    await recusaInteira("receitas", texto(t.join("\r\n"), true), 1);
    const certo = await enviar("receitas", texto(t.filter((_, i) => i !== 5).join("\r\n"), true), "confirmar");
    expect(certo.json).toMatchObject({ criados: 1 });
    expect((await prisma.contaReceber.findFirst({})).descricao).toBe("Manutenção janeiro");
  });

  it("arquivo do Field (clientes) com a capa na primeira aba: lê a aba que tem as colunas", async () => {
    const dados: Linhas = [["Nome", "CPF/CNPJ", "E-mail", "Telefone", "Cidade", "Estado"], ["Mercado Beta (fictício)", CNPJ_B, "compras@beta.ficticio", "(31) 3333-2000", "Contagem", "MG"]];
    const r = await enviar("clientes", xlsx([["Exportação de clientes"], ["Gerado em 22/12/2026"]], dados), "confirmar");
    expect(r.json).toMatchObject({ criados: 1 });
    expect(await prisma.cliente.findFirst({ where: { cpfCnpj: CNPJ_B } })).toMatchObject({ cidade: "Contagem", estado: "MG" });
  });

  it("arquivo do Omie (clientes e contas a receber): título acima do cabeçalho, asterisco no obrigatório e data com hora", async () => {
    const c = await enviar("clientes", xlsx([["Omie - Clientes"], [], ["Razão Social *", "Nome Fantasia", "CNPJ / CPF *", "E-mail", "Cidade", "Estado"],
      ["Mercado Beta Ltda (fictício)", "Mercado Beta", CNPJ_B, "compras@beta.ficticio", "Contagem", "MG"]]), "confirmar");
    expect(c.json, JSON.stringify(c.json)).toMatchObject({ criados: 1 });
    const r = await enviar("receitas", xlsx([["Omie - Contas a Receber"], ["Cliente (Nome Fantasia)", "CNPJ/CPF", "Vencimento", "Valor da Conta", "Categoria", "Observação", "Descrição"],
      ["Mercado Beta", CNPJ_B, "10/01/2027 00:00:00", 1250.5, "Receitas de Serviços", "", "Contrato"]]), "confirmar");
    expect(r.json, JSON.stringify(r.json)).toMatchObject({ criados: 1 });
  });

  /** CNPJs fictícios com o dígito certo */
  const cnpj = (i: number) => {
    const b = `${String(20_000_000 + i)}0001`;
    const dv = (s: string) => { let p = s.length - 7, t = 0; for (const c of s) { t += Number(c) * p--; if (p < 2) p = 9; } const r = t % 11; return r < 2 ? 0 : 11 - r; };
    const d = `${b}${dv(b)}`; return `${d}${dv(d)}`;
  };
  it("5 mil linhas: um erro na última não deixa nenhuma entrar; corrigida, entram as 5 mil", async () => {
    expect(cnpjValido(cnpj(7))).toBe(true);
    const linhas: Linhas = [["nome", "cnpj_cpf", "cidade"], ...Array.from({ length: 5000 }, (_, i) => [`Cliente ${i}`, cnpj(i), "Contagem"])];
    const ruim = linhas.map((l, i) => (i === 5000 ? ["Último", "123", "Contagem"] : l));
    await recusaInteira("clientes", xlsx(ruim), 1);
    const t = Date.now();
    const r = await enviar("clientes", xlsx(linhas), "confirmar");
    console.info(`5 mil clientes: ${Date.now() - t} ms`);
    expect(r.json).toMatchObject({ criados: 5000 });
    expect(await prisma.cliente.count()).toBe(5001);
    expect(await prisma.unidade.count()).toBe(5000);
    expect((await prisma.importacaoLote.findFirst({ include: { _count: { select: { itens: true } } } }))._count.itens).toBe(10000);
    const acima = await enviar("clientes", xlsx([...linhas, ["Mais um", "", ""]]));
    expect(acima.status).toBe(400);
    expect(acima.json.erro).toMatch(/limite é 5000/);
  });

  it("5 mil receitas em aberto e 5 mil despesas pagas entram inteiras", async () => {
    let t = Date.now();
    const r = await enviar("receitas", xlsx([CAB, ...Array.from({ length: 5000 }, (_, i) => receita("150,00", "10/01/2027", i))]), "confirmar");
    console.info(`5 mil receitas em aberto: ${Date.now() - t} ms`);
    expect(r.json, JSON.stringify(r.json).slice(0, 300)).toMatchObject({ criados: 5000 });
    t = Date.now();
    const d = await enviar("despesas", xlsx([["descricao", "valor", "vencimento", "categoria", "data_do_pagamento"], ...Array.from({ length: 5000 }, (_, i) => [`Gasto ${i}`, "10,00", "10/11/2026", "Combustível", "10/11/2026"])]), "confirmar");
    console.info(`5 mil despesas pagas: ${Date.now() - t} ms`);
    expect(d.json, JSON.stringify(d.json).slice(0, 300)).toMatchObject({ criados: 5000 });
    expect(await prisma.pagamentoContaPagar.count()).toBe(5000);
  }, 200_000);

  it("5 mil receitas já recebidas: entram inteiras, com número sem repetição", async () => {
    const linhas: Linhas = [[...CAB, "data_do_recebimento"], ...Array.from({ length: 5000 }, (_, i) => [...receita("150,00", "10/11/2026", i), "10/11/2026"])];
    const t = Date.now();
    const r = await enviar("receitas", xlsx(linhas), "confirmar");
    console.info(`5 mil receitas recebidas: ${Date.now() - t} ms`);
    expect(r.json, JSON.stringify(r.json).slice(0, 300)).toMatchObject({ criados: 5000 });
    expect(await prisma.contaReceberRecebimento.count()).toBe(5000);
    expect((await prisma.contaReceber.groupBy({ by: ["numero"] })).length).toBe(5000);
    expect(await prisma.contaReceber.count({ where: { status: "RECEBIDO" } })).toBe(5000);
  }, 200_000);
});
