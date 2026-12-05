/**
 * Decisões N8 e N10 do app do técnico (docs/auditoria-pontas-soltas-app-05-12.md) — rotas reais com o Prisma real num
 * PostgreSQL real (schema descartável via `prisma db push`). Prova, de ponta a ponta:
 *  - N10: serviço extra (e as fotos dele) e foto do serviço (e a legenda): pelo APP, edita/apaga quem lançou OU o líder
 *    da atividade (o líder da equipe dela ou o responsável); o membro comum não mexe no do colega;
 *  - N8: foto do equipamento: pelo app, só quem tirou apaga (nem o líder);
 *  - o escritório (rotas da OS) segue apagando como sempre;
 *  - o retrato leva `podeMexer` (sem o id do autor) e, no equipamento, o colega que mexeu depois (N8).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/decisoes-n8-n10-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { MSG_SO_QUEM_LANCOU, MSG_SO_QUEM_TIROU } from "@/lib/tecnico/autoria";
import { PNG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_decisoes_n8_n10_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

/** Técnicos da atividade a1: João (t1, o RESPONSÁVEL), Maria (t2, membro) e Luiz (t3, LÍDER da equipe usada) */
const PESSOAS = {
  joao: { id: "uJ", email: "joao@x.com", tecnicoId: "t1" as string | null },
  maria: { id: "uM", email: "maria@x.com", tecnicoId: "t2" as string | null },
  luiz: { id: "uL", email: "luiz@x.com", tecnicoId: "t3" as string | null },
};
const como = (p: { id: string; email: string; tecnicoId: string | null }) => {
  sessao.atual = { user: { id: p.id, name: p.id, email: p.email, empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: p.tecnicoId } };
};
const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null };
}
const op = (tipo: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId: "a1", em: new Date().toISOString(), ...extra });
/** Uma operação por envio (a recusada seguraria as seguintes da mesma atividade) */
const um = async (o: unknown) => (await chamar("tecnico/sync", "POST", {}, { operacoes: [o] })).json.resultados[0];
const retrato = async () => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" })).json;
const IMG = dataUrl("image/png", PNG);

