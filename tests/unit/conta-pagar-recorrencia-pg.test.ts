/**
 * DESPESA RECORRENTE (contas a pagar) — as rotas num PostgreSQL real (schema descartável).
 *
 *  - sempre com fim (P4): a regra nova termina após N ocorrências (até 120) e nasce inteira, numerada "1/N"…"N/N",
 *    com o rateio e o código; a regra antiga sem fim segue no horizonte de 12 meses e, no "esta e as próximas", ganha
 *    o término;
 *  - o DEDUP não dobra: gerar de novo (cron, botão, corrida) não cria a mesma competência duas vezes;
 *  - editar com escopo "só esta" muda uma conta; "esta e as próximas" muda a regra e as futuras em
 *    aberto — e NUNCA a conta paga (nem a parcialmente paga, nem a cancelada);
 *  - pular uma ocorrência CANCELA a conta e a regra segue valendo (o mês seguinte nasce);
 *  - pausar e encerrar não deixam conta fantasma: as futuras em aberto são canceladas, o pago fica;
 *  - encerrar é o que "excluir" faz: nada é apagado;
 *  - o favorecido pode ser fornecedor, colaborador ou nenhum (opcional, como na Nova despesa);
 *  - sem "Financeiro › Fluxo de caixa" toda rota de escrita é 403 e o banco fica IDÊNTICO;
 *  - nada atravessa de outra empresa.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/conta-pagar-recorrencia-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_recorrente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
/** "Hoje": 16/11/2026, meio-dia em Brasília */
const AGORA = new Date("2026-11-16T15:00:00Z");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const entrar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const gestao = (empresaId = "e1") => entrar(permissoesTotais(), empresaId);
const SO_VE = () => entrar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const R = {
  contas: "contas-pagar",
  conta: "contas-pagar/[id]",
  pular: "contas-pagar/[id]/pular",
  pagamentos: "contas-pagar/[id]/pagamentos",
  regras: "contas-pagar/recorrencias",
  regra: "contas-pagar/recorrencias/[id]",
  acao: "contas-pagar/recorrencias/[id]/acao",
};

const REGRA = (x: Record<string, unknown> = {}) => ({
  descricao: "Aluguel do galpão", fornecedorId: "f1", categoriaId: null, centroCustoId: null,
  passoMeses: 1, diaVencimento: 10, ajusteDiaNaoUtil: "MANTER", valor: 2500, valorEstimado: false,
  inicioAno: 2026, inicioMes: 11, ocorrencias: 13, ...x,
});

