/**
 * LIMITE DE DESCONTO pelas rotas reais, com o Prisma real num PostgreSQL real: acima do limite do perfil o orçamento salva e
 * aguarda; nada sai (enviar, lote de situação, aprovação da equipe, link público, anexo); quem decide, o aviso no sino e o
 * histórico; editar depois de aprovado; perfil sem limite não muda nada; o SQL do PR cobre o schema.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/orcamento-limite-desconto-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { chaveHojeBR } from "@/lib/fuso";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_limdesc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const semAprovar = () => { const p = permissoesTotais() as any; p.orcamentos = { ...p.orcamentos, aprovarDesconto: false, verSoProprios: false }; return p as Permissoes; };
const comAprovar = () => { const p = permissoesTotais() as any; p.orcamentos = { ...p.orcamentos, aprovarDesconto: true, verSoProprios: false }; return p as Permissoes; };
const PERMISSOES: Record<string, () => Permissoes> = { vend: semAprovar, livre: semAprovar, chefe: comAprovar, dono: comAprovar };
const logar = (id: string) => { sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId: "e1", role: id === "dono" ? "ADMIN" : "OPERADOR", permissoes: PERMISSOES[id]() } }; };

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
/** Serviço de tabela R$ 1.000; `preco` digitado e desconto em % */
const corpo = (desconto: number, preco = 1000, extra: object = {}) => ({
  nome: "Instalação (fictícia)", clienteId: "c1", tipo: "COMUM", descontoServicos: desconto, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 0, tipoDescontoProdutos: "VALOR",
  servicos: [{ catalogoId: "s1", descricao: "Instalação", quantidade: 1, valorUnitario: preco }], produtos: [], ordensServicoIds: [], ...extra,
});