describe.skipIf(!URL_PG)("N8/N10: quem mexe no que foi lançado (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "ordens/[id]/fotos/[fotoId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.createMany({ data: [
      { id: "uJ", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uM", empresaId: "e1", nome: "Maria Souza", email: "maria@x.com", senha: "x", role: "TECNICO" },
      { id: "uL", empresaId: "e1", nome: "Luiz Lima", email: "luiz@x.com", senha: "x", role: "TECNICO" },
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" },
      { id: "t2", empresaId: "e1", nome: "Maria Souza", cpf: "2", telefone: "2", email: "maria@x.com" },
      { id: "t3", empresaId: "e1", nome: "Luiz Lima", cpf: "3", telefone: "3", email: "LUIZ@x.com" },
    ] });
    await prisma.equipe.create({ data: { id: "eq1", empresaId: "e1", nome: "Alfa", liderId: "t3" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Limpeza dos filtros", ordem: 1 },
      { id: "i2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Dreno", ordem: 2 },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eqA", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Daikin", modelo: "FTXS", nome: "Split Sala 1" },
      { id: "eqB", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Daikin", modelo: "FTXS", nome: "Split Sala 2" },
    ] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "t1", equipeId: "eq1", status: "EM_ANDAMENTO" } });
    await prisma.atividadeTecnico.createMany({ data: [{ atividadeId: "a1", tecnicoId: "t2" }, { atividadeId: "a1", tecnicoId: "t3" }] });
    await prisma.atividadeEquipamento.createMany({ data: [{ atividadeId: "a1", equipamentoId: "eqA", feito: true }, { atividadeId: "a1", equipamentoId: "eqB", feito: true }] });

    // O que cada um já lançou
    await prisma.servicoAdicional.createMany({ data: [
      { id: "sJ", empresaId: "e1", ordemServicoId: "osA", atividadeId: "a1", descricao: "Troca do controle (João)", criadoPorId: "uJ" },
      { id: "sM", empresaId: "e1", ordemServicoId: "osA", atividadeId: "a1", descricao: "Limpeza da grelha (Maria)", criadoPorId: "uM" },
      { id: "sM2", empresaId: "e1", ordemServicoId: "osA", atividadeId: "a1", descricao: "Vedação (Maria)", criadoPorId: "uM" },
    ] });
    await prisma.servicoAdicionalFoto.createMany({ data: [
      { id: "faJ", empresaId: "e1", servicoId: "sJ", url: IMG, criadoPorId: "uJ" },
      { id: "faM", empresaId: "e1", servicoId: "sM", url: IMG, criadoPorId: "uM" },
    ] });
    const anexo = (id: string, criadoPorId: string, legenda: string) =>
      ({ id, ordemServicoId: "osA", atividadeId: "a1", equipamentoId: null, legenda, nome: `${id}.png`, tipo: "image/png", tamanho: 10, conteudo: IMG, criadoPorId });
    await prisma.osAnexo.createMany({ data: [anexo("fsJ", "uJ", "Placa da condensadora"), anexo("fsM", "uM", "Quadro elétrico"), anexo("fsM2", "uM", "Tubulação")] });
    await prisma.fotoAtendimento.createMany({ data: [
      { id: "feJ", empresaId: "e1", atividadeId: "a1", equipamentoId: "eqA", momento: "ANTES", url: IMG, criadoPorId: "uJ", criadoEm: new Date("2026-12-01T12:50:00Z") },
      { id: "feM", empresaId: "e1", atividadeId: "a1", equipamentoId: "eqA", momento: "DEPOIS", url: IMG, criadoPorId: "uM", criadoEm: new Date("2026-12-01T12:55:00Z") },
      { id: "feM2", empresaId: "e1", atividadeId: "a1", equipamentoId: "eqA", momento: "DEPOIS", url: IMG, criadoPorId: "uM", criadoEm: new Date("2026-12-01T12:55:00Z") },
    ] });
    // N8: no eqA, João respondeu às 10:00 e Maria às 10:30 (Brasília); no eqB, só João
    const resposta = (id: string, equipamentoId: string, itemId: string, respondidoPorId: string, em: string) =>
      ({ id, empresaId: "e1", atividadeId: "a1", equipamentoId, itemId, textoItem: itemId, status: "OK", respondidoPorId, respondidoEm: new Date(em), atualizadoEm: new Date(em) });
    await prisma.checklistResposta.createMany({ data: [
      resposta("r1", "eqA", "i1", "uJ", "2026-12-01T13:00:00Z"),
      resposta("r2", "eqA", "i2", "uM", "2026-12-01T13:30:00Z"),
      resposta("r3", "eqB", "i1", "uJ", "2026-12-01T13:10:00Z"),
    ] });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("retrato: `podeMexer` por coisa (sem o id do autor) — o membro, o líder da equipe e o responsável", async () => {
    como(PESSOAS.maria);
    const m = (await retrato()).execucao;
    const sinal = (lista: any[]) => Object.fromEntries(lista.map((i) => [i.id, i.podeMexer]));
    expect(sinal(m.adicionais)).toEqual({ sJ: false, sM: true, sM2: true });
    expect(sinal(m.fotosServico)).toEqual({ fsJ: false, fsM: true, fsM2: true });
    expect(m.fotosServico.find((f: any) => f.id === "fsJ").criadoPor).toBe("João Silva");
    expect(m.adicionais.find((a: any) => a.id === "sJ")).toMatchObject({ criadoPor: "João Silva", fotos: [{ id: "faJ", podeMexer: false }] });
    expect(sinal(m.equipamentos.find((e: any) => e.equipamento.id === "eqA").fotos)).toEqual({ feJ: false, feM: true, feM2: true });
    expect(JSON.stringify(m)).not.toContain("criadoPorId");
    // Luiz: líder da equipe da atividade — mexe nos extras e fotos do serviço de todos, mas a foto do equipamento é de quem tirou
    como(PESSOAS.luiz);
    const l = (await retrato()).execucao;
    expect(sinal(l.adicionais)).toEqual({ sJ: true, sM: true, sM2: true });
    expect(sinal(l.fotosServico)).toEqual({ fsJ: true, fsM: true, fsM2: true });
    expect(sinal(l.equipamentos.find((e: any) => e.equipamento.id === "eqA").fotos)).toEqual({ feJ: false, feM: false, feM2: false });
    // Técnico ↔ usuário: sem o técnico na sessão, o do e-mail do usuário (sem diferença de maiúsculas) conta como líder
    const { ehLiderDaAtividade } = await import("@/lib/execucao/autoria");
    expect(await ehLiderDaAtividade({ empresaId: "e1", usuarioId: "uL", tecnicoId: null }, "a1")).toBe(true);
    expect(await ehLiderDaAtividade({ empresaId: "e1", usuarioId: "uM", tecnicoId: null }, "a1")).toBe(false);
    expect(await ehLiderDaAtividade({ empresaId: "e1", usuarioId: "uA", tecnicoId: null }, "a1")).toBe(false);
    // João: o responsável da atividade também é líder
    como(PESSOAS.joao);
    expect(sinal((await retrato()).execucao.fotosServico)).toEqual({ fsJ: true, fsM: true, fsM2: true });
  });

  it("N10: o membro não edita nem tira o serviço extra do colega (nem põe/tira foto dele); o seu, sim", async () => {
    como(PESSOAS.maria);
    const recusa = { ok: false, status: 403, erro: MSG_SO_QUEM_LANCOU };
    expect(await um(op("adicional", { dados: { id: "sJ", descricao: "Mudei o do João" } }))).toMatchObject(recusa);
    expect(await um(op("adicionalRemover", { dados: { id: "sJ" } }))).toMatchObject(recusa);
    expect(await um(op("adicionalFoto", { dados: { servicoId: "sJ", dataUrl: IMG, clientId: "foto-da-maria-no-sJ" } }))).toMatchObject(recusa);
    expect(await um(op("adicionalFotoRemover", { dados: { id: "faJ" } }))).toMatchObject(recusa);
    expect(await prisma.servicoAdicional.findUnique({ where: { id: "sJ" } })).toMatchObject({ descricao: "Troca do controle (João)" });
    expect(await prisma.servicoAdicionalFoto.count({ where: { servicoId: "sJ" } })).toBe(1);
    // O reenvio que não muda nada passa (a fila repete sem prejuízo)
    expect(await um(op("adicional", { dados: { id: "sJ", descricao: "Troca do controle (João)" } }))).toMatchObject({ ok: true });
    // O dela: edita, põe foto e tira
    expect(await um(op("adicional", { dados: { id: "sM", descricao: "Limpeza da grelha e do filtro" } }))).toMatchObject({ ok: true });
    expect(await um(op("adicionalFoto", { dados: { servicoId: "sM", dataUrl: IMG, clientId: "foto-nova-da-maria" } }))).toMatchObject({ ok: true, status: 201 });
    expect(await um(op("adicionalFotoRemover", { dados: { id: "faM" } }))).toMatchObject({ ok: true, dados: { removidas: 1 } });
  });

  it("N10: o líder da equipe e o responsável editam e tiram o do membro", async () => {
    como(PESSOAS.luiz);
    expect(await um(op("adicional", { dados: { id: "sM", descricao: "Limpeza da grelha (revisado pelo líder)" } }))).toMatchObject({ ok: true });
    expect(await um(op("adicionalFotoRemover", { dados: { clientId: "foto-nova-da-maria" } }))).toMatchObject({ ok: true, dados: { removidas: 1 } });
    como(PESSOAS.joao);
    expect(await um(op("adicionalRemover", { dados: { id: "sM2" } }))).toMatchObject({ ok: true, dados: { removidos: 1 } });
    expect(await prisma.servicoAdicional.findUnique({ where: { id: "sM2" } })).toBeNull();
  });

  it("N10: foto do serviço — apagar e a legenda: quem tirou ou o líder", async () => {
    como(PESSOAS.maria);
    expect(await um(op("fotoOsRemover", { dados: { id: "fsJ" } }))).toMatchObject({ ok: false, status: 403, erro: MSG_SO_QUEM_LANCOU });
    expect(await um(op("fotoOsLegenda", { dados: { id: "fsJ", legenda: "Legenda da Maria" } }))).toMatchObject({ ok: false, status: 403, erro: MSG_SO_QUEM_LANCOU });
    expect(await prisma.osAnexo.findUnique({ where: { id: "fsJ" } })).toMatchObject({ legenda: "Placa da condensadora" });
    expect(await um(op("fotoOsLegenda", { dados: { id: "fsM", legenda: "Quadro elétrico aberto" } }))).toMatchObject({ ok: true, dados: { mudou: true } });
    expect(await um(op("fotoOsRemover", { dados: { id: "fsM" } }))).toMatchObject({ ok: true, dados: { removidas: 1 } });
    como(PESSOAS.luiz);
    expect(await um(op("fotoOsLegenda", { dados: { id: "fsM2", legenda: "Tubulação nova" } }))).toMatchObject({ ok: true });
    expect(await um(op("fotoOsRemover", { dados: { id: "fsM2" } }))).toMatchObject({ ok: true, dados: { removidas: 1 } });
    expect(await prisma.osAnexo.findMany({ where: { ordemServicoId: "osA" }, select: { id: true } })).toEqual([{ id: "fsJ" }]);
  });

  it("N8: foto do equipamento — só quem tirou apaga pelo app (nem o líder); o escritório segue apagando", async () => {
    como(PESSOAS.luiz);
    expect(await um(op("fotoRemover", { dados: { id: "feM" } }))).toMatchObject({ ok: false, status: 403, erro: MSG_SO_QUEM_TIROU });
    como(PESSOAS.joao);
    expect(await um(op("fotoRemover", { dados: { id: "feM" } }))).toMatchObject({ ok: false, status: 403, erro: MSG_SO_QUEM_TIROU });
    expect(await prisma.fotoAtendimento.count({ where: { id: "feM" } })).toBe(1);
    como(PESSOAS.maria);
    expect(await um(op("fotoRemover", { dados: { id: "feM" } }))).toMatchObject({ ok: true, dados: { removidas: 1 } });
    // Escritório (galeria da OS): apaga a de qualquer um, como antes
    comoEscritorio();
    const r = await chamar("ordens/[id]/fotos/[fotoId]", "DELETE", { id: "osA", fotoId: "feM2" }, undefined, "?origem=EXECUCAO");
    expect(r).toMatchObject({ status: 200, json: { ok: true } });
    const ad = await chamar("ordens/[id]/fotos/[fotoId]", "DELETE", { id: "osA", fotoId: "faJ" }, undefined, "?origem=ADICIONAL");
    expect(ad.status).toBe(200);
  });

  it("N8: o retrato diz quem mexeu no equipamento depois da última gravação deste técnico", async () => {
    como(PESSOAS.joao);
    const colega = (x: any, id: string) => x.execucao.equipamentos.find((e: any) => e.equipamento.id === id).colega;
    // eqA: Maria gravou depois dele; eqB: só ele
    expect(colega(await retrato(), "eqA")).toEqual({ nome: "Maria Souza", em: "2026-12-01T13:30:00.000Z" });
    expect(colega(await retrato(), "eqB")).toBeNull();
    // Para a Maria (a última a gravar no eqA): nada; no eqB ela nunca mexeu: o João mexeu (avisa)
    como(PESSOAS.maria);
    expect(colega(await retrato(), "eqA")).toBeNull();
    expect(colega(await retrato(), "eqB")).toEqual({ nome: "João Silva", em: "2026-12-01T13:10:00.000Z" });
    // João grava de novo no eqA: o aviso some para ele (a última dele é a mais nova)
    como(PESSOAS.joao);
    expect(await um(op("resposta", { equipamentoId: "eqA", itemId: "i1", dados: { status: "ATENCAO", observacao: "Filtro rasgado" } }))).toMatchObject({ ok: true });
    expect(colega(await retrato(), "eqA")).toBeNull();
  });
});
