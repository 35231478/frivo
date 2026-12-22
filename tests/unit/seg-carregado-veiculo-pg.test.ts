/**
 * SEG-22 (varredura de segurança 18/12) — o "Carregado" do app aceitava qualquer veículo e qualquer OS da empresa.
 *
 * Antes: no app do colaborador, `POST /api/tecnico/estoque/carregado` gravava a transferência para o veículo de outro
 * técnico e ligada a uma OS em que ele não tem atividade (o saldo do veículo alheio subia). Agora, no modo técnico:
 * - o veículo tem de ser dele: o padrão do cadastro, o que ele é responsável ou o de uma equipe em que está;
 * - a OS e a atividade têm de ter atividade dele;
 * - fora disso, 403 e nada é gravado. O escritório continua registrando para qualquer veículo e OS da empresa.
 * Veículo/OS de outra empresa continuam no 400 de antes (registrarCarregado).
 *   PG_TESTE_URL=... npx vitest run tests/unit/seg-carregado-veiculo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

// Os textos de lib/estoque/veiculo (importar o módulo aqui criaria o Prisma antes do banco do teste)
const MSG_VEICULO_FORA_DO_TECNICO = "Este veículo não é seu nem da sua equipe. Fale com o escritório.";
const MSG_OS_FORA_DO_TECNICO = "Esta OS não está atribuída a este colaborador. Fale com o escritório.";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_seg22_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "uT@ficticio.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoEscritorio = () => { sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function carregado(corpo: Record<string, unknown>) {
  const { POST } = await import("@/app/api/tecnico/estoque/carregado/route");
  const res: Response = await POST(new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("SEG-22 — o Carregado só no veículo e na OS do técnico (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/estoque/carregado/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", controlarEstoqueVeiculo: true } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@ficticio.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "João", email: "uT@ficticio.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.veiculo.createMany({ data: [
      { id: "vPadrao", empresaId: "e1", placa: "TST1A01", modelo: "Do João" },
      { id: "vResp", empresaId: "e1", placa: "TST1A02", modelo: "Responsável" },
      { id: "vEquipe", empresaId: "e1", placa: "TST1A03", modelo: "Da equipe" },
      { id: "vOutro", empresaId: "e1", placa: "TST1A04", modelo: "Do Pedro" },
      { id: "vE2", empresaId: "e2", placa: "TST9Z87", modelo: "Da outra" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Teste", cpf: "1", telefone: "1", email: "uT@ficticio.test", veiculoId: "vPadrao" },
      { id: "t2", empresaId: "e1", nome: "Pedro Teste", cpf: "2", telefone: "2", veiculoId: "vOutro" },
    ] });
    await prisma.veiculo.update({ where: { id: "vResp" }, data: { responsavelId: "t1" } });
    await prisma.equipe.create({ data: { id: "eqA", empresaId: "e1", nome: "Equipe A", membros: { connect: [{ id: "t1" }] } } });
    await prisma.veiculo.update({ where: { id: "vEquipe" }, data: { equipeId: "eqA" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente Teste", cpfCnpj: "1" } });
    await prisma.ordemServico.createMany({ data: [
      { id: "oMinha", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uA", descricao: "x" },
      { id: "oDoPedro", empresaId: "e1", numero: "OS-2", clienteId: "c1", criadoPorId: "uA", descricao: "x" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "aMinha", empresaId: "e1", ordemServicoId: "oMinha", tecnicoId: "t1", titulo: "Visita" },
      { id: "aDoPedro", empresaId: "e1", ordemServicoId: "oDoPedro", tecnicoId: "t2", titulo: "Visita" },
    ] });
    await prisma.produto.create({ data: { id: "pBac", empresaId: "e1", codigo: 1, nome: "Bactericida (fictício)", unidade: "L", saldo: 10, controlaEstoque: true } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("técnico: veículo de outro colaborador, 403 e nada gravado", async () => {
    comoTecnico();
    const r = await carregado({ produtoId: "pBac", quantidade: 1, veiculoId: "vOutro" });
    expect([r.status, r.json?.erro]).toEqual([403, MSG_VEICULO_FORA_DO_TECNICO]);
    expect(await prisma.estoqueTransferencia.count({ where: { veiculoId: "vOutro" } })).toBe(0);
  });

  it("técnico: OS ou atividade em que ele não tem atividade, 403 e nada gravado", async () => {
    comoTecnico();
    for (const corpo of [{ ordemServicoId: "oDoPedro" }, { atividadeId: "aDoPedro" }, { ordemServicoId: "oDoPedro", atividadeId: "aDoPedro" }]) {
      const r = await carregado({ produtoId: "pBac", quantidade: 1, ...corpo });
      expect([r.status, r.json?.erro]).toEqual([403, MSG_OS_FORA_DO_TECNICO]);
    }
    expect(await prisma.estoqueTransferencia.count({ where: { ordemServicoId: "oDoPedro" } })).toBe(0);
  });

  it("técnico continua: o veículo padrão, o que é responsável, o da equipe, na OS dele", async () => {
    comoTecnico();
    for (const veiculoId of [undefined, "vPadrao", "vResp", "vEquipe"]) {
      const r = await carregado({ produtoId: "pBac", quantidade: 1, ordemServicoId: "oMinha", atividadeId: "aMinha", ...(veiculoId && { veiculoId }) });
      expect(r.status).toBe(201);
    }
    // de outra empresa: o 400 de antes
    expect((await carregado({ produtoId: "pBac", quantidade: 1, veiculoId: "vE2" })).status).toBe(400);
  });

  it("escritório: qualquer veículo e OS da empresa, como antes", async () => {
    comoEscritorio();
    const r = await carregado({ produtoId: "pBac", quantidade: 1, veiculoId: "vOutro", ordemServicoId: "oDoPedro", atividadeId: "aDoPedro" });
    expect(r.status).toBe(201);
  });
});