describe.skipIf(!URL_PG)("Despesa recorrente (contas a pagar) — PostgreSQL real", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Imobiliária Centro" },
      { id: "fE2", empresaId: "e2", nome: "Fornecedor da outra" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Carlos Dias", cpf: "1", telefone: "1" } });
    // Pergunta 7: pagamento só com conta bancária; as contas a pagar daqui saem desta
    await prisma.contaBancaria.create({ data: { id: "cbE1", empresaId: "e1", nome: "Inter PJ" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "aluguel", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" },
      { id: "condominio", empresaId: "e1", nome: "Condomínio", tipo: "DESPESA" },
    ] });
    await prisma.centroCusto.createMany({ data: [{ id: "adm", empresaId: "e1", nome: "Administrativo" }, { id: "obras", empresaId: "e1", nome: "Obras" }] });
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.setSystemTime(AGORA);
    await prisma.contaPagar.deleteMany({});
    await prisma.contaPagarRecorrencia.deleteMany({});
    gestao();
  });

  const criar = async (x: Record<string, unknown> = {}) => {
    const r = await chamar(R.regras, "POST", {}, REGRA(x));
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string; contasGeradas: number };
  };
  /** Uma regra de ANTES do P4 (sem fim ou até um mês): só existe no banco, a rota não cria mais */
  const antiga = async (x: Record<string, unknown> = {}) => {
    const { criarRecorrencia } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    const { regra, contas } = await criarRecorrencia("e1", { ...REGRA({ ocorrencias: null, ...x }), favorecidoNome: "Imobiliária Centro" } as any);
    return { id: regra.id as string, contasGeradas: contas };
  };
  const contasDa = async (recorrenciaId: string) =>
    (await prisma.contaPagar.findMany({ where: { recorrenciaId }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] }))
      .map((c: any) => `${c.refAno}-${String(c.refMes).padStart(2, "0")}|${c.status}|${Number(c.valorTotal)}|${c.dataVencimento?.toISOString().slice(0, 10)}`);

  /* ───────── gerar e não dobrar ───────── */

  it("criar a regra gera as N contas de uma vez, numeradas, com a descrição e o vencimento de cada competência", async () => {
    const regra = await criar();
    expect(regra.contasGeradas).toBe(13); // nov/2026 até nov/2027: as 13 ocorrências
    const numeros = (await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] })).map((c: any) => c.recorrenciaNumero);
    expect(numeros).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
    const contas = await contasDa(regra.id);
    expect(contas[0]).toBe("2026-11|PENDENTE|2500|2026-11-10");
    expect(contas.at(-1)).toBe("2027-11|PENDENTE|2500|2027-11-10");
    const primeira = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 11, refAno: 2026 } });
    expect(primeira.descricao).toBe("Aluguel do galpão — nov/2026");
    expect([primeira.fornecedor, primeira.fornecedorId, primeira.valorEstimado]).toEqual(["Imobiliária Centro", "f1", false]);
  });

  it("o DEDUP não dobra: gerar de novo (cron ou botão) não cria a mesma competência duas vezes", async () => {
    const regra = await criar();
    const antes = await prisma.contaPagar.count();
    const numeros = async () => (await prisma.contaPagar.findMany({ select: { numero: true }, orderBy: { numero: "asc" } })).map((c: any) => c.numero);
    const numerosAntes = await numeros();
    // uma conta avulsa antes e outra depois das rodadas à toa: o contador tem de andar exatamente 1
    const avulsa = async () => {
      const r = await chamar(R.contas, "POST", {}, { fornecedorId: "f1", descricao: "Avulsa", valorTotal: 10 });
      expect(r.status).toBe(201);
      await prisma.contaPagar.delete({ where: { id: r.json.id } });
      return Number(String(r.json.numero).match(/(\d+)$/)![1]);
    };
    const antesDoNumero = await avulsa();
    for (let i = 0; i < 3; i++) {
      const r = await chamar(R.acao, "POST", { id: regra.id }, { acao: "GERAR" });
      expect([r.status, r.json.contas]).toEqual([200, 0]);
    }
    expect(await prisma.contaPagar.count()).toBe(antes);
    expect(await numeros()).toEqual(numerosAntes);
    // a rodada à toa não gasta número de conta a pagar: a numeração não anda sozinha
    expect(await avulsa()).toBe(antesDoNumero + 1);
    // e o banco recusa na raiz: a competência é única por regra
    await expect(prisma.contaPagar.create({
      data: {
        empresaId: "e1", numero: "X-1", recorrenciaId: regra.id, refAno: 2026, refMes: 11, fornecedor: "X",
        descricao: "duplicata", valorTotal: 1, saldoRestante: 1, status: "PENDENTE",
      },
    })).rejects.toThrow();
  });

  it("trimestral não multiplica o valor e salta de 3 em 3; término por ocorrências para na conta certa", async () => {
    const regra = await criar({ passoMeses: 3, ocorrencias: 3, valor: 900 });
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|900|2026-11-10", "2027-02|PENDENTE|900|2027-02-10", "2027-05|PENDENTE|900|2027-05-10",
    ]);
  });

  it("término por data final: a última competência é a do fim, e nada nasce depois", async () => {
    const regra = await antiga({ fimAno: 2027, fimMes: 1 });
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|2500|2026-12-10", "2027-01|PENDENTE|2500|2027-01-10",
    ]);
  });

  it("o ajuste de fim de semana vale em cada ocorrência (10/01/2027 é domingo)", async () => {
    const regra = await criar({ ajusteDiaNaoUtil: "ADIANTAR", ocorrencias: 3 });
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|2500|2026-12-10", "2027-01|PENDENTE|2500|2027-01-08",
    ]);
  });

  it("valor estimado: a conta nasce 'a confirmar' e o favorecido pode ser colaborador", async () => {
    const regra = await criar({ fornecedorId: null, tecnicoId: "t1", valorEstimado: true, descricao: "Pró-labore", ocorrencias: 2 });
    const contas = await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id } });
    expect(contas.every((c: any) => c.valorEstimado)).toBe(true);
    expect([contas[0].fornecedor, contas[0].tecnicoId, contas[0].fornecedorId]).toEqual(["Carlos Dias", "t1", null]);
  });

  /* ───────── editar com escopo ───────── */

  it("'só esta' muda uma conta; a regra e as outras ficam como estavam", async () => {
    const regra = await criar({ ocorrencias: 3 });
    const alvo = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12 } });
    const r = await chamar(R.conta, "PUT", { id: alvo.id }, { valorTotal: 3000, escopo: "ESTA" });
    expect(r.status).toBe(200);
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|3000|2026-12-10", "2027-01|PENDENTE|2500|2027-01-10",
    ]);
    expect(Number((await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } })).valor)).toBe(2500);
  });

  it("'esta e as próximas' muda a regra daqui para a frente e as futuras em aberto", async () => {
    const regra = await criar({ ocorrencias: 4 });
    const alvo = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12 } });
    const r = await chamar(R.conta, "PUT", { id: alvo.id }, { valorTotal: 3000, escopo: "ESTA_E_PROXIMAS" });
    expect(r.status).toBe(200);
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", // o passado não muda
      "2026-12|PENDENTE|3000|2026-12-10", "2027-01|PENDENTE|3000|2027-01-10", "2027-02|PENDENTE|3000|2027-02-10",
    ]);
    // a regra passa a valer de dezembro: o número desconta novembro e o fim não anda (fev/2027)
    const depois = await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } });
    expect([Number(depois.valor), depois.inicioAno, depois.inicioMes, depois.ocorrencias]).toEqual([3000, 2026, 12, 3]);
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "GERAR" })).json.contas).toBe(0);
  });

  it("conta JÁ PAGA nunca muda, em nenhum escopo — e o pagamento continua lá", async () => {
    const regra = await criar({ ocorrencias: 3 });
    const paga = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 11 } });
    expect((await chamar(R.pagamentos, "POST", { id: paga.id }, { valor: 2500, dataPagamento: "2026-11-10", contaBancariaId: "cbE1" })).status).toBe(201);
    expect((await prisma.contaPagar.findUnique({ where: { id: paga.id } })).status).toBe("PAGO_TOTAL");

    // editar a própria conta paga com escopo é recusado
    const r = await chamar(R.conta, "PUT", { id: paga.id }, { valorTotal: 9999, escopo: "ESTA_E_PROXIMAS" });
    expect([r.status, r.json.erro]).toEqual([409, "Conta paga: só categoria, competência e centro de custo mudam. Para o resto, estorne o pagamento."]);

    // e editando a de dezembro com alcance, a paga de novembro continua intacta
    const dez = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12 } });
    expect((await chamar(R.conta, "PUT", { id: dez.id }, { valorTotal: 3000, escopo: "ESTA_E_PROXIMAS" })).status).toBe(200);
    const depois = await prisma.contaPagar.findUnique({ where: { id: paga.id }, include: { pagamentos: true } });
    expect([Number(depois.valorTotal), depois.status, depois.pagamentos.length]).toEqual([2500, "PAGO_TOTAL", 1]);
  });

  /* ───────── pular, pausar, encerrar ───────── */

  it("pular uma ocorrência cancela só aquela conta; a regra continua e o mês seguinte segue de pé", async () => {
    const regra = await criar({ ocorrencias: 3 });
    const dez = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12 } });
    expect((await chamar(R.pular, "POST", { id: dez.id })).status).toBe(200);
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|CANCELADO|2500|2026-12-10", "2027-01|PENDENTE|2500|2027-01-10",
    ]);
    expect((await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } })).situacao).toBe("ATIVA");
    // a conta continua existindo: pular é status, não exclusão
    expect(await prisma.contaPagar.count({ where: { recorrenciaId: regra.id } })).toBe(3);
  });

  it("pausar cancela as futuras em aberto e para de gerar; retomar traz de volta as que a pausa cancelou", async () => {
    const regra = await criar({ ocorrencias: 3 });
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "PAUSAR" })).json).toMatchObject({ ok: true, canceladas: 2 });
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", // o mês corrente fica: já está em curso
      "2026-12|CANCELADO|2500|2026-12-10", "2027-01|CANCELADO|2500|2027-01-10",
    ]);
    // pausada não gera
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "GERAR" })).json.contas).toBe(0);
    // CE-19: retomar reabre as que a PAUSA cancelou (a pulada à mão fica cancelada), e nada é duplicado
    await prisma.contaPagar.updateMany({ where: { recorrenciaId: regra.id, refMes: 1 }, data: { observacao: "Ocorrência pulada: a despesa recorrente continua valendo." } });
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "RETOMAR" })).json).toMatchObject({ ok: true, contas: 0, reabertas: 1 });
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|2500|2026-12-10", "2027-01|CANCELADO|2500|2027-01-10",
    ]);
    expect((await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12 } })).observacao ?? "").not.toContain("pausada");
    // retomar de novo (dois cliques): nada muda
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "RETOMAR" })).json).toMatchObject({ ok: true, contas: 0, reabertas: 0 });
    expect((await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } })).situacao).toBe("ATIVA");
    expect(await prisma.contaPagar.count({ where: { recorrenciaId: regra.id } })).toBe(3);
  });

  it("encerrar (o que 'excluir' faz) para de vez, não apaga nada e não deixa conta fantasma", async () => {
    const regra = await criar({ ocorrencias: 3 });
    const paga = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 11 } });
    await chamar(R.pagamentos, "POST", { id: paga.id }, { valor: 2500, dataPagamento: "2026-11-10", contaBancariaId: "cbE1" });

    const r = await chamar(R.regra, "DELETE", { id: regra.id }, undefined, "?motivo=Mudamos de galpão");
    expect(r.status).toBe(200);
    const depois = await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } });
    expect([depois.situacao, depois.encerramentoMotivo]).toEqual(["ENCERRADA", "Mudamos de galpão"]);
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PAGO_TOTAL|2500|2026-11-10", // o pagamento não é desfeito
      "2026-12|CANCELADO|2500|2026-12-10", "2027-01|CANCELADO|2500|2027-01-10",
    ]);
    // a regra continua no banco (histórico), e encerrada não gera mais
    expect(await prisma.contaPagarRecorrencia.count({ where: { id: regra.id } })).toBe(1);
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "GERAR" })).json.contas).toBe(0);
    const edicao = await chamar(R.regra, "PUT", { id: regra.id }, { valor: 3000 });
    expect([edicao.status, edicao.json.erro]).toEqual([409, "Esta despesa recorrente já foi encerrada. Atualize a página."]);
  });

  /* ───────── caçada da recorrência (24ª volta) ───────── */

  const contaEm = (recorrenciaId: string, ano: number, mes: number) => prisma.contaPagar.findFirst({ where: { recorrenciaId, refAno: ano, refMes: mes } });

  it("R1: repetir uma conta de mês que já passou: ela é a 1/N e a próxima não repete o número", async () => {
    const c = await prisma.contaPagar.create({ data: {
      empresaId: "e1", numero: "CP-900", descricao: "Internet", fornecedor: "Provedor", valorTotal: 200, saldoRestante: 200, status: "VENCIDO", dataVencimento: new Date("2026-10-10"),
    } });
    const antes = await prisma.contaPagar.count();
    const r = await chamar("contas-pagar/[id]/tornar-recorrente", "POST", { id: c.id }, { passoMeses: 1, diaVencimento: 10, ocorrencias: 4 });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const contas = await prisma.contaPagar.findMany({ where: { recorrenciaId: r.json.regra.id }, orderBy: { dataVencimento: "asc" } });
    expect(contas.map((x: any) => [x.refMes, x.recorrenciaNumero])).toEqual([[10, 1], [11, 2], [12, 3], [1, 4]]);
    expect(contas[0].id).toBe(c.id);
    expect(await prisma.contaPagar.count()).toBe(antes + 3);
    const { numerosDaRepeticao } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    const mapa = await numerosDaRepeticao("e1", contas);
    expect(contas.map((x: any) => `${mapa.get(x.id)!.numero}/${mapa.get(x.id)!.total}`)).toEqual(["1/4", "2/4", "3/4", "4/4"]);
  });

  it("R2: cancelar 'esta e as próximas' a partir de fevereiro não cancela dezembro e janeiro", async () => {
    const regra = await criar({ ocorrencias: 5 });
    const fev = await contaEm(regra.id, 2027, 2);
    const corpo = { acao: "ENCERRAR", contaId: fev.id, motivo: "Encerrada ao cancelar a conta." };
    // sem o motivo digitado não vai
    expect((await chamar(R.acao, "POST", { id: regra.id }, corpo)).status).toBe(400);
    const r = await chamar(R.acao, "POST", { id: regra.id }, { ...corpo, motivoCancelamento: "Mudamos de galpão" });
    expect([r.status, r.json.canceladas]).toEqual([200, 2]);
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|2500|2026-12-10", "2027-01|PENDENTE|2500|2027-01-10",
      "2027-02|CANCELADO|2500|2027-02-10", "2027-03|CANCELADO|2500|2027-03-10",
    ]);
    expect((await contaEm(regra.id, 2027, 3)).motivoCancelamento).toBe("Mudamos de galpão");
    expect((await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } })).situacao).toBe("ENCERRADA");
  });

  it("R2: a partir de uma conta vencida, saem também as seguintes vencidas e a do mês; a paga recusa tudo", async () => {
    const regra = await criar({ ocorrencias: 5 });
    vi.setSystemTime(new Date("2027-01-20T15:00:00Z"));
    const nov = await contaEm(regra.id, 2026, 11), dez = await contaEm(regra.id, 2026, 12);
    await chamar(R.pagamentos, "POST", { id: nov.id }, { valor: 2500, dataPagamento: "2026-11-10", contaBancariaId: "cbE1" });
    const pedir = (contaId: string) => chamar(R.acao, "POST", { id: regra.id }, { acao: "ENCERRAR", contaId, motivoCancelamento: "Mudamos de galpão" });
    expect((await pedir(nov.id)).status).toBe(409);
    expect((await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } })).situacao).toBe("ATIVA");
    expect((await pedir(dez.id)).json.canceladas).toBe(4);
    expect((await contasDa(regra.id)).map((c: string) => c.split("|")[1])).toEqual(["PAGO_TOTAL", "CANCELADO", "CANCELADO", "CANCELADO", "CANCELADO"]);
    // conta que não é desta repetição não serve
    const outra = await criar({ ocorrencias: 2, inicioAno: 2027, inicioMes: 2 });
    const alheia = await prisma.contaPagar.findFirst({ where: { recorrenciaId: outra.id } });
    expect((await pedir(alheia.id)).status).toBe(404);
  });

  it("R3: mudar 'esta e as próximas' com a repetição pausada vale para as que voltam ao retomar", async () => {
    const regra = await criar({ ocorrencias: 4 });
    const jan = await contaEm(regra.id, 2027, 1);
    // ajuste só de janeiro, antes da pausa, e a pulada à mão
    await chamar(R.pular, "POST", { id: jan.id });
    await chamar(R.acao, "POST", { id: regra.id }, { acao: "PAUSAR" });
    const nov = await contaEm(regra.id, 2026, 11);
    expect((await chamar(R.conta, "PUT", { id: nov.id }, { valorTotal: 3000, dataVencimento: "2026-11-20", escopo: "ESTA_E_PROXIMAS" })).status).toBe(200);
    // continuam canceladas até retomar
    expect((await contasDa(regra.id)).map((c: string) => c.split("|")[1])).toEqual(["PENDENTE", "CANCELADO", "CANCELADO", "CANCELADO"]);
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "RETOMAR" })).json).toMatchObject({ reabertas: 2, contas: 0 });
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|3000|2026-11-20", "2026-12|PENDENTE|3000|2026-12-20", "2027-01|CANCELADO|2500|2027-01-10", "2027-02|PENDENTE|3000|2027-02-20",
    ]);
  });

  it("R3: a que ficou depois do término, mudado com a repetição pausada, não volta ao retomar", async () => {
    const regra = await criar({ ocorrencias: 5 });
    await chamar(R.acao, "POST", { id: regra.id }, { acao: "PAUSAR" });
    expect((await chamar(R.regra, "PUT", { id: regra.id }, { ocorrencias: 3 })).status).toBe(200);
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "RETOMAR" })).json).toMatchObject({ reabertas: 2 });
    expect((await contasDa(regra.id)).map((c: string) => c.split("|")[1])).toEqual(["PENDENTE", "PENDENTE", "PENDENTE", "CANCELADO", "CANCELADO"]);
  });

  it("R4: dar término a uma repetição antiga a partir de fevereiro não cancela dezembro e janeiro", async () => {
    const regra = await antiga();
    const fev = await contaEm(regra.id, 2027, 2);
    expect((await chamar(R.conta, "PUT", { id: fev.id }, { valorTotal: 2600, escopo: "ESTA_E_PROXIMAS", ocorrencias: 2 })).status).toBe(200);
    const contas = await contasDa(regra.id);
    expect(contas.slice(0, 5)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|2500|2026-12-10", "2027-01|PENDENTE|2500|2027-01-10",
      "2027-02|PENDENTE|2600|2027-02-10", "2027-03|PENDENTE|2600|2027-03-10",
    ]);
    expect(contas.slice(5).every((c: string) => c.includes("|CANCELADO|"))).toBe(true);
  });

  it("VF-31: cancelar pela repetição não apaga a observação; o porquê do sistema vai depois dela", async () => {
    const regra = await criar({ ocorrencias: 3, observacao: "Nota da pessoa" });
    const dez = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12 } });
    expect((await chamar(R.pular, "POST", { id: dez.id }, { motivo: "Galpão fechado em dezembro" })).status).toBe(200);
    expect((await chamar(R.regra, "DELETE", { id: regra.id }, undefined, "?motivo=Mudamos de galpão")).status).toBe(200);
    const contas = await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
    expect(contas.map((c: any) => [c.refAno, c.refMes, c.status, c.observacao, c.motivoCancelamento])).toEqual([
      [2026, 11, "PENDENTE", "Nota da pessoa", null],
      [2026, 12, "CANCELADO", "Nota da pessoa\nOcorrência pulada: a despesa recorrente continua valendo.", "Galpão fechado em dezembro"],
      [2027, 1, "CANCELADO", "Nota da pessoa\nDespesa recorrente encerrada: esta ocorrência não será cobrada.", null],
    ]);
  });

  it("VF-31: sem observação, fica só o porquê do sistema, como antes", async () => {
    const { observacaoAoCancelar } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    expect(observacaoAoCancelar(null, "Pulada.")).toBe("Pulada.");
    expect(observacaoAoCancelar("  ", "Pulada.")).toBe("Pulada.");
    expect(observacaoAoCancelar("Nota\n", "Pulada.")).toBe("Nota\nPulada.");
  });

  it("encurtar o término cancela o que ficou fora; esticar gera o que passou a caber", async () => {
    const regra = await criar({ ocorrencias: 5 });
    expect((await contasDa(regra.id)).length).toBe(5);
    expect((await chamar(R.regra, "PUT", { id: regra.id }, { ocorrencias: 2 })).status).toBe(200);
    expect(await contasDa(regra.id)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|2500|2026-12-10",
      "2027-01|CANCELADO|2500|2027-01-10", "2027-02|CANCELADO|2500|2027-02-10", "2027-03|CANCELADO|2500|2027-03-10",
    ]);
    expect((await chamar(R.regra, "PUT", { id: regra.id }, { ocorrencias: 4 })).status).toBe(200);
    // mexer no término é sempre com fim: sem número não passa
    const semFim = await chamar(R.regra, "PUT", { id: regra.id }, { ocorrencias: null });
    expect([semFim.status, semFim.json.erro]).toEqual([400, "Término: de 2 a 120 ocorrências."]);
    // as competências canceladas não voltam sozinhas; o que faltava (nada aqui) seria gerado
    expect(await prisma.contaPagar.count({ where: { recorrenciaId: regra.id } })).toBe(5);
  });

  /* ───────── permissão e multiempresa ───────── */

  it("sem Financeiro › Fluxo de caixa, toda escrita é 403 — e o banco fica idêntico", async () => {
    const regra = await criar({ ocorrencias: 2 });
    const conta = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12 } });
    const retrato = async () => ({
      regras: await prisma.contaPagarRecorrencia.findMany({ orderBy: { id: "asc" } }).then((l: any[]) => l.map((r) => `${r.id}|${r.situacao}|${Number(r.valor)}|${r.diaVencimento}`)),
      contas: await contasDa(regra.id),
      total: await prisma.contaPagar.count(),
    });
    const antes = await retrato();
    SO_VE();
    for (const [nome, chamada] of [
      ["criar regra", () => chamar(R.regras, "POST", {}, REGRA())],
      ["editar regra", () => chamar(R.regra, "PUT", { id: regra.id }, { valor: 1 })],
      ["encerrar regra", () => chamar(R.regra, "DELETE", { id: regra.id })],
      ["pausar", () => chamar(R.acao, "POST", { id: regra.id }, { acao: "PAUSAR" })],
      ["gerar", () => chamar(R.acao, "POST", { id: regra.id }, { acao: "GERAR" })],
      ["pular ocorrência", () => chamar(R.pular, "POST", { id: conta.id })],
      ["editar a conta com escopo", () => chamar(R.conta, "PUT", { id: conta.id }, { valorTotal: 1, escopo: "ESTA_E_PROXIMAS" })],
    ] as const) {
      const r = await chamada();
      expect([nome, r.status, r.json?.erro]).toEqual([nome, 403, "Sem permissão para esta ação. Fale com o administrador."]);
    }
    expect(await retrato()).toEqual(antes);
  });

  it("a regra de uma empresa não existe para a outra, e o fornecedor tem de ser da empresa", async () => {
    const regra = await criar({ ocorrencias: 2 });
    gestao("e2");
    expect((await chamar(R.regra, "GET", { id: regra.id })).status).toBe(404);
    expect((await chamar(R.regra, "PUT", { id: regra.id }, { valor: 1 })).status).toBe(404);
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "PAUSAR" })).status).toBe(404);
    expect((await chamar(R.acao, "POST", { id: regra.id }, { acao: "GERAR" })).json.contas).toBe(0);
    gestao();
    const r = await chamar(R.regras, "POST", {}, REGRA({ fornecedorId: "fE2" }));
    expect([r.status, r.json.erro]).not.toEqual([400, "Término: de 2 a 120 ocorrências."]);
    expect(r.status).toBe(400);
  });

  it("sem favorecido a regra passa (opcional); sem fim, ou com regra inválida, a mensagem é a da casa", async () => {
    const sem = await criar({ fornecedorId: null, tecnicoId: null, ocorrencias: 2 });
    expect((await prisma.contaPagar.findMany({ where: { recorrenciaId: sem.id } })).map((c: any) => [c.fornecedor, c.fornecedorId])).toEqual([["", null], ["", null]]);
    for (const [corpo, pedaco] of [
      [REGRA({ ocorrencias: null }), "Término: de 2 a 120"],
      [REGRA({ ocorrencias: 121 }), "Término: de 2 a 120"],
      [REGRA({ ocorrencias: null, fimAno: 2027, fimMes: 1 }), "Término: de 2 a 120"],
      [REGRA({ fimAno: 2027, fimMes: 1, ocorrencias: 3 }), "Término: de 2 a 120"],
    ] as const) {
      const r = await chamar(R.regras, "POST", {}, corpo);
      expect([r.status, String(r.json.erro)], JSON.stringify(corpo)).toEqual([400, expect.stringContaining(pedaco) as unknown as string]);
    }
    // dia e passo fora da faixa param na primeira porta (o schema da rota): 400 com mensagem, nunca erro técnico
    for (const corpo of [REGRA({ diaVencimento: 0 }), REGRA({ diaVencimento: 32 }), REGRA({ passoMeses: 0 })]) {
      const r = await chamar(R.regras, "POST", {}, corpo);
      expect([r.status, !!r.json.erro], JSON.stringify(corpo)).toEqual([400, true]);
      expect(String(r.json.erro)).not.toMatch(/prisma|undefined|\[object/i);
    }
  });
  /* ───────── P4: as regras antigas sem fim, o "5/12", o rateio e o código ───────── */

  it("regra antiga sem fim: o cron segue no horizonte; o 'esta e as próximas' pede o término e ele vale", async () => {
    const regra = await antiga();
    expect(regra.contasGeradas).toBe(13); // nov/2026 até nov/2027, o horizonte rolante
    const dez = await prisma.contaPagar.findFirst({ where: { recorrenciaId: regra.id, refMes: 12, refAno: 2026 } });
    const semTermino = await chamar(R.conta, "PUT", { id: dez.id }, { valorTotal: 2600, escopo: "ESTA_E_PROXIMAS" });
    expect([semTermino.status, semTermino.json.erro]).toEqual([400, "Término: de 2 a 120 ocorrências."]);
    expect(Number((await prisma.contaPagar.findUnique({ where: { id: dez.id } })).valorTotal)).toBe(2500);
    // com o término (3, contando dezembro): dez, jan, fev ficam; o resto em aberto sai do caminho
    expect((await chamar(R.conta, "PUT", { id: dez.id }, { valorTotal: 2600, escopo: "ESTA_E_PROXIMAS", ocorrencias: 3 })).status).toBe(200);
    const contas = await contasDa(regra.id);
    expect(contas.slice(0, 4)).toEqual([
      "2026-11|PENDENTE|2500|2026-11-10", "2026-12|PENDENTE|2600|2026-12-10", "2027-01|PENDENTE|2600|2027-01-10", "2027-02|PENDENTE|2600|2027-02-10",
    ]);
    expect(contas.slice(4).every((c: string) => c.includes("|CANCELADO|"))).toBe(true);
    const depois = await prisma.contaPagarRecorrencia.findUnique({ where: { id: regra.id } });
    expect([depois.inicioMes, depois.ocorrencias, depois.fimAno]).toEqual([12, 3, null]);
  });

  it("o '5/12' da lista: o número gravado, ou a posição pela competência nas contas de antes; sem fim, sem total", async () => {
    const { numerosDaRepeticao } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    const nova = await criar({ ocorrencias: 4 });
    const velha = await antiga();
    // as contas de antes do P4 não têm número gravado
    await prisma.contaPagar.updateMany({ where: { recorrenciaId: velha.id }, data: { recorrenciaNumero: null } });
    const todas = await prisma.contaPagar.findMany({ where: { recorrenciaId: { in: [nova.id, velha.id] } }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }] });
    const mapa = await numerosDaRepeticao("e1", todas);
    const rotulo = (rid: string) => todas.filter((c: any) => c.recorrenciaId === rid).map((c: any) => { const n = mapa.get(c.id)!; return n.total ? `${n.numero}/${n.total}` : `${n.numero}`; });
    expect(rotulo(nova.id)).toEqual(["1/4", "2/4", "3/4", "4/4"]);
    expect(rotulo(velha.id).slice(0, 3)).toEqual(["1", "2", "3"]);
    // outra empresa não lê nada
    expect((await numerosDaRepeticao("e2", todas)).size).toBe(0);
    // o banco trava o número repetido na mesma regra
    const primeira = todas.find((c: any) => c.recorrenciaId === nova.id && c.recorrenciaNumero === 1);
    await expect(prisma.contaPagar.update({ where: { id: todas.find((c: any) => c.recorrenciaId === nova.id && c.recorrenciaNumero === 2).id }, data: { recorrenciaNumero: primeira.recorrenciaNumero } })).rejects.toThrow();
  });

  it("repetir com rateio e código: cada ocorrência leva as linhas e o código; a categoria e o centro são os da maior", async () => {
    const regra = await criar({
      ocorrencias: 3, valor: 1000, codigoReferencia: "CTR-77", categoriaId: null,
      rateio: [
        { categoriaId: "aluguel", valor: 700, centros: [{ centroCustoId: "adm", valor: 700 }] },
        { categoriaId: "condominio", valor: 300, centros: [] },
      ],
    });
    const contas = await prisma.contaPagar.findMany({ where: { recorrenciaId: regra.id }, include: { rateios: { include: { centros: true }, orderBy: { ordem: "asc" } } } });
    expect(contas).toHaveLength(3);
    for (const c of contas) {
      expect([c.categoriaId, c.centroCustoId, c.codigoReferencia]).toEqual(["aluguel", "adm", "CTR-77"]);
      expect(c.rateios.map((l: any) => `${l.categoriaId}:${Number(l.valor)}:${l.centros.map((x: any) => x.centroCustoId).join("+")}`)).toEqual(["aluguel:700:adm", "condominio:300:"]);
    }
    // o valor muda daqui para a frente: o rateio acompanha, na proporção
    const fev = contas.find((c: any) => c.refMes === 1)!;
    expect((await chamar(R.conta, "PUT", { id: fev.id }, { valorTotal: 2000, escopo: "ESTA_E_PROXIMAS" })).status).toBe(200);
    const linhas = await prisma.contaPagarRateio.findMany({ where: { contaPagarId: fev.id }, orderBy: { ordem: "asc" } });
    expect(linhas.map((l: any) => Number(l.valor))).toEqual([1400, 600]);
    // rateio que não fecha no valor é recusado no campo
    const ruim = await chamar(R.regras, "POST", {}, REGRA({ valor: 1000, rateio: [{ categoriaId: "aluguel", valor: 700, centros: [] }, { categoriaId: "condominio", valor: 200, centros: [] }] }));
    expect(ruim.status).toBe(400);
    expect(ruim.json.campos?.rateio ?? ruim.json.erro).toBeTruthy();
  });
});
