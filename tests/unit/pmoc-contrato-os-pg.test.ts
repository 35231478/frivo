/**
 * DECISÃO C.2 (anotações de 30/11, aprovada): o plano de manutenção ligado a um contrato passa o contrato para as OS.
 * Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - a OS que o cronograma gera já nasce com o contrato do plano;
 *  - ligar o contrato DEPOIS (PUT do plano) leva as OS do plano ainda abertas, com a linha no histórico; a concluída e a
 *    cancelada ficam como foram; a que alguém ligou à mão a outro contrato não muda; trocar e desligar acompanham;
 *  - o plano renovado continua ligado ao mesmo contrato;
 *  - com o contrato na OS: o material de campo enxerga o contrato (contratoDaOs) e a saída de Ativo cancela as OS futuras
 *    e intocadas do plano; a volta a Ativo devolve à agenda as que ainda são futuras (a de data passada e a que alguém
 *    mexeu depois ficam canceladas), com o aviso antes de confirmar;
 *  - o Relatório de manutenções lê as OS do plano (inclusive a antiga, sem o contrato na OS), e o contrato com a
 *    recorrência antiga continua aparecendo como pendente;
 *  - D4 (Edione): o plano segue o contrato. Suspenso pausa (não gera nem reagenda OS; a lista, o aviso e o portal mostram
 *    "Pausado"), cancelado/encerrado encerra, e a volta a Ativo devolve o plano a Vigente;
 *  - o SQL opcional (docs/sql-opcional/pmoc-os-abertas-com-contrato.sql) leva o contrato para as OS abertas dos planos que
 *    já estavam ligados, com a mesma regra, e é idempotente.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-contrato-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_contrato_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-11-12T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = {
  planos: "pmocs", plano: "pmocs/[id]", equipamentos: "pmocs/[id]/equipamentos", cronograma: "pmocs/[id]/cronograma", item: "pmocs/[id]/cronograma/[itemId]",
  futuras: "pmocs/[id]/futuras", enviar: "pmocs/[id]/enviar", renovacao: "pmocs/[id]/renovacao",
  equipamento: "equipamentos/[id]", impactoEquipamento: "equipamentos/[id]/impacto", equipes: "equipes", contratos: "contratos",
  statusContrato: "contratos/[id]/status", impactoContrato: "contratos/[id]/impacto", reagendar: "pmocs/[id]/cronograma/reagendar",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; itemId?: string; corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", itemId: op.itemId ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

const RT = { rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };
const corpo = (extra: Record<string, unknown> = {}) => ({ nome: "PMOC 2027 — Clínica", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", ...RT, ...extra });
const item = (extra: Record<string, unknown> = {}) => ({ tipoOsId: "toMensal", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER", ...extra });

describe.skipIf(!URL_PG)("Decisão C.2: o plano ligado a um contrato passa o contrato para as OS (PostgreSQL real)", () => {
  let prisma: any;
  const rascunho = async (equipamentoIds: string[], extra: Record<string, unknown> = {}) => (await prisma.pmoc.create({ data: {
    empresaId: "e1", clienteId: "c1", unidadeId: "u1", nome: "PMOC 2027 — Clínica", status: "RASCUNHO", ...RT,
    dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"), ...extra,
    equipamentos: { create: equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
  }, select: { id: true } })).id as string;
  const novoItem = async (id: string, extra: Record<string, unknown> = {}) => {
    const r = await chamar("cronograma", "POST", { id, corpo: item(extra) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.cronograma.itens.at(-1).id as string;
  };
  const publicar = (id: string, extra: Record<string, unknown> = {}) => chamar("plano", "PUT", { id, corpo: corpo({ status: "PUBLICADO", ...extra }) });
  /** As atividades das OS do plano, em ordem de data: quem executa */
  type Exec = { dia: string; tecnicoId: string | null; equipeId: string | null; outros: string[]; status: string; osId: string };
  const executores = async (id: string): Promise<Exec[]> => (await prisma.atividadeOs.findMany({
    where: { ordemServico: { pmocExecucoes: { some: { pmocId: id } } } }, orderBy: { dataAgendada: "asc" },
    select: { dataAgendada: true, tecnicoId: true, equipeId: true, status: true, ordemServicoId: true, tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { tecnicoId: "asc" } } },
  })).map((a: any) => ({ dia: a.dataAgendada.toISOString().slice(0, 10), tecnicoId: a.tecnicoId, equipeId: a.equipeId, outros: a.tecnicosEquipe.map((t: any) => t.tecnicoId), status: a.status, osId: a.ordemServicoId }));
  const historicoDaOs = async (osId: string) => (await prisma.osHistorico.findMany({ where: { ordemServicoId: osId }, orderBy: { criadoEm: "asc" }, select: { acao: true, detalhes: true } }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181", email: "c@x.exemplo", celular: "62900002000" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" },
      { id: "u1b", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" },
      { id: "u2", empresaId: "e1", clienteId: "c2", nome: "Delta Matriz" },
    ] });
    await prisma.tipoOs.createMany({ data: [{ id: "toMensal", empresaId: "e1", nome: "Manutenção Preventiva" }, { id: "toQuimica", empresaId: "e1", nome: "Limpeza química" }] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [{ id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" }] });
    const tec = (id: string, nome: string, extra: Record<string, unknown> = {}) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", ...extra } });
    await tec("tRita", "Rita Campos (fictícia)", { competencias: { connect: [{ id: "toMensal" }, { id: "toQuimica" }] } });
    await tec("tLia", "Lia Souza (fictícia)", { competencias: { connect: [{ id: "toMensal" }] } });
    await tec("tBeto", "Beto Lima (fictício)", { competencias: { connect: [{ id: "toMensal" }] } });
    await tec("tSem", "Sem Competência (fictício)");
    await tec("tInativo", "Inativo (fictício)", { ativo: false, competencias: { connect: [{ id: "toMensal" }] } });
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte", liderId: "tLia", membros: { connect: [{ id: "tLia" }, { id: "tBeto" }, { id: "tSem" }] } } });
    await prisma.equipe.create({ data: { id: "eqVazia", empresaId: "e1", nome: "Sem aptos", membros: { connect: [{ id: "tSem" }] } } });
    await prisma.contrato.createMany({ data: [
      { id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-2027-001", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-11-01") },
      { id: "k2", empresaId: "e1", clienteId: "c2", numero: "CT-2027-002", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-11-01") },
      { id: "k3", empresaId: "e1", clienteId: "c1", numero: "CT-2027-003", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-11-01") },
      // a recorrência antiga (não gera mais OS): o relatório ainda mostra o contrato no mês, como "pendente"
      { id: "k4", empresaId: "e1", clienteId: "c2", numero: "CT-2027-004", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-11-01"), recorrencia: true, frequenciaRecorrencia: "MENSAL", diaRecorrencia: 28 },
    ] });
    const eq = (id: string, unidadeId: string, nome: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome });
    await prisma.equipamento.createMany({ data: [eq("q1", "u1", "Split recepção"), eq("q2", "u1", "Split consultório"), eq("q3", "u1b", "Split sala de espera")] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.contrato.updateMany({ data: { status: "ATIVO" } });
    como();
  });

  const osDoPlano = async (id: string) => prisma.ordemServico.findMany({
    where: { pmocExecucoes: { some: { pmocId: id } } }, orderBy: { previsaoConclusao: "asc" },
    select: { id: true, numero: true, status: true, contratoId: true, previsaoConclusao: true },
  });
  const planoPublicado = async (extra: Record<string, unknown> = {}) => {
    const id = await rascunho(["q1"]);
    await novoItem(id, { intervaloMeses: 3 });
    const r = await publicar(id, extra);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    return id;
  };

  it("a OS que o cronograma gera já nasce com o contrato do plano", async () => {
    const id = await planoPublicado({ contratoId: "k1" });
    const os = await osDoPlano(id);
    expect(os.length).toBe(4); // 25/11, 25/02, 25/05, 25/08 dentro da vigência
    expect(os.every((o: any) => o.contratoId === "k1")).toBe(true);
  });

  it("como no Field: com a chave ligada, a OS gerada leva a descrição do contrato; desligada ou sem descrição, sai como sempre", async () => {
    const descricoes = async (dados: Record<string, unknown>) => {
      await prisma.pmoc.deleteMany({}); await prisma.ordemServico.deleteMany({});
      await prisma.contrato.update({ where: { id: "k1" }, data: dados });
      const id = await planoPublicado({ contratoId: "k1" });
      const ids = (await osDoPlano(id)).map((o: any) => o.id);
      return (await prisma.ordemServico.findMany({ where: { id: { in: ids } }, select: { descricao: true } })).map((o: any) => o.descricao as string);
    };
    const texto = "Limpeza de filtros e bandejas. Atender só depois das 18h.";
    const com = await descricoes({ descricaoServicos: texto, replicarDescricaoOs: true });
    expect(com).toHaveLength(4);
    expect(com.every((d: string) => /^.+ — PMOC .+ \(\d{2}\/\d{4}\)\n\n/.test(d) && d.endsWith(texto))).toBe(true);
    for (const dados of [{ descricaoServicos: texto, replicarDescricaoOs: false }, { descricaoServicos: "  ", replicarDescricaoOs: true }])
      expect((await descricoes(dados)).every((d: string) => /\(\d{2}\/\d{4}\)$/.test(d))).toBe(true);
    await prisma.contrato.update({ where: { id: "k1" }, data: { descricaoServicos: null, replicarDescricaoOs: false } });
  });

  it("ligar DEPOIS leva as OS abertas (com histórico); concluída, cancelada e a ligada à mão a outro contrato ficam; trocar e desligar acompanham", async () => {
    const id = await planoPublicado();
    const [a, b, c, d] = await osDoPlano(id);
    expect([a, b, c, d].every((o: any) => o.contratoId === null)).toBe(true);
    await prisma.ordemServico.update({ where: { id: b.id }, data: { status: "CONCLUIDA" } });
    await prisma.ordemServico.update({ where: { id: c.id }, data: { status: "CANCELADA" } });
    await prisma.ordemServico.update({ where: { id: d.id }, data: { contratoId: "k3" } }); // alguém ligou à mão

    expect((await publicar(id, { contratoId: "k1" })).status).toBe(200);
    const contratos = async () => (await osDoPlano(id)).map((o: any) => [o.status, o.contratoId]);
    expect(await contratos()).toEqual([["AGENDADA", "k1"], ["CONCLUIDA", null], ["CANCELADA", null], ["AGENDADA", "k3"]]);
    expect((await historicoDaOs(a.id)).at(-1)).toEqual({ acao: "Contrato ligado pelo plano de manutenção", detalhes: "Plano PMOC 2027 — Clínica: a OS passou para o contrato CT-2027-001." });
    expect((await historicoDaOs(b.id)).some((h: any) => h.acao.startsWith("Contrato"))).toBe(false);

    // salvar de novo sem mudar o vínculo não mexe em nada nem repete o histórico
    expect((await publicar(id, { contratoId: "k1" })).status).toBe(200);
    expect((await historicoDaOs(a.id)).filter((h: any) => h.acao.startsWith("Contrato"))).toHaveLength(1);

    // trocar: só a que estava no contrato de antes vai para o novo
    expect((await publicar(id, { contratoId: "k3" })).status).toBe(200);
    expect(await contratos()).toEqual([["AGENDADA", "k3"], ["CONCLUIDA", null], ["CANCELADA", null], ["AGENDADA", "k3"]]);
    // desligar: as abertas que estavam no contrato do plano ficam sem contrato
    expect((await publicar(id, { contratoId: null })).status).toBe(200);
    expect(await contratos()).toEqual([["AGENDADA", null], ["CONCLUIDA", null], ["CANCELADA", null], ["AGENDADA", null]]);
    expect((await historicoDaOs(a.id)).at(-1)?.acao).toBe("Contrato desligado pelo plano de manutenção");
  });

  it("o plano renovado continua ligado ao mesmo contrato", async () => {
    const id = await planoPublicado({ contratoId: "k1" });
    const ren = await chamar("renovacao", "POST", { id, corpo: { nome: "PMOC 2028 — Clínica", dataInicio: "2027-11-12", dataExpiracao: "2028-11-11" } });
    expect(ren.status, JSON.stringify(ren.json)).toBe(201);
    expect((await prisma.pmoc.findUnique({ where: { id: ren.json.id }, select: { contratoId: true } })).contratoId).toBe("k1");
  });

  it("com o contrato na OS: o material de campo enxerga o contrato e a saída de Ativo cancela as OS futuras e intocadas do plano", async () => {
    const id = await planoPublicado({ contratoId: "k1" });
    await prisma.contrato.update({ where: { id: "k1" }, data: { materiaisCampo: "JUNTO_FATURA", materiaisCampoDesde: new Date("2026-11-01") } });
    const [primeira] = await osDoPlano(id);
    const { contratoDaOs } = await import("@/lib/contratos/materiais-campo-server");
    expect(await contratoDaOs(primeira.id)).toMatchObject({ id: "k1", modo: "JUNTO_FATURA" });

    const { encerrarFinanceiroDoContrato } = await import("@/lib/financeiro-server");
    const r = await encerrarFinanceiroDoContrato("k1", "Contrato suspenso", "uA");
    expect(r.osCanceladas).toBe(4);
    expect((await osDoPlano(id)).every((o: any) => o.status === "CANCELADA")).toBe(true);
    // o plano salvo de novo não ressuscita a OS cancelada (a execução continua contando como gerada)
    expect((await publicar(id, { contratoId: "k1" })).status).toBe(200);
    expect((await osDoPlano(id)).map((o: any) => o.status)).toEqual(["CANCELADA", "CANCELADA", "CANCELADA", "CANCELADA"]);
  });

  it("a volta a Ativo devolve à agenda as OS futuras que a saída cancelou; a de data passada e a mexida depois ficam (com o aviso antes)", async () => {
    const id = await planoPublicado({ contratoId: "k1" });
    const ativoSem = (await chamar("impactoContrato", "GET", { id: "k1", query: "status=ATIVO" })).json;
    expect(ativoSem.avisos).toEqual([]);
    expect((await chamar("statusContrato", "PATCH", { id: "k1", corpo: { status: "SUSPENSO", motivo: "Reforma" } })).status).toBe(200);
    const [nov, fev, mai, ago] = await osDoPlano(id);
    expect([nov, fev, mai, ago].map((o: any) => o.status)).toEqual(["CANCELADA", "CANCELADA", "CANCELADA", "CANCELADA"]);
    expect((await historicoDaOs(fev.id)).at(-1)).toEqual({ acao: "OS cancelada", detalhes: "Contrato suspenso — Reforma" });
    // alguém mexeu na de agosto depois do cancelamento: ela fica como está
    await prisma.osHistorico.create({ data: { ordemServicoId: ago.id, usuarioId: "uA", acao: "Status alterado", detalhes: "CANCELADA → CANCELADA" } });
    // a pausa passou de 25/11: a de novembro já não volta
    vi.setSystemTime(new Date("2026-12-01T15:00:00.000Z"));

    const imp = await chamar("impactoContrato", "GET", { id: "k1", query: "status=ATIVO" });
    expect(imp.json.avisos).toEqual([
      `Voltam para a agenda 2 OS canceladas quando o contrato saiu de Ativo (${fev.numero}, ${mai.numero}).`,
      "1 OS cancelada nesse período já passou da data e fica cancelada.",
    ]);
    expect((await chamar("statusContrato", "PATCH", { id: "k1", corpo: { status: "ATIVO", motivo: "Reforma terminou" } })).status).toBe(200);
    expect((await osDoPlano(id)).map((o: any) => o.status)).toEqual(["CANCELADA", "AGENDADA", "AGENDADA", "CANCELADA"]);
    expect((await historicoDaOs(fev.id)).at(-1)).toEqual({ acao: "OS de volta à agenda", detalhes: "Contrato voltou a ativo — Reforma terminou" });
    // o plano salvo de novo não duplica nada; uma segunda volta não acha mais o que reabrir
    expect((await publicar(id, { contratoId: "k1" })).status).toBe(200);
    expect((await osDoPlano(id)).length).toBe(4);
    const { reabrirOsDoContrato } = await import("@/lib/financeiro-server");
    expect(await reabrirOsDoContrato("k1", "de novo", "uA")).toBe(0);
  });

  it("D4: suspenso pausa o plano (não gera nem reagenda; lista, avisos e portal dizem Pausado), reativado volta, cancelado encerra", async () => {
    const id = await planoPublicado({ contratoId: "k1" });
    // um plano sem contrato do mesmo cliente segue vigente o tempo todo
    const solto = await rascunho(["q3"], { unidadeId: "u1b" });
    await novoItem(solto, { intervaloMeses: 3 });
    expect((await publicar(solto, { unidadeId: "u1b" })).status).toBe(200);
    const { wherePmoc, situacaoPmoc } = await import("@/lib/pmoc");
    const { planosDoPortal } = await import("@/lib/pmoc-portal-server");
    const { motivoSemGerar } = await import("@/lib/pmoc-cronograma");
    const { avisoDoPlano } = await import("@/lib/pmoc-avisos");
    const naLista = async (status: string) => (await prisma.pmoc.findMany({ where: wherePmoc("e1", { status }), select: { id: true } })).map((p: any) => p.id).sort();
    const doPlano = async () => prisma.pmoc.findUnique({ where: { id }, select: { status: true, ativo: true, dataInicio: true, dataExpiracao: true, contrato: { select: { status: true } } } });
    const noPortal = async () => (await planosDoPortal("e1", "c1", { verOS: true, locais: null })).find((p) => p.id === id)!;
    expect(await naLista("VIGENTE")).toEqual([id, solto].sort());
    expect((await noPortal()).situacao).toBe("VIGENTE");

    expect((await chamar("statusContrato", "PATCH", { id: "k1", corpo: { status: "SUSPENSO", motivo: "Reforma" } })).status).toBe(200);
    const p = await doPlano();
    expect(situacaoPmoc(p).status).toBe("PAUSADO");
    expect(motivoSemGerar({ ...p, dataInicio: "2026-11-12", dataExpiracao: "2027-11-11" })).toBe("PAUSADO");
    expect(await naLista("PAUSADO")).toEqual([id]);
    expect(await naLista("VIGENTE")).toEqual([solto]);
    expect(await naLista("VENCENDO")).toEqual([]);
    // reagendar não recria as OS que a suspensão cancelou; salvar o plano também não
    const reag = await chamar("reagendar", "POST", { id });
    expect(reag.status).toBe(409);
    expect(reag.json.erro).toMatch(/^Plano pausado \(contrato suspenso\)/);
    expect((await publicar(id, { contratoId: "k1" })).status).toBe(200);
    expect((await osDoPlano(id)).map((o: any) => o.status)).toEqual(["CANCELADA", "CANCELADA", "CANCELADA", "CANCELADA"]);
    // perto do fim da vigência, o plano pausado não avisa vencimento
    expect(avisoDoPlano(p, 400)).toBeNull();
    const portal = await noPortal();
    expect(portal.situacao).toBe("PAUSADO");
    expect(portal.proximas).toEqual([]);

    // reativado: volta a vigente, as OS futuras voltam e o reagendar funciona
    expect((await chamar("statusContrato", "PATCH", { id: "k1", corpo: { status: "ATIVO", motivo: "Reforma terminou" } })).status).toBe(200);
    expect(situacaoPmoc((await doPlano())).status).toBe("VIGENTE");
    expect((await chamar("reagendar", "POST", { id })).status).toBe(200);
    expect((await osDoPlano(id)).map((o: any) => o.status)).toEqual(["AGENDADA", "AGENDADA", "AGENDADA", "AGENDADA"]);
    expect((await noPortal()).situacao).toBe("VIGENTE");

    // cancelado: encerra o plano (vale mais que a data) e as OS futuras são canceladas
    expect((await chamar("statusContrato", "PATCH", { id: "k1", corpo: { status: "CANCELADO", motivo: "Cliente saiu" } })).status).toBe(200);
    expect(situacaoPmoc((await doPlano())).status).toBe("ENCERRADO");
    expect(await naLista("ENCERRADO")).toEqual([id]);
    expect(await naLista("VIGENTE")).toEqual([solto]);
    expect((await chamar("reagendar", "POST", { id })).status).toBe(409);
    expect((await noPortal()).situacao).toBe("CONTRATO_ENCERRADO");
    expect((await osDoPlano(id)).every((o: any) => o.status === "CANCELADA")).toBe(true);
  });

  it("o Relatório de manutenções lê as OS do plano (até a antiga, sem o contrato na OS); a recorrência antiga aparece como pendente", async () => {
    const id = await planoPublicado({ contratoId: "k1" });
    const [nov] = await osDoPlano(id);
    const { manutencoesDoMes } = await import("@/lib/contratos/relatorio-manutencoes-server");
    let r = await manutencoesDoMes("e1", 2026, 11, AGORA);
    const k1 = r.itens.find((i: any) => i.contratoId === "k1")!;
    expect([k1.origem, k1.os?.id, k1.dataAgendada.slice(0, 10), k1.statusMes]).toEqual(["PLANO", nov.id, "2026-11-25", "EM_ANDAMENTO"]);
    const k4 = r.itens.find((i: any) => i.contratoId === "k4")!;
    expect([k4.origem, k4.os, k4.statusMes]).toEqual(["RECORRENCIA_ANTIGA", null, "PENDENTE"]);
    // dezembro: o plano trimestral não tem manutenção no mês — o k1 não entra
    r = await manutencoesDoMes("e1", 2026, 12, AGORA);
    expect(r.itens.map((i: any) => i.contratoId)).toEqual(["k4"]);
    // a OS antiga do plano (sem o contrato na OS) também é achada, pelo cronograma
    await prisma.ordemServico.update({ where: { id: nov.id }, data: { contratoId: null, status: "CONCLUIDA" } });
    r = await manutencoesDoMes("e1", 2026, 11, AGORA);
    expect(r.itens.find((i: any) => i.contratoId === "k1")).toMatchObject({ statusMes: "CONCLUIDO", os: { id: nov.id } });
    // contrato fora de Ativo sai do relatório; outra empresa não vê nada
    await prisma.contrato.update({ where: { id: "k1" }, data: { status: "SUSPENSO" } });
    expect((await manutencoesDoMes("e1", 2026, 11, AGORA)).itens.some((i: any) => i.contratoId === "k1")).toBe(false);
    expect((await manutencoesDoMes("e2", 2026, 11, AGORA)).itens).toEqual([]);
  });

  it("o Relatório de manutenções conta TODOS os locais do contrato: uma loja feita não conclui a rede", async () => {
    const { manutencoesDoMes, osCitadas, soOsVisiveis, temTecnico } = await import("@/lib/contratos/relatorio-manutencoes-server");
    const doPlano = async (equipamento: string, unidadeId: string) => {
      const id = await rascunho([equipamento], { unidadeId, contratoId: "k1" });
      await novoItem(id, { intervaloMeses: 3 });
      expect((await publicar(id, { unidadeId, contratoId: "k1" })).status).toBe(200);
      return (await osDoPlano(id))[0];
    };
    const sede = await doPlano("q1", "u1"), anexo = await doPlano("q3", "u1b");
    const k1 = async (agora = AGORA) => (await manutencoesDoMes("e1", 2026, 11, agora)).itens.find((i: any) => i.contratoId === "k1")!;
    const resumo = (i: any) => [i.statusMes, i.progresso, i.locaisFeitos, i.locais.map((l: any) => [l.nome, l.statusMes, l.os?.id])];
    expect(resumo(await k1())).toEqual(["EM_ANDAMENTO", 0, 0, [["Anexo Norte", "EM_ANDAMENTO", anexo.id], ["Sede Centro", "EM_ANDAMENTO", sede.id]]]);
    // uma feita: 1 de 2, em andamento; passada a data da outra, o contrato está atrasado
    await prisma.ordemServico.update({ where: { id: sede.id }, data: { status: "CONCLUIDA", responsavelId: "uA" } });
    const meio = await k1();
    expect(resumo(meio)).toEqual(["EM_ANDAMENTO", 50, 1, [["Anexo Norte", "EM_ANDAMENTO", anexo.id], ["Sede Centro", "CONCLUIDO", sede.id]]]);
    expect(resumo(await k1(new Date("2026-12-10T12:00:00Z"))).slice(0, 3)).toEqual(["ATRASADO", 50, 1]);
    // o filtro de colaborador acha a OS de qualquer local; quem não vê a OS não recebe o número dela
    expect([temTecnico(meio, "uA"), temTecnico(meio, "uB")]).toEqual([true, false]);
    expect(osCitadas([meio]).sort()).toEqual([sede.id, anexo.id].sort());
    const [restrito] = soOsVisiveis([meio], new Set([anexo.id]));
    expect(restrito.locais.map((l: any) => [l.statusMes, l.os?.id ?? null])).toEqual([["EM_ANDAMENTO", anexo.id], ["CONCLUIDO", null]]);
    // o chamado aberto na loja que já fez a preventiva não tira a manutenção dela
    const { id: _id, criadoEm: _c, atualizadoEm: _a, ...copia } = await prisma.ordemServico.findUniqueOrThrow({ where: { id: sede.id } });
    const chamado = await prisma.ordemServico.create({ data: { ...copia, id: "chamado-sede", numero: "OS-CH1", chamadoNumero: "CHM-1", tokenPublico: undefined, status: "AGENDADA" } });
    expect(resumo(await k1())).toEqual(resumo(meio));
    await prisma.ordemServico.delete({ where: { id: chamado.id } });
    // as duas feitas: concluído; a cancelada volta a dever
    await prisma.ordemServico.update({ where: { id: anexo.id }, data: { status: "CONCLUIDA" } });
    expect(resumo(await k1()).slice(0, 3)).toEqual(["CONCLUIDO", 100, 2]);
    await prisma.ordemServico.update({ where: { id: anexo.id }, data: { status: "CANCELADA" } });
    expect(resumo(await k1()).slice(0, 3)).toEqual(["EM_ANDAMENTO", 50, 1]);

    // o arquivo exportado: "1 de 2" na linha do contrato e a seção com uma linha por local
    const { OPERACIONAIS } = await import("@/lib/relatorios/operacionais-server");
    const u = { id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } as any;
    const tab = await OPERACIONAIS.manutencoes.tabela(u, { mes: "11", ano: "2026", cliente: "c1" }, AGORA);
    expect(tab.secoes[0].colunas!.map((c) => c.titulo)).toContain("Locais feitos");
    expect(tab.secoes[0].linhas![0].celulas).toContain("1 de 2");
    expect(tab.secoes[0].linhas!.every((l) => l.celulas.length === tab.secoes[0].colunas!.length)).toBe(true);
    expect(tab.secoes[1].linhas!.map((l) => l.celulas.slice(2, 4))).toEqual([["Anexo Norte", "Pendente"], ["Sede Centro", "Concluído"]]);
  });

  it("o equipamento que entra ou sai do plano publicado fica no histórico e avisa que o valor do contrato não mudou", async () => {
    const { avisoDoAditivo, equipamentosNosPlanos } = await import("@/lib/contratos/valor-e-equipamentos-server");
    vi.useRealTimers(); // o histórico grava a hora do banco
    const dia = (mais: number) => new Date(Date.now() + mais * 86_400_000).toISOString().slice(0, 10);
    const vigencia = { dataInicio: dia(0), dataExpiracao: dia(360) };
    const id = await rascunho(["q1"], { contratoId: "k1", dataInicio: new Date(vigencia.dataInicio), dataExpiracao: new Date(vigencia.dataExpiracao) });
    expect((await chamar("equipamentos", "POST", { id, corpo: { equipamentoIds: ["q2"] } })).json.contratoSemMudarValor).toBeNull(); // rascunho: ainda é a montagem
    await novoItem(id, { dataInicio: dia(0) });
    expect((await publicar(id, { contratoId: "k1", ...vigencia })).status).toBe(200);
    expect(await avisoDoAditivo("e1", "k1", new Date())).toBeNull();
    expect((await chamar("equipamentos", "DELETE", { id, query: "equipamentoId=q2" })).json.contratoSemMudarValor).toBe("k1");
    const mais = await chamar("equipamentos", "POST", { id, corpo: { equipamentoIds: ["q1", "q2"] } });
    expect(mais.json.contratoSemMudarValor).toBe("k1");
    const h = await prisma.pmocHistorico.findMany({ where: { pmocId: id, acao: { startsWith: "Equipamento" } }, select: { acao: true, detalhes: true, usuarioId: true } });
    expect(h).toHaveLength(2);
    expect(h).toEqual(expect.arrayContaining([expect.objectContaining({ acao: "Equipamento retirado do plano: saiu das OS futuras", usuarioId: "uA" }), { acao: "Equipamentos adicionados", detalhes: "Split consultório", usuarioId: "uA" }]));
    expect(await avisoDoAditivo("e1", "k1")).toMatchObject({ mudou: "EQUIPAMENTOS" });
    expect(await avisoDoAditivo("e2", "k1")).toBeNull(); // outra empresa
    expect((await equipamentosNosPlanos("e1", "k1"))!.sort()).toEqual(["q1", "q2"]);
    // Sem Contratos, a resposta não fala do contrato
    so({ pmoc: ["visualizar", "editar"] });
    expect((await chamar("equipamentos", "DELETE", { id, query: "equipamentoId=q2" })).json.contratoSemMudarValor).toBeNull();
    como();
    // O valor mudou no mesmo mês: as duas metades estão feitas
    const hist = await prisma.contratoHistoricoStatus.create({ data: { empresaId: "e1", contratoId: "k1", statusAnterior: "ATIVO", statusNovo: "ATIVO", usuarioId: "uA", createdAt: new Date(), motivo: "Valor: R$ 900,00 → R$ 1.080,00, em todas as próximas parcelas (a partir da 2/12)." } });
    expect(await avisoDoAditivo("e1", "k1")).toBeNull();
    // Só o valor: o plano é antigo e ninguém mexeu nos equipamentos
    await prisma.pmocHistorico.deleteMany({ where: { pmocId: id } });
    await prisma.pmoc.update({ where: { id }, data: { criadoEm: new Date(dia(-200)) } });
    expect(await avisoDoAditivo("e1", "k1")).toMatchObject({ mudou: "VALOR", antes: 900, depois: 1080 });
    await prisma.contratoHistoricoStatus.delete({ where: { id: hist.id } });
  });

  it("o Relatório de manutenções com um local só fica como era: sem a lista de locais", async () => {
    await planoPublicado({ contratoId: "k1" });
    const { manutencoesDoMes } = await import("@/lib/contratos/relatorio-manutencoes-server");
    const k1 = (await manutencoesDoMes("e1", 2026, 11, AGORA)).itens.find((i: any) => i.contratoId === "k1")!;
    expect([k1.locais, k1.locaisFeitos, k1.progresso]).toEqual([[], 0, 50]);
  });

  it("o SQL opcional leva o contrato para as OS abertas dos planos que já estavam ligados (mesma regra) e é idempotente", async () => {
    const id = await planoPublicado({ contratoId: "k1" });
    await prisma.pmoc.update({ where: { id }, data: { criadoPorId: "uA" } });
    const [a, b, c, d] = await osDoPlano(id);
    // como antes desta versão: as OS do plano ligado sem o contrato
    await prisma.ordemServico.updateMany({ where: { id: { in: [a.id, b.id, c.id] } }, data: { contratoId: null } });
    await prisma.ordemServico.update({ where: { id: b.id }, data: { status: "CONCLUIDA" } });
    await prisma.ordemServico.update({ where: { id: d.id }, data: { contratoId: "k3" } });
    const arquivo = path.join(RAIZ, "docs/sql-opcional/pmoc-os-abertas-com-contrato.sql");
    const rodar = () => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", "-f", arquivo], {
      env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8",
    });
    const previa = rodar();
    expect(previa.split("\n").filter(Boolean).length).toBe(2); // a prévia lista as duas abertas sem contrato
    const contratos = async () => (await osDoPlano(id)).map((o: any) => [o.status, o.contratoId]);
    expect(await contratos()).toEqual([["AGENDADA", "k1"], ["CONCLUIDA", null], ["AGENDADA", "k1"], ["AGENDADA", "k3"]]);
    expect((await historicoDaOs(a.id)).at(-1)?.acao).toBe("Contrato ligado pelo plano de manutenção");
    expect(rodar().split("\n").filter(Boolean)).toEqual([]); // de novo: nada a fazer
    expect((await historicoDaOs(a.id)).filter((h: any) => h.acao.startsWith("Contrato"))).toHaveLength(1);
  });
});
