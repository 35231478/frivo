/**
 * Anotação do Edione (varredura operacional, PR 3): as alterações feitas pelo técnico no cadastro do equipamento como
 * pendência. O painel de Pendências conta os equipamentos com dado alterado em campo ainda a conferir; o toque abre
 * Conferir cadastro (um equipamento só: a conferência só dele). Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/cadastro-a-conferir-pendencia-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { escopoDoSino } from "@/lib/alertas/sino";
import { painelDePendencias, type DadosPendencias } from "@/lib/alertas/pendencias";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cad_conferir_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const escopo = (permissoes: any, role = "OPERADOR", restrito = false) => escopoDoSino({ permissoes, role, restrito });
const itemDoPainel = (foraDoNumero: Record<string, unknown>, permissoes: any = permissoesTotais(), role = "ADMIN") =>
  painelDePendencias({ foraDoNumero: { contasPagarHoje: 0, contasReceberHoje: 0, ...foraDoNumero } } as unknown as DadosPendencias, escopo(permissoes, role))
    .flatMap((a) => a.itens).find((i) => i.id === "cadastrosAConferir");

describe("cadastro a conferir no painel de Pendências (puro)", () => {
  it("quem vê: quem confere o cadastro (Equipamentos › Editar); nunca o técnico nem o escopo restrito", () => {
    expect(escopo(permissoesTotais()).cadastrosAConferir).toBe(true);
    expect(escopo({ equipamentos: { visualizar: true } }).cadastrosAConferir).toBe(false);
    expect(escopo(PRESETS.TECNICO, "TECNICO").cadastrosAConferir).toBe(false);
    expect(escopo(permissoesTotais(), "ADMIN", true).cadastrosAConferir).toBe(false);
  });

  it("um equipamento: a conferência só dele; vários: a lista; zero: fora do painel", () => {
    expect(itemDoPainel({ cadastrosAConferir: 1, cadastroAConferirEquipamentoId: "eq1" })).toMatchObject({
      rotulo: "Equipamentos com dados alterados em campo", valor: 1, href: "/equipamentos/conferir?equipamentoId=eq1",
    });
    expect(itemDoPainel({ cadastrosAConferir: 3, cadastroAConferirEquipamentoId: null })).toMatchObject({ valor: 3, href: "/equipamentos/conferir" });
    expect(itemDoPainel({ cadastrosAConferir: 0 })).toBeUndefined();
    expect(itemDoPainel({ cadastrosAConferir: 2 }, { equipamentos: { visualizar: true } }, "OPERADOR")).toBeUndefined();
  });
});

describe.skipIf(!URL_PG)("cadastro a conferir: a contagem (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente Outra", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Sede" },
    ] });
    const eq = (id: string, empresaId = "e1", unidadeId = "un1") => ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: id });
    await prisma.equipamento.createMany({ data: [eq("eqA"), eq("eqB"), eq("eqC"), eq("eqOutra", "e2", "un2")] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const alteracao = (equipamentoId: string, campo: string, situacao = "PENDENTE", empresaId = "e1") =>
    ({ empresaId, equipamentoId, campo, valorAntes: "x", valorDepois: "y", situacao });

  it("conta os equipamentos (não as alterações), só os pendentes e só da empresa", async () => {
    const { contarCadastrosAConferir } = await import("@/lib/equipamento/alteracoes-campo-server");
    expect(await contarCadastrosAConferir("e1")).toEqual({ cadastrosAConferir: 0, cadastroAConferirEquipamentoId: null });

    await prisma.equipamentoAlteracaoCampo.createMany({ data: [
      alteracao("eqA", "modelo"), alteracao("eqA", "marca"),
      alteracao("eqC", "capacidade", "MANTIDA"),
      alteracao("eqOutra", "modelo", "PENDENTE", "e2"),
    ] });
    expect(await contarCadastrosAConferir("e1")).toEqual({ cadastrosAConferir: 1, cadastroAConferirEquipamentoId: "eqA" });

    await prisma.equipamentoAlteracaoCampo.create({ data: alteracao("eqB", "numeroSerie") });
    expect(await contarCadastrosAConferir("e1")).toEqual({ cadastrosAConferir: 2, cadastroAConferirEquipamentoId: null });
    expect(await contarCadastrosAConferir("e2")).toEqual({ cadastrosAConferir: 1, cadastroAConferirEquipamentoId: "eqOutra" });
  });

  it("decidida a alteração, o equipamento sai do número", async () => {
    const { contarCadastrosAConferir } = await import("@/lib/equipamento/alteracoes-campo-server");
    await prisma.equipamentoAlteracaoCampo.updateMany({ where: { equipamentoId: "eqB" }, data: { situacao: "MANTIDA" } });
    expect(await contarCadastrosAConferir("e1")).toEqual({ cadastrosAConferir: 1, cadastroAConferirEquipamentoId: "eqA" });
  });
});
