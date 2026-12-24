/**
 * O SEGUNDO ANO DO PLANO, assunto 3 (a troca de RT no meio do ano), sobre PostgreSQL de verdade e pelas rotas: o
 * documento dos meses antigos fica igual, cada RT aprova os meses dele, e a troca de vários planos. Sem SQL: a troca mora no
 * histórico do plano. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import type { LinhaDaMesa } from "@/lib/pmoc-mesa-rt";
import { ACAO_TROCA_RT } from "@/lib/pmoc-troca-rt";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_troca_rt_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const como = (quem: "ana" | "paula" | "marcos" | "beto", permissoes = permissoesTotais()) => {
  const tecnicoId = { ana: null, paula: "rt1", marcos: "rt2", beto: null }[quem];
  sessao.atual = { user: { id: quem, name: quem, email: `${quem}@x.com`, empresaId: quem === "beto" ? "e2" : "e1", role: "OPERADOR", permissoes, tecnicoId } };
};
async function chamar(rota: string, metodo: string, op: { id?: string; corpo?: unknown; busca?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/pmocs/${rota}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.busca ?? ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const mesa = async () => (await chamar("aprovacoes", "GET")).json as { souRt: boolean; linhas: LinhaDaMesa[] };
const aprovar = (id: string, mes: string) => chamar("[id]/aprovacao", "POST", { id, corpo: { mes } });

type Plano = { id: string; artId?: string | null; artNumero?: string | null };
const trocar = async (planos: Plano[], extra: Record<string, unknown> = {}) => { como("ana"); return chamar("troca-rt", "POST", { corpo: { tecnicoId: "rt2", desde: "2026-11-01", planos, ...extra } }); };

describe.skipIf(!URL_PG)("PMOC: a troca do RT no meio do ano (PostgreSQL real)", () => {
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
    await prisma.ordemServico.deleteMany({}); await prisma.pmoc.deleteMany({}); await prisma.art.deleteMany({});
    await prisma.tecnico.updateMany({ data: { ativo: true } });
    await prisma.art.createMany({ data: [["artA", "c1", "rt1", "A-1"], ["artB", "c1", "rt2", "B-1"], ["artC", "c2", "rt2", "B-2"]].map(([id, clienteId, responsavelTecnicoId, numero]) => ({ id, empresaId: "e1", clienteId, responsavelTecnicoId, numero, termino: dia("2026-12-31") })) });
    for (const n of [1, 2, 3]) {
      await prisma.pmoc.create({ data: {
        id: `p${n}`, empresaId: "e1", clienteId: `c${n}`, unidadeId: `u${n}`, nome: `PMOC ${n}`, status: "PUBLICADO", responsavelTecnicoId: n === 3 ? "rt2" : "rt1", rtNome: n === 3 ? "Marcos Vieira" : "Paula Rezende", rtCrea: "GO-1", artNumero: n === 1 ? "A-1" : "1", artId: n === 1 ? "artA" : null,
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

  const modelo = async (id: string, mes: string) => {
    const { gerarRelatorioMensal } = await import("@/lib/pmoc-relatorio-mensal-server");
    const r = await gerarRelatorioMensal({ id, empresaId: "e1" }, mes);
    if (!r.ok) throw new Error(r.motivo);
    return r.modelo;
  };
  const campo = (m: { identificacao: { rotulo: string; valor: string }[] }, rotulo: string) => m.identificacao.find((c) => c.rotulo === rotulo)?.valor;

  it("O DOCUMENTO DOS MESES ANTIGOS NÃO MUDA: setembro e outubro iguais por inteiro; novembro sai com o novo RT, a ART nova e quem respondia antes", async () => {
    await aprovar("p1", "2026-09");
    const antes = [await modelo("p1", "2026-09"), await modelo("p1", "2026-10")];
    expect((await trocar([{ id: "p1", artId: "artB" }], { desde: "2026-11-04", motivo: "Desligamento." })).json).toEqual({ resultados: [{ id: "p1", ok: true }] });
    expect([await modelo("p1", "2026-09"), await modelo("p1", "2026-10")]).toEqual(antes);
    expect(antes[0].assinaturas.aprovacao).toContain("Aprovado no sistema por Paula Rezende");
    const nov = await modelo("p1", "2026-11");
    expect([campo(nov, "Responsável Técnico"), campo(nov, "ART nº"), campo(nov, "Responsável até 03/11/2026")]).toEqual(["Marcos Vieira · CREA GO-2", "B-1", "Paula Rezende · CREA GO-1 · ART nº A-1"]);
    expect(nov.assinaturas.rt).toEqual(["Marcos Vieira", "Responsável Técnico · CREA GO-2", "ART nº B-1"]);
    const { carregarDocumento } = await import("@/lib/pmoc-documento-server"), { montarDocumento } = await import("@/lib/pmoc-documento");
    const doc = montarDocumento((await carregarDocumento({ id: "p1", empresaId: "e1" }))!.dados).identificacao.find((g) => g.grupo === "Responsabilidade técnica")!;
    expect(doc.campos.map((c) => c.valor)).toEqual(expect.arrayContaining(["Marcos Vieira", "B-1", "Paula Rezende · CREA GO-1 · ART nº A-1"]));
  });

  it("o relatório da OS fica com o RT e a ART do mês dela", async () => {
    const { SELECT_PMOC_DA_OS, pmocDaOs } = await import("@/lib/pmoc-rt-relatorio");
    const daOs = async () => pmocDaOs(await prisma.ordemServico.findFirst({ where: { numero: "OS-110" }, select: SELECT_PMOC_DA_OS }));
    const antes = await daOs();
    await trocar([{ id: "p1", artId: "artB" }]);
    expect(antes).toEqual({ nome: "PMOC 1", rtNome: "Paula Rezende", rtCrea: "GO-1", artNumero: "A-1" });
    expect(await daOs()).toEqual(antes);
  });

  it("QUEM APROVA: cada RT os meses dele; quem saiu da empresa passa os dele para o RT de agora, com o nome de quem aprovou", async () => {
    await trocar([{ id: "p1", artId: "artB" }]);
    como("marcos"); expect((await aprovar("p1", "2026-10")).status).toBe(403);
    expect((await mesa()).linhas.map((l) => l.id).sort()).toEqual(["p3|2026-09", "p3|2026-10"]);
    como("paula"); expect((await mesa()).linhas.map((l) => l.id).sort()).toEqual(["p1|2026-09", "p1|2026-10", "p2|2026-09", "p2|2026-10"]);
    expect((await aprovar("p1", "2026-09")).json.texto).toContain("Paula Rezende · CREA GO-1");
    vi.setSystemTime(new Date("2026-12-05T15:00:00Z"));
    expect((await aprovar("p1", "2026-11")).status).toBe(403);
    como("marcos"); expect((await chamar("[id]/aprovacao", "GET", { id: "p1" })).json).toMatchObject({ souRt: true, meus: expect.arrayContaining(["2026-11"]) });
    expect((await aprovar("p1", "2026-11")).json.texto).toContain("Marcos Vieira");
    await prisma.tecnico.update({ where: { id: "rt1" }, data: { ativo: false } });
    expect((await aprovar("p1", "2026-10")).json.texto).toContain("Marcos Vieira");
    como("ana");
    expect((await chamar("troca-rt", "GET", { busca: "?responsaveis=p1" })).json.responsaveis).toMatchObject([
      { de: "2026-11-01", ate: "2026-12-31", nome: "Marcos Vieira", artNumero: "B-1", meses: 1, aprovados: 1 }, { de: "2026-09-01", ate: "2026-10-31", nome: "Paula Rezende", artNumero: "A-1", meses: 2, aprovados: 2 }]);
  });

  it("VÁRIOS: sem a ART do novo, com a ART de outro RT ou com mês já aprovado pelo anterior, só aquele plano fica; os outros trocam", async () => {
    await aprovar("p2", "2026-10");
    const r = await trocar([{ id: "p1", artId: "artB" }, { id: "p2", artId: "artC" }, { id: "p3", artNumero: "Z" }, { id: "nada", artNumero: "Z" }], { desde: "2026-10-15" });
    expect(r.json.resultados).toEqual([{ id: "p1", ok: true }, { id: "p2", ok: false, erro: expect.stringMatching(/^Outubro de 2026 já foi aprovado por Paula Rezende\./) },
      { id: "p3", ok: false, erro: "Este já é o responsável técnico do plano." }, { id: "nada", ok: false, erro: expect.stringContaining("não encontrado") }]);
    expect((await trocar([{ id: "p2" }])).json.resultados[0].erro).toBe("Falta o número da ART do novo responsável.");
    expect((await trocar([{ id: "p1", artId: "artB" }], { tecnicoId: "rt1" })).json.resultados[0].erro).toBe("A ART B-1 é de outro responsável técnico.");
    expect((await trocar([{ id: "p2", artId: "artC" }], { desde: "2026-11-20" })).json.resultados[0].erro).toBe("Use a data de hoje ou uma anterior.");
    expect(await prisma.pmoc.findUnique({ where: { id: "p2" }, select: { responsavelTecnicoId: true, artNumero: true } })).toEqual({ responsavelTecnicoId: "rt1", artNumero: "1" });
    como("beto"); expect((await chamar("troca-rt", "GET")).json.planos).toEqual([]);
    expect((await chamar("troca-rt", "POST", { corpo: { tecnicoId: "rt2", desde: "2026-11-01", planos: [{ id: "p2", artNumero: "Z" }] } })).status).toBe(404);
  });

  it("pela Identificação também fica guardado; o histórico mostra o texto sem a marca; o rascunho troca sem ART e sem período", async () => {
    const p = await prisma.pmoc.findUnique({ where: { id: "p1" } }); como("ana");
    const r = await chamar("[id]", "PUT", { id: "p1", corpo: { nome: p.nome, clienteId: "c1", unidadeId: "u1", status: "PUBLICADO", dataInicio: "2026-09-01", dataExpiracao: "2026-12-31", responsavelTecnicoId: "rt2", rtNome: "Marcos Vieira", rtCrea: "GO-2", artId: "artB" } });
    expect(r.status).toBe(200);
    expect(campo(await modelo("p1", "2026-10"), "Responsável Técnico")).toBe("Paula Rezende · CREA GO-1");
    const { historicoDoPlano } = await import("@/lib/pmoc-documento-server");
    const h = (await historicoDoPlano("p1", "e1"))!.filter((x) => x.acao === ACAO_TROCA_RT);
    expect(h).toHaveLength(1);
    expect(h[0].detalhes).toBe("A partir de 05/11/2026: Marcos Vieira · CREA GO-2 · ART nº B-1\nAntes: Paula Rezende · CREA GO-1 · ART nº A-1");
    await prisma.pmoc.update({ where: { id: "p2" }, data: { status: "RASCUNHO" } });
    expect((await trocar([{ id: "p2" }])).json.resultados).toEqual([{ id: "p2", ok: true }]);
    expect(await prisma.pmocHistorico.count({ where: { pmocId: "p2", acao: ACAO_TROCA_RT } })).toBe(0);
  });
});
