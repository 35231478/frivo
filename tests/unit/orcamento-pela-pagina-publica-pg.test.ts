/**
 * A PÁGINA PÚBLICA DO ORÇAMENTO DE PONTA A PONTA (Pacote BQ), com PostgreSQL real, a página e as rotas de verdade: as
 * regras da resposta por versão, dos dados sem documento, do CPF mascarado, do rascunho só com o aviso e do quadro
 * Pagamento valendo juntas, no mesmo orçamento e pelo mesmo link. Dados fictícios.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/orcamento-pela-pagina-publica-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { versaoDoOrcamento } from "@/lib/publico/ja-respondido";

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => ({ data: { id: "x" }, error: null }) }; } }));
vi.setConfig({ testTimeout: 60_000 });

const CPF_INTEIRO = /529\.?982\.?247-?25/, MASCARADO = "***.982.247-**", ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
const dia = (d: number) => diaCivilDeChave(chaveHojeBR(d))!;
const banco = bancoDeTeste("teste_orc_pagina_publica");
const PORTAL = { user: { id: "ct1", name: "Carla Fictícia", clienteId: "c1", empresaId: "e1", permissoes: { verOS: true, verFinanceiro: true, verBoletos: true, verValores: true } } };

describe.skipIf(!URL_PG)("o orçamento pela página pública, de ponta a ponta (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  const abrir = async (token: string) => {
    const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
    return renderToStaticMarkup(await P({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) }) as any);
  };
  const imprimir = async (token: string) => {
    const P = (await import("@/app/(publico)/orcamento/[token]/imprimir/page")).default;
    return renderToStaticMarkup(await P({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) } as any) as any);
  };
  const TELA = { documento: "data-documento-orcamento", quadro: "data-pagamento-orcamento", responder: "data-aviso-responder", aprovado: "data-aviso-aprovado", ajuste: "data-aviso-ajuste", emRevisao: "data-documento-em-revisao" };
  /** O que a página mostra; em toda situação, o CPF inteiro de quem assinou fica fora do HTML (da página e da impressão) */
  const ve = async (token: string) => {
    const h = await abrir(token);
    for (const x of [h, await imprimir(token)]) expect(x).not.toMatch(CPF_INTEIRO);
    return { h, tem: Object.entries(TELA).filter(([, marca]) => h.includes(marca)).map(([k]) => k) };
  };
  const dados = async (token: string) => {
    const { GET } = await import("@/app/api/publico/orcamentos/[token]/route");
    const r = await GET(new NextRequest(`http://localhost/api/publico/orcamentos/${token}`), { params: Promise.resolve({ token }) });
    return { status: r.status, texto: await r.text() };
  };
  const rotas = {
    aprovar: () => import("@/app/api/publico/orcamentos/[token]/aprovar/route"), recusar: () => import("@/app/api/publico/orcamentos/[token]/recusar/route"),
    ajuste: () => import("@/app/api/publico/orcamentos/[token]/ajuste/route"),
  };
  const responder = async (qual: keyof typeof rotas, token: string, corpo: object) => {
    const r: Response = await (await rotas[qual]()).POST(new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ token }) });
    return { status: r.status, json: await r.json() };
  };
  const criar = async (extra: object = {}) => {
    const id = `o${++n}`;
    await prisma.orcamento.create({ data: {
      id, empresaId: "e1", clienteId: "c1", criadoPorId: "uAdmin", codigo: `ORC-${n}`, nome: "Instalação", tokenPublico: `tk-${id}`, status: "RASCUNHO", validadeEm: dia(10),
      totalGeral: 1000, totalServicos: 1000, servicos: { create: [{ descricao: "Instalação de split", quantidade: 1, valorUnitario: 1000, valorTotal: 1000 }] }, ...extra,
    } });
    return { id, token: `tk-${id}` };
  };
  const mudar = (id: string, data: object) => prisma.orcamento.update({ where: { id }, data });
  const versao = async (id: string) => versaoDoOrcamento(await prisma.orcamento.findUniqueOrThrow({ where: { id } }));
  const assinatura = async (id: string) => ({ nome: "Carla Fictícia", cpf: "529.982.247-25", assinaturaUrl: ASSINATURA, versao: await versao(id) });

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test", pixChave: "financeiro@clima.exemplo", cidade: "Belo Horizonte" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11.222.333/0001-81", telefone: "(31) 97777-1212", email: "contato@colegio.exemplo" } });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(() => { sessao.atual = null; sessao.portal = null; });

  it("rascunho, enviado, ajuste pedido, versão nova, aprovado, pago, reaberto e cancelado, no mesmo link", async () => {
    const o = await criar();
    // Rascunho: só o aviso, e a rota de dados também não entrega nada
    expect((await ve(o.token)).tem).toEqual(["emRevisao"]);
    expect((await dados(o.token)).status).toBe(409);

    await mudar(o.id, { status: "ENVIADO", enviadoEm: new Date(Date.now() - 3_600_000) });
    expect((await ve(o.token)).tem).toEqual(["documento", "responder"]);
    const lido = await dados(o.token);
    expect(lido.status).toBe(200);
    for (const x of ["11.222.333/0001-81", "11222333000181", "97777", "contato@colegio.exemplo"]) expect(lido.texto).not.toContain(x);
    const primeira = await assinatura(o.id);

    // Ajuste pedido: a frase do cliente, sem o documento
    expect((await responder("ajuste", o.token, { nome: "Carla Fictícia", comentario: "Trocar a marca do split", versao: primeira.versao })).status).toBe(200);
    const ajuste = await ve(o.token);
    expect(ajuste.tem).toEqual(["ajuste"]);
    expect(ajuste.h).toContain("Trocar a marca do split");

    // Enviado de novo com outro valor: a página antiga não aprova, não recusa nem pede ajuste na versão que não leu
    await mudar(o.id, { status: "ENVIADO", enviadoEm: new Date(), totalGeral: 1200, totalServicos: 1200 });
    for (const [qual, corpo] of [["aprovar", primeira], ["recusar", { nome: "Carla Fictícia", motivo: "Preço alto", versao: primeira.versao }], ["ajuste", { nome: "Carla Fictícia", comentario: "Mudar o prazo", versao: primeira.versao }]] as const) {
      expect(await responder(qual, o.token, corpo), qual).toMatchObject({ status: 409, json: { versaoNova: true } });
    }
    expect((await ve(o.token)).tem).toEqual(["documento", "responder"]);

    // Aprovado: o quadro Pagamento com a cobrança que nasceu, e o CPF de quem assinou só mascarado
    expect((await responder("aprovar", o.token, await assinatura(o.id))).status).toBe(200);
    const aprovado = await ve(o.token);
    expect(aprovado.tem).toEqual(["documento", "quadro", "aprovado"]);
    expect(aprovado.h).toContain(MASCARADO);
    expect(aprovado.h).toContain("data-pagamento-atual");
    expect((await prisma.orcamento.findUniqueOrThrow({ where: { id: o.id } })).assinadoCpf.replace(/\D/g, "")).toBe("52998224725");
    // Logado no portal ou na empresa, o CPF segue mascarado
    sessao.portal = PORTAL;
    expect((await ve(o.token)).tem).toEqual(["documento", "quadro", "aprovado"]);
    sessao.portal = null; logarComo(sessao);
    expect((await ve(o.token)).tem).toEqual(["documento", "quadro", "aprovado"]);
    sessao.atual = null;
    // A impressão é só o documento
    expect(await imprimir(o.token)).not.toContain("data-pagamento-orcamento");

    // Pago: a baixa aparece, sem nada a pagar
    const daqui = { empresaId: "e1", clienteId: "c1" };
    expect(await prisma.contaReceber.count({ where: daqui })).toBe(1);
    await prisma.contaReceber.updateMany({ where: daqui, data: { status: "RECEBIDO", valorRecebido: 1200, dataRecebimento: dia(0) } });
    const pago = await ve(o.token);
    expect(pago.tem).toEqual(["documento", "quadro", "aprovado"]);
    expect(pago.h).toContain("data-pago-em");
    expect(pago.h).not.toContain("data-pagamento-atual");

    // Voltou a rascunho com a cobrança ainda no banco: nem o quadro nem o documento, aberta ou paga, para ninguém de fora
    for (const conta of [{ status: "RECEBIDO" }, { status: "A_RECEBER", valorRecebido: 0, dataRecebimento: null }]) {
      await prisma.contaReceber.updateMany({ where: daqui, data: conta });
      await mudar(o.id, { status: "RASCUNHO" });
      await prisma.orcamentoEvento.deleteMany({ where: { orcamentoId: o.id, tipo: "AJUSTE_PEDIDO" } });
      for (const portal of [null, PORTAL]) { sessao.portal = portal; expect((await ve(o.token)).tem).toEqual(["emRevisao"]); }
      sessao.portal = null;
      // A prévia de quem é da empresa mostra o documento, e o quadro também não
      logarComo(sessao);
      expect((await ve(o.token)).tem).toEqual(["documento"]);
      sessao.atual = null;
    }

    await mudar(o.id, { status: "CANCELADO" });
    expect((await ve(o.token)).tem).toEqual([]);
    expect(await abrir(o.token)).not.toContain("Colégio Fictício");
  });

  it("cliente pessoa física que assina com o próprio CPF: fora do bloco do cliente no documento, o número não aparece", async () => {
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e1", nome: "Carla Fictícia", cpfCnpj: "52998224725", tipoPessoa: "FISICA" } });
    const o = await criar({ clienteId: "c2", status: "ENVIADO", enviadoEm: new Date() });
    expect((await responder("aprovar", o.token, await assinatura(o.id))).status).toBe(200);
    const h = await abrir(o.token);
    expect(h).toContain("data-pagamento-orcamento");
    expect(h).toContain(MASCARADO);
    // O documento do próprio cliente identifica o orçamento e continua inteiro (decisão D1 da varredura das portas públicas)
    expect(h.match(new RegExp(CPF_INTEIRO, "g"))).toHaveLength(1);
    const corte = h.indexOf("data-documento-orcamento");
    expect(h.slice(0, corte)).not.toMatch(CPF_INTEIRO); // o topo, os avisos e o quadro Pagamento
    expect((await dados(o.token)).texto).not.toMatch(CPF_INTEIRO);
  });

  it("vencido: o documento fica, sem responder e sem o quadro, mesmo com cobrança ligada a ele", async () => {
    const o = await criar({ status: "ENVIADO", enviadoEm: new Date(), validadeEm: dia(-1) });
    await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", orcamentoId: o.id, numero: "CR-900", descricao: "Cobrança", valor: 1000, status: "A_RECEBER", dataVencimento: dia(5) } });
    const { h, tem } = await ve(o.token);
    expect(tem).toEqual(["documento"]);
    expect(h).toContain("Orçamento vencido");
    expect((await responder("aprovar", o.token, await assinatura(o.id))).status).toBe(410);
  });
});
