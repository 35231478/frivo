/**
 * Ao mesmo tempo, as rotinas automáticas e as pessoas (PostgreSQL real e rotas reais): a rotina da manhã rodando duas
 * vezes, ou junto com quem fatura, recebe, gera o pedido ou publica o plano de manutenção. O banco é simulado.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/ao-mesmo-tempo-rotinas-pg
 */
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR, partesBR } from "@/lib/fuso";
import { chamar, juntos, JUNTOS, prepararBanco, type Resposta } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_amt_rot_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarEmail: vi.fn(async () => ({ ok: true })), enviarMedicao: vi.fn(async () => ({ ok: true })), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));
// O banco responde "pago" para todo boleto: nenhuma chamada sai daqui
vi.mock("@/lib/bancos", async (orig) => ({ ...(await orig<object>()), adaptadorDoBoleto: () => ({
  id: "INTER", consultar: async () => ({}), contaDeRecebimento: async () => "cb1",
  ler: () => ({ situacaoBanco: "RECEBIDO", conferencia: "PAGO", codigos: {}, valorRecebido: 700, dataPagamento: () => new Date(`${chaveHojeBR()}T00:00:00Z`) }),
}) }));

describe.skipIf(!URL_PG)("Ao mesmo tempo: as rotinas e as pessoas (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const { ano, mes } = partesBR();
  const hoje = () => new Date(`${chaveHojeBR()}T00:00:00Z`);
  const semErroInterno = (rs: Resposta[]) => expect(rs.filter((r) => r.status >= 500).map((r) => r.json), "nenhum erro interno").toEqual([]);
  async function rotina(nome: string): Promise<Resposta> {
    const { GET } = await import(/* @vite-ignore */ `@/app/api/cron/${nome}/route`);
    const res: Response = await GET(new NextRequest(`http://localhost/api/cron/${nome}`, { headers: { authorization: "Bearer segredo-do-teste" } }));
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  beforeAll(async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-teste");
    prisma = await prepararBanco(URL_PG!, SCHEMA, ["2026-11-14_faturamento_travas_retencoes.sql"]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5 } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01" } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Peças Sul" } });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", padrao: true } });
    await prisma.equipamento.create({ data: { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4" } });
    sessao.atual = { user: { id: "u1", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(async () => { await prisma.contrato.updateMany({ data: { status: "ENCERRADO" } }); await prisma.pedidoCompraRecorrencia.updateMany({ data: { ativo: false } }); });

  const contrato = async (extra: Record<string, unknown> = {}) => {
    const r = await chamar("contratos", "POST", {}, {
      numero: `CT-${++n}`, clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 900, dataInicio: `${ano}-${String(mes + 1).padStart(2, "0")}-01`, diaFaturamento: 1, faturamentoAutomatico: true, ...extra,
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id as string;
  };
  const faturas = (contratoId: string) => prisma.medicao.count({ where: { contratoId, mes: mes + 1, ano, status: { not: "CANCELADA" } } });

  describe.each(JUNTOS)("%i pedidos juntos", (N) => {
    it("faturamento automático rodando várias vezes: uma fatura do contrato no mês", async () => {
      const k = await contrato();
      semErroInterno(await juntos(N, () => rotina("faturar-contratos")));
      expect(await faturas(k)).toBe(1);
      expect(await prisma.contaReceber.count({ where: { contratoId: k, refAno: ano, refMes: mes + 1, status: { not: "CANCELADO" } } })).toBe(1);
    });
    it("faturamento automático e Faturar o mês juntos: uma fatura", async () => {
      const k = await contrato();
      const competencia = `${ano}-${String(mes + 1).padStart(2, "0")}`;
      const rs = await juntos(N, (i) => i % 2 ? rotina("faturar-contratos") : chamar("faturar-mes", "POST", {}, { competencia, clientes: [{ clienteId: "c1", chaves: [`contrato:${k}`] }] }));
      semErroInterno(rs);
      expect(await faturas(k), JSON.stringify(rs.map((r) => r.json)).slice(0, 600)).toBe(1);
      expect(await prisma.contaReceber.count({ where: { contratoId: k, refAno: ano, refMes: mes + 1, status: { not: "CANCELADO" } } })).toBe(1);
    });
    it("pedido de compra recorrente, a rotina várias vezes: um pedido", async () => {
      const r = await prisma.pedidoCompraRecorrencia.create({ data: { empresaId: "e1", nome: `Filtros ${++n}`, solicitanteId: "u1", fornecedorId: "f1", proximaEm: hoje(), itens: { create: [{ empresaId: "e1", produtoId: "p1", descricao: "Filtro", quantidade: 10, unidade: "un" }] } } });
      semErroInterno(await juntos(N, () => rotina("compras-recorrentes")));
      const { processarRecorrencias } = await import("@/lib/compras/recorrencia-server");
      await juntos(N, () => processarRecorrencias());
      expect(await prisma.pedidoCompraInterno.count({ where: { recorrenciaId: r.id } })).toBe(1);
    });
    it("a conferência do boleto no banco e a baixa à mão juntas: uma baixa", async () => {
      const c = await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `TR-${++n}`, descricao: "Manutenção", valor: 700, status: "A_RECEBER", dataVencimento: hoje(), contaBancariaId: "cb1", boletoId: `b${n}`, boletoStatus: "EMITIDO" } });
      const { conferirBoletoDaConta } = await import("@/lib/financeiro/boleto-conferir-server");
      const rs = await juntos(N, (i) => i % 2 ? conferirBoletoDaConta("e1", c.id).then(() => ({ status: 200, json: null }))
        : chamar("contas-receber/[id]/recebimentos", "POST", { id: c.id }, { data: chaveHojeBR(), contaBancariaId: "cb1" }));
      semErroInterno(rs);
      expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: c.id } })).toBe(1);
      expect(await prisma.contaReceber.findUnique({ where: { id: c.id }, select: { status: true, valorRecebido: true } })).toMatchObject({ status: "RECEBIDO" });
    });
    it("plano de manutenção: Reagendar atividades várias vezes gera cada OS uma vez", async () => {
      const data = (a: number) => new Date(`${a}-01-01T00:00:00Z`);
      const p = await prisma.pmoc.create({ data: { empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: `Plano ${++n}`, status: "PUBLICADO", rtNome: "Eng. Paula", rtCrea: "CREA 1", artNumero: "ART 1", dataInicio: data(ano + 1), dataExpiracao: data(ano + 2), equipamentos: { create: [{ equipamentoId: "eq1" }] } } });
      await prisma.pmocCronograma.create({ data: { pmocId: p.id, tipoOsId: "to1", dataInicio: data(ano + 1), intervaloMeses: 3, diaExecucao: 10 } });
      const rs = await juntos(N, () => chamar("pmocs/[id]/cronograma/reagendar", "POST", { id: p.id }));
      semErroInterno(rs);
      expect(rs.filter((r) => r.status !== 200).map((r) => r.json)).toEqual([]);
      expect(await prisma.ordemServico.count({ where: { pmocExecucoes: { some: { pmocId: p.id } } } })).toBe(4);
    });
  });
});
