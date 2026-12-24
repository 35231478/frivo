/**
 * O SEGUNDO ANO DO PLANO, assunto 5 (o fiscal na porta), sobre PostgreSQL de verdade e pelas rotas: ?local= no documento e
 * no relatório do mês (escritório e portal), a cerca do Usuário de local (D-21) e a tela de Documentos filtrada por local.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_pmoc_local_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`), AGORA = new Date("2026-11-12T15:00:00Z");
const sessao = vi.hoisted(() => ({ equipe: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.equipe) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
const equipe = (empresaId = "e1", permissoes = permissoesTotais()) => { sessao.equipe = { user: { id: "ana", name: "Ana", email: "ana@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } }; };
/** Sem locais = o administrador do cliente; com locais = o Usuário de local */
const contato = (locais: string[] | null, clienteId = "c1") => {
  sessao.portal = { user: { id: "k1", name: "Contato", empresaId: "e1", clienteId, papel: locais ? "LOCAL" : "ADMINISTRADOR", locais: locais ?? [], trocarSenha: false, permissoes: { verOS: true, verDocumentos: true, verEquipamentos: true } } };
};
async function pdf(rota: string, query: string, id = "p1") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod.GET(new NextRequest(`https://app.exemplo.com/x?${query}`), { params: Promise.resolve({ id }) });
  const ok = (res.headers.get("content-type") ?? "").includes("pdf");
  return { status: res.status, texto: ok ? await textoDoPdf(new Uint8Array(await res.arrayBuffer())) : "", nome: decodeURIComponent(res.headers.get("content-disposition") ?? "") };
}
const DOC = "pmocs/[id]/documento", MES = "pmocs/[id]/relatorio-mensal", tags = (t: string) => ["AC-1", "AC-2", "AC-3"].filter((x) => t.includes(x));

