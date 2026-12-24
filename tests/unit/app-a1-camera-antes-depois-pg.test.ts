/**
 * A1 — câmera guiada com antes e depois automático, no PostgreSQL real (rotas de verdade):
 *  - a fila (sync) muda o grupo da foto (fotos_atendimento.momento); reenviar não muda de novo; o relatório da
 *    atividade passa a mostrar a foto no outro bloco (lê o `momento` de sempre);
 *  - foto de item do checklist não muda (400); foto de outra pessoa não muda (403, como excluir — N8);
 *  - "Iniciar limpeza" grava o horário no vínculo uma vez só (o primeiro toque vale); o retrato traz;
 *  - multiempresa: outra empresa não alcança (404, nada muda); o técnico fora da atividade também não (403);
 *  - recusada não trava a atividade; concluída: mudar o grupo entra (como a foto), "Iniciar limpeza" não.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-a1-camera-antes-depois-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesVazias } from "@/lib/permissoes";
import { MSG_FOTO_DE_ITEM, MSG_SO_QUEM_TIROU_MOVE } from "@/lib/tecnico/camera-antes-depois";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a1_camera_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const comoTecnico = (empresaId = "e1", id = "uT", tecnicoId = "t1", permissoes: unknown = PRESETS.TECNICO) => {
  sessao.atual = { user: { id, name: "João Demo", email: `${id}@demo.test`, empresaId, role: "TECNICO", permissoes, tecnicoId } };
};

async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const mover = (atividadeId: string, ref: { id?: string; clientId?: string }, momento: "ANTES" | "DEPOIS") => op("fotoMomento", atividadeId, { dados: { ...ref, momento } });
const limpeza = (atividadeId: string, equipamentoId: string, em: string) => ({ ...op("iniciarLimpeza", atividadeId, { equipamentoId }), em });
const syncBruto = (operacoes: unknown[]) => chamar(() => import("@/app/api/tecnico/sync/route"), "POST", {}, { operacoes, agora: new Date().toISOString() });
const sync = async (operacoes: unknown[]) => (await syncBruto(operacoes)).json.resultados as any[];
const retrato = async (id: string) => (await chamar(() => import("@/app/api/tecnico/atividades/[atividadeId]/route"), "GET", { atividadeId: id })).json;

/** Todas as fotos de atendimento que o relatório leva (em qualquer bloco), pelo id (a referência "fa:<id>") */
function fotosNoRelatorio(no: unknown, achadas = new Map<string, any>()): Map<string, any> {
  if (Array.isArray(no)) no.forEach((x) => fotosNoRelatorio(x, achadas));
  else if (no && typeof no === "object") {
    const o = no as Record<string, unknown>;
    if (typeof o.ref === "string" && o.ref.startsWith("fa:") && "momento" in o) achadas.set(o.ref.slice(3), { ...o, id: o.ref.slice(3) });
    for (const v of Object.values(o)) if (v && typeof v === "object" && !(v instanceof Date)) fotosNoRelatorio(v, achadas);
  }
  return achadas;
}

