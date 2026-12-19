/**
 * Retorno programado (PR 2 de 4): o campo opcional "Próxima manutenção" ao concluir a atividade, pela rota real do
 * escritório com PostgreSQL real.
 *  - a tela só pergunta na última atividade em aberto, com o módulo ligado, Retorno programado › gerenciar, cliente sem
 *    contrato ativo e OS sem retorno combinado;
 *  - o retorno nasce da OS: local, equipamentos atendidos (de todas as atividades), serviço da atividade e valor da OS;
 *  - escolha inválida, data passada, sem permissão, módulo desligado, cliente com contrato ou retorno já combinado:
 *    recusa ANTES de concluir (a atividade continua em aberto);
 *  - concluir sem o campo segue como sempre.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/retorno-ao-concluir-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import {
  MSG_CLIENTE_COM_CONTRATO, MSG_DATA_PASSADA, MSG_RETORNO_JA_COMBINADO, MSG_SO_AO_CONCLUIR, dataDoRetorno,
} from "@/lib/retornos/regras";
import { hojeISO } from "@/lib/pmoc";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_retorno_concluir_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "a@x.test", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const semGerenciar = () => {
  const p = permissoesTotais() as any;
  p.retornos = { ...p.retornos, gerenciar: false };
  return p as Permissoes;
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Retorno programado: Próxima manutenção ao concluir a atividade (PostgreSQL real)", () => {
  let prisma: any;
  let atividade: typeof import("@/app/api/ordens/[id]/atividades/[atividadeId]/route");
  let oferta: typeof import("@/app/api/ordens/[id]/atividades/[atividadeId]/proxima-manutencao/route");
  let reabrir: typeof import("@/app/api/ordens/[id]/reabrir/route");
  const hoje = hojeISO();

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    atividade = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/route");
    oferta = await import("@/app/api/ordens/[id]/atividades/[atividadeId]/proxima-manutencao/route");
    reabrir = await import("@/app/api/ordens/[id]/reabrir/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "ana@exemplo.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "beto@exemplo.com", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Marina Souza (fictícia)", cpfCnpj: "000.000.001-00" },
      { id: "c2", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "00.000.000/0002-00" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Casa" },
      { id: "unC2", empresaId: "e1", clienteId: "c2", nome: "Torre A" },
    ] });
    const eq = (id: string, nome: string, unidadeId: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome });
    await prisma.equipamento.createMany({ data: [
      eq("eqSala", "Split sala", "un1"), eq("eqQuarto", "Split quarto 1", "un1"), eq("eqVaranda", "Split varanda", "un1"), eq("eqTorre", "Split portaria", "unC2"),
    ] });
    await prisma.tipoOs.create({ data: { id: "tPrev", empresaId: "e1", nome: "Manutenção preventiva" } });

    // OS da Casa: duas atividades em andamento; a1 atendeu sala e quarto, a2 atendeu a sala de novo; a varanda não foi atendida
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status: "EM_ANDAMENTO" } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: "os1", descricao: "Limpeza", quantidade: 2, valorUnitario: 150, valorTotal: 300 } });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Limpeza dos splits", tipoOsId: "tPrev", status: "EM_ANDAMENTO", iniciadaEm: new Date() },
      { id: "a2", empresaId: "e1", ordemServicoId: "os1", titulo: "Conferência", status: "EM_ANDAMENTO", iniciadaEm: new Date() },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "a1", equipamentoId: "eqSala", feito: true, feitoEm: new Date() },
      { atividadeId: "a1", equipamentoId: "eqQuarto", feito: true, feitoEm: new Date() },
      { atividadeId: "a1", equipamentoId: "eqVaranda", feito: false },
      { atividadeId: "a2", equipamentoId: "eqSala", feito: true, feitoEm: new Date() },
    ] });

    // Cliente com contrato ativo: a manutenção segue o contrato
    await prisma.contrato.create({ data: { id: "k1", empresaId: "e1", clienteId: "c2", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: new Date("2026-01-01"), dataFim: new Date("2028-12-31") } });
    await prisma.ordemServico.create({ data: { id: "os2", empresaId: "e1", numero: "OS-2", clienteId: "c2", unidadeId: "unC2", criadoPorId: "uA", descricao: "Chamado", status: "EM_ANDAMENTO" } });
    await prisma.atividadeOs.create({ data: { id: "b1", empresaId: "e1", ordemServicoId: "os2", titulo: "Atendimento", tipoOsId: "tPrev", status: "EM_ANDAMENTO", iniciadaEm: new Date() } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "b1", equipamentoId: "eqTorre", feito: true, feitoEm: new Date() } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ctx = (id: string, atividadeId: string) => ({ params: Promise.resolve({ id, atividadeId }) });
  const perguntar = async (os: string, a: string) => {
    const r = await oferta.GET(new Request(`http://localhost/api/ordens/${os}/atividades/${a}/proxima-manutencao`), ctx(os, a));
    return { status: r.status, json: await r.json() };
  };
  const mudar = async (os: string, a: string, corpo: unknown) => {
    const r = await atividade.PUT(new NextRequest(`http://localhost/api/ordens/${os}/atividades/${a}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    }), ctx(os, a));
    return { status: r.status, json: await r.json() };
  };
  const statusDe = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { status: true } })).status;
  const retornosDaOs = (os: string) => prisma.retornoProgramado.count({ where: { osOrigemId: os } });

  it("com outra atividade em aberto, não pergunta; concluir sem o campo segue como sempre", async () => {
    logar();
    expect((await perguntar("os1", "a1")).json).toEqual({ oferta: null });
    const r = await mudar("os1", "a2", { status: "CONCLUIDA" });
    expect(r.status).toBe(200);
    expect(r.json.status).toBe("CONCLUIDA");
    expect(r.json.retornoProgramado).toBeUndefined();
    expect(await retornosDaOs("os1")).toBe(0);
  });

  it("na última em aberto, pergunta com o serviço, os equipamentos atendidos da OS e os dias de aviso", async () => {
    logar();
    expect((await perguntar("os1", "a1")).json).toEqual({
      oferta: { servico: "Manutenção preventiva", equipamentos: ["Split quarto 1", "Split sala"], avisoDias: 30 },
    });
    await prisma.configuracao.create({ data: { empresaId: "e1", retornoAvisoDias: 15 } });
    expect((await perguntar("os1", "a1")).json.oferta.avisoDias).toBe(15);
  });

  it("recusa escolha inválida, data passada e o campo fora da conclusão, sem concluir", async () => {
    logar();
    expect((await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { meses: 13 } })).status).toBe(400);
    expect((await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { dataPrevista: "2027-02-30" } })).status).toBe(400);
    expect((await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { meses: 6, extra: 1 } })).status).toBe(400);
    expect(await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { dataPrevista: "2020-01-01" } }))
      .toMatchObject({ status: 400, json: { erro: MSG_DATA_PASSADA } });
    expect(await mudar("os1", "a1", { status: "EM_ANDAMENTO", proximaManutencao: { meses: 6 } }))
      .toMatchObject({ status: 400, json: { erro: MSG_SO_AO_CONCLUIR } });
    expect(await statusDe("a1")).toBe("EM_ANDAMENTO");
    expect(await retornosDaOs("os1")).toBe(0);
  });

  it("sem Retorno programado › gerenciar: não pergunta e recusa o campo (403) sem concluir", async () => {
    logar("e1", semGerenciar());
    expect((await perguntar("os1", "a1")).json).toEqual({ oferta: null });
    expect((await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { meses: 12 } })).status).toBe(403);
    expect(await statusDe("a1")).toBe("EM_ANDAMENTO");
  });

  it("módulo desligado: não pergunta e recusa o campo (403) sem concluir", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "retornos", ativo: false } });
    esquecerModulos("e1");
    logar();
    expect((await perguntar("os1", "a1")).json).toEqual({ oferta: null });
    expect((await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { meses: 12 } })).status).toBe(403);
    expect(await statusDe("a1")).toBe("EM_ANDAMENTO");
    await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "retornos" } });
    esquecerModulos("e1");
  });

  it("outra empresa não vê a pergunta nem conclui", async () => {
    logar("e2");
    expect((await perguntar("os1", "a1")).json).toEqual({ oferta: null });
    expect((await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { meses: 12 } })).status).toBe(404);
  });

  it("conclui e combina: local da OS, equipamentos atendidos, serviço da atividade, valor da OS e data em 12 meses", async () => {
    logar();
    const r = await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { meses: 12 } });
    expect(r.status).toBe(200);
    expect(r.json.status).toBe("CONCLUIDA");
    const data = dataDoRetorno(hoje, 12);
    expect(r.json.retornoProgramado).toEqual({ dataPrevista: data });
    const ret = await prisma.retornoProgramado.findFirst({ where: { osOrigemId: "os1" }, include: { equipamentos: true } });
    expect(ret).toMatchObject({ clienteId: "c1", unidadeId: "un1", tipoOsId: "tPrev", situacao: "PREVISTO", criadoPorNome: "Ana", osGeradaId: null });
    expect(ret.dataPrevista.toISOString().slice(0, 10)).toBe(data);
    expect(Number(ret.valorEstimado)).toBe(300);
    expect(ret.equipamentos.map((e: any) => e.equipamentoId).sort()).toEqual(["eqQuarto", "eqSala"]);
  });

  it("um retorno por OS: depois de combinado não pergunta, e reabrir e concluir de novo com o campo é recusado", async () => {
    logar();
    // REABRIR OS (19/12): pelo "Reabrir" (com motivo); a edição não tira mais de Concluída
    expect((await mudar("os1", "a1", { status: "EM_ANDAMENTO" })).status).toBe(409);
    const r = await reabrir.POST(new NextRequest("http://localhost/api/ordens/os1/reabrir", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo: "Concluída por engano no app", atividadeId: "a1" }),
    }), { params: Promise.resolve({ id: "os1" }) });
    expect(r.status).toBe(200);
    expect((await perguntar("os1", "a1")).json).toEqual({ oferta: null });
    expect(await mudar("os1", "a1", { status: "CONCLUIDA", proximaManutencao: { dataPrevista: dataDoRetorno(hoje, 6) } }))
      .toMatchObject({ status: 409, json: { erro: MSG_RETORNO_JA_COMBINADO } });
    expect(await statusDe("a1")).toBe("EM_ANDAMENTO");
    expect(await retornosDaOs("os1")).toBe(1);
    // Sem o campo, conclui normalmente
    expect((await mudar("os1", "a1", { status: "CONCLUIDA" })).status).toBe(200);
  });

  it("cliente com contrato ativo: não pergunta e recusa o campo (409) sem concluir", async () => {
    logar();
    expect((await perguntar("os2", "b1")).json).toEqual({ oferta: null });
    expect(await mudar("os2", "b1", { status: "CONCLUIDA", proximaManutencao: { meses: 6 } }))
      .toMatchObject({ status: 409, json: { erro: MSG_CLIENTE_COM_CONTRATO } });
    expect(await statusDe("b1")).toBe("EM_ANDAMENTO");
    expect(await prisma.retornoProgramado.count({ where: { clienteId: "c2" } })).toBe(0);
  });
});
