/**
 * PMOC — OCORRÊNCIAS AUTOMÁTICAS, de ponta a ponta sobre PostgreSQL real (rotas reais: a OS do escritório, o app do
 * técnico pela fila de sincronização, o portal, as ocorrências do plano e o "Trazer do período"). Dados fictícios.
 *
 *  1. A "Atenção" do checklist (app) em equipamento coberto por plano vigente vira ocorrência: origem APP, OS,
 *     atividade, texto do item + observação, a foto, Média, Aberta; reenvio offline não duplica; corrigir para
 *     conforme desfaz a que o escritório ainda não viu (a vista fica); fora do plano, nada.
 *  2. A OS corretiva/chamado vira uma ocorrência por equipamento coberto: nasce Aberta com o problema relatado,
 *     Em andamento quando a OS inicia, Resolvida (data e o que foi feito) quando conclui; cancelada sai (fica na
 *     trilha); a preventiva do cronograma e a recorrente de contrato não geram; o escritório editou: o texto não é
 *     sobrescrito; mexeu na situação: ela não segue mais a OS; manual já ligada à OS e equipamento: não duplica.
 *  3. Trazer do período: prévia + criação com confirmação, sem duplicar; o sino: só automática nova Alta/Crítica.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-ocorrencias-auto-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { PNG, dataUrl } from "./pmoc-pdf-util";

// Relógio fixo ao meio-dia de Brasília (15h UTC) do dia de HOJE no Brasil, andando normalmente (shouldAdvanceTime):
// as datas do teste são montadas uma vez ("hoje", "agora") e comparadas depois com o relógio. Rodando perto da
// meia-noite, o dia virava no meio da rodada e o teste falhava (falha de calendário, não do código).
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_oc_auto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
// O relógio de verdade: o banco grava `criado_em` pelo relógio dele (o Prisma não vê o relógio falso do teste), e a
// data da ocorrência vem da abertura da OS. As datas do plano são relativas a hoje (o teste vale em qualquer dia).
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const hojeBr = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const HOJE = hojeBr();
const diasDeHoje = (n: number) => new Date(dia(HOJE).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const INICIO = diasDeHoje(-150), FIM = diasDeHoje(180);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const escritorio = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const tecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, json: tipo.includes("json") ? await res.json() : null };
}
const ROTAS = ["ordens", "ordens/[id]", "tecnico/sync", "pmocs/[id]/ocorrencias", "pmocs/[id]/ocorrencias/[ocorrenciaId]", "pmocs/[id]/ocorrencias/periodo"];

describe.skipIf(!URL_PG)("PMOC — ocorrências automáticas (PostgreSQL real)", () => {
  let prisma: any;
  const ocorrencias = (where: Record<string, unknown> = {}) => prisma.pmocOcorrencia.findMany({ where, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
  const historico = async (acao: string) => (await prisma.pmocHistorico.findMany({ where: { pmocId: "p1", acao }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((h: any) => h.detalhes);
  /** Uma operação da fila do app (o id é o da operação: reenviar o mesmo id é o reenvio offline) */
  const sync = (op: Record<string, unknown>, id: string = randomUUID()) => {
    tecnico();
    return chamar("tecnico/sync", "POST", {}, { operacoes: [{ id, em: new Date().toISOString(), ...op }] });
  };
  /** Uma OS corretiva pelo escritório (rota real), com o técnico e os equipamentos */
  const novaOs = async (descricao: string, equipamentoIds: string[], extra: Record<string, unknown> = {}) => {
    escritorio();
    const r = await chamar("ordens", "POST", {}, { clienteId: "c1", unidadeId: "un1", descricao, equipamentoIds, execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" }, ...extra });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const atividadeId = (await prisma.atividadeOs.findFirst({ where: { ordemServicoId: r.json.id } })).id as string;
    return { osId: r.json.id as string, atividadeId };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(ROTAS.map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await Promise.all([import("@/lib/relatorio-server"), import("@/lib/os/sincronizar-status"), import("@/lib/pmoc-ocorrencias-auto-server")]);

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Gelo Norte (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.com" }] });
    // Sem exigir equipamento: a conclusão não depende do checklist completo (o foco aqui é a ocorrência)
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" }, { id: "uT", empresaId: "e1", nome: "João", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000", competencias: { connect: { id: "tpCorr" } } } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" }, { id: "cE2", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "2" }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "uE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" }] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.createMany({ data: [
      { id: "i1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Limpeza dos filtros", ordem: 0 },
      { id: "i2", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Dreno e bandeja", ordem: 1 },
      { id: "i3", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Pressão de sucção", ordem: 2, tipoResposta: "MEDICAO", unidade: "psi", valorMin: 60, valorMax: 80 },
      { id: "i4", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Isolamento térmico", ordem: 3 },
      // O ΔT do ar é calculado das duas temperaturas (ninguém digita): fora da faixa também vira ocorrência
      { id: "i5", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Temperatura de insuflamento", ordem: 4, tipoResposta: "MEDICAO", unidade: "°C", grandeza: "INSUFLAMENTO", valorMin: 10, valorMax: 16 },
      { id: "i6", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Temperatura de retorno", ordem: 5, tipoResposta: "MEDICAO", unidade: "°C", grandeza: "RETORNO" },
      { id: "i7", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Diferença de temperatura do ar (ΔT)", ordem: 6, tipoResposta: "MEDICAO", unidade: "°C", grandeza: "DELTA_T", valorMin: 8, valorMax: 14 },
    ] });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "M1", nome });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e1", nome: "Outro cliente (fictício)", cpfCnpj: "3" } });
    await prisma.equipamento.createMany({ data: [eq("eqA", "Split recepção"), eq("eqB", "Split consultório"), eq("eqC", "Split almoxarifado (fora do plano)"),
      eq("eqD", "Split do plano que ainda não começou"), { ...eq("eqE", "Split inativo"), ativo: false },
      { id: "eqE2", empresaId: "e2", unidadeId: "uE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "X", modelo: "Y", nome: "Da outra" }] });
    // O plano vigente (de 150 dias atrás a 180 dias à frente) cobre A e B; C não está em plano nenhum
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC 2026/2027 — Sede", status: "PUBLICADO", dataInicio: dia(INICIO), dataExpiracao: dia(FIM),
      equipamentos: { create: [{ equipamentoId: "eqA" }, { equipamentoId: "eqB" }, { equipamentoId: "eqE" }] },
    } });
    // Um plano que só começa amanhã (cobre D)
    await prisma.pmoc.create({ data: { id: "p2", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC que ainda não começou", status: "PUBLICADO", dataInicio: dia(diasDeHoje(1)), dataExpiracao: dia(FIM), equipamentos: { create: [{ equipamentoId: "eqD" }] } } });
    await prisma.pmoc.create({ data: { id: "pE2", empresaId: "e2", clienteId: "cE2", unidadeId: "uE2", nome: "Da outra", status: "PUBLICADO", dataInicio: dia(INICIO), dataExpiracao: dia(FIM), equipamentos: { create: [{ equipamentoId: "eqE2" }] } } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { escritorio(); });

  describe("2. a OS corretiva ou o chamado", () => {
    let osId: string, atividadeId: string;

    it("aberta: uma ocorrência por equipamento COBERTO (o fora do plano não), Aberta, com o problema relatado e a gravidade da prioridade; vai ao sino", async () => {
      ({ osId, atividadeId } = await novaOs("Split pingando água no piso da recepção.", ["eqA", "eqB", "eqC"], { prioridade: "ALTA" }));
      const os = await prisma.ordemServico.findUnique({ where: { id: osId } });
      const oc = await ocorrencias({ ordemServicoId: osId });
      expect(oc.map((o: any) => [o.equipamentoId, o.origem, o.situacao, o.gravidade, o.descricao, o.pmocId, o.vistaEm, iso(o.data)])).toEqual([
        ["eqA", "OS", "ABERTA", "ALTA", "Split pingando água no piso da recepção.", "p1", null, HOJE],
        ["eqB", "OS", "ABERTA", "ALTA", "Split pingando água no piso da recepção.", "p1", null, HOJE],
      ]);
      expect(await historico("Ocorrência registrada pela OS")).toHaveLength(2);
      expect((await historico("Ocorrência registrada pela OS"))[0]).toContain(os.numero);
      // O sino: automática nova, Alta → conta (a mais recente leva ao plano)
      const { contarOcorrenciasNovas } = await import("@/lib/pmoc-ocorrencias-auto-server");
      expect(await contarOcorrenciasNovas("e1")).toMatchObject({ ocorrenciasNovas: 2, ocorrenciaNovaPmocId: "p1" });
      expect((await contarOcorrenciasNovas("e2")).ocorrenciasNovas).toBe(0);
      // A tela recebe a origem, a OS e o selo "Nova"
      const lista = (await chamar("pmocs/[id]/ocorrencias", "GET", { id: "p1" })).json.ocorrencias;
      expect(lista.map((o: any) => [o.origem, o.ordemServico?.numero, o.nova])).toEqual([["OS", os.numero, true], ["OS", os.numero, true]]);
    });

    it("idempotente: recalcular de novo (a mesma OS, sem mudança) não duplica nem grava trilha", async () => {
      const { sincronizarOcorrenciasDaOs } = await import("@/lib/pmoc-ocorrencias-auto-server");
      await Promise.all([sincronizarOcorrenciasDaOs(osId, "e1"), sincronizarOcorrenciasDaOs(osId, "e1"), sincronizarOcorrenciasDaOs(osId, "e1")]);
      expect(await ocorrencias({ ordemServicoId: osId })).toHaveLength(2);
      expect(await historico("Ocorrência registrada pela OS")).toHaveLength(2);
      expect(await historico("Situação da ocorrência pela OS")).toEqual([]);
    });

    it("a OS inicia (o técnico, pelo app): Em andamento; o escritório edita o texto de uma e resolve a outra à mão", async () => {
      expect((await sync({ tipo: "iniciar", atividadeId })).status).toBe(200);
      expect((await prisma.ordemServico.findUnique({ where: { id: osId } })).status).toBe("EM_ANDAMENTO");
      const [a, b] = await ocorrencias({ ordemServicoId: osId });
      expect([a.situacao, b.situacao]).toEqual(["EM_ANDAMENTO", "EM_ANDAMENTO"]);
      expect(await historico("Situação da ocorrência pela OS")).toHaveLength(2);
      // com os nomes da tela, não os do banco
      expect((await historico("Situação da ocorrência pela OS")).map((h: any) => (h.detalhes ?? h).split(": ")[1])).toEqual(["Aberta → Em andamento", "Aberta → Em andamento"]);
      escritorio();
      const r = await chamar("pmocs/[id]/ocorrencias/[ocorrenciaId]", "PUT", { id: "p1", ocorrenciaId: a.id }, {
        data: HOJE, equipamentoId: "eqA", ordemServicoId: osId, descricao: "Vazamento no dreno da evaporadora (texto do escritório).", gravidade: "CRITICA", situacao: "EM_ANDAMENTO",
      });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const editada = await prisma.pmocOcorrencia.findUnique({ where: { id: a.id } });
      expect([!!editada.vistaEm, editada.situacaoManual, editada.gravidade]).toEqual([true, false, "CRITICA"]);
      expect((await chamar("pmocs/[id]/ocorrencias/[ocorrenciaId]", "PATCH", { id: "p1", ocorrenciaId: b.id }, { situacao: "RESOLVIDA", resolvidaEm: HOJE, resolucao: "Resolvido pelo escritório." })).status).toBe(200);
      expect((await prisma.pmocOcorrencia.findUnique({ where: { id: b.id } })).situacaoManual).toBe(true);
      // Vistas: saem do sino
      const { contarOcorrenciasNovas } = await import("@/lib/pmoc-ocorrencias-auto-server");
      expect((await contarOcorrenciasNovas("e1")).ocorrenciasNovas).toBe(0);
    });

    it("a OS conclui: Resolvida com a data e o que foi feito (o resumo); o texto do escritório fica; a que ele resolveu à mão não muda", async () => {
      const r = await sync({ tipo: "concluir", atividadeId, dados: { resumo: "Dreno desobstruído e bandeja higienizada." } });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await prisma.ordemServico.findUnique({ where: { id: osId } })).status).toBe("CONCLUIDA");
      const [a, b] = await ocorrencias({ ordemServicoId: osId });
      expect([a.situacao, iso(a.resolvidaEm), a.resolucao, a.descricao, a.gravidade]).toEqual(["RESOLVIDA", HOJE, "Dreno desobstruído e bandeja higienizada.", "Vazamento no dreno da evaporadora (texto do escritório).", "CRITICA"]);
      expect([b.situacao, iso(b.resolvidaEm), b.resolucao]).toEqual(["RESOLVIDA", HOJE, "Resolvido pelo escritório."]);
    });

    it("a OS reaberta à mão volta a ocorrência que segue a OS para Em andamento (sem a resolução); a manual fica", async () => {
      escritorio();
      const r = await chamar("ordens/[id]", "PUT", { id: osId }, { status: "EM_ANDAMENTO" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const [a, b] = await ocorrencias({ ordemServicoId: osId });
      expect([a.situacao, a.resolvidaEm, a.resolucao]).toEqual(["EM_ANDAMENTO", null, null]);
      expect(b.situacao).toBe("RESOLVIDA");
    });

    it("cancelada: as automáticas saem (ficam nas Excluídas e na trilha); reaberta, a que o escritório não viu volta", async () => {
      const { osId: x } = await novaOs("Barulho estranho na condensadora.", ["eqA"]);
      expect(await ocorrencias({ ordemServicoId: x, ativo: true })).toHaveLength(1);
      escritorio();
      expect((await chamar("ordens/[id]", "DELETE", { id: x }, { motivo: "Duplicada" })).status).toBe(200);
      expect((await ocorrencias({ ordemServicoId: x })).map((o: any) => o.ativo)).toEqual([false]);
      expect((await historico("Ocorrência retirada (OS cancelada)"))).toHaveLength(1);
      const r = await chamar("ordens/[id]", "PUT", { id: x }, { status: "ABERTA" });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await ocorrencias({ ordemServicoId: x })).map((o: any) => [o.ativo, o.situacao])).toEqual([[true, "ABERTA"]]);
      expect(await historico("Ocorrência de volta (OS reaberta)")).toHaveLength(1);
    });

    it("não gera: equipamento fora de plano; a preventiva do cronograma; a recorrente de contrato; plano de outra empresa; não duplica a manual ligada à OS", async () => {
      const { sincronizarOcorrenciasDaOs } = await import("@/lib/pmoc-ocorrencias-auto-server");
      const { osId: so } = await novaOs("Revisão no almoxarifado", ["eqC"]);
      expect(await ocorrencias({ ordemServicoId: so })).toEqual([]);
      const base = { empresaId: "e1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", equipamentoId: "eqA", descricao: "Preventiva" };
      await prisma.ordemServico.createMany({ data: [
        { ...base, id: "osPrev", numero: "OS-900", origem: "RECORRENTE", periodoRecorrencia: "PMOC:2026-11" },
        { ...base, id: "osContrato", numero: "OS-901", origem: "RECORRENTE", periodoRecorrencia: "2026-11" },
        { ...base, id: "osManual", numero: "OS-902", descricao: "Troca do capacitor" },
      ] });
      await sincronizarOcorrenciasDaOs("osPrev", "e1");
      await sincronizarOcorrenciasDaOs("osContrato", "e1");
      expect(await ocorrencias({ ordemServicoId: { in: ["osPrev", "osContrato"] } })).toEqual([]);
      // O escritório já ligou uma ocorrência à mão à mesma OS e equipamento
      escritorio();
      expect((await chamar("pmocs/[id]/ocorrencias", "POST", { id: "p1" }, { data: HOJE, equipamentoId: "eqA", ordemServicoId: "osManual", descricao: "Capacitor estufado", gravidade: "MEDIA", situacao: "ABERTA" })).status).toBe(201);
      await sincronizarOcorrenciasDaOs("osManual", "e1");
      expect((await ocorrencias({ ordemServicoId: "osManual" })).map((o: any) => o.origem)).toEqual(["MANUAL"]);
      // Plano que ainda não começou; equipamento do plano mas inativo; OS de outro cliente com equipamento do plano (dado inconsistente)
      await prisma.ordemServico.createMany({ data: [
        { ...base, id: "osNaoComecou", numero: "OS-904", equipamentoId: "eqD", descricao: "Ruído" },
        { ...base, id: "osInativo", numero: "OS-905", equipamentoId: "eqE", descricao: "Ruído" },
        { ...base, id: "osOutroCliente", numero: "OS-906", clienteId: "c2", descricao: "Ruído" },
      ] });
      await sincronizarOcorrenciasDaOs("osNaoComecou", "e1");
      await sincronizarOcorrenciasDaOs("osInativo", "e1");
      await sincronizarOcorrenciasDaOs("osOutroCliente", "e1");
      expect(await ocorrencias({ ordemServicoId: { in: ["osNaoComecou", "osInativo", "osOutroCliente"] } })).toEqual([]);
      // Outra empresa: a OS de e1 nunca usa o plano de e2 (e vice-versa)
      await sincronizarOcorrenciasDaOs(osId, "e2");
      expect(await ocorrencias({ pmocId: "pE2" })).toEqual([]);
    });

    it("cancelada e reaberta: a que o escritório já tinha mexido NÃO volta sozinha (fica nas Excluídas)", async () => {
      const { osId: y } = await novaOs("Cheiro de queimado na evaporadora.", ["eqB"]);
      const [o] = await ocorrencias({ ordemServicoId: y });
      escritorio();
      expect((await chamar("pmocs/[id]/ocorrencias/[ocorrenciaId]", "PUT", { id: "p1", ocorrenciaId: o.id }, { data: HOJE, equipamentoId: "eqB", ordemServicoId: y, descricao: "Cheiro de queimado (escritório).", gravidade: "ALTA", situacao: "ABERTA" })).status).toBe(200);
      expect((await chamar("ordens/[id]", "DELETE", { id: y }, { motivo: "Engano" })).status).toBe(200);
      expect((await chamar("ordens/[id]", "PUT", { id: y }, { status: "ABERTA" })).status).toBe(200);
      expect((await ocorrencias({ ordemServicoId: y })).map((x: any) => x.ativo)).toEqual([false]);
    });

    it("o chamado do portal de equipamento coberto também vira ocorrência (origem OS), Média por padrão", async () => {
      const { sincronizarOcorrenciasDaOs } = await import("@/lib/pmoc-ocorrencias-auto-server");
      await prisma.ordemServico.create({ data: { id: "osPortal", numero: "OS-903", empresaId: "e1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", equipamentoId: "eqB",
        descricao: "Ar não gela", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO", chamadoAbertoEm: new Date(`${diasDeHoje(-2)}T13:00:00Z`) } });
      await sincronizarOcorrenciasDaOs("osPortal", "e1");
      expect((await ocorrencias({ ordemServicoId: "osPortal" })).map((o: any) => [o.origem, o.equipamentoId, o.gravidade, o.situacao, iso(o.data)])).toEqual([["OS", "eqB", "MEDIA", "ABERTA", diasDeHoje(-2)]]);
    });
  });

  describe("1. a Atenção do checklist (app)", () => {
    let atividadeId: string;
    const resposta = (dados: Record<string, unknown>, equipamentoId = "eqA", itemId = "i1", id?: string) => sync({ tipo: "resposta", atividadeId, equipamentoId, itemId, dados }, id);
    const doItem = (itemId = "i1", equipamentoId = "eqA") => prisma.pmocOcorrencia.findMany({ where: { atividadeId, equipamentoId, checklistResposta: { itemId } } });

    beforeAll(async () => {
      // A preventiva do cronograma (não vira ocorrência pela OS): o que o técnico acha nela, vira
      const { osId, atividadeId: at } = await novaOs("Preventiva de novembro", ["eqA", "eqC"]);
      await prisma.pmocOcorrencia.deleteMany({ where: { ordemServicoId: osId } });
      await prisma.ordemServico.update({ where: { id: osId }, data: { origem: "RECORRENTE", periodoRecorrencia: "PMOC:2026-11" } });
      atividadeId = at;
      expect((await sync({ tipo: "iniciar", atividadeId })).status).toBe(200);
    });

    it("Atenção em equipamento coberto: a ocorrência APP (OS, atividade, item, Média, Aberta, do técnico); a observação e a foto chegam depois", async () => {
      expect((await resposta({ status: "ATENCAO" })).status).toBe(200);
      let [o] = await doItem();
      expect([o.origem, o.gravidade, o.situacao, o.descricao, o.criadoPorId, !!o.ordemServicoId, o.vistaEm, o.anexo]).toEqual(["APP", "MEDIA", "ABERTA", "Limpeza dos filtros: Atenção", "uT", true, null, null]);
      expect(await historico("Ocorrência registrada pelo app")).toEqual(["Split recepção: Limpeza dos filtros: Atenção"]);
      await resposta({ observacao: "Filtro rasgado, precisa trocar." });
      await sync({ tipo: "foto", atividadeId, equipamentoId: "eqA", dados: { dataUrl: dataUrl(PNG, "image/png"), itemId: "i1", clientId: randomUUID() } });
      [o] = await doItem();
      expect([o.descricao, o.anexoTipo, o.anexoNome]).toEqual(["Limpeza dos filtros: Atenção — Filtro rasgado, precisa trocar.", "image/png", "foto-limpeza-dos-filtros.png"]);
    });

    it("offline: o mesmo envio de novo (e outro envio com a mesma resposta) não duplica", async () => {
      const id = randomUUID();
      await resposta({ status: "ATENCAO" }, "eqA", "i2", id);
      await resposta({ status: "ATENCAO" }, "eqA", "i2", id); // a fila reenviou
      await resposta({ status: "ATENCAO" }, "eqA", "i2");     // o técnico tocou de novo
      expect(await doItem("i2")).toHaveLength(1);
      expect(await prisma.syncOperacao.count({ where: { id } })).toBe(1);
    });

    it("corrigida para conforme antes de concluir: a que o escritório não viu é desfeita (trilha); a vista fica", async () => {
      await resposta({ status: "OK" }, "eqA", "i2");
      expect(await doItem("i2")).toEqual([]);
      expect(await historico("Ocorrência desfeita (a resposta voltou a conforme)")).toEqual(["Dreno e bandeja: Atenção"]);
      // Atenção de novo: nasce outra; o escritório mexe (vista); corrigir agora não desfaz
      await resposta({ status: "ATENCAO" }, "eqA", "i2");
      const [o] = await doItem("i2");
      escritorio();
      expect((await chamar("pmocs/[id]/ocorrencias/[ocorrenciaId]", "PATCH", { id: "p1", ocorrenciaId: o.id }, { situacao: "EM_ANDAMENTO" })).status).toBe(200);
      await resposta({ status: "OK" }, "eqA", "i2");
      expect((await doItem("i2")).map((x: any) => x.situacao)).toEqual(["EM_ANDAMENTO"]);
      // E a observação nova do técnico não sobrescreve o que o escritório já viu
      await resposta({ status: "ATENCAO", observacao: "Outra coisa" }, "eqA", "i2");
      expect((await doItem("i2"))[0].descricao).toBe("Dreno e bandeja: Atenção");
    });

    it("medição fora da faixa também vira ocorrência (não conforme); dentro da faixa, desfaz", async () => {
      await resposta({ valor: 45 }, "eqA", "i3");
      expect((await doItem("i3")).map((o: any) => o.descricao)).toEqual(["Pressão de sucção: 45 psi, fora da faixa (60 a 80 psi)"]);
      await resposta({ valor: 70 }, "eqA", "i3");
      expect(await doItem("i3")).toEqual([]);
    });

    it("a foto tirada ANTES da Atenção já vai junto quando a ocorrência nasce", async () => {
      await sync({ tipo: "foto", atividadeId, equipamentoId: "eqA", dados: { dataUrl: dataUrl(PNG, "image/png"), itemId: "i4", clientId: randomUUID() } });
      expect(await doItem("i4")).toEqual([]);
      await resposta({ status: "ATENCAO" }, "eqA", "i4");
      expect((await doItem("i4")).map((o: any) => [o.descricao, o.anexoTipo])).toEqual([["Isolamento térmico: Atenção", "image/png"]]);
    });

    it("o ΔT do ar (calculado das duas temperaturas) fora da faixa vira ocorrência; corrigida a leitura, desfaz", async () => {
      await resposta({ valor: 14 }, "eqA", "i5");
      await resposta({ valor: 18 }, "eqA", "i6");
      expect((await doItem("i7")).map((o: any) => o.descricao)).toEqual(["Diferença de temperatura do ar (ΔT): 4 °C, fora da faixa (8 a 14 °C)"]);
      await resposta({ valor: 25 }, "eqA", "i6");
      expect(await doItem("i7")).toEqual([]);
    });

    it("equipamento fora de plano: nada; a ocorrência APP não vai ao sino (Média)", async () => {
      await resposta({ status: "ATENCAO" }, "eqC", "i1");
      expect(await doItem("i1", "eqC")).toEqual([]);
      const { contarOcorrenciasNovas } = await import("@/lib/pmoc-ocorrencias-auto-server");
      expect((await contarOcorrenciasNovas("e1")).ocorrenciasNovas).toBe(0);
    });
  });

  describe("3. trazer do período", () => {
    it("prévia: as respostas Atenção e as OS da vigência sem ocorrência (a preventiva, a cancelada, a de antes da vigência e a já ligada não); cria com confirmação e não duplica", async () => {
      const base = { empresaId: "e1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA" };
      await prisma.ordemServico.createMany({ data: [
        { ...base, id: "osAntiga", numero: "OS-800", equipamentoId: "eqB", descricao: "Gotejando na sala 2", criadoEm: new Date(`${diasDeHoje(-80)}T13:00:00Z`) },
        { ...base, id: "osAntes", numero: "OS-700", equipamentoId: "eqB", descricao: "Antes da vigência", criadoEm: new Date(`${diasDeHoje(-200)}T13:00:00Z`) },
        { ...base, id: "osCancelada", numero: "OS-801", equipamentoId: "eqB", descricao: "Cancelada", status: "CANCELADA", criadoEm: new Date(`${diasDeHoje(-79)}T13:00:00Z`) },
        { ...base, id: "osPrevAntiga", numero: "OS-802", equipamentoId: "eqB", descricao: "Preventiva", origem: "RECORRENTE", periodoRecorrencia: "PMOC:2026-09", criadoEm: new Date(`${diasDeHoje(-78)}T13:00:00Z`) },
      ] });
      const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "osPrevAntiga", titulo: "Preventiva", tipoOsId: "tpCorr", tecnicoId: "t1", status: "CONCLUIDA" } });
      await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: at.id, equipamentoId: "eqB", itemId: "i2", textoItem: "Dreno e bandeja", status: "ATENCAO", observacao: "Bandeja com lodo", respondidoEm: new Date(`${diasDeHoje(-78)}T15:00:00Z`) } });
      // Antes da vigência: não entra
      await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: at.id, equipamentoId: "eqB", itemId: "i1", textoItem: "Limpeza dos filtros", status: "ATENCAO", respondidoEm: new Date(`${diasDeHoje(-200)}T15:00:00Z`) } });

      escritorio(montarPermissoes({ pmoc: ["visualizar"] }));
      expect((await chamar("pmocs/[id]/ocorrencias/periodo", "GET", { id: "p1" })).status).toBe(403);
      escritorio(permissoesTotais(), "e2");
      expect((await chamar("pmocs/[id]/ocorrencias/periodo", "GET", { id: "p1" })).status).toBe(404);
      escritorio();
      const p = (await chamar("pmocs/[id]/ocorrencias/periodo", "GET", { id: "p1" })).json;
      expect([p.de, p.ate]).toEqual([INICIO, HOJE]);
      expect(p.itens.map((i: any) => [i.origem, i.data, i.equipamento, i.descricao, i.os?.numero ?? null])).toEqual([
        ["OS", diasDeHoje(-80), "Split consultório", "Gotejando na sala 2", "OS-800"],
        ["APP", diasDeHoje(-78), "Split consultório", "Dreno e bandeja: Atenção — Bandeja com lodo", null],
      ]);
      // Prévia não cria nada
      expect(await ocorrencias({ ordemServicoId: "osAntiga" })).toEqual([]);
      const r = await chamar("pmocs/[id]/ocorrencias/periodo", "POST", { id: "p1" });
      expect(r.json).toEqual({ criadas: 2 });
      const trazidas = await ocorrencias({ OR: [{ ordemServicoId: "osAntiga" }, { atividadeId: at.id }] });
      expect(trazidas.map((o: any) => [o.origem, !!o.vistaEm, o.criadoPorId]).sort()).toEqual([["APP", true, "uA"], ["OS", true, "uA"]]);
      expect(await historico("Ocorrências trazidas do período")).toEqual([`2 ocorrências: 1 do app e 1 de OS (${INICIO} a ${HOJE})`]);
      // De novo: nada a trazer, nada duplicado
      expect((await chamar("pmocs/[id]/ocorrencias/periodo", "GET", { id: "p1" })).json.itens).toEqual([]);
      expect((await chamar("pmocs/[id]/ocorrencias/periodo", "POST", { id: "p1" })).json).toEqual({ criadas: 0 });
    });
  });

  describe("item 3: gerar o orçamento e a OS corretiva a partir da ocorrência; o selo Checklist", () => {
    const ITEM = "ordens/[id]/atividades/[atividadeId]/execucao/equipamentos/[equipamentoId]/itens/[itemId]";
    let ocId: string;
    const gerar = (tipo: "orcamento" | "os", corpo?: unknown, oc = ocId) => chamar(`pmocs/[id]/ocorrencias/[ocorrenciaId]/${tipo}`, "POST", { id: "p1", ocorrenciaId: oc }, corpo);
    const EXEC = { execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" } };

    beforeAll(async () => {
      await Promise.all(["pmocs/[id]/ocorrencias/[ocorrenciaId]/orcamento", "pmocs/[id]/ocorrencias/[ocorrenciaId]/os", ITEM].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
      escritorio();
      const r = await chamar("pmocs/[id]/ocorrencias", "POST", { id: "p1" }, { data: HOJE, equipamentoId: "eqA", ordemServicoId: null, descricao: "Serpentina da evaporadora com corrosão.", gravidade: "ALTA", situacao: "ABERTA" });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      ocId = r.json.id;
    });

    it("gerar o orçamento: rascunho com o cliente, o local e a descrição; grava o vínculo e a trilha; gerar de novo, 409", async () => {
      escritorio();
      const r = await gerar("orcamento");
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      const orc = await prisma.orcamento.findUnique({ where: { id: r.json.id } });
      expect([orc.clienteId, orc.unidadeId, orc.status, orc.criadoPorId, orc.nome]).toEqual(["c1", "un1", "RASCUNHO", "uA", "Correção — Split recepção"]);
      expect(orc.descricao).toBe("Serpentina da evaporadora com corrosão.\n\nEquipamento: Split recepção\nOcorrência do PMOC: PMOC 2026/2027 — Sede");
      expect((await prisma.pmocOcorrencia.findUnique({ where: { id: ocId } })).orcamentoId).toBe(orc.id);
      expect(await historico("Orçamento gerado da ocorrência")).toEqual([`${orc.codigo} · Split recepção: Serpentina da evaporadora com corrosão.`]);
      expect((await gerar("orcamento")).status).toBe(409);
      expect(await prisma.orcamento.count({ where: { clienteId: "c1" } })).toBe(1);
      // A lista mostra o orçamento com a situação dele, e o que quem vê pode gerar
      const lista = (await chamar("pmocs/[id]/ocorrencias", "GET", { id: "p1" })).json;
      expect(lista.ocorrencias.find((o: any) => o.id === ocId).orcamento).toEqual({ id: orc.id, codigo: orc.codigo, status: "RASCUNHO" });
      expect(lista.gerar).toEqual({ orcamento: true, os: true });
    });

    it("permissões e isolamento: sem Orçamentos › Criar (ou OS › Criar), 403 e sem o botão; outra empresa, 404; excluída, 409", async () => {
      escritorio(montarPermissoes({ pmoc: ["visualizar", "editar"] }));
      expect((await gerar("os", EXEC)).status).toBe(403);
      expect((await chamar("pmocs/[id]/ocorrencias", "GET", { id: "p1" })).json.gerar).toEqual({ orcamento: false, os: false });
      // Com a OS liberada mas sem Orçamentos › Criar: o orçamento continua 403
      escritorio(montarPermissoes({ pmoc: ["visualizar", "editar"], ordens: ["visualizar", "criar"] }));
      const outra = await chamar("pmocs/[id]/ocorrencias", "POST", { id: "p1" }, { data: HOJE, equipamentoId: "eqB", ordemServicoId: null, descricao: "Sem permissão de orçamento.", gravidade: "BAIXA", situacao: "ABERTA" });
      expect((await gerar("orcamento", undefined, outra.json.id)).status).toBe(403);
      expect((await chamar("pmocs/[id]/ocorrencias", "GET", { id: "p1" })).json.gerar).toEqual({ orcamento: false, os: true });
      escritorio(montarPermissoes({ pmoc: ["visualizar"], orcamentos: ["criar"], ordens: ["criar"] }));
      expect((await gerar("orcamento")).status).toBe(403);
      escritorio(permissoesTotais(), "e2");
      expect((await gerar("os", EXEC)).status).toBe(404);
      escritorio();
      const r = await chamar("pmocs/[id]/ocorrencias", "POST", { id: "p1" }, { data: HOJE, equipamentoId: "eqB", ordemServicoId: null, descricao: "Excluída antes de gerar.", gravidade: "BAIXA", situacao: "ABERTA" });
      expect((await chamar("pmocs/[id]/ocorrencias/[ocorrenciaId]", "DELETE", { id: "p1", ocorrenciaId: r.json.id })).status).toBe(200);
      expect((await gerar("orcamento", undefined, r.json.id)).status).toBe(409);
    });

    it("gerar a OS corretiva: pede quem executa; vai com o cliente, o local, o equipamento, a descrição e a prioridade da gravidade; não vira outra ocorrência; de novo, 409", async () => {
      escritorio();
      const sem = await gerar("os", {});
      expect([sem.status, Object.keys(sem.json.campos ?? {})]).toEqual([400, ["execucao"]]);
      const r = await gerar("os", EXEC);
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      const os = await prisma.ordemServico.findUnique({ where: { id: r.json.id }, include: { atividades: { include: { equipamentos: true } } } });
      expect([os.clienteId, os.unidadeId, os.prioridade, os.equipamentoId, os.criadoPorId]).toEqual(["c1", "un1", "ALTA", "eqA", "uA"]);
      expect(os.descricao).toContain("Serpentina da evaporadora com corrosão.");
      expect(os.atividades.map((a: any) => [a.tecnicoId, a.equipamentos.map((e: any) => e.equipamentoId)])).toEqual([["t1", ["eqA"]]]);
      expect((await prisma.pmocOcorrencia.findUnique({ where: { id: ocId } })).osCorretivaId).toBe(os.id);
      // eqA é coberto, mas a OS nasceu desta ocorrência: nenhuma automática para ela
      expect(await ocorrencias({ ordemServicoId: os.id })).toEqual([]);
      expect(await historico("OS corretiva gerada da ocorrência")).toEqual([`${os.numero} · Split recepção: Serpentina da evaporadora com corrosão.`]);
      expect((await gerar("os", EXEC)).status).toBe(409);
      // A lista mostra a OS com a situação dela (e segue a OS)
      await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "EM_ANDAMENTO" } });
      const lista = (await chamar("pmocs/[id]/ocorrencias", "GET", { id: "p1" })).json;
      expect(lista.ocorrencias.find((o: any) => o.id === ocId).osCorretiva).toEqual({ id: os.id, numero: os.numero, status: "EM_ANDAMENTO" });
    });

    it("a OS que nasce do orçamento gerado da ocorrência também não vira outra ocorrência", async () => {
      const { sincronizarOcorrenciasDaOs } = await import("@/lib/pmoc-ocorrencias-auto-server");
      const orcamentoId = (await prisma.pmocOcorrencia.findUnique({ where: { id: ocId } })).orcamentoId;
      await prisma.ordemServico.create({ data: { id: "osDoOrc", numero: "OS-990", empresaId: "e1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", equipamentoId: "eqB", descricao: "Troca da serpentina", orcamentoOrigemId: orcamentoId } });
      await sincronizarOcorrenciasDaOs("osDoOrc", "e1");
      expect(await ocorrencias({ ordemServicoId: "osDoOrc" })).toEqual([]);
    });

    it("o selo: o checklist preenchido pelo ESCRITÓRIO (rotas da OS) vira origem Checklist; o do app continua App; no Trazer do período, pelo papel de quem respondeu", async () => {
      const { osId, atividadeId } = await novaOs("Checagem pedida pelo escritório", ["eqB"]);
      escritorio();
      const r = await chamar(ITEM, "PUT", { id: osId, atividadeId, equipamentoId: "eqB", itemId: "i1" }, { status: "ATENCAO", observacao: "Filtro saturado." });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      const [o] = await prisma.pmocOcorrencia.findMany({ where: { atividadeId, equipamentoId: "eqB", checklistResposta: { itemId: "i1" } } });
      expect([o.origem, o.descricao]).toEqual(["CHECKLIST", "Limpeza dos filtros: Atenção — Filtro saturado."]);
      // A tela recebe a origem (o selo "Checklist"); conforme desfaz igual
      expect((await chamar("pmocs/[id]/ocorrencias", "GET", { id: "p1" })).json.ocorrencias.find((x: any) => x.id === o.id).origem).toBe("CHECKLIST");
      await chamar(ITEM, "PUT", { id: osId, atividadeId, equipamentoId: "eqB", itemId: "i1" }, { status: "OK" });
      expect(await prisma.pmocOcorrencia.count({ where: { id: o.id } })).toBe(0);
      // Retroativo: a resposta antiga de quem não é técnico vira Checklist
      const at = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: "osAntiga", titulo: "Visita", tipoOsId: "tpCorr", status: "CONCLUIDA" } });
      await prisma.checklistResposta.create({ data: { empresaId: "e1", atividadeId: at.id, equipamentoId: "eqB", itemId: "i4", textoItem: "Isolamento térmico", status: "ATENCAO", respondidoPorId: "uA", respondidoEm: new Date(`${diasDeHoje(-60)}T15:00:00Z`) } });
      const p = (await chamar("pmocs/[id]/ocorrencias/periodo", "GET", { id: "p1" })).json;
      expect(p.itens.filter((i: any) => i.descricao.startsWith("Isolamento térmico")).map((i: any) => i.origem)).toEqual(["CHECKLIST"]);
    });
  });
});