describe.skipIf(!URL_PG)("PMOC: o documento de um local (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined; ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "1", email: "c@x.exemplo" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.exemplo" }] });
    await prisma.usuario.create({ data: { id: "ana", empresaId: "e1", nome: "Ana", email: "ana@x.exemplo", senha: "x" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Preventiva mensal" } });
    await prisma.cliente.createMany({ data: ["c1", "c2"].map((id) => ({ id, empresaId: "e1", nome: `Rede ${id}`, cpfCnpj: id })) });
    await prisma.unidade.createMany({ data: [1, 2, 3, 4].map((n) => ({ id: `u${n}`, empresaId: "e1", clienteId: n === 4 ? "c2" : "c1", nome: `Unidade ${n}`, logradouro: `Rua ${n}`, numero: "10", cidade: "Goiânia", estado: "GO" })) });
    await prisma.equipamento.createMany({ data: [1, 2, 3].map((n) => ({ id: `q${n}`, empresaId: "e1", unidadeId: `u${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", patrimonio: `AC-${n}` })) });
    // O plano é gravado na Unidade 1 e cobre a 1 e a 2; a Unidade 3 tem equipamento, mas fora do plano
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2026", status: "PUBLICADO", rtNome: "Paula Rezende", rtCrea: "GO-1", artNumero: "A-1", dataInicio: dia("2026-09-01"), dataExpiracao: dia("2026-12-31"),
      equipamentos: { create: [{ equipamentoId: "q1" }, { equipamentoId: "q2" }] }, cronograma: { create: [{ id: "i1", tipoOsId: "to1", dataInicio: dia("2026-09-01"), intervaloMeses: 1, diaExecucao: 10, fimSemana: "MANTER" }] },
    } });
    for (const n of [1, 2]) {
      await prisma.ordemServico.create({ data: { id: `os${n}`, empresaId: "e1", clienteId: "c1", unidadeId: `u${n}`, tipoOsId: "to1", numero: `OS-10${n}`, criadoPorId: "ana", status: "CONCLUIDA", dataConclusao: new Date("2026-10-10T14:00:00Z"), descricao: "x" } });
      await prisma.atividadeOs.create({ data: { id: `a${n}`, empresaId: "e1", ordemServicoId: `os${n}`, tipoOsId: "to1", titulo: "Preventiva", status: "CONCLUIDA", dataAgendada: new Date("2026-10-10T11:00:00Z") } });
      await prisma.atividadeEquipamento.create({ data: { atividadeId: `a${n}`, equipamentoId: `q${n}`, feito: true, feitoEm: new Date("2026-10-10T13:00:00Z") } });
      await prisma.pmocExecucao.create({ data: { pmocId: "p1", cronogramaId: "i1", equipamentoId: `q${n}`, periodo: "2026-10", dataPrevista: dia("2026-10-10"), ordemServicoId: `os${n}` } });
    }
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers(); await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA); equipe(); contato(null); });

  it("escritório: o documento e o relatório do mês, inteiros e de um local; local fora do plano, de outro cliente ou inválido = 404", async () => {
    const inteiro = await pdf(DOC, "inline=1"), dois = await pdf(DOC, "inline=1&local=u2");
    expect(tags(inteiro.texto)).toEqual(["AC-1", "AC-2"]); expect(inteiro.texto).not.toContain("1 dos 2 locais");
    expect(tags(dois.texto)).toEqual(["AC-2"]); expect(dois.texto).toContain("Unidade 2, 1 dos 2 locais do plano"); expect(dois.texto).toContain("Rua 2, 10"); expect(dois.texto).toContain("Paula Rezende");
    expect(dois.nome).toContain("PMOC 2026 - Unidade 2");
    const mes = await pdf(MES, "mes=2026-10&local=u2"), todo = await pdf(MES, "mes=2026-10");
    expect(["OS-101", "OS-102"].map((x) => [todo.texto.includes(x), mes.texto.includes(x)])).toEqual([[true, false], [true, true]]);
    for (const l of ["u3", "u4", "..%2Fx"]) for (const r of [DOC, MES]) expect((await pdf(r, `mes=2026-10&local=${l}`)).status, `${r} ${l}`).toBe(404);
  });
  it("outra empresa e quem não vê o PMOC não abrem o documento do local", async () => {
    equipe("e2"); expect((await pdf(DOC, "local=u2")).status).toBe(404);
    equipe("e1", montarPermissoes({ os: ["visualizar"] })); expect((await pdf(DOC, "local=u2")).status).toBe(403);
  });
  it("portal: o administrador abre o de qualquer local; o Usuário de local só o do dele, e sem o registro do mês (D-21)", async () => {
    const P = `portal/${DOC}`, R = `portal/${MES}`;
    expect(tags((await pdf(P, "local=u2")).texto)).toEqual(["AC-2"]);
    expect((await pdf(R, "mes=2026-10&local=u2")).texto).toContain("OS-102");
    contato(["u2"]);
    expect(tags((await pdf(P, "local=u2")).texto)).toEqual(["AC-2"]);
    expect([(await pdf(P, "local=u1")).status, (await pdf(P, "local=u3")).status, (await pdf(R, "mes=2026-10&local=u1")).status, (await pdf(R, "mes=2026-10&local=u2")).status]).toEqual([404, 404, 404, 404]);
    // O Usuário do local em que o plano está gravado recebe o registro do mês só do local dele, mesmo sem pedir
    contato(["u1"]); const mes = (await pdf(R, "mes=2026-10")).texto;
    expect(["OS-101", "OS-102"].map((x) => mes.includes(x))).toEqual([true, false]);
    // O documento também: sem pedir local, vem só o dele; quem responde pelos dois recebe o plano inteiro
    expect(tags((await pdf(P, "")).texto)).toEqual(["AC-1"]);
    contato(["u2"]); expect(tags((await pdf(P, "")).texto)).toEqual(["AC-2"]);
    contato(["u1", "u2"]); expect(tags((await pdf(P, "")).texto)).toEqual(["AC-1", "AC-2"]);
    contato(null, "c2"); expect((await pdf(P, "local=u2")).status).toBe(404);
  });
  it("a tela de Documentos filtrada por local: só o plano que cobre o local, com as visitas dele", async () => {
    const { planosDoPortal } = await import("@/lib/pmoc-portal-server");
    const ler = async (soLocal?: string, locais: string[] | null = null) => (await planosDoPortal("e1", "c1", { verOS: true, locais, comDocumentoDeOutroLocal: true, soLocal }, AGORA))
      .map((p) => [p.id, (p.locais ?? []).map((l) => `${l.unidadeId}${l.temDocumento ? "*" : ""}`).join(","), (p.feitas ?? []).map((o) => o.numero).sort().join(","), !!p.soDocumento]);
    expect(await ler()).toEqual([["p1", "u1*,u2*", "OS-101,OS-102", false]]);
    expect(await ler("u2")).toEqual([["p1", "u2*", "OS-102", false]]);
    expect(await ler("u3")).toEqual([]);
    expect(await ler("u2", ["u2"])).toEqual([["p1", "u2*", "", true]]);
    // As visitas dos outros locais não aparecem para o Usuário do local do plano; quem responde por dois vê os dois
    expect(await ler(undefined, ["u1"])).toEqual([["p1", "u1*", "OS-101", false]]);
    await prisma.equipamento.update({ where: { id: "q3" }, data: { pmocs: { create: { pmocId: "p1" } } } });
    expect(await ler(undefined, ["u2", "u3"])).toEqual([["p1", "u2*,u3*", "", true]]);
    await prisma.pmocEquipamento.deleteMany({ where: { equipamentoId: "q3" } });
    // A ART anexada vai no fim do documento: o cartão do Usuário de local não diz que falta o arquivo
    const art = async () => (await planosDoPortal("e1", "c1", { verOS: true, locais: ["u2"], comDocumentoDeOutroLocal: true }, AGORA)).map((p) => [p.temArt, p.artNoDocumento]);
    expect(await art()).toEqual([[false, false]]);
    await prisma.pmoc.update({ where: { id: "p1" }, data: { artArquivoNome: "art.pdf" } }); expect(await art()).toEqual([[false, true]]);
    await prisma.pmoc.update({ where: { id: "p1" }, data: { artArquivoNome: null } });
  });
});
