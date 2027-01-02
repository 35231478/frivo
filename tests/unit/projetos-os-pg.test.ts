/**
 * Projetos / obras (O-1, PR B) — as OS da obra com rotas reais, Prisma real e PostgreSQL real, relógio parado em
 * 01/12/2026, 12:00 de Brasília. Dados fictícios.
 *  - gerar: a prévia não grava; gerar cria OS de verdade (número, Agendada, atividade no dia ao meio-dia com o tipo da etapa,
 *    a equipe apta); gerar de novo não duplica; os dias de trabalho escolhidos ficam lembrados na obra;
 *  - reagendar: encurtar cancela (com motivo) só o que não começou, estender cria, a data mudada à mão fica;
 *  - cancelar em lote com motivo (e a permissão de cancelar OS); a chave liberada volta a ser gerada;
 *  - ligar e desligar OS avulsa (do mesmo cliente, de uma obra só); a gerada não se desliga;
 *  - a quantidade executada e as OS concluídas alimentam o avanço; a etapa com OS não sai;
 *  - a OS mostra a obra (Central, lista com filtro por obra, app do técnico); "Obras atrasadas" no Painel de Pendências.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-os-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-01T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
/** Quem o cronograma manda avisar (o envio em si está em avisos-uma-vez-pg) */
const avisos = vi.hoisted(() => ({ lista: [] as string[] }));
vi.mock("@/lib/push/eventos", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/eventos")>()),
  notificarOsCancelada: vi.fn(async (_e: string, os: string) => { avisos.lista.push(`cancelada ${os}`); }),
  notificarReagendamento: vi.fn(async (_e: string, a: string) => { avisos.lista.push(`reagendada ${a}`); }),
}));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));
const comoTecnico = () => { sessao.atual = { user: { id: "uLia", name: "Lia Souza (fictícia)", email: "lia@x.exemplo", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "tLia" } }; };

