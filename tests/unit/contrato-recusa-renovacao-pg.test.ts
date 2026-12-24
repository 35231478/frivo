/**
 * O cliente recusou a renovação: fica no Histórico, com o motivo, e nada mais muda. PostgreSQL real, dados fictícios.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-recusa-renovacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";
import { montarPermissoes } from "@/lib/permissoes";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { dataDaChave, fimSugerido, recusaDaVigencia } from "@/lib/contratos/renovacao";
import { tituloDoHistoricoSemTroca } from "@/lib/contratos/valor-contrato";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

describe("a recusa que vale para a vigência de agora", () => {
  const h = (motivo: string | null, createdAt: string) => ({ motivo, createdAt });
  it("a mais recente da mesma vigência; renovado o contrato, a antiga fica só no Histórico", () => {
    const hist = [
      h("Renovação recusada pelo cliente (vigência até 31/12/2026): achou caro", "2026-11-01T12:00:00Z"),
      h("Renovação recusada pelo cliente (vigência até 31/12/2026): fechou com outra empresa", "2026-12-01T12:00:00Z"),
      h("Vendedor trocado", "2026-12-02T12:00:00Z"), h(null, "2026-12-03T12:00:00Z"),
    ];
    expect(recusaDaVigencia(hist, "2026-12-31")).toEqual({ em: "2026-12-01T12:00:00.000Z", motivo: "fechou com outra empresa" });
    expect(recusaDaVigencia(hist, "2027-12-31")).toBeNull();
  });
  it("o título da linha: a recusa não aparece como contrato renovado", () => {
    expect(tituloDoHistoricoSemTroca("Renovação recusada pelo cliente (vigência até 31/12/2026): caro")).toBe("Cliente recusou a renovação");
    expect(tituloDoHistoricoSemTroca("Renovação: vigência de 31/12/2026 para 31/12/2027")).toBe("Contrato renovado");
  });
});

describe.skipIf(!URL_PG)("Cliente recusou a renovação (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_recusa");
  let prisma: any;
  const fim = chaveDiaCivil(hojeDiaCivil(new Date(), 10));
  const recusar = (id: string, corpo: Record<string, unknown> = {}) => chamarRota("contratos/[id]/renovacao/recusa", "POST", { motivo: "Fechou com outra empresa", fimEsperado: fim, ...corpo }, { id });
  const linhas = (contratoId: string) => prisma.contratoHistoricoStatus.findMany({ where: { contratoId }, orderBy: { createdAt: "asc" } });

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uVe", empresaId: "e1", nome: "Só vê", email: "v1@ficticio.test", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    const ct = (id: string, status: string, dias: number | null, empresaId = "e1") => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", status,
      valorMensal: 1000, periodicidade: "MENSAL", dataInicio: hojeDiaCivil(new Date(), -300), dataFim: dias == null ? null : hojeDiaCivil(new Date(), dias),
    });
    await prisma.contrato.createMany({ data: [
      ct("ct-a", "ATIVO", 10), ct("ct-er", "EM_RENOVACAO", 10), ct("ct-enc", "ENCERRADO", 10), ct("ct-ind", "ATIVO", null), ct("ct-viz", "ATIVO", 10, "e2"),
    ] });
    await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", contratoId: "ct-a", numero: "CR1", descricao: "Mensalidade", valor: 1000, status: "PREVISTO", dataVencimento: hojeDiaCivil(new Date(), 5) } });
    logarComo(sessao);
  }, 180_000);
  afterAll(() => banco.descer());

  it("grava o motivo e quem registrou; situação, fim e cobrança ficam iguais; o segundo clique não repete", async () => {
    const antes = await prisma.contrato.findUnique({ where: { id: "ct-a" } });
    expect((await recusar("ct-a")).status).toBe(200);
    expect((await recusar("ct-a")).status).toBe(200);
    const h = await linhas("ct-a");
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ statusAnterior: "ATIVO", statusNovo: "ATIVO", usuarioId: "uAdmin", motivo: `Renovação recusada pelo cliente (vigência até ${dataDaChave(fim)}): Fechou com outra empresa` });
    expect(await prisma.contrato.findUnique({ where: { id: "ct-a" } })).toEqual(antes);
    expect(await prisma.contaReceber.findUnique({ where: { id: "cr1" } })).toMatchObject({ status: "PREVISTO" });
    // Em renovação também recusa, e segue Em renovação
    expect((await recusar("ct-er")).status).toBe(200);
    expect((await linhas("ct-er"))[0]).toMatchObject({ statusAnterior: "EM_RENOVACAO", statusNovo: "EM_RENOVACAO" });
  });

  it("o cliente voltou atrás: ainda renova, e a recusa da vigência antiga não vale para a nova", async () => {
    expect((await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: fimSugerido(fim), fimEsperado: fim }, { id: "ct-a" })).status).toBe(200);
    const h = await linhas("ct-a");
    expect(h).toHaveLength(2);
    expect([recusaDaVigencia(h, fim)?.motivo, recusaDaVigencia(h, fimSugerido(fim))]).toEqual(["Fechou com outra empresa", null]);
    // a tela aberta antes da renovação não grava
    expect((await recusar("ct-a", { motivo: "Outro motivo" })).status).toBe(409);
    expect(await linhas("ct-a")).toHaveLength(2);
  });

  it("sem motivo, encerrado, sem fim, de outra empresa e sem permissão: nada é gravado", async () => {
    expect((await recusar("ct-er", { motivo: "  " })).status).toBe(400);
    expect([(await recusar("ct-enc")).status, (await recusar("ct-ind")).status, (await recusar("ct-viz")).status]).toEqual([409, 409, 404]);
    logarComo(sessao, { id: "uVe", role: "OPERADOR", permissoes: montarPermissoes({ contratos: ["visualizar"] }) });
    expect((await recusar("ct-er", { motivo: "Outro" })).status).toBe(403);
    logarComo(sessao);
    expect(await prisma.contratoHistoricoStatus.count({ where: { contratoId: { in: ["ct-enc", "ct-ind", "ct-viz"] } } })).toBe(0);
    expect(await linhas("ct-er")).toHaveLength(1);
  });
});
