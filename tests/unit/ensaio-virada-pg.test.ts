/**
 * Ensaio da virada — a troca do sistema anterior pelo Frivo, em miniatura, pelas rotas reais e o Prisma real num
 * PostgreSQL real (schema descartável via `prisma db push`). Dados fictícios.
 *  - a mensalidade que o sistema anterior já cobrou entra ligada ao contrato (coluna "contrato") e, ativado o contrato, a
 *    rotina de faturamento NÃO cobra esse mês de novo; o contrato sem mensalidade ligada segue cobrando;
 *  - a linha com contrato de outro cliente, contrato que não existe ou mês já cobrado não entra;
 *  - o estoque pela planilha do sistema anterior (o código de lá, que a de produtos guardou como código de origem);
 *  - colaborador com a função "Auxiliar" entra como técnico de campo;
 *  - a conferência da virada (os totais em R$) e o aviso do saldo inicial antigo.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/ensaio-virada-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { gerarCsv } from "@/lib/folha/planilha";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ensaio_virada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 180_000 });

const logar = () => { sessao.atual = { user: { id: "u1", name: "Bia", email: "bia@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
const CNPJ_A = "11.222.333/0001-81", CNPJ_B = "11.444.777/0001-61";

const csv = (linhas: (string | number)[][], nome = "planilha.csv") => new File([gerarCsv(linhas.map((l) => l.map(String)))], nome, { type: "text/csv" });
async function importar(entidade: string, arquivo: File, etapa: "previa" | "confirmar" = "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  fd.append("etapa", etapa);
  const mod = await import("@/app/api/importacao/[entidade]/route");
  const res: Response = await mod.POST(new NextRequest(`http://localhost/api/importacao/${entidade}`, { method: "POST", body: fd }), { params: Promise.resolve({ entidade }) });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}
const CAB_RECEITAS = ["Data de competência", "Data de vencimento", "Data de recebimento", "Valor (R$)", "Descrição", "CPF/CNPJ", "Categoria", "Conta bancária", "Contrato"];

describe.skipIf(!URL_PG)("ensaio da virada (PostgreSQL real)", () => {
  let prisma: any;
  let esquecerModulos: (e?: string) => void;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    await import("@/app/api/importacao/[entidade]/route");
  }, 240_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    const tabelas: { tablename: string }[] = await prisma.$queryRawUnsafe(`SELECT tablename FROM pg_tables WHERE schemaname = '${SCHEMA}' AND tablename <> '_prisma_migrations'`);
    await prisma.$executeRawUnsafe(`TRUNCATE ${tabelas.map((t) => `"${SCHEMA}"."${t.tablename}"`).join(", ")} CASCADE`);
    esquecerModulos();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Gélida (fictícia)", cnpj: "73915428000138", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Bia", email: "bia@x.com", senha: "x" } });
    await prisma.categoriaFinanceira.create({ data: { id: "catC", empresaId: "e1", nome: "Contratos de manutenção", tipo: "RECEITA" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Fictício Sul", padrao: true, saldoInicial: 1000, saldoInicialEm: new Date("2026-12-01T00:00:00Z") } });
    logar();
    const cli = await importar("clientes", csv([
      ["Nome", "CPF/CNPJ", "Tipo de pessoa", "E-mail", "CEP", "Logradouro", "Número", "Bairro", "Cidade", "Estado"],
      ["Clínica Fictícia A", CNPJ_A, "Jurídica", "a@x.com", "89201-000", "Rua XV", "10", "Centro", "Joinville", "SC"],
      ["Hotel Fictício B", CNPJ_B, "Jurídica", "b@x.com", "89201-000", "Rua XV", "20", "Centro", "Joinville", "SC"],
    ]));
    expect(cli.json.criados).toBe(2);
    const ct = await importar("contratos", csv([
      ["Nº contrato", "CPF/CNPJ do cliente", "Tipo de contrato", "Status", "Início da vigência", "Valor mensal", "Periodicidade", "Dia de vencimento", "Locais"],
      ["CT-101", CNPJ_A, "Manutenção preventiva", "Ativo", "01/01/2025", "800,00", "Mensal", "10", "Principal"],
      ["CT-102", CNPJ_B, "Manutenção preventiva", "Ativo", "01/01/2025", "500,00", "Mensal", "10", "Principal"],
    ]));
    expect(ct.json.criados).toBe(2);
    expect(await prisma.contrato.count({ where: { empresaId: "e1", status: "SUSPENSO" } })).toBe(2);
  });

  it("a mensalidade já cobrada entra ligada ao contrato e a rotina não cobra o mês de novo; o outro contrato segue cobrando", async () => {
    const arq = csv([CAB_RECEITAS,
      ["01/12/2026", "10/12/2026", "10/12/2026", "800,00", "Contrato CT-101 - mensalidade 12/2026", CNPJ_A, "Contratos de manutenção", "Banco Fictício Sul", "CT-101"],
      ["01/01/2027", "10/01/2027", "", "800,00", "Contrato CT-101 - mensalidade 01/2027", CNPJ_A, "Contratos de manutenção", "", "101"],
      ["01/12/2026", "10/12/2026", "", "500,00", "Mensalidade errada", CNPJ_B, "Contratos de manutenção", "", "CT-101"],
      ["01/12/2026", "10/12/2026", "", "500,00", "Contrato que não existe", CNPJ_B, "Contratos de manutenção", "", "CT-999"],
    ]);
    const previa = await importar("receitas", arq, "previa");
    const erros = previa.json.analise.linhas.filter((l: any) => l.status === "erro");
    expect(erros.map((l: any) => l.linha)).toEqual([4, 5]);
    expect(erros[0].erros[0]).toBe("contrato: o CT-101 é de outro cliente. Confira o CNPJ/CPF da linha ou o número do contrato.");
    expect(erros[1].erros[0]).toBe("contrato: nenhum contrato “CT-999” nesta empresa. Importe os contratos antes das receitas.");

    const r = await importar("receitas", arq);
    expect(r.json.criados).toBe(2);
    expect(r.json.observacoes).toContain("2 receitas ficaram ligadas a contrato (12/2026: 1, 01/2027: 1): o Frivo não cobra esses meses de novo ao ativar os contratos.");
    const c101 = await prisma.contrato.findFirst({ where: { numero: "CT-101" } });
    const ligadas = await prisma.contaReceber.findMany({ where: { empresaId: "e1" }, orderBy: { refMes: "asc" }, select: { contratoId: true, refAno: true, refMes: true, status: true } });
    expect(ligadas).toEqual([
      { contratoId: c101.id, refAno: 2027, refMes: 1, status: "A_RECEBER" },
      { contratoId: c101.id, refAno: 2026, refMes: 12, status: "RECEBIDO" },
    ]);

    // A mesma planilha de novo (a 2ª ida de uma planilha grande): a que já entrou fica de fora, não é "mês já cobrado"
    const denovo = await importar("receitas", arq, "previa");
    expect(denovo.json.analise.resumo).toMatchObject({ criar: 0, erros: 2, fora: 2 });
    expect(denovo.json.analise.linhas.filter((l: any) => l.status === "fora").every((l: any) => /^Já lançada: CR-\d+/.test(l.erros[0]))).toBe(true);

    // O mesmo mês de novo (outra descrição): a linha cobraria o mês duas vezes
    const dup = await importar("receitas", csv([CAB_RECEITAS, ["05/12/2026", "15/12/2026", "", "800,00", "Outra cobrança de dezembro", CNPJ_A, "Contratos de manutenção", "", "CT-101"]]), "previa");
    expect(dup.json.analise.linhas[0].erros[0]).toMatch(/^contrato: o CT-101 já tem a conta de 12\/2026 \(CR-\d+\)\. Confira antes de importar/);

    // A virada: os dois contratos ativados pela tela; a rotina do dia 22/12
    await prisma.contrato.updateMany({ where: { empresaId: "e1" }, data: { status: "ATIVO", faturamentoAutomatico: true, emitirNfseAuto: false, emitirBoletoAuto: false } });
    const antes = await prisma.contaReceber.count({ where: { empresaId: "e1" } });
    const { rodarFaturamentoContratos } = await import("@/lib/faturamento/rotina-contratos-server");
    const rodada = await rodarFaturamentoContratos({ empresaId: "e1", agora: new Date("2026-12-22T15:00:00Z") });
    expect(rodada.novas).toBe(2);
    const ex = await prisma.faturamentoContratoExecucao.findMany({ where: { empresaId: "e1" }, select: { contratoId: true, situacao: true, erro: true } });
    const do101 = ex.find((e: any) => e.contratoId === c101.id);
    const do102 = ex.find((e: any) => e.contratoId !== c101.id);
    expect(do101.situacao).toBe("CANCELADA");
    expect(do101.erro).toMatch(/^Já cobrado na conta CR-\d+\.$/);
    expect(do102.situacao).not.toBe("CANCELADA");
    // Só o CT-102 ganhou cobrança de dezembro
    const novas = await prisma.contaReceber.findMany({ where: { empresaId: "e1", id: { notIn: (await prisma.contaReceber.findMany({ where: { empresaId: "e1", refAno: { not: null }, medicaoId: null }, select: { id: true } })).map((x: any) => x.id) } }, select: { contratoId: true } });
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1" } })).toBe(antes + 1);
    expect(novas.every((n: any) => n.contratoId !== c101.id)).toBe(true);
  });

  it("voltar atrás: o desfazer do lote tira as receitas ligadas, e o mês volta a ser cobrável", async () => {
    const r = await importar("receitas", csv([CAB_RECEITAS,
      ["01/12/2026", "10/12/2026", "10/12/2026", "800,00", "Mensalidade 12", CNPJ_A, "Contratos de manutenção", "Banco Fictício Sul", "CT-101"],
      ["01/01/2027", "10/01/2027", "", "800,00", "Mensalidade 01", CNPJ_A, "Contratos de manutenção", "", "CT-101"],
    ]));
    expect(r.json.loteId).toBeTruthy();
    const mod = await import("@/app/api/importacao/lotes/[id]/desfazer/route");
    const res: Response = await mod.POST(new Request(`http://localhost/api/importacao/lotes/${r.json.loteId}/desfazer`, { method: "POST" }), { params: Promise.resolve({ id: r.json.loteId }) });
    const j = await res.json();
    expect(j).toMatchObject({ ok: true, apagados: 2, ficam: [] });
    const c101 = await prisma.contrato.findFirst({ where: { numero: "CT-101" } });
    const { contaLancadaDoContrato } = await import("@/lib/faturamento/medicao-contrato-server");
    expect(await contaLancadaDoContrato(prisma, c101.id, 2026, 12)).toBeNull();
    // O saldo volta ao inicial (o recebimento importado foi estornado)
    const { conferenciaDaVirada } = await import("@/lib/implantacao/servidor");
    expect((await conferenciaDaVirada("e1", new Date("2026-12-22T15:00:00Z"))).saldoContas).toBe(1000);
    // Uma conta por contrato e mês (até a excluída): o desfazer solta o mês, e a mesma planilha entra de novo
    const denovo = await importar("receitas", csv([CAB_RECEITAS,
      ["01/12/2026", "10/12/2026", "10/12/2026", "800,00", "Mensalidade 12", CNPJ_A, "Contratos de manutenção", "Banco Fictício Sul", "CT-101"],
      ["01/01/2027", "10/01/2027", "", "800,00", "Mensalidade 01", CNPJ_A, "Contratos de manutenção", "", "CT-101"],
    ]));
    expect(denovo.json.erros).toEqual([]);
    expect(denovo.json.criados).toBe(2);
    expect((await contaLancadaDoContrato(prisma, c101.id, 2026, 12))?.numero).toBeTruthy();
  });

  it("uma conta por contrato e mês: a 2ª linha do mesmo mês e o mês que o Frivo já gerou não entram (na prévia, não na gravação)", async () => {
    const c102 = await prisma.contrato.findFirst({ where: { numero: "CT-102" } });
    // O Frivo já gerou a cobrança prevista de dezembro do CT-102 (medição esperando aprovação)
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: c102.clienteId, numero: "CR-900", descricao: "Contrato CT-102 12/2026", valor: 500, status: "PREVISTO", contratoId: c102.id, refAno: 2026, refMes: 12, dataVencimento: new Date("2026-12-10T00:00:00Z") } });
    const p = await importar("receitas", csv([CAB_RECEITAS,
      ["01/01/2027", "10/01/2027", "", "800,00", "Mensalidade 01", CNPJ_A, "Contratos de manutenção", "", "CT-101"],
      ["15/01/2027", "20/01/2027", "", "120,00", "Adicional de janeiro", CNPJ_A, "Contratos de manutenção", "", "CT-101"],
      ["01/12/2026", "10/12/2026", "", "500,00", "Mensalidade 12", CNPJ_B, "Contratos de manutenção", "", "CT-102"],
    ]), "previa");
    const l = p.json.analise.linhas;
    expect(l[0].status).toBe("criar");
    expect(l[1].erros[0]).toBe("contrato: a linha 2 já liga esse contrato a 01/2027 (uma conta por contrato e mês). Deixe a coluna contrato vazia nesta linha.");
    expect(l[2].erros[0]).toBe("contrato: o CT-102 já tem a conta de 12/2026 (CR-900). Confira antes de importar: essa linha cobraria o mês duas vezes.");
  });

  it("estoque pela planilha do sistema anterior: o código de lá acha o produto (código de origem)", async () => {
    const arq = csv([["Código", "Descrição", "Unidade de medida", "Valor de venda (R$)", "Estoque"], ["P0001", "Peça fictícia 1", "UN", "20,00", "7"], ["P0002", "Peça fictícia 2", "UN", "30,00", "0"]]);
    const p = await importar("produtos", arq);
    expect(p.status).toBe(200);
    expect(p.json.criados).toBe(2);
    const e = await importar("estoque", arq);
    expect(e.json.erros).toEqual([]);
    const prod = await prisma.produto.findFirst({ where: { empresaId: "e1", codigoOrigem: "P0001" }, select: { nome: true, saldo: true } });
    expect(prod.nome).toBe("Peça fictícia 1");
    expect(Number(prod.saldo)).toBe(7);
    // Código que não é nem do Frivo nem de origem: o erro diz as duas coisas
    const ruim = await importar("estoque", csv([["Código", "Estoque"], ["P9999", "3"]]), "previa");
    expect(ruim.json.analise.linhas[0].erros[0]).toMatch(/Também não é o código de origem \(do sistema anterior\) de nenhum produto\.$/);
  });

  it("colaborador com a função “Auxiliar” entra como técnico de campo", async () => {
    const r = await importar("colaboradores", csv([["Nome completo", "CPF", "Função"], ["Auxiliar Fictício 1", "529.982.247-25", "Auxiliar"]]));
    expect(r.json.erros).toEqual([]);
    expect((await prisma.tecnico.findFirst({ where: { empresaId: "e1" }, select: { tipo: true } })).tipo).toBe("TECNICO_CAMPO");
  });

  it("a conferência da virada soma o que está em aberto e o saldo; saldo inicial antigo avisa na prévia", async () => {
    await importar("receitas", csv([CAB_RECEITAS,
      ["01/11/2026", "10/11/2026", "", "300,00", "Serviço avulso vencido", CNPJ_B, "Contratos de manutenção", "", ""],
      ["01/12/2026", "10/12/2026", "05/12/2026", "800,00", "Mensalidade 12", CNPJ_A, "Contratos de manutenção", "", "CT-101"],
      ["01/01/2027", "10/01/2027", "", "800,00", "Mensalidade 01", CNPJ_A, "Contratos de manutenção", "", "CT-101"],
    ]));
    const { conferenciaDaVirada } = await import("@/lib/implantacao/servidor");
    const c = await conferenciaDaVirada("e1", new Date("2026-12-22T15:00:00Z"));
    expect(c).toEqual({ receberAberto: { qtd: 2, valor: 1100 }, receberVencido: 300, pagarAberto: { qtd: 0, valor: 0 }, saldoContas: 1800, ligadasAContrato: 2 });
    // Outra empresa não entra
    expect((await conferenciaDaVirada("e2", new Date("2026-12-22T15:00:00Z"))).receberAberto.qtd).toBe(0);

    const contas = await importar("contas-bancarias", csv([["Nome da conta", "Saldo inicial", "Data do saldo inicial"], ["Banco Fictício Sul", "8.200,00", "01/03/2023"]]), "previa");
    expect(contas.json.analise.linhas[0].avisos[0]).toMatch(/^Saldo de 01\/03\/2023: o saldo de hoje só bate com o banco/);
  });
});
