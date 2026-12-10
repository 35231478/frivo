/**
 * A23 (segunda rodada, item 10): a leitura da etiqueta que chega DEPOIS do cadastro — a gravação "etiquetaLida" pela
 * MESMA fila de sincronização do app, com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`).
 * Prova: só preenche o vazio (nunca troca o digitado, nem o que o escritório preencheu no meio-tempo); a etiqueta da
 * externa vai para a seção da externa; vale com a atividade concluída e é recusada na cancelada; quem pode é a regra
 * do cadastro em campo; outra empresa nunca; fica no histórico da OS; recusada, não segura o resto da atividade.
 *   PG_TESTE_URL=postgresql://postgres@localhost:5433/postgres npx vitest run tests/unit/app-etiqueta-sem-sinal-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { MSG_CADASTRO_DESLIGADO } from "@/lib/tecnico/cadastro-equipamento";

// lib/execucao/etiqueta-campo abre o Prisma ao ser importado: só depois do DATABASE_URL do schema descartável
let ACAO_ETIQUETA_CAMPO = "";
let MSG_ATIVIDADE_CANCELADA_ETIQUETA = "";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_etiqueta_sem_sinal_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const comoTecnico = (empresaId = "e1", tecnicoId = "t1", id = "uT") => {
  sessao.atual = { user: { id, name: "Técnico Fictício", email: `${id}@x.com`, empresaId, role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId } };
};

const op = (atividadeId: string, equipamentoId: string, campos: Record<string, string | null>, unidade: "INTERNA" | "EXTERNA" | null = null, onde: "equipamento" | "externa" = "equipamento") =>
  ({ id: randomUUID(), tipo: "etiquetaLida", atividadeId, em: new Date().toISOString(), equipamentoId, dados: { campos, unidade, onde } });
const LIDA = { numero_serie: "FIC-0001", marca: "Marca Fictícia", modelo: "MF-12", capacidade_valor: "12000", capacidade_unidade: "BTU/h" };

describe.skipIf(!URL_PG)("A23 — etiqueta lida depois do cadastro (PostgreSQL real)", () => {
  let prisma: any;
  let sync: (ops: unknown[]) => Promise<any[]>;
  const eq = (id: string) => prisma.equipamento.findUnique({ where: { id } });
  const historico = async (osId = "osA") => (await prisma.osHistorico.findMany({ where: { ordemServicoId: osId, acao: ACAO_ETIQUETA_CAMPO }, orderBy: { criadoEm: "asc" } })).map((h: any) => h.detalhes);
  const permitir = (ligado: boolean) => prisma.configuracao.upsert({ where: { empresaId: "e1" }, create: { empresaId: "e1", appCadastrarEquipamento: ligado }, update: { appCadastrarEquipamento: ligado } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    const mod = await import("@/app/api/tecnico/sync/route");
    ({ ACAO_ETIQUETA_CAMPO, MSG_ATIVIDADE_CANCELADA_ETIQUETA } = await import("@/lib/execucao/etiqueta-campo"));
    sync = async (operacoes) => {
      const res: Response = await (mod as any).POST(new NextRequest("http://localhost/api/tecnico/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operacoes }) }), { params: Promise.resolve({}) });
      return (await res.json()).resultados;
    };

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "Técnico Fictício", email: "t@x.com", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e2", nome: "Técnico da outra", email: "t2@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Técnico Fictício", cpf: "1", telefone: "1", email: "t@x.com" },
      { id: "t2", empresaId: "e2", nome: "Técnico da outra", cpf: "2", telefone: "2", email: "t2@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Da outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uT", descricao: "Preventiva" },
      { id: "osE2", empresaId: "e2", numero: "OS-0001", clienteId: "cE2", unidadeId: "unE2", criadoPorId: "uT2", descricao: "Da outra" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", status: "EM_ANDAMENTO" },
      { id: "aFeita", empresaId: "e1", ordemServicoId: "osA", titulo: "Concluída", tecnicoId: "t1", status: "CONCLUIDA" },
      { id: "aCanc", empresaId: "e1", ordemServicoId: "osA", titulo: "Cancelada", tecnicoId: "t1", status: "CANCELADA" },
      { id: "aE2", empresaId: "e2", ordemServicoId: "osE2", titulo: "Da outra", tecnicoId: "t2", status: "EM_ANDAMENTO" },
    ] });
  }, 180_000);

  beforeEach(async () => {
    comoTecnico();
    await permitir(true);
    await prisma.atividadeEquipamento.deleteMany({});
    await prisma.equipamento.deleteMany({});
    await prisma.osHistorico.deleteMany({});
    const base = { empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "", modelo: "" };
    await prisma.equipamento.createMany({ data: [
      { ...base, id: "eqVazio", nome: "Sala 201" },
      { ...base, id: "eqDigitado", nome: "Sala 202", marca: "Marca Digitada", numeroSerie: "DIG-9", capacidade: "9000 BTU/h" },
      { ...base, id: "eqCond", nome: "Condensadora 1", tipo: "CONDENSADORA" },
      { ...base, id: "eqLigado", nome: "Sala 203", ligadaAId: "eqCond" },
      { ...base, id: "eqE2", empresaId: "e2", unidadeId: "unE2", nome: "Da outra" },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: [
      ...["eqVazio", "eqDigitado", "eqCond", "eqLigado"].map((equipamentoId) => ({ atividadeId: "a1", equipamentoId })),
      { atividadeId: "aFeita", equipamentoId: "eqVazio" }, { atividadeId: "aCanc", equipamentoId: "eqVazio" },
      { atividadeId: "aE2", equipamentoId: "eqE2" },
    ] });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cadastro vazio: série, marca, modelo e capacidade entram; histórico da OS e aviso ao técnico", async () => {
    const [r] = await sync([op("a1", "eqVazio", { ...LIDA, tensao: undefined as unknown as string })].map((o) => JSON.parse(JSON.stringify(o))));
    expect(r).toMatchObject({ ok: true, status: 200 });
    expect(r.dados).toEqual({ equipamentoId: "eqVazio", destino: "equipamento", preenchidos: ["numeroSerie", "marca", "modelo", "capacidade"], aviso: "Etiqueta lida: nº de série, marca, modelo e capacidade de Sala 201." });
    expect(await eq("eqVazio")).toMatchObject({ numeroSerie: "FIC-0001", marca: "Marca Fictícia", modelo: "MF-12", capacidade: "12000 BTU/h", tipo: "AR_CONDICIONADO_SPLIT" });
    expect(await historico()).toEqual(["Sala 201: nº de série, marca, modelo e capacidade (FIC-0001, Marca Fictícia, MF-12, 12000 BTU/h), lidos da etiqueta depois do cadastro (app do colaborador)."]);
  });

  it("A24: o que a etiqueta preencheu entra em Alterados em campo (a conferir); com a correção desligada, já mantido", async () => {
    const alteracoes = async () => (await prisma.equipamentoAlteracaoCampo.findMany({ orderBy: { campo: "asc" } }))
      .map((a: any) => [a.equipamentoId, a.campo, a.valorAntes, a.valorDepois, a.origem, a.situacao, a.ordemServicoId, a.porId]);
    await prisma.equipamentoAlteracaoCampo.deleteMany({});
    await sync([op("a1", "eqVazio", LIDA)]);
    expect(await alteracoes()).toEqual([
      ["eqVazio", "capacidade", null, "12000 BTU/h", "ETIQUETA", "PENDENTE", "osA", "uT"],
      ["eqVazio", "marca", null, "Marca Fictícia", "ETIQUETA", "PENDENTE", "osA", "uT"],
      ["eqVazio", "modelo", null, "MF-12", "ETIQUETA", "PENDENTE", "osA", "uT"],
      ["eqVazio", "numeroSerie", null, "FIC-0001", "ETIQUETA", "PENDENTE", "osA", "uT"],
    ]);
    await prisma.equipamentoAlteracaoCampo.deleteMany({});
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento: "NAO" } });
    try {
      await sync([op("a1", "eqDigitado", LIDA)]);
      expect(await alteracoes()).toEqual([["eqDigitado", "modelo", null, "MF-12", "ETIQUETA", "MANTIDA", "osA", "uT"]]);
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCorrigirEquipamento: "CONFERENCIA" } });
    }
  });

  it("o que o técnico digitou nunca é trocado: só o vazio entra", async () => {
    const [r] = await sync([op("a1", "eqDigitado", LIDA)]);
    expect(r.dados.preenchidos).toEqual(["modelo"]);
    expect(await eq("eqDigitado")).toMatchObject({ numeroSerie: "DIG-9", marca: "Marca Digitada", modelo: "MF-12", capacidade: "9000 BTU/h" });
  });

  it("nada vazio: grava nada, sem histórico e sem aviso; reenviar a mesma gravação não repete", async () => {
    await prisma.equipamento.update({ where: { id: "eqDigitado" }, data: { modelo: "Já Tinha" } });
    const o = op("a1", "eqDigitado", LIDA);
    const [r] = await sync([o]);
    expect(r.dados).toMatchObject({ preenchidos: [], aviso: null });
    expect(await historico()).toEqual([]);
    const [de, novo] = await sync([o, op("a1", "eqVazio", { marca: "M" })]);
    expect(de.repetida).toBe(true);
    expect(novo.dados.preenchidos).toEqual(["marca"]);
  });

  it("o escritório preencheu no meio-tempo: o valor dele fica", async () => {
    await prisma.equipamento.update({ where: { id: "eqVazio" }, data: { marca: "Do Escritório", numeroSerie: "ESC-1" } });
    const [r] = await sync([op("a1", "eqVazio", LIDA)]);
    expect(r.dados.preenchidos).toEqual(["modelo", "capacidade"]);
    expect(await eq("eqVazio")).toMatchObject({ marca: "Do Escritório", numeroSerie: "ESC-1", modelo: "MF-12" });
  });

  it("etiqueta da EXTERNA: vai para a seção da externa (só o vazio); a série igual à do equipamento não se repete", async () => {
    await prisma.equipamento.update({ where: { id: "eqVazio" }, data: { numeroSerie: "FIC-0001", externaMarca: "Externa Digitada" } });
    const [r] = await sync([op("a1", "eqVazio", LIDA, "EXTERNA", "externa")]);
    expect(r.dados).toMatchObject({ destino: "externa", preenchidos: ["modelo"], aviso: "Etiqueta lida: modelo da unidade externa de Sala 201." });
    expect(await eq("eqVazio")).toMatchObject({ externaMarca: "Externa Digitada", externaModelo: "MF-12", externaNumeroSerie: null, marca: "", modelo: "" });
    expect(await historico()).toEqual(["Sala 201: modelo da unidade externa (MF-12), lidos da etiqueta depois do cadastro (app do colaborador)."]);
  });

  it("o equipamento que JÁ É a condensadora: a etiqueta da externa vai para os campos dele; ligado a uma condensadora, nada vai para a externa", async () => {
    const [cond, ligado] = await sync([op("a1", "eqCond", LIDA, "EXTERNA"), op("a1", "eqLigado", LIDA, "EXTERNA", "externa")]);
    expect(cond.dados).toMatchObject({ destino: "equipamento", preenchidos: ["numeroSerie", "marca", "modelo", "capacidade"] });
    expect(ligado.dados).toMatchObject({ destino: "externa", preenchidos: [] });
    expect(await eq("eqLigado")).toMatchObject({ externaMarca: null, externaModelo: null, marca: "" });
  });

  it("atividade já concluída: a leitura (do cadastro feito na visita) ainda entra; cancelada: recusada", async () => {
    const [feita, canc] = await sync([op("aFeita", "eqVazio", { marca: "M" }), op("aCanc", "eqVazio", { modelo: "X" })]);
    expect(feita).toMatchObject({ ok: true });
    expect(canc).toMatchObject({ ok: false, status: 409, erro: MSG_ATIVIDADE_CANCELADA_ETIQUETA });
    expect(await eq("eqVazio")).toMatchObject({ marca: "M", modelo: "" });
  });

  it("\"Permitir cadastrar equipamento em campo\" desligado: recusada e nada muda", async () => {
    await permitir(false);
    const [r] = await sync([op("a1", "eqVazio", LIDA)]);
    expect(r).toMatchObject({ ok: false, status: 403, erro: MSG_CADASTRO_DESLIGADO });
    expect(await eq("eqVazio")).toMatchObject({ marca: "", numeroSerie: null });
  });

  it("recusada não segura o resto da atividade (NAO_TRAVAM): a gravação seguinte entra", async () => {
    await permitir(false);
    const [r, depois] = await sync([op("a1", "eqVazio", LIDA), { id: randomUUID(), tipo: "equipamento", atividadeId: "a1", em: new Date().toISOString(), equipamentoId: "eqVazio", dados: { observacao: "seguiu" } }]);
    expect(r.ok).toBe(false);
    expect(depois, JSON.stringify(depois)).toMatchObject({ ok: true });
    expect(depois.adiada).toBeUndefined();
  });

  it("outra empresa: equipamento de lá nunca, nem pela atividade de cá", async () => {
    const [r] = await sync([op("a1", "eqE2", LIDA)]);
    expect(r.ok).toBe(false);
    expect(await eq("eqE2")).toMatchObject({ marca: "", numeroSerie: null });
    comoTecnico("e2", "t2", "uT2");
    const [deLa] = await sync([op("aE2", "eqVazio", LIDA)]);
    expect(deLa.ok).toBe(false);
    expect(await eq("eqVazio")).toMatchObject({ marca: "", numeroSerie: null });
  });

  it("leitura com campo fora do cadastro (tensão, tipo): recusada pela validação, nada muda", async () => {
    const [r] = await sync([op("a1", "eqVazio", { tipo: "CASSETE" })]);
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect((await eq("eqVazio")).tipo).toBe("AR_CONDICIONADO_SPLIT");
  });
});
