/**
 * Decisões D-22 e D-23 (22/12) — rotas reais, Prisma real, PostgreSQL real; relógio parado em 01/12/2026, 12:00 de
 * Brasília. Dados fictícios.
 *  - D-22: a contagem das OS futuras não iniciadas (a caixa ao entregar ou cancelar a obra) e o cancelamento com o motivo;
 *  - D-23: trocar a equipe da etapa com a caixa marcada aplica às OS futuras não iniciadas dela; a OS iniciada e a escolhida
 *    à mão ficam; sem a caixa ou sem OS › Editar, nada muda.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/decisoes-obra-d22-d23-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_obra_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-01T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  projetos: "projetos", situacao: "projetos/[id]/situacao", etapas: "projetos/[id]/etapas", etapa: "projetos/[id]/etapas/[etapaId]",
  executor: "projetos/[id]/etapas/[etapaId]/executor", gerar: "projetos/[id]/os/gerar", cancelar: "projetos/[id]/os/cancelar",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; etapaId?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

const ETAPA = { nome: "Instalação dos aparelhos", descricao: null, peso: 60, dataInicio: "2026-12-01", dataFim: "2026-12-08", tecnicoId: null, equipeId: "eqNorte", tipoOsId: "toInst", quantidadePrevista: null, unidadeQuantidade: null, frequenciaOs: "DIARIA", valor: null, avancoManual: null, avancoManualMotivo: null };

describe.skipIf(!URL_PG)("Decisões D-22 e D-23 (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  let etapa: string;
  type Ativ = { os: string; status: string; tecnicoId: string | null; equipeId: string | null; outros: string[] };
  const atividades = async (): Promise<Ativ[]> => (await prisma.atividadeOs.findMany({
    where: { ordemServico: { projetoVinculo: { is: { projetoId: obra } } } }, orderBy: { dataAgendada: "asc" },
    select: { ordemServicoId: true, status: true, tecnicoId: true, equipeId: true, ordemServico: { select: { status: true } }, tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { tecnicoId: "asc" } } },
  })).map((a: any) => ({ os: a.ordemServicoId, status: a.ordemServico.status, tecnicoId: a.tecnicoId, equipeId: a.equipeId, outros: a.tecnicosEquipe.map((t: any) => t.tecnicoId) }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Torre A" } });
    await prisma.tipoOs.create({ data: { id: "toInst", empresaId: "e1", nome: "Instalação", exigeEquipamento: false } });
    const tec = (id: string, nome: string) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", competencias: { connect: [{ id: "toInst" }] } } });
    await tec("tLia", "Lia Souza (fictícia)"); await tec("tBeto", "Beto Lima (fictício)"); await tec("tRita", "Rita Campos (fictícia)"); await tec("tCaio", "Caio Reis (fictício)");
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte", liderId: "tLia", membros: { connect: [{ id: "tLia" }, { id: "tBeto" }] } } });
    await prisma.equipe.create({ data: { id: "eqSul", empresaId: "e1", nome: "Sul", liderId: "tRita", membros: { connect: [{ id: "tRita" }, { id: "tCaio" }] } } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    obra = (await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-12-01", dataFim: "2027-03-30", valorFechado: 480000 } })).json.id;
    etapa = (await chamar("etapas", "POST", { id: obra, corpo: ETAPA })).json.id;
    const g = await chamar("gerar", "POST", { id: obra, corpo: { etapas: [{ id: etapa, frequenciaOs: "DIARIA", tipoOsId: "toInst", equipeId: "eqNorte", tecnicoId: null }], incluiSabado: false, incluiDomingo: false, confirmar: true } });
    expect(g.json.criadas).toHaveLength(6); // 01 a 04 e 07 e 08/12
  });

  it("D-23: trocar a equipe da etapa com a caixa marcada aplica às OS futuras não iniciadas; a iniciada e a escolhida à mão ficam", async () => {
    const antes = await atividades();
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: antes[0].os }, data: { status: "EM_ANDAMENTO" } });
    await prisma.ordemServico.update({ where: { id: antes[0].os }, data: { status: "EM_ANDAMENTO" } });
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: antes[1].os }, data: { tecnicoId: "tCaio", equipeId: null } });
    const conta = await chamar("executor", "GET", { id: obra, etapaId: etapa, query: "equipeId=eqSul" });
    expect(conta.json).toEqual({ n: 4 });
    const r = await chamar("etapa", "PUT", { id: obra, etapaId: etapa, corpo: { ...ETAPA, equipeId: "eqSul", aplicarNasFuturas: true } });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toEqual({ mudou: true, osExecutor: " Novo executor em 4 OS futuras." });
    const depois = await atividades();
    expect(depois.map((a) => [a.tecnicoId, a.equipeId, a.outros])).toEqual([
      // a OS passada à mão para o Caio fica como estava (com quem já ia junto)
      ["tLia", "eqNorte", ["tBeto"]], ["tCaio", null, ["tBeto"]],
      ...Array.from({ length: 4 }, () => ["tRita", "eqSul", ["tCaio"]]),
    ]);
    expect(await prisma.osHistorico.count({ where: { acao: "Executor trocado pela obra" } })).toBe(4);
    expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, detalhes: { contains: "novo executor" } }, orderBy: { criadoEm: "desc" } })).detalhes).toBe("Instalação dos aparelhos: novo executor em 4 OS futuras");
    // Desfaz: volta para a Norte com a caixa — as 4 voltam
    const volta = await chamar("etapa", "PUT", { id: obra, etapaId: etapa, corpo: { ...ETAPA, aplicarNasFuturas: true } });
    expect(volta.json.osExecutor).toBe(" Novo executor em 4 OS futuras.");
    expect((await atividades()).slice(2).every((a) => a.equipeId === "eqNorte" && a.tecnicoId === "tLia")).toBe(true);
  });

  it("o veículo da equipe entra na OS gerada pela obra e acompanha a troca da etapa", async () => {
    await prisma.veiculo.createMany({ data: [{ id: "vNorte", empresaId: "e1", placa: "NOR1A11", modelo: "Strada", equipeId: "eqNorte" }, { id: "vSul", empresaId: "e1", placa: "SUL1A11", modelo: "Strada", equipeId: "eqSul" }] });
    await prisma.projetoOs.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    const g = await chamar("gerar", "POST", { id: obra, corpo: { etapas: [{ id: etapa, frequenciaOs: "DIARIA", tipoOsId: "toInst", equipeId: "eqNorte", tecnicoId: null }], incluiSabado: false, incluiDomingo: false, confirmar: true } });
    expect(g.json.criadas, JSON.stringify(g.json)).toHaveLength(6);
    const doVeiculo = (veiculoId: string) => prisma.atividadeOs.count({ where: { veiculoId } });
    expect(await doVeiculo("vNorte")).toBe(6);
    await chamar("etapa", "PUT", { id: obra, etapaId: etapa, corpo: { ...ETAPA, equipeId: "eqSul", aplicarNasFuturas: true } });
    expect(await doVeiculo("vSul")).toBe(6);
    expect((await prisma.osHistorico.findFirst({ where: { acao: "Executor trocado pela obra" }, orderBy: { criadoEm: "desc" } })).detalhes).toMatch(/a equipe da etapa mudou\. Veículo: NOR1A11 → SUL1A11\.$/);
    await prisma.veiculo.deleteMany({});
  });

  it("D-23: sem a caixa, ou sem OS › Editar, a etapa muda e as OS ficam", async () => {
    const sem = await chamar("etapa", "PUT", { id: obra, etapaId: etapa, corpo: { ...ETAPA, equipeId: "eqSul" } });
    expect(sem.json).toEqual({ mudou: true });
    expect((await atividades()).every((a) => a.equipeId === "eqNorte")).toBe(true);
    so({ projetos: ["visualizar", "editar"], ordens: ["visualizar"] });
    expect((await chamar("executor", "GET", { id: obra, etapaId: etapa, query: "equipeId=eqNorte" })).status).toBe(403);
    const r = await chamar("etapa", "PUT", { id: obra, etapaId: etapa, corpo: { ...ETAPA, aplicarNasFuturas: true } });
    expect(r.json.osExecutor).toBeUndefined();
    expect((await atividades()).every((a) => a.equipeId === "eqNorte")).toBe(true);
  });

  it("D-22: a contagem das OS futuras não iniciadas e o cancelamento com o motivo da entrega ou do cancelamento", async () => {
    const antes = await atividades();
    await prisma.atividadeOs.updateMany({ where: { ordemServicoId: antes[0].os }, data: { status: "EM_ANDAMENTO" } });
    await prisma.ordemServico.update({ where: { id: antes[0].os }, data: { status: "EM_ANDAMENTO" } });
    expect((await chamar("cancelar", "GET", { id: obra })).json).toEqual({ n: 5 });
    expect((await chamar("situacao", "POST", { id: obra, corpo: { situacao: "CANCELADO", motivo: "Cliente desistiu" } })).status).toBe(200);
    const r = await chamar("cancelar", "POST", { id: obra, corpo: { confirmar: true, motivo: "Obra OBR-1 cancelada: Cliente desistiu", etapaId: null } });
    expect(r.json.feito.canceladas).toHaveLength(5);
    expect((await atividades()).map((a) => a.status)).toEqual(["EM_ANDAMENTO", ...Array(5).fill("CANCELADA")]);
    expect((await chamar("cancelar", "GET", { id: obra })).json).toEqual({ n: 0 });
    // Sem OS › Excluir, a contagem não vem (a tela não mostra a caixa)
    so({ projetos: ["visualizar", "editar"], ordens: ["visualizar", "editar"] });
    expect((await chamar("cancelar", "GET", { id: obra })).status).toBe(403);
  });
});
