/**
 * Histórico do cliente (24/12), no PostgreSQL de verdade: a rota separa o que falta do que já foi. O contrato do ano, com
 * mais visitas futuras do que o limite da aba, não tira as feitas da resposta; a visita de OS cancelada vem como cancelada.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

describe.skipIf(!URL_PG)("Histórico do cliente (PostgreSQL real)", () => {
  const banco = bancoDeTeste("cliente_historico");
  beforeAll(async () => {
    const prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "e1", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Ana", email: "ana@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hotel Mar Azul" } });
    const os = (id: string, status: string) => ({ id, empresaId: "e1", numero: id, descricao: id, clienteId: "c1", criadoPorId: "uAdmin", status });
    await prisma.ordemServico.createMany({ data: [os("OS-ANO", "EM_ANDAMENTO"), os("OS-FEITA", "CONCLUIDA"), os("OS-CANC", "CANCELADA")] });
    const at = (id: string, ordemServicoId: string, status: string, quando: Date, extra = {}) => ({ id, empresaId: "e1", titulo: "Visita", ordemServicoId, status, dataAgendada: quando, ...extra });
    const dia = 86_400_000, hoje = Date.now();
    await prisma.atividadeOs.createMany({ data: [
      ...Array.from({ length: 320 }, (_, i) => at(`f${String(i).padStart(3, "0")}`, "OS-ANO", "AGENDADA", new Date(hoje + (i + 1) * dia))),
      at("feita1", "OS-ANO", "CONCLUIDA", new Date(hoje - 5 * dia), { concluidaEm: new Date(hoje - 5 * dia) }),
      at("feita2", "OS-FEITA", "CONCLUIDA", new Date(hoje - 9 * dia), { concluidaEm: new Date(hoje - 9 * dia) }),
      at("esquecida", "OS-FEITA", "AGENDADA", new Date(hoje - 9 * dia)),
      at("caiu", "OS-CANC", "AGENDADA", new Date(hoje + 2 * dia)),
      at("arquivada", "OS-ANO", "AGENDADA", new Date(hoje + dia), { arquivadaEm: new Date() }),
    ] });
    logarComo(sessao);
  });
  afterAll(() => banco.descer());

  it("320 visitas futuras do contrato não escondem as feitas, e as próximas são as mais perto", async () => {
    const r = await chamarRota("clientes/[id]/atendimentos", "GET", undefined, { id: "c1" });
    expect(r.status).toBe(200);
    const por = (s: string) => r.json.atividades.filter((a: any) => a.status === s).map((a: any) => a.id);
    expect(por("CONCLUIDA")).toEqual(["feita1", "feita2"]);
    expect(por("CANCELADA")).toEqual(["caiu"]);
    const proximas = por("AGENDADA");
    expect(proximas).toHaveLength(300);
    expect(proximas).toContain("f000");
    expect(proximas).not.toContain("f319");
    expect(proximas).not.toContain("esquecida");
    expect(proximas).not.toContain("arquivada");
    expect(r.json.cortada).toBe(true);
  });
});
