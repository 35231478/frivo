/**
 * O SEGUNDO ANO DO PLANO, assunto 4 (o mês que não foi feito), sobre PostgreSQL de verdade e pela rota: remarcar o mês de
 * todos os planos do cliente, justificar, a nova visita dos não atendidos, o relatório e a aprovação do RT, permissões e
 * multiempresa. Sem SQL: a justificativa mora no histórico do plano. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import type { MesesDoPlano } from "@/lib/pmoc-mes";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_pmoc_mes_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const sessao = vi.hoisted(() => ({ atual: null as any }));
const avisos = vi.hoisted(() => ({ lista: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/eventos")>()),
  agendarLote: vi.fn(async (fs: (() => Promise<unknown>)[]) => { for (const f of fs) await f(); }),
  notificarOsCancelada: vi.fn(async (_e: string, os: string) => { avisos.lista.push(`cancelada ${os}`); }),
  notificarAtribuicao: vi.fn(async (_a: string, quem: string[]) => { avisos.lista.push(`atribuída ${quem.join(",")}`); }),
}));
const como = (quem: "ana" | "paula" | "beto" = "ana", permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: quem, name: quem, email: `${quem}@x.com`, empresaId: quem === "beto" ? "e2" : "e1", role: "OPERADOR", permissoes, tecnicoId: quem === "paula" ? "rt1" : null } };
};
async function chamar(rota: string, metodo: string, op: { id?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/pmocs/${rota}/route`);
  const req = new NextRequest("https://app.exemplo.com/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const ler = async (id = "p1") => (await chamar("[id]/mes", "GET", { id })).json as MesesDoPlano;
const agir = (corpo: unknown, id = "p1") => chamar("[id]/mes", "POST", { id, corpo });
/** "mês número tipo quantos" */
const linhas = async (id = "p1") => (await ler(id)).visitas.map((v) => `${v.pmocId} ${v.mes} ${v.numero} ${v.tipo} ${v.equipamentos.length}/${v.total}`);

