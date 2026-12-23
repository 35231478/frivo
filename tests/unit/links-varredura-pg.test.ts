/**
 * Varredura dos links (22/12): o que ainda abria depois de cancelado ou vencido. PostgreSQL real, páginas e rotas reais,
 * duas empresas fictícias.
 *  - relatório da OS: "Novo link" e "Cancelar link" param também o endereço para onde o link leva;
 *  - fotos do relatório: param junto com a página quando o link vence;
 *  - obra (medição, aditivo, termo, relatório, foto do diário) e cotação do fornecedor: 180 dias desde o último envio, como
 *    os outros documentos; logado na empresa ou no portal do cliente abre sempre; logado em outra empresa, não.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_qa" npx vitest run tests/unit/links-varredura-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { permissoesTotais } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ sistema: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.sistema) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.setConfig({ testTimeout: 60_000 });

const CLIENTE = "Colégio Sigiloso Fictício";
const DIA = 86_400_000;
const atras = (d: number) => new Date(Date.now() - d * DIA);
const VELHO = atras(200);
const T = (c: string) => c.repeat(43);
const TK = (nome: string) => nome.padEnd(32, "x");
const COT_VELHA = "11111111-1111-4111-8111-111111111111", COT_NOVA = "22222222-2222-4222-8222-222222222222";
const params = (token: string) => Promise.resolve({ token });
const sp = Promise.resolve({});
const banco = bancoDeTeste("teste_links_varredura");
const logar = (empresaId: string) => ({ user: { id: `u-${empresaId}`, name: "Ana", email: "a@x.test", empresaId, role: "ADMIN", permissoes: permissoesTotais() } });
const abrir = async (p: Promise<unknown>) => renderToStaticMarkup((await p) as any);
const post = (corpo: unknown) => new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
const get = () => new NextRequest("http://localhost/x");

describe.skipIf(!URL_PG)("varredura dos links (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@x.test" },
      { id: "e2", nome: "Outra Fictícia Ltda", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.usuario.createMany({ data: ["e1", "e2"].map((e) => ({ id: `u-${e}`, empresaId: e, nome: "Ana", email: `${e}@x.test`, senha: "x", role: "ADMIN" })) });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: CLIENTE, cpfCnpj: "11.222.333/0001-81" } });
    // relatório: a OS recente (cancelar o link) e a velha (as fotos)
    const os = (id: string, criadoEm: Date) => ({ id, empresaId: "e1", numero: id, clienteId: "c1", criadoPorId: "u-e1", descricao: "Preventiva", status: "CONCLUIDA", criadoEm, dataConclusao: criadoEm });
    await prisma.ordemServico.createMany({ data: [os("osN", atras(2)), os("osV", VELHO)] });
    const at = (id: string, osId: string, tk: string, em: Date) => ({ id, empresaId: "e1", ordemServicoId: osId, titulo: `Atividade ${id}`, tokenRelatorio: tk, status: "CONCLUIDA", criadoEm: em, concluidaEm: em });
    await prisma.atividadeOs.createMany({ data: [at("a1", "osN", T("a"), atras(2)), at("a2", "osN", T("b"), atras(2)), at("aV", "osV", T("v"), VELHO)] });
    const rel = (id: string, osId: string, escopo: string, em: Date, atividadeId: string | null = null) =>
      ({ id, empresaId: "e1", ordemServicoId: osId, numero: id, mesReferencia: 6, anoReferencia: 2026, tokenPublico: `tok-${id}`, escopo, criadoEm: em, atividadeId });
    await prisma.relatorioOs.createMany({ data: [
      rel("geral", "osN", "GERAL", atras(2)), rel("antigo-a1", "osN", "ATIVIDADE", atras(2), "a1"), rel("antigo-a2", "osN", "ATIVIDADE", atras(2), "a2"),
      rel("medicao", "osN", "MEDICAO_COMPLETA", atras(2)), rel("velho", "osV", "GERAL", VELHO),
    ] });
    await prisma.osAceite.create({ data: { empresaId: "e1", ordemServicoId: "osV", token: "tok-aceite-velho", criadoEm: VELHO, enviadoEm: VELHO } });
    // obras: p1 com tudo enviado há 200 dias; p2 igual, reenviado há 10
    for (const [p, reenvio] of [["p1", null], ["p2", atras(10)]] as const) {
      await prisma.projeto.create({ data: { id: p, empresaId: "e1", numero: `OB-${p}`, titulo: "Climatização do bloco", clienteId: "c1", criadoEm: VELHO, relatorioToken: TK(`rel-${p}`), situacao: "EM_EXECUCAO" } });
      const med = (n: number, situacao: string) => ({ id: `${p}-m${n}`, empresaId: "e1", projetoId: p, numero: n, periodoInicio: VELHO, periodoFim: VELHO, base: "ITENS", tokenPublico: TK(`med-${p}-${n}`), situacao, criadoEm: VELHO, enviadaEm: VELHO });
      await prisma.projetoMedicao.createMany({ data: [med(1, "ENVIADA"), med(2, "CANCELADA")] });
      await prisma.projetoAditivo.create({ data: { id: `${p}-ad`, empresaId: "e1", projetoId: p, numero: 1, data: VELHO, motivo: "Mais um split", tipos: "ACRESCIMO", tokenPublico: TK(`adi-${p}`), situacao: "ENVIADO", criadoEm: VELHO, enviadoEm: VELHO } });
      await prisma.projetoTermoEntrega.create({ data: { empresaId: "e1", projetoId: p, token: TK(`ter-${p}`), criadoEm: VELHO, enviadoEm: reenvio ?? VELHO } });
      const quem = { empresaId: "e1", usuarioNome: "Ana", criadoEm: reenvio ?? VELHO };
      await prisma.projetoMedicaoEvento.create({ data: { ...quem, medicaoId: `${p}-m1`, acao: "Copiou o link" } });
      await prisma.projetoAditivoEvento.create({ data: { ...quem, aditivoId: `${p}-ad`, acao: "Enviou por e-mail" } });
      await prisma.projetoHistorico.create({ data: { ...quem, projetoId: p, acao: "RELATORIO", detalhes: "Enviou o relatório da obra por WhatsApp." } });
      // abrir, editar ou configurar não é enviar
      await prisma.projetoHistorico.create({ data: { empresaId: "e1", usuarioNome: "Ana", projetoId: p, acao: "RELATORIO", detalhes: "Relatório da obra passou a mostrar as medições e o recebido." } });
    }
    await prisma.pedidoCompraInterno.create({ data: { id: "pc1", empresaId: "e1", numero: "PC-1", solicitanteId: "u-e1", status: "COTANDO", observacao: `Entrega no ${CLIENTE}` } });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Peças Fictícias" }, { id: "f2", empresaId: "e1", nome: "Frios Fictícios" }] });
    await prisma.cotacaoCompra.createMany({ data: [
      { id: "ct1", empresaId: "e1", pedidoId: "pc1", fornecedorId: "f1", tokenPublico: COT_VELHA, criadoEm: VELHO, enviadaEm: VELHO },
      { id: "ct2", empresaId: "e1", pedidoId: "pc1", fornecedorId: "f2", tokenPublico: COT_NOVA, criadoEm: VELHO, enviadaEm: atras(10) },
    ] });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(() => { sessao.sistema = null; sessao.portal = null; });

  describe("cancelar ou trocar o link do relatório", () => {
    const rota = () => import("@/app/api/ordens/[id]/atividades/[atividadeId]/link-relatorio/route");
    const ctx = (atividadeId = "a1") => ({ params: Promise.resolve({ id: "osN", atividadeId }) });
    const tokens = async () => Object.fromEntries((await prisma.relatorioOs.findMany({ where: { ordemServicoId: "osN" } })).map((r: any) => [r.id, r.tokenPublico]));
    const pagina = async (token: string) => abrir((await import("@/app/(publico)/relatorio/os/[token]/page")).default({ params: params(token), searchParams: sp }));

    it("outra empresa não troca o link", async () => {
      sessao.sistema = logar("e2");
      expect((await (await rota()).DELETE(new NextRequest("http://localhost/x", { method: "DELETE" }), ctx())).status).toBe(404);
      expect((await tokens()).geral).toBe("tok-geral");
    });
    it("cancelado, o endereço que o cliente já tinha aberto deixa de abrir; a outra atividade e a medição completa seguem", async () => {
      expect(await pagina("tok-geral")).toContain(CLIENTE);
      sessao.sistema = logar("e1");
      expect((await (await rota()).DELETE(new NextRequest("http://localhost/x", { method: "DELETE" }), ctx())).status).toBe(200);
      sessao.sistema = null;
      await expect(pagina("tok-geral")).rejects.toThrow("NOT_FOUND");
      const { escopoDoRelatorio } = await import("@/lib/relatorio-os/foto-servir");
      expect(await escopoDoRelatorio("tok-geral")).toBeNull();
      const t = await tokens();
      expect(t["antigo-a1"]).not.toBe("tok-antigo-a1");
      expect([t["antigo-a2"], t.medicao]).toEqual(["tok-antigo-a2", "tok-medicao"]);
      // o link da outra atividade leva ao endereço novo, que abre
      const { destinoDoLinkDaAtividade } = await import("@/lib/relatorio-os/destino-unico-server");
      expect(await destinoDoLinkDaAtividade("a1", T("a"))).toBeNull();
      expect(await destinoDoLinkDaAtividade("a2", T("b"))).toBe(`/relatorio/os/${t.geral}#atividade-a2`);
      expect(await pagina(t.geral)).toContain(CLIENTE);
    });
    it("\"Novo link\" também troca", async () => {
      const antes = (await tokens()).geral;
      sessao.sistema = logar("e1");
      expect((await (await rota()).POST(new NextRequest("http://localhost/x", { method: "POST" }), ctx())).status).toBe(200);
      expect((await tokens()).geral).not.toBe(antes);
    });
  });

  it("fotos do relatório, da atividade e do aceite: vencido o link, não abrem; logado na empresa ou no portal do cliente, sim", async () => {
    const f = await import("@/lib/relatorio-os/foto-servir");
    const tres = () => Promise.all([f.escopoDoRelatorio("tok-velho"), f.escopoDaAtividade("aV", T("v")), f.escopoDoAceite("tok-aceite-velho")]);
    expect(await tres()).toEqual([null, null, null]);
    sessao.sistema = logar("e2");
    expect(await tres()).toEqual([null, null, null]);
    sessao.sistema = logar("e1");
    expect((await tres()).every(Boolean)).toBe(true);
    sessao.sistema = null; sessao.portal = { user: { id: "pc", empresaId: "e1", clienteId: "c1" } };
    expect((await tres()).every(Boolean)).toBe(true);
  });

  const OBRA: [string, string, () => Promise<any>, () => Promise<any>][] = [
    ["medição", "med-%-1", () => import("@/app/(publico)/obra/medicao/[token]/page"), () => import("@/app/(publico)/obra/medicao/[token]/pdf/route")],
    ["aditivo", "adi-%", () => import("@/app/(publico)/obra/aditivo/[token]/page"), () => import("@/app/(publico)/obra/aditivo/[token]/pdf/route")],
    ["termo", "ter-%", () => import("@/app/(publico)/obra/termo/[token]/page"), () => import("@/app/(publico)/obra/termo/[token]/pdf/route")],
    ["relatório", "rel-%", () => import("@/app/(publico)/obra/relatorio/[token]/page"), () => import("@/app/(publico)/obra/relatorio/[token]/pdf/route")],
  ];
  describe.each(OBRA)("obra: %s", (_n, modelo, pag, pdf) => {
    const tk = (p: string) => TK(modelo.replace("%", p));
    const ver = async (p: string) => abrir((await pag()).default({ params: params(tk(p)), searchParams: sp }));
    it("enviado há 200 dias: só o \"Link vencido\", e o PDF responde 410", async () => {
      const html = await ver("p1");
      expect(html).toContain("data-link-vencido");
      expect(html).not.toContain(CLIENTE);
      expect((await (await pdf()).GET(get(), { params: params(tk("p1")) })).status).toBe(410);
    });
    it("reenviado há 10 dias: abre", async () => {
      const html = await ver("p2");
      expect(html).not.toContain("data-link-vencido");
      expect(html).toContain(CLIENTE);
    });
    it("o vencido abre logado na empresa ou no portal do cliente; em outra empresa ou outro cliente, não", async () => {
      sessao.sistema = logar("e1");
      expect(await ver("p1")).toContain(CLIENTE);
      sessao.sistema = logar("e2");
      expect(await ver("p1")).toContain("data-link-vencido");
      sessao.sistema = null; sessao.portal = { user: { id: "pc", empresaId: "e1", clienteId: "c1" } };
      expect(await ver("p1")).toContain(CLIENTE);
      sessao.portal = { user: { id: "pc", empresaId: "e1", clienteId: "outro" } };
      expect(await ver("p1")).toContain("data-link-vencido");
    });
  });

  it("obra vencida: aprovar, recusar e assinar respondem 410 e nada muda", async () => {
    const corpo = { nome: "Rui Fictício", documento: null, assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==", motivo: "Valor diferente do combinado" };
    const status = async (m: any, t: string) => (await m.POST(post(corpo), { params: params(TK(t)) })).status;
    expect(await status(await import("@/app/api/publico/obras/medicoes/[token]/aprovar/route"), "med-p1-1")).toBe(410);
    expect(await status(await import("@/app/api/publico/obras/medicoes/[token]/recusar/route"), "med-p1-1")).toBe(410);
    expect(await status(await import("@/app/api/publico/obras/aditivos/[token]/aprovar/route"), "adi-p1")).toBe(410);
    expect(await status(await import("@/app/api/publico/obras/aditivos/[token]/recusar/route"), "adi-p1")).toBe(410);
    expect(await status(await import("@/app/api/publico/obras/termos/[token]/assinar/route"), "ter-p1")).toBe(410);
    expect((await prisma.projetoMedicao.findUnique({ where: { id: "p1-m1" } })).situacao).toBe("ENVIADA");
    expect((await prisma.projetoAditivo.findUnique({ where: { id: "p1-ad" } })).situacao).toBe("ENVIADO");
    expect((await prisma.projetoTermoEntrega.findUnique({ where: { projetoId: "p1" } })).situacao).toBe("PENDENTE");
  });

  it("medição da obra cancelada: só o \"Documento cancelado\" e o PDF 410; obra inativa: não abre", async () => {
    const P = (await import("@/app/(publico)/obra/medicao/[token]/page")).default;
    const html = await abrir(P({ params: params(TK("med-p2-2")), searchParams: sp }));
    expect(html).toContain("data-documento-cancelado");
    expect(html).not.toContain(CLIENTE);
    const { GET } = await import("@/app/(publico)/obra/medicao/[token]/pdf/route");
    expect((await GET(get(), { params: params(TK("med-p2-2")) })).status).toBe(410);
    await prisma.projeto.update({ where: { id: "p2" }, data: { ativo: false } });
    await expect(P({ params: params(TK("med-p2-1")), searchParams: sp })).rejects.toThrow("NOT_FOUND");
    await prisma.projeto.update({ where: { id: "p2" }, data: { ativo: true } });
  });

  it("as ações de envio que renovam são as que o envio grava", async () => {
    const { ENVIOS_OBRA } = await import("@/lib/publico/validade-server");
    const { ACAO_ENVIO_MEDICAO } = await import("@/lib/projetos/medicao-aprovacao-server");
    const { ACAO_ENVIO_ADITIVO } = await import("@/lib/projetos/aditivo-server");
    expect(Object.values(ACAO_ENVIO_MEDICAO).sort()).toEqual([...ENVIOS_OBRA].sort());
    expect(Object.values(ACAO_ENVIO_ADITIVO).sort()).toEqual([...ENVIOS_OBRA].sort());
  });

  it("cotação do fornecedor: vencida não abre nem recebe resposta; enviar de novo renova; outra empresa não renova", async () => {
    const P = (await import("@/app/(publico)/cotacao/[token]/page")).default;
    const { POST } = await import("@/app/api/publico/cotacoes/[token]/route");
    const ver = (t: string) => abrir(P({ params: params(t) }));
    expect(await ver(COT_NOVA)).toContain(CLIENTE);
    const velha = await ver(COT_VELHA);
    expect(velha).toContain("data-link-vencido");
    expect(velha).not.toContain(CLIENTE);
    expect((await POST(post({ precos: [] }), { params: params(COT_VELHA) })).status).toBe(410);
    const { marcarEnviada } = await import("@/lib/compras/cotacao-server");
    await marcarEnviada("e2", "pc1", "ct1");
    expect(await ver(COT_VELHA)).toContain("data-link-vencido");
    await marcarEnviada("e1", "pc1", "ct1");
    expect(await ver(COT_VELHA)).toContain(CLIENTE);
  });
});
