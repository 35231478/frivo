/**
 * Repetir lançamento no contas a receber (PR 4; docs/contas-receber/proposta.md, 1.4) com o Prisma real num PostgreSQL
 * real (schema descartável via `prisma db push`), pelas rotas de verdade:
 *  - criar: a regra e TODAS as ocorrências numa transação, cada uma com número próprio, vencimento e competência dela,
 *    "n/N" (recorrenciaNumero) e o evento "Repetição n/N"; dia 31 cai no último dia do mês curto;
 *  - o índice único (regra, número) barra a ocorrência em dobro;
 *  - o rateio vai em % na regra e cada ocorrência grava as linhas dela;
 *  - recusa (400, nada gravado): repetição com parcelas, ocorrências fora de 2..120, categoria de outra empresa;
 *  - editar "só esta" × "esta e as próximas em aberto": as recebidas e as com boleto emitido não mudam, as datas nunca;
 *  - cancelar "esta e as próximas em aberto".
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/recorrencia-contas-receber-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_repeticao_cr_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
vi.setConfig({ testTimeout: 60_000 });

async function chamar(rota: "lista" | "item", metodo: string, corpo?: unknown, id?: string) {
  const mod = rota === "lista" ? await import("@/app/api/contas-receber/route") : await import("@/app/api/contas-receber/[id]/route");
  const req = new NextRequest("http://localhost/api/contas-receber", {
    method: metodo, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const res = await (mod as any)[metodo](req, id ? { params: Promise.resolve({ id }) } : undefined);
  return { status: res.status as number, json: await res.json() };
}

const BASE = { clienteId: "c1", descricao: "Manutenção preventiva mensal", valor: 1200, categoriaId: "serv", dataVencimento: "2027-01-31", dataCompetencia: "2027-01-15" };
const MENSAL_12 = { unidade: "MES", passo: 1, ocorrencias: 12, primeiroVencimento: "2027-01-31" };
const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

describe.skipIf(!URL_PG)("Repetir lançamento no contas a receber (PostgreSQL real)", () => {
  let prisma: any;
  const ocorrencias = (recorrenciaId: string) => prisma.contaReceber.findMany({ where: { recorrenciaId }, orderBy: { recorrenciaNumero: "asc" } });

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
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "serv", empresaId: "e1", nome: "Serviços avulsos", tipo: "RECEITA" },
      { id: "pecas", empresaId: "e1", nome: "Venda de peças", tipo: "RECEITA" },
      { id: "locacao", empresaId: "e1", nome: "Locação de equipamentos", tipo: "RECEITA" },
      { id: "daOutra", empresaId: "e2", nome: "Da outra", tipo: "RECEITA" },
    ] });
    await prisma.centroCusto.createMany({ data: [
      { id: "manut", empresaId: "e1", nome: "Manutenção" },
      { id: "obras", empresaId: "e1", nome: "Obras" },
    ] });
    logar();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  let regra = "";

  it("mensal 12 vezes: a regra e as 12 contas de uma vez, números próprios, datas e competências de cada uma", async () => {
    const r = await chamar("lista", "POST", { ...BASE, formaPagamento: "PIX", codigoReferencia: "PED-77", repeticao: MENSAL_12 });
    expect(r.status).toBe(201);
    expect(r.json.ocorrencias).toBe(12);
    regra = r.json.recorrenciaId;
    const contas = await ocorrencias(regra);
    expect(contas).toHaveLength(12);
    expect(contas.map((c: any) => c.recorrenciaNumero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // Números próprios, em sequência, sem repetir
    const numeros = contas.map((c: any) => Number(c.numero.replace(/\D/g, "")));
    expect(new Set(numeros).size).toBe(12);
    expect(numeros).toEqual([...numeros].sort((a, b) => a - b));
    // Dia 31: no mês curto cai no último dia; a competência anda um mês por ocorrência
    expect(contas.slice(0, 4).map((c: any) => dia(c.dataVencimento))).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(contas.slice(0, 3).map((c: any) => dia(c.dataCompetencia))).toEqual(["2027-01-15", "2027-02-15", "2027-03-15"]);
    expect(dia(contas[11].dataVencimento)).toBe("2027-12-31");
    // Cada uma é uma conta inteira, com a descrição como foi digitada
    expect(contas[4]).toMatchObject({
      status: "A_RECEBER", descricao: "Manutenção preventiva mensal", valor: expect.anything(), categoriaId: "serv",
      formaPagamento: "PIX", codigoReferencia: "PED-77", empresaId: "e1",
    });
    expect(Number(contas[4].valor)).toBe(1200);
    // A regra: sempre com fim
    expect(await prisma.contaReceberRecorrencia.findUnique({ where: { id: regra } })).toMatchObject({
      frequencia: "MES", passo: 1, ocorrencias: 12, diaVencimento: 31, clienteId: "c1",
    });
    // "Repetição 5/12" no histórico da 5ª
    const ev = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: contas[4].id } });
    expect(ev.map((e: any) => [e.tipo, e.detalhe])).toEqual([["CRIADA", "Repetição 5/12"]]);
  });

  it("o índice único (regra, número) barra a mesma ocorrência em dobro", async () => {
    const [primeira] = await ocorrencias(regra);
    await expect(prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "CR-DUP", descricao: "x", valor: 1, status: "A_RECEBER",
      dataVencimento: new Date("2027-01-31"), recorrenciaId: regra, recorrenciaNumero: primeira.recorrenciaNumero,
    } })).rejects.toThrow(/Unique constraint/);
  });

  it("semanal 4 vezes: conta a partir do 1º vencimento", async () => {
    const r = await chamar("lista", "POST", { ...BASE, descricao: "Locação semanal", dataVencimento: "2027-03-01",
      repeticao: { unidade: "SEMANA", passo: 1, ocorrencias: 4, primeiroVencimento: "2027-03-01" } });
    expect(r.status).toBe(201);
    const contas = await ocorrencias(r.json.recorrenciaId);
    expect(contas.map((c: any) => dia(c.dataVencimento))).toEqual(["2027-03-01", "2027-03-08", "2027-03-15", "2027-03-22"]);
  });

  it("com rateio: a regra guarda os % e cada ocorrência grava as linhas dela", async () => {
    const r = await chamar("lista", "POST", { ...BASE, valor: 1000, repeticao: { ...MENSAL_12, ocorrencias: 3 },
      rateio: [{ categoriaId: "serv", valor: 600, centros: [{ centroCustoId: "manut", valor: 600 }] }, { categoriaId: "pecas", valor: 400, centros: [] }] });
    expect(r.status).toBe(201);
    const contas = await ocorrencias(r.json.recorrenciaId);
    for (const c of contas) {
      const linhas = await prisma.contaReceberRateio.findMany({ where: { contaReceberId: c.id }, orderBy: { ordem: "asc" }, include: { centros: true } });
      expect(linhas.map((l: any) => [l.categoriaId, Number(l.valor), l.centros.map((x: any) => x.centroCustoId)])).toEqual([["serv", 600, ["manut"]], ["pecas", 400, []]]);
      expect(c).toMatchObject({ categoriaId: "serv", centroCustoId: "manut" });
    }
    const salvo = await prisma.contaReceberRecorrencia.findUnique({ where: { id: r.json.recorrenciaId } });
    expect(salvo.rateio).toEqual([
      { categoriaId: "serv", percentual: 60, centros: [{ centroCustoId: "manut", percentual: 100 }] },
      { categoriaId: "pecas", percentual: 40, centros: [] },
    ]);
  });

  it("recusa (400 no campo repeticao, nada gravado): com parcelas, fora de 2..120, a cada 0; categoria de outra empresa", async () => {
    const antes = [await prisma.contaReceber.count(), await prisma.contaReceberRecorrencia.count()];
    const comParcelas = await chamar("lista", "POST", { ...BASE, repeticao: MENSAL_12,
      parcelas: [{ valor: 600, vencimento: "2027-01-31" }, { valor: 600, vencimento: "2027-02-28" }] });
    expect(comParcelas.status).toBe(400);
    expect(comParcelas.json.campos.repeticao).toMatch(/não se combinam/);
    expect((await chamar("lista", "POST", { ...BASE, repeticao: { ...MENSAL_12, ocorrencias: 121 } })).json.campos.repeticao).toBe("Término: de 2 a 120 ocorrências.");
    expect((await chamar("lista", "POST", { ...BASE, repeticao: { ...MENSAL_12, ocorrencias: 1 } })).json.campos.repeticao).toBe("Término: de 2 a 120 ocorrências.");
    expect((await chamar("lista", "POST", { ...BASE, repeticao: { ...MENSAL_12, passo: 0 } })).json.campos.repeticao).toMatch(/Repetir a cada/);
    const outra = await chamar("lista", "POST", { ...BASE, categoriaId: "daOutra", repeticao: MENSAL_12 });
    expect(outra.status).toBe(400);
    expect([await prisma.contaReceber.count(), await prisma.contaReceberRecorrencia.count()]).toEqual(antes);
  });

  it("editar só esta: as outras não mudam", async () => {
    const contas = await ocorrencias(regra);
    const r = await chamar("item", "PUT", { descricao: "Só a de fevereiro", alcance: "esta" }, contas[1].id);
    expect(r.status).toBe(200);
    const depois = await ocorrencias(regra);
    expect(depois[1].descricao).toBe("Só a de fevereiro");
    expect(depois.filter((c: any) => c.descricao === "Só a de fevereiro")).toHaveLength(1);
  });

  it("editar esta e as próximas em aberto: recebida e com boleto ficam; datas nunca vão junto; a regra muda", async () => {
    const contas = await ocorrencias(regra);
    // A 4ª já foi recebida e a 5ª tem boleto emitido: nenhuma das duas muda
    await prisma.contaReceber.update({ where: { id: contas[3].id }, data: { status: "RECEBIDO", valorRecebido: 1200, dataRecebimento: new Date("2027-04-30") } });
    await prisma.contaReceber.update({ where: { id: contas[4].id }, data: { boletoStatus: "EMITIDO" } });
    const r = await chamar("item", "PUT", {
      descricao: "Manutenção preventiva (reajuste)", valor: 1300, formaPagamento: "BOLETO", alcance: "proximas",
      dataVencimento: "2027-03-10",
    }, contas[2].id);
    expect(r.status).toBe(200);
    expect(r.json.proximas).toBe(7);
    const depois = await ocorrencias(regra);
    // A própria (3ª) muda inteira, com a data dela
    expect(depois[2]).toMatchObject({ descricao: "Manutenção preventiva (reajuste)", formaPagamento: "BOLETO" });
    expect(dia(depois[2].dataVencimento)).toBe("2027-03-10");
    // 1ª e 2ª (anteriores), 4ª (recebida) e 5ª (boleto) ficam
    expect(depois[0].descricao).toBe("Manutenção preventiva mensal");
    expect(depois[1].descricao).toBe("Só a de fevereiro");
    expect(depois[3]).toMatchObject({ descricao: "Manutenção preventiva mensal", status: "RECEBIDO" });
    expect(Number(depois[4].valor)).toBe(1200);
    // 6ª a 12ª mudam, cada uma com o vencimento dela
    for (const c of depois.slice(5)) {
      expect(c).toMatchObject({ descricao: "Manutenção preventiva (reajuste)", formaPagamento: "BOLETO" });
      expect(Number(c.valor)).toBe(1300);
    }
    expect(depois.slice(5).map((c: any) => dia(c.dataVencimento))).toEqual(contas.slice(5).map((c: any) => dia(c.dataVencimento)));
    const ev = await prisma.contaReceberEvento.findMany({ where: { contaReceberId: depois[7].id, tipo: "EDITADA" } });
    expect(ev[0].detalhe).toMatch(new RegExp(`Alterada junto com a ${contas[2].numero} \\(esta e as próximas em aberto\\): descrição, valor, forma de pagamento`));
    expect(await prisma.contaReceberRecorrencia.findUnique({ where: { id: regra } })).toMatchObject({ descricao: "Manutenção preventiva (reajuste)", formaPagamento: "BOLETO" });
  });

  it("cancelar esta e as próximas em aberto: as seguintes em aberto cancelam com o mesmo motivo; as anteriores ficam", async () => {
    const contas = await ocorrencias(regra);
    const r = await chamar("item", "PUT", { status: "CANCELADO", motivoCancelamento: "Contrato encerrado pelo cliente", alcance: "proximas" }, contas[9].id);
    expect(r.status).toBe(200);
    expect(r.json.proximas).toBe(2);
    const depois = await ocorrencias(regra);
    expect(depois.slice(9).map((c: any) => [c.status, c.motivoCancelamento])).toEqual([
      ["CANCELADO", "Contrato encerrado pelo cliente"], ["CANCELADO", "Contrato encerrado pelo cliente"], ["CANCELADO", "Contrato encerrado pelo cliente"],
    ]);
    expect(depois[8].status).toBe("A_RECEBER");
    expect(depois[3].status).toBe("RECEBIDO");
  });

  it("a ocorrência de outra empresa não aparece", async () => {
    logar("e2");
    const contas = await ocorrencias(regra);
    const r = await chamar("item", "PUT", { descricao: "Invasão", alcance: "proximas" }, contas[5].id);
    expect(r.status).toBe(404);
    logar();
    expect((await prisma.contaReceber.findUnique({ where: { id: contas[5].id } })).descricao).toBe("Manutenção preventiva (reajuste)");
  });
});
