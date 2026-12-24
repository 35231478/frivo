/**
 * O SEGUNDO ANO DO PLANO, assunto 2 (a mesa do RT), sobre PostgreSQL de verdade e pelas rotas: os meses de todos os
 * planos do RT, aprovar, devolver com o motivo, reenviar, o que mudou depois da aprovação e as pendências. Sem SQL: a
 * devolução mora no histórico do plano. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import type { LinhaDaMesa } from "@/lib/pmoc-mesa-rt";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_mesa_rt_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const como = (quem: "ana" | "paula" | "marcos" | "beto", permissoes = permissoesTotais()) => {
  const tecnicoId = { ana: null, paula: "rt1", marcos: "rt2", beto: null }[quem];
  sessao.atual = { user: { id: quem, name: quem, email: `${quem}@x.com`, empresaId: quem === "beto" ? "e2" : "e1", role: "OPERADOR", permissoes, tecnicoId } };
};
async function chamar(rota: string, metodo: string, op: { id?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/pmocs/${rota}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const mesa = async () => (await chamar("aprovacoes", "GET")).json as { souRt: boolean; linhas: LinhaDaMesa[] };
const linha = async (id: string, mes: string) => (await mesa()).linhas.find((l) => l.id === `${id}|${mes}`)!;
const devolver = (id: string, mes: string, motivo = "Falta a foto do filtro.") => chamar("[id]/devolucao", "POST", { id, corpo: { mes, motivo } });
const reenviar = (id: string, mes: string, resposta = "Foto incluída.") => chamar("[id]/devolucao", "PUT", { id, corpo: { mes, resposta } });
const aprovar = (id: string, mes: string) => chamar("[id]/aprovacao", "POST", { id, corpo: { mes } });

describe.skipIf(!URL_PG)("PMOC: a mesa do RT (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined; ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "1", email: "c@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: ["ana", "paula", "marcos", "beto"].map((id) => ({ id, empresaId: id === "beto" ? "e2" : "e1", nome: id, email: `${id}@x.com`, senha: "x" })) });
    await prisma.tecnico.createMany({ data: [{ id: "rt1", empresaId: "e1", nome: "Paula Rezende", cpf: "1", telefone: "1", crea: "GO-1" }, { id: "rt2", empresaId: "e1", nome: "Marcos Vieira", cpf: "2", telefone: "2", crea: "GO-2" }] });
    await prisma.tipoOs.create({ data: { id: "toMensal", empresaId: "e1", nome: "Preventiva mensal" } });
    await prisma.cliente.createMany({ data: [1, 2, 3].map((n) => ({ id: `c${n}`, empresaId: "e1", nome: `Cliente ${n}`, cpfCnpj: String(n) })) });
    await prisma.unidade.createMany({ data: [1, 2, 3].map((n) => ({ id: `u${n}`, empresaId: "e1", clienteId: `c${n}`, nome: "Sede" })) });
    await prisma.equipamento.createMany({ data: [1, 2, 3].flatMap((n) => [1, 2].map((k) => ({ id: `q${n}${k}`, empresaId: "e1", unidadeId: `u${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", patrimonio: `AC-${n}${k}` }))) });
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers(); await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  /** p1 e p2 são da Paula, p3 é do Marcos; vigência set–dez/2026; em outubro o q12 do p1 ficou sem acesso */
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-05T15:00:00Z")); como("paula");
    await prisma.ordemServico.deleteMany({}); await prisma.pmoc.deleteMany({});
    for (const n of [1, 2, 3]) {
      await prisma.pmoc.create({ data: {
        id: `p${n}`, empresaId: "e1", clienteId: `c${n}`, unidadeId: `u${n}`, nome: `PMOC ${n}`, status: "PUBLICADO", responsavelTecnicoId: n === 3 ? "rt2" : "rt1", rtNome: n === 3 ? "Marcos Vieira" : "Paula Rezende", rtCrea: "GO-1", artNumero: "1",
        dataInicio: dia("2026-09-01"), dataExpiracao: dia("2026-12-31"), equipamentos: { create: [1, 2].map((k) => ({ equipamentoId: `q${n}${k}` })) }, cronograma: { create: [{ id: `i${n}`, tipoOsId: "toMensal", dataInicio: dia("2026-09-01"), intervaloMeses: 1, diaExecucao: 10, fimSemana: "MANTER" }] },
      } });
      for (const mes of ["2026-09", "2026-10"]) {
        const falta = n === 1 && mes === "2026-10";
        const os = await prisma.ordemServico.create({ data: { empresaId: "e1", clienteId: `c${n}`, unidadeId: `u${n}`, numero: `OS-${n}${mes.slice(5)}`, criadoPorId: "ana", descricao: "Preventiva", status: "CONCLUIDA" }, select: { id: true } });
        const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Preventiva mensal", status: "CONCLUIDA", tecnicoId: "rt1", dataAgendada: new Date(`${mes}-10T13:00:00Z`) }, select: { id: true } });
        await prisma.atividadeEquipamento.createMany({ data: [1, 2].map((k) => (falta && k === 2
          ? { atividadeId: at.id, equipamentoId: `q${n}${k}`, feito: false, observacao: "Sala trancada" }
          : { atividadeId: at.id, equipamentoId: `q${n}${k}`, feito: true, feitoEm: new Date(`${mes}-10T14:00:00Z`) })) });
        await prisma.pmocExecucao.createMany({ data: [1, 2].map((k) => ({ pmocId: `p${n}`, cronogramaId: `i${n}`, equipamentoId: `q${n}${k}`, periodo: mes, dataPrevista: dia(`${mes}-10`), ordemServicoId: os.id })) });
      }
    }
  });

  it("o RT vê os planos dele, só os meses encerrados, com o que não foi feito; o escritório vê todos; outra empresa, nada", async () => {
    const m = await mesa();
    expect(m.souRt).toBe(true);
    expect(m.linhas.map((l) => l.id).sort()).toEqual(["p1|2026-09", "p1|2026-10", "p2|2026-09", "p2|2026-10"]);
    expect(m.linhas.find((l) => l.id === "p1|2026-10")).toMatchObject({ situacao: "PARA_APROVAR", total: 2, realizadas: 1, motivos: ["1 não realizada: Sala trancada"], cliente: "Cliente 1", local: "Sede", rt: "Paula Rezende", souRt: true });
    expect(m.linhas.find((l) => l.id === "p1|2026-10")!.faltas[0]).toMatch(/^OS-110, AC-12 .*: Não realizada: Sala trancada$/);
    como("ana");
    const t = await mesa();
    expect([t.souRt, t.linhas.length, t.linhas.some((l) => l.souRt)]).toEqual([false, 6, false]);
    como("beto");
    expect((await mesa()).linhas).toEqual([]);
    como("ana", montarPermissoes({ ordens: ["visualizar"] }));
    expect((await chamar("aprovacoes", "GET")).status).toBe(403);
  });

  it("DEVOLVER com motivo, REENVIAR com resposta e aprovar: cada passo na mesa, no plano e no histórico", async () => {
    expect(await devolver("p1", "2026-10", " ")).toMatchObject({ status: 400, json: { erro: "Informe o motivo." } });
    expect((await devolver("p1", "2026-10")).status).toBe(200);
    expect(await linha("p1", "2026-10")).toMatchObject({ situacao: "DEVOLVIDO", devolucao: { devolvido: true, motivo: { texto: "Falta a foto do filtro.", por: "paula" }, resposta: null } });
    expect((await linha("p1", "2026-09")).situacao).toBe("PARA_APROVAR"); // só o mês devolvido
    como("ana");
    expect((await chamar("[id]/aprovacao", "GET", { id: "p1" })).json.devolucoes).toEqual([expect.objectContaining({ mes: "2026-10", devolvido: true })]);
    expect((await reenviar("p1", "2026-10")).status).toBe(200);
    expect(await reenviar("p1", "2026-10")).toMatchObject({ status: 409 }); // já reenviado
    expect(await linha("p1", "2026-10")).toMatchObject({ situacao: "PARA_APROVAR", devolucao: { devolvido: false, resposta: { texto: "Foto incluída.", por: "ana" } } });
    como("paula");
    expect((await aprovar("p1", "2026-10")).status).toBe(200);
    expect(await linha("p1", "2026-10")).toMatchObject({ situacao: "APROVADO", devolucao: null });
    // desfeita a aprovação, a devolução antiga não volta
    await chamar("[id]/aprovacao", "DELETE", { id: "p1", corpo: { mes: "2026-10" } });
    expect(await linha("p1", "2026-10")).toMatchObject({ situacao: "PARA_APROVAR", devolucao: null });
    expect((await prisma.pmocHistorico.findMany({ where: { pmocId: "p1" }, orderBy: { criadoEm: "asc" } })).slice(0, 2).map((h: any) => [h.acao, h.detalhes])).toEqual([
      ["Devolveu o mês", "Outubro de 2026: Falta a foto do filtro."], ["Reenviou o mês ao RT", "Outubro de 2026: Foto incluída."],
    ]);
  });

  it("ALTERADO depois da aprovação aparece na mesa; devolver um mês aprovado tira a aprovação", async () => {
    await aprovar("p2", "2026-09");
    const os = await prisma.ordemServico.findFirst({ where: { numero: "OS-209" } });
    await prisma.atividadeEquipamento.updateMany({ where: { equipamentoId: "q21", atividade: { ordemServicoId: os.id } }, data: { observacao: "Filtro trocado" } });
    expect(await linha("p2", "2026-09")).toMatchObject({ situacao: "ALTERADO", alterado: { mudancas: [expect.stringContaining("observação do técnico alterada")] } });
    expect((await devolver("p2", "2026-09", "Explicar a troca do filtro.")).status).toBe(200);
    expect(await linha("p2", "2026-09")).toMatchObject({ situacao: "DEVOLVIDO", aprovacao: null });
    expect(await prisma.pmocAprovacaoMes.findFirst({ where: { pmocId: "p2", mes: "2026-09" }, select: { ativo: true } })).toEqual({ ativo: false });
  });

  it("quem não é o RT do plano não devolve; mês em curso não se devolve; sem editar não se reenvia", async () => {
    como("marcos"); expect((await devolver("p1", "2026-10")).status).toBe(403);
    como("ana"); expect((await devolver("p1", "2026-10")).status).toBe(403);
    como("beto"); expect((await devolver("p1", "2026-10")).status).toBe(404);
    como("paula"); expect((await devolver("p1", "2026-11")).status).toBe(400);
    await devolver("p1", "2026-10");
    como("ana", montarPermissoes({ pmoc: ["visualizar"] })); expect((await reenviar("p1", "2026-10")).status).toBe(403);
  });

  it("PENDÊNCIAS: o devolvido para quem edita; os do último mês para o RT, só onde a aprovação já é usada", async () => {
    const { pendenciasDaMesa } = await import("@/lib/pmoc-mesa-rt-server");
    expect(await pendenciasDaMesa("e1", "rt1", false)).toEqual({ pmocDevolvidos: 0, pmocParaAprovar: 0 });
    await aprovar("p1", "2026-09"); await devolver("p1", "2026-10");
    expect(await pendenciasDaMesa("e1", "rt1", false)).toEqual({ pmocDevolvidos: 0, pmocParaAprovar: 1 }); // o p2; o p1 espera o escritório
    expect(await pendenciasDaMesa("e1", null, true)).toEqual({ pmocDevolvidos: 1, pmocParaAprovar: 0 });
    expect(await pendenciasDaMesa("e2", null, true)).toEqual({ pmocDevolvidos: 0, pmocParaAprovar: 0 });
  });
});
