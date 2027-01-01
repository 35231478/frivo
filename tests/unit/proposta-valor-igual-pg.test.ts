/**
 * A proposta recorrente com valor combinado diferente da soma dos itens (5 × R$ 135,00 = R$ 675,00, combinado R$ 650,00)
 * mostra o mesmo valor em todo lugar que tem um número só, no PostgreSQL de verdade: a soma da lista, o Início, Minhas
 * vendas, a Situação dos orçamentos, o relatório, a exportação e o e-mail ao cliente e ao responsável.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { permissoesTotais } from "@/lib/permissoes";

const m = vi.hoisted(() => ({ enviados: [] as { html: string }[], aoUsuario: vi.fn(async (..._: any[]) => ({ ok: true })) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (x: { html: string }) => { m.enviados.push(x); return { data: { id: "ficticio" }, error: null }; } }; } }));
vi.mock("@/lib/notificacoes-email/servidor", async (original) => ({ ...(await original<object>()), enviarEmailAoUsuario: m.aoUsuario }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

const AGORA = new Date("2026-11-15T15:00:00.000Z");
const ADMIN = { id: "teo", role: "ADMIN", permissoes: permissoesTotais() };

describe.skipIf(!URL_PG)("proposta recorrente: um valor só (PostgreSQL real)", () => {
  const banco = bancoDeTeste("proposta_valor");
  beforeAll(async () => {
    const prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "teo", empresaId: "e1", nome: "Teo", email: "teo@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Fictícia", email: "escola@ficticio.test", emailReceberOrcamentos: true } });
    const { criptografar } = await import("@/lib/crypto");
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_ficticia"), remetente: "envio@ficticio.test", nomeRemetente: "Clima Fictício" } });
    const orc = (id: string, status: string, totalGeral: number, extra: Record<string, unknown> = {}) => ({
      id, empresaId: "e1", codigo: id.toUpperCase(), nome: id, clienteId: "c1", criadoPorId: "teo", vendedorId: "teo", tokenPublico: `tk-${id}`, status, totalGeral,
      criadoEm: new Date("2026-11-10T12:00:00Z"), dataOrcamento: new Date("2026-11-10T00:00:00Z"), enviadoEm: new Date("2026-11-10T12:00:00Z"), ...extra,
    });
    const proposta = (valorMensal: number | null) => ({ tipo: "PROPOSTA_CONTRATO", valorMensal, frequenciaContrato: "TRIMESTRAL" });
    const aprovado = { assinadoEm: new Date("2026-11-12T12:00:00Z"), assinadoPor: "Rita" };
    await prisma.orcamento.createMany({ data: [
      orc("env1", "ENVIADO", 675, proposta(650)),       // combinado à parte
      orc("env2", "ENVIADO", 0, proposta(1850)),        // sem itens
      orc("env3", "ENVIADO", 400, proposta(null)),      // antiga, sem o valor da cobrança
      orc("env4", "ENVIADO", 1000.5),                   // orçamento comum
      orc("apr1", "APROVADO", 675, { ...proposta(650), ...aprovado }),
      orc("apr2", "APROVADO", 100, aprovado),
    ] as never });
  });
  afterAll(() => banco.descer());

  const ENVIADOS = 650 + 1850 + 400 + 1000.5;

  it("a soma da lista e o Enviados do Início", async () => {
    const { somaDasNegociacoes } = await import("@/lib/orcamentos/valor-da-negociacao-server");
    expect(await somaDasNegociacoes({ empresaId: "e1", status: "ENVIADO" })).toEqual({ quantidade: 4, valor: ENVIADOS });
    expect(await somaDasNegociacoes({ empresaId: "e1" })).toEqual({ quantidade: 6, valor: ENVIADOS + 750 });
    expect(await somaDasNegociacoes({ empresaId: "outra" })).toEqual({ quantidade: 0, valor: 0 });
  });
  it("Minhas vendas e a Situação dos orçamentos", async () => {
    const { minhasVendas } = await import("@/lib/orcamentos/minhas-vendas-server");
    expect((await minhasVendas("e1", "teo", AGORA)).mes).toEqual({ quantidade: 2, valor: 750 });
    const { situacaoOrcamentosDaEmpresa } = await import("@/lib/financeiro/situacao-orcamentos-server");
    const s = JSON.stringify(await situacaoOrcamentosDaEmpresa("e1", ADMIN as never, { periodo: "todos" }, AGORA));
    expect(s).toContain("650"); expect(s).not.toContain("675");
  });
  it("a exportação dos marcados", async () => {
    const { linhasExportacao } = await import("@/lib/acoes-massa/server");
    const [cabecalho, linha] = await linhasExportacao("orcamentos", ["env1"], "e1");
    expect(linha[cabecalho.indexOf("Total (R$)")]).toMatch(/^650/);
  });
  it("o e-mail da aprovação leva o valor que o cliente aprovou", async () => {
    const { avisarResponsavel } = await import("@/lib/orcamentos/ciclo-server");
    await avisarResponsavel("apr1", "APROVADO");
    const html = String(m.aoUsuario.mock.calls[0]?.[4]).replace(/\u00a0/g, " ");
    expect(html).toContain("R$ 650,00"); expect(html).not.toContain("675,00");
  });
  it("o e-mail do envio e o do lembrete, ao cliente", async () => {
    const { enviarOrcamento, enviarLembreteOrcamento } = await import("@/lib/email");
    expect((await enviarOrcamento("env1")).ok).toBe(true);
    expect((await enviarLembreteOrcamento("env1", "nao_respondido")).ok).toBe(true);
    expect(m.enviados).toHaveLength(2);
    for (const e of m.enviados) expect(e.html).not.toContain("675,00");
    expect(m.enviados[0].html.replace(/\u00a0/g, " ")).toContain("R$ 650,00");
  });
});
