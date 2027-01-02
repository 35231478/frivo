/**
 * O MESMO VALOR NOS QUATRO LUGARES (01/01), com PostgreSQL real e pelas rotas de verdade: a página do PDF (Imprimir), o
 * link do cliente, o e-mail que sai e o histórico mostram o mesmo centavo e o mesmo nome. A ficha entra na conta.
 * Casos: desconto, entrada, valor mensal, valor a cada 3 meses, e um com desconto e entrada juntos.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
const correio = vi.hoisted(() => ({ enviados: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: async () => null }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useParams: () => ({}),
  notFound: () => { throw new Error("notFound"); }, redirect: (u: string) => { throw new Error(`redirect ${u}`); },
}));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { correio.enviados.push(m); return { data: { id: "x" } }; } }; } }));
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });

const semNbsp = (s: string) => s.replace(/&nbsp;|\u00a0/g, " ");
const textoDe = (html: string) => semNbsp(html).replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "|").replace(/\|[\s|]*/g, "|");

describe.skipIf(!URL_PG)("o valor do orçamento no PDF, no link, no e-mail e no histórico (PostgreSQL real)", () => {
  const banco = bancoDeTeste("quatro_lugares");
  beforeAll(async () => {
    const prisma = await banco.subir();
    const { criptografar } = await import("@/lib/crypto");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Teo", email: "teo@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, apiKey: criptografar("re_teste"), remetente: "avisos@ficticio.test", nomeRemetente: "Clima Fictício" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Fictícia", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA", email: "escola@ficticio.test", emailReceberOrcamentos: true } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Manutenção preventiva", valorPadrao: 135 } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro", valorPadrao: 150.1, unidade: "UN" } });
  });
  afterAll(() => banco.descer());
  beforeEach(() => { logarComo(sessao, { id: "uAdmin" }); correio.enviados.length = 0; });

  const servico = (quantidade: number, valorUnitario: number) => ({ catalogoId: "s1", descricao: "Manutenção preventiva", quantidade, valorUnitario, valorTotal: Math.round(quantidade * valorUnitario * 100) / 100 });
  const corpo = (extra: Record<string, unknown>) => ({
    nome: "Manutenção do ar-condicionado", clienteId: "c1", tipo: "COMUM", servicos: [servico(1, 100)], produtos: [], ordensServicoIds: [],
    descontoServicos: 0, tipoDescontoServicos: "VALOR", descontoProdutos: 0, tipoDescontoProdutos: "VALOR", ...extra,
  });
  const proposta = (valorMensal: number, frequenciaContrato: string, extra: Record<string, unknown> = {}) =>
    corpo({ tipo: "PROPOSTA_CONTRATO", valorMensal, frequenciaContrato, duracaoMeses: 12, servicos: [servico(5, 135)], ...extra });
  const plano = (valores: number[], percentual: number) =>
    valores.map((valor, i) => ({ vencimento: chaveHojeBR(i * 30), valor, ...(i === 0 && { entrada: { tipo: "PERCENTUAL", valor: percentual } }) }));

  async function criar(c: Record<string, unknown>): Promise<string> {
    const r = await chamarRota("orcamentos", "POST", c);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.id;
  }
  async function editar(id: string, c: Record<string, unknown>) {
    const r = await chamarRota("orcamentos/[id]", "PUT", c, { id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
  }
  async function desenhar(pagina: any): Promise<string> {
    const { renderToReadableStream } = await import("react-dom/server.edge" as string);
    const erros: unknown[] = [];
    const fluxo = await renderToReadableStream(pagina, { onError: (e: unknown) => { erros.push(e); } });
    await fluxo.allReady;
    const html = semNbsp(await new Response(fluxo).text());
    expect(erros).toEqual([]);
    return html;
  }
  /** O nome e o valor do fecho do documento, e os vencimentos da entrada quando há */
  function doDocumento(html: string) {
    const m = /<span[^>]*>([^<]+)<\/span><span[^>]*data-(?:total-geral|valor-mensal)[^>]*>([^<]+)<\/span>/.exec(html);
    expect(m, "o documento mostra o valor").toBeTruthy();
    const v = /data-vencimentos-documento[^>]*>([\s\S]*?)<\/table>/.exec(html);
    return { nome: m![1], valor: m![2], vencimentos: v ? [...textoDe(v[1]).matchAll(/(\d\d\/\d\d\/\d{4})\|(R\$ [\d.,]+)/g)].map((x) => `${x[1]} ${x[2]}`) : [] };
  }
  async function pdf(token: string) {
    const { default: Pagina } = await import("@/app/(publico)/orcamento/[token]/imprimir/page");
    return doDocumento(await desenhar(await Pagina({ params: Promise.resolve({ token }) })));
  }
  async function link(token: string) {
    const { default: Pagina } = await import("@/app/(publico)/orcamento/[token]/page");
    return doDocumento(await desenhar(await Pagina({ params: Promise.resolve({ token }) })));
  }
  /** Os valores em reais de cada e-mail: o do envio e o do lembrete sem resposta */
  async function emails(id: string) {
    const { enviarOrcamento, enviarLembreteOrcamento } = await import("@/lib/email");
    correio.enviados.length = 0;
    expect(await enviarOrcamento(id)).toMatchObject({ ok: true });
    expect(await enviarLembreteOrcamento(id, "nao_respondido")).toMatchObject({ ok: true });
    return correio.enviados.map((m) => semNbsp(String(m.html)));
  }
  /** O último antes e depois de cada campo, como a aba Histórico mostra */
  async function historico(id: string) {
    const { mudancasDoEvento } = await import("@/lib/orcamentos/historico-campos");
    const eventos = await banco.prisma.orcamentoEvento.findMany({ where: { orcamentoId: id }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
    return eventos.flatMap((e: any) => mudancasDoEvento(e.tipo, e.detalhe)).map((m: any) => ({ campo: m.campo, antes: semNbsp(m.antes), depois: semNbsp(m.depois) }));
  }
  /** O campo do valor na ficha, pela página de verdade */
  async function ficha(id: string) {
    const { default: Pagina } = await import("@/app/(dashboard)/orcamentos/[id]/page");
    const html = await desenhar(await Pagina({ params: Promise.resolve({ id }) }));
    const m = /<dt[^>]*>((?:(?!<dt)[\s\S])*?)<\/dt>\s*<dd[^>]*>\s*<strong[^>]*data-total-detalhe[^>]*>([^<]+)</.exec(html);
    expect(m, "a ficha mostra o valor").toBeTruthy();
    return { nome: textoDe(m![1]).replace(/\|/g, "").trim(), valor: m![2] };
  }

  const casos = [
    { caso: "desconto em serviços (7,5%) e em produtos (R$ 10,37)", nome: "Valor total", campo: "Total", valor: "R$ 1.214,82", frase: "R$ 1.214,82",
      // 999,99 − 75,00 + 300,20 − 10,37
      antes: () => corpo({}), depois: () => corpo({ servicos: [servico(3, 333.33)], produtos: [{ catalogoId: "p1", descricao: "Filtro", quantidade: 2, valorUnitario: 150.1, valorTotal: 300.2 }],
        descontoServicos: 7.5, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 10.37 }) },
    { caso: "entrada de 30% e três parcelas", nome: "Valor total", campo: "Total", valor: "R$ 1.000,01", frase: "R$ 1.000,01", parcelas: ["R$ 300,00", "R$ 233,35", "R$ 233,33", "R$ 233,33"],
      antes: () => corpo({}), depois: () => corpo({ servicos: [servico(1, 1000.01)], parcelasPlano: plano([300, 233.35, 233.33, 233.33], 30), parcelas: 3 }) },
    { caso: "desconto e entrada juntos", nome: "Valor total", campo: "Total", valor: "R$ 924,99", frase: "R$ 924,99", parcelas: ["R$ 462,50", "R$ 462,49"],
      antes: () => corpo({}), depois: () => corpo({ servicos: [servico(3, 333.33)], descontoServicos: 7.5, tipoDescontoServicos: "PERCENTUAL", parcelasPlano: plano([462.5, 462.49], 50), parcelas: 1 }) },
    { caso: "valor mensal combinado, diferente da soma dos itens", nome: "Valor mensal", campo: "Valor mensal", valor: "R$ 650,35", frase: "R$ 650,35 por mês",
      antes: () => proposta(700, "MENSAL"), depois: () => proposta(650.35, "MENSAL") },
    { caso: "valor da cobrança a cada 3 meses", nome: "Valor da cobrança, a cada 3 meses", campo: "Valor da cobrança, a cada 3 meses", valor: "R$ 1.850,90", frase: "R$ 1.850,90 a cada 3 meses",
      antes: () => proposta(1900, "TRIMESTRAL"), depois: () => proposta(1850.9, "TRIMESTRAL") },
    // A frequência das visitas é outra escolha da proposta: o valor segue a da cobrança
    { caso: "cobrança mensal com visita a cada 3 meses", nome: "Valor mensal", campo: "Valor mensal", valor: "R$ 480,25", frase: "R$ 480,25 por mês",
      antes: () => proposta(500, "MENSAL", { intervaloVisitas: 3 }), depois: () => proposta(480.25, "MENSAL", { intervaloVisitas: 3 }) },
  ];

  it.each(casos)("$caso: o mesmo centavo e o mesmo nome", async ({ nome, campo, valor, frase, parcelas, antes, depois }) => {
    const id = await criar(antes());
    await editar(id, depois());
    await banco.prisma.orcamento.update({ where: { id }, data: { status: "ENVIADO", enviadoEm: new Date() } });
    const { tokenPublico, intervaloVisitas } = await banco.prisma.orcamento.findUniqueOrThrow({ where: { id } });
    expect(intervaloVisitas).toBe((depois() as { intervaloVisitas?: number }).intervaloVisitas ?? null);

    const doPdf = await pdf(tokenPublico);
    expect([doPdf.nome, doPdf.valor]).toEqual([nome, valor]);
    expect(await link(tokenPublico)).toEqual(doPdf);

    for (const html of await emails(id)) {
      expect(textoDe(html)).toContain(`|${frase}|`);
      // Nenhum outro valor em reais no e-mail
      expect([...new Set(html.match(/R\$ [\d.,]*\d/g))]).toEqual([valor]);
    }

    const h = await historico(id);
    expect(h.filter((m: any) => m.campo === campo).at(-1)?.depois).toBe(valor);
    // Na proposta, a soma dos itens não aparece como se fosse o valor dela
    if (campo !== "Total") expect(h.filter((m: any) => m.campo === "Total")).toEqual([]);
    expect(await ficha(id)).toEqual({ nome: campo, valor });

    expect(doPdf.vencimentos.map((v) => v.slice(11))).toEqual(parcelas ?? []);
    if (parcelas) expect(h.filter((m: any) => m.campo === "Vencimentos").at(-1)?.depois).toBe(doPdf.vencimentos.join("; "));
  });

  it("mudar um item com entrada: o histórico diz a entrada que o link passou a mostrar", async () => {
    const id = await criar(corpo({ servicos: [servico(1, 1000)], parcelasPlano: plano([300, 700], 30), parcelas: 1 }));
    const o = await banco.prisma.orcamento.findUniqueOrThrow({ where: { id }, include: { servicos: true } });
    const { editarLinhaDoOrcamento } = await import("@/lib/orcamentos/editar-linha-server");
    expect(await editarLinhaDoOrcamento("e1", id, o.servicos[0].id, { quantidade: 2 }, sessao.atual.user)).toMatchObject({ ok: true });
    const doLink = await link(o.tokenPublico);
    expect(doLink).toEqual({ nome: "Valor total", valor: "R$ 2.000,00", vencimentos: [`${formatarData(chaveHojeBR())} R$ 600,00`, `${formatarData(chaveHojeBR(30))} R$ 1.400,00`] });
    const h = await historico(id);
    expect(h.find((m: any) => m.campo === "Total")).toMatchObject({ antes: "R$ 1.000,00", depois: "R$ 2.000,00" });
    expect(h.find((m: any) => m.campo === "Vencimentos")?.depois).toBe(doLink.vencimentos.join("; "));
    expect(h.find((m: any) => m.campo === "Condição de pagamento")?.depois).toContain("R$ 600,00");
  });

  it("versão restaurada: o histórico diz o total que o link voltou a mostrar", async () => {
    const id = await criar(corpo({ servicos: [servico(1, 1000)] }));
    const { tokenPublico } = await banco.prisma.orcamento.findUniqueOrThrow({ where: { id } });
    expect((await chamarRota("orcamentos/[id]/versoes", "POST", { nome: "Primeira" }, { id })).status).toBe(200);
    const versao = await banco.prisma.orcamentoVersao.findFirstOrThrow({ where: { orcamentoId: id } });
    await editar(id, corpo({ servicos: [servico(1, 1200.5)] }));
    const r = await chamarRota("orcamentos/[id]/versoes/[versaoId]", "POST", {}, { id, versaoId: versao.id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await link(tokenPublico)).valor).toBe("R$ 1.000,00");
    expect((await historico(id)).filter((m: any) => m.campo === "Total")).toEqual([
      { campo: "Total", antes: "R$ 1.000,00", depois: "R$ 1.200,50" }, { campo: "Total", antes: "R$ 1.200,50", depois: "R$ 1.000,00" },
    ]);
  });

  it("proposta: mudar só os itens não inventa um valor novo; mudar a frequência troca o nome, não o valor", async () => {
    const id = await criar(proposta(650, "MENSAL"));
    await editar(id, proposta(650, "MENSAL", { servicos: [servico(6, 135)] }));
    let h = await historico(id);
    expect(h.map((m: any) => m.campo)).toEqual(["Serviço: Manutenção preventiva"]);
    await editar(id, proposta(650, "TRIMESTRAL", { servicos: [servico(6, 135)] }));
    h = await historico(id);
    expect(h.filter((m: any) => /Valor|Total/.test(m.campo))).toEqual([]);
    expect(h.at(-1)).toMatchObject({ campo: "Repetir venda a cada" });
  });
});
