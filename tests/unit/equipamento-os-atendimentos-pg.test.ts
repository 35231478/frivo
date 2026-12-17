/**
 * Varredura do operacional (anotação do Edione, 07/12): a aba Atendimentos da edição do equipamento dizia
 * "Nenhuma ordem de serviço registrada" para o equipamento atendido. Ela olhava só a OS ligada direto ao
 * equipamento; agora usa o critério da ficha (lib/equipamento-os.ts), com PostgreSQL real:
 *  - OS ligada direto, OS com o equipamento na lista da atividade e OS com serviço adicional nele entram;
 *  - OS de outro equipamento e de outra empresa não entram;
 *  - com "Ver só os próprios" em OS, só as OS do escopo de quem vê.
 * Dados fictícios.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/equipamento-os-atendimentos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { whereOsDoEquipamento } from "@/lib/equipamento-os";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_eq_os_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

vi.setConfig({ testTimeout: 60_000 });

describe("a edição do equipamento usa o critério da ficha", () => {
  it("a página de edição busca a última manutenção com whereOsDoEquipamento e o escopo de quem vê (a lista de OS saiu da edição no 17/12, EQ M6)", () => {
    const fonte = fs.readFileSync(path.join(RAIZ, "app/(dashboard)/equipamentos/[id]/editar/page.tsx"), "utf8");
    expect(fonte).toContain("whereOsDoEquipamento(empresaId, id, filtroOrdens(session!.user))");
    expect(fonte).not.toMatch(/ordensServico:\s*\{\s*orderBy/);
    // EQ M6: uma consulta só (a última OS concluída), não as 30 últimas OS
    expect(fonte).toContain('orderBy: { dataConclusao: "desc" }');
    expect(fonte).not.toContain("take: 30");
    expect(fonte).toContain("ultimaManutencao: ultima?.dataConclusao ?? null");
  });

  it("EQ M6 (17/12): a edição não repete a aba Atendimentos da ficha; a Última manutenção continua", () => {
    const form = fs.readFileSync(path.join(RAIZ, "components/forms/equipamento-form.tsx"), "utf8");
    expect(form).not.toMatch(/id: "historico"/);
    expect(form).not.toContain("HistoricoOs");
    expect(form).not.toContain("Nenhuma ordem de serviço registrada");
    expect(form).toContain('label="Última manutenção"');
    expect(form).toContain("initialData?.ultimaManutencao");
  });
});

describe.skipIf(!URL_PG)("Atendimentos do equipamento (PostgreSQL real)", () => {
  let prisma: any;
  const numeros = async (empresaId: string, equipamentoId: string, escopo = {}) =>
    (await prisma.ordemServico.findMany({ where: whereOsDoEquipamento(empresaId, equipamentoId, escopo), orderBy: { numero: "asc" }, select: { numero: true } }))
      .map((o: { numero: string }) => o.numero);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Fictícia", email: "uA@ficticio.test", senha: "x" },
      { id: "uV", empresaId: "e1", nome: "Vera Fictícia", email: "uV@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto Fictício", email: "uB@ficticio.test", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "11444777000161" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Matriz" },
    ] });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "M1", nome: "Split 1" },
      { id: "eq2", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "M2", nome: "Split 2" },
    ] });
    const os = (id: string, numero: string, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({
      data: { id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "OS fictícia", ...extra },
    });
    const atividade = (id: string, ordemServicoId: string, empresaId = "e1") =>
      prisma.atividadeOs.create({ data: { id, empresaId, ordemServicoId, titulo: "Preventiva", status: "CONCLUIDA" } });

    await os("osDireta", "OS-0001", { equipamentoId: "eq1" });
    await os("osLista", "OS-0002");
    await atividade("aLista", "osLista");
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "aLista", equipamentoId: "eq1" } });
    await os("osAdicional", "OS-0003");
    await atividade("aAdicional", "osAdicional");
    await prisma.servicoAdicional.create({ data: { empresaId: "e1", ordemServicoId: "osAdicional", atividadeId: "aAdicional", equipamentoId: "eq1", descricao: "Troca de capacitor" } });
    await os("osOutroEquip", "OS-0004");
    await atividade("aOutro", "osOutroEquip");
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "aOutro", equipamentoId: "eq2" } });
    await os("osDaVera", "OS-0005", { criadoPorId: "uV" });
    await atividade("aVera", "osDaVera");
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "aVera", equipamentoId: "eq1" } });
    await prisma.ordemServico.create({ data: { id: "osE2", empresaId: "e2", numero: "OS-0001", clienteId: "c2", unidadeId: "un2", criadoPorId: "uB", descricao: "OS da outra" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("ligação direta, lista da atividade e serviço adicional entram; outro equipamento não", async () => {
    expect(await numeros("e1", "eq1")).toEqual(["OS-0001", "OS-0002", "OS-0003", "OS-0005"]);
    expect(await numeros("e1", "eq2")).toEqual(["OS-0004"]);
  });

  it("outra empresa não vê as OS do equipamento", async () => {
    expect(await numeros("e2", "eq1")).toEqual([]);
  });

  it("com Ver só os próprios, só as OS do escopo de quem vê", async () => {
    const { filtroOrdens } = await import("@/lib/escopo/proprios");
    const vera = { id: "uV", role: "OPERADOR", permissoes: { ordens: { visualizar: true, verSoProprios: true } } } as any;
    const escopo = filtroOrdens(vera);
    expect(Object.keys(escopo)).not.toHaveLength(0);
    expect(await numeros("e1", "eq1", escopo)).toEqual(["OS-0005"]);
  });
});
