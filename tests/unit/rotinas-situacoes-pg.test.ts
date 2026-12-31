/**
 * Rotinas da madrugada em situações do dia a dia (PostgreSQL real, tudo simulado): mês fechado, cadastro inativo e rotina
 * que ficou dias sem rodar. Complementa docs/varredura/rotinas-da-madrugada.md.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { criptografar } from "@/lib/crypto";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";

vi.setConfig({ testTimeout: 90_000 });
const correio = vi.hoisted(() => ({ para: [] as string[] }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { correio.para.push(String(m.to)); return { data: { id: "x" } }; } }; } }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));

const dia = (d: string) => new Date(`${d}T00:00:00Z`);

describe.skipIf(!URL_PG)("rotinas: mês fechado, cadastro inativo e dias sem rodar (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_rot_situ");
  let prisma: any;
  const relogio = (iso: string) => vi.setSystemTime(new Date(iso));
  const rotina = async (caminho: string) => {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
    const r: Response = await GET(new NextRequest(`http://localhost/api/${caminho}`, { headers: { authorization: "Bearer segredo-do-teste" } }));
    expect(r.status, `${caminho} ${await r.clone().text()}`).toBe(200);
  };
  // O atualizadoEm sai do relógio real, não do simulado: a partir de 31/12/2026 o contrato pareceria alterado depois do dia de faturar
  const contrato = (id: string, clienteId: string, o = {}) => prisma.contrato.create({ data: {
    id, empresaId: "e1", clienteId, numero: id, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 900, dataInicio: dia("2026-11-01"),
    diaFaturamento: 30, faturamentoAutomatico: true, aprovacaoAutomatica: true, atualizadoEm: new Date(), ...o,
  } });

  beforeAll(async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-teste");
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    await banco.subir();
    prisma = banco.prisma;
    vi.useFakeTimers({ toFake: ["Date"] });
    relogio("2026-12-15T11:23:00Z"); // terça
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reguaCobrancaAtiva: true } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "c@x.com", nomeRemetente: "x" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    for (const [id, ativo] of [["ativo", true], ["inativo", false]] as const) await prisma.cliente.create({ data: { id, empresaId: "e1", nome: id, cpfCnpj: ativo ? "11222333000181" : "11444777000161", ativo, emailsFaturamento: [`${id}@cliente.com`] } });
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); vi.unstubAllEnvs(); await banco.descer(); });

  it("faturamento parado em 30 e 31/12 e dezembro fechado: a rodada de janeiro fatura uma vez, sem mudar o valor de dezembro", async () => {
    await contrato("CT-1", "ativo");
    await rotina("cron/faturar-contratos"); // cria as previsões
    const deDezembro = () => prisma.contaReceber.findMany({ where: { contratoId: "CT-1", refAno: 2026, refMes: 12 }, select: { status: true, valor: true } });
    expect((await deDezembro()).map((c: any) => [c.status, Number(c.valor)])).toEqual([["PREVISTO", 900]]);
    relogio("2027-01-02T11:23:00Z"); // sábado
    await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-12", acao: "FECHAR", usuarioId: "u1", usuarioNome: "Ana", criadoEm: new Date() } });
    await rotina("cron/faturar-contratos");
    await rotina("cron/faturar-contratos");
    expect((await deDezembro()).map((c: any) => Number(c.valor))).toEqual([900]);
    expect(await prisma.medicao.count({ where: { contratoId: "CT-1", mes: 12, ano: 2026 } })).toBe(1);
  });

  it("cliente inativo: o contrato que continua ativo segue sendo faturado, e a dívida segue cobrada", async () => {
    relogio("2027-01-05T12:31:00Z");
    await contrato("CT-2", "inativo", { diaFaturamento: 5 });
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "inativo", numero: "R-9", descricao: "Serviço", valor: 100, status: "A_RECEBER", dataVencimento: dia("2027-01-05") } });
    await rotina("cron/faturar-contratos");
    expect(await prisma.medicao.count({ where: { contratoId: "CT-2" } })).toBe(1);
    await rotina("cron/regua-cobranca");
    expect(correio.para.filter((p) => p === "inativo@cliente.com").length).toBeGreaterThan(0);
  });

  it("compra recorrente três semanas parada: um pedido só, e a próxima data segue o calendário", async () => {
    await prisma.pedidoCompraRecorrencia.create({ data: { id: "rec", empresaId: "e1", nome: "Filtros", solicitanteId: "u1", frequencia: "SEMANAL", proximaEm: dia("2026-12-15"), itens: { create: [{ empresaId: "e1", descricao: "Filtro" }] } } });
    await rotina("cron/compras-recorrentes");
    await rotina("cron/compras-recorrentes");
    expect(await prisma.pedidoCompraInterno.count({ where: { empresaId: "e1" } })).toBe(1);
    expect((await prisma.pedidoCompraRecorrencia.findUnique({ where: { id: "rec" } })).proximaEm.toISOString().slice(0, 10)).toBe("2027-01-12");
  });
});
