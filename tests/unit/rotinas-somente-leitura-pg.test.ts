/**
 * Rotinas automáticas e a empresa em somente leitura (teste vencido ou fatura do Frivo em atraso), em PostgreSQL real.
 * A tela recusa toda gravação dela; a rotina também não cria fatura, conta, pedido de compra nem manda mensagem ao cliente
 * dela. A outra empresa, com os mesmos dados, segue normal. Ao regularizar, a rodada seguinte retoma. Nada sai de verdade.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { criptografar } from "@/lib/crypto";
import { hojeDiaCivil, partesBR } from "@/lib/fuso";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";

// A régua só cobra em dia útil: o dia do teste é fixo
await vi.hoisted(async () => (await import("../util/dia-util")).relogioEmDiaUtil());
vi.setConfig({ testTimeout: 90_000 });
const correio = vi.hoisted(() => ({ para: [] as string[] }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { correio.para.push(String(m.to)); return { data: { id: "x" } }; } }; } }));
// O dia da semana e a hora do teste não mudam o que sai
vi.mock("@/lib/mensagens/horario", async (o) => ({ ...(await o<object>()), diaDaSemanaBR: () => 3, diaDeMensagem: () => true, horarioDeMensagem: () => true }));
vi.mock("next/server", async (o) => ({ ...(await o<typeof import("next/server")>()), after: () => {} }));

describe.skipIf(!URL_PG)("rotinas: empresa em somente leitura (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_rot_leitura");
  let prisma: any;
  const { ano, mes, dia } = partesBR();
  const rotina = async (caminho: string) => {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
    const r: Response = await GET(new NextRequest(`http://localhost/api/${caminho}`, { headers: { authorization: "Bearer segredo-do-teste" } }));
    expect(r.status, `${caminho} ${await r.clone().text()}`).toBe(200);
  };
  const ROTINAS = ["cron/faturar-contratos", "cron/compras-recorrentes", "cron/regua-cobranca", "email/processar-lembretes", "cron/lembretes-pedido"];

  beforeAll(async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-teste");
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    await banco.subir();
    prisma = banco.prisma;
    const inicio = new Date(Date.UTC(ano, mes, 1));
    for (const [e, cnpj] of [["dia", "12345678000190"], ["leitura", "98765432000110"]]) {
      await prisma.empresa.create({ data: { id: e, nome: `Empresa ${e}`, cnpj, email: `${e}@exemplo.com` } });
      await prisma.configuracao.create({ data: { empresaId: e, reguaCobrancaAtiva: true } });
      await prisma.emailConfig.create({ data: { empresaId: e, ativo: true, apiKey: criptografar("re_teste"), remetente: `cobranca@${e}.com`, nomeRemetente: e, lembreteOrcNaoRespondido: true } });
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, nome: "Mercado", cpfCnpj: cnpj, email: `cliente@${e}.com`, emailsFaturamento: [`cliente@${e}.com`], diaFaturamento: 1, exigePcAntesNf: true, comprasEmail: `compras@${e}.com` } });
      await prisma.contrato.create({ data: { id: `k-${e}`, empresaId: e, clienteId: `c-${e}`, numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 900, dataInicio: inicio, diaFaturamento: 1, faturamentoAutomatico: true, aprovacaoAutomatica: true } });
      await prisma.contaPagarRecorrencia.create({ data: { id: `r-${e}`, empresaId: e, descricao: "Aluguel", favorecidoNome: "Imobiliária", valor: 1000, diaVencimento: 20, inicioAno: ano, inicioMes: mes + 1 } });
      await prisma.pedidoCompraRecorrencia.create({ data: { empresaId: e, nome: "Filtros", solicitanteId: `u-${e}`, proximaEm: hojeDiaCivil(), itens: { create: [{ empresaId: e, descricao: "Filtro" }] } } });
      await prisma.contaReceber.create({ data: { id: `cr-${e}`, empresaId: e, clienteId: `c-${e}`, numero: "R-1", descricao: "Serviço", valor: 100, status: "A_RECEBER", dataVencimento: hojeDiaCivil() } });
      await prisma.orcamento.create({ data: { empresaId: e, clienteId: `c-${e}`, codigo: `ORC-${e}`, nome: "Manutenção", tokenPublico: `tok-${e}`, criadoPorId: `u-${e}`, status: "ENVIADO", enviadoEm: new Date(Date.now() - 20 * 86_400_000), validadeEm: hojeDiaCivil(new Date(), 60) } });
    }
    await prisma.assinaturaFrivo.create({ data: { empresaId: "leitura", situacao: "TESTE", testeAte: hojeDiaCivil(new Date(), -1) } });
  }, 240_000);
  afterAll(async () => { vi.unstubAllEnvs(); await banco.descer(); });

  const feito = async (empresaId: string) => ({
    previsoes: (await prisma.contaReceber.count({ where: { empresaId, contratoId: { not: null } } })) > 0,
    faturas: (await prisma.medicao.count({ where: { empresaId } })) > 0,
    contasAPagar: (await prisma.contaPagar.count({ where: { empresaId } })) > 0,
    pedidos: await prisma.pedidoCompraInterno.count({ where: { empresaId } }),
    lembretes: await prisma.cobrancaLembrete.count({ where: { empresaId } }),
    mensagens: correio.para.filter((p) => p.includes(`@${empresaId}.com`)).length > 0,
  });

  it("a empresa em dia é atendida; a em somente leitura não ganha fatura, conta, pedido nem mensagem", async () => {
    for (const r of ROTINAS) await rotina(r);
    expect(dia).toBeGreaterThan(0);
    expect(await feito("dia")).toEqual({ previsoes: true, faturas: true, contasAPagar: true, pedidos: 1, lembretes: 1, mensagens: true });
    expect(await feito("leitura")).toEqual({ previsoes: false, faturas: false, contasAPagar: false, pedidos: 0, lembretes: 0, mensagens: false });
  });

  it("a assinatura regularizada: a rodada seguinte retoma, uma vez só", async () => {
    await prisma.assinaturaFrivo.update({ where: { empresaId: "leitura" }, data: { testeAte: hojeDiaCivil(new Date(), 10) } });
    for (const r of [...ROTINAS, ...ROTINAS]) await rotina(r);
    expect(await feito("leitura")).toEqual({ previsoes: true, faturas: true, contasAPagar: true, pedidos: 1, lembretes: 1, mensagens: true });
    expect(await prisma.medicao.count({ where: { empresaId: "leitura" } })).toBe(1);
  });
});
