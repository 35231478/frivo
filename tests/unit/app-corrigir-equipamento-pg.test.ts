/**
 * A24 (segunda rodada, item 11): corrigir os dados do equipamento pela ficha do app — rotas reais com o Prisma real
 * num PostgreSQL real (schema descartável via `prisma db push`). O servidor é o do #461
 * (lib/equipamento/alteracoes-campo-server › corrigirEquipamentoEmCampo); aqui se confere o que a folha manda e o que
 * a ficha recebe:
 *  - o retrato leva o modo da empresa (padrão de fábrica: CONFERENCIA) e, sem o cadastro em campo, os tipos;
 *  - a operação que a folha monta (Tipo = tipoEquipamentoId, Sala = localizacao, Capacidade em texto) é aceita;
 *  - com conferência: vale na hora no cadastro; só sugere: o cadastro não muda e a ficha diz "sugestão pendente"
 *    (equipamento_alteracoes_campo com aplicada = false e situacao = PENDENTE), até o escritório aplicar ou descartar;
 *  - a regra do #461: o servidor decide pelo modo de AGORA e compara com o cadastro de AGORA;
 *  - desligado: 403 e o retrato diz null; multiempresa e escopo recusados.
 * Dados fictícios.
 *   PG_TESTE_URL=postgresql://postgres@localhost:5433/postgres npx vitest run tests/unit/app-corrigir-equipamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { montarCorrecao, valoresDoEquipamento } from "@/lib/tecnico/corrigir-equipamento";
import type { EquipamentoInfo } from "@/lib/tecnico/offline/tipos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_corrigir_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoEscritorio = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "uA") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const comoTecnico = (tecnicoId = "t1", id = "uT") => {
  sessao.atual = { user: { id, name: "Técnico", email: `${id}@x.test`, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const corrigir = (dados: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ id: randomUUID(), tipo: "corrigirEquipamento", atividadeId: "a1", equipamentoId: "eqA", em: new Date().toISOString(), dados, ...extra });
const retrato = async (atividadeId = "a1") => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId })).json;
const decidir = (id: string, acao: string) => chamar("equipamentos/alteracoes-campo/[id]", "POST", { id }, { acao });

describe.skipIf(!URL_PG)("A24: corrigir o equipamento pela ficha (PostgreSQL real)", () => {
  let prisma: any;
  const modo = (m: string, empresaId = "e1") => prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, appCorrigirEquipamento: m }, update: { appCorrigirEquipamento: m } });
  const equip = (id: string) => prisma.equipamento.findUnique({ where: { id }, select: { tipo: true, tipoEquipamentoId: true, localizacao: true, setor: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, unidadeId: true } });
  const restaurar = async () => {
    await prisma.equipamento.update({ where: { id: "eqA" }, data: { tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", localizacao: "Sala 1", setor: null, marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", numeroSerie: "SER-A" } });
    await prisma.equipamentoAlteracaoCampo.deleteMany({ where: { equipamentoId: "eqA" } });
  };
  /** O equipamento como o retrato o leva ao aparelho (o que a folha usa para montar a operação) */
  const naTela = async (): Promise<EquipamentoInfo> => (await retrato()).execucao.equipamentos.find((q: any) => q.equipamento.id === "eqA").equipamento;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "configuracoes", "equipamentos/alteracoes-campo/[id]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Fictícia", cnpj: "11.111.111/0001-11", email: "e1@x.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "22.222.222/0001-22", email: "e2@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "ana@x.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Técnico Um", email: "t1@x.test", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Técnico Dois", email: "t2@x.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Bia Outra", email: "bia@x.test", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Técnico Um", cpf: "1", telefone: "1", email: "t1@x.test" },
      { id: "t2", empresaId: "e1", nome: "Técnico Dois", cpf: "2", telefone: "2", email: "t2@x.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" },
      { id: "teCas", empresaId: "e1", nome: "Cassete", chaveEnum: "CASSETE" },
      { id: "tePiso", empresaId: "e1", nome: "Piso-Teto", chaveEnum: "PISO_TETO" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca Fria", modelo: "MF-12", capacidade: "12000 BTU/h", numeroSerie: "SER-A", localizacao: "Sala 1" },
      // o MESMO modelo cadastrado como Cassete na empresa (o que a empresa sabe, A16)
      { id: "eqM1", empresaId: "e1", unidadeId: "un1", tipo: "CASSETE", tipoEquipamentoId: "teCas", marca: "Marca Fria", modelo: "MF 12", localizacao: "Sala dos fundos", setor: "Térreo" },
      // da empresa, mas fora da atividade do técnico
      { id: "eqFora", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "X", modelo: "Y-100" },
      // da OUTRA empresa (vinculado à força à atividade: nunca vale)
      { id: "eqE2", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12" },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", status: "EM_ANDAMENTO" },
      { id: "a2", empresaId: "e1", ordemServicoId: "osA", titulo: "Outra visita", tecnicoId: "t2", status: "EM_ANDAMENTO" },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "a1", equipamentoId: "eqA" }, { atividadeId: "a1", equipamentoId: "eqE2" }, { atividadeId: "a2", equipamentoId: "eqA" },
    ] });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("padrão de fábrica (empresa sem configuração): CONFERENCIA no retrato; sem o cadastro em campo, os tipos vêm na correção", async () => {
    comoTecnico();
    const r = await retrato();
    expect(r.correcao).toEqual({ modo: "CONFERENCIA" }); // com o cadastro em campo, os tipos já vão nele (não duas vezes)
    expect(r.fichas.eqA.sugestoesPendentes).toBe(0);
    expect(r.fichas.eqA).not.toHaveProperty("fotos");
    await prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", appCadastrarEquipamento: false }, update: { appCadastrarEquipamento: false } });
    const sem = await retrato();
    expect(sem.cadastro).toBeNull();
    expect(sem.correcao.modo).toBe("CONFERENCIA");
    expect(sem.correcao.tipos.map((t: any) => t.tipoEquipamentoId)).toEqual(expect.arrayContaining(["te1", "teCas", "tePiso"]));
    expect(sem.correcao.sugestaoTipo.modelos.length).toBeGreaterThan(0);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: true } });
  });

  it("o modo pela rota geral de configurações, com os nomes do #461: SUGERE vale, SUGERIR dá 400", async () => {
    comoEscritorio();
    expect((await chamar("configuracoes", "PUT", {}, { appCorrigirEquipamento: "SUGERIR" })).status).toBe(400);
    expect((await chamar("configuracoes", "PUT", {}, { appCorrigirEquipamento: "SUGERE" })).status).toBe(200);
    comoTecnico();
    expect((await retrato()).correcao.modo).toBe("SUGERE");
    await modo("CONFERENCIA");
  });

  it("com conferência: a operação que a folha monta (tipo, sala, capacidade em texto) vale na hora; a ficha não diz 'sugestão'", async () => {
    await restaurar();
    await modo("CONFERENCIA");
    comoTecnico();
    const e = await naTela();
    const dados = montarCorrecao(valoresDoEquipamento(e), { tipoEquipamentoId: "tePiso", localizacao: "Sala 2", capacidade: "18000 BTU/h", marca: "MARCA FRIA" });
    expect(dados).toEqual({ campos: { tipoEquipamentoId: "tePiso", localizacao: "Sala 2", capacidade: "18000 BTU/h" } });
    const [res] = await sync([corrigir(dados!)]);
    expect(res).toMatchObject({ ok: true, dados: { modo: "CONFERENCIA", aplicada: true } });
    expect(await equip("eqA")).toMatchObject({ tipo: "PISO_TETO", tipoEquipamentoId: "tePiso", localizacao: "Sala 2", capacidade: "18000 BTU/h", marca: "Marca Fria" });
    const linhas = await prisma.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId: "eqA" }, orderBy: { campo: "asc" } });
    expect(linhas.map((l: any) => [l.campo, l.valorAntes, l.valorDepois, l.aplicada, l.situacao])).toEqual([
      ["capacidade", "12000 BTU/h", "18000 BTU/h", true, "PENDENTE"],
      ["localizacao", "Sala 1", "Sala 2", true, "PENDENTE"],
      ["tipoEquipamentoId", "te1", "tePiso", true, "PENDENTE"],
    ]);
    // a conferir no escritório, mas já gravado: não é "sugestão pendente" na ficha
    expect((await retrato()).fichas.eqA.sugestoesPendentes).toBe(0);
  });

  it("só sugere: o cadastro não muda; a ficha diz 'sugestão pendente' até o escritório aplicar ou descartar", async () => {
    await restaurar();
    await modo("SUGERE");
    comoTecnico();
    const [res] = await sync([corrigir({ campos: { localizacao: "Sala 2", numeroSerie: "SER-B" } })]);
    expect(res).toMatchObject({ ok: true, dados: { modo: "SUGERE", aplicada: false } });
    expect(await equip("eqA")).toMatchObject({ localizacao: "Sala 1", numeroSerie: "SER-A" });
    expect((await retrato()).fichas.eqA.sugestoesPendentes).toBe(2);
    const [sala, serie] = await prisma.equipamentoAlteracaoCampo.findMany({ where: { equipamentoId: "eqA" }, orderBy: { campo: "asc" } });
    comoEscritorio();
    expect((await decidir(sala.id, "aplicar")).status).toBe(200);
    expect((await decidir(serie.id, "descartar")).status).toBe(200);
    expect(await equip("eqA")).toMatchObject({ localizacao: "Sala 2", numeroSerie: "SER-A" });
    comoTecnico();
    expect((await retrato()).fichas.eqA.sugestoesPendentes).toBe(0);
  });

  it("a regra do #461: o modo de AGORA (o aparelho mostrou conferência, a empresa passou a só sugerir) e o cadastro de AGORA", async () => {
    await restaurar();
    await modo("SUGERE");
    comoTecnico();
    // a operação não leva o modo do aparelho: o servidor usa o da empresa agora
    expect((await sync([corrigir({ modo: "CONFERENCIA", campos: { setor: "Térreo" } })]))[0].ok).toBe(false);
    const [res] = await sync([corrigir({ campos: { setor: "Térreo" } })]);
    expect(res.dados).toMatchObject({ modo: "SUGERE", aplicada: false });
    expect((await equip("eqA")).setor).toBeNull();
    // o escritório mudou a marca depois do que o técnico via: a correção compara com o cadastro de agora e grava
    await modo("CONFERENCIA");
    await prisma.equipamento.update({ where: { id: "eqA" }, data: { marca: "Marca do Escritório" } });
    const [marca] = await sync([corrigir({ campos: { marca: "Outra" } })]);
    expect(marca.dados.mudancas).toEqual([{ campo: "marca", antes: "Marca do Escritório", depois: "Outra" }]);
    expect((await equip("eqA")).marca).toBe("Outra");
  });

  it("desligado: 403 e o retrato diz null (o Corrigir não aparece)", async () => {
    await restaurar();
    await modo("NAO");
    comoTecnico();
    expect((await retrato()).correcao).toBeNull();
    const [res] = await sync([corrigir({ campos: { localizacao: "Sala 2" } })]);
    expect(res).toMatchObject({ ok: false, status: 403 });
    expect((await equip("eqA")).localizacao).toBe("Sala 1");
    await modo("CONFERENCIA");
  });

  it("multiempresa e escopo: outra empresa, equipamento fora da atividade e atividade de outro técnico são recusados", async () => {
    await restaurar();
    await modo("CONFERENCIA");
    comoTecnico();
    const campos = { localizacao: "Sala X" };
    expect((await sync([corrigir({ campos }, { equipamentoId: "eqE2" })]))[0].ok).toBe(false);
    expect((await sync([corrigir({ campos }, { equipamentoId: "eqFora" })]))[0].ok).toBe(false);
    expect((await sync([corrigir({ campos }, { atividadeId: "a2" })]))[0].ok).toBe(false);
    expect((await equip("eqE2")).localizacao).toBeNull();
    expect((await equip("eqFora")).localizacao).toBeNull();
    expect((await equip("eqA")).localizacao).toBe("Sala 1");
    // campo que não se corrige pelo app (unidade): a fila recusa
    expect((await sync([corrigir({ campos: { unidadeId: "unE2" } })]))[0].ok).toBe(false);
    expect((await equip("eqA")).unidadeId).toBe("un1");
    // a "sugestão pendente" da ficha só conta a empresa da sessão
    await prisma.equipamentoAlteracaoCampo.create({ data: { empresaId: "e2", equipamentoId: "eqA", campo: "marca", valorDepois: "Z", aplicada: false, situacao: "PENDENTE" } });
    expect((await retrato()).fichas.eqA.sugestoesPendentes).toBe(0);
    await restaurar();
  });
});
