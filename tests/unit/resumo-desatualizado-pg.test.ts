/**
 * RESUMO DESATUALIZADO (24/12), no PostgreSQL real, pelas rotas de verdade. Dupla nos chillers, o João sem sinal: a Maria
 * concluiu com "não atendido: Chiller 2" e o registro dele chegou depois.
 *  - a OS avisa o escritório, com o equipamento; o relatório do cliente fica como estava (resumo e lista de atendidos);
 *  - um toque atualiza os dois, e o texto de antes fica no histórico;
 *  - o texto do técnico (ou da IA) é preservado: sai só a frase do não atendido; o escrito à mão na OS também.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/resumo-desatualizado-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS } from "@/lib/permissoes";
import { resumoAtualizado } from "@/lib/os/resumo-desatualizado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_resumo_velho_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const como = (id: string, role: string, permissoes: unknown, tecnicoId: string | null) => { sessao.atual = { user: { id, name: id, email: `${id}@x.test`, empresaId: "e1", role, permissoes, tecnicoId } }; };
const tecnico = (id: "Joao" | "Maria") => como(`u${id}`, "TECNICO", PRESETS.TECNICO, `t${id}`);
const escritorio = () => como("uAna", "ADMIN", null, null);
async function chamar(carregar: () => Promise<any>, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await carregar();
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar(() => import("@/app/api/tecnico/sync/route"), "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];

const FOTO = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString("base64")}`;
const foto = (atividadeId: string, equipamentoId: string) => op("foto", atividadeId, { equipamentoId, dados: { dataUrl: FOTO, clientId: `foto-${atividadeId}-${equipamentoId}` } });
const BASE = "1 equipamento atendido no local Central 1.\nNenhum problema registrado.\n1 equipamento não atendido: Central 2.";
const DELA = "Troca do rolamento e limpeza do condensador. O segundo chiller não foi atendido por falta de sinal.\nCliente ciente da próxima visita.";

describe("o texto novo", () => {
  const p = { baseAntiga: BASE, baseNova: "2 equipamentos atendidos no local Central.", chegaram: ["Chiller 2, Central 2"], aindaNao: null };
  it("o que o app montou é montado de novo; o que a pessoa escreveu fica, sem a frase do não atendido", () => {
    expect(resumoAtualizado({ ...p, gravado: BASE })).toBe("2 equipamentos atendidos no local Central.");
    expect(resumoAtualizado({ ...p, gravado: DELA })).toBe("Troca do rolamento e limpeza do condensador.\nCliente ciente da próxima visita.\nAtendido depois da conclusão: Chiller 2, Central 2.");
    expect(resumoAtualizado({ ...p, gravado: DELA, aindaNao: "1 equipamento não atendido: Sala 3." })).toMatch(/Chiller 2, Central 2\.\n1 equipamento não atendido: Sala 3\.$/);
  });
});

describe.skipIf(!URL_PG)("resumo desatualizado na OS e no relatório (PostgreSQL real)", () => {
  let prisma: any;
  const resumo = async (id: string, corpo: unknown = {}) => chamar(() => import("@/app/api/ordens/[id]/resumo/route"), "POST", { id }, corpo);
  const doCliente = async (id: string) => { const { relatorioInterno } = await import("@/lib/relatorio-os/dados"); return (await relatorioInterno(id, "e1", { atualizarResumo: true, fotos: "referencia" }))!.dados; };
  const daAtividade = async (id: string) => (await prisma.atividadeOs.findUnique({ where: { id }, select: { resumo: true } })).resumo;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    delete process.env.ANTHROPIC_API_KEY;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/tecnico/sync/route"), import("@/app/api/ordens/[id]/resumo/route"), import("@/lib/relatorio-os/dados")]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appOsSimultaneas: "LIVRE" } });
    for (const n of ["Joao", "Maria"]) {
      await prisma.tecnico.create({ data: { id: `t${n}`, empresaId: "e1", nome: n, cpf: n, telefone: "1", email: `u${n}@x.test` } });
      await prisma.usuario.create({ data: { id: `u${n}`, empresaId: "e1", nome: n, email: `u${n}@x.test`, senha: "x", role: "TECNICO" } });
    }
    await prisma.usuario.create({ data: { id: "uAna", empresaId: "e1", nome: "Ana", email: "uAna@x.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.equipamento.createMany({ data: [1, 2].map((n) => ({ id: `ch${n}`, empresaId: "e1", unidadeId: "un1", tipo: "CHILLER", marca: "Marca", modelo: "M", nome: `Chiller ${n}`, localizacao: `Central ${n}` })) });
    for (const o of ["A", "B", "C"]) {
      await prisma.ordemServico.create({ data: { id: `os${o}`, empresaId: "e1", numero: `OS-${o}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uAna", descricao: "Preventiva dos chillers" } });
      await prisma.atividadeOs.create({ data: { id: `at${o}`, empresaId: "e1", ordemServicoId: `os${o}`, titulo: "Preventiva", tecnicoId: "tMaria", dataAgendada: new Date(), status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000), tecnicosEquipe: { create: [{ tecnicoId: "tJoao" }] } } });
      await prisma.atividadeEquipamento.createMany({ data: ["ch1", "ch2"].map((equipamentoId) => ({ atividadeId: `at${o}`, equipamentoId })) });
      tecnico("Maria");
      expect((await sync([foto(`at${o}`, "ch1"), op("concluir", `at${o}`, { dados: { resumo: o === "B" ? DELA : BASE } })])).map((r) => [r.ok, r.erro])).toEqual([[true, undefined], [true, undefined]]);
    }
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("sem registro novo, nenhum aviso: o não atendido continua não atendido", async () => {
    escritorio();
    expect((await resumo("osA")).json.desatualizados).toEqual([]);
    expect(await resumo("osA", { acao: "atualizar" })).toMatchObject({ status: 200, json: { atividades: [] } });
    expect(await daAtividade("atA")).toBe(BASE);
  });

  it("o registro do colega chega depois: a OS avisa e nada muda no que o cliente recebeu", async () => {
    await prisma.ordemServico.update({ where: { id: "osA" }, data: { resumo: "Resumo enviado: o segundo chiller não foi atendido.", resumoEm: new Date(), resumoBase: "marca" } });
    const antes = await doCliente("osA");
    tecnico("Joao");
    expect((await sync([foto("atA", "ch2")]))[0]).toMatchObject({ ok: true });
    escritorio();
    expect((await resumo("osA")).json).toMatchObject({ resumo: "Resumo enviado: o segundo chiller não foi atendido.", desatualizados: [{ atividadeId: "atA", equipamentos: ["Chiller 2, Central 2"] }] });
    const depois = await doCliente("osA");
    expect(depois.resumoOs).toBe(antes.resumoOs);
    expect(depois.equipamentos.map((e: any) => e.titulo)).toEqual(["Chiller 1"]);
    // Só o que foi carregado para o relatório: no banco o equipamento segue atendido
    expect(await prisma.atividadeEquipamento.count({ where: { atividadeId: "atA", feito: true } })).toBe(2);
  });

  it("quem só visualiza não atualiza", async () => {
    tecnico("Joao");
    expect((await resumo("osA", { acao: "atualizar" })).status).toBeGreaterThanOrEqual(401);
    expect(await daAtividade("atA")).toBe(BASE);
  });

  it("um toque: o resumo e o relatório passam a contar os dois; o texto de antes fica no histórico; o aviso some", async () => {
    escritorio();
    const r = await resumo("osA", { acao: "atualizar" });
    expect(r.status).toBe(200);
    const novo = await daAtividade("atA");
    expect(novo).toMatch(/^2 equipamentos atendidos nos locais Central 1 e Central 2\./);
    expect(novo).not.toMatch(/não atendido/);
    expect(r.json.atividades).toEqual([{ id: "atA", resumo: novo }]);
    const d = await doCliente("osA");
    expect(d.equipamentos.map((e: any) => e.titulo).sort()).toEqual(["Chiller 1", "Chiller 2"]);
    expect(d.resumoOs ?? "").not.toMatch(/não (foi )?atendido/);
    const h = await prisma.osHistorico.findMany({ where: { ordemServicoId: "osA", acao: "Resumo da conclusão atualizado" } });
    expect(h.map((x: any) => [x.usuarioId, x.detalhes])).toEqual([["uAna", `"Preventiva" · Entrou: Chiller 2, Central 2 · Antes: ${BASE}`]]);
    expect((await resumo("osA")).json.desatualizados).toEqual([]);
  });

  it("o texto escrito pela técnica e o escrito à mão na OS ficam: só a frase do não atendido sai", async () => {
    await prisma.ordemServico.update({ where: { id: "osB" }, data: { resumo: "Orçamento segue amanhã. Chiller 2 não atendido.", resumoEm: new Date(), resumoEditado: true } });
    tecnico("Joao");
    await sync([foto("atB", "ch2")]);
    escritorio();
    await resumo("osB", { acao: "atualizar" });
    expect(await daAtividade("atB")).toBe("Troca do rolamento e limpeza do condensador.\nCliente ciente da próxima visita.\nAtendido depois da conclusão: Chiller 2, Central 2.");
    expect(await prisma.ordemServico.findUnique({ where: { id: "osB" }, select: { resumo: true, resumoEditado: true } })).toEqual({ resumo: "Orçamento segue amanhã.\nAtendido depois da conclusão: Chiller 2, Central 2.", resumoEditado: true });
  });

  it("o próprio celular sem sinal (o toque de concluir é de antes, o envio é junto): sem aviso", async () => {
    const cedo = new Date(Date.now() - 7_200_000);
    await prisma.atividadeOs.update({ where: { id: "atC" }, data: { concluidaEm: cedo } });
    escritorio();
    expect((await resumo("osC")).json.desatualizados).toEqual([]);
    expect((await doCliente("osC")).equipamentos.map((e: any) => e.titulo)).toEqual(["Chiller 1"]);
  });
});
