/**
 * DO MODELO ATÉ A OS (Pacote BR), com PostgreSQL real, as rotas e a página do link de verdade: o orçamento nasce de um
 * modelo, com o equipamento em cada linha e uma entrada; é enviado, o cliente aprova pelo link indicando os dias, a entrada
 * é paga e a OS sai com os mesmos itens, equipamentos e dias. Em nenhum momento o rascunho mostra pagamento. Dados fictícios.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/orcamento-do-modelo-a-os-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { URL_PG, bancoDeTeste, logarComo } from "../util/modulos-pg";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { diasParaAgendar, textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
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

const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
const dia = (d: number) => diaCivilDeChave(chaveHojeBR(d))!;
const banco = bancoDeTeste("teste_modelo_a_os");
const texto = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ").trim();
const PORTAL = { user: { id: "ct1", name: "Helena Fictícia", clienteId: "c2", empresaId: "e1", permissoes: { verOS: true, verFinanceiro: true, verBoletos: true, verValores: true } } };

describe.skipIf(!URL_PG)("do modelo de orçamento até a OS (PostgreSQL real)", () => {
  let prisma: any, id = "", token = "";
  const TELA = { documento: "data-documento-orcamento", quadro: "data-pagamento-orcamento", responder: "data-aviso-responder", aprovado: "data-aviso-aprovado", emRevisao: "data-documento-em-revisao" };
  const abrir = async () => {
    const P = (await import("@/app/(publico)/orcamento/[token]/page")).default;
    const h = renderToStaticMarkup(await P({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) }) as any);
    return { h, t: texto(h), tem: Object.entries(TELA).filter(([, marca]) => h.includes(marca)).map(([k]) => k) };
  };
  const rota = async (caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "") => {
    const mod: any = await import(/* @vite-ignore */ `@/app/api/${caminho}/route`);
    const r: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, ...(corpo !== undefined && { body: JSON.stringify(corpo) }) }), { params: Promise.resolve(params) });
    return { status: r.status, json: await r.json().catch(() => null) as any };
  };
  const ler = () => prisma.orcamento.findUniqueOrThrow({ where: { id }, include: { servicos: { orderBy: { ordem: "asc" } }, produtos: { orderBy: { ordem: "asc" } } } });
  const cobrancas = () => prisma.contaReceber.findMany({ where: { empresaId: "e1", clienteId: "c2", status: { not: "PARCELADO" } }, orderBy: { parcelaNumero: "asc" } });
  const aOs = () => prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: id }, include: { itensOrcamento: { orderBy: { ordem: "asc" } }, atividades: { include: { equipamentos: true } } } });

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício Ltda", cnpj: "12.345.678/0001-90", email: "e@exemplo.test", pixChave: "financeiro@clima.exemplo", cidade: "Belo Horizonte" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Conta Fictícia" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Primeiro Cliente" }, { id: "c2", empresaId: "e1", nome: "Colégio Fictício", cpfCnpj: "11.222.333/0001-81" }] });
    await prisma.unidade.create({ data: { id: "sede", empresaId: "e1", clienteId: "c2", nome: "Sede" } });
    await prisma.equipamento.createMany({ data: ["Recepção", "Copa"].map((nome) => ({ id: nome, empresaId: "e1", unidadeId: "sede", nome, tipo: "AR_CONDICIONADO_SPLIT", marca: "Gélida", modelo: "G1" })) });
    await prisma.servico.create({ data: { id: "limpeza", empresaId: "e1", codigo: "LIMP", nome: "Limpeza", valorPadrao: 400 } });
    await prisma.produto.create({ data: { id: "filtro", empresaId: "e1", codigo: 1, nome: "Filtro", valorPadrao: 90 } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("o modelo enche o orçamento novo com os preços de hoje; a linha ganha o equipamento e a venda, a entrada", async () => {
    logarComo(sessao);
    const base = await rota("orcamentos", "POST", { clienteId: "c1", nome: "Limpeza anual", prazoExecucao: "5 dias úteis",
      servicos: [{ catalogoId: "limpeza", descricao: "Limpeza de split", quantidade: 2, valorUnitario: 350 }], produtos: [{ catalogoId: "filtro", descricao: "Filtro", quantidade: 2, valorUnitario: 80 }] });
    expect(base.status, JSON.stringify(base.json)).toBe(201);
    const modelo = await rota("orcamentos/modelos", "POST", { orcamentoId: base.json.id, nome: "Limpeza anual" });
    expect(modelo.status).toBe(201);
    const { json: m, status } = await rota("orcamentos/modelos/[id]/usar", "GET", undefined, { id: modelo.json.id }, "?clienteId=c2");
    expect(status).toBe(200);

    const novo = await rota("orcamentos", "POST", {
      clienteId: "c2", unidadeId: "sede", nome: "Limpeza do colégio", prazoExecucao: m.prazoExecucao, validadeDias: 20,
      servicos: m.servicos.map((s: any) => ({ ...s, equipamentoIds: ["Recepção", "Copa"] })), produtos: m.produtos.map((p: any) => ({ ...p, equipamentoIds: ["Copa"] })),
      parcelas: 2, formaPagamento: "PIX", parcelasPlano: [{ vencimento: chaveHojeBR(0), valor: 294, entrada: { tipo: "PERCENTUAL", valor: 30 } }, { vencimento: chaveHojeBR(30), valor: 686 }],
    });
    expect(novo.status, JSON.stringify(novo.json)).toBe(201);
    id = novo.json.id;
    const o = await ler();
    token = o.tokenPublico;
    expect([o.status, Number(o.totalGeral), o.prazoExecucao]).toEqual(["RASCUNHO", 980, "5 dias úteis"]);
    expect([o.servicos[0].equipamentoIds, o.produtos[0].equipamentoIds]).toEqual([["Recepção", "Copa"], ["Copa"]]);
  });

  it("o rascunho nunca mostra pagamento, nem com cobrança já ligada a ele, para ninguém", async () => {
    const conta = await prisma.contaReceber.create({ data: { empresaId: "e1", clienteId: "c2", orcamentoId: id, numero: "CR-900", descricao: "Cobrança", valor: 980, status: "A_RECEBER", dataVencimento: dia(5) } });
    for (const situacao of ["A_RECEBER", "RECEBIDO"]) {
      await prisma.contaReceber.update({ where: { id: conta.id }, data: { status: situacao } });
      for (const portal of [null, PORTAL]) { sessao.atual = null; sessao.portal = portal; expect((await abrir()).tem).toEqual(["emRevisao"]); }
      sessao.portal = null; logarComo(sessao);
      expect((await abrir()).tem).toEqual(["documento"]);
    }
    await prisma.contaReceber.delete({ where: { id: conta.id } });
  });

  it("enviado: o link mostra os equipamentos e a entrada, sem o quadro de pagamento, e o retorno entra na lista", async () => {
    const r = await rota("orcamentos/[id]/enviar", "POST", { canal: "LINK" }, { id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await ler()).toMatchObject({ status: "ENVIADO", retornoEm: dia(3) });
    sessao.atual = null;
    const p = await abrir();
    expect(p.tem).toEqual(["documento", "responder"]);
    expect(p.h).toContain("data-grupo-equipamento");
    expect(p.t).toMatch(/Entrada.{0,60}R\$ 294,00/);
  });

  it("aprovado pelo link com os dias: a OS sai com os itens, os equipamentos e os dias, sem data marcada", async () => {
    const dias = [chaveHojeBR(6), chaveHojeBR(4)];
    const r = await rota("publico/orcamentos/[token]/aprovar", "POST", { nome: "Helena Fictícia", cpf: "529.982.247-25", assinaturaUrl: ASSINATURA, versao: versaoDoOrcamento(await ler()), dias, periodo: "MANHA" }, { token });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const o = await ler(), os = await aOs();
    expect(o).toMatchObject({ status: "APROVADO", diasIndicados: [dias[1], dias[0]], periodoIndicado: "MANHA" });
    expect(os.itensOrcamento.map((i: any) => [i.descricao, Number(i.quantidade), Number(i.valorTotal), i.equipamentoIds])).toEqual([["Limpeza de split", 2, 800, ["Recepção", "Copa"]], ["Filtro", 2, 180, ["Copa"]]]);
    expect(os.atividades.map((a: any) => [a.dataAgendada, a.equipamentos.map((e: any) => e.equipamentoId).sort()])).toEqual([[null, ["Copa", "Recepção"]]]);
    expect(diasParaAgendar(o, os)).toBe(textoDosDias(o));
    expect(diasParaAgendar(o, os)).toMatch(/^\d\d\/\d\d .+, \d\d\/\d\d .+, pela manhã$/);
  });

  it("a entrada paga aparece no link, a parcela seguinte continua a pagar, e a OS não muda", async () => {
    const antes = await aOs();
    const p = await abrir();
    expect(p.tem).toEqual(["documento", "quadro", "aprovado"]);
    expect(p.t).toContain("Entrada R$ 294,00");
    const [entrada, saldo] = await cobrancas();
    expect([Number(entrada.valor), Number(saldo.valor)]).toEqual([294, 686]);
    logarComo(sessao);
    const r = await rota("contas-receber/[id]/recebimentos", "POST", { data: chaveHojeBR(0), formaPagamento: "PIX", contaBancariaId: "cb1" }, { id: entrada.id });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    sessao.atual = null;
    const pago = await abrir();
    expect(pago.h).toContain("data-pago-em");
    expect(/<section id="pagamento"[\s\S]*?<\/section>/.exec(pago.h)![0]).toContain("data-pagamento-atual");
    expect(pago.t).toContain("R$ 686,00");
    expect((await cobrancas()).map((c: any) => c.status)).toEqual(["RECEBIDO", saldo.status]);
    expect(await prisma.ordemServico.count({ where: { orcamentoOrigemId: id } })).toBe(1);
    expect(await aOs()).toEqual(antes);
  });
});
