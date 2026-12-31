/**
 * "Configurar cobrança" na rota de verdade: a prévia não grava, o suspenso continua sem cobrança, o ativo e o da outra
 * empresa ficam como estão, e a cobrança só nasce na reativação, com o vencimento de cada contrato. Dados fictícios.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/cobranca-lote-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { permissoesTotais } from "@/lib/permissoes";
import { NextRequest } from "next/server";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("configurar cobrança em lote (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_cobranca_lote");
  let prisma: any;
  const enviar = async (corpo: unknown) => {
    const { POST } = await import("@/app/api/contratos/cobranca/route");
    const r = await POST(new NextRequest("http://x/api/contratos/cobranca", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: r.status, corpo: await r.json() };
  };
  const tudo = { diaFaturamento: 1, servicoId: "s1", formaPagamento: "BOLETO", contaBancariaId: "b1", faturamentoAutomatico: true, aprovacaoAutomatica: true, emitirNfseAuto: true, emitirBoletoAuto: true };
  const TODOS = ["ct1", "ct2", "ativo", "vizinho"];

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" }, { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" }] });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" }] });
    await prisma.servico.createMany({ data: [{ id: "s1", empresaId: "e1", nome: "Manutenção preventiva" }, { id: "s2", empresaId: "e2", nome: "Serviço da vizinha" }] });
    await prisma.contaBancaria.createMany({ data: [{ id: "b1", empresaId: "e1", nome: "Banco Sul" }, { id: "b2", empresaId: "e2", nome: "Banco da vizinha" }] });
    const ct = (id: string, empresaId: string, status: string, diaVencimento: number) => ({
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", status, periodicidade: "MENSAL",
      dataInicio: new Date("2026-02-01T00:00:00Z"), dataFim: new Date("2028-01-31T00:00:00Z"), valorMensal: 500, diaVencimento,
    });
    await prisma.contrato.createMany({ data: [ct("ct1", "e1", "SUSPENSO", 10), ct("ct2", "e1", "SUSPENSO", 20), ct("ativo", "e1", "ATIVO", 10), ct("vizinho", "e2", "SUSPENSO", 10)] });
    logarComo(sessao, { id: "uAdmin", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } as any);
  }, 180_000);
  afterAll(() => banco.descer());

  const fotografia = async () => JSON.stringify([await prisma.contrato.findMany({ orderBy: { id: "asc" } }), await prisma.contratoItem.count(), await prisma.contaReceber.count(), await prisma.contratoHistoricoStatus.count()]);

  it("a prévia mostra cada um e não grava nada", async () => {
    const antes = await fotografia();
    const r = await enviar({ ids: TODOS, simular: true, ...tudo });
    expect(r.status).toBe(200);
    expect(r.corpo.linhas.map((l: any) => [l.id, l.mudancas.length > 0, l.motivo])).toEqual([
      ["ct1", true, null], ["ct2", true, null], ["ativo", false, "Só o contrato suspenso: o ativo se edita na ficha dele"], ["vizinho", false, "Contrato não encontrado. Atualize a página."],
    ]);
    expect(await fotografia()).toBe(antes);
  });

  it("recusa serviço e conta de outra empresa, pedido vazio e quem não pode", async () => {
    const antes = await fotografia();
    expect((await enviar({ ids: ["ct1"], servicoId: "s2" })).status).toBe(400);
    expect((await enviar({ ids: ["ct1"], contaBancariaId: "b2" })).status).toBe(400);
    expect((await enviar({ ids: ["ct1"] })).corpo.erro).toBe("Preencha ao menos um campo.");
    const semMedicoes: any = permissoesTotais(); semMedicoes.financeiro.medicoes = false;
    logarComo(sessao, { id: "uAdmin", empresaId: "e1", role: "USUARIO", permissoes: semMedicoes } as any);
    expect((await enviar({ ids: ["ct1"], ...tudo })).corpo.linhas[0].motivo).toMatch(/Financeiro › Faturamento de contratos/);
    const semContratos: any = permissoesTotais(); semContratos.contratos.editar = false;
    logarComo(sessao, { id: "uAdmin", empresaId: "e1", role: "USUARIO", permissoes: semContratos } as any);
    expect((await enviar({ ids: ["ct1"], ...tudo })).status).toBe(403);
    logarComo(sessao, { id: "uAdmin", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } as any);
    expect(await fotografia()).toBe(antes);
  });

  it("grava só nos suspensos, com histórico, sem criar cobrança; na reativação cada um vence no seu dia", async () => {
    const r = await enviar({ ids: TODOS, ...tudo });
    expect(r.corpo.linhas.filter((l: any) => !l.motivo).map((l: any) => l.id)).toEqual(["ct1", "ct2"]);
    const [c1, c2, ativo, vizinho] = await Promise.all(["ct1", "ct2", "ativo", "vizinho"].map((id) => prisma.contrato.findUnique({ where: { id }, include: { itens: true } })));
    for (const [c, dia] of [[c1, 10], [c2, 20]] as const) {
      expect(c).toMatchObject({ status: "SUSPENSO", diaFaturamento: 1, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: dia, servicoId: "s1", contaBancariaId: "b1", formaPagamento: "BOLETO", faturamentoAutomatico: true, emitirNfseAuto: true, emitirBoletoAuto: true });
      expect(Number(c.valorMensal)).toBe(500);
      expect(c.itens.map((i: any) => [i.servicoId, Number(i.valorUnitario)])).toEqual([["s1", 500]]);
    }
    expect(ativo).toMatchObject({ diaFaturamento: null, faturamentoAutomatico: false });
    expect(vizinho).toMatchObject({ diaFaturamento: null, faturamentoAutomatico: false });
    expect(await prisma.contaReceber.count({ where: { contratoId: { in: ["ct1", "ct2"] } } })).toBe(0);
    expect((await prisma.contratoHistoricoStatus.findMany({ where: { contratoId: "ct1" } })).map((h: any) => [h.statusNovo, h.motivo.startsWith("Cobrança configurada em lote: Geração: dia 1")])).toEqual([["SUSPENSO", true]]);

    const { reativarContrato } = await import("@/lib/acoes-massa/regras");
    for (const id of ["ct1", "ct2"]) expect((await reativarContrato(id, { empresaId: "e1", usuarioId: "uAdmin", usuarioNome: "Admin Um" } as any)).ok).toBe(true);
    for (const [id, dia] of [["ct1", 10], ["ct2", 20]] as const) {
      const previstas = await prisma.contaReceber.findMany({ where: { contratoId: id, status: "PREVISTO" }, select: { dataVencimento: true } });
      expect(previstas.length).toBeGreaterThan(0);
      expect(new Set(previstas.map((p: any) => p.dataVencimento.getUTCDate()))).toEqual(new Set([dia]));
    }
  });
});