describe.skipIf(!URL_PG)("A1: antes e depois automático pelo app (PostgreSQL real)", () => {
  let prisma: any;
  const momento = async (id: string) => (await prisma.fotoAtendimento.findUnique({ where: { id }, select: { momento: true } }))?.momento;
  const iniciada = async (atividadeId: string, equipamentoId: string) =>
    (await prisma.atividadeEquipamento.findFirst({ where: { atividadeId, equipamentoId }, select: { limpezaIniciadaEm: true } }))?.limpezaIniciadaEm ?? null;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/tecnico/sync/route"), import("@/app/api/tecnico/atividades/[atividadeId]/route"), import("@/lib/relatorio-server")]);
    for (const e of ["e1", "e2"]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa Demo ${e}`, cnpj: `00.000.000/000${e === "e1" ? 1 : 2}-00`, email: `${e}@demo.test` } });
      await prisma.configuracao.create({ data: { empresaId: e, appOsSimultaneas: "LIVRE" } });
    }
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Demo", email: "uT@demo.test", senha: "x", role: "TECNICO" },
      { id: "uT2", empresaId: "e1", nome: "Bruno Demo", email: "uT2@demo.test", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana Demo", email: "ana@demo.test", senha: "x", role: "ADMIN" },
      { id: "uX", empresaId: "e2", nome: "Outro Demo", email: "uX@demo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Demo", cpf: "1", telefone: "1", email: "uT@demo.test" },
      { id: "t2", empresaId: "e1", nome: "Bruno Demo", cpf: "2", telefone: "2", email: "uT2@demo.test" },
      { id: "tX", empresaId: "e2", nome: "Outro Demo", cpf: "3", telefone: "3", email: "uX@demo.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Demo", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "tSplit", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [{ id: "iFiltro", empresaId: "e1", tipoEquipamentoId: "tSplit", texto: "Limpeza dos filtros de ar", ordem: 1 }] });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "tSplit", marca: "LG", modelo: "S4", capacidade: "12000", nome, localizacao: "Sala" });
    await prisma.equipamento.createMany({ data: [eq("eq1", "Split 1"), eq("eq2", "Split 2")] });
    await prisma.tipoOs.create({ data: { id: "toHig", empresaId: "e1", nome: "Higienização" } }); // padrão de fábrica: automático
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uG", descricao: "Higienização" } });
    const atv = (id: string, tecnicoId: string, status = "EM_ANDAMENTO") => ({ id, empresaId: "e1", ordemServicoId: "osA", titulo: "Higienização", tipoOsId: "toHig", tecnicoId, dataAgendada: new Date(), status, iniciadaEm: new Date(Date.now() - 3_600_000) });
    await prisma.atividadeOs.createMany({ data: [atv("aA", "t1"), atv("aOutro", "t2"), atv("aFim", "t1", "CONCLUIDA")] });
    await prisma.atividadeOs.update({ where: { id: "aFim" }, data: { concluidaEm: new Date() } });
    await prisma.atividadeEquipamento.createMany({ data: [
      { atividadeId: "aA", equipamentoId: "eq1", feito: true, feitoEm: new Date() },
      { atividadeId: "aA", equipamentoId: "eq2" },
      { atividadeId: "aOutro", equipamentoId: "eq1" },
      { atividadeId: "aFim", equipamentoId: "eq1", feito: true, feitoEm: new Date() },
    ] });
    const foto = (id: string, atividadeId: string, momentoF: "ANTES" | "DEPOIS" | null, criadoPorId: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId: "e1", atividadeId, equipamentoId: "eq1", url: `data:image/jpeg;base64,${id}`, momento: momentoF, criadoPorId, ...extra });
    await prisma.fotoAtendimento.createMany({ data: [
      foto("fA1", "aA", "ANTES", "uT"), foto("fA2", "aA", "ANTES", "uT", { clientId: "cli-fA2" }),
      foto("fColega", "aA", "ANTES", "uT2"), foto("fItem", "aA", null, "uT", { itemId: "iFiltro" }),
      foto("fOutra", "aOutro", "ANTES", "uT2"), foto("fFim", "aFim", "ANTES", "uT"),
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a fila muda o grupo (pelo id ou pelo clientId do aparelho); reenviar não muda de novo; voltar também é uma mudança", async () => {
    comoTecnico();
    const o1 = mover("aA", { id: "fA1" }, "DEPOIS");
    const o2 = mover("aA", { clientId: "cli-fA2" }, "DEPOIS");
    const res = await sync([o1, o2]);
    expect(res.map((r) => [r.ok, r.status, r.dados])).toEqual([
      [true, 200, { id: "fA1", momento: "DEPOIS", movida: true }],
      [true, 200, { id: "fA2", momento: "DEPOIS", movida: true }],
    ]);
    expect([await momento("fA1"), await momento("fA2")]).toEqual(["DEPOIS", "DEPOIS"]);
    const [rep] = await sync([o1]);
    expect(rep).toMatchObject({ ok: true, repetida: true });
    // já no grupo: entra sem mudar nada
    const [igual] = await sync([mover("aA", { id: "fA1" }, "DEPOIS")]);
    expect(igual).toMatchObject({ ok: true, dados: { movida: false } });
    const [volta] = await sync([mover("aA", { id: "fA2" }, "ANTES")]);
    expect(volta).toMatchObject({ ok: true, dados: { id: "fA2", momento: "ANTES", movida: true } });
    expect(await momento("fA2")).toBe("ANTES");
    // o retrato traz o grupo novo
    const r = await retrato("aA");
    const fotos = r.execucao.equipamentos.find((e: any) => e.equipamento.id === "eq1").fotos;
    expect(Object.fromEntries(fotos.filter((f: any) => ["fA1", "fA2"].includes(f.id)).map((f: any) => [f.id, f.momento]))).toEqual({ fA1: "DEPOIS", fA2: "ANTES" });
  });

  it("o relatório da atividade mostra a foto no bloco novo (lê o momento de sempre)", async () => {
    const { carregarAtividade } = await import("@/lib/relatorio-server");
    const { faixasDeFotos } = await import("@/lib/relatorio-os/fotos");
    const a = await prisma.atividadeOs.findUnique({ where: { id: "aA" }, select: { tokenRelatorio: true } });
    const rel = await carregarAtividade("aA", a.tokenRelatorio, { fotos: "referencia" });
    const noRel = fotosNoRelatorio(rel!.equipamentos);
    expect([noRel.get("fA1")?.momento, noRel.get("fA2")?.momento]).toEqual(["DEPOIS", "ANTES"]);
    const faixas = faixasDeFotos([...noRel.values()].filter((f) => ["fA1", "fA2"].includes(f.id)));
    expect(faixas.map((x) => [x.id, x.fotos.map((f: any) => f.id)])).toEqual([["antes", ["fA2"]], ["depois", ["fA1"]]]);
  });

  it("foto de item do checklist não tem grupo (400); foto de outra pessoa só ela muda (403, como excluir); foto que não existe (404)", async () => {
    comoTecnico();
    const res = await sync([mover("aA", { id: "fItem" }, "DEPOIS"), mover("aA", { id: "fColega" }, "DEPOIS"), mover("aA", { id: "nao-existe" }, "DEPOIS")]);
    expect(res.map((r) => [r.ok, r.status, r.erro])).toEqual([
      [false, 400, MSG_FOTO_DE_ITEM], [false, 403, MSG_SO_QUEM_TIROU_MOVE], [false, 404, "Foto não encontrada. Atualize a página."],
    ]);
    expect([await momento("fItem"), await momento("fColega")]).toEqual([null, "ANTES"]);
  });

  it("outra empresa não alcança (404, nada muda); o técnico fora da atividade também não (403); sem permissão de OS, a fila é recusada", async () => {
    comoTecnico("e2", "uX", "tX");
    const [x] = await sync([mover("aA", { id: "fA2" }, "DEPOIS")]);
    expect([x.ok, x.status]).toEqual([false, 404]);
    const [xl] = await sync([limpeza("aA", "eq2", new Date().toISOString())]);
    expect([xl.ok, xl.status]).toEqual([false, 404]);
    comoTecnico();
    const [y] = await sync([mover("aOutro", { id: "fOutra" }, "DEPOIS")]);
    expect([y.ok, y.status]).toEqual([false, 403]);
    // a foto de outra atividade não é alcançada pela atividade do técnico
    const [z] = await sync([mover("aA", { id: "fOutra" }, "DEPOIS")]);
    expect([z.ok, z.status]).toEqual([false, 404]);
    comoTecnico("e1", "uT", "t1", { ...permissoesVazias(), ordens: { visualizar: true } });
    expect((await syncBruto([mover("aA", { id: "fA2" }, "DEPOIS")])).status).toBe(403);
    expect([await momento("fA2"), await momento("fOutra")]).toEqual(["ANTES", "ANTES"]);
    expect(await iniciada("aA", "eq2")).toBeNull();
  });

  it("'Iniciar limpeza' grava o horário do toque uma vez (o primeiro vale); o retrato traz; o outro equipamento continua vazio", async () => {
    comoTecnico();
    const t1 = new Date(Date.now() - 10 * 60_000).toISOString();
    const t2 = new Date(Date.now() - 2 * 60_000).toISOString();
    const [r1] = await sync([limpeza("aA", "eq2", t1)]);
    expect(r1).toMatchObject({ ok: true, status: 200 });
    // o horário do toque, no relógio do servidor (o do aparelho corrigido pela diferença entre os dois: milissegundos aqui)
    const gravado = (await iniciada("aA", "eq2"))!.toISOString();
    expect(Math.abs(Date.parse(gravado) - Date.parse(t1))).toBeLessThan(2_000);
    expect(new Date(r1.dados.limpezaIniciadaEm).toISOString()).toBe(gravado);
    const [r2] = await sync([limpeza("aA", "eq2", t2)]);
    expect(r2.ok).toBe(true);
    expect(new Date(r2.dados.limpezaIniciadaEm).toISOString()).toBe(gravado);
    expect((await iniciada("aA", "eq2"))!.toISOString()).toBe(gravado);
    expect(await iniciada("aA", "eq1")).toBeNull();
    const r = await retrato("aA");
    const porEq = Object.fromEntries(r.execucao.equipamentos.map((e: any) => [e.equipamento.id, e.limpezaIniciadaEm ?? null]));
    expect(porEq).toEqual({ eq1: null, eq2: gravado });
  });

  it("menos toques (22/12): o Desfazer do início automático volta a sem início; o próximo início grava a hora dele", async () => {
    comoTecnico();
    const t1 = new Date(Date.now() - 6 * 60_000).toISOString();
    expect((await sync([limpeza("aA", "eq1", t1)]))[0]).toMatchObject({ ok: true });
    expect(await iniciada("aA", "eq1")).not.toBeNull();
    const [d] = await sync([{ ...limpeza("aA", "eq1", new Date().toISOString()), dados: { desfazer: true } }]);
    expect(d).toMatchObject({ ok: true, status: 200, dados: { limpezaIniciadaEm: null } });
    expect(await iniciada("aA", "eq1")).toBeNull();
    const t2 = new Date(Date.now() - 60_000).toISOString();
    await sync([limpeza("aA", "eq1", t2)]);
    expect(Math.abs((await iniciada("aA", "eq1"))!.getTime() - Date.parse(t2))).toBeLessThan(2_000);
    // volta como estava para os testes seguintes
    await sync([{ ...limpeza("aA", "eq1", new Date().toISOString()), dados: { desfazer: true } }]);
    expect(await iniciada("aA", "eq1")).toBeNull();
  });

  it("recusada não trava a atividade; concluída: mudar o grupo entra (como a foto), 'Iniciar limpeza' não", async () => {
    comoTecnico();
    const res = await sync([
      mover("aA", { id: "fColega" }, "DEPOIS"), // de outra pessoa: recusada
      mover("aA", { id: "fA2" }, "DEPOIS"), // o serviço segue
      op("resposta", "aA", { equipamentoId: "eq2", itemId: "iFiltro", dados: { status: "OK" } }),
    ]);
    expect(res.map((r) => [r.ok, r.status, !!r.adiada])).toEqual([[false, 403, false], [true, 200, false], [true, 200, false]]);
    expect(await momento("fA2")).toBe("DEPOIS");
    const [fim] = await sync([mover("aFim", { id: "fFim" }, "DEPOIS")]);
    expect(fim).toMatchObject({ ok: true, status: 200, dados: { movida: true } });
    expect(await momento("fFim")).toBe("DEPOIS");
    const [lFim] = await sync([limpeza("aFim", "eq1", new Date().toISOString())]);
    expect([lFim.ok, lFim.status]).toEqual([false, 410]);
    expect(lFim.erro).toMatch(/o início da limpeza não entra mais/);
    expect(await iniciada("aFim", "eq1")).toBeNull();
  });
});
