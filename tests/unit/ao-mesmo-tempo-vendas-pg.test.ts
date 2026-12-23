/**
 * Ao mesmo tempo, Orçamento, Faturamento e Contratos (PostgreSQL real e rotas reais): 2, 5 e 20 pedidos juntos ao
 * aprovar, gerar a OS, faturar, Faturar o mês e gerar o contrato. O resultado é um só; quem chega depois recebe a
 * frase ou é levado ao que já existe.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/ao-mesmo-tempo-vendas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { partesBR } from "@/lib/fuso";
import { chamar, juntos, JUNTOS, mesmoResultado, prepararBanco, soUmValeu } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_amt_vendas_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => null) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), enviarEmail: vi.fn(async () => ({ ok: true })), enviarMedicao: vi.fn(async () => {}) }));
const ASSINATURA = `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==`;

describe.skipIf(!URL_PG)("Ao mesmo tempo: orçamento, faturamento e contratos (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const orcamento = (status: string, extra: Record<string, unknown> = {}) => prisma.orcamento.create({ data: {
    empresaId: "e1", codigo: `ORC-T-${++n}`, nome: "Troca de compressor", clienteId: "c1", criadoPorId: "u1", vendedorId: "u1", status, tipo: "COMUM", tokenPublico: `tok-${n}`,
    validadeEm: new Date(Date.now() + 20 * 86_400_000), totalGeral: 1000, totalServicos: 1000,
    servicos: { create: [{ servicoId: "s1", descricao: "Troca", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, ordem: 0 }] }, ...extra,
  } });
  const osConcluida = async () => {
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-T-${++n}`, clienteId: "c1", criadoPorId: "u1", descricao: "Limpeza", status: "CONCLUIDA", dataConclusao: new Date() } });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: os.id, descricao: "Limpeza", quantidade: 1, valorUnitario: 300, valorTotal: 300, executado: true, servicoId: "s1" } });
    return os;
  };
  const execucao = { tecnicoIds: ["t1"], responsavelId: "t1" };

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA, ["2026-11-14_faturamento_travas_retencoes.sql"]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 5, faturarEsperaConferencia: false } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Manutenção", codigo: "MANU01", codigoLc116: "14.01" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Lima", cpf: "1", telefone: "1", email: "joao@x.com" } });
    sessao.atual = { user: { id: "u1", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  const umaVenda = async (id: string) => {
    expect(await prisma.ordemServico.count({ where: { orcamentoOrigemId: id } }), "uma OS").toBe(1);
    expect(await prisma.medicaoItem.count({ where: { orcamentoId: id, medicao: { status: { not: "CANCELADA" } } } }), "uma fatura").toBeLessThanOrEqual(1);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: id, tipo: { in: ["APROVADO", "APROVADO_EQUIPE"] } } }), "um evento de aprovação").toBeLessThanOrEqual(1);
  };

  describe.each(JUNTOS)("%i pedidos juntos", (N) => {
    it("aprovar pela equipe: uma aprovação, uma OS, uma cobrança", async () => {
      const o = await orcamento("ENVIADO");
      soUmValeu(await juntos(N, () => chamar("orcamentos/[id]/aprovacao-equipe", "POST", { id: o.id }, { nome: "Joana", canal: "TELEFONE" })));
      await umaVenda(o.id);
    });
    it("aprovar pelo link: uma aprovação, uma OS, uma cobrança", async () => {
      const o = await orcamento("ENVIADO");
      soUmValeu(await juntos(N, () => chamar("publico/orcamentos/[token]/aprovar", "POST", { token: o.tokenPublico }, { nome: "Joana Dias", cpf: "52998224725", assinaturaUrl: ASSINATURA })));
      await umaVenda(o.id);
    });
    it("o cliente no link e a equipe na tela: uma aprovação só", async () => {
      const o = await orcamento("ENVIADO");
      soUmValeu(await juntos(N, (i) => i % 2
        ? chamar("orcamentos/[id]/aprovacao-equipe", "POST", { id: o.id }, { nome: "Joana", canal: "TELEFONE" })
        : chamar("publico/orcamentos/[token]/aprovar", "POST", { token: o.tokenPublico }, { nome: "Joana Dias", cpf: "52998224725", assinaturaUrl: ASSINATURA })));
      await umaVenda(o.id);
    });
    it("gerar a OS do orçamento: todos chegam à mesma OS", async () => {
      const o = await orcamento("APROVADO");
      mesmoResultado(await juntos(N, () => chamar("orcamentos/[id]/gerar-os", "POST", { id: o.id }, { execucao })), (j) => j.os.id);
      await umaVenda(o.id);
    });
    it("faturar o orçamento: todos chegam à mesma fatura", async () => {
      const o = await orcamento("APROVADO");
      const rs = await juntos(N, () => chamar("orcamentos/[id]/faturar", "POST", { id: o.id }, {}));
      expect(rs.filter((r) => r.status >= 300).map((r) => r.json)).toEqual([]);
      expect(await prisma.medicaoItem.count({ where: { orcamentoId: o.id } })).toBe(1);
    });
    it("faturar uma parte do orçamento: uma fatura da parte", async () => {
      const o = await orcamento("APROVADO");
      const rs = await juntos(N, () => chamar("orcamentos/[id]/faturar", "POST", { id: o.id }, { parcial: { valor: 100 } }));
      soUmValeu(rs);
      expect(rs.find((r) => r.status === 409)?.json).toMatchObject({ repetida: true, erro: expect.stringMatching(/^Fatura parcial de R\$\s100,00 já registrada por Ana Souza às \d\d:\d\d\.$/) });
      expect(await prisma.medicaoItem.count({ where: { orcamentoId: o.id } })).toBe(1);
      // Outra parte igual, de propósito
      expect((await chamar("orcamentos/[id]/faturar", "POST", { id: o.id }, { parcial: { valor: 100 }, confirmarRepetida: true })).status).toBe(201);
    });
    it("faturar a OS: todos chegam à mesma fatura", async () => {
      const os = await osConcluida();
      const rs = await juntos(N, () => chamar("ordens/[id]/faturar", "POST", { id: os.id }, {}));
      expect(rs.filter((r) => r.status >= 300).map((r) => r.json)).toEqual([]);
      expect(await prisma.medicaoItem.count({ where: { ordemServicoId: os.id } })).toBe(1);
    });
    it("Faturar o mês e Faturar na OS ao mesmo tempo: uma fatura", async () => {
      const os = await osConcluida();
      const { ano, mes } = partesBR();
      const competencia = `${ano}-${String(mes + 1).padStart(2, "0")}`;
      const rs = await juntos(N, (i) => i % 2 ? chamar("ordens/[id]/faturar", "POST", { id: os.id }, {})
        : chamar("faturar-mes", "POST", {}, { competencia, clientes: [{ clienteId: "c1", chaves: [`os:${os.id}`] }] }));
      expect(rs.filter((r) => r.status >= 300).map((r) => r.json)).toEqual([]);
      expect(await prisma.medicaoItem.count({ where: { ordemServicoId: os.id } })).toBe(1);
    });
    it("gerar o contrato da proposta: todos chegam ao mesmo contrato", async () => {
      const o = await orcamento("APROVADO", { tipo: "PROPOSTA_CONTRATO", frequenciaContrato: "MENSAL", valorMensal: 500, dataInicioContrato: new Date("2027-02-01"), dataFimContrato: new Date("2028-01-31") });
      mesmoResultado(await juntos(N, () => chamar("orcamentos/[id]/gerar-contrato", "POST", { id: o.id })), (j) => j.contratoId);
      expect(await prisma.contrato.count({ where: { origemOrcamentoId: o.id } })).toBe(1);
    });
  });
});
