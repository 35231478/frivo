/**
 * SEG-12, parte 2 (docs/varredura/seguranca-18-12.md): o link público vale 180 DIAS desde o último envio, e cada novo
 * envio renova. Antes, o link do orçamento, da medição, do relatório da OS, do pedido de compra e do aceite abria para
 * sempre: meses depois, quem tivesse o link (um e-mail encaminhado, um celular trocado) via CNPJ, endereço e valores.
 *
 * PostgreSQL real, as páginas e as rotas de verdade:
 *  - enviado há 200 dias: a página mostra só "Link vencido" (nada do cliente) e as rotas respondem 410;
 *  - criado há 200 dias mas REENVIADO há 10 (ou enviado há 179): abre como sempre;
 *  - quem está logado no sistema (da empresa) ou no portal (do cliente) abre o vencido: o portal e as telas internas
 *    usam os mesmos links; logado em OUTRA empresa ou em outro cliente, não;
 *  - o envio da medição (o "Enviar" e o e-mail) grava o último envio.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/seg-link-validade-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ sistema: null as unknown, portal: null as unknown }));
// Relatório único (c): o link da atividade leva ao relatório da OS (tests/unit/relatorio-links-antigos-pg). Aqui se
// confere o documento da atividade, que continua sendo o do PDF até o passo (e) e a página quando não há para onde ir
vi.mock("@/lib/relatorio-os/destino-unico-server", async (orig) => ({ ...(await orig<object>()), destinoDoLinkDaAtividade: async () => null }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.sistema) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
// O provedor de e-mail simulado (nada sai daqui) e a chave dele "descriptografada"
const enviados = vi.hoisted(() => [] as unknown[]);
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: unknown) => { enviados.push(m); return { data: { id: "x" }, error: null }; } }; } }));
vi.mock("@/lib/crypto", async (orig) => ({ ...(await orig<typeof import("@/lib/crypto")>()), descriptografar: () => "re_chave_ficticia" }));
vi.setConfig({ testTimeout: 60_000 });

const CLIENTE = "Colégio Sigiloso Fictício";
const CNPJ = "11.222.333/0001-81";
const DIA = 86_400_000;
const atras = (dias: number) => new Date(Date.now() - dias * DIA);
const VELHO = atras(200);
const T_ATIV_VELHA = "V".repeat(43);
const T_ATIV_REENVIADA = "R".repeat(43);
const params = (token: string) => Promise.resolve({ token });
const sp = Promise.resolve({});
const banco = bancoDeTeste("teste_seg_link_validade");

function soVencido(html: string) {
  expect(html).toContain("data-link-vencido");
  expect(html).toContain("Link vencido");
  expect(html).not.toContain(CLIENTE);
  expect(html).not.toContain(CNPJ);
}
function abre(html: string) {
  expect(html).not.toContain("data-link-vencido");
}
const render = async (p: Promise<unknown>) => renderToStaticMarkup((await p) as any);
const post = (body: unknown) => new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ASSINATURA = { nome: "Rui Fictício", cpf: "529.982.247-25", assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==" };

describe.skipIf(!URL_PG)("SEG-12: o link público vale 180 dias desde o último envio (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra Fictícia Ltda", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: CLIENTE, cpfCnpj: CNPJ, email: "colegio@exemplo.test", emailReceberRelatorios: true },
      { id: "c2", empresaId: "e1", nome: "Outro Cliente Fictício", cpfCnpj: "33.444.555/0001-66" },
    ] });
    const orc = (id: string, token: string) => ({
      id, empresaId: "e1", codigo: `ORC-${id}`, nome: "Troca do split", clienteId: "c1", criadoPorId: "u1", tokenPublico: token, status: "ENVIADO",
      criadoEm: VELHO, enviadoEm: VELHO, validadeEm: new Date(Date.now() + 30 * DIA), totalServicos: 1000, totalGeral: 1000,
    });
    await prisma.orcamento.createMany({ data: [orc("o1", "tok-orc-velho"), orc("o2", "tok-orc-reenviado")] });
    await prisma.orcamentoEvento.createMany({ data: [
      { empresaId: "e1", orcamentoId: "o1", tipo: "ENVIADO_EMAIL", criadoEm: VELHO },
      { empresaId: "e1", orcamentoId: "o1", tipo: "VISUALIZADO", criadoEm: atras(5) }, // abrir não é enviar
      { empresaId: "e1", orcamentoId: "o2", tipo: "ENVIADO_WHATSAPP", criadoEm: atras(10) },
    ] });
    const med = (id: string, token: string, extra: object) => ({
      id, empresaId: "e1", clienteId: "c1", numero: `MED-${id}`, tokenPublico: token, status: "AGUARDANDO_APROVACAO", valorTotal: 100, valorLiquido: 100,
      criadoEm: VELHO, dataEnvio: VELHO, ...extra,
    });
    await prisma.medicao.createMany({ data: [
      med("m1", "tok-med-velha", {}),
      med("m2", "tok-med-reenviada", { linkEnviadoEm: atras(10) }),
      med("m3", "tok-med-179", { criadoEm: atras(179), dataEnvio: atras(179) }),
      med("m4", "tok-med-email", {}),
      med("m5", "tok-med-enviar", {}),
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA", criadoEm: VELHO, dataConclusao: VELHO },
      { id: "os2", empresaId: "e1", numero: "OS-2", clienteId: "c1", criadoPorId: "u1", descricao: "Preventiva", status: "CONCLUIDA", criadoEm: VELHO, dataConclusao: VELHO },
    ] });
    await prisma.relatorioOs.createMany({ data: [
      { id: "r1", empresaId: "e1", ordemServicoId: "os1", numero: "REL-1", mesReferencia: 6, anoReferencia: 2026, tokenPublico: "tok-rel-velho", escopo: "GERAL", criadoEm: VELHO },
      { id: "r2", empresaId: "e1", ordemServicoId: "os2", numero: "REL-2", mesReferencia: 6, anoReferencia: 2026, tokenPublico: "tok-rel-reenviado", escopo: "GERAL", criadoEm: VELHO },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Preventiva", tokenRelatorio: T_ATIV_VELHA, status: "CONCLUIDA", criadoEm: VELHO, concluidaEm: VELHO },
      { id: "a2", empresaId: "e1", ordemServicoId: "os2", titulo: "Preventiva", tokenRelatorio: T_ATIV_REENVIADA, status: "CONCLUIDA", criadoEm: VELHO, concluidaEm: VELHO },
    ] });
    // o relatório da OS 2 e a atividade dela foram reenviados há 10 dias (um link novo do relatório e o envio dele)
    await prisma.relatorioLink.create({ data: { id: "lk2", empresaId: "e1", atividadeId: "a2", codigo: "COD-NOVO", criadoEm: atras(10) } });
    await prisma.relatorioEnvio.create({ data: { empresaId: "e1", ordemServicoId: "os2", atividadeId: "a2", linkId: "lk2", canal: "EMAIL", destino: "colegio@exemplo.test", situacao: "ENVIADO", criadoEm: atras(10) } });
    await prisma.osAceite.createMany({ data: [
      { empresaId: "e1", ordemServicoId: "os1", token: "tok-aceite-velho", criadoEm: VELHO, enviadoEm: VELHO },
      { empresaId: "e1", ordemServicoId: "os2", token: "tok-aceite-reenviado", criadoEm: VELHO, enviadoEm: atras(3) },
    ] });
    await prisma.pedidoCompraInterno.createMany({ data: [
      { id: "pc1", empresaId: "e1", numero: "PC-1", solicitanteId: "u1", tokenPublico: "tok-pc-velho", status: "COTANDO", observacao: `Entrega no ${CLIENTE}`, criadoEm: VELHO },
      { id: "pc2", empresaId: "e1", numero: "PC-2", solicitanteId: "u1", tokenPublico: "tok-pc-reenviado", status: "COTANDO", observacao: `Entrega no ${CLIENTE}`, criadoEm: VELHO },
    ] });
    await prisma.pedidoCompraEvento.createMany({ data: [
      { empresaId: "e1", pedidoId: "pc1", tipo: "ENVIADO_EMAIL", criadoEm: VELHO },
      { empresaId: "e1", pedidoId: "pc2", tipo: "ENVIADO_EMAIL", criadoEm: VELHO },
      { empresaId: "e1", pedidoId: "pc2", tipo: "ENVIADO_WHATSAPP", criadoEm: atras(10) },
    ] });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(() => { sessao.sistema = null; sessao.portal = null; });

  describe("orçamento", () => {
    it("enviado há 200 dias: página e impressão só com o \"Link vencido\"", async () => {
      const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
      soVencido(await render(P({ params: params("tok-orc-velho"), searchParams: sp })));
      const I = (await import("@/app/(publico)/orcamento/[token]/imprimir/page")).default;
      soVencido(await render(I({ params: params("tok-orc-velho") })));
    });
    it("as rotas do link respondem 410 e nada muda (JSON, recusar, pedir ajuste, aprovar)", async () => {
      const { GET } = await import("@/app/api/publico/orcamentos/[token]/route");
      expect((await GET(new NextRequest("http://localhost/api/x"), { params: params("tok-orc-velho") })).status).toBe(410);
      const recusar = (await import("@/app/api/publico/orcamentos/[token]/recusar/route")).POST;
      expect((await recusar(post({ nome: "Rui Fictício", motivo: "Preço acima do orçado" }), { params: params("tok-orc-velho") })).status).toBe(410);
      const ajuste = (await import("@/app/api/publico/orcamentos/[token]/ajuste/route")).POST;
      expect((await ajuste(post({ nome: "Rui Fictício", comentario: "Trocar a marca do equipamento, por favor." }), { params: params("tok-orc-velho") })).status).toBe(410);
      const aprovar = (await import("@/app/api/publico/orcamentos/[token]/aprovar/route")).POST;
      expect((await aprovar(post(ASSINATURA), { params: params("tok-orc-velho") })).status).toBe(410);
      const o = await prisma.orcamento.findUnique({ where: { id: "o1" }, select: { status: true, visualizacoes: true } });
      expect(o).toEqual({ status: "ENVIADO", visualizacoes: 0 });
    });
    it("criado há 200 dias e reenviado há 10: abre como sempre", async () => {
      const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
      const html = await render(P({ params: params("tok-orc-reenviado"), searchParams: sp }));
      abre(html);
      expect(html).toContain(CLIENTE);
      const { GET } = await import("@/app/api/publico/orcamentos/[token]/route");
      expect((await GET(new NextRequest("http://localhost/api/x"), { params: params("tok-orc-reenviado") })).status).toBe(200);
    });
  });

  describe("medição", () => {
    it("enviada há 200 dias: página e impressão vencidas; a aprovação dá 410 e nada muda", async () => {
      soVencido(await render((await import("@/app/(publico)/medicao/[token]/page")).default({ params: params("tok-med-velha"), searchParams: sp })));
      soVencido(await render((await import("@/app/(publico)/medicao/[token]/imprimir/page")).default({ params: params("tok-med-velha"), searchParams: sp })));
      const { POST } = await import("@/app/api/publico/medicoes/[token]/aprovar/route");
      expect((await POST(post(ASSINATURA), { params: params("tok-med-velha") })).status).toBe(410);
      expect((await prisma.medicao.findUnique({ where: { id: "m1" } })).status).toBe("AGUARDANDO_APROVACAO");
    });
    it("reenviada há 10 dias, ou enviada há 179: abre", async () => {
      const P = (await import("@/app/(publico)/medicao/[token]/page")).default;
      const h2 = await render(P({ params: params("tok-med-reenviada"), searchParams: sp }));
      abre(h2);
      expect(h2).toContain(CLIENTE);
      abre(await render(P({ params: params("tok-med-179"), searchParams: sp })));
    });
    it("o \"Enviar\" do escritório e o e-mail da medição gravam o último envio (o link volta a valer)", async () => {
      const { marcarEnviada } = await import("@/lib/faturamento/aprovar-medicao-server");
      expect(await marcarEnviada("m5")).toBe(true);
      const m5 = await prisma.medicao.findUnique({ where: { id: "m5" } });
      expect(Date.now() - m5.linkEnviadoEm.getTime()).toBeLessThan(60_000);
      expect(m5.dataEnvio.getTime()).toBe(VELHO.getTime()); // o primeiro envio continua o mesmo
      abre(await render((await import("@/app/(publico)/medicao/[token]/page")).default({ params: params("tok-med-enviar"), searchParams: sp })));

      await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: "cifrada", remetente: "nao-responda@exemplo.test" } });
      const { enviarMedicao } = await import("@/lib/email");
      expect((await enviarMedicao("m4")).ok).toBe(true);
      expect(JSON.stringify(enviados)).toContain("/medicao/tok-med-email");
      const m4 = await prisma.medicao.findUnique({ where: { id: "m4" } });
      expect(Date.now() - m4.linkEnviadoEm.getTime()).toBeLessThan(60_000);
      abre(await render((await import("@/app/(publico)/medicao/[token]/page")).default({ params: params("tok-med-email"), searchParams: sp })));
    });
  });

  describe("relatório da OS, relatório da atividade e aceite", () => {
    it("relatório enviado há 200 dias: as duas versões do link e as impressões vencidas; a aprovação dá 410", async () => {
      soVencido(await render((await import("@/app/(publico)/relatorio/os/[token]/page")).default({ params: params("tok-rel-velho"), searchParams: sp })));
      soVencido(await render((await import("@/app/(publico)/relatorio/os/[token]/imprimir/page")).default({ params: params("tok-rel-velho"), searchParams: sp })));
      soVencido(await render((await import("@/app/(publico)/relatorio/[token]/page")).default({ params: params("tok-rel-velho") })));
      soVencido(await render((await import("@/app/(publico)/relatorio/[token]/imprimir/page")).default({ params: params("tok-rel-velho") })));
      const { POST } = await import("@/app/api/publico/relatorios/[token]/aprovar/route");
      expect((await POST(post(ASSINATURA), { params: params("tok-rel-velho") })).status).toBe(410);
      expect((await prisma.relatorioOs.findUnique({ where: { id: "r1" } })).status).not.toBe("APROVADO");
    });
    it("relatório reenviado há 10 dias: abre", async () => {
      const html = await render((await import("@/app/(publico)/relatorio/os/[token]/page")).default({ params: params("tok-rel-reenviado"), searchParams: sp }));
      abre(html);
      expect(html).toContain(CLIENTE);
    });
    it("relatório da atividade (o /r/<código> leva até ele): o velho vence, página e PDF; o reenviado abre", async () => {
      const P = (await import("@/app/(publico)/relatorio/atividade/[id]/page")).default;
      soVencido(await render(P({ params: Promise.resolve({ id: "a1" }), searchParams: Promise.resolve({ t: T_ATIV_VELHA }) })));
      const pdf = (await import("@/app/(publico)/relatorio/atividade/[id]/pdf/route")).GET;
      const r = await pdf(new NextRequest(`http://localhost/relatorio/atividade/a1/pdf?t=${T_ATIV_VELHA}&etapa=estado`), { params: Promise.resolve({ id: "a1" }) });
      expect(r.status).toBe(410);
      abre(await render(P({ params: Promise.resolve({ id: "a2" }), searchParams: Promise.resolve({ t: T_ATIV_REENVIADA }) })));
    });
    it("aceite pedido há 200 dias: página vencida e a confirmação dá 410; o pedido de novo há 3 dias abre", async () => {
      const P = (await import("@/app/(publico)/relatorio/aceite/[token]/page")).default;
      soVencido(await render(P({ params: params("tok-aceite-velho") })));
      const { POST } = await import("@/app/api/publico/aceites/[token]/confirmar/route");
      expect((await POST(post({ nome: "Rui Fictício" }), { params: params("tok-aceite-velho") })).status).toBe(410);
      expect((await prisma.osAceite.findUnique({ where: { token: "tok-aceite-velho" } })).situacao).toBe("PENDENTE");
      abre(await render(P({ params: params("tok-aceite-reenviado") })));
    });
  });

  describe("pedido de compra", () => {
    it("enviado ao fornecedor há 200 dias: vencido; reenviado há 10: abre", async () => {
      const P = (await import("@/app/(publico)/pedido-compra/[token]/page")).default;
      soVencido(await render(P({ params: params("tok-pc-velho"), searchParams: Promise.resolve({}) })));
      const html = await render(P({ params: params("tok-pc-reenviado"), searchParams: Promise.resolve({}) }));
      abre(html);
      expect(html).toContain("PC-2");
    });
  });

  describe("quem está logado abre o link vencido (o portal e as telas internas usam os mesmos links)", () => {
    it("o usuário do sistema, da empresa do documento: abre; de outra empresa: vencido", async () => {
      const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
      sessao.sistema = { user: { id: "u1", empresaId: "e1" } };
      const html = await render(P({ params: params("tok-orc-velho"), searchParams: sp }));
      abre(html);
      expect(html).toContain(CLIENTE);
      abre(await render((await import("@/app/(publico)/pedido-compra/[token]/page")).default({ params: params("tok-pc-velho"), searchParams: Promise.resolve({}) })));
      sessao.sistema = { user: { id: "ux", empresaId: "e2" } };
      soVencido(await render(P({ params: params("tok-orc-velho"), searchParams: sp })));
    });
    it("o contato do portal, do cliente do documento: abre e aprova; de outro cliente: vencido", async () => {
      const P = (await import("@/app/(publico)/medicao/[token]/page")).default;
      sessao.portal = { user: { id: "ct1", empresaId: "e1", clienteId: "c1" } };
      const html = await render(P({ params: params("tok-med-velha"), searchParams: Promise.resolve({ origem: "portal" }) }));
      abre(html);
      expect(html).toContain(CLIENTE);
      abre(await render((await import("@/app/(publico)/relatorio/os/[token]/page")).default({ params: params("tok-rel-velho"), searchParams: sp })));
      sessao.portal = { user: { id: "ct2", empresaId: "e1", clienteId: "c2" } };
      soVencido(await render(P({ params: params("tok-med-velha"), searchParams: sp })));
    });
  });
});
