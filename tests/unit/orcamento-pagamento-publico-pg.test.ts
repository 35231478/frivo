/**
 * PAGAMENTO NA PÁGINA DO ORÇAMENTO APROVADO, com PostgreSQL real, a página e as rotas de verdade (dados fictícios):
 *  - entrada, à vista e parcelado, pelo caminho do cliente (aprova no link e a cobrança nasce); paga, vencida, cancelada,
 *    renegociada, prevista; boleto emitido (o mesmo da página do boleto) e Pix da empresa com valor e identificador;
 *  - o quadro não aparece: sem boleto e sem chave, desligado, sem o Financeiro, antes de aprovar, link vencido, cancelado;
 *  - só a cobrança do próprio orçamento: nem a de outra empresa, nem outra conta do cliente, nem a fatura que junta dois;
 *  - o portal: a linha do aprovado com Pagar, só para quem vê o financeiro e os boletos;
 *  - abrir a página não emite, não envia e não baixa nada.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/orcamento-pagamento-publico-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, desligar, religarTudo } from "../util/modulos-pg";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { lerPix, textoDoPng } from "../util/pix-qr-lido";

const sessao = vi.hoisted(() => ({ sistema: null as any, portal: null as any }));
const fora = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.sistema) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({ ...(await orig<typeof import("@/lib/portal-server")>()), requirePortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => new Map() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); }, redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(),
}));
// O banco e o e-mail: qualquer chamada fica anotada (e nenhuma sai daqui)
vi.mock("https", () => { const request = (o: any) => { fora.push(String(o?.hostname ?? o)); throw new Error("rede bloqueada no teste"); }; return { default: { request }, request }; });
vi.mock("resend", () => ({ Resend: class { emails = { send: async () => { fora.push("resend"); return { data: { id: "x" }, error: null }; } }; } }));
vi.setConfig({ testTimeout: 60_000 });

const CPF = "529.982.247-25", CPF_CLIENTE = "11144477735";
const dia = (d: number) => diaCivilDeChave(chaveHojeBR(d))!;
const br = (d: number) => formatarData(dia(d));
const TODAS = { verOS: true, abrirChamados: true, verFinanceiro: true, verBoletos: true, verValores: true };
const contato = (permissoes: Record<string, boolean> = TODAS, empresaId = "e1", clienteId = "c1") => ({ user: { id: "ct1", name: "Carlos", email: "carlos@exemplo.test", clienteId, clienteNome: "Carlos", empresaId, papel: null, locais: [], permissoes } });
const banco = bancoDeTeste("teste_orc_pagamento");
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ").trim();

describe.skipIf(!URL_PG)("pagamento na página do orçamento aprovado (banco)", () => {
  let prisma: any, n = 0;
  const pagina = async (token: string) => {
    const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
    return renderToStaticMarkup(await P({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) }));
  };
  /** O PNG do QR que a página entregou, lido de volta por um leitor independente; confere que é o mesmo do copia e cola */
  const qrLido = async (html: string) => {
    const img = /<img[^>]*data-qr-pix[^>]*>/.exec(html)![0], lido = await textoDoPng(/src="([^"]+)"/.exec(img)![1]);
    expect(lido).toBe(/data-pix-copia-e-cola[^>]*>([^<]+)</.exec(html)![1]);
    return lido!;
  };
  /** Só o quadro; null quando não aparece */
  const quadro = async (token: string) => /<section id="pagamento"[\s\S]*?<\/section>/.exec(await pagina(token))?.[0] ?? null;
  const portal = async () => {
    const P = (await import("@/app/(portal)/portal/(protegido)/orcamentos/page")).default;
    return renderToStaticMarkup(await P({ searchParams: Promise.resolve({}) }));
  };
  const orcamento = async (extra: Record<string, unknown> = {}) => {
    const id = `o${++n}`;
    await prisma.orcamento.create({ data: {
      id, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", codigo: `ORC-${n}`, nome: `Serviço ${n}`, tokenPublico: `tk-${id}`, status: "APROVADO",
      enviadoEm: new Date(), totalGeral: 1000, totalServicos: 1000, servicos: { create: [{ descricao: "Instalação", quantidade: 1, valorUnitario: 1000, valorTotal: 1000 }] }, ...extra,
    } });
    return { id, token: `tk-${id}` };
  };
  const conta = (extra: Record<string, unknown>) => prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c1", numero: `CR-${++n}`, descricao: "Cobrança", valor: 1000, status: "A_RECEBER", dataVencimento: dia(5), ...extra } });
  async function aprovarNoLink(token: string) {
    const { POST } = await import("@/app/api/publico/orcamentos/[token]/aprovar/route");
    const r = await POST(new NextRequest("http://localhost/api/x", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: "Carlos Fictício", cpf: CPF, assinaturaUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==" }) }), { params: Promise.resolve({ token }) });
    expect(r.status).toBe(200);
  }
  const contasDe = async (id: string) => prisma.contaReceber.findMany({
    where: { empresaId: "e1", OR: [{ medicao: { itens: { some: { orcamentoId: id } } } }, { lancamento: { medicao: { itens: { some: { orcamentoId: id } } } } }], status: { not: "PARCELADO" } }, orderBy: { parcelaNumero: "asc" },
  });
  const plano = [{ vencimento: chaveHojeBR(0), valor: 300, entrada: { tipo: "PERCENTUAL", valor: 30 } }, { vencimento: chaveHojeBR(30), valor: 350 }, { vencimento: chaveHojeBR(60), valor: 350 }];

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Fictícia Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test", pixChave: "financeiro@polar.exemplo", bancoTitular: "Polar Climatização", cidade: "Belo Horizonte" },
      { id: "e2", nome: "Outra Fictícia Ltda", cnpj: "98.765.432/0001-10", email: "o@exemplo.test", pixChave: "pix@outra.exemplo" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [{ id: "u1", empresaId: "e1", nome: "Ana", email: "a@exemplo.test", senha: "x", role: "ADMIN" }, { id: "u2", empresaId: "e2", nome: "Otto", email: "o2@exemplo.test", senha: "x", role: "ADMIN" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Carlos Fictício", cpfCnpj: CPF_CLIENTE, tipoPessoa: "FISICA", telefone: "(31) 97777-1212", email: "carlos@cliente.exemplo", portalAtivo: true },
      { id: "c2", empresaId: "e2", nome: "Hotel Fictício", cpfCnpj: "11222333000262", portalAtivo: true },
    ] });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    sessao.sistema = null; sessao.portal = null; fora.length = 0;
    await religarTudo(prisma);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { orcamentoPagamentoNoLink: true } });
    await prisma.empresa.update({ where: { id: "e1" }, data: { pixChave: "financeiro@polar.exemplo" } });
  });

  it("ENTRADA: aprovou no link, o quadro mostra a entrada com o Pix da empresa e as parcelas só como lista", async () => {
    const o = await orcamento({ status: "ENVIADO", validadeEm: dia(10), parcelas: 3, parcelasPlano: plano });
    expect(await quadro(o.token)).toBeNull(); // antes de aprovar
    await aprovarNoLink(o.token);
    const html = (await quadro(o.token))!, t = texto(html);
    expect(t).toContain("Entrada R$ 300,00");
    expect(t).toContain(`Vencimento ${br(0)}`);
    expect(html).toContain('data-pagamento-atual="pix"');
    expect(html).toMatch(/data-qr-pix/);
    const [entrada] = await contasDe(o.id);
    expect(entrada.status).toBe("PREVISTO"); // espera a nota; a entrada se paga antes do serviço
    const codigo = /data-pix-copia-e-cola[^>]*>([^<]+)</.exec(html)![1];
    expect(codigo).toContain("5406300.00");
    expect(codigo).toContain(entrada.numero.replace("-", "").replace("/", "P"));
    // O PNG da página, lido de volta: a chave do cadastro, o valor e o número da cobrança do banco, e o verificador
    expect(lerPix(await qrLido(html))).toMatchObject({
      arranjo: "br.gov.bcb.pix", chave: "financeiro@polar.exemplo", valor: Number(entrada.valor).toFixed(2), moeda: "986",
      favorecido: "Polar Climatizacao", cidade: "Belo Horizonte", identificador: entrada.numero.replace("-", "").replace("/", "P"), crcConfere: true,
    });
    expect(t).toContain("Pix para Polar Climatização. A confirmação do pagamento é feita pela empresa.");
    expect(t).toContain(`Próximas parcelas Parcela 2/3 · ${br(30)} R$ 350,00 Parcela 3/3 · ${br(60)} R$ 350,00`);
    // Só o quadro da entrada se paga: nenhum código para as próximas, e nada de boleto
    expect(html.match(/data-copiar/g)).toHaveLength(1);
    expect(html).not.toContain("data-pagamento-boleto");
    // CPF de quem assinou, documento, telefone e e-mail do cliente ficam fora do quadro
    for (const d of [CPF, CPF.replace(/\D/g, ""), CPF_CLIENTE, "111.444.777-35", "97777", "carlos@cliente.exemplo", entrada.id]) expect(html, d).not.toContain(d);
  });

  it("À VISTA e PARCELADO sem entrada", async () => {
    const v = await orcamento({ status: "ENVIADO", validadeEm: dia(10), formaPagamento: "PIX" });
    await aprovarNoLink(v.token);
    const vista = texto((await quadro(v.token))!);
    expect(vista).toContain("Valor à vista R$ 1.000,00");
    expect(vista).not.toContain("Próximas parcelas");
    const p = await orcamento({ status: "ENVIADO", validadeEm: dia(10), parcelas: 4 });
    await aprovarNoLink(p.token);
    const t = texto((await quadro(p.token))!);
    expect(t).toContain("Parcela 1/4 R$ 250,00");
    expect(t).toMatch(/Próximas parcelas Parcela 2\/4 .* Parcela 3\/4 .* Parcela 4\/4/);
    expect(t).not.toContain("Entrada");
  });

  it("PAGA: Pago em dd/mm e a próxima em aberto; paga em parte, só o que falta; tudo pago, sem nada a pagar", async () => {
    const o = await orcamento({ status: "ENVIADO", validadeEm: dia(10), parcelas: 3, parcelasPlano: plano });
    await aprovarNoLink(o.token);
    const [entrada, segunda] = await contasDe(o.id);
    await prisma.contaReceber.update({ where: { id: entrada.id }, data: { status: "RECEBIDO", valorRecebido: 300, dataRecebimento: dia(-1) } });
    await prisma.contaReceber.update({ where: { id: segunda.id }, data: { valorRecebido: 100 } });
    const parte = (await quadro(o.token))!, t = texto(parte);
    // O QR acompanha: só o que falta da segunda parcela, com o identificador dela
    expect(lerPix(await qrLido(parte))).toMatchObject({ valor: "250.00", identificador: segunda.numero.replace("-", "").replace("/", "P"), crcConfere: true });
    expect(t).toContain(`Entrada · Pago em ${br(-1)} R$ 300,00`);
    expect(t).toContain("Parcela 2/3 R$ 250,00");
    expect(t).toContain(`Próximas parcelas Parcela 3/3 · ${br(60)}`);
    // A nota saiu: a cobrança passa a "A receber" e o quadro é o mesmo
    await prisma.contaReceber.updateMany({ where: { lancamentoId: entrada.lancamentoId, status: "PREVISTO" }, data: { status: "A_RECEBER" } });
    expect(texto((await quadro(o.token))!)).toBe(t);
    // O banco recebeu o boleto e a baixa ainda não saiu: Pago, sem data e sem cobrar de novo
    await prisma.contaReceber.update({ where: { id: segunda.id }, data: { boletoStatus: "PAGO", boletoId: "b" } });
    expect(texto((await quadro(o.token))!)).toMatch(/Parcela 2\/3 · Pago R\$/);
    await prisma.contaReceber.updateMany({ where: { lancamentoId: entrada.lancamentoId }, data: { status: "RECEBIDO", dataRecebimento: dia(0) } });
    const tudo = (await quadro(o.token))!;
    expect(tudo).not.toContain("data-pagamento-atual");
    expect(tudo.match(/data-pago-em/g)).toHaveLength(3);
  });

  it("VENCIDA diz Vencido e segue pagável; CANCELADA, renegociada, excluída, prevista e perda não aparecem", async () => {
    const o = await orcamento();
    const c = await conta({ orcamentoId: o.id, dataVencimento: dia(-3) });
    expect(texto((await quadro(o.token))!)).toContain(`${br(-3)} Vencido`);
    for (const data of [{ status: "CANCELADO" }, { status: "RENEGOCIADO" }, { status: "PREVISTO" }, { status: "PERDA" }, { status: "A_RECEBER", excluidaEm: new Date() }]) {
      await prisma.contaReceber.update({ where: { id: c.id }, data: { excluidaEm: null, ...data } });
      expect(await quadro(o.token), JSON.stringify(data)).toBeNull();
    }
    // Cancelada a primeira, vale a seguinte
    await conta({ orcamentoId: o.id, valor: 77, dataVencimento: dia(20) });
    expect(texto((await quadro(o.token))!)).toContain("R$ 77,00");
  });

  it("BOLETO emitido: o mesmo da página do boleto (Pix, linha digitável e PDF que abre); cancelado, volta o Pix da empresa", async () => {
    const o = await orcamento();
    const c = await conta({ orcamentoId: o.id, valor: 800, boletoId: "cs-1", boletoStatus: "EMITIDO", boletoBanco: "INTER", boletoVencimento: dia(7), boletoLinhaDigitavel: "07790.00116 01234", boletoPixCopiaECola: "00020101pix-do-banco" });
    const html = (await quadro(o.token))!;
    expect(html).toContain('data-pagamento-atual="boleto"');
    expect(html).toContain("00020101pix-do-banco");
    expect(html).toContain("07790.00116 01234");
    expect(texto(html)).toContain(br(7));
    expect(html).not.toContain("br.gov.bcb.pix");
    expect(html).not.toContain("A confirmação do pagamento é feita pela empresa");
    const token = /href="\/api\/publico\/boleto\/([^"]+)"/.exec(html)![1];
    const { boletoDoLink } = await import("@/lib/financeiro/boleto-publico-server");
    expect((await boletoDoLink(token))?.valor).toBe(800);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { boletoStatus: "CANCELADO" } });
    expect(await quadro(o.token)).toContain("br.gov.bcb.pix");
  });

  it("sem boleto e sem chave (ou com a chave inválida), desligado e sem o Financeiro: o quadro não aparece", async () => {
    const o = await orcamento();
    await conta({ orcamentoId: o.id });
    expect(await quadro(o.token)).not.toBeNull();
    for (const pixChave of [null, "", "chave errada"]) {
      await prisma.empresa.update({ where: { id: "e1" }, data: { pixChave } });
      expect(await quadro(o.token), String(pixChave)).toBeNull();
    }
    await prisma.empresa.update({ where: { id: "e1" }, data: { pixChave: "financeiro@polar.exemplo" } });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { orcamentoPagamentoNoLink: false } });
    expect(await quadro(o.token)).toBeNull();
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { orcamentoPagamentoNoLink: true } });
    await desligar(prisma, "e1", "financeiro");
    expect(await quadro(o.token)).toBeNull();
  });

  it("a validade do link e o orçamento cancelado mandam: nada de pagamento", async () => {
    const velho = new Date(Date.now() - 200 * 86_400_000);
    const o = await orcamento({ enviadoEm: velho, criadoEm: velho });
    await conta({ orcamentoId: o.id });
    expect(await pagina(o.token)).toContain("data-link-vencido");
    expect(await quadro(o.token)).toBeNull();
    await prisma.orcamento.update({ where: { id: o.id }, data: { enviadoEm: new Date() } });
    expect(await quadro(o.token)).not.toBeNull();
    await prisma.orcamento.update({ where: { id: o.id }, data: { status: "CANCELADO" } });
    expect(await quadro(o.token)).toBeNull();
  });

  it("só a cobrança do próprio orçamento: nem outra empresa, nem outra conta do cliente, nem a fatura que junta dois", async () => {
    const { cobrancasDosOrcamentos } = await import("@/lib/orcamentos/pagamento-publico-server");
    const a = await orcamento(), b = await orcamento();
    await conta({ descricao: "Mensalidade", valor: 4321 }); // outra conta do mesmo cliente
    await conta({ empresaId: "e2", clienteId: "c2", orcamentoId: a.id, valor: 5555 }); // ligada por engano, de outra empresa
    await conta({ orcamentoId: a.id, clienteId: null, valor: 1 }).then((c: any) => prisma.contaReceber.delete({ where: { id: c.id } }));
    expect(await quadro(a.token)).toBeNull();
    const fatura = (itens: object[]) => prisma.medicao.create({ data: { empresaId: "e1", clienteId: "c1", numero: `F-${++n}`, tipo: "ADICIONAL", avulsa: true, mes: 1, ano: 2027, status: "PC_RECEBIDO", valorTotal: 1000, valorLiquido: 1000, tokenPublico: `f-${n}`,
      itens: { create: itens.map((i) => ({ tipo: "SERVICO", descricao: "x", quantidade: 1, valorUnitario: 500, valorTotal: 500, ...i })) } } });
    const junta = await fatura([{ orcamentoId: a.id }, { orcamentoId: b.id }]);
    await conta({ medicaoId: junta.id, valor: 6666 });
    expect(await quadro(a.token)).toBeNull();
    expect(await quadro(b.token)).toBeNull();
    // A OS gerada do orçamento, faturada sozinha, é dele; com outra OS na mesma fatura, não
    const os = (id: string, extra: object = {}) => prisma.ordemServico.create({ data: { id, empresaId: "e1", clienteId: "c1", criadoPorId: "u1", numero: id.toUpperCase(), descricao: "Instalação", ...extra } });
    await os("osa", { orcamentoOrigemId: a.id }); await os("osx");
    const daOs = await fatura([{ ordemServicoId: "osa" }, { descricao: "Deslocamento" }]);
    await conta({ medicaoId: daOs.id, valor: 1100 });
    const t = texto((await quadro(a.token))!);
    expect(t).toContain("R$ 1.100,00");
    for (const alheio of ["4.321", "5.555", "6.666"]) expect(t).not.toContain(alheio);
    await prisma.medicaoItem.create({ data: { medicaoId: daOs.id, ordemServicoId: "osx", tipo: "SERVICO", descricao: "y", quantidade: 1, valorUnitario: 1, valorTotal: 1 } });
    expect(await quadro(a.token)).toBeNull();
    // A empresa vem de quem chama: o id de outra empresa não traz nada
    await conta({ orcamentoId: b.id, valor: 90 });
    expect((await cobrancasDosOrcamentos("e1", [b.id])).size).toBe(1);
    expect((await cobrancasDosOrcamentos("e2", [b.id])).size).toBe(0);
  });

  it("PORTAL: Pagar na linha do aprovado, só para quem vê o financeiro e os boletos; paga, diz Pago em", async () => {
    await prisma.orcamento.updateMany({ data: { status: "RASCUNHO" } });
    const o = await orcamento({ assinadoEm: new Date() });
    const c = await conta({ orcamentoId: o.id, valor: 640 });
    sessao.portal = contato();
    const h = await portal();
    expect(texto(h)).toContain(`Valor à vista de R$ 640,00 · vence em ${br(5)}`);
    expect(h).toContain(`href="/orcamento/${o.token}?origem=portal#pagamento"`);
    expect(await quadro(o.token)).not.toBeNull();
    for (const falta of ["verBoletos", "verFinanceiro"]) {
      sessao.portal = contato({ ...TODAS, [falta]: false });
      expect(await portal(), falta).not.toContain("data-pagamento-portal");
      expect(await quadro(o.token), falta).toBeNull();
    }
    // O contato de outro cliente não é "do portal" deste orçamento: vale o link
    sessao.portal = contato({}, "e2", "c2");
    expect(await quadro(o.token)).not.toBeNull();
    await prisma.contaReceber.update({ where: { id: c.id }, data: { status: "RECEBIDO", dataRecebimento: dia(0) } });
    sessao.portal = contato();
    const pago = await portal();
    expect(texto(pago)).toContain(`Valor à vista de R$ 640,00 · Pago em ${br(0)}`);
    expect(pago).not.toContain("data-pagar-orcamento");
  });

  it("aprovar e abrir a página não emitem boleto, não enviam e não baixam nada", async () => {
    const o = await orcamento({ status: "ENVIADO", validadeEm: dia(10), parcelas: 3, parcelasPlano: plano });
    await aprovarNoLink(o.token);
    const foto = async () => JSON.stringify([await contasDe(o.id), await prisma.contaReceberRecebimento.count(), await prisma.contaReceberEvento.count(), await prisma.emailEnvio?.count?.()]);
    const antes = await foto();
    for (let i = 0; i < 2; i++) await quadro(o.token);
    sessao.portal = contato(); await portal();
    expect(await foto()).toBe(antes);
    expect((await contasDe(o.id)).every((c: any) => !c.boletoId && !c.boletoStatus && !c.boletoPedidoSituacao)).toBe(true);
    expect(fora).toEqual([]);
  });
});
