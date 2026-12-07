/**
 * LEVA DE CAMPO 05/12 — T3 (7, 17) com as rotas reais e o Prisma real num PostgreSQL real (schema descartável).
 *  - o retrato da atividade leva a marca (lista e topo), a unidade externa e o "Ligada a";
 *  - o cadastro em campo grava a unidade externa (split 1 para 1) e liga a evaporadora à condensadora (multi-split/VRF),
 *    inclusive a condensadora cadastrada ANTES no mesmo envio; condensadora de outro cliente/empresa: nasce solta, com
 *    aviso — nunca trava;
 *  - o escritório (cadastro/edição) grava a externa e o "Ligada a", só de condensadora do mesmo cliente; quem não manda
 *    os campos não apaga; a ficha da condensadora lista as internas;
 *  - o PMOC leva a unidade externa na descrição do equipamento.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run --maxWorkers=1 tests/unit/leva-campo-t3-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
// MSG_LIGACAO_INVALIDA vem de um módulo que importa @/lib/prisma: carregado no topo, o PrismaClient nascia antes do
// DATABASE_URL do schema descartável, e o motor (instanciado em segundo plano no construtor, com o process.env do
// momento) às vezes ficava sem a URL ("Environment variable not found: DATABASE_URL" no CI). Carregado no beforeAll.
let MSG_LIGACAO_INVALIDA: string;

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_leva_campo_t3_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const comoEscritorio = (empresaId = "e1") => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "João", email: "uT@x.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const cadastro = (dados: Record<string, unknown>) => ({
  id: randomUUID(), tipo: "cadastrarEquipamento", atividadeId: "a1", em: new Date().toISOString(),
  dados: { id: randomUUID(), tipo: "AR_CONDICIONADO_SPLIT", ...dados },
});
const formulario = (extra: Record<string, unknown> = {}) => ({ unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", nome: "Split novo", ...extra });

describe.skipIf(!URL_PG)("T3 (7, 17): marca e unidade externa (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ MSG_LIGACAO_INVALIDA } = await import("@/lib/equipamento-externa-server"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "equipamentos", "equipamentos/[id]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", appCadastrarEquipamento: true } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "1" },
      { id: "c2", empresaId: "e1", nome: "Colégio (fictício)", cpfCnpj: "2" },
      { id: "cE2", empresaId: "e2", nome: "Da outra", cpfCnpj: "9" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un1b", empresaId: "e1", clienteId: "c1", nome: "Anexo" },     // outra unidade do MESMO cliente
      { id: "un2", empresaId: "e1", clienteId: "c2", nome: "Pinheiros" },
      { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" },
      { id: "teCond", empresaId: "e1", nome: "Condensadora", chaveEnum: "CONDENSADORA" },
    ] });
    const eq = (id: string, empresaId: string, unidadeId: string, extra: Record<string, unknown> = {}) =>
      ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "Daikin", modelo: "FTXS", ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("cond1", "e1", "un1", { tipo: "CONDENSADORA", nome: "Condensadora VRF", marca: "LG", modelo: "ARUN", localizacao: "Telhado", patrimonio: "CD-01" }),
      eq("eqA", "e1", "un1", { nome: "Split Recepção", localizacao: "Recepção", externaMarca: "Daikin", externaModelo: "RX12", externaLocal: "Fachada" }),
      eq("eqLigado", "e1", "un1", { nome: "Evaporadora Sala 1", localizacao: "Sala 1", ligadaAId: "cond1" }),
      eq("condAnexo", "e1", "un1b", { tipo: "CONDENSADORA", nome: "Condensadora do anexo" }),
      eq("condOutroCliente", "e1", "un2", { tipo: "CONDENSADORA", nome: "Condensadora do colégio" }),
      eq("condE2", "e2", "unE2", { tipo: "CONDENSADORA" }),
    ] });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "a1", equipamentoId: "eqA" } });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("(7, 17) o retrato leva a marca, a unidade externa do mesmo cadastro, o tipo do sistema e o \"Ligada a\"", async () => {
    comoTecnico();
    const r = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" });
    expect(r.status).toBe(200);
    const da = (id: string) => r.json.equipamentosUnidade.find((e: any) => e.id === id);
    expect(da("eqA")).toMatchObject({ marca: "Daikin", modelo: "FTXS", ambiente: "Recepção", externa: { marca: "Daikin", modelo: "RX12", numeroSerie: null, local: "Fachada" }, ligadaAId: null });
    expect(da("eqLigado")).toMatchObject({ ligadaAId: "cond1", externa: null });
    expect(da("cond1")).toMatchObject({ tipoChave: "CONDENSADORA", marca: "LG" });
    // o equipamento da OS também (a lista da execução e o topo do equipamento)
    const naOs = r.json.execucao.equipamentos.find((e: any) => e.equipamento.id === "eqA")?.equipamento;
    expect(naOs).toMatchObject({ marca: "Daikin", externa: { marca: "Daikin", local: "Fachada" } });
  });

  it("(17) cadastro em campo: split 1 para 1 grava a externa no MESMO cadastro", async () => {
    comoTecnico();
    const c = cadastro({ marca: "LG", externa: { marca: " LG ", modelo: "ABUW12", numeroSerie: "7A1234", local: "Telhado" } });
    const [r] = await sync([c]);
    expect(r).toMatchObject({ ok: true, status: 201 });
    const eq = await prisma.equipamento.findUnique({ where: { id: (c.dados as any).id } });
    expect(eq).toMatchObject({ externaMarca: "LG", externaModelo: "ABUW12", externaNumeroSerie: "7A1234", externaLocal: "Telhado", ligadaAId: null });
  });

  it("(17) multi-split: liga à condensadora já cadastrada (de outra unidade do mesmo cliente também) e à cadastrada antes no mesmo envio", async () => {
    comoTecnico();
    const nova = cadastro({ tipo: "CONDENSADORA", marca: "Samsung", ambiente: "Cobertura" });
    const idNova = (nova.dados as any).id;
    const evap1 = cadastro({ ligadaAId: idNova, ambiente: "Sala 3" });
    const evap2 = cadastro({ ligadaAId: "condAnexo", ambiente: "Sala 4" });
    const evap3 = cadastro({ ligadaAId: "cond1", ambiente: "Sala 5" });
    const rs = await sync([nova, evap1, evap2, evap3]);
    expect(rs.map((r) => r.ok)).toEqual([true, true, true, true]);
    expect(rs.map((r) => r.dados.aviso)).toEqual([null, null, null, null]);
    const ligada = async (op: any) => (await prisma.equipamento.findUnique({ where: { id: op.dados.id } })).ligadaAId;
    expect(await ligada(evap1)).toBe(idNova);
    expect(await ligada(evap2)).toBe("condAnexo");
    expect(await ligada(evap3)).toBe("cond1");
  });

  it("(17) condensadora de OUTRO cliente, de outra empresa ou inexistente: nasce solta, com aviso — nunca trava", async () => {
    comoTecnico();
    for (const alvo of ["condOutroCliente", "condE2", "nao-existe"]) {
      const c = cadastro({ ligadaAId: alvo });
      const [r] = await sync([c]);
      expect(r).toMatchObject({ ok: true, status: 201 });
      expect(r.dados.aviso).toMatch(/unidade externa escolhida não foi encontrada/);
      expect((await prisma.equipamento.findUnique({ where: { id: (c.dados as any).id } })).ligadaAId).toBeNull();
    }
    // o histórico da OS registra (o escritório fica sabendo)
    const h = await prisma.osHistorico.findMany({ where: { ordemServicoId: "osA", acao: "Equipamento cadastrado em campo" } });
    expect(h.some((x: any) => /unidade externa escolhida/.test(x.detalhes))).toBe(true);
  });

  it("(17) escritório: grava a externa e o \"Ligada a\"; recusa condensadora de outro cliente ou empresa", async () => {
    comoEscritorio();
    const ok = await chamar("equipamentos", "POST", {}, formulario({ externaMarca: "Gree", externaLocal: "Laje", ligadaAId: "cond1" }));
    expect(ok.status).toBe(201);
    const criado = await prisma.equipamento.findUnique({ where: { id: ok.json.id } });
    expect(criado).toMatchObject({ externaMarca: "Gree", externaModelo: null, externaLocal: "Laje", ligadaAId: "cond1" });

    for (const alvo of ["condOutroCliente", "condE2", "nao-existe"]) {
      const r = await chamar("equipamentos", "POST", {}, formulario({ ligadaAId: alvo }));
      expect(r.status).toBe(400);
      expect(r.json.erro).toBe(MSG_LIGACAO_INVALIDA);
    }
    // sem os campos novos (formulário antigo): nasce sem nada
    const semNada = await chamar("equipamentos", "POST", {}, formulario());
    expect(semNada.status).toBe(201);
    expect(await prisma.equipamento.findUnique({ where: { id: semNada.json.id } })).toMatchObject({ externaMarca: null, ligadaAId: null });
  });

  it("(17) escritório, edição: quem não manda os campos não apaga; vazio solta; não liga a si mesmo", async () => {
    comoEscritorio();
    const base = formulario({ nome: "Evaporadora Sala 1", localizacao: "Sala 1" });
    // sem os campos: mantém a ligação e a externa
    expect((await chamar("equipamentos/[id]", "PUT", { id: "eqLigado" }, base)).status).toBe(200);
    expect((await prisma.equipamento.findUnique({ where: { id: "eqLigado" } })).ligadaAId).toBe("cond1");
    expect((await chamar("equipamentos/[id]", "PUT", { id: "eqA" }, formulario({ nome: "Split Recepção" }))).status).toBe(200);
    expect(await prisma.equipamento.findUnique({ where: { id: "eqA" } })).toMatchObject({ externaMarca: "Daikin", externaLocal: "Fachada" });
    // a si mesmo: recusado
    expect((await chamar("equipamentos/[id]", "PUT", { id: "cond1" }, formulario({ tipo: "CONDENSADORA", ligadaAId: "cond1" }))).status).toBe(400);
    // vazio: solta; e a externa apagada pelo formulário vira null
    expect((await chamar("equipamentos/[id]", "PUT", { id: "eqLigado" }, { ...base, ligadaAId: "" })).status).toBe(200);
    expect((await prisma.equipamento.findUnique({ where: { id: "eqLigado" } })).ligadaAId).toBeNull();
    expect((await chamar("equipamentos/[id]", "PUT", { id: "eqA" }, formulario({ nome: "Split Recepção", externaMarca: "", externaModelo: "", externaNumeroSerie: "", externaLocal: "" }))).status).toBe(200);
    expect(await prisma.equipamento.findUnique({ where: { id: "eqA" } })).toMatchObject({ externaMarca: null, externaLocal: null });
    // religa (para os testes seguintes)
    expect((await chamar("equipamentos/[id]", "PUT", { id: "eqLigado" }, { ...base, ligadaAId: "cond1" })).status).toBe(200);
  });

  it("(17) a ficha da condensadora lista as internas; a da interna mostra a condensadora (sempre na empresa)", async () => {
    const { ligacoesDoEquipamento } = await import("@/lib/equipamento-externa-server");
    const daCond = await ligacoesDoEquipamento("e1", "cond1", null);
    expect(daCond.ligadaA).toBeNull();
    expect(daCond.internas.map((i: any) => i.nome)).toContain("Evaporadora Sala 1");
    const daInterna = await ligacoesDoEquipamento("e1", "eqLigado", "cond1");
    expect(daInterna.ligadaA).toMatchObject({ id: "cond1", nome: "Condensadora VRF" });
    // de outra empresa: nada
    expect((await ligacoesDoEquipamento("e2", "cond1", null)).internas).toEqual([]);
    expect((await ligacoesDoEquipamento("e2", "eqLigado", "cond1")).ligadaA).toBeNull();
  });

  it("(17) PMOC: a descrição do equipamento coberto leva a unidade externa (do cadastro ou a condensadora ligada)", async () => {
    await prisma.equipamento.update({ where: { id: "eqA" }, data: { externaMarca: "Daikin", externaModelo: "RX12", externaLocal: "Fachada" } });
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "PMOC 2027", status: "PUBLICADO",
      dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"),
      equipamentos: { create: [{ equipamentoId: "eqA" }, { equipamentoId: "eqLigado" }, { equipamentoId: "cond1" }] },
    } });
    const { carregarDocumento } = await import("@/lib/pmoc-documento-server");
    const { montarDocumento } = await import("@/lib/pmoc-documento");
    const c = (await carregarDocumento({ id: "p1", empresaId: "e1" }, new Date("2027-03-15T15:00:00Z")))!;
    const doc = montarDocumento(c.dados);
    const desc = (inicio: string) => doc.equipamentos.find((e: any) => e.descricao.startsWith(inicio))?.descricao ?? doc.equipamentos.map((e: any) => e.descricao).join(" | ");
    expect(desc("Split Recepção")).toBe("Split Recepção · unidade externa: Daikin RX12, Fachada");
    expect(desc("Evaporadora Sala 1")).toBe("Evaporadora Sala 1 · unidade externa: TAG CD-01, Condensadora VRF, Telhado");
    expect(desc("Condensadora VRF")).toBe("Condensadora VRF");
  });
});
