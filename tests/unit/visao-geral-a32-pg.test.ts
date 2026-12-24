/**
 * A32 — Equipamentos › Visão geral com o Prisma real num PostgreSQL real (schema descartável, dados FICTÍCIOS):
 *  - os dados da ficha saem do MESMO lugar que a ficha do app (fichasDeEquipamentos): o app tira a visita de agora,
 *    o escritório não tira nenhuma; a foto do escritório vem pela rota do escritório;
 *  - a unidade externa: a condensadora a que ele está ligado e as internas ligadas a ela;
 *  - os valores: peças cobradas à parte e adicionais "Cobrar"; "A avaliar" à parte; "Não cobrar", material tirado,
 *    atividade cancelada e OS cancelada não contam; só com "Financeiro › Visualizar"; sempre da empresa da sessão.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run --maxWorkers=1 tests/unit/visao-geral-a32-pg
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_visao_geral_a32_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const DIA = 86_400_000;
const atras = (dias: number) => new Date(Date.now() - dias * DIA);

describe.skipIf(!URL_PG)("A32: Visão geral do equipamento (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/equipamento/visao-geral-server");
  let ficha: typeof import("@/lib/execucao/ficha-equipamento");
  const ESCRITORIO = { permissoes: PRESETS.ADMINISTRADOR, role: "GERENTE" };
  const FINANCEIRO = { permissoes: PRESETS.FINANCEIRO, role: "GERENTE" };
  const SEM_FINANCEIRO = { permissoes: PRESETS.SUPERVISOR, role: "GERENTE" };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/equipamento/visao-geral-server");
    ficha = await import("@/lib/execucao/ficha-equipamento");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Escritório Exemplo", email: "adm@exemplo.test", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Exemplo", cpf: "1", telefone: "1", email: "t@exemplo.test" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente Exemplo", cpfCnpj: "1" }, { id: "cE2", empresaId: "e2", nome: "Cliente Outro", cpfCnpj: "9" }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" }] });
    const eq = (id: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12", ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("eqCond", { tipo: "CONDENSADORA", nome: "Condensadora 1", localizacao: "Telhado", numeroSerie: "C-1" }),
      eq("eqA", { nome: "Sala 1", fotos: [PNG], fluido: "R-410A", anoFabricacao: "2017", ligadaAId: "eqCond" }),
      eq("eqB", { nome: "Sala 2", ligadaAId: "eqCond" }),
      { id: "eqE2", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Outra", modelo: "X", ligadaAId: "eqCond" },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osC", empresaId: "e1", numero: "OS-0002", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Cancelada", status: "CANCELADA" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Visita de agora", tecnicoId: "t1", status: "CONCLUIDA", concluidaEm: atras(1) },
      { id: "v1", empresaId: "e1", ordemServicoId: "osA", titulo: "Visita anterior", tecnicoId: "t1", status: "CONCLUIDA", concluidaEm: atras(60) },
      { id: "vC", empresaId: "e1", ordemServicoId: "osA", titulo: "Cancelada", tecnicoId: "t1", status: "CANCELADA" },
      { id: "vOsC", empresaId: "e1", ordemServicoId: "osC", titulo: "Da OS cancelada", tecnicoId: "t1", status: "CONCLUIDA", concluidaEm: atras(10) },
    ] });
    await prisma.atividadeEquipamento.createMany({ data: ["a1", "v1", "vC", "vOsC"].map((atividadeId) => ({ atividadeId, equipamentoId: "eqA" })) });

    const mat = (id: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", ordemServicoId: atividadeId === "vOsC" ? "osC" : "osA", atividadeId, equipamentoId: "eqA", descricao: `Peça ${id}`, quantidade: 1, clientId: randomUUID(), ...extra,
    });
    await prisma.atividadeMaterial.createMany({ data: [
      mat("m1", "v1", { criadoEm: atras(30) }), mat("m2", "v1", { criadoEm: atras(400) }), mat("m3", "v1"),
      mat("m4", "vC"), mat("m5", "v1", { removidoEm: new Date() }), mat("m6", "vOsC"), mat("m7", "a1", { criadoEm: atras(1) }),
    ] });
    const cobrado = (materialCampoId: string, valor: number, os = "osA") => ({ ordemServicoId: os, descricao: materialCampoId, quantidade: 1, valorUnitario: valor, valorTotal: valor, materialCampoId });
    await prisma.osItemOrcamento.createMany({ data: [cobrado("m1", 85), cobrado("m2", 40), cobrado("m4", 500), cobrado("m5", 70), cobrado("m6", 600, "osC"), cobrado("m7", 15)] });
    const adicional = (atividadeId: string, statusCobranca: string, valor: number | null) => ({ empresaId: "e1", ordemServicoId: atividadeId === "vOsC" ? "osC" : "osA", atividadeId, equipamentoId: "eqA", descricao: `Adicional ${statusCobranca}`, statusCobranca, valor });
    await prisma.servicoAdicional.createMany({ data: [
      adicional("v1", "COBRAR", 120), adicional("v1", "A_AVALIAR", null), adicional("v1", "A_AVALIAR", 50), adicional("v1", "NAO_COBRAR", 300),
      adicional("vC", "COBRAR", 999), adicional("vOsC", "COBRAR", 888),
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("um jeito só: a ficha do escritório é a do app, sem tirar visita; a foto pela rota do escritório", async () => {
    const v = (await srv.visaoGeralDoEquipamento("e1", "eqA", ESCRITORIO))!;
    expect(v.ficha.foto).toMatch(/^\/api\/equipamentos\/eqA\/foto\?i=0&v=[0-9a-f]{12}$/);
    expect(v.ficha.tecnicos).toMatchObject({ fluido: "R-410A", anoFabricacao: "2017" });
    expect(v.ficha.atendimentos.map((h) => h.chave)).toEqual(["at-a1", "at-vOsC", "at-v1"]);
    // O app tira a visita de agora (a1) e o resto fica igual
    const app = (await ficha.fichasParaRetrato("e1", "a1", ["eqA"], { esconderValores: false }, ESCRITORIO)).eqA;
    expect(app.foto).toMatch(/^\/api\/tecnico\/equipamentos\/eqA\/foto/);
    expect(app.atendimentos.map((h) => h.chave)).toEqual(["at-vOsC", "at-v1"]);
    expect(app.pecas.map((p) => p.descricao)).not.toContain("Peça m7");
    expect(v.ficha.pecas.map((p) => p.descricao)).toContain("Peça m7");
    expect({ ...v.ficha, foto: null, atendimentos: [], pecas: [] }).toEqual({ ...app, foto: null, atendimentos: [], pecas: [] });
  });

  it("o equipamento como o app o vê, o QR e a unidade externa (condensadora e internas)", async () => {
    await prisma.qrcode.create({ data: { empresaId: "e1", codigo: "QR-0001", tokenPublico: "tok-a32", equipamentoId: "eqA" } });
    const v = (await srv.visaoGeralDoEquipamento("e1", "eqA", ESCRITORIO))!;
    expect(v.info).toMatchObject({ id: "eqA", titulo: "Sala 1", marca: "Marca Fria", ligadaAId: "eqCond" });
    expect(v.qr).toBe("QR-0001");
    expect(v.conhecidos.map((c) => c.id)).toEqual(["eqCond"]);
    const cond = (await srv.visaoGeralDoEquipamento("e1", "eqCond", ESCRITORIO))!;
    // As internas ligadas a ela, só da empresa (eqE2 aponta para ela por engano e não aparece)
    expect(cond.conhecidos.map((c) => c.id).sort()).toEqual(["eqA", "eqB"]);
    expect(cond.qr).toBeNull();
  });

  it("valores: peças cobradas e adicionais Cobrar; A avaliar à parte; cancelada, tirado e Não cobrar ficam fora", async () => {
    const v = (await srv.visaoGeralDoEquipamento("e1", "eqA", ESCRITORIO))!;
    expect(v.valores).toEqual({
      pecas: { total: 140, quantidade: 3 }, // m1 85 + m2 40 + m7 15
      adicionais: { total: 120, quantidade: 1 },
      aAvaliar: { total: 50, quantidade: 2 },
      total: 260,
      recentes: 220, // m2 tem mais de 12 meses
    });
    // O valor das peças na ficha aparece junto (o mesmo "esconder valores" da ficha do app, aqui pela permissão)
    expect(v.ficha.pecas.find((p) => p.descricao === "Peça m1")?.valor).toBe(85);
  });

  it("sem 'Financeiro › Visualizar': nem os valores, nem o valor das peças saem do servidor", async () => {
    const v = (await srv.visaoGeralDoEquipamento("e1", "eqA", SEM_FINANCEIRO))!;
    expect(v.valores).toBeNull();
    expect(v.ficha.pecas.length).toBeGreaterThan(0);
    for (const p of v.ficha.pecas) expect(p).not.toHaveProperty("valor");
    expect((await srv.visaoGeralDoEquipamento("e1", "eqA", FINANCEIRO))!.valores?.total).toBe(260);
    const soEquip = { permissoes: montarPermissoes({ equipamentos: ["visualizar"] }), role: "GERENTE" };
    expect(srv.podeVerValoresEquipamento(soEquip)).toBe(false);
    expect(srv.podeVerValoresEquipamento({ permissoes: null, role: "ADMIN" })).toBe(true);
  });

  it("outra empresa: nada (nem o equipamento, nem os valores)", async () => {
    expect(await srv.visaoGeralDoEquipamento("e2", "eqA", ESCRITORIO)).toBeNull();
    expect(await srv.valoresDoEquipamento("e2", "eqA")).toEqual({ pecas: { total: 0, quantidade: 0 }, adicionais: { total: 0, quantidade: 0 }, aAvaliar: { total: 0, quantidade: 0 }, total: 0, recentes: 0 });
  });

  it("Próximos vencimentos: a garantia do equipamento sem marca nem modelo sai com o tipo, nunca sem nome", async () => {
    const garantiaAte = new Date(Date.now() + 5 * DIA);
    await prisma.equipamento.createMany({ data: [
      { id: "eqSemMarca", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "", modelo: "", capacidade: "12000", garantiaAte },
      { id: "eqComMarca", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12", garantiaAte },
    ] });
    const { dadosVencimentos } = await import("@/lib/dashboard/visao-geral-server");
    const { itens } = await dadosVencimentos("e2", new Set(["equipamentos"]) as any);
    const titulo = (id: string) => itens.find((i) => i.href === `/equipamentos/${id}`)?.titulo;
    expect(titulo("eqComMarca")).toBe("Garantia · Marca Fria MF-12");
    expect(titulo("eqSemMarca")).toMatch(/^Garantia · \S.*12\.000 BTU\/h$/);
  });
});
