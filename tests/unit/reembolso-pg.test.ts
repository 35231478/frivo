/**
 * REEMBOLSO PRONTO PARA PAGAR — rotas reais, Prisma real, PostgreSQL real (dados fictícios):
 *  (a) padrão "junto com o salário": os reembolsos do colaborador viram UMA conta (favorecido, PIX, destino, categoria
 *      do grupo quando misturam categorias); outro colaborador, outra conta;
 *  (b) aprovações paralelas do mesmo colaborador: um grupo só;
 *  (c) sem dados de pagamento: conta incompleta; salvar os dados atualiza a conta aberta;
 *  (d) "na aprovação": uma conta por despesa, hoje, com a categoria escolhida;
 *  (e) antecipar (permissão própria, motivo, datas, trilha, conta paga) e o que o app mostra;
 *  (f) a lista com contexto, sinais e filtros;  (g) o lote só nas sem sinal;
 *  (h) a política no lançamento (exige OS, foto opcional, a hora do aparelho);
 *  (i) os dados de pagamento (permissão, modo técnico, trilha mascarada, troca de PIX, validação, isolamento, app);
 *  (j) o isolamento entre empresas;  (k) o fechamento (reembolsos fora do total);  (l) a política em Configurações.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/reembolso-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { Prisma } from "@prisma/client";
import { diaDoReembolso, REEMBOLSO_PADRAO, somarDias, MSG_EXIGE_OS } from "@/lib/reembolso/config";

// Relógio fixo ao meio-dia de Brasília (15h UTC) do dia de HOJE no Brasil, andando normalmente (shouldAdvanceTime):
// as datas do teste são montadas uma vez ("hoje", "agora") e comparadas depois com o relógio. Rodando perto da
// meia-noite, o dia virava no meio da rodada e o teste falhava (falha de calendário, não do código).
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_reembolso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), usuariosComAparelho: vi.fn(async () => []), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));

const comoTecnico = (tecnicoId: string, id = "uT") => {
  sessao.atual = { user: { id, name: "Técnico", email: `${id}@clima.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};
const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), role = "OPERADOR", empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@clima.test`, empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOJE = chaveHojeBR();
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const FINANCEIRO_SEM_ANTECIPAR = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
const COM_ANTECIPAR = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa", "anteciparReembolso"] });

describe.skipIf(!URL_PG)("reembolso pronto para pagar (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const aprovar = (id: string, corpo: unknown = {}) => chamar("despesas-campo/[id]/aprovar", "POST", { id }, corpo);
  const antecipar = (id: string, corpo: unknown) => chamar("despesas-campo/[id]/antecipar", "POST", { id }, corpo);
  const lista = (query = "?status=TODAS") => chamar("despesas-campo", "GET", {}, undefined, query);
  /** Uma despesa direto no banco (o lançamento pelo app é provado em (h) e no app-campo-leva2) */
  const nova = async (o: { tecnicoId: string; valor?: number; categoria?: string; os?: string | null; atividade?: string | null; pagamento?: string; empresaId?: string; data?: string; foto?: boolean }) => {
    const d = await prisma.despesaCampo.create({
      data: {
        empresaId: o.empresaId ?? "e1", tecnicoId: o.tecnicoId, usuarioId: "uT", categoria: o.categoria ?? "COMBUSTIVEL", valor: o.valor ?? 100,
        data: diaCivilDeChave(o.data ?? HOJE)!, pagamento: o.pagamento ?? "PROPRIO", clientId: `r-${++seq}`,
        ordemServicoId: o.os === undefined ? "osA" : o.os, atividadeId: o.atividade === undefined ? "aA" : o.atividade,
        criadoEm: new Date(), // pelo relógio do teste (o fixo), como a atividade; o padrão do banco usaria o relógio real
        ...(o.foto === false ? {} : { foto: { create: { conteudo: FOTO } } }),
      },
      select: { id: true },
    });
    return d.id as string;
  };
  const config = (j: unknown) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { reembolsoConfig: j } });
  const contasDe = (tecnicoId: string) => prisma.contaPagar.findMany({ where: { tecnicoId, status: { not: "CANCELADO" } }, orderBy: { criadoEm: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([
      "tecnico/sync", "tecnico/despesas", "tecnico/pagamento", "despesas-campo", "despesas-campo/[id]/aprovar", "despesas-campo/[id]/antecipar",
      "despesas-campo/[id]/previa", "despesas-campo/lote", "despesas-campo/politica", "tecnicos/[id]/pagamento",
    ].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@clima.test" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.test" }] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Técnico", email: "uT@clima.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "uB@outra.test", senha: "x" },
    ] });
    const t = (id: string, nome: string, cpf: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", nome, cpf, telefone: "31988880101", ...extra });
    await prisma.tecnico.createMany({ data: [
      t("tA", "Ana Lima", "529.982.247-25", { pixTipo: "CPF", pixChave: "52998224725" }),
      t("tB", "Bruno Reis", "111.444.777-35", { pixTipo: "EMAIL", pixChave: "bruno@clima.test" }),
      t("tC", "Carla Souza", "222.333.444-05", { pixTipo: "EMAIL", pixChave: "carla@clima.test" }),
      t("tD", "Davi Sem Dados", "333.444.555-81"),
      t("tE", "Eva Antecipa", "444.555.666-28", { pixTipo: "EMAIL", pixChave: "eva@clima.test" }),
      t("tF", "Fábio Avulso", "555.666.777-55", { banco: "341", agencia: "1234", conta: "12345-6", contaTipo: "CORRENTE" }),
      t("tG", "Gil Lote", "666.777.888-90", { pixTipo: "EMAIL", pixChave: "gil@clima.test" }),
      t("tH", "Helena Fecha", "777.888.999-01"),
      t("tI", "Igor Dados", "888.999.000-78", { pixTipo: "CPF", pixChave: "88899900078" }),
      t("tJ", "Júlia Lança", "999.000.111-48"),
      { id: "tX", empresaId: "e2", nome: "Xavier da Outra", cpf: "123.456.789-09", telefone: "1", pixTipo: "EMAIL", pixChave: "x@outra.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Shopping que reembolsa (fictício)", cpfCnpj: "11444777000161", reembolsaDespesas: true },
      { id: "cX", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz", cidade: "Belo Horizonte", estado: "MG" }, { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Loja" }] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-R1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osR", empresaId: "e1", numero: "OS-R2", clienteId: "c2", unidadeId: "un2", criadoPorId: "uA", descricao: "Corretiva" },
      { id: "osX", empresaId: "e2", numero: "OS-X1", clienteId: "cX", criadoPorId: "uB", descricao: "Da outra" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "tA", status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) },
      { id: "aR", empresaId: "e1", ordemServicoId: "osR", titulo: "Corretiva", tecnicoId: "tG", status: "EM_ANDAMENTO" },
      { id: "aJ", empresaId: "e1", ordemServicoId: "osA", titulo: "Da Júlia", tecnicoId: "tJ", status: "EM_ANDAMENTO" },
    ] });
    await prisma.categoriaFinanceira.create({ data: { id: "cfV", empresaId: "e1", nome: "Veículos" } });
    await prisma.centroCusto.createMany({ data: [{ id: "cc1", empresaId: "e1", nome: "Campo" }, { id: "ccX", empresaId: "e2", nome: "Da outra" }] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("(a) padrão junto com o salário: UMA conta por colaborador no dia do salário, pronta para pagar; categorias diferentes → a do grupo", async () => {
    comoEscritorio();
    const dia = diaDoReembolso(REEMBOLSO_PADRAO, HOJE);
    const d1 = await nova({ tecnicoId: "tA", valor: 100, categoria: "COMBUSTIVEL" });
    const d2 = await nova({ tecnicoId: "tA", valor: 50.25, categoria: "ESTACIONAMENTO" });
    const dB = await nova({ tecnicoId: "tB", valor: 30 });
    const r1 = await aprovar(d1);
    expect(r1.status, JSON.stringify(r1.json)).toBe(200);
    expect(r1.json.reembolso).toMatchObject({ tipo: "AGRUPADO", dia, semDadosPagamento: false });
    expect((await aprovar(d2)).status).toBe(200);
    expect((await aprovar(dB)).status).toBe(200);
    const [c] = await contasDe("tA");
    expect(await contasDe("tA")).toHaveLength(1);
    expect([c.reembolsoTipo, c.fornecedor, c.tecnicoId, Number(c.valorTotal), Number(c.saldoRestante), c.status, c.dataVencimento.toISOString().slice(0, 10), c.formaPagamento, c.dadosPagamentoPendentes])
      .toEqual(["AGRUPADO", "Ana Lima", "tA", 150.25, 150.25, "PENDENTE", dia, "PIX", false]);
    expect(c.pagamentoDestino).toEqual({ forma: "PIX", pix: { tipo: "CPF", chave: "52998224725" }, titular: { nome: "Ana Lima", documento: "52998224725" } });
    expect(c.observacao).toContain("Combustível · R$ 100,00 · OS-R1");
    expect(c.observacao).toContain("Estacionamento · R$ 50,25");
    expect(c.descricao).toBe("Reembolso – OS nº R1 — Ana Lima (2 despesas)");
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: c.categoriaId } })).nome).toBe("Reembolsos de despesas de campo");
    expect((await prisma.despesaCampo.findMany({ where: { id: { in: [d1, d2] } } })).map((d: any) => d.reembolsoContaId)).toEqual([c.id, c.id]);
    const cB = await contasDe("tB");
    expect(cB).toHaveLength(1);
    expect(cB[0].id).not.toBe(c.id);
    // uma categoria só: a dela
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: cB[0].categoriaId } })).nome).toBe("Combustível");
    // a prévia mostra o grupo que já existe
    const d3 = await nova({ tecnicoId: "tA", valor: 10 });
    const p = await chamar("despesas-campo/[id]/previa", "GET", { id: d3 });
    expect(p.json).toMatchObject({ quando: "SALARIO", dia, agrupa: true, grupo: { id: c.id, valor: 150.25, despesas: 2 }, semDadosPagamento: false });
    expect(p.json.destino).toBe("PIX (CPF) ***.982.247-** · titular Ana Lima");
  });

  it("(a2) com a Folha no financeiro configurada, vence no dia do salário dela; salário fora das contas, vale o dia do reembolso", async () => {
    comoEscritorio();
    const { previaDoReembolso } = await import("@/lib/reembolso/servidor");
    const folha = (folhaFinanceiro: unknown) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { folhaFinanceiro } });
    const vencimento = { mes: "SEGUINTE", tipo: "DIA", dia: 20 } as const;
    const daFolha = diaDoReembolso(REEMBOLSO_PADRAO, HOJE, vencimento), proprio = diaDoReembolso(REEMBOLSO_PADRAO, HOJE);
    expect(daFolha).not.toBe(proprio);
    try {
      await folha({ itens: { SALARIO: { conta: true, vencimento } } });
      expect((await previaDoReembolso("e1", "tB", HOJE))!.dia).toBe(daFolha);
      const id = await nova({ tecnicoId: "tB", valor: 12 });
      const r = await aprovar(id);
      expect(r.json.reembolso).toMatchObject({ tipo: "AGRUPADO", dia: daFolha });
      expect((await prisma.contaPagar.findUnique({ where: { id: r.json.reembolso.contaPagarId } })).dataVencimento.toISOString().slice(0, 10)).toBe(daFolha);
      await prisma.despesaCampo.delete({ where: { id } });
      await prisma.contaPagar.delete({ where: { id: r.json.reembolso.contaPagarId } });
      await folha({ itens: { SALARIO: { conta: false, vencimento } } });
      expect((await previaDoReembolso("e1", "tB", HOJE))!.dia).toBe(proprio);
    } finally { await folha(Prisma.DbNull); }
  });

  it("(b) três aprovações ao mesmo tempo do mesmo colaborador: um grupo só, com o total certo e a competência do gasto", async () => {
    comoEscritorio();
    const ids = [
      await nova({ tecnicoId: "tC", valor: 10, data: somarDias(HOJE, -9) }), await nova({ tecnicoId: "tC", valor: 20, data: somarDias(HOJE, -2) }),
      await nova({ tecnicoId: "tC", valor: 30.5, data: somarDias(HOJE, -5) }),
    ];
    const rs = await Promise.all(ids.map((id) => aprovar(id)));
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
    const cs = await contasDe("tC");
    expect(cs).toHaveLength(1);
    expect(Number(cs[0].valorTotal)).toBe(60.5);
    // Primeiro mês: a competência é o dia da despesa mais recente, não o dia do reembolso (a DRE do mês do gasto)
    expect(cs[0].dataCompetencia.toISOString().slice(0, 10)).toBe(somarDias(HOJE, -2));
    expect(cs[0].dataVencimento.toISOString().slice(0, 10)).toBe(diaDoReembolso(REEMBOLSO_PADRAO, HOJE));
  });

  it("(c) sem dados de pagamento: conta incompleta; salvar os dados completa a conta aberta", async () => {
    comoEscritorio();
    const r = await aprovar(await nova({ tecnicoId: "tD", valor: 40 }));
    expect(r.json.reembolso).toMatchObject({ semDadosPagamento: true, destino: "Sem dados de pagamento" });
    let [c] = await contasDe("tD");
    expect([c.dadosPagamentoPendentes, c.pagamentoDestino]).toEqual([true, null]);
    const put = await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tD" }, { pixTipo: "EMAIL", pixChave: "davi@clima.test" });
    expect(put.status, JSON.stringify(put.json)).toBe(200);
    [c] = await contasDe("tD");
    expect(c.dadosPagamentoPendentes).toBe(false);
    expect(c.pagamentoDestino).toMatchObject({ forma: "PIX", pix: { tipo: "EMAIL", chave: "davi@clima.test" } });
  });

  it("(c2) conta atrasada (VENCIDO) ainda está por pagar: recebe a chave nova; apagar os dados tira o destino antigo; antecipar diz que o dia passou", async () => {
    comoEscritorio();
    const [c] = await contasDe("tD");
    await prisma.contaPagar.update({ where: { id: c.id }, data: { status: "VENCIDO", dataVencimento: diaCivilDeChave(somarDias(HOJE, -3)) } });
    expect((await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tD" }, { pixTipo: "EMAIL", pixChave: "davi.novo@clima.test" })).status).toBe(200);
    expect((await prisma.contaPagar.findUnique({ where: { id: c.id } })).pagamentoDestino).toMatchObject({ pix: { chave: "davi.novo@clima.test" } });
    const despesa = await prisma.despesaCampo.findFirst({ where: { reembolsoContaId: c.id } });
    const a = await antecipar(despesa.id, { dia: HOJE, motivo: "Está atrasada" });
    expect([a.status, a.json.erro]).toEqual([409, "O dia previsto deste reembolso já passou: pague a conta ou ajuste o vencimento em Contas a pagar."]);
    const k = await chamar("despesas-campo/[id]/corrigir", "POST", { id: despesa.id }, { valor: 45, categoria: "COMBUSTIVEL", motivo: "Valor do cupom" });
    expect(k.status, JSON.stringify(k.json)).toBe(200);
    expect(Number((await prisma.contaPagar.findUnique({ where: { id: c.id } })).valorTotal)).toBe(45);
    expect((await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tD" }, {})).status).toBe(200);
    const sem = await prisma.contaPagar.findUnique({ where: { id: c.id } });
    expect([sem.pagamentoDestino, sem.dadosPagamentoPendentes]).toEqual([null, true]);
  });

  it("(d) na aprovação: uma conta por despesa, hoje, com a categoria escolhida; conta bancária = transferência", async () => {
    await config({ quando: "NA_APROVACAO" });
    try {
      comoEscritorio();
      const a = await nova({ tecnicoId: "tF", valor: 15 });
      const b = await nova({ tecnicoId: "tF", valor: 25 });
      expect((await aprovar(a, { categoriaId: "cfV" })).json.reembolso).toMatchObject({ tipo: "AVULSO", dia: HOJE });
      await aprovar(b);
      const cs = await contasDe("tF");
      expect(cs.map((c: any) => [c.reembolsoTipo, Number(c.valorTotal), c.dataVencimento.toISOString().slice(0, 10)])).toEqual([["AVULSO", 15, HOJE], ["AVULSO", 25, HOJE]]);
      expect(cs[0].categoriaId).toBe("cfV");
      expect([cs[0].formaPagamento, cs[0].banco]).toEqual(["TRANSFERENCIA", "341"]);
    } finally { await config(null); }
  });

  it("(e) antecipar: permissão própria, motivo, datas, sai do grupo (e o grupo vazio é cancelado), trilha e o que o app mostra", async () => {
    comoEscritorio(COM_ANTECIPAR);
    const dia = diaDoReembolso(REEMBOLSO_PADRAO, HOJE);
    const e1 = await nova({ tecnicoId: "tE", valor: 80 });
    const e2 = await nova({ tecnicoId: "tE", valor: 20 });
    await aprovar(e1); await aprovar(e2);
    const [grupo] = await contasDe("tE");
    // o app antes: previsto com o salário
    comoTecnico("tE");
    const antes = (await chamar("tecnico/despesas", "GET")).json.despesas.find((d: any) => d.id === e1);
    expect(antes.previsao).toBe(`Reembolso previsto para ${dm(dia)} (com o salário)`);
    // sem a permissão: 403 nas duas portas
    comoEscritorio(FINANCEIRO_SEM_ANTECIPAR);
    expect((await antecipar(e1, { dia: HOJE, motivo: "Viagem longa" })).status).toBe(403);
    expect((await aprovar(await nova({ tecnicoId: "tE", valor: 5 }), { antecipar: { dia: HOJE, motivo: "Viagem longa" } })).status).toBe(403);
    comoEscritorio(COM_ANTECIPAR);
    expect((await antecipar(e1, { dia: HOJE })).status).toBe(400);
    expect((await antecipar(e1, { dia: HOJE, motivo: "  " })).status).toBe(400);
    expect((await antecipar(e1, { dia: somarDias(dia, 1), motivo: "Depois do previsto" })).status).toBe(400);
    expect((await antecipar(e1, { dia: somarDias(HOJE, -1), motivo: "Ontem" })).status).toBe(400);
    const r = await antecipar(e1, { dia: HOJE, motivo: "Gasto alto na viagem" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ tipo: "ANTECIPADO", dia: HOJE });
    const ant = await prisma.contaPagar.findUnique({ where: { id: r.json.contaPagarId } });
    expect([ant.reembolsoTipo, Number(ant.valorTotal), ant.dataVencimento.toISOString().slice(0, 10), ant.tecnicoId]).toEqual(["ANTECIPADO", 80, HOJE, "tE"]);
    expect(Number((await prisma.contaPagar.findUnique({ where: { id: grupo.id } })).valorTotal)).toBe(20);
    const d = await prisma.despesaCampo.findUnique({ where: { id: e1 } });
    expect([d.reembolsoContaId, d.antecipadaPorId, d.antecipacaoMotivo, !!d.antecipadaEm]).toEqual([ant.id, "uA", "Gasto alto na viagem", true]);
    expect((await prisma.despesaCampoHistorico.findFirst({ where: { despesaId: e1, acao: "ANTECIPADA" } })).detalhes).toBe(`Reembolso antecipado para ${HOJE.split("-").reverse().join("/")}: Gasto alto na viagem`);
    // o app: antecipado
    comoTecnico("tE");
    expect((await chamar("tecnico/despesas", "GET")).json.despesas.find((x: any) => x.id === e1).previsao).toBe(`Reembolso antecipado para ${dm(HOJE)}`);
    // antecipar a última do grupo: o grupo fica vazio e é cancelado
    comoEscritorio(COM_ANTECIPAR);
    expect((await antecipar(e2, { dia: HOJE, motivo: "Junto da outra" })).status).toBe(200);
    expect((await prisma.contaPagar.findUnique({ where: { id: grupo.id } })).status).toBe("CANCELADO");
    // dois cliques ao mesmo tempo: uma conta própria só, e nenhuma conta a pagar sem despesa
    const x1 = await nova({ tecnicoId: "tE", valor: 31 }), x2 = await nova({ tecnicoId: "tE", valor: 9 });
    await aprovar(x1); await aprovar(x2);
    const dois = await Promise.all([1, 2].map(() => antecipar(x1, { dia: HOJE, motivo: "Dois cliques" })));
    expect(dois.map((x) => x.status)).toEqual([200, 200]);
    const de31 = await prisma.contaPagar.findMany({ where: { tecnicoId: "tE", valorTotal: 31, status: { not: "CANCELADO" } }, select: { id: true, _count: { select: { despesasReembolso: true } } } });
    expect(de31.map((c: any) => c._count.despesasReembolso)).toEqual([1]);
    // antecipar na própria aprovação
    const e3 = await nova({ tecnicoId: "tE", valor: 7 });
    expect((await aprovar(e3, { antecipar: { dia: HOJE, motivo: "Urgente" } })).json.reembolso).toMatchObject({ tipo: "ANTECIPADO", dia: HOJE });
    // conta já paga em parte: não antecipa mais
    await prisma.contaPagar.update({ where: { id: ant.id }, data: { valorPago: 10 } });
    expect((await antecipar(e1, { dia: HOJE, motivo: "De novo" })).status).toBe(409);
    // paga: "Reembolsado em" e REEMBOLSADA em todas as da conta
    await prisma.contaPagar.update({ where: { id: ant.id }, data: { status: "PAGO_TOTAL", valorPago: 80, saldoRestante: 0, dataPagamento: diaCivilDeChave(HOJE) } });
    comoTecnico("tE");
    const pago = (await chamar("tecnico/despesas", "GET")).json.despesas.find((x: any) => x.id === e1);
    expect([pago.situacao, pago.previsao]).toEqual(["REEMBOLSADA", `Reembolsado em ${dm(HOJE)}`]);
  });

  it("(e2) a baixa do GRUPO reembolsa todas as despesas dele", async () => {
    comoEscritorio();
    const ids = [await nova({ tecnicoId: "tB", valor: 3 }), await nova({ tecnicoId: "tB", valor: 4 })];
    for (const id of ids) await aprovar(id);
    const [g] = await contasDe("tB");
    await prisma.contaPagar.update({ where: { id: g.id }, data: { status: "PAGO_TOTAL", dataPagamento: diaCivilDeChave(HOJE) } });
    comoTecnico("tB");
    const l = (await chamar("tecnico/despesas", "GET")).json.despesas;
    expect(l.filter((d: any) => d.status !== "PENDENTE").every((d: any) => d.situacao === "REEMBOLSADA")).toBe(true);
    expect(l.length).toBeGreaterThanOrEqual(3);
  });

  it("(f) a lista: contexto, sinais (sem OS, duplicada, acima do limite, cliente reembolsa) e os filtros", async () => {
    await config({ limites: { ALIMENTACAO: { porDespesa: 50, porDia: null } } });
    try {
      const semOs = await nova({ tecnicoId: "tG", os: null, atividade: null, categoria: "PEDAGIO", valor: 9.9 });
      const dup1 = await nova({ tecnicoId: "tG", valor: 33, categoria: "ESTACIONAMENTO" });
      const dup2 = await nova({ tecnicoId: "tG", valor: 33, categoria: "ESTACIONAMENTO" });
      const alta = await nova({ tecnicoId: "tG", valor: 60, categoria: "ALIMENTACAO" });
      const reemb = await nova({ tecnicoId: "tG", valor: 12, categoria: "OUTROS", os: "osR", atividade: "aR" });
      const limpa = await nova({ tecnicoId: "tG", valor: 21, categoria: "HOSPEDAGEM" });
      comoEscritorio();
      const r = await lista("?status=PENDENTE&colaborador=tG");
      expect(r.status).toBe(200);
      const por = new Map(r.json.despesas.map((d: any) => [d.id, d]));
      const sinais = (id: string) => (por.get(id) as any).contexto.sinais.map((s: any) => s.id);
      expect(sinais(semOs)).toEqual(["SEM_OS"]);
      expect(sinais(dup1)).toEqual(["POSSIVEL_DUPLICADA"]);
      expect(sinais(dup2)).toEqual(["POSSIVEL_DUPLICADA"]);
      expect(sinais(alta)).toEqual(["ACIMA_LIMITE"]);
      expect(sinais(reemb)).toEqual(["CLIENTE_REEMBOLSA"]);
      expect(sinais(limpa)).toEqual([]);
      const c = (por.get(limpa) as any).contexto;
      expect(c).toMatchObject({ colaborador: { id: "tG", nome: "Gil Lote", equipe: "Campo" }, os: { numero: "OS-R1", cliente: "Hospital (fictício)", cidade: "Belo Horizonte/MG" }, temFoto: true, semDadosPagamento: false });
      expect(c.atividade).toMatchObject({ titulo: "Preventiva", status: "EM_ANDAMENTO" });
      expect(c.momento).toBe("Lançada durante a atividade");
      // filtros
      const idsDe = async (q: string) => (await lista(q)).json.despesas.map((d: any) => d.id).sort();
      expect(await idsDe("?status=PENDENTE&colaborador=tG&categoria=ESTACIONAMENTO")).toEqual([dup1, dup2].sort());
      expect(await idsDe("?status=PENDENTE&colaborador=tG&os=R2")).toEqual([reemb]);
      expect(await idsDe("?status=PENDENTE&colaborador=tG&sinal=sem")).toEqual([limpa]);
      expect((await idsDe("?status=PENDENTE&colaborador=tG&sinal=com")).length).toBe(5);
      expect(await idsDe(`?status=PENDENTE&colaborador=tG&de=${somarDias(HOJE, 1)}`)).toEqual([]);
      expect((await idsDe(`?status=PENDENTE&colaborador=tG&de=${HOJE}&ate=${HOJE}`)).length).toBe(6);
    } finally { await config(null); }
  });

  it("(g) o lote: aprova só as sem sinal; as com sinal voltam com o porquê; recusar em lote pede o motivo", async () => {
    comoEscritorio();
    const pend = (await lista("?status=PENDENTE&colaborador=tG")).json.despesas.map((d: any) => d.id);
    expect((await chamar("despesas-campo/lote", "POST", {}, { ids: pend, acao: "recusar" })).status).toBe(400);
    const r = await chamar("despesas-campo/lote", "POST", {}, { ids: pend, acao: "aprovar" });
    expect(r.status).toBe(200);
    // o limite de alimentação de (f) já foi desfeito: a de R$ 60 ficou sem sinal e vai junto da limpa
    expect(r.json.feitas).toHaveLength(2);
    expect(r.json.puladas).toHaveLength(4);
    expect(r.json.puladas.every((p: any) => p.motivo === "Tem sinal de atenção: decida esta sozinha, olhando.")).toBe(true);
    expect((await prisma.despesaCampo.findMany({ where: { id: { in: r.json.feitas } } })).map((d: any) => d.status)).toEqual(["APROVADA", "APROVADA"]);
    // sem permissão de decidir: 403
    comoEscritorio(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await chamar("despesas-campo/lote", "POST", {}, { ids: pend, acao: "aprovar" })).status).toBe(403);
  });

  it("(h) a política no lançamento: exige OS recusa sem OS; foto opcional quando a empresa libera; a hora do aparelho", async () => {
    const op = (atividadeId: string, clientId: string, dados: Record<string, unknown> = {}, em = new Date().toISOString()) => ({
      id: randomUUID(), tipo: "despesa", atividadeId, em,
      dados: { clientId, categoria: "COMBUSTIVEL", valor: 45, data: HOJE, pagamento: "PROPRIO", foto: FOTO, ...dados },
    });
    const sync = async (ops: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes: ops })).json.resultados as any[];
    await config({ exigeOs: true });
    try {
      comoTecnico("tJ");
      expect((await sync([op("sem-os", "h1")]))[0]).toMatchObject({ ok: false, status: 422, erro: MSG_EXIGE_OS });
      expect((await sync([op("aJ", "h2")]))[0]).toMatchObject({ ok: true, status: 201 });
    } finally { await config(null); }
    // padrão: foto obrigatória
    comoTecnico("tJ");
    const { foto: _f, ...semFoto } = op("sem-os", "h3").dados;
    expect((await sync([{ ...op("sem-os", "h3"), dados: semFoto }]))[0]).toMatchObject({ ok: false, status: 422 });
    await config({ exigeFoto: false });
    try {
      const duasHoras = new Date(Date.now() - 2 * 3_600_000).toISOString();
      expect((await sync([{ ...op("sem-os", "h4", {}, duasHoras), dados: { ...semFoto, clientId: "h4", valor: 46 } }]))[0]).toMatchObject({ ok: true, status: 201 });
      const d = await prisma.despesaCampo.findFirst({ where: { clientId: "h4" }, include: { foto: true } });
      expect(d.foto).toBeNull();
      expect(Math.abs(d.lancadaEm.getTime() - Date.parse(duasHoras))).toBeLessThan(2000);
      comoEscritorio();
      const l = (await lista("?status=PENDENTE&colaborador=tJ")).json.despesas.find((x: any) => x.id === d.id);
      expect(l.contexto.sinais.map((s: any) => s.id)).toEqual(["SEM_OS", "SEM_FOTO"]);
      expect(l.contexto.temFoto).toBe(false);
    } finally { await config(null); }
  });

  it("(h2) a posição do app só vai para a despesa quando é de até 30 min da hora do lançamento (nada novo é coletado)", async () => {
    const op = (clientId: string, em: string) => ({
      id: randomUUID(), tipo: "despesa", atividadeId: "sem-os", em,
      dados: { clientId, categoria: "PEDAGIO", valor: 7.3, data: HOJE, pagamento: "PROPRIO", foto: FOTO },
    });
    const sync = async (ops: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes: ops })).json.resultados as any[];
    const dezMin = new Date(Date.now() - 10 * 60_000);
    await prisma.tecnicoPosicao.upsert({
      where: { tecnicoId: "tJ" },
      create: { empresaId: "e1", tecnicoId: "tJ", latitude: -23.55, longitude: -46.63, registradoEm: dezMin, motivo: "PERIODICO" },
      update: { latitude: -23.55, longitude: -46.63, registradoEm: dezMin },
    });
    try {
      comoTecnico("tJ");
      // lançada agora: a última leitura (há 10 min) entra
      expect((await sync([op("p1", new Date().toISOString())]))[0]).toMatchObject({ ok: true, status: 201 });
      const perto = await prisma.despesaCampo.findFirst({ where: { clientId: "p1" } });
      expect([perto.posicaoLat, perto.posicaoLng]).toEqual([-23.55, -46.63]);
      expect(perto.posicaoEm.getTime()).toBe(dezMin.getTime());
      // lançada há 2 h (a fila chegou agora): a leitura de 10 min atrás não diz onde ele estava — fica sem posição
      expect((await sync([op("p2", new Date(Date.now() - 2 * 3_600_000).toISOString())]))[0]).toMatchObject({ ok: true, status: 201 });
      const longe = await prisma.despesaCampo.findFirst({ where: { clientId: "p2" } });
      expect([longe.posicaoLat, longe.posicaoLng, longe.posicaoEm]).toEqual([null, null, null]);
    } finally { await prisma.tecnicoPosicao.deleteMany({ where: { tecnicoId: "tJ" } }); }
  });

  it("(i) os dados de pagamento: permissão, modo técnico, validação, trilha mascarada, troca de PIX, isolamento e o app", async () => {
    // sem Fluxo de caixa nem Custo de pessoal: 403
    comoEscritorio(montarPermissoes({ financeiro: ["visualizar"], equipes: ["visualizar", "gerenciar"] }));
    expect((await chamar("tecnicos/[id]/pagamento", "GET", { id: "tI" })).status).toBe(403);
    expect((await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tI" }, { pixTipo: "EMAIL", pixChave: "a@b.co" })).status).toBe(403);
    // modo técnico, mesmo com tudo liberado: 403
    sessao.atual = { user: { id: "uT", name: "T", email: "uT@clima.test", empresaId: "e1", role: "TECNICO", permissoes: permissoesTotais(), tecnicoId: "tI" } };
    expect((await chamar("tecnicos/[id]/pagamento", "GET", { id: "tI" })).status).toBe(403);
    // Custo de pessoal basta
    comoEscritorio(montarPermissoes({ financeiro: ["visualizar", "folha"] }));
    const g = await chamar("tecnicos/[id]/pagamento", "GET", { id: "tI" });
    expect(g.status).toBe(200);
    expect(g.json.destino).toMatchObject({ forma: "PIX", pix: { tipo: "CPF", chave: "88899900078" } });
    // validação: 400 com o campo
    const inv = await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tI" }, { pixTipo: "CPF", pixChave: "123" });
    expect(inv.status).toBe(400);
    expect(inv.json.campos).toEqual({ pixChave: "CPF inválido: confira os dígitos." });
    // troca a chave: trilha mascarada e pixTrocado
    const t = await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tI" }, { pixTipo: "EMAIL", pixChave: "igor.novo@clima.test" });
    expect(t.json).toEqual({ mudou: true, pixTrocado: true });
    // a mesma coisa de novo: nada muda, sem trilha
    expect((await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tI" }, { pixTipo: "EMAIL", pixChave: "igor.novo@clima.test" })).json).toEqual({ mudou: false, pixTrocado: false });
    // a conta: o mesmo nunca sai inteiro na trilha
    const trilha = await prisma.colaboradorPagamentoEvento.findMany({ where: { tecnicoId: "tI" } });
    expect(trilha).toHaveLength(1);
    expect(trilha[0]).toMatchObject({ pixTrocado: true, usuarioId: "uA", detalhes: "Chave PIX: ***.999.000-** → ig***@clima.test" });
    expect(trilha[0].detalhes).not.toContain("88899900078");
    expect(trilha[0].detalhes).not.toContain("igor.novo@");
    // a primeira chave não é troca
    expect((await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tH" }, { banco: "001", agencia: "1234", conta: "98765-4" })).json).toEqual({ mudou: true, pixTrocado: false });
    // a ficha devolve a trilha
    expect((await chamar("tecnicos/[id]/pagamento", "GET", { id: "tI" })).json.trilha[0]).toMatchObject({ pixTrocado: true, por: "Ana Escritório" });
    // outra empresa: 404
    expect((await chamar("tecnicos/[id]/pagamento", "GET", { id: "tX" })).status).toBe(404);
    expect((await chamar("tecnicos/[id]/pagamento", "PUT", { id: "tX" }, { pixTipo: "EMAIL", pixChave: "z@z.co" })).status).toBe(404);
    expect((await prisma.tecnico.findUnique({ where: { id: "tX" } })).pixChave).toBe("x@outra.test");
    // o app: só o dele, inteiro
    comoTecnico("tI");
    const app = await chamar("tecnico/pagamento", "GET");
    expect(app.json.resumo).toBe("PIX (E-mail) igor.novo@clima.test · titular Igor Dados");
  });

  it("(j) isolamento: a despesa da outra empresa não aparece, não é aprovada nem antecipada e é ignorada no lote", async () => {
    const x = await nova({ tecnicoId: "tX", empresaId: "e2", os: "osX", atividade: null });
    comoEscritorio(COM_ANTECIPAR);
    expect((await lista()).json.despesas.some((d: any) => d.id === x)).toBe(false);
    expect((await aprovar(x)).status).toBe(404);
    expect((await antecipar(x, { dia: HOJE, motivo: "Da outra" })).status).toBe(404);
    expect((await chamar("despesas-campo/[id]/previa", "GET", { id: x })).status).toBe(404);
    const r = await chamar("despesas-campo/lote", "POST", {}, { ids: [x], acao: "aprovar" });
    expect(r.json).toEqual({ feitas: [], puladas: [{ id: x, motivo: "Já decidida (ou não encontrada)." }] });
    expect((await prisma.despesaCampo.findUnique({ where: { id: x } })).status).toBe("PENDENTE");
    expect(await prisma.contaPagar.count({ where: { empresaId: "e2" } })).toBe(0);
  });

  it("(k) o fechamento: os reembolsos do mês por colaborador, fora do total da folha", async () => {
    const { reembolsosDaCompetencia } = await import("@/lib/reembolso/fechamento-server");
    const competencia = HOJE.slice(0, 7);
    comoEscritorio();
    const h1 = await nova({ tecnicoId: "tH", valor: 70 });
    const h2 = await nova({ tecnicoId: "tH", valor: 30.5 });
    await nova({ tecnicoId: "tH", valor: 999 }); // pendente: não entra
    await nova({ tecnicoId: "tH", valor: 999, pagamento: "EMPRESA" }); // pela empresa: não é reembolso
    await aprovar(h1); await aprovar(h2);
    const mapa = await reembolsosDaCompetencia("e1", competencia);
    expect(mapa.tH).toBe(100.5);
    expect(await reembolsosDaCompetencia("e2", competencia)).toEqual({});
    expect(await reembolsosDaCompetencia("e1", "lixo")).toEqual({});
    // a prévia do fechamento traz os reembolsos, sem mexer no total (empresa com comissão ligada)
    await prisma.comissaoRegra.create({ data: { empresaId: "e1", quemTipo: "USUARIO", usuarioId: "uA", sobreTipo: "TUDO", base: "PERCENTUAL", valor: 0 } });
    const { previaDoFechamento } = await import("@/lib/desempenho/fechamento-server");
    const p = await previaDoFechamento("e1", competencia);
    expect(p.reembolsos?.tH).toBe(100.5);
    expect(p.folha.total).toBe(0);
    expect(p.folha.totalComissao ?? 0).toBe(0);
  });

  it("(l) a política em Configurações: ver com Financeiro › Visualizar; gravar com Fluxo de caixa; centro de custo só da empresa", async () => {
    comoEscritorio(montarPermissoes({ financeiro: ["visualizar"] }));
    const g = await chamar("despesas-campo/politica", "GET");
    expect(g.status).toBe(200);
    expect(g.json.config).toMatchObject({ quando: "SALARIO", exigeFoto: true });
    const cfgNova = { ...g.json.config, quando: "DIA_SEMANA", diaSemana: 5, centroCustoId: "cc1", limites: { COMBUSTIVEL: { porDespesa: 200, porDia: null } } };
    expect((await chamar("despesas-campo/politica", "PUT", {}, cfgNova)).status).toBe(403);
    comoEscritorio(FINANCEIRO_SEM_ANTECIPAR);
    expect((await chamar("despesas-campo/politica", "PUT", {}, { ...cfgNova, centroCustoId: "ccX" })).status).toBe(400);
    expect((await chamar("despesas-campo/politica", "PUT", {}, { ...cfgNova, nDias: 0 })).status).toBe(400);
    const ok = await chamar("despesas-campo/politica", "PUT", {}, cfgNova);
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect((await chamar("despesas-campo/politica", "GET")).json.config).toMatchObject({ quando: "DIA_SEMANA", diaSemana: 5, centroCustoId: "cc1", limites: { COMBUSTIVEL: { porDespesa: 200, porDia: null } } });
    // a conta nova nasce no centro de custo
    comoEscritorio();
    const r = await aprovar(await nova({ tecnicoId: "tF", valor: 5 }));
    expect((await prisma.contaPagar.findUnique({ where: { id: r.json.contaPagarId } })).centroCustoId).toBe("cc1");
    await config(null);
  });
});
