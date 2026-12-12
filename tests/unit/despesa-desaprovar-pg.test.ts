/**
 * DESAPROVAR UMA DESPESA DE CAMPO JÁ APROVADA estorna a conta gerada (decisão do dono do produto, 12/12, regra 3) —
 * rotas reais, Prisma real, PostgreSQL real (dados fictícios). O fluxo inteiro:
 *  (a) paga pela empresa no cartão: o aviso diz que a conta já está paga no cartão e sai da fatura; sem confirmar,
 *      nada muda; confirmando, o pagamento é estornado (com o motivo), a conta é cancelada (motivo e evento), a despesa
 *      volta para "A aprovar" sem conta e a trilha guarda o porquê; a despesa conta zero vezes no caixa; aprovar de
 *      novo cria outra conta;
 *  (b) reembolso no grupo, em aberto: sem aviso; a despesa sai da conta, que fica com a outra (valor e descrição) e
 *      perde só o comprovante dela;
 *  (c) grupo pago com uma despesa só: pede confirmação; estorna e cancela a conta;
 *  (d) grupo pago com duas: estorna o pagamento inteiro e a conta volta a ficar em aberto, só com a outra;
 *  (e) só a aprovada desaprova; motivo é obrigatório; dois cliques: o segundo não passa; o técnico não desaprova.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_teste" npx vitest run tests/unit/despesa-desaprovar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { MSG_CONFIRMAR_ESTORNO, MSG_CONFIRMAR_ESTORNO_EXCLUIR, MSG_MOTIVO_DESAPROVAR, MSG_MOTIVO_EXCLUIR, MSG_SO_APROVADA } from "@/lib/execucao/desfazer-despesa";

vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), noBrasil.getUTCDate(), 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_desp_desaprovar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({ ...(await orig<typeof import("@/lib/push/servidor")>()), usuariosComAparelho: vi.fn(async () => []), enviarPush: vi.fn(async () => ({ enviados: 0 })) }));

const comoEscritorio = () => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "uA@clima.test", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
const comoTecnico = () => {
  sessao.atual = { user: { id: "uT", name: "Técnico", email: "uT@clima.test", empresaId: "e1", role: "TECNICO", permissoes: permissoesTotais(), tecnicoId: "tA" } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const FOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const HOJE = chaveHojeBR();
const ONTEM = (() => { const d = new Date(`${HOJE}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); })();

describe.skipIf(!URL_PG)("desaprovar despesa de campo aprovada estorna a conta gerada (PostgreSQL real)", () => {
  let prisma: any;
  let seq = 0;
  const aprovar = (id: string, corpo: unknown = {}) => chamar("despesas-campo/[id]/aprovar", "POST", { id }, corpo);
  const impacto = (id: string) => chamar("despesas-campo/[id]/desaprovar", "GET", { id });
  const desaprovar = (id: string, corpo: unknown) => chamar("despesas-campo/[id]/desaprovar", "POST", { id }, corpo);
  const pagar = (contaId: string, valor: number) => chamar("contas-pagar/[id]/pagamentos", "POST", { id: contaId }, { valor, dataPagamento: HOJE, contaBancariaId: "cbBanco" });
  const nova = async (o: { tecnicoId?: string; valor?: number; categoria?: string; pagamento?: string; meio?: string | null }) => {
    const d = await prisma.despesaCampo.create({
      data: {
        empresaId: "e1", tecnicoId: o.tecnicoId ?? "tA", usuarioId: "uT", categoria: o.categoria ?? "COMBUSTIVEL", valor: o.valor ?? 100,
        data: diaCivilDeChave(ONTEM)!, pagamento: o.pagamento ?? "EMPRESA", pagamentoMeio: o.meio ?? null,
        clientId: `des-${++seq}`, ordemServicoId: "osA", atividadeId: "aA", criadoEm: new Date(), foto: { create: { conteudo: FOTO } },
      },
      select: { id: true },
    });
    return d.id as string;
  };
  const despesa = (id: string) => prisma.despesaCampo.findUnique({ where: { id }, select: { status: true, contaPagarId: true, reembolsoContaId: true, decididoPorId: true, decididoEm: true } });
  const conta = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: true, anexos: { select: { nome: true } }, eventos: true } });
  const trilha = (id: string) => prisma.despesaCampoHistorico.findMany({ where: { despesaId: id, acao: "DESAPROVADA" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["despesas-campo/[id]/aprovar", "despesas-campo/[id]/desaprovar", "despesas-campo/[id]/excluir", "contas-pagar/[id]/pagamentos"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "e@clima.test" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", reembolsoConfig: { centroCustoId: "cc1" } } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Técnico", email: "uT@clima.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "tA", empresaId: "e1", nome: "Ana Lima", cpf: "529.982.247-25", telefone: "31988880101", pixTipo: "CPF", pixChave: "52998224725" },
      { id: "tB", empresaId: "e1", nome: "Bruno Reis", cpf: "111.444.777-35", telefone: "31988880102", pixTipo: "EMAIL", pixChave: "bruno@clima.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital (fictício)", cpfCnpj: "11222333000181" } });
    await prisma.ordemServico.create({ data: { id: "osA", empresaId: "e1", numero: "OS-D1", clienteId: "c1", criadoPorId: "uA", descricao: "Preventiva" } });
    await prisma.atividadeOs.create({ data: { id: "aA", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva", tecnicoId: "tA", status: "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000) } });
    await prisma.categoriaFinanceira.create({ data: { id: "cfComb", empresaId: "e1", nome: "Combustível de campo", tipo: "DESPESA" } });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { despesasCampoCategorias: { COMBUSTIVEL: "cfComb" } } });
    await prisma.centroCusto.create({ data: { id: "cc1", empresaId: "e1", nome: "Campo" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cbBanco", empresaId: "e1", nome: "Inter PJ", tipo: "CORRENTE", padrao: true },
      { id: "cbCartao", empresaId: "e1", nome: "Visa final 1234", tipo: "CARTAO_CREDITO" },
    ] });
    await prisma.contaBancaria.update({ where: { id: "cbCartao" }, data: { contaPagamentoId: "cbBanco" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("(a) paga pela empresa no cartão: avisa, pede confirmação, estorna o pagamento, cancela a conta e volta para A aprovar", async () => {
    comoEscritorio();
    const id = await nova({ valor: 187.4, meio: "CARTAO" });
    const ap = await aprovar(id, { contaBancariaId: "cbCartao" });
    expect(ap.status, JSON.stringify(ap.json)).toBe(200);
    const contaId = ap.json.contaPagarId as string;

    const i = await impacto(id);
    expect(i.status).toBe(200);
    expect(i.json.impacto).toMatchObject({ pagamento: "EMPRESA", conta: { id: contaId, valorPago: 187.4, onde: "Visa final 1234", cartao: true } });
    expect(i.json.aviso).toContain("já está paga (R$ 187,40 no cartão Visa final 1234)");
    expect(i.json.aviso).toContain("sai da fatura do cartão");
    expect(i.json.efeito).toContain("é cancelada");

    // Sem confirmar o estorno: nada muda
    const sem = await desaprovar(id, { motivo: "Cupom de outra viagem" });
    expect(sem.status).toBe(409);
    expect(sem.json).toMatchObject({ erro: MSG_CONFIRMAR_ESTORNO, precisaConfirmar: true });
    expect(await despesa(id)).toMatchObject({ status: "APROVADA", contaPagarId: contaId });
    expect((await conta(contaId)).status).toBe("PAGO_TOTAL");

    const r = await desaprovar(id, { motivo: "Cupom de outra viagem", confirmarEstorno: true });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.contaCancelada).toBe(true);
    expect(await despesa(id)).toMatchObject({ status: "PENDENTE", contaPagarId: null, reembolsoContaId: null, decididoPorId: null, decididoEm: null });
    const c = await conta(contaId);
    expect(c).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Despesa de campo desaprovada: Cupom de outra viagem" });
    expect(c.pagamentos).toHaveLength(1);
    expect(c.pagamentos[0].estornadoEm).not.toBeNull();
    expect(c.pagamentos[0].motivoEstorno).toBe("Despesa de campo desaprovada: Cupom de outra viagem");
    expect(c.eventos.map((e: any) => e.tipo)).toContain("CANCELADA");
    const t = await trilha(id);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ usuarioId: "uA" });
    expect(t[0].detalhes).toBe(`Aprovação desfeita: Cupom de outra viagem. Conta a pagar nº ${c.numero} cancelada (pagamento de R$ 187,40 estornado).`);
    // Conta UMA vez: nenhum pagamento válido sobra no caixa
    expect(await prisma.pagamentoContaPagar.count({ where: { contaPagar: { empresaId: "e1" }, estornadoEm: null } })).toBe(0);

    // Aprovar de novo: outra conta já paga, ligada à despesa
    const de = await aprovar(id, { contaBancariaId: "cbCartao" });
    expect(de.status, JSON.stringify(de.json)).toBe(200);
    expect(de.json.contaPagarId).not.toBe(contaId);
    expect(await despesa(id)).toMatchObject({ status: "APROVADA", contaPagarId: de.json.contaPagarId });
  });

  let d1 = "", d2 = "", grupo = "";
  it("(b) reembolso no grupo, em aberto: sem aviso; sai da conta, que fica com a outra e perde só o comprovante dela", async () => {
    comoEscritorio();
    d1 = await nova({ pagamento: "PROPRIO", valor: 40 });
    d2 = await nova({ pagamento: "PROPRIO", valor: 60, categoria: "ALIMENTACAO" });
    const a1 = await aprovar(d1);
    const a2 = await aprovar(d2);
    expect(a1.status, JSON.stringify(a1.json)).toBe(200);
    expect(a2.json.contaPagarId).toBe(a1.json.contaPagarId);
    grupo = a1.json.contaPagarId;
    expect(Number((await conta(grupo)).valorTotal)).toBe(100);
    // Os comprovantes das duas na conta (como o B2 anexa)
    await prisma.contaPagarAnexo.createMany({ data: [d1, d2].map((d) => ({ empresaId: "e1", contaPagarId: grupo, nome: `comprovante-despesa-${d}.png`, tipo: "image/png", tamanho: 10, conteudo: FOTO, criadoPorId: "uA" })) });

    const i = await impacto(d1);
    expect(i.json.aviso).toBeNull();
    expect(i.json.impacto).toMatchObject({ pagamento: "PROPRIO", outras: { quantas: 1, valor: 60 } });
    expect(i.json.efeito).toContain("fica com a outra despesa (R$ 60,00)");

    const r = await desaprovar(d1, { motivo: "Lançada em dobro" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.contaCancelada).toBe(false);
    expect(await despesa(d1)).toMatchObject({ status: "PENDENTE", reembolsoContaId: null });
    const c = await conta(grupo);
    expect(c).toMatchObject({ status: "PENDENTE" });
    expect(Number(c.valorTotal)).toBe(60);
    expect(Number(c.saldoRestante)).toBe(60);
    expect(c.descricao).toContain("(1 despesa");
    expect(c.anexos.map((a: any) => a.nome)).toEqual([`comprovante-despesa-${d2}.png`]);
    expect((await trilha(d1))[0].detalhes).toBe(`Aprovação desfeita: Lançada em dobro. Saiu da conta a pagar nº ${c.numero} do reembolso.`);
  });

  it("(c) grupo pago com uma despesa só: pede confirmação, estorna e cancela a conta", async () => {
    comoEscritorio();
    const p = await pagar(grupo, 60);
    expect(p.status, JSON.stringify(p.json)).toBeLessThan(300);
    const i = await impacto(d2);
    expect(i.json.aviso).toContain("já está paga (R$ 60,00 em Inter PJ)");
    expect((await desaprovar(d2, { motivo: "Não era do serviço" })).status).toBe(409);
    const r = await desaprovar(d2, { motivo: "Não era do serviço", confirmarEstorno: true });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.contaCancelada).toBe(true);
    const c = await conta(grupo);
    expect(c).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Despesa de campo desaprovada: Não era do serviço" });
    expect(c.pagamentos.every((x: any) => x.estornadoEm)).toBe(true);
    expect(c.eventos.map((e: any) => e.tipo)).toContain("CANCELADA");
  });

  it("(d) grupo pago com duas: estorna o pagamento inteiro e a conta volta a ficar em aberto, só com a outra", async () => {
    comoEscritorio();
    const b1 = await nova({ tecnicoId: "tB", pagamento: "PROPRIO", valor: 25 });
    const b2 = await nova({ tecnicoId: "tB", pagamento: "PROPRIO", valor: 75 });
    const g = (await aprovar(b1)).json.contaPagarId as string;
    expect((await aprovar(b2)).json.contaPagarId).toBe(g);
    expect((await pagar(g, 100)).status).toBeLessThan(300);
    expect((await conta(g)).status).toBe("PAGO_TOTAL");

    const i = await impacto(b1);
    expect(i.json.aviso).toContain("O pagamento será estornado inteiro e a conta volta a ficar em aberto, só com as outras despesas");
    const r = await desaprovar(b1, { motivo: "Valor errado", confirmarEstorno: true });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const c = await conta(g);
    expect(c).toMatchObject({ status: "PENDENTE" });
    expect(Number(c.valorTotal)).toBe(75);
    expect(Number(c.valorPago)).toBe(0);
    expect(Number(c.saldoRestante)).toBe(75);
    expect(c.pagamentos[0].estornadoEm).not.toBeNull();
    expect(await despesa(b2)).toMatchObject({ status: "APROVADA", reembolsoContaId: g });
  });

  it("(e) só a aprovada desaprova; motivo obrigatório; dois cliques: o segundo não passa; o técnico não desaprova", async () => {
    comoEscritorio();
    const pend = await nova({ pagamento: "PROPRIO", valor: 10 });
    expect((await impacto(pend)).json.erro).toBe(MSG_SO_APROVADA);
    expect((await desaprovar(pend, { motivo: "Qualquer" })).status).toBe(409);

    const id = await nova({ pagamento: "PROPRIO", valor: 12 });
    expect((await aprovar(id)).status).toBe(200);
    const curto = await desaprovar(id, { motivo: "x" });
    expect(curto).toMatchObject({ status: 400, json: { erro: MSG_MOTIVO_DESAPROVAR } });

    comoTecnico();
    expect((await desaprovar(id, { motivo: "Pelo app" })).status).toBe(403);
    comoEscritorio();

    const [um, dois] = await Promise.all([desaprovar(id, { motivo: "Duplicada" }), desaprovar(id, { motivo: "Duplicada" })]);
    expect([um.status, dois.status].sort()).toEqual([200, 409]);
    expect(await trilha(id)).toHaveLength(1);
  });

  /* ───────── C2: o escritório exclui a despesa (aprovada: a conta gerada é desfeita) ───────── */
  const impactoExcluir = (id: string) => chamar("despesas-campo/[id]/excluir", "GET", { id });
  const excluir = (id: string, corpo: unknown) => chamar("despesas-campo/[id]/excluir", "POST", { id }, corpo);
  const excluidaNaTrilha = (id: string) => prisma.despesaCampoHistorico.findMany({ where: { despesaId: id, acao: "EXCLUIDA" } });

  it("(f) excluir a aprovada paga pela empresa: avisa, pede confirmação, estorna, cancela e a despesa sai (a trilha diz quem e o que era)", async () => {
    comoEscritorio();
    const id = await nova({ valor: 55.9, meio: "CARTAO", categoria: "PEDAGIO" });
    const ap = await aprovar(id, { contaBancariaId: "cbCartao" });
    expect(ap.status, JSON.stringify(ap.json)).toBe(200);
    const contaId = ap.json.contaPagarId as string;

    const i = await impactoExcluir(id);
    expect(i.json.efeito).toContain("é cancelada e a despesa é excluída (sai do custo da OS)");
    expect(i.json.aviso).toContain("já está paga (R$ 55,90 no cartão Visa final 1234)");
    const sem = await excluir(id, { motivo: "Lançada na OS errada" });
    expect(sem).toMatchObject({ status: 409, json: { erro: MSG_CONFIRMAR_ESTORNO_EXCLUIR, precisaConfirmar: true } });
    expect(await despesa(id)).not.toBeNull();
    expect((await excluir(id, { motivo: "x" })).json.erro).toBe(MSG_MOTIVO_EXCLUIR);

    const r = await excluir(id, { motivo: "Lançada na OS errada", confirmarEstorno: true });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await despesa(id)).toBeNull();
    const c = await conta(contaId);
    expect(c).toMatchObject({ status: "CANCELADO", motivoCancelamento: "Despesa de campo excluída: Lançada na OS errada" });
    expect(c.pagamentos[0].estornadoEm).not.toBeNull();
    const t = await excluidaNaTrilha(id);
    expect(t).toHaveLength(1);
    expect(t[0].detalhes).toBe(`Excluída pelo escritório: Lançada na OS errada. Era: Pedágio · R$ 55,90 · ${ONTEM.split("-").reverse().join("/")} · Cartão da empresa. Conta a pagar nº ${c.numero} cancelada (pagamento de R$ 55,90 estornado).`);
    // A lista "Excluídas": pelo escritório, com quem excluiu (sem o prefixo no texto)
    const { despesasExcluidas, contarExcluidas } = await import("@/lib/execucao/despesas");
    const ex = (await despesasExcluidas("e1")).find((x) => x.id === id)!;
    expect(ex).toMatchObject({ porEscritorio: true, quem: "Ana Escritório", colaborador: "Ana Lima" });
    expect(ex.detalhes.startsWith("Lançada na OS errada. Era: Pedágio")).toBe(true);
    expect(await contarExcluidas("e1")).toBeGreaterThanOrEqual(1);
  });

  it("(g) excluir o reembolso do grupo: a conta fica com a outra e perde só o comprovante desta", async () => {
    comoEscritorio();
    // A Ana não tem grupo aberto (o do (c) foi cancelado; a do (e) foi desaprovada); o do Bruno ainda tem a do (d)
    const g1 = await nova({ pagamento: "PROPRIO", valor: 30 });
    const g2 = await nova({ pagamento: "PROPRIO", valor: 45 });
    const grupoB = (await aprovar(g1)).json.contaPagarId as string;
    expect((await aprovar(g2)).json.contaPagarId).toBe(grupoB);
    // Os comprovantes das duas na conta: só os que a aprovação ainda não anexou (o B2 anexa sozinho)
    const jaAnexados = new Set((await prisma.contaPagarAnexo.findMany({ where: { contaPagarId: grupoB }, select: { nome: true } })).map((a: { nome: string }) => a.nome));
    const faltam = [g1, g2].map((d) => `comprovante-despesa-${d}.png`).filter((nome) => !jaAnexados.has(nome));
    if (faltam.length) await prisma.contaPagarAnexo.createMany({ data: faltam.map((nome) => ({ empresaId: "e1", contaPagarId: grupoB, nome, tipo: "image/png", tamanho: 10, conteudo: FOTO, criadoPorId: "uA" })) });
    const i = await impactoExcluir(g1);
    expect(i.json.aviso).toBeNull();
    expect(i.json.efeito).toContain("fica com a outra despesa (R$ 45,00), e é excluída");
    const r = await excluir(g1, { motivo: "Duplicada no app" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.contaCancelada).toBe(false);
    expect(await despesa(g1)).toBeNull();
    const c = await conta(grupoB);
    expect(Number(c.valorTotal)).toBe(45);
    expect(c.anexos.map((a: any) => a.nome)).toEqual([`comprovante-despesa-${g2}.png`]);
  });

  it("(h) excluir a pendente ou a recusada: sem conta, só sai; dois cliques: o segundo não acha; o técnico não exclui por aqui", async () => {
    comoEscritorio();
    const p = await nova({ pagamento: "PROPRIO", valor: 9 });
    const i = await impactoExcluir(p);
    expect(i.json).toMatchObject({ aviso: null, efeito: "A despesa é excluída (sai do custo da OS). Ela não tem conta a pagar ligada." });
    comoTecnico();
    expect((await excluir(p, { motivo: "Pelo app" })).status).toBe(403);
    comoEscritorio();
    const [um, dois] = await Promise.all([excluir(p, { motivo: "Teste da OS" }), excluir(p, { motivo: "Teste da OS" })]);
    // O segundo: 409 (leu antes, a trava não acha) ou 404 (leu depois)
    const [a, b] = [um.status, dois.status].sort();
    expect(a).toBe(200);
    expect([404, 409]).toContain(b);
    expect(await despesa(p)).toBeNull();
    expect(await excluidaNaTrilha(p)).toHaveLength(1);
    expect((await excluidaNaTrilha(p))[0].detalhes).toBe(`Excluída pelo escritório: Teste da OS. Era: Combustível · R$ 9,00 · ${ONTEM.split("-").reverse().join("/")} · Do meu bolso.`);

    const rec = await nova({ pagamento: "PROPRIO", valor: 11 });
    await prisma.despesaCampo.update({ where: { id: rec }, data: { status: "RECUSADA", motivoRecusa: "Sem cupom" } });
    expect((await excluir(rec, { motivo: "Limpeza" })).status).toBe(200);
    expect(await despesa(rec)).toBeNull();
  });
});