describe.skipIf(!URL_PG)("Limite de desconto (PostgreSQL real)", () => {
  let prisma: any, notificar: any;
  const criar = async (quem: string, desconto: number, preco?: number) => { logar(quem); const r = await chamar("orcamentos", "POST", corpo(desconto, preco)); expect(r.status, JSON.stringify(r.json)).toBeLessThan(300); return r.json; };
  const salvar = (id: string, desconto: number, preco?: number, extra?: object) => chamar("orcamentos/[id]", "PUT", corpo(desconto, preco, extra), { id });
  const decidir = (id: string, c: object) => chamar("orcamentos/[id]/desconto", "POST", c, { id });
  const ler = (id: string) => prisma.orcamento.findUnique({ where: { id } });
  const eventos = async (id: string) => (await prisma.orcamentoEvento.findMany({ where: { orcamentoId: id, tipo: { startsWith: "DESCONTO" } }, orderBy: { criadoEm: "asc" } }));
  const tipos = async (id: string) => (await eventos(id)).map((e: any) => e.tipo);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    notificar = await import("@/lib/push/eventos");
    await Promise.all(["orcamentos", "orcamentos/[id]", "orcamentos/[id]/desconto", "orcamentos/[id]/enviar", "orcamentos/[id]/aprovacao-equipe", "publico/orcamentos/[token]", "publico/orcamentos/[token]/aprovar"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" } });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pv", empresaId: "e1", nome: "Vendedor", tipo: "PERSONALIZADO", permissoes: semAprovar() as any, limiteDesconto: 10 },
      { id: "pl", empresaId: "e1", nome: "Antigo", tipo: "PERSONALIZADO", permissoes: semAprovar() as any },
      { id: "pc", empresaId: "e1", nome: "Supervisor", tipo: "SUPERVISOR", permissoes: comAprovar() as any, limiteDesconto: 15 },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "vend", empresaId: "e1", nome: "Vera Vendas", email: "v@ficticio.test", senha: "x", perfilAcessoId: "pv", role: "OPERADOR" },
      { id: "livre", empresaId: "e1", nome: "Lia Livre", email: "l@ficticio.test", senha: "x", perfilAcessoId: "pl", role: "OPERADOR" },
      { id: "chefe", empresaId: "e1", nome: "Caio Chefe", email: "c@ficticio.test", senha: "x", perfilAcessoId: "pc", role: "OPERADOR" },
      { id: "dono", empresaId: "e1", nome: "Dora Dona", email: "d@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Teste (fictício)", cpfCnpj: "11222333000181" } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", codigo: "INST", nome: "Instalação", valorPadrao: 1000 } });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("perfil sem limite (o que já existe) e desconto dentro do limite: nada muda", async () => {
    expect((await criar("livre", 60)).descontoAprovacao).toBeNull();
    const o = await criar("vend", 10);
    expect(o.descontoAprovacao).toBeNull();
    expect(await tipos(o.id)).toEqual([]);
  });

  it("acima do limite salva, aguarda e não sai: enviar, situação, aprovação da equipe, link e resposta pelo link", async () => {
    const o = await criar("vend", 12);
    expect(o.descontoAprovacao).toBe("AGUARDANDO");
    expect(Number(o.descontoPedidoPct)).toBe(12);
    expect((await eventos(o.id))[0]).toMatchObject({ tipo: "DESCONTO_PEDIDO", usuarioId: "vend", detalhe: expect.stringContaining("Limite do perfil: 10%") });
    logar("dono");
    for (const canal of ["EMAIL", "WHATSAPP", "LINK"]) expect(await chamar("orcamentos/[id]/enviar", "POST", { canal }, { id: o.id })).toMatchObject({ status: 400, json: { erro: "Desconto aguardando aprovação." } });
    expect((await chamar("orcamentos/[id]", "PUT", { status: "ENVIADO" }, { id: o.id })).status).toBe(409);
    expect((await chamar("orcamentos/[id]/aprovacao-equipe", "POST", { nome: "Cliente Teste", canal: "TELEFONE" }, { id: o.id })).status).toBe(409);
    expect((await chamar("publico/orcamentos/[token]", "GET", undefined, { token: o.tokenPublico })).status).toBe(409);
    expect((await chamar("publico/orcamentos/[token]/aprovar", "POST", { nome: "Cliente Teste", assinatura: "data:image/png;base64,AAAA" }, { token: o.tokenPublico })).status).toBeGreaterThanOrEqual(400);
    expect((await ler(o.id)).status).toBe("RASCUNHO");
  });

  it("o preço digitado abaixo da tabela conta: sem desconto nenhum, 1.000 por 850 também aguarda", async () => {
    const o = await criar("vend", 0, 850);
    expect(o.descontoAprovacao).toBe("AGUARDANDO");
    expect(Number(o.descontoPedidoPct)).toBe(15);
    expect((await eventos(o.id))[0].detalhe).toContain("abaixo da tabela");
  });

  it("proposta recorrente: o valor combinado menor que os itens conta no limite, e mudar só ele confere de novo", async () => {
    const proposta = (valorMensal: number) => corpo(0, 1000, { tipo: "PROPOSTA_CONTRATO", valorMensal, frequenciaContrato: "MENSAL", dataInicioContrato: "2027-02-01", vigenciaMeses: 12 });
    logar("vend");
    const r = await chamar("orcamentos", "POST", proposta(900)); // 10%: exatamente o limite
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    const { id } = r.json; expect((await ler(id)).descontoAprovacao).toBeNull();
    expect((await chamar("orcamentos/[id]", "PUT", proposta(850), { id })).status).toBe(200);
    expect(await ler(id)).toMatchObject({ descontoAprovacao: "AGUARDANDO", valorMensal: expect.anything() });
    expect(Number((await ler(id)).descontoPedidoPct)).toBe(15);
    expect((await eventos(id))[0].detalhe).toContain("do valor combinado");
    expect(await chamar("orcamentos/[id]/enviar", "POST", { canal: "LINK" }, { id })).toMatchObject({ status: 400, json: { erro: "Desconto aguardando aprovação." } });
    expect((await chamar("orcamentos/[id]", "PUT", proposta(1200), { id })).status).toBe(200);
    expect((await ler(id)).descontoAprovacao).toBeNull();
    // O orçamento comum não usa o valor combinado
    const comum = await chamar("orcamentos", "POST", corpo(0, 1000, { valorMensal: 100 }));
    expect((await ler(comum.json.id)).descontoAprovacao).toBeNull();
  });

  it("aprovar: sem a permissão não; quem pediu não, a não ser o Administrador; outro que aprova, sim, e o link volta", async () => {
    const o = await criar("vend", 20);
    logar("vend");
    expect((await decidir(o.id, { acao: "aprovar" })).status).toBe(403);
    const doChefe = await criar("chefe", 20);
    expect(doChefe.descontoAprovacao).toBe("AGUARDANDO");
    expect((await decidir(doChefe.id, { acao: "aprovar" })).status).toBe(403);
    expect((await decidir(o.id, { acao: "aprovar" })).status).toBe(200);
    expect(await ler(o.id)).toMatchObject({ descontoAprovacao: "APROVADO", descontoDecididoPorId: "chefe" });
    expect((await decidir(o.id, { acao: "aprovar" })).status).toBe(409);
    expect((await chamar("publico/orcamentos/[token]", "GET", undefined, { token: o.tokenPublico })).status).toBe(200);
    expect((await chamar("orcamentos/[id]", "PUT", { status: "ENVIADO" }, { id: o.id })).status).toBe(200);
    // O Administrador aprova até o próprio pedido
    await prisma.orcamento.update({ where: { id: doChefe.id }, data: { descontoPedidoPorId: "dono" } });
    logar("dono");
    expect((await decidir(doChefe.id, { acao: "aprovar" })).status).toBe(200);
  });

  it("recusar pede o motivo, continua travado e volta a valer quando o desconto cabe no limite", async () => {
    const o = await criar("vend", 30);
    logar("chefe");
    expect((await decidir(o.id, { acao: "recusar" })).status).toBe(400);
    expect((await decidir(o.id, { acao: "recusar", motivo: "Margem baixa" })).status).toBe(200);
    expect(await ler(o.id)).toMatchObject({ descontoAprovacao: "RECUSADO", descontoMotivo: "Margem baixa" });
    logar("vend");
    expect((await chamar("orcamentos/[id]/enviar", "POST", { canal: "LINK" }, { id: o.id })).json.erro).toContain("Desconto recusado");
    expect((await salvar(o.id, 8)).status).toBe(200);
    expect((await ler(o.id)).descontoAprovacao).toBeNull();
    expect(await tipos(o.id)).toEqual(["DESCONTO_PEDIDO", "DESCONTO_RECUSADO", "DESCONTO_LIBERADO"]);
  });

  it("depois de aprovado, só volta a aguardar se passar do desconto aprovado", async () => {
    const o = await criar("vend", 20);
    logar("chefe"); await decidir(o.id, { acao: "aprovar" });
    logar("vend");
    expect((await salvar(o.id, 20, 1000, { observacao: "só o texto" })).status).toBe(200);
    expect((await ler(o.id)).descontoAprovacao).toBe("APROVADO");
    await salvar(o.id, 18);
    expect((await ler(o.id)).descontoAprovacao).toBe("APROVADO");
    const r = await salvar(o.id, 21);
    expect(r.json.descontoAprovacao).toBe("AGUARDANDO");
    expect(await ler(o.id)).toMatchObject({ descontoAprovacao: "AGUARDANDO", descontoAprovadoPct: null, descontoDecididoPorId: null });
  });

  it("o enviado reaberto e a venda aprovada: um volta a aguardar, a outra não salva acima do limite", async () => {
    const o = await criar("vend", 5);
    logar("vend");
    expect((await chamar("orcamentos/[id]", "PUT", { status: "ENVIADO" }, { id: o.id })).status).toBe(200);
    expect((await salvar(o.id, 25, 1000, { reabrir: true })).status).toBe(200);
    expect(await ler(o.id)).toMatchObject({ status: "RASCUNHO", descontoAprovacao: "AGUARDANDO" });

    const v = await criar("vend", 5);
    await prisma.orcamento.update({ where: { id: v.id }, data: { status: "APROVADO", dataVenda: new Date() } });
    const antes = await ler(v.id);
    const r = await salvar(v.id, 25, 1000, { dataVenda: chaveHojeBR() });
    expect(r.status, JSON.stringify(r.json)).toBe(403);
    expect(r.json.erro).toContain("limite de 10%");
    expect(Number((await ler(v.id)).totalGeral)).toBe(Number(antes.totalGeral));
  });

  it("sino: o pedido vai a quem aprova, menos quem pediu; a decisão vai a quem pediu, uma vez só", async () => {
    const o = await criar("vend", 40);
    const avisados = async () => (await prisma.pushEnvio.findMany({ where: { tipo: "ORCAMENTO_DESCONTO", url: `/orcamentos/${o.id}` }, orderBy: { criadoEm: "asc" } })).map((a: any) => `${a.usuarioId}: ${a.titulo}`);
    const [pedido] = await eventos(o.id);
    await notificar.notificarDescontoPedido("e1", o.id, pedido.id);
    await notificar.notificarDescontoPedido("e1", o.id, pedido.id);
    expect((await avisados()).sort()).toEqual([`chefe: Desconto para aprovar: ${o.codigo}`, `dono: Desconto para aprovar: ${o.codigo}`]);
    logar("chefe"); await decidir(o.id, { acao: "recusar", motivo: "Fora da meta" });
    await notificar.notificarDescontoDecidido("e1", o.id, (await eventos(o.id))[1].id);
    expect((await avisados())).toContain(`vend: Desconto recusado: ${o.codigo}`);
    // Gravação desfeita (evento que não existe) não avisa ninguém
    expect(await notificar.notificarDescontoPedido("e1", o.id, "nao-existe")).toBeNull();
  });

  it("sino e Pendências: conta o que a pessoa decide; quem pediu e quem não aprova não veem; decidido, sai", async () => {
    await prisma.orcamento.updateMany({ where: { descontoAprovacao: "AGUARDANDO" }, data: { descontoAprovacao: null } });
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const { itemPendencia } = await import("@/lib/alertas/pendencias");
    const conta = async (id: string) => {
      logar(id);
      const u = sessao.atual.user;
      const d = await contarSino({ empresaId: "e1", usuarioId: id, escopo: escopoDoSino({ permissoes: u.permissoes, role: u.role, restrito: false }), filtroTecnico: {}, quem: u });
      const i = itemPendencia("descontosAAprovar", d as any);
      return [i.valor, i.href, d.total];
    };
    const LISTA = "/orcamentos?desconto=AGUARDANDO&periodo=todos";
    const [, , semNada] = await conta("dono");
    const a = await criar("vend", 12);
    // um só: abre o orçamento, com Aprovar e Recusar no rodapé; e entra no número
    expect(await conta("dono")).toEqual([1, `/orcamentos/${a.id}`, (semNada as number) + 1]);
    expect((await conta("vend"))[0]).toBe(0);
    const b = await criar("chefe", 20);
    expect(await conta("chefe")).toEqual([1, `/orcamentos/${a.id}`, expect.any(Number)]);
    expect((await conta("dono")).slice(0, 2)).toEqual([2, LISTA]);
    // o cancelado não espera ninguém; o decidido sai
    await prisma.orcamento.update({ where: { id: b.id }, data: { status: "CANCELADO" } });
    expect((await conta("dono"))[0]).toBe(1);
    logar("dono");
    expect((await decidir(a.id, { acao: "aprovar" })).status).toBe(200);
    expect((await conta("dono"))[0]).toBe(0);
  });
});
