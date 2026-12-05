/**
 * Correção do T3 (defeito de campo 05/12) com a rota de sincronização real e o Prisma real num PostgreSQL real
 * (schema descartável, dados FICTÍCIOS):
 *  - "Gravar a série no cadastro": só preenche o campo VAZIO, nunca troca; equipamento de outra empresa é recusado
 *    (mesmo com um vínculo forjado); fica no histórico da OS com quem gravou; reenvio não duplica; desligado o
 *    cadastro em campo, recusa;
 *  - o cadastro em campo usa a grafia de setor/ambiente que a unidade já tem; os duplicados antigos ficam como estão.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run --maxWorkers=1 tests/unit/leva-campo-t3-correcao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";

// Os textos da regra vêm do módulo do servidor — importado DEPOIS de apontar o banco para o schema do teste
let ACAO_SERIE_CAMPO = "", MSG_SERIE_DA_EXTERNA = "", MSG_SERIE_JA_PREENCHIDA = "";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_t3_correcao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "uT@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const gravarSerie = (equipamentoId: string, numeroSerie: string, id = randomUUID()) =>
  ({ id, tipo: "gravarSerie", atividadeId: "a1", em: new Date().toISOString(), equipamentoId, dados: { numeroSerie } });
const cadastro = (dados: Record<string, unknown>) => ({
  id: randomUUID(), tipo: "cadastrarEquipamento", atividadeId: "a1", em: new Date().toISOString(),
  dados: { id: randomUUID(), tipo: "AR_CONDICIONADO_SPLIT", ...dados },
});

describe.skipIf(!URL_PG)("correção T3: gravar a série e o setor existente (PostgreSQL real)", () => {
  let prisma: any;
  const serieDe = async (id: string) => (await prisma.equipamento.findUnique({ where: { id }, select: { numeroSerie: true } })).numeroSerie;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/sync/route");
    ({ ACAO_SERIE_CAMPO, MSG_SERIE_DA_EXTERNA, MSG_SERIE_JA_PREENCHIDA } = await import("@/lib/execucao/serie-campo"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appCadastrarEquipamento: true } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Da outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    const elgin = (id: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "ELGIN", modelo: "HEFI18B2FB", capacidade: "18000 BTU/h", ...extra });
    // Os duplicados antigos ("Bloco Administrativo" × "Bloco administrativo") ficam como estão
    await prisma.equipamento.create({ data: elgin("eqVazio", { localizacao: "Sala 1", setor: "Bloco Administrativo", criadoEm: new Date("2025-01-01") }) });
    await prisma.equipamento.create({ data: elgin("eqBranco", { localizacao: "Sala 2", setor: "Bloco administrativo", numeroSerie: "", criadoEm: new Date("2025-02-01") }) });
    await prisma.equipamento.createMany({ data: [
      elgin("eqCheio", { localizacao: "Recepção", numeroSerie: "ORIGINAL-1" }),
      elgin("eqExterna", { localizacao: "Sala 3", externaNumeroSerie: "EXT-777" }),
      elgin("eqDesligado", { localizacao: "Sala 4" }),
      { id: "eqE2", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "ELGIN", modelo: "HEFI18B2FB" },
    ] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    // eqE2: um vínculo FORJADO a uma atividade da e1 (o banco não impede): a gravação tem de recusar pela empresa
    await prisma.atividadeEquipamento.createMany({ data: ["eqVazio", "eqBranco", "eqCheio", "eqExterna", "eqDesligado", "eqE2"].map((equipamentoId) => ({ atividadeId: "a1", equipamentoId })) });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cadastro sem série: grava, e o histórico da OS diz quem gravou; o reenvio não duplica", async () => {
    comoTecnico();
    const op = gravarSerie("eqVazio", " 2206HEFI00123 ");
    const [r] = await sync([op]);
    expect(r).toMatchObject({ ok: true, status: 200, dados: { equipamentoId: "eqVazio", numeroSerie: "2206HEFI00123", gravada: true } });
    expect(await serieDe("eqVazio")).toBe("2206HEFI00123");
    const hist = await prisma.osHistorico.findMany({ where: { ordemServicoId: "osA", acao: ACAO_SERIE_CAMPO } });
    expect(hist).toHaveLength(1);
    expect(hist[0]).toMatchObject({ usuarioId: "uT" });
    expect(hist[0].detalhes).toContain("2206HEFI00123");
    // o aparelho perdeu a resposta e reenviou a mesma operação
    const [de_novo] = await sync([op]);
    expect(de_novo).toMatchObject({ ok: true, repetida: true });
    // outra operação com a mesma série (a mesma regra de comparação): nada muda, não é erro
    const [igual] = await sync([gravarSerie("eqVazio", "2206-hefi-00123")]);
    expect(igual).toMatchObject({ ok: true, dados: { gravada: false } });
    expect(await serieDe("eqVazio")).toBe("2206HEFI00123");
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: ACAO_SERIE_CAMPO } })).toBe(1);
  });

  it("campo em branco (texto vazio) conta como vazio", async () => {
    comoTecnico();
    const [r] = await sync([gravarSerie("eqBranco", "2206HEFI00456")]);
    expect(r).toMatchObject({ ok: true, dados: { gravada: true } });
    expect(await serieDe("eqBranco")).toBe("2206HEFI00456");
  });

  it("campo já preenchido (pelo escritório, entre a leitura e a sincronização): recusa e NÃO troca", async () => {
    comoTecnico();
    const [r] = await sync([gravarSerie("eqCheio", "2206HEFI00789")]);
    expect(r).toMatchObject({ ok: false, status: 409, erro: MSG_SERIE_JA_PREENCHIDA });
    expect(await serieDe("eqCheio")).toBe("ORIGINAL-1");
  });

  it("a série da unidade externa do mesmo cadastro não vai para o equipamento", async () => {
    comoTecnico();
    const [r] = await sync([gravarSerie("eqExterna", "ext 777")]);
    expect(r).toMatchObject({ ok: false, status: 409, erro: MSG_SERIE_DA_EXTERNA });
    expect(await serieDe("eqExterna")).toBeNull();
  });

  it("equipamento de OUTRA empresa: recusado (mesmo com o vínculo forjado) e intacto; sem vínculo, nem chega lá", async () => {
    comoTecnico();
    const [r] = await sync([gravarSerie("eqE2", "2206HEFI00999")]);
    expect(r).toMatchObject({ ok: false, status: 404 });
    expect(await serieDe("eqE2")).toBeNull();
    await prisma.atividadeEquipamento.deleteMany({ where: { equipamentoId: "eqE2" } });
    const [semVinculo] = await sync([gravarSerie("eqE2", "2206HEFI00999")]);
    expect(semVinculo).toMatchObject({ ok: false, status: 404 });
    expect(await serieDe("eqE2")).toBeNull();
    expect(await prisma.osHistorico.count({ where: { acao: ACAO_SERIE_CAMPO, detalhes: { contains: "00999" } } })).toBe(0);
  });

  it("cadastro em campo desligado na empresa: recusa (a mesma regra do cadastro em campo)", async () => {
    comoTecnico();
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: false } });
    try {
      const [r] = await sync([gravarSerie("eqDesligado", "2206HEFI00321")]);
      expect(r).toMatchObject({ ok: false, status: 403 });
      expect(await serieDe("eqDesligado")).toBeNull();
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: true } });
    }
  });

  it("cadastro em campo: setor e ambiente iguais aos da unidade (maiúscula, acento, espaço) usam a grafia que já existe", async () => {
    comoTecnico();
    const c1 = cadastro({ marca: "Elgin", setor: "  BLOCO   administrativo ", ambiente: "recepcao" });
    const c2 = cadastro({ marca: "Elgin", setor: "Bloco C", ambiente: "Sala 30" });
    const rs = await sync([c1, c2]);
    expect(rs.map((r) => r.ok)).toEqual([true, true]);
    const salvo = async (op: any) => prisma.equipamento.findUnique({ where: { id: op.dados.id }, select: { setor: true, localizacao: true } });
    // a grafia mais antiga entre as iguais ("Bloco Administrativo", de 2025-01) e o ambiente com acento
    expect(await salvo(c1)).toEqual({ setor: "Bloco Administrativo", localizacao: "Recepção" });
    expect(await salvo(c2)).toEqual({ setor: "Bloco C", localizacao: "Sala 30" });
    // os duplicados antigos não foram mexidos
    expect((await prisma.equipamento.findUnique({ where: { id: "eqBranco" }, select: { setor: true } })).setor).toBe("Bloco administrativo");
  });
});