const ROTAS = {
  projetos: "projetos", projeto: "projetos/[id]", situacao: "projetos/[id]/situacao", etapas: "projetos/[id]/etapas", etapa: "projetos/[id]/etapas/[etapaId]",
  os: "projetos/[id]/os", vinculo: "projetos/[id]/os/[vinculoId]", gerar: "projetos/[id]/os/gerar", reagendar: "projetos/[id]/os/reagendar",
  cancelar: "projetos/[id]/os/cancelar", quantidade: "projetos/os/[osId]/quantidade", sync: "tecnico/sync", candidatas: "projetos/[id]/os/candidatas",
} as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; etapaId?: string; vinculoId?: string; osId?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", etapaId: op.etapaId ?? "", vinculoId: op.vinculoId ?? "", osId: op.osId ?? "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Projetos O-1, PR B — as OS da obra (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string;
  const etapaDe = async (extra: Record<string, unknown> = {}) => {
    const r = await chamar("etapas", "POST", { id: obra, corpo: { nome: "Instalação dos aparelhos", peso: 60, dataInicio: "2026-12-01", dataFim: "2026-12-08", equipeId: "eqNorte", tipoOsId: "toInst", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA", ...extra } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const gerar = (etapas: { id: string; frequenciaOs?: string }[], extra: Record<string, unknown> = {}) => chamar("gerar", "POST", {
    id: obra, corpo: { etapas: etapas.map((e) => ({ frequenciaOs: "DIARIA", tipoOsId: "toInst", equipeId: "eqNorte", tecnicoId: null, ...e })), incluiSabado: false, incluiDomingo: false, ...extra },
  });
  const osDaObra = async () => (await chamar("os", "GET", { id: obra })).json.os as any[];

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
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" },
      { id: "uLia", empresaId: "e1", nome: "Lia Souza (fictícia)", email: "lia@x.exemplo", senha: "x", role: "TECNICO" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.create({ data: { id: "u1", empresaId: "e1", clienteId: "c1", nome: "Torre A" } });
    await prisma.tipoOs.create({ data: { id: "toInst", empresaId: "e1", nome: "Instalação", exigeEquipamento: false } });
    const tec = (id: string, nome: string) => prisma.tecnico.create({ data: { id, empresaId: "e1", nome, cpf: id, telefone: "62900000000", competencias: { connect: [{ id: "toInst" }] } } });
    await tec("tLia", "Lia Souza (fictícia)"); await tec("tBeto", "Beto Lima (fictício)");
    await prisma.equipe.create({ data: { id: "eqNorte", empresaId: "e1", nome: "Norte", liderId: "tLia", membros: { connect: [{ id: "tLia" }, { id: "tBeto" }] } } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.numeracao.deleteMany({}); // a obra de cada teste é a OBR-1
    como();
    const r = await chamar("projetos", "POST", { corpo: { titulo: "Sede (fictícia)", clienteId: "c1", unidadeId: "u1", dataInicio: "2026-12-01", dataFim: "2027-03-30", valorFechado: 480000 } });
    obra = r.json.id;
  });

  describe("gerar", () => {
    it("a prévia não grava; gerar cria OS de verdade (Agendada, atividade na hora padrão da agenda, equipe apta) e lembra os dias na obra", async () => {
      const e = await etapaDe();
      const previa = await gerar([{ id: e }]);
      expect(previa.json).toMatchObject({ total: 6, criadas: [], previa: [{ etapaId: e, novas: 6, primeira: "2026-12-01", ultima: "2026-12-08", problema: null }] });
      expect(await prisma.ordemServico.count()).toBe(0);
      const r = await gerar([{ id: e }], { incluiSabado: true, confirmar: true });
      expect(r.status).toBe(201);
      expect(r.json.criadas).toHaveLength(7); // com o sábado (05/12)
      const os = await prisma.ordemServico.findMany({ orderBy: { previsaoConclusao: "asc" }, include: { atividades: { include: { tecnicosEquipe: true } }, historico: true } });
      expect(os[0]).toMatchObject({ status: "AGENDADA", clienteId: "c1", unidadeId: "u1", descricao: "Instalação dos aparelhos — OBR-1 Sede (fictícia)" });
      expect(os[0].numero).toMatch(/^OS-\d+$/);
      expect(os[0].atividades[0]).toMatchObject({ tipoOsId: "toInst", titulo: "Instalação", status: "AGENDADA", tecnicoId: "tLia", equipeId: "eqNorte" });
      // 17/12 ("não pode haver OS sem horário"): 08:00 de Brasília, a hora padrão de fábrica, com hora marcada
      expect(os[0].atividades[0].dataAgendada.toISOString()).toBe("2026-12-01T11:00:00.000Z");
      expect(os[0].atividades[0].semHorario).toBe(false);
      expect(os[0].atividades[0].tecnicosEquipe.map((t: any) => t.tecnicoId)).toEqual(["tBeto"]);
      expect(os[0].historico[0].acao).toBe("OS gerada pela obra");
      expect(os.map((o: any) => o.prazoExecucao.toISOString().slice(0, 10))).toContain("2026-12-05");
      expect(await prisma.projeto.findUnique({ where: { id: obra }, select: { incluiSabado: true, incluiDomingo: true } })).toEqual({ incluiSabado: true, incluiDomingo: false });
    });
    it("quem foi escolhido não pode fazer o tipo de OS: a prévia avisa antes de gerar (a OS nasceria sem técnico)", async () => {
      await prisma.tipoOs.create({ data: { id: "toPressao", empresaId: "e1", nome: "Teste de pressão", exigeEquipamento: false } });
      const e = await etapaDe();
      const apta = await gerar([{ id: e }]);
      expect(apta.json.previa[0].semTecnico ?? null).toBeNull();
      const r = await gerar([{ id: e, tipoOsId: "toPressao" } as any]);
      expect(r.json.previa[0]).toMatchObject({ novas: 6, problema: null });
      expect(r.json.previa[0].semTecnico).toMatch(/Norte|Lia|Beto/);
      const c = await gerar([{ id: e, tipoOsId: "toPressao" } as any], { confirmar: true });
      expect(c.status).toBe(201);
      expect(new Set((await prisma.atividadeOs.findMany({ select: { tecnicoId: true } })).map((a: any) => a.tecnicoId))).toEqual(new Set([null]));
    });
    it("feriado nacional e feriado da empresa não ganham OS; a prévia mostra os dois; o de outra empresa não conta", async () => {
      await prisma.feriado.createMany({ data: [
        { empresaId: "e1", data: new Date("2026-12-29T00:00:00Z"), nome: "Aniversário da cidade (fictício)", todoAno: true },
        { empresaId: "e2", data: new Date("2026-12-28T00:00:00Z"), nome: "De outra empresa (fictício)", todoAno: false },
      ] });
      try {
        const e = await etapaDe({ dataInicio: "2026-12-24", dataFim: "2026-12-30" });
        const previa = await gerar([{ id: e }]);
        expect(previa.json).toMatchObject({ total: 3, feriados: ["2026-12-25", "2026-12-29"], previa: [{ novas: 3, primeira: "2026-12-24", ultima: "2026-12-30" }] });
        await gerar([{ id: e }], { confirmar: true });
        const os = await prisma.ordemServico.findMany({ orderBy: { previsaoConclusao: "asc" }, select: { prazoExecucao: true } });
        expect(os.map((o: any) => o.prazoExecucao.toISOString().slice(0, 10))).toEqual(["2026-12-24", "2026-12-28", "2026-12-30"]);
        const re = await chamar("reagendar", "POST", { id: obra, corpo: { confirmar: false } });
        expect(re.json).toMatchObject({ criar: 0, mover: [], cancelar: [] });
      } finally { await prisma.feriado.deleteMany({}); }
    });
    it("gerar de novo não duplica; mudar a frequência na tela fica na etapa; dois cliques juntos não duplicam", async () => {
      const e = await etapaDe({ dataFim: "2026-12-04" });
      await gerar([{ id: e }], { confirmar: true });
      const de2 = await gerar([{ id: e }], { confirmar: true });
      expect(de2.json.criadas).toEqual([]);
      expect(await prisma.ordemServico.count()).toBe(4);
      const juntos = await Promise.all([gerar([{ id: e, frequenciaOs: "SEMANAL" }], { confirmar: true }), gerar([{ id: e, frequenciaOs: "SEMANAL" }], { confirmar: true })]);
      expect(juntos.map((j) => j.json.criadas.length).sort()).toEqual([0, 1]);
      expect((await prisma.projetoEtapa.findUnique({ where: { id: e } })).frequenciaOs).toBe("SEMANAL");
    });
    it("etapa sem tipo de OS ou sem período não gera e a prévia diz por quê; pede OS › Criar", async () => {
      const e = await etapaDe({ tipoOsId: null, dataInicio: null, dataFim: null });
      const p = await chamar("gerar", "POST", { id: obra, corpo: { etapas: [{ id: e, frequenciaOs: "DIARIA", tipoOsId: null }], incluiSabado: false, incluiDomingo: false } });
      expect(p.json.previa[0].problema).toBe("Sem período");
      so({ projetos: ["visualizar", "editar"], ordens: ["visualizar"] });
      expect((await gerar([{ id: e }], { confirmar: true })).status).toBe(403);
    });
  });

  describe("reagendar e cancelar", () => {
    it("encurtar cancela (com motivo) só o que não começou; a iniciada fica; estender cria; a data mudada à mão fica", async () => {
      const e = await etapaDe({ dataFim: "2026-12-04" });
      await gerar([{ id: e }], { confirmar: true });
      const os = await prisma.ordemServico.findMany({ orderBy: { previsaoConclusao: "asc" }, include: { atividades: true } });
      await prisma.atividadeOs.update({ where: { id: os[3].atividades[0].id }, data: { status: "EM_ANDAMENTO" } });
      await chamar("etapa", "PUT", { id: obra, etapaId: e, corpo: { nome: "Instalação dos aparelhos", peso: 60, dataInicio: "2026-12-01", dataFim: "2026-12-02", equipeId: "eqNorte", tipoOsId: "toInst", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA" } });
      const previa = await chamar("reagendar", "POST", { id: obra, corpo: { confirmar: false } });
      expect(previa.json).toMatchObject({ criar: 0, mover: [], cancelar: [{ numero: os[2].numero, dia: "2026-12-03" }] });
      expect((await chamar("reagendar", "POST", { id: obra, corpo: { confirmar: true } })).json.campos).toEqual({ motivo: "Informe o motivo." });
      expect(avisos.lista).toEqual([]); // a prévia não avisa ninguém
      const r = await chamar("reagendar", "POST", { id: obra, corpo: { confirmar: true, motivo: "Etapa encurtada pelo cliente" } });
      await vi.waitFor(() => expect(avisos.lista).toEqual([`cancelada ${os[2].id}`]));
      expect(r.json.feito).toMatchObject({ movidas: 0, criadas: 0, canceladas: [os[2].numero] });
      const depois = await prisma.ordemServico.findMany({ orderBy: { previsaoConclusao: "asc" }, select: { status: true, historico: { select: { detalhes: true }, orderBy: { criadoEm: "desc" }, take: 1 } } });
      expect(depois.map((o: any) => o.status)).toEqual(["AGENDADA", "AGENDADA", "CANCELADA", "AGENDADA"]);
      expect(depois[2].historico[0].detalhes).toBe("AGENDADA → CANCELADA — Motivo: Etapa encurtada pelo cliente (reagendamento da obra OBR-1).");
      // estender: cria só o que falta (03/12 é gerada de novo: a chave foi liberada pelo cancelamento da obra)
      await chamar("etapa", "PUT", { id: obra, etapaId: e, corpo: { nome: "Instalação dos aparelhos", peso: 60, dataInicio: "2026-12-01", dataFim: "2026-12-07", equipeId: "eqNorte", tipoOsId: "toInst", quantidadePrevista: 50, unidadeQuantidade: "aparelhos", frequenciaOs: "DIARIA" } });
      const ext = await chamar("reagendar", "POST", { id: obra, corpo: { confirmar: true } });
      expect(ext.json.feito.criadas).toBe(2); // 03/12 e 07/12 (04/12 é a iniciada)
    });
    it("cancelar em lote: o impacto, o motivo, a permissão; depois de cancelar, gerar recria", async () => {
      const e = await etapaDe({ dataFim: "2026-12-03" });
      await gerar([{ id: e }], { confirmar: true });
      const imp = await chamar("cancelar", "POST", { id: obra, corpo: { confirmar: false } });
      expect(imp.json.impacto.map((x: any) => x.dia)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
      so({ projetos: ["visualizar", "editar"], ordens: ["visualizar", "editar"] });
      expect((await chamar("cancelar", "POST", { id: obra, corpo: { confirmar: true, motivo: "Obra pausada" } })).status).toBe(403);
      como();
      expect((await chamar("cancelar", "POST", { id: obra, corpo: { confirmar: true, motivo: "x" } })).json.campos.motivo).toContain("mín. 3");
      const r = await chamar("cancelar", "POST", { id: obra, corpo: { confirmar: true, motivo: "Obra pausada pelo cliente" } });
      expect(r.json.feito.canceladas).toHaveLength(3);
      expect(await prisma.ordemServico.count({ where: { status: "CANCELADA" } })).toBe(3);
      expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "OS_CANCELADAS" } })).detalhes).toContain("Motivo: Obra pausada pelo cliente");
      const nova = await gerar([{ id: e }], { confirmar: true });
      expect(nova.json.criadas).toHaveLength(3);
      expect((await osDaObra()).filter((o) => o.status === "CANCELADA")).toHaveLength(3); // as canceladas continuam na obra
    });
  });

  describe("ligar, quantidade e avanço", () => {
    it("liga OS avulsa do mesmo cliente (uma obra só), desliga só a ligada; a gerada não", async () => {
      await prisma.ordemServico.createMany({ data: [
        { id: "osAv", empresaId: "e1", numero: "OS-500", clienteId: "c1", criadoPorId: "uA", descricao: "Avulsa", status: "ABERTA", criadoEm: AGORA },
        { id: "osOutro", empresaId: "e1", numero: "OS-501", clienteId: "c2", criadoPorId: "uA", descricao: "Outro cliente" },
        { id: "osCanc", empresaId: "e1", numero: "OS-502", clienteId: "c1", unidadeId: "u1", criadoPorId: "uA", descricao: "Cancelada", status: "CANCELADA" },
      ] });
      // PRJ-08: a escolha é entre as OS do cliente fora de obra e não canceladas (nada de digitar o número)
      const candidatas = async () => (await chamar("candidatas", "GET", { id: obra })).json.os as any[];
      expect(await candidatas()).toEqual([{ id: "osAv", numero: "OS-500", status: "ABERTA", aberta: "2026-12-01", local: null }]);
      so({ projetos: ["visualizar", "editar"], ordens: ["visualizar"] });
      expect((await chamar("candidatas", "GET", { id: obra })).status).toBe(403);
      como();
      const e = await etapaDe({ dataFim: "2026-12-01" });
      expect((await chamar("os", "POST", { id: obra, corpo: { numero: "os-501" } })).json.campos).toEqual({ numero: "A OS é de outro cliente." });
      expect((await chamar("os", "POST", { id: obra, corpo: { numero: "OS-999" } })).json.campos).toEqual({ numero: "OS não encontrada. Atualize a página." });
      expect((await chamar("os", "POST", { id: obra, corpo: { numero: "500", etapaId: e } })).status).toBe(201);
      expect((await chamar("os", "POST", { id: obra, corpo: { numero: "OS-500" } })).json.campos.numero).toBe("A OS já está na obra OBR-1.");
      expect(await candidatas()).toEqual([]); // já na obra, sai da escolha
      await gerar([{ id: e }], { confirmar: true });
      expect((await candidatas()).map((o) => o.numero)).toEqual([]); // as geradas também já estão na obra
      const lista = await osDaObra();
      const ligada = lista.find((o) => o.numero === "OS-500"), gerada = lista.find((o) => o.origem === "GERADA");
      expect(ligada).toMatchObject({ origem: "VINCULADA", etapa: "Instalação dos aparelhos" });
      expect((await chamar("vinculo", "DELETE", { id: obra, vinculoId: gerada.vinculoId })).status).toBe(409);
      expect((await chamar("vinculo", "DELETE", { id: obra, vinculoId: ligada.vinculoId })).status).toBe(200);
      expect((await osDaObra()).map((o) => o.numero)).not.toContain("OS-500");
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osAv", acao: { in: ["OS ligada à obra", "OS desligada da obra"] } } })).toBe(2);
    });
    it("a quantidade executada e as OS concluídas alimentam o avanço; a etapa com OS não sai", async () => {
      const e1 = await etapaDe({ peso: 50, dataFim: "2026-12-02" }); // 50 aparelhos
      const e2 = await etapaDe({ nome: "Infraestrutura", peso: 50, quantidadePrevista: null, dataFim: "2026-12-02" });
      await gerar([{ id: e1 }, { id: e2 }], { confirmar: true });
      const lista = await osDaObra();
      const [a1] = lista.filter((o) => o.etapaId === e1);
      const [b1, b2] = lista.filter((o) => o.etapaId === e2);
      expect((await chamar("quantidade", "PUT", { osId: a1.osId, corpo: { quantidadeExecutada: "12,5".replace(",", ".") } })).json).toEqual({ mudou: true });
      await prisma.ordemServico.update({ where: { id: b1.osId }, data: { status: "CONCLUIDA" } });
      const p = (await chamar("projeto", "GET", { id: obra })).json;
      expect(p.etapas.map((x: any) => [x.avanco, x.origemAvanco])).toEqual([[25, "QUANTIDADE"], [50, "OS"]]);
      expect(p.avanco).toBe(37.5);
      // A cancelada não conta
      await prisma.ordemServico.update({ where: { id: b2.osId }, data: { status: "CANCELADA" } });
      expect((await chamar("projeto", "GET", { id: obra })).json.etapas[1].avanco).toBe(100);
      // A quantidade: quem só edita OS também informa; sem nenhuma das duas, não
      so({ ordens: ["visualizar", "editar"] });
      expect((await chamar("quantidade", "PUT", { osId: a1.osId, corpo: { quantidadeExecutada: 13 } })).status).toBe(200);
      so({ ordens: ["visualizar"], projetos: ["visualizar"] });
      expect((await chamar("quantidade", "PUT", { osId: a1.osId, corpo: { quantidadeExecutada: 14 } })).status).toBe(403);
      como();
      const r = await chamar("etapa", "DELETE", { id: obra, etapaId: e1 });
      expect([r.status, r.json.erro]).toEqual([409, "A etapa tem 2 OS e não pode ser excluída. Cancele ou desligue as OS antes."]);
    });
  });

  describe("O-2: a quantidade executada informada pelo técnico no app, ao concluir", () => {
    const lote = (operacoes: unknown[]) => chamar("sync", "POST", { corpo: { operacoes } });
    it("vai para a obra com trilha do campo; a fila repetida não grava duas vezes; o escritório corrige com trilha", async () => {
      const e = await etapaDe({ dataFim: "2026-12-01" });
      await gerar([{ id: e }], { confirmar: true });
      const [{ osId }] = await osDaObra();
      const atividadeId = (await prisma.atividadeOs.findFirst({ where: { ordemServicoId: osId } })).id;
      comoTecnico();
      // O cartão leva a unidade e o previsto da etapa (o campo só aparece com quantidade prevista)
      const { meuDia } = await import("@/lib/tecnico/dia");
      expect((await meuDia("e1", "tLia", AGORA)).atividades.find((c: any) => c.osId === osId)?.obra).toMatchObject({ quantidadePrevista: 50, unidade: "aparelhos", quantidadeExecutada: null });
      const ops = [
        { id: randomUUID(), tipo: "iniciar", atividadeId, em: AGORA.toISOString() },
        { id: randomUUID(), tipo: "concluir", atividadeId, em: AGORA.toISOString(), dados: { resumo: "Doze aparelhos e meio instalados", quantidadeObra: 12.5 } },
      ];
      const r = await lote(ops);
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(r.json.resultados.map((x: any) => x.ok), JSON.stringify(r.json)).toEqual([true, true]);
      expect(Number((await prisma.projetoOs.findFirst({ where: { ordemServicoId: osId } })).quantidadeExecutada)).toBe(12.5);
      // A fila reenviada (sem sinal na volta) não repete nada
      expect((await lote(ops)).json.resultados.map((x: any) => x.ok)).toEqual([true, true]);
      const trilha = async () => (await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao: "QUANTIDADE" }, orderBy: { criadoEm: "asc" } })).map((h: any) => [h.usuarioNome, h.detalhes]);
      expect(await trilha()).toEqual([["Lia Souza (fictícia)", expect.stringMatching(/: — → 12,5 aparelhos \(informada no app, ao concluir\)$/)]]);
      expect(await prisma.osHistorico.count({ where: { ordemServicoId: osId, acao: "Quantidade executada na obra" } })).toBe(1);
      expect((await prisma.atividadeOs.findUnique({ where: { id: atividadeId } })).status).toBe("CONCLUIDA");
      // O escritório corrige, com trilha
      como();
      expect((await chamar("quantidade", "PUT", { osId, corpo: { quantidadeExecutada: 13 } })).json).toEqual({ mudou: true });
      expect((await trilha())[1]).toEqual(["Gabriela (fictícia)", expect.stringMatching(/12,5 aparelhos → 13 aparelhos$/)]);
      expect((await chamar("projeto", "GET", { id: obra })).json.etapas[0].avanco).toBe(26);
    });
    it("é opcional e nunca trava: sem quantidade, etapa sem previsto, outra empresa ou obra inativa não gravam e a atividade conclui; número inválido é recusado", async () => {
      const e1 = await etapaDe({ dataFim: "2026-12-01" });
      const e2 = await etapaDe({ nome: "Infraestrutura", quantidadePrevista: null, unidadeQuantidade: null, dataFim: "2026-12-01" });
      await gerar([{ id: e1 }, { id: e2 }], { confirmar: true });
      const lista = await osDaObra();
      const atv = async (etapaId: string) => (await prisma.atividadeOs.findFirst({ where: { ordemServicoId: lista.find((o) => o.etapaId === etapaId).osId } })).id;
      const a1 = await atv(e1), a2 = await atv(e2);
      comoTecnico();
      const concluir = (atividadeId: string, dados: Record<string, unknown>) => lote([{ id: randomUUID(), tipo: "iniciar", atividadeId }, { id: randomUUID(), tipo: "concluir", atividadeId, dados }]);
      const invalida = await lote([{ id: randomUUID(), tipo: "concluir", atividadeId: a1, dados: { quantidadeObra: -1 } }]);
      expect(invalida.json.resultados[0].ok).toBe(false);
      expect((await concluir(a2, { quantidadeObra: 3 })).json.resultados.map((x: any) => x.ok)).toEqual([true, true]);
      expect((await concluir(a1, {})).json.resultados.map((x: any) => x.ok)).toEqual([true, true]);
      expect(await prisma.projetoOs.count({ where: { projetoId: obra, quantidadeExecutada: { not: null } } })).toBe(0);
      expect(await prisma.projetoHistorico.count({ where: { projetoId: obra, acao: "QUANTIDADE" } })).toBe(0);
      const { quantidadeDoCampo } = await import("@/lib/projetos/os-server");
      const os1 = lista.find((o) => o.etapaId === e1).osId;
      expect(await quantidadeDoCampo("e2", os1, 5, "uLia")).toBe(false); // outra empresa
      await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
      expect(await quantidadeDoCampo("e1", os1, 5, "uLia")).toBe(false); // obra inativa: não grava e não estoura
    });
  });

  describe("a OS mostra a obra", () => {
    it("a Central, a lista de OS (com filtro por obra), o app do técnico e as Pendências", async () => {
      const e = await etapaDe({ dataFim: "2026-12-01" });
      await gerar([{ id: e }], { confirmar: true });
      const osId = (await osDaObra())[0].osId;
      const { obraDaOs } = await import("@/lib/projetos/os-server");
      expect(await obraDaOs("e1", osId)).toMatchObject({ numero: "OBR-1", titulo: "Sede (fictícia)", etapa: "Instalação dos aparelhos", quantidadePrevista: 50, unidadeQuantidade: "aparelhos" });
      expect(await obraDaOs("e2", osId)).toBeNull();
      await prisma.ordemServico.create({ data: { id: "osFora", empresaId: "e1", numero: "OS-700", clienteId: "c1", criadoPorId: "uA", descricao: "Fora da obra" } });
      const { whereOrdens } = await import("@/lib/listas/filtros");
      const ids = (await prisma.ordemServico.findMany({ where: whereOrdens("e1", { projetoId: obra, periodo: "todos" }), select: { id: true } })).map((o: any) => o.id);
      expect(ids).toEqual([osId]);
      const { meuDia } = await import("@/lib/tecnico/dia");
      const cartoes = await meuDia("e1", "tLia", AGORA);
      expect(cartoes.atividades.find((c: any) => c.osId === osId)?.obra).toEqual({ numero: "OBR-1", titulo: "Sede (fictícia)", etapa: "Instalação dos aparelhos", quantidadePrevista: 50, unidade: "aparelhos", quantidadeExecutada: null });
      // Pendências: a obra em execução com o fim previsto antes de hoje
      await chamar("situacao", "POST", { id: obra, corpo: { situacao: "APROVADO" } });
      await chamar("situacao", "POST", { id: obra, corpo: { situacao: "EM_EXECUCAO" } });
      const { contarSino } = await import("@/lib/alertas/sino-server");
      const { escopoDoSino } = await import("@/lib/alertas/sino");
      const contar = async (agora: Date) => (await contarSino({ empresaId: "e1", usuarioId: "uA", escopo: escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false }), filtroTecnico: {} as any, agora, painel: true })).foraDoNumero;
      expect(await contar(AGORA)).toMatchObject({ obrasAtrasadas: 0 });
      expect(await contar(new Date("2027-04-02T15:00:00.000Z"))).toMatchObject({ obrasAtrasadas: 1, obraAtrasadaId: obra });
    });
  });
});