describe.skipIf(!URL_PG)("PMOC: o mês que não foi feito (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined; ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "1", email: "c@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: ["ana", "paula", "beto"].map((id) => ({ id, empresaId: id === "beto" ? "e2" : "e1", nome: id, email: `${id}@x.com`, senha: "x" })) });
    await prisma.tecnico.createMany({ data: [{ id: "rt1", empresaId: "e1", nome: "Paula Rezende", cpf: "1", telefone: "1", crea: "GO-1" }, { id: "t2", empresaId: "e1", nome: "Rafael", cpf: "2", telefone: "2" }] });
    await prisma.tipoOs.create({ data: { id: "toMensal", empresaId: "e1", nome: "Preventiva mensal" } });
    await prisma.cliente.createMany({ data: [1, 3].map((n) => ({ id: `c${n}`, empresaId: "e1", nome: `Cliente ${n}`, cpfCnpj: String(n) })) });
    await prisma.unidade.createMany({ data: [1, 2, 3].map((n) => ({ id: `u${n}`, empresaId: "e1", clienteId: n === 3 ? "c3" : "c1", nome: `Local ${n}` })) });
    await prisma.equipamento.createMany({ data: [1, 2, 3].flatMap((n) => [1, 2].map((k) => ({ id: `q${n}${k}`, empresaId: "e1", unidadeId: `u${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", patrimonio: `AC-${n}${k}` }))) });
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers(); await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  /** p1 e p2 do mesmo cliente (um por local), p3 de outro. Set feito, com o q12 sem acesso no p1; out não foi; nov por vir */
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-05T15:00:00Z")); como(); avisos.lista = [];
    await prisma.osVinculo.deleteMany({}); await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});
    for (const n of [1, 2, 3]) {
      await prisma.pmoc.create({ data: {
        id: `p${n}`, empresaId: "e1", clienteId: n === 3 ? "c3" : "c1", unidadeId: `u${n}`, nome: `PMOC ${n}`, status: "PUBLICADO", responsavelTecnicoId: "rt1", rtNome: "Paula Rezende", rtCrea: "GO-1", artNumero: "A-1",
        dataInicio: dia("2026-09-01"), dataExpiracao: dia("2026-12-31"), equipamentos: { create: [1, 2].map((k) => ({ equipamentoId: `q${n}${k}` })) },
        cronograma: { create: [{ id: `i${n}`, tipoOsId: "toMensal", dataInicio: dia("2026-09-01"), intervaloMeses: 1, diaExecucao: 9 + n, fimSemana: "MANTER" }] },
      } });
      for (const mes of ["2026-09", "2026-10", "2026-11", "2026-12"]) {
        const feito = mes === "2026-09", d = `${mes}-${9 + n}`, id = `os${n}${mes.slice(5)}`;
        await prisma.ordemServico.create({ data: { id, empresaId: "e1", clienteId: n === 3 ? "c3" : "c1", unidadeId: `u${n}`, tipoOsId: "toMensal", origem: "RECORRENTE", periodoRecorrencia: `PMOC ${mes}`, numero: `OS-${n}${mes.slice(5)}`, criadoPorId: "ana", descricao: "Preventiva", status: feito ? "CONCLUIDA" : "AGENDADA" } });
        await prisma.atividadeOs.create({ data: { id: `a${id}`, empresaId: "e1", ordemServicoId: id, tipoOsId: "toMensal", titulo: "Preventiva mensal", status: feito ? "CONCLUIDA" : "AGENDADA", tecnicoId: "t2", dataAgendada: new Date(`${d}T11:00:00Z`) } });
        await prisma.atividadeEquipamento.createMany({ data: [1, 2].map((k) => ({ atividadeId: `a${id}`, equipamentoId: `q${n}${k}`, ...(!feito ? {} : n === 1 && k === 2 ? { feito: false, observacao: "Sala trancada" } : { feito: true, feitoEm: new Date(`${d}T14:00:00Z`) }) })) });
        await prisma.pmocExecucao.createMany({ data: [1, 2].map((k) => ({ pmocId: `p${n}`, cronogramaId: `i${n}`, equipamentoId: `q${n}${k}`, periodo: mes, dataPrevista: dia(d), ordemServicoId: id })) });
      }
    }
  });
  const relatorio = async (mes: string, id = "p1") => {
    const { gerarRelatorioMensal } = await import("@/lib/pmoc-relatorio-mensal-server");
    const r = await gerarRelatorioMensal({ id, empresaId: "e1" }, mes);
    if (!r.ok) throw new Error(r.motivo);
    return r.modelo as any;
  };
  const diaDa = async (os: string) => (await prisma.atividadeOs.findUnique({ where: { id: `a${os}` } })).dataAgendada.toISOString();
  const historico = async (pmocId: string) => (await prisma.pmocHistorico.findMany({ where: { pmocId }, orderBy: { criadoEm: "asc" } })).map((h: any) => `${h.acao} | ${h.detalhes}`);

  it("LÊ o que falta de todos os planos do cliente, com o motivo do técnico; o plano de outro cliente não entra", async () => {
    expect(await linhas()).toEqual(["p1 2026-09 OS-109 NAO_ATENDIDOS 1/2", "p1 2026-10 OS-110 ATRASADA 2/2", "p2 2026-10 OS-210 ATRASADA 2/2", "p1 2026-11 OS-111 POR_VIR 2/2", "p2 2026-11 OS-211 POR_VIR 2/2", "p1 2026-12 OS-112 POR_VIR 2/2", "p2 2026-12 OS-212 POR_VIR 2/2"]);
    const [falta] = (await ler()).visitas;
    expect(falta).toMatchObject({ remarcavel: false, local: "Local 1", servico: "Preventiva mensal", tecnico: "Rafael", hora: "08:00", fimDoPlano: "2026-12-31", equipamentos: [{ id: "q12", motivo: "Sala trancada" }] });
    expect(falta.equipamentos[0].rotulo).toContain("AC-12");
  });

  it("REMARCA O MÊS dos dois planos de uma vez; a hora fica; cada plano guarda a mudança; o cronograma não puxa de volta; a competência é a mesma", async () => {
    const r = await agir({ acao: "remarcar", motivo: "Férias coletivas", visitas: [{ osId: "os110", dia: "2026-11-17" }, { osId: "os210", dia: "2026-11-18" }] });
    expect(r.json).toEqual({ ok: true, resultados: [{ osId: "os110", numero: "OS-110", ok: true }, { osId: "os210", numero: "OS-210", ok: true }] });
    expect([await diaDa("os110"), await diaDa("os210")]).toEqual(["2026-11-17T11:00:00.000Z", "2026-11-18T11:00:00.000Z"]);
    expect(await historico("p1")).toEqual(["Remarcou o mês | Outubro de 2026: OS-110 de 10/10/2026 para 17/11/2026.\nMotivo: Férias coletivas"]);
    expect((await historico("p2"))[0]).toContain("OS-210 de 11/10/2026 para 18/11/2026");
    expect((await chamar("[id]/cronograma/reagendar", "POST", { id: "p1" })).status).toBe(200);
    expect(await diaDa("os110")).toBe("2026-11-17T11:00:00.000Z");
    expect(await linhas()).toContain("p1 2026-10 OS-110 POR_VIR 2/2");
  });

  it("a falha de uma visita não para as outras: a que começou, a de outro cliente e a que não existe voltam com o motivo", async () => {
    await prisma.atividadeOs.update({ where: { id: "aos110" }, data: { status: "EM_ANDAMENTO" } });
    await prisma.ordemServico.update({ where: { id: "os110" }, data: { status: "EM_ANDAMENTO" } });
    const r = await agir({ acao: "remarcar", visitas: ["os110", "os210", "os310", "nada"].map((osId) => ({ osId, dia: "2026-11-20" })) });
    expect(r.json.resultados.map((x: any) => x.ok)).toEqual([false, true, false, false]);
    expect(await diaDa("os310")).toBe("2026-10-12T11:00:00.000Z");
    expect((await agir({ acao: "remarcar", visitas: [{ osId: "os210", dia: "2026-11-04" }] })).status).toBe(400);
  });

  it("JUSTIFICA e cancela: sai no relatório do mês, a conta não muda, o RT é avisado e a justificativa pode ser retirada", async () => {
    como("paula"); expect((await chamar("[id]/aprovacao", "POST", { id: "p1", corpo: { mes: "2026-10" } })).status).toBeLessThan(300); como();
    const antes = await relatorio("2026-10");
    const r = await agir({ acao: "justificar", motivo: "Cliente fechado", observacao: "Recesso de 01/10 · 31/10.", cancelar: true, osIds: ["os110", "os210"] });
    expect(r.json.resultados.every((x: any) => x.ok)).toBe(true);
    expect((await prisma.ordemServico.findMany({ where: { id: { in: ["os110", "os210"] } }, select: { status: true } })).map((o: any) => o.status)).toEqual(["CANCELADA", "CANCELADA"]);
    expect(avisos.lista).toEqual(["cancelada os110", "cancelada os210"]);
    expect(await historico("p1")).toContain("Justificou visita não feita | Outubro de 2026 · OS-110 · Cliente fechado: Recesso de 01/10 · 31/10.");
    const depois = await relatorio("2026-10"), texto = JSON.stringify(depois);
    expect(texto).toContain("Não realizada: cliente fechado"); expect(texto).toContain("Recesso de 01/10 · 31/10.");
    expect(JSON.stringify(antes)).not.toContain("cliente fechado");
    expect(texto).toMatch(/"0%"/);
    const [ap] = (await chamar("[id]/aprovacao", "GET", { id: "p1" })).json.aprovacoes;
    expect(ap.mes).toBe("2026-10"); expect(ap.alterado).toBeTruthy();
    expect((await ler()).visitas.find((v) => v.osId === "os110")).toMatchObject({ tipo: "CANCELADA", justificativa: { motivo: "Cliente fechado", observacao: "Recesso de 01/10 · 31/10." } });
    expect((await agir({ acao: "retirar", osId: "os110" })).status).toBe(200);
    expect(JSON.stringify(await relatorio("2026-10"))).toContain("Não realizada: OS cancelada");
    expect((await agir({ acao: "retirar", osId: "os110" })).status).toBe(409);
  });

  it("justifica sem cancelar: o equipamento sem acesso e a visita atrasada; a que ainda está no prazo não", async () => {
    const r = await agir({ acao: "justificar", motivo: "Sem acesso", osIds: ["os109", "os110", "os111"] });
    expect(r.json.resultados.map((x: any) => x.ok)).toEqual([true, true, false]);
    expect((await prisma.ordemServico.findUnique({ where: { id: "os110" } })).status).toBe("AGENDADA");
    expect(JSON.stringify(await relatorio("2026-10"))).toContain("Atrasada: sem acesso");
    const setembro = JSON.stringify(await relatorio("2026-09"));
    expect(setembro).toContain("Não realizada: sem acesso"); expect(setembro).toContain("Sala trancada"); expect(setembro).toContain('"Realizada"');
    expect((await agir({ acao: "justificar", motivo: "Outro motivo", osIds: ["os110"] })).status).toBe(400);
  });

  it("NOVA VISITA do equipamento sem acesso: OS nova na mesma competência, ligada à primeira; não se repete, nem o cronograma desfaz", async () => {
    await prisma.veiculo.create({ data: { id: "vt2", empresaId: "e1", placa: "TEC2A22", modelo: "Strada" } });
    await prisma.tecnico.update({ where: { id: "t2" }, data: { veiculoId: "vt2" } });
    const r = await agir({ acao: "nova-visita", osId: "os109", dia: "2026-11-17", equipamentoIds: ["q12"] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const id = r.json.resultados[0].osId, nova = await prisma.ordemServico.findUnique({ where: { id }, include: { atividades: { include: { equipamentos: true } } } });
    expect(nova).toMatchObject({ status: "AGENDADA", unidadeId: "u1", clienteId: "c1", tipoOsId: "toMensal", empresaId: "e1" });
    expect(nova.descricao).toContain("Nova visita da OS-109");
    expect(nova.atividades[0]).toMatchObject({ tecnicoId: "t2", veiculoId: "vt2" }); expect(nova.atividades[0].equipamentos.map((e: any) => e.equipamentoId)).toEqual(["q12"]);
    expect(await prisma.pmocExecucao.findMany({ where: { pmocId: "p1", periodo: "2026-09" }, orderBy: { equipamentoId: "asc" }, select: { equipamentoId: true, ordemServicoId: true } })).toEqual([{ equipamentoId: "q11", ordemServicoId: "os109" }, { equipamentoId: "q12", ordemServicoId: id }]);
    expect(await prisma.osVinculo.count({ where: { ordemServicoId: id, vinculadaId: "os109" } })).toBe(1);
    expect(avisos.lista).toEqual(["atribuída t2"]);
    expect((await historico("p1")).at(-1)).toMatch(/^Marcou nova visita \| Setembro de 2026: .* em 17\/11\/2026, no lugar da OS-109 de 10\/09\/2026\.\n.*AC-12.*\nAntes: Sala trancada/);
    expect((await agir({ acao: "nova-visita", osId: "os109", dia: "2026-11-18", equipamentoIds: ["q12"] })).status).toBe(409);
    await chamar("[id]/cronograma/reagendar", "POST", { id: "p1" });
    const depois = await prisma.ordemServico.findUnique({ where: { id }, include: { atividades: true } });
    expect([depois.status, depois.atividades[0].dataAgendada.toISOString().slice(0, 10)]).toEqual(["AGENDADA", "2026-11-17"]);
  });

  it("dois toques ao mesmo tempo em Nova visita criam uma OS só", async () => {
    const rs = await Promise.all([1, 2].map(() => agir({ acao: "nova-visita", osId: "os109", dia: "2026-11-17", equipamentoIds: ["q12"] })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.osVinculo.count()).toBe(1);
  });

  it("VER SÓ OS PRÓPRIOS: a visita de OS que a pessoa não abre não aparece nem muda pelo plano; a dela, sim", async () => {
    const restrito = montarPermissoes({ pmoc: ["visualizar", "editar"], ordens: ["visualizar", "editar", "excluir", "verSoProprios"] });
    await prisma.ordemServico.update({ where: { id: "os210" }, data: { vendedorId: "ana" } });
    await prisma.ordemServico.updateMany({ where: { id: { not: "os210" } }, data: { vendedorId: null, criadoPorId: "paula" } });
    como("ana", restrito);
    expect((await ler()).visitas.map((v) => v.osId)).toEqual(["os210"]);
    const j = await agir({ acao: "justificar", motivo: "Cliente fechado", cancelar: true, osIds: ["os110", "os210"] });
    expect(j.json.resultados.map((r: { osId: string; ok: boolean }) => [r.osId, r.ok])).toEqual([["os110", false], ["os210", true]]);
    expect((await prisma.ordemServico.findUnique({ where: { id: "os110" } })).status).not.toBe("CANCELADA");
    expect((await agir({ acao: "remarcar", visitas: [{ osId: "os110", dia: "2026-11-20" }] })).json.resultados[0].ok).toBe(false);
    expect((await agir({ acao: "nova-visita", osId: "os109", dia: "2026-11-20", equipamentoIds: ["q12"] })).status).toBe(404);
    como();
    expect((await agir({ acao: "justificar", motivo: "Cliente fechado", osIds: ["os110"] })).status).toBe(200);
    como("ana", restrito);
    expect((await agir({ acao: "retirar", osId: "os110" })).status).toBe(409);
  });

  it("PERMISSÕES e MULTIEMPRESA", async () => {
    como("ana", montarPermissoes({ pmoc: ["visualizar"] }));
    expect(await ler()).toMatchObject({ podeEditar: false, podeCancelar: false });
    expect((await agir({ acao: "retirar", osId: "os110" })).status).toBe(403);
    como("ana", montarPermissoes({ pmoc: ["visualizar", "editar"] }));
    expect((await agir({ acao: "remarcar", visitas: [{ osId: "os110", dia: "2026-11-20" }] })).status).toBe(403);
    como("ana", montarPermissoes({ pmoc: ["visualizar", "editar"], ordens: ["visualizar", "editar"] }));
    expect((await agir({ acao: "justificar", motivo: "Cliente fechado", cancelar: true, osIds: ["os110"] })).status).toBe(403);
    expect((await agir({ acao: "justificar", motivo: "Cliente fechado", osIds: ["os110"] })).status).toBe(200);
    como("beto");
    expect((await chamar("[id]/mes", "GET", { id: "p1" })).status).toBe(404);
    for (const corpo of [{ acao: "remarcar", visitas: [{ osId: "os110", dia: "2026-11-20" }] }, { acao: "justificar", motivo: "Sem acesso", osIds: ["os110"] }, { acao: "retirar", osId: "os110" }, { acao: "nova-visita", osId: "os109", dia: "2026-11-20", equipamentoIds: ["q12"] }]) expect((await agir(corpo)).status).toBe(404);
  });
});
