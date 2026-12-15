/**
 * Item 4 (PMOC 12/2026) — OCORRÊNCIA SEM BRECHA. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - a OS corretiva ou o chamado SEM equipamento, num local com plano vigente, entra como ocorrência do LOCAL ("Geral da
 *    unidade") no plano e no documento; a situação segue a OS; cancelada sai; quando a OS ganha equipamento, a do local
 *    sai (e a do equipamento coberto entra); sem plano vigente no local (rascunho, expirado, outro local), nada;
 *  - o "Trazer do período" também traz a OS sem equipamento do local (sem duplicar);
 *  - a OS num equipamento do cliente FORA do plano vigente do local mostra o aviso (equipamentosForaDoPlano) e a ação
 *    de incluir (POST /api/pmocs/[id]/equipamentos com o osId): o equipamento entra, a ocorrência da OS entra na hora;
 *    a regra de um plano vigente por equipamento continua valendo (409); sem PMOC › Editar, 403.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-ocorrencia-sem-brecha-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_sem_brecha_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const HOJE = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const diasDeHoje = (n: number) => new Date(dia(HOJE).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const INICIO = diasDeHoje(-150), FIM = diasDeHoje(180);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const ROTAS = ["ordens", "ordens/[id]", "pmocs/[id]/equipamentos", "pmocs/[id]/ocorrencias/periodo"];

describe.skipIf(!URL_PG)("PMOC — ocorrência sem brecha (PostgreSQL real)", () => {
  let prisma: any;
  let auto: typeof import("@/lib/pmoc-ocorrencias-auto-server");
  let fora: typeof import("@/lib/pmoc-fora-do-plano-server");
  const ocorrencias = (where: Record<string, unknown> = {}) => prisma.pmocOcorrencia.findMany({ where, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
  const historico = async (pmocId: string) => (await prisma.pmocHistorico.findMany({ where: { pmocId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((h: any) => [h.acao, h.detalhes]);
  /** Uma OS corretiva pelo escritório (rota real: o gancho da ocorrência roda) */
  const novaOs = async (descricao: string, equipamentoIds: string[], extra: Record<string, unknown> = {}) => {
    como();
    const r = await chamar("ordens", "POST", {}, { clienteId: "c1", unidadeId: "un1", descricao, equipamentoIds, prioridade: "ALTA", execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" }, ...extra });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(ROTAS.map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    auto = await import("@/lib/pmoc-ocorrencias-auto-server");
    fora = await import("@/lib/pmoc-fora-do-plano-server");

    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Gelo Norte (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.exemplo" }, { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" }] });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "a@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva (fictício)", cpf: "11122233344", telefone: "11999990000", competencias: { connect: { id: "tpCorr" } } } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" }] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Depósito (sem plano)" },
      { id: "un3", empresaId: "e1", clienteId: "c1", nome: "Anexo (plano expirado e rascunho)" },
    ] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    const eq = (id: string, nome: string, unidadeId = "un1", extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamentoId: "te1", marca: "Marca", modelo: "M1", nome, ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("eqA", "Split recepção"), eq("eqFora", "Split copa (fora do plano)"), eq("eqFuturo", "Split sala nova (no plano do ano que vem)"),
      eq("eqInativo", "Split inativo"), eq("eqDep", "Split depósito", "un2"),
    ] });
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC Sede", status: "PUBLICADO", dataInicio: dia(INICIO), dataExpiracao: dia(FIM),
      rtNome: "Eng. (fictícia)", rtCrea: "CREA 1", artNumero: "ART-1", equipamentos: { create: [{ equipamentoId: "eqA" }] },
    } });
    // eqFuturo está num plano publicado que começa daqui a 30 dias (cruza a vigência do p1): incluir no p1 é recusado
    await prisma.pmoc.create({ data: {
      id: "pFuturo", empresaId: "e1", clienteId: "c1", unidadeId: "un2", nome: "PMOC Depósito 2027", status: "PUBLICADO", dataInicio: dia(diasDeHoje(30)), dataExpiracao: dia(diasDeHoje(395)),
      equipamentos: { create: [{ equipamentoId: "eqFuturo" }] },
    } });
    await prisma.pmoc.createMany({ data: [
      { id: "pExp", empresaId: "e1", clienteId: "c1", unidadeId: "un3", nome: "PMOC Anexo vencido", status: "PUBLICADO", dataInicio: dia(diasDeHoje(-500)), dataExpiracao: dia(diasDeHoje(-136)) },
      { id: "pRasc", empresaId: "e1", clienteId: "c1", unidadeId: "un3", nome: "PMOC Anexo rascunho", status: "RASCUNHO", dataInicio: dia(INICIO), dataExpiracao: dia(FIM) },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.pmocOcorrencia.deleteMany({});
    await prisma.pmocHistorico.deleteMany({});
    await prisma.pmocEquipamento.deleteMany({ where: { pmocId: "p1", equipamentoId: { not: "eqA" } } });
    como();
  });

  describe("a OS sem equipamento", () => {
    it("vira a ocorrência do local no plano vigente (Geral da unidade), com o problema e a gravidade da prioridade", async () => {
      const osId = await novaOs("Cliente relata cheiro de queimado no corredor", []);
      const [o] = await ocorrencias({ ordemServicoId: osId });
      expect(o).toMatchObject({ pmocId: "p1", equipamentoId: null, origem: "OS", descricao: "Cliente relata cheiro de queimado no corredor", gravidade: "ALTA", situacao: "ABERTA", vistaEm: null, ativo: true });
      expect((await historico("p1"))[0]).toEqual(["Ocorrência registrada pela OS", expect.stringMatching(/^OS-\d+ · Geral: Cliente relata cheiro/)]);
      // Rodar de novo não duplica
      await auto.sincronizarOcorrenciasDaOs(osId, "e1");
      expect(await ocorrencias({ ordemServicoId: osId })).toHaveLength(1);
      // E entra no documento do plano como "Geral da unidade"
      const { carregarDocumento } = await import("@/lib/pmoc-documento-server");
      const { montarDocumento } = await import("@/lib/pmoc-documento");
      const doc = montarDocumento((await carregarDocumento({ id: "p1", empresaId: "e1" }))!.dados);
      expect(doc.ocorrencias).toEqual([expect.objectContaining({ equipamento: "Geral da unidade", descricao: "Cliente relata cheiro de queimado no corredor", gravidade: "Alta" })]);
    });

    it("a situação segue a OS (concluída: resolvida; cancelada: sai)", async () => {
      const osId = await novaOs("Goteira no teto da recepção", []);
      await prisma.ordemServico.update({ where: { id: osId }, data: { status: "CONCLUIDA", dataConclusao: new Date() } });
      await auto.sincronizarOcorrenciasDaOs(osId, "e1");
      expect((await ocorrencias({ ordemServicoId: osId }))[0]).toMatchObject({ situacao: "RESOLVIDA", ativo: true });
      await prisma.ordemServico.update({ where: { id: osId }, data: { status: "CANCELADA" } });
      await auto.sincronizarOcorrenciasDaOs(osId, "e1");
      expect((await ocorrencias({ ordemServicoId: osId }))[0]).toMatchObject({ ativo: false });
    });

    it("a OS que ganha um equipamento coberto: a do local sai e a do equipamento entra", async () => {
      const osId = await novaOs("Barulho na sala", []);
      await prisma.ordemServico.update({ where: { id: osId }, data: { equipamentoId: "eqA" } });
      await auto.sincronizarOcorrenciasDaOs(osId, "e1");
      const l = await ocorrencias({ ordemServicoId: osId });
      expect(l.map((o: any) => [o.equipamentoId, o.ativo])).toEqual([[null, false], ["eqA", true]]);
      expect((await historico("p1")).map((h: any) => h[0])).toContain("Ocorrência do local retirada (a OS ganhou equipamento)");
    });

    it("a ocorrência do local que o escritório já viu fica, mesmo com equipamento na OS", async () => {
      const osId = await novaOs("Infiltração", []);
      await prisma.pmocOcorrencia.updateMany({ where: { ordemServicoId: osId }, data: { vistaEm: new Date() } });
      await prisma.ordemServico.update({ where: { id: osId }, data: { equipamentoId: "eqA" } });
      await auto.sincronizarOcorrenciasDaOs(osId, "e1");
      expect((await ocorrencias({ ordemServicoId: osId })).map((o: any) => [o.equipamentoId, o.ativo])).toEqual([[null, true], ["eqA", true]]);
    });

    it("sem plano vigente no local (sem plano, só expirado ou só rascunho) ou com equipamento fora do plano: nada", async () => {
      const semPlano = await novaOs("No depósito", [], { unidadeId: "un2" });
      const soVencido = await novaOs("No anexo", [], { unidadeId: "un3" });
      const comForaDoPlano = await novaOs("Na copa", ["eqFora"]);
      expect(await ocorrencias({ ordemServicoId: { in: [semPlano, soVencido, comForaDoPlano] } })).toEqual([]);
    });

    it("a manual já ligada à mesma OS (sem equipamento) não é duplicada", async () => {
      await prisma.ordemServico.create({ data: { id: "osManual", numero: "OS-990", empresaId: "e1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Já registrada à mão" } });
      await prisma.pmocOcorrencia.create({ data: { empresaId: "e1", pmocId: "p1", data: dia(HOJE), descricao: "Registrada à mão", gravidade: "BAIXA", situacao: "ABERTA", origem: "MANUAL", ordemServicoId: "osManual" } });
      await auto.sincronizarOcorrenciasDaOs("osManual", "e1");
      expect((await ocorrencias({ ordemServicoId: "osManual" })).map((o: any) => o.origem)).toEqual(["MANUAL"]);
    });

    it("o Trazer do período traz a OS sem equipamento do local (uma vez só)", async () => {
      // Gravada direto (sem o gancho), como as OS de antes desta versão
      await prisma.ordemServico.create({ data: { id: "osAntiga", numero: "OS-991", empresaId: "e1", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Chamado antigo sem equipamento", criadoEm: dia(diasDeHoje(-10)) } });
      const p = await chamar("pmocs/[id]/ocorrencias/periodo", "GET", { id: "p1" });
      expect(p.status).toBe(200);
      expect(p.json.itens.filter((i: any) => i.os?.id === "osAntiga")).toEqual([expect.objectContaining({ equipamento: "Geral da unidade", origem: "OS", chave: "O:osAntiga:local" })]);
      expect((await chamar("pmocs/[id]/ocorrencias/periodo", "POST", { id: "p1" })).status).toBe(200);
      expect(await ocorrencias({ ordemServicoId: "osAntiga" })).toEqual([expect.objectContaining({ equipamentoId: null, pmocId: "p1" })]);
      await chamar("pmocs/[id]/ocorrencias/periodo", "POST", { id: "p1" });
      expect(await ocorrencias({ ordemServicoId: "osAntiga" })).toHaveLength(1);
      await prisma.ordemServico.delete({ where: { id: "osAntiga" } });
    });
  });

  describe("o equipamento fora do plano: o aviso e o incluir", () => {
    it("o aviso: só o equipamento do cliente, ativo, fora de plano vigente, num local com plano vigente", async () => {
      const osId = await novaOs("Revisar", ["eqA", "eqFora", "eqInativo", "eqDep"]);
      await prisma.equipamento.update({ where: { id: "eqInativo" }, data: { ativo: false } }); // inativado depois da OS
      expect(await fora.equipamentosForaDoPlano("e1", osId)).toEqual([{ equipamentoId: "eqFora", equipamento: "Split copa (fora do plano)", plano: { id: "p1", nome: "PMOC Sede" } }]);
      expect(await fora.equipamentosForaDoPlano("e2", osId)).toEqual([]); // outra empresa
      await prisma.ordemServico.update({ where: { id: osId }, data: { status: "CANCELADA" } });
      expect(await fora.equipamentosForaDoPlano("e1", osId)).toEqual([]);
    });

    it("incluir pela OS: o equipamento entra no plano e a ocorrência da OS entra na hora; o aviso some", async () => {
      const osId = await novaOs("Vazamento de água", ["eqFora"]);
      expect(await ocorrencias({ ordemServicoId: osId })).toEqual([]);
      const r = await chamar("pmocs/[id]/equipamentos", "POST", { id: "p1" }, { equipamentoIds: ["eqFora"], osId });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect(await prisma.pmocEquipamento.count({ where: { pmocId: "p1", equipamentoId: "eqFora" } })).toBe(1);
      expect(await ocorrencias({ ordemServicoId: osId })).toEqual([expect.objectContaining({ equipamentoId: "eqFora", pmocId: "p1", origem: "OS", descricao: "Vazamento de água" })]);
      expect(await fora.equipamentosForaDoPlano("e1", osId)).toEqual([]);
    });

    it("um plano vigente por equipamento: o que já está em outro plano que cruza a vigência é recusado (409) e nada muda", async () => {
      const osId = await novaOs("Ruído", ["eqFuturo"]);
      expect((await fora.equipamentosForaDoPlano("e1", osId)).map((f: any) => f.equipamentoId)).toEqual(["eqFuturo"]); // hoje não está em plano vigente
      const r = await chamar("pmocs/[id]/equipamentos", "POST", { id: "p1" }, { equipamentoIds: ["eqFuturo"], osId });
      expect(r.status).toBe(409);
      expect(r.json.erro).toMatch(/já está no PMOC Depósito 2027/);
      expect(await prisma.pmocEquipamento.count({ where: { pmocId: "p1", equipamentoId: "eqFuturo" } })).toBe(0);
    });

    it("sem PMOC › Editar: 403; o osId de outra empresa não faz nada", async () => {
      const osId = await novaOs("Revisar", ["eqFora"]);
      so({ pmoc: ["visualizar"] });
      expect((await chamar("pmocs/[id]/equipamentos", "POST", { id: "p1" }, { equipamentoIds: ["eqFora"], osId })).status).toBe(403);
      como();
      const r = await chamar("pmocs/[id]/equipamentos", "POST", { id: "p1" }, { equipamentoIds: ["eqFora"], osId: "os-que-nao-existe" });
      expect(r.status).toBe(200);
    });
  });
});
