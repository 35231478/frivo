/**
 * Caçada do portal P4-1, num PostgreSQL real (schema descartável, dados fictícios): o contato do portal sem "Aprovar
 * faturas" recebia o token da fatura (versão de impressão) e o da medição de obra (PDF do boletim). Tirando "/imprimir"
 * ou "/pdf" do endereço, aprovava (a medição virava conta a receber) ou recusava. Agora, com a sessão do portal do mesmo
 * cliente, a aprovação e a recusa pelo link seguem a permissão do contato; sem sessão do portal (o link do e-mail), como
 * sempre; a sessão do portal de OUTRO cliente não muda nada.
 *
 *   PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_teste npx vitest run tests/unit/cacada-portal4-aprovar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ portal: null as any }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/email", () => ({ enviarBoleto: vi.fn(async () => {}), enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarMedicao: vi.fn(async () => ({ ok: true })) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

vi.setConfig({ testTimeout: 60_000 });

const contato = (permissoes: Record<string, boolean>, clienteId = "c1") => {
  sessao.portal = { user: { id: "ct1", name: "Paula (fictícia)", email: "paula@exemplo.test", clienteId, clienteNome: "Cliente", empresaId: "e1", permissoes } };
};
const SO_VE = { verFinanceiro: true, verValores: true };
const APROVA = { ...SO_VE, aprovarMedicoes: true };
const ASSINATURA = { nome: "Carlos Souza", cpf: "529.982.247-25", assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg" };

const banco = bancoDeTeste("teste_cacada_portal4");

describe.skipIf(!URL_PG)("caçada do portal P4-1: aprovar pelo link segue a permissão do contato do portal (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181", portalAtivo: true },
      { id: "c2", empresaId: "e1", nome: "Padaria (fictícia)", cpfCnpj: "11222333000262", portalAtivo: true },
    ] });
    await prisma.medicao.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "MED-P4", tipo: "ADICIONAL", mes: 6, ano: 2027, status: "AGUARDANDO_APROVACAO",
      valorTotal: 500, valorLiquido: 500, tokenPublico: "tok-fatura-p4",
      itens: { create: [{ tipo: "SERVICO", descricao: "Serviço (fictício)", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 0 }] },
    } });
    await prisma.projeto.create({ data: { id: "pj1", empresaId: "e1", numero: "OB-1", titulo: "Obra (fictícia)", clienteId: "c1" } });
    await prisma.projetoMedicao.create({ data: {
      empresaId: "e1", projetoId: "pj1", numero: 1, periodoInicio: new Date("2027-06-01"), periodoFim: new Date("2027-06-30"),
      base: "PERCENTUAL", situacao: "ENVIADA", tokenPublico: "tok-obra-p4",
    } });
  }, 240_000);
  afterAll(() => banco.descer());

  const statusFatura = async () => (await prisma.medicao.findUnique({ where: { tokenPublico: "tok-fatura-p4" } })).status;
  const situacaoObra = async () => (await prisma.projetoMedicao.findUnique({ where: { tokenPublico: "tok-obra-p4" } })).situacao;

  it("fatura: o contato sem 'Aprovar faturas' recebe 403 e nada muda", async () => {
    contato(SO_VE);
    const r = await chamarRota("publico/medicoes/[token]/aprovar", "POST", ASSINATURA, { token: "tok-fatura-p4" });
    expect(r.status).toBe(403);
    expect(r.json.erro).toBe("Sem permissão para aprovar faturas. Fale com a empresa.");
    expect(await statusFatura()).toBe("AGUARDANDO_APROVACAO");
  });

  it("medição de obra: sem 'Aprovar faturas', nem aprova nem recusa", async () => {
    contato(SO_VE);
    const aprovar = await chamarRota("publico/obras/medicoes/[token]/aprovar", "POST", { nome: "Carlos Souza" }, { token: "tok-obra-p4" });
    expect(aprovar.status).toBe(403);
    const recusar = await chamarRota("publico/obras/medicoes/[token]/recusar", "POST", { nome: "Carlos Souza", motivo: "Não concordo com o período" }, { token: "tok-obra-p4" });
    expect(recusar.status).toBe(403);
    expect(await situacaoObra()).toBe("ENVIADA");
  });

  it("a sessão do portal de OUTRO cliente não muda nada, e quem aprova segue aprovando", async () => {
    contato(SO_VE, "c2");
    expect((await chamarRota("publico/obras/medicoes/[token]/aprovar", "POST", { nome: "Carlos Souza" }, { token: "tok-obra-p4" })).status).not.toBe(403);
    contato(APROVA);
    expect((await chamarRota("publico/medicoes/[token]/aprovar", "POST", ASSINATURA, { token: "tok-fatura-p4" })).status).not.toBe(403);
  });

  it("sem sessão do portal (o link que o escritório manda por e-mail), como sempre", async () => {
    sessao.portal = null;
    await prisma.medicao.update({ where: { tokenPublico: "tok-fatura-p4" }, data: { status: "AGUARDANDO_APROVACAO" } });
    expect((await chamarRota("publico/medicoes/[token]/aprovar", "POST", ASSINATURA, { token: "tok-fatura-p4" })).status).not.toBe(403);
  });
});
