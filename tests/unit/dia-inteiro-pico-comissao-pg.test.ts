/**
 * UM DIA INTEIRO (23/12), no PostgreSQL real: a equipe abre o app ao mesmo tempo. Cada OS aberta refaz a comissão dela;
 * com a trava da empresa inteira e outra conexão pedida no meio da conta, o servidor parava 10 s e a OS vinha com erro.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/dia-inteiro-pico-comissao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pico_comissao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 120_000 });
const N = 12;
const nomes = Array.from({ length: N }, (_, i) => String(i + 1).padStart(2, "0"));

describe.skipIf(!URL_PG)("o pico da manhã (PostgreSQL real, 4 conexões)", () => {
  let prisma: any;
  let exe: typeof import("@/lib/comissoes/executor-server");
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4&pool_timeout=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    exe = await import("@/lib/comissoes/executor-server");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "11222333000181", email: "e1@ficticio.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: nomes.map((k) => ({ id: `u${k}`, empresaId: "e1", nome: `Técnico ${k}`, email: `t${k}@ficticio.test`, senha: "x", role: "TECNICO" })) });
    await prisma.tecnico.createMany({ data: nomes.map((k) => ({ id: `t${k}`, empresaId: "e1", nome: `Técnico ${k}`, cpf: k, telefone: "1", email: `t${k}@ficticio.test` })) });
    await prisma.comissaoRegra.createMany({ data: nomes.map((k) => ({ empresaId: "e1", quemTipo: "PESSOA", usuarioId: `u${k}`, papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "FIXO_ITEM", valor: 15, divisao: "IGUAL" })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    for (const k of nomes) {
      await prisma.equipamento.create({ data: { id: `eq${k}`, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", nome: `Split ${k}`, marca: "LG", modelo: "X", localizacao: `Sala ${k}`, capacidade: "9000" } });
      await prisma.ordemServico.create({ data: { id: `os${k}`, empresaId: "e1", numero: `OS-${k}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "u01", descricao: "Preventiva" } });
      await prisma.osItemOrcamento.create({ data: { ordemServicoId: `os${k}`, descricao: "Preventiva", quantidade: 1, valorUnitario: 180, valorTotal: 180, tipo: "SERVICO", ordem: 0 } });
      await prisma.atividadeOs.create({ data: { id: `a${k}`, empresaId: "e1", ordemServicoId: `os${k}`, titulo: "Preventiva", tecnicoId: `t${k}`, status: "EM_ANDAMENTO" } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `a${k}`, equipamentoId: `eq${k}`, feito: true, feitoEm: new Date() } });
    }
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("12 OS abertas juntas, duas vezes cada: nenhuma falha e uma comissão por OS, sem dobra", async () => {
    const r = await Promise.allSettled([...nomes, ...nomes].map((k) => exe.sincronizarExecutor("e1", { osIds: [`os${k}`] })));
    expect(r.filter((x) => x.status === "rejected").map((x) => String((x as PromiseRejectedResult).reason?.code))).toEqual([]);
    const c = await prisma.comissao.findMany({ where: { empresaId: "e1" }, select: { ordemServicoId: true, valor: true }, orderBy: { ordemServicoId: "asc" } });
    expect(c.map((x: any) => [x.ordemServicoId, Number(x.valor)])).toEqual(nomes.map((k) => [`os${k}`, 15]));
  });

  it("a conta da empresa inteira espera a de uma OS em curso (e não soma em dobro)", async () => {
    await Promise.all([exe.sincronizarExecutor("e1"), ...nomes.slice(0, 4).map((k) => exe.sincronizarExecutor("e1", { osIds: [`os${k}`] })), exe.sincronizarExecutor("e1")]);
    expect(await prisma.comissao.count({ where: { empresaId: "e1" } })).toBe(N);
  });
});
