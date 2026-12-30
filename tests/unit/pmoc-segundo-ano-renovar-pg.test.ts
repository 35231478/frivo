/**
 * O SEGUNDO ANO DO PLANO, assunto 1 (renovar), sobre PostgreSQL de verdade e pelas rotas: a prévia do lote, a renovação
 * com os equipamentos que entraram no local, publicar com a ART do contrato, o aviso que some quando a próxima vigência
 * está publicada, nenhuma visita em dobro na virada do ano e a prorrogação. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_pmoc_ano2_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const como = (permissoes = permissoesTotais(), empresaId = "e1") => { sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, op: { id?: string; corpo?: unknown; busca?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/pmocs/${rota}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${op.busca ?? ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id }) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const lote = async (...ids: string[]) => (await chamar("renovacao", "GET", { busca: `?ids=${ids.join(",")}` })).json.planos as any[];

describe.skipIf(!URL_PG)("PMOC, 2º ano: renovar (PostgreSQL real)", () => {
  let prisma: any;
  /** Plano de 2026 publicado, com a mensal no dia 25 (cai em fim de semana em dezembro e postergada para segunda) */
  const plano = async (n: number, extra: Record<string, unknown> = {}) => {
    const c = `c${n}`, u = `u${n}`;
    await prisma.cliente.create({ data: { id: c, empresaId: "e1", nome: `Cliente ${n}`, cpfCnpj: String(n) } });
    await prisma.unidade.create({ data: { id: u, empresaId: "e1", clienteId: c, nome: "Sede" } });
    await prisma.contrato.create({ data: { id: `ct${n}`, empresaId: "e1", clienteId: c, numero: `CT-${n}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", dataInicio: dia("2026-01-01"), dataFim: dia("2026-12-31") } });
    await prisma.equipamento.createMany({ data: [1, 2].map((k) => ({ id: `q${n}${k}`, empresaId: "e1", unidadeId: u, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", patrimonio: `AC-${n}${k}` })) });
    return (await prisma.pmoc.create({ data: {
      empresaId: "e1", clienteId: c, unidadeId: u, contratoId: `ct${n}`, nome: `PMOC 2026 Cliente ${n}`, status: "PUBLICADO", rtNome: "Eng. Paula", rtCrea: "GO-1", artNumero: "111",
      dataInicio: dia("2026-01-01"), dataExpiracao: dia("2026-12-31"), equipamentos: { create: [1, 2].map((k) => ({ equipamentoId: `q${n}${k}` })) },
      cronograma: { create: [{ tipoOsId: "toMensal", dataInicio: dia("2026-01-01"), intervaloMeses: 1, diaExecucao: 26, fimSemana: "POSTERGAR" }] }, ...extra,
    }, select: { id: true } })).id as string;
  };
  const art = async (n: number, termino: string) => {
    const a = await prisma.art.create({ data: { empresaId: "e1", clienteId: `c${n}`, numero: `ART-${n}-${termino.slice(0, 4)}`, inicio: dia("2026-01-01"), termino: dia(termino) }, select: { id: true } });
    await prisma.artItem.create({ data: { empresaId: "e1", artId: a.id, contratoId: `ct${n}` } });
    return a.id as string;
  };
  const renovar = async (id: string, extra = {}) => (await chamar("[id]/renovacao", "POST", { id, corpo: { ...(await lote(id))[0].proposta, ...extra } })).json.id as string;
  const historico = (pmocId: string) => prisma.pmocHistorico.findMany({ where: { pmocId }, orderBy: [{ criadoEm: "asc" }] }).then((l: any[]) => l.map((h) => h.acao));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined; ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "1", email: "c@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" }] });
    await prisma.tipoOs.create({ data: { id: "toMensal", empresaId: "e1", nome: "Preventiva mensal" } });
  }, 180_000);
  afterAll(async () => {
    vi.useRealTimers(); await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-10T15:00:00Z")); como();
    await prisma.ordemServico.deleteMany({}); await prisma.pmoc.deleteMany({}); await prisma.artItem.deleteMany({}); await prisma.art.deleteMany({});
    await prisma.contrato.deleteMany({}); await prisma.equipamento.deleteMany({}); await prisma.unidade.deleteMany({}); await prisma.cliente.deleteMany({});
  });

  it("PRÉVIA do lote: proposta, contrato que acaba antes, equipamento fora do plano e a renovação que já existe; só lê e só da empresa", async () => {
    const a = await plano(1), b = await plano(2);
    await prisma.equipamento.create({ data: { id: "qNovo", empresaId: "e1", unidadeId: "u1", tipo: "CASSETE", marca: "LG", modelo: "K7", patrimonio: "AC-13" } });
    await prisma.equipamento.update({ where: { id: "q12" }, data: { ativo: false } });
    const novo = await renovar(b);
    const [x, y] = await lote(a, b);
    expect(x).toMatchObject({ id: a, proposta: { nome: "PMOC 2027 Cliente 1", dataInicio: "2027-01-01", dataExpiracao: "2027-12-31" }, equipamentos: 1, inativos: 1, novos: 1, renovacao: null, contratoAte: { numero: "CT-1", fim: "2026-12-31" } });
    expect(y).toMatchObject({ novos: 0, renovacao: { id: novo, status: "RASCUNHO" } });
    expect((await lote(novo))[0].faltam).toEqual(["número da ART"]);
    como(permissoesTotais(), "e2");
    expect(await lote(a, b)).toEqual([]);
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await chamar("renovacao", "GET", { busca: `?ids=${a}` })).status).toBe(403);
  });

  it("equipamento que ENTROU: só o marcado, do local do plano e sem outro plano, vai para o plano novo", async () => {
    const a = await plano(1), b = await plano(2);
    await prisma.equipamento.create({ data: { id: "qNovo", empresaId: "e1", unidadeId: "u1", tipo: "CASSETE", marca: "LG", modelo: "K7", patrimonio: "AC-13" } });
    expect((await chamar("[id]/renovacao", "GET", { id: a })).json.novos).toEqual([{ id: "qNovo", rotulo: "AC-13 · LG K7", local: "Sede" }]);
    const novo = await renovar(a, { equipamentosNovos: ["qNovo", "q21", "inventado"] }); // q21 é de outro cliente
    expect((await prisma.pmocEquipamento.findMany({ where: { pmocId: novo } })).map((v: any) => v.equipamentoId).sort()).toEqual(["q11", "q12", "qNovo"]);
    expect((await prisma.pmocEquipamento.findMany({ where: { pmocId: await renovar(b) } }))).toHaveLength(2);
  });

  it("PUBLICAR no lote: a ART do contrato entra quando alcança a vigência; a do ano passado não; e a virada não repete visita", async () => {
    const a = await plano(1);
    await chamar("[id]/prorrogacao", "POST", { id: a, corpo: { dataExpiracao: "2027-01-15" } });
    const novo = await renovar(a);
    await art(1, "2026-12-31");
    expect(await chamar("publicar", "POST", { corpo: { pmocId: novo } })).toMatchObject({ status: 422, json: { erro: "Falta: número da ART." } });
    await prisma.artItem.deleteMany({});
    const nova = await art(1, "2027-12-31");
    expect((await lote(novo))[0].faltam).toEqual([]);
    const r = await chamar("publicar", "POST", { corpo: { pmocId: novo } });
    expect(r).toMatchObject({ status: 200, json: { jaPublicado: false } });
    expect(await prisma.pmoc.findUnique({ where: { id: novo }, select: { status: true, artId: true, artNumero: true } })).toEqual({ status: "PUBLICADO", artId: nova, artNumero: "ART-1-2027" });
    expect((await prisma.pmoc.findUnique({ where: { id: a } })).artNumero).toBe("111"); // o plano que acaba fica com a dele
    const visitas = await prisma.pmocExecucao.findMany({ select: { equipamentoId: true, dataPrevista: true } });
    const porMes = visitas.map((v: any) => `${v.equipamentoId} ${v.dataPrevista.toISOString().slice(0, 7)}`);
    expect(new Set(porMes).size).toBe(porMes.length);
    expect(porMes).toContain("q11 2027-01");
    // repetir não cria nada
    const os = await prisma.ordemServico.count();
    expect((await chamar("publicar", "POST", { corpo: { pmocId: novo } })).json).toMatchObject({ jaPublicado: true });
    expect(await prisma.ordemServico.count()).toBe(os);
  });

  it("AVISO: continua com a renovação em rascunho e some quando ela é publicada; volta se a renovação for inativada", async () => {
    const { contarAvisosPmoc } = await import("@/lib/pmoc-avisos-server"), { planosRenovadosEPublicados } = await import("@/lib/pmoc-renovacao-server");
    const a = await plano(1); await plano(2);
    const novo = await renovar(a); await art(1, "2027-12-31");
    expect(await contarAvisosPmoc("e1")).toEqual({ pmocsVencendo: 2, pmocsExpirados: 0 });
    await chamar("publicar", "POST", { corpo: { pmocId: novo } });
    expect(await contarAvisosPmoc("e1")).toEqual({ pmocsVencendo: 1, pmocsExpirados: 0 });
    expect(await contarAvisosPmoc("e1", new Date("2027-01-05T15:00:00Z"))).toEqual({ pmocsVencendo: 0, pmocsExpirados: 1 });
    expect(await planosRenovadosEPublicados("e1")).toEqual([a]);
    expect(await planosRenovadosEPublicados("e2")).toEqual([]);
    await prisma.pmoc.update({ where: { id: novo }, data: { ativo: false } });
    expect(await contarAvisosPmoc("e1")).toEqual({ pmocsVencendo: 2, pmocsExpirados: 0 });
  });

  it("PRORROGAR: a prévia diz as visitas e o que acaba antes; confirmar muda só a expiração, gera as visitas e fica no histórico", async () => {
    const artId = await art1(), a = await plano(1, { artId });
    async function art1() { await prisma.cliente.create({ data: { id: "cX", empresaId: "e1", nome: "X", cpfCnpj: "99" } }); return (await prisma.art.create({ data: { empresaId: "e1", clienteId: "cX", numero: "111", termino: dia("2026-12-31") }, select: { id: true } })).id; }
    const previa = await chamar("[id]/prorrogacao", "GET", { id: a, busca: "?ate=2027-02-28" });
    // 26/12 é sábado (vai para 28/12); janeiro, terça; fevereiro, sexta
    expect(previa.json).toEqual({
      visitas: ["2026-12-28", "2027-01-26", "2027-02-26"].map((data) => ({ data, servico: "Preventiva mensal" })),
      avisos: ["A ART 111 termina em 31/12/2026, antes da nova expiração.", "O contrato CT-1 termina em 31/12/2026, antes da nova expiração."],
    });
    expect(await prisma.ordemServico.count()).toBe(0);
    expect((await chamar("[id]/prorrogacao", "POST", { id: a, corpo: { dataExpiracao: "2027-02-28" } })).json).toEqual({ dataExpiracao: "2027-02-28", osGeradas: 3 });
    expect((await historico(a)).slice(-1)).toEqual(["Vigência prorrogada"]);
    expect(await chamar("[id]/prorrogacao", "POST", { id: a, corpo: { dataExpiracao: "2027-02-28" } })).toMatchObject({ status: 409, json: { erro: "A nova expiração deve ser depois de 28/02/2027." } });
    como(permissoesTotais(), "e2");
    expect((await chamar("[id]/prorrogacao", "POST", { id: a, corpo: { dataExpiracao: "2027-03-31" } })).status).toBe(404);
  });

  it("PRORROGAR, RENOVAR e PUBLICAR: a semestral de junho e dezembro continua em junho e dezembro, sem repetir visita", async () => {
    await prisma.tipoOs.upsert({ where: { id: "toSemestral" }, create: { id: "toSemestral", empresaId: "e1", nome: "Limpeza semestral" }, update: {} });
    const item = (tipoOsId: string, inicio: string, intervaloMeses: number) => ({ tipoOsId, dataInicio: dia(inicio), intervaloMeses, diaExecucao: 23, fimSemana: "POSTERGAR" });
    const a = await plano(1, { cronograma: { create: [item("toMensal", "2026-01-01", 1), item("toSemestral", "2026-06-01", 6)] } });
    expect((await chamar("[id]/prorrogacao", "POST", { id: a, corpo: { dataExpiracao: "2027-02-28" } })).status).toBe(200);
    const novo = await renovar(a);
    await art(1, "2028-02-29");
    expect((await chamar("publicar", "POST", { corpo: { pmocId: novo } })).status).toBe(200);
    const visitas = await prisma.pmocExecucao.findMany({ where: { equipamentoId: "q11" }, select: { periodo: true, cronograma: { select: { tipoOsId: true } } }, orderBy: { periodo: "asc" } });
    expect(visitas.filter((v: any) => v.cronograma.tipoOsId === "toSemestral").map((v: any) => v.periodo)).toEqual(["2026-12", "2027-06", "2027-12"]);
    expect(new Set(visitas.map((v: any) => v.periodo)).size).toBe(visitas.length);
    expect(visitas.at(-1).periodo).toBe("2028-02");
  });

  it("PRORROGAR com a renovação já publicada é recusado: os dois planos cobririam os mesmos equipamentos", async () => {
    const a = await plano(1), novo = await renovar(a); await art(1, "2027-12-31");
    await chamar("publicar", "POST", { corpo: { pmocId: novo } });
    const r = await chamar("[id]/prorrogacao", "GET", { id: a, busca: "?ate=2027-01-31" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("já está no PMOC 2027 Cliente 1");
  });
});
