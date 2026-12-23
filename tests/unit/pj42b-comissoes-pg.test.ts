/**
 * PJ4.2b — as 5 decisões do motor de comissões no PostgreSQL REAL, pelas rotas e pelo servidor. Cada número esperado
 * foi feito À MÃO (a conta está no comentário de cada cenário) e é comparado com o que as telas recebem: o extrato de
 * "Minhas comissões" (GET /api/perfil/comissoes), a folha do fechamento e o relatório do mês.
 * Uma empresa fictícia por decisão (os números de uma não se misturam com os da outra).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pj42b-comissoes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { comContaDaBaixa } from "../util/conta-da-baixa";
import { APROVACAO_MANUAL } from "@/lib/orcamentos/aprovado";

// Relógio fixo no meio do mês (dia 15, 15h UTC = 12h no Brasil) — o mês de HOJE NO BRASIL, que é o do banco (os carimbos
// `now()` do Postgres seguem o relógio real). Os cenários montam "o mês corrente" em UTC e datam as OS com "agora − 1 dia":
// no dia 1º (e nas 3 primeiras horas UTC dele, ainda o último dia do mês no Brasil) o mês do teste, o do sistema (horário
// do Brasil) e o do banco divergiam, e estes testes falhavam só nesses dias (falha de calendário, não do código).
// O relógio anda normalmente a partir daí (shouldAdvanceTime).
vi.hoisted(() => {
  const noBrasil = new Date(Date.now() - 3 * 3_600_000);
  vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(Date.UTC(noBrasil.getUTCFullYear(), noBrasil.getUTCMonth(), 15, 15)));
});

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pj42b_comissoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarEmail: vi.fn(async () => {}) }));
vi.mock("@/lib/push/eventos", async (o) => ({ ...(await o<object>()), agendarPush: vi.fn(), notificarRespostaOrcamento: vi.fn(), notificarOsCancelada: vi.fn() }));
vi.setConfig({ testTimeout: 120_000 });

const EMPRESAS = ["e1", "e2", "e3", "e4", "e5"];
/** Por empresa: a gestora (adm) e o vendedor (ven); na e3 um segundo vendedor; na e4 o técnico */
const USUARIOS: Record<string, { empresaId: string; nome: string }> = {
  ...Object.fromEntries(EMPRESAS.flatMap((e) => [[`adm${e}`, { empresaId: e, nome: `Gestora ${e}` }], [`ven${e}`, { empresaId: e, nome: `Vendedor ${e}` }]])),
  ven2e3: { empresaId: "e3", nome: "Segunda Vendedora e3" },
  tecE4: { empresaId: "e4", nome: "João Técnico" },
};
const logar = (id: string, permissoes: Permissoes = permissoesTotais(), role = "OPERADOR") => {
  const u = USUARIOS[id];
  sessao.atual = { user: { id, name: u.nome, email: `${id}@ficticio.test`, empresaId: u.empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  corpo = await comContaDaBaixa(rota, metodo, corpo, sessao.atual?.user?.empresaId, params); // pergunta 7: baixa sempre com conta
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = metodo === "GET" && mod.GET.length === 0 ? await mod.GET() : await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const agora = new Date();
const hoje = () => agora.toISOString().slice(0, 10);
const COMP = (n = 0) => { const t = agora.getUTCFullYear() * 12 + agora.getUTCMonth() + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
const r2 = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const DIA = 86_400_000;

describe.skipIf(!URL_PG)("PJ4.2b — as 5 decisões das comissões (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/comissoes/servidor");
  let exe: typeof import("@/lib/comissoes/executor-server");
  let fech: typeof import("@/lib/desempenho/fechamento-server");
  let med: typeof import("@/lib/faturamento/medicao-contrato-server");
  let n = 0;

  async function extrato(id: string) {
    logar(id, montarPermissoes({ orcamentos: ["visualizar"] }));
    const r = await chamar("perfil/comissoes", "GET");
    expect(r.status).toBe(200);
    return r.json as { totais: { prevista: number; liberada: number; paga: number }; vendas: any[] };
  }
  const daVenda = async (id: string, chave: string) => (await extrato(id)).vendas.find((v) => v.chave === chave || v.orcamentoId === chave);
  const config = (empresa: string, quando: string) => { logar(`adm${empresa}`); return chamar("comissoes", "PUT", {}, { quando, liquidaImpostos: false }); };
  async function novoOrcamento(empresaId: string, o: { vendedorId: string; v: number; iss?: number; status?: string }) {
    n++;
    const total = Math.round(o.v * (1 + (o.iss ?? 0) / 100) * 100) / 100;
    return prisma.orcamento.create({ data: {
      empresaId, codigo: `ORC-PJ42B-${n}`, nome: `Venda fictícia ${n}`, clienteId: `c${empresaId}`, criadoPorId: o.vendedorId, vendedorId: o.vendedorId,
      status: o.status ?? "RASCUNHO", tipo: "COMUM", tokenPublico: `tok-pj42b-${n}-${Math.random()}`, issAliquota: o.iss ?? 0,
      totalServicos: o.v, totalProdutos: 0, totalGeral: total, descontoServicos: 0, tipoDescontoServicos: "VALOR",
      servicos: { create: [{ descricao: "Instalação fictícia", quantidade: 1, valorUnitario: o.v, valorTotal: o.v, ordem: 0 }] },
    } });
  }
  const aprovar = (empresa: string, id: string) => { logar(`adm${empresa}`); return chamar("orcamentos/[id]/aprovacao-equipe", "POST", { id }, { nome: "Cliente Fictício", canal: "TELEFONE" }); };
  async function contaDaFatura(medicaoId: string) {
    return prisma.contaReceber.findFirst({ where: { medicaoId, status: { not: "CANCELADO" } } });
  }
  async function faturarOrcamento(empresa: string, id: string, corpo?: unknown) {
    logar(`adm${empresa}`);
    const r = await chamar("orcamentos/[id]/faturar", "POST", { id }, corpo);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const m = await prisma.medicao.findFirst({ where: { itens: { some: { orcamentoId: id } } }, orderBy: { criadoEm: "desc" } });
    return { medicaoId: m.id as string, conta: await contaDaFatura(m.id) };
  }
  const receber = (empresa: string, contaId: string, valor: number, data = hoje(), outra = {}) => { logar(`adm${empresa}`); return chamar("contas-receber/[id]/recebimentos", "POST", { id: contaId }, { valor, data, ...outra }); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const sql of ["2026-11-14_faturamento_travas_retencoes.sql", "2026-11-16_faturar_avulso.sql", "2026-11-08_faturamento_parcial.sql", "2027-02-11_comissoes.sql",
      "2027-02-14_comissoes_vencimento.sql", "2027-02-14_comissao_executor.sql", "2027-02-15_comissao_contrato.sql"]) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "--single-transaction", "-f", path.join(RAIZ, "prisma/sql", sql)], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/comissoes/servidor");
    exe = await import("@/lib/comissoes/executor-server");
    fech = await import("@/lib/desempenho/fechamento-server");
    med = await import("@/lib/faturamento/medicao-contrato-server");
    await Promise.all(["orcamentos/[id]", "orcamentos/[id]/aprovacao-equipe", "orcamentos/[id]/faturar", "orcamentos/[id]/gerar-os", "ordens/[id]/faturar", "contas-receber/[id]/recebimentos",
      "medicoes/[id]/acao", "comissoes", "comissoes/regras", "comissoes/regras/[id]", "comissoes/relatorio", "perfil/comissoes", "contratos"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: EMPRESAS.map((e, i) => ({ id: e, nome: `Clima Fictícia ${e}`, cnpj: `1122233300${String(i).padStart(2, "0")}81`, email: `${e}@ficticio.test` })) });
    // Parte 5a: este teste é da comissão sobre o faturado, não da conferência — as empresas faturam sem esperar a conferência
    // e faturam à mão (Opção A): a geração na aprovação (18d) fica desligada
    await prisma.configuracao.createMany({ data: EMPRESAS.map((empresaId) => ({ empresaId, faturarEsperaConferencia: false, ...APROVACAO_MANUAL })) });
    await prisma.usuario.createMany({ data: Object.entries(USUARIOS).map(([id, u]) => ({ id, empresaId: u.empresaId, nome: u.nome, email: `${id}@ficticio.test`, senha: "x" })) });
    await prisma.cliente.createMany({ data: EMPRESAS.map((e, i) => ({ id: `c${e}`, empresaId: e, nome: `Hospital Fictício ${e}`, cpfCnpj: `4572317400${String(i).padStart(2, "0")}10` })) });
    await prisma.tecnico.createMany({ data: [
      { id: "tE1", empresaId: "e1", nome: "Executor e1", cpf: "11", telefone: "1", email: "tE1@ficticio.test" },
      { id: "tJ4", empresaId: "e4", nome: "João Técnico", cpf: "44", telefone: "1", email: "tecE4@ficticio.test" },
    ] });
    // Regras: 5% de todos os serviços para o vendedor (e1, e2, e3); 10% do técnico (e4); 10% das mensalidades de Locação enquanto ativo (e5)
    for (const e of ["e1", "e2", "e3"]) {
      logar(`adm${e}`);
      const r = await chamar("comissoes/regras", "POST", {}, { quemTipo: "TODOS", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
    }
    logar("adme4");
    expect((await chamar("comissoes/regras", "POST", {}, { quemTipo: "TODOS", papel: "EXECUTOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 10, divisao: "IGUAL" })).status).toBe(201);
    logar("adme5");
    expect((await chamar("comissoes/regras", "POST", {}, { quemTipo: "TODOS", sobreTipo: "CONTRATOS", tipoContrato: "LOCACAO", base: "PERC_MENSALIDADE", valor: 10, meses: 0 })).status).toBe(201);
  }, 300_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── Decisão 1 ───────── */

  it("D1 — ISS no orçamento e fatura pela OS sem ISS: receber toda a fatura libera 100% (e1)", async () => {
    expect((await config("e1", "RECEBIMENTO")).status).toBe(200);
    // Venda: serviço de R$ 10.000 + ISS 2% = R$ 10.200 (o que o cliente aprova). Comissão: 10.200 × 5% = 510,00
    const o = await novoOrcamento("e1", { vendedorId: "vene1", v: 10000, iss: 2 });
    expect((await aprovar("e1", o.id)).status).toBe(200);
    const [c] = await prisma.comissao.findMany({ where: { orcamentoId: o.id } });
    expect(r2(c.valor)).toBe(510);
    // A OS gerada copia o serviço SEM o ISS (R$ 10.000) e é ela que fatura. Desde o #1391 (orçamento de ponta a ponta)
    // a fatura da OS sai pelo preço aprovado, com o ISS: R$ 10.200. A decisão segue: toda faturada, a base é o faturado
    logar("adme1");
    expect((await chamar("orcamentos/[id]/gerar-os", "POST", { id: o.id }, { execucao: { tecnicoId: "tE1" } })).status).toBeLessThan(300);
    const os = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: o.id }, include: { itensOrcamento: true } });
    expect(os.itensOrcamento.map((i: any) => r2(i.valorTotal))).toEqual([10000]);
    await prisma.osItemOrcamento.updateMany({ where: { ordemServicoId: os.id }, data: { executado: true } });
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CONCLUIDA", dataConclusao: agora } });
    const fat = await chamar("ordens/[id]/faturar", "POST", { id: os.id }, {});
    expect(fat.status, JSON.stringify(fat.json)).toBe(201);
    const m = await prisma.medicao.findFirst({ where: { itens: { some: { ordemServicoId: os.id } } } });
    const conta = await contaDaFatura(m.id);
    expect(r2(conta.valor)).toBe(10200);
    // Metade da fatura: 5.100 ÷ 10.200 (a base é o FATURADO: a venda está toda faturada) = 50% → 255,00 liberados
    expect((await receber("e1", conta.id, 5100)).status).toBe(201);
    expect(await daVenda("vene1", o.id)).toMatchObject({ liberada: 255, prevista: 255 });
    // Toda a fatura: 10.200 ÷ 10.200 = 100% → 510,00 (o resto nunca fica previsto para sempre). A segunda metade é igual à primeira: vai confirmada
    expect((await receber("e1", conta.id, 5100, hoje(), { confirmarRepetida: true })).status).toBe(201);
    expect(await daVenda("vene1", o.id)).toMatchObject({ liberada: 510, prevista: 0 });
    // O relatório por recebimento do mês mostra a comissão inteira
    logar("adme1");
    const rel = await chamar("comissoes/relatorio", "GET", {}, undefined, `?mes=${COMP(0)}&vista=RECEBIMENTO`);
    expect(rel.json.pessoas.find((p: any) => p.usuarioId === "vene1").vendas.find((v: any) => v.orcamentoId === o.id).valor).toBe(510);
  });

  it("D1 — enquanto NÃO está toda faturada, a base segue o total da venda (fatura parcial de 50%) (e1)", async () => {
    // Venda R$ 10.000 + ISS 2% = 10.200 → comissão 510. Fatura PARCIAL de 50% = R$ 5.100 (metade da fatura cheia)
    const o = await novoOrcamento("e1", { vendedorId: "vene1", v: 10000, iss: 2 });
    expect((await aprovar("e1", o.id)).status).toBe(200);
    const { conta } = await faturarOrcamento("e1", o.id, { parcial: { percentual: 50 } });
    expect(r2(conta.valor)).toBe(5100);
    // Recebida a parcial inteira: 5.100 ÷ 10.200 (o total da venda, como sempre) = 50% → 255 liberados, 255 previstos
    // (se a base fosse o faturado, 5.100 ÷ 5.100 liberaria tudo antes de faturar o resto)
    expect((await receber("e1", conta.id, 5100)).status).toBe(201);
    expect(await daVenda("vene1", o.id)).toMatchObject({ liberada: 255, prevista: 255 });
  });

  it("D1 — o dinheiro de dois meses num recálculo só: cada mês leva a sua parte sobre o total FATURADO (e1)", async () => {
    // Venda R$ 10.000 + ISS 2% = 10.200 → comissão 510; a OS fatura o preço aprovado (#1391), R$ 10.200: a base é 10.200
    const o = await novoOrcamento("e1", { vendedorId: "vene1", v: 10000, iss: 2 });
    expect((await aprovar("e1", o.id)).status).toBe(200);
    logar("adme1");
    expect((await chamar("orcamentos/[id]/gerar-os", "POST", { id: o.id }, { execucao: { tecnicoId: "tE1" } })).status).toBeLessThan(300);
    const os = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: o.id } });
    await prisma.osItemOrcamento.updateMany({ where: { ordemServicoId: os.id }, data: { executado: true } });
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CONCLUIDA", dataConclusao: agora } });
    expect((await chamar("ordens/[id]/faturar", "POST", { id: os.id }, {})).status).toBe(201);
    const m = await prisma.medicao.findFirst({ where: { itens: { some: { ordemServicoId: os.id } } } });
    const conta = await contaDaFatura(m.id);
    expect(r2(conta.valor)).toBe(10200);
    // 5.100 no dia 20 do mês passado e 5.100 hoje, pegos num recálculo só: 510 × 5.100/10.200 = 255 em cada mês
    await prisma.contaReceberRecebimento.createMany({ data: [
      { empresaId: "e1", contaReceberId: conta.id, valor: 5100, data: new Date(`${COMP(-1)}-20T00:00:00Z`) },
      { empresaId: "e1", contaReceberId: conta.id, valor: 5100, data: new Date(`${hoje()}T00:00:00Z`) },
    ] });
    await srv.sincronizarComissoes("e1", { orcamentoIds: [o.id] });
    const lanc = await prisma.comissaoLancamento.findMany({ where: { comissao: { orcamentoId: o.id } }, orderBy: { data: "asc" } });
    expect(lanc.map((l: any) => [l.data.toISOString().slice(0, 7), r2(l.valor)])).toEqual([[COMP(-1), 255], [COMP(0), 255]]);
  });

  /* ───────── Decisão 2 ───────── */

  it("D2 — cancelar, reativar e reaprovar com outro valor: a comissão antiga fica substituída; a nova sai com o valor do dia (e2)", async () => {
    expect((await config("e2", "APROVACAO")).status).toBe(200);
    // Venda de R$ 10.000 × 5% = 500, liberada na aprovação; o mês é fechado e os 500 ficam PAGOS
    const o = await novoOrcamento("e2", { vendedorId: "vene2", v: 10000 });
    expect((await aprovar("e2", o.id)).status).toBe(200);
    expect(await daVenda("vene2", o.id)).toMatchObject({ prevista: 0, liberada: 500, paga: 0 });
    await fech.fecharMes({ empresaId: "e2", usuarioId: "adme2", nome: "Gestora e2" }, { competencia: COMP(0), ciente: true }, agora);
    expect(await daVenda("vene2", o.id)).toMatchObject({ liberada: 0, paga: 500 });
    // Cancela (o estorno de sempre: −500, a descontar no próximo fechamento) e reativa para rascunho
    logar("adme2");
    expect((await chamar("orcamentos/[id]", "DELETE", { id: o.id })).status).toBe(200);
    expect((await chamar("orcamentos/[id]", "PATCH", { id: o.id }, { ativo: true })).json).toMatchObject({ ok: true, status: "RASCUNHO" });
    const antigas = await prisma.comissao.findMany({ where: { orcamentoId: o.id }, include: { lancamentos: true } });
    expect(antigas.map((c: any) => [c.papel, c.lancamentos.map((l: any) => r2(l.valor)).sort()])).toEqual([[srv.PAPEL_REATIVADA, [-500, 500]]]);
    // Editada para R$ 12.000 e aprovada de novo: 12.000 × 5% = 600 (a antiga não conta como "já gerada")
    await prisma.orcamentoServico.updateMany({ where: { orcamentoId: o.id }, data: { valorUnitario: 12000, valorTotal: 12000 } });
    await prisma.orcamento.update({ where: { id: o.id }, data: { totalServicos: 12000, totalGeral: 12000 } });
    expect((await aprovar("e2", o.id)).status).toBe(200);
    const nova = await prisma.comissao.findFirst({ where: { orcamentoId: o.id, papel: "VENDEDOR" } });
    expect(r2(nova.valor)).toBe(600);
    // A linha da venda: paga 500 (o que já foi pago) · liberada −500 + 600 = 100 · prevista 0; o item é só o novo
    const linha = await daVenda("vene2", o.id);
    expect(linha).toMatchObject({ prevista: 0, liberada: 100, paga: 500 });
    expect(linha.itens.map((i: any) => i.valor)).toEqual([600]);
    expect((await extrato("vene2")).totais).toEqual({ prevista: 0, liberada: 100, paga: 500 });
    // O próximo fechamento paga a diferença: −500 + 600 = 100 (no total, 600 pela venda de 12.000)
    const doMes = srv.comissoesDoMes(await srv.movimentosAbertos("e2", COMP(0)));
    expect(doMes.pessoas.map((p) => [p.usuarioId, p.valor])).toEqual([["vene2", 100]]);
    // O relatório por emissão/recebimento não conta a antiga (só a nova, de 600, aparece quando houver fatura)
    logar("adme2");
    const rel = await chamar("comissoes/relatorio", "GET", {}, undefined, `?mes=${COMP(0)}&vista=EMISSAO`);
    expect(rel.json.total).toBe(0); // sem fatura emitida ainda
  });

  it("D2 — dado antigo: venda POR RECEBIMENTO cancelada com dinheiro já recebido; reativar não estorna e não paga duas vezes (e2)", async () => {
    expect((await config("e2", "RECEBIMENTO")).status).toBe(200);
    // Venda de R$ 10.000 × 5% = 500; faturada (R$ 10.000) e recebidos 4.000 → 200 liberados
    const o = await novoOrcamento("e2", { vendedorId: "vene2", v: 10000 });
    expect((await aprovar("e2", o.id)).status).toBe(200);
    const { conta } = await faturarOrcamento("e2", o.id);
    expect((await receber("e2", conta.id, 4000)).status).toBe(201);
    expect(await daVenda("vene2", o.id)).toMatchObject({ liberada: 200, prevista: 300 });
    // Hoje a tela não cancela venda faturada; um dado de antes pode estar assim (cancelada com dinheiro): o dinheiro manda, os 200 ficam
    await prisma.orcamento.update({ where: { id: o.id }, data: { status: "CANCELADO" } });
    expect(await daVenda("vene2", o.id)).toMatchObject({ liberada: 200, prevista: 0 });
    logar("adme2");
    expect((await chamar("orcamentos/[id]", "PATCH", { id: o.id }, { ativo: true })).status).toBe(200);
    // A regra do dia passou a 6%: a nova aprovação gera 10.000 × 6% = 600
    const regra = await prisma.comissaoRegra.findFirst({ where: { empresaId: "e2" } });
    logar("adme2");
    expect((await chamar("comissoes/regras/[id]", "PATCH", { id: regra.id }, { quemTipo: "TODOS", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 6 })).status).toBe(200);
    expect((await aprovar("e2", o.id)).status).toBe(200);
    // A nova deve 600 × 4.000/10.000 = 240: os 200 da antiga PASSAM para ela (−200/+200, sem estornar da pessoa) e +40 novos
    expect(await daVenda("vene2", o.id)).toMatchObject({ liberada: 240, prevista: 360 });
    const movs = await prisma.comissaoLancamento.findMany({ where: { comissao: { orcamentoId: o.id } }, include: { comissao: { select: { papel: true } } }, orderBy: { criadoEm: "asc" } });
    expect(movs.map((l: any) => [l.comissao.papel, r2(l.valor)])).toEqual([["SUBSTITUIDA_REATIVACAO", 200], ["SUBSTITUIDA_REATIVACAO", -200], ["VENDEDOR", 200], ["VENDEDOR", 40]]);
    // Entra o resto (6.000): 600 liberados na nova; a antiga fica em zero (a pessoa recebe 600 pela venda, não 800)
    expect((await receber("e2", conta.id, 6000)).status).toBe(201);
    expect(await daVenda("vene2", o.id)).toMatchObject({ liberada: 600, prevista: 0 });
    const porPapel = async (papel: string) => r2((await prisma.comissaoLancamento.aggregate({ where: { comissao: { orcamentoId: o.id, papel } }, _sum: { valor: true } }))._sum.valor);
    expect([await porPapel("SUBSTITUIDA_REATIVACAO"), await porPapel("VENDEDOR")]).toEqual([0, 600]);
  });

  /* ───────── Decisão 3 ───────── */

  it("D3 — o mês em Brasília: aprovação às 23:30 de 31/10 fica em outubro; à 00:30 de 01/11, em novembro (e3)", async () => {
    expect((await config("e3", "APROVACAO")).status).toBe(200);
    // Duas vendas de R$ 1.000 × 5% = 50, liberadas na aprovação (o lançamento leva o instante da aprovação)
    const a = await novoOrcamento("e3", { vendedorId: "vene3", v: 1000, status: "APROVADO" });
    const b = await novoOrcamento("e3", { vendedorId: "vene3", v: 1000, status: "APROVADO" });
    await srv.gerarComissoesDoOrcamento("e3", a.id, new Date("2026-11-01T02:30:00Z")); // 31/10 23:30 em Brasília
    await srv.gerarComissoesDoOrcamento("e3", b.id, new Date("2026-11-01T03:30:00Z")); // 01/11 00:30 em Brasília
    const mov = async (id: string) => (await prisma.comissaoLancamento.findFirst({ where: { comissao: { orcamentoId: id } } })).data.toISOString();
    expect([await mov(a.id), await mov(b.id)]).toEqual(["2026-11-01T02:30:00.000Z", "2026-11-01T03:30:00.000Z"]);
    // A folha de outubro: só a de 31/10 → 50 (antes, em UTC, as duas caíam em novembro e outubro ficava 0)
    const out = await fech.previaDoFechamento("e3", "2026-10", agora);
    expect(out.folha.linhas.find((l) => l.usuarioId === "vene3")!.comissao).toBe(50);
    // A de novembro (ainda aberta, acumula o que ficou para trás): 50 + 50 = 100
    expect(srv.comissoesDoMes(await srv.movimentosAbertos("e3", "2026-11")).pessoas.find((p) => p.usuarioId === "vene3")!.valor).toBe(100);
  });

  it("D3 — recebimento é dia civil: o de 31/10 fica em outubro; o de 01/11 (meia-noite UTC), em novembro — folha e relatório (e3)", async () => {
    expect((await config("e3", "RECEBIMENTO")).status).toBe(200);
    // Venda de R$ 1.000 × 5% = 50; entram 500 em 31/10 e 500 em 01/11 → 25 em outubro, 25 em novembro
    const c = await novoOrcamento("e3", { vendedorId: "ven2e3", v: 1000 });
    expect((await aprovar("e3", c.id)).status).toBe(200);
    const { medicaoId, conta } = await faturarOrcamento("e3", c.id);
    expect((await receber("e3", conta.id, 500, "2026-10-31")).status).toBe(201);
    expect((await receber("e3", conta.id, 500, "2026-11-01")).status).toBe(201);
    expect(await daVenda("ven2e3", c.id)).toMatchObject({ liberada: 50, prevista: 0 });
    const lanc = await prisma.comissaoLancamento.findMany({ where: { comissao: { orcamentoId: c.id } }, orderBy: { data: "asc" } });
    expect(lanc.map((l: any) => [l.data.toISOString(), r2(l.valor)])).toEqual([["2026-10-31T00:00:00.000Z", 25], ["2026-11-01T00:00:00.000Z", 25]]);
    // Folha de outubro: 25 (o recebimento do dia 1º NÃO vai para outubro); novembro acumula 25 + 25 = 50
    const out = await fech.previaDoFechamento("e3", "2026-10", agora);
    expect(out.folha.linhas.find((l) => l.usuarioId === "ven2e3")!.comissao).toBe(25);
    expect(srv.comissoesDoMes(await srv.movimentosAbertos("e3", "2026-11")).pessoas.find((p) => p.usuarioId === "ven2e3")!.valor).toBe(50);
    // Relatório por recebimento: 25 em outubro, 25 em novembro
    logar("adme3");
    const rel = async (mes: string, vista: string) => (await chamar("comissoes/relatorio", "GET", {}, undefined, `?mes=${mes}&vista=${vista}`)).json.pessoas.find((p: any) => p.usuarioId === "ven2e3")?.valor ?? 0;
    expect([await rel("2026-10", "RECEBIMENTO"), await rel("2026-11", "RECEBIMENTO")]).toEqual([25, 25]);
    // Relatório por emissão: a fatura enviada às 23:30 de 31/10 em Brasília (01/11 02:30 UTC) é de outubro → 50 inteiros
    await prisma.medicao.update({ where: { id: medicaoId }, data: { dataEnvio: new Date("2026-11-01T02:30:00Z") } });
    expect([await rel("2026-10", "EMISSAO"), await rel("2026-11", "EMISSAO")]).toEqual([50, 0]);
  });

  /* ───────── Decisão 4 ───────── */

  it("D4 — equipamento vinculado à OS depois: a PREVISTA é refeita (a soma fica em 100% da linha); a liberada fica como está (e4)", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e4" }, data: { comissaoExecutorQuando: "CONCLUSAO_OS" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te4", empresaId: "e4", nome: "Split" } });
    await prisma.checklistTipoItem.create({ data: { id: "i4", empresaId: "e4", tipoEquipamentoId: "te4", texto: "Filtro", tipoResposta: "OK_ATENCAO_NA", ordem: 1, criadoEm: new Date("2026-01-01") } });
    await prisma.unidade.create({ data: { id: "u4", empresaId: "e4", clienteId: "ce4", nome: "Matriz" } });
    await prisma.equipamento.createMany({ data: ["q1", "q2", "q3", "q4", "q5", "q6"].map((id, i) => ({ id, empresaId: "e4", unidadeId: "u4", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: `Split ${i + 1}`, patrimonio: `PJ42B-${i}`, tipoEquipamentoId: "te4" })) });
    await prisma.tipoOs.create({ data: { id: "to4", empresaId: "e4", nome: "Preventiva" } });
    const novaOs = async (id: string, valor: number, status: string) => {
      await prisma.ordemServico.create({ data: {
        id, empresaId: "e4", numero: `OS-${id}`, clienteId: "ce4", criadoPorId: "adme4", descricao: "Preventiva fictícia", status, dataConclusao: status === "CONCLUIDA" ? new Date(agora.getTime() - DIA) : null,
        itensOrcamento: { create: [{ descricao: "Limpeza de split", quantidade: 1, valorUnitario: valor, valorTotal: valor, tipo: "SERVICO" }] },
      } });
      await prisma.atividadeOs.create({ data: { id: `at-${id}`, empresaId: "e4", ordemServicoId: id, titulo: "Limpeza", tipoOsId: "to4", tecnicoId: "tJ4", status: "CONCLUIDA", concluidaEm: new Date(agora.getTime() - DIA) } });
    };
    const vincular = (os: string, eq: string) => prisma.atividadeEquipamento.create({ data: { atividadeId: `at-${os}`, equipamentoId: eq, feito: false } });
    const fazer = async (os: string, eq: string) => {
      await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: `at-${os}`, equipamentoId: eq }, data: { feito: true, feitoEm: new Date(agora.getTime() - 2 * DIA) } });
      await prisma.checklistResposta.create({ data: { empresaId: "e4", atividadeId: `at-${os}`, equipamentoId: eq, itemId: "i4", textoItem: "Filtro", status: "OK" } });
    };
    const valores = async (os: string) => (await prisma.comissao.findMany({ where: { ordemServicoId: os }, orderBy: { equipamentoId: "asc" } })).map((c: any) => [c.equipamentoId, r2(c.valor)]);

    // OS A (em andamento: nada liberado), linha de R$ 3.000, q1 e q2 vinculados, q1 feito: 3.000 ÷ 2 × 10% = 150 PREVISTA
    await novaOs("osA", 3000, "EM_ANDAMENTO");
    await vincular("osA", "q1"); await vincular("osA", "q2"); await fazer("osA", "q1");
    await exe.sincronizarExecutor("e4", { osIds: ["osA"] }, agora);
    expect(await valores("osA")).toEqual([["q1", 150]]);
    expect(await daVenda("tecE4", "os:osA")).toMatchObject({ prevista: 150, liberada: 0 });
    // Vinculado o q3 depois: 3.000 ÷ 3 × 10% = 100 → a do q1 (só prevista) é REFEITA para 100
    await vincular("osA", "q3");
    await exe.sincronizarExecutor("e4", { osIds: ["osA"] }, agora);
    expect(await valores("osA")).toEqual([["q1", 100]]);
    // q2 e q3 feitos: 3 × 100 = 300 = 10% da linha de 3.000 (antes: 150 + 100 + 100 = 350, 116,7% da linha)
    await fazer("osA", "q2"); await fazer("osA", "q3");
    await exe.sincronizarExecutor("e4", { osIds: ["osA"] }, agora);
    expect(await valores("osA")).toEqual([["q1", 100], ["q2", 100], ["q3", 100]]);
    expect(await daVenda("tecE4", "os:osA")).toMatchObject({ prevista: 300, liberada: 0 });

    // OS B (concluída: liberada na conclusão), linha de R$ 2.000, q4 e q5 feitos: 2.000 ÷ 2 × 10% = 100 cada, LIBERADAS
    await novaOs("osB", 2000, "CONCLUIDA");
    await vincular("osB", "q4"); await vincular("osB", "q5"); await fazer("osB", "q4"); await fazer("osB", "q5");
    await exe.sincronizarExecutor("e4", { osIds: ["osB"] }, agora);
    expect(await daVenda("tecE4", "os:osB")).toMatchObject({ liberada: 200, prevista: 0 });
    // Vinculado o q6 depois (não atendido): as liberadas ficam como estão (100 cada), nada estorna
    await vincular("osB", "q6");
    await exe.sincronizarExecutor("e4", { osIds: ["osB"] }, agora);
    expect(await valores("osB")).toEqual([["q4", 100], ["q5", 100]]);
    expect(await daVenda("tecE4", "os:osB")).toMatchObject({ liberada: 200, prevista: 0 });
    expect(await prisma.comissaoLancamento.count({ where: { comissao: { ordemServicoId: "osB" }, tipo: "ESTORNO" } })).toBe(0);
  });

  it("D1 — técnico por recebimento: a fatura da OS sai menor que a OS (desconto) e receber tudo libera 100% (e4)", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e4" }, data: { comissaoExecutorQuando: "RECEBIMENTO" } });
    // OS de R$ 3.000, 1 equipamento feito: 3.000 × 10% = 300 para o João
    await prisma.equipamento.create({ data: { id: "q7", empresaId: "e4", unidadeId: "u4", tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", nome: "Split 7", patrimonio: "PJ42B-7", tipoEquipamentoId: "te4" } });
    await prisma.ordemServico.create({ data: {
      id: "osC", empresaId: "e4", numero: "OS-osC", clienteId: "ce4", criadoPorId: "adme4", descricao: "Preventiva fictícia", status: "CONCLUIDA", dataConclusao: new Date(agora.getTime() - DIA),
      itensOrcamento: { create: [{ descricao: "Limpeza de split", quantidade: 1, valorUnitario: 3000, valorTotal: 3000, tipo: "SERVICO" }] },
    } });
    await prisma.atividadeOs.create({ data: { id: "at-osC", empresaId: "e4", ordemServicoId: "osC", titulo: "Limpeza", tipoOsId: "to4", tecnicoId: "tJ4", status: "CONCLUIDA", concluidaEm: new Date(agora.getTime() - DIA) } });
    await prisma.atividadeEquipamento.create({ data: { atividadeId: "at-osC", equipamentoId: "q7", feito: true, feitoEm: new Date(agora.getTime() - 2 * DIA) } });
    await prisma.checklistResposta.create({ data: { empresaId: "e4", atividadeId: "at-osC", equipamentoId: "q7", itemId: "i4", textoItem: "Filtro", status: "OK" } });
    await exe.sincronizarExecutor("e4", { osIds: ["osC"] }, agora);
    expect(await daVenda("tecE4", "os:osC")).toMatchObject({ prevista: 300, liberada: 0 });
    // A fatura (cheia) da OS sai de R$ 2.700 (10% de desconto) e é recebida inteira: 2.700 ÷ 2.700 = 100% → 300
    // (com a base no total da OS: 2.700 ÷ 3.000 = 90% → 270, e 30 previstos para sempre)
    await prisma.medicao.create({ data: {
      id: "med-osC", empresaId: "e4", clienteId: "ce4", numero: "FAT-osC", tokenPublico: "tokm-osC", status: "BOLETO_GERADO", valorLiquido: 2700,
      itens: { create: [{ descricao: "Limpeza de split", valorUnitario: 2700, valorTotal: 2700, ordemServicoId: "osC" }] },
    } });
    const conta = await prisma.contaReceber.create({ data: { empresaId: "e4", clienteId: "ce4", numero: "CR-osC", descricao: "Fatura fictícia", valor: 2700, status: "A_RECEBER", medicaoId: "med-osC", dataVencimento: agora } });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e4", contaReceberId: conta.id, valor: 2700, data: new Date(`${hoje()}T00:00:00Z`) } });
    await exe.sincronizarExecutor("e4", { osIds: ["osC"] }, agora);
    expect(await daVenda("tecE4", "os:osC")).toMatchObject({ prevista: 0, liberada: 300 });
    await prisma.configuracao.update({ where: { empresaId: "e4" }, data: { comissaoExecutorQuando: "CONCLUSAO_OS" } });
  });

  /* ───────── Decisão 5 ───────── */

  it("D5 — desativar a regra 'enquanto ativo': a mensalidade cobrada depois não gera; as já criadas seguem (e5)", async () => {
    // Contrato de Locação, R$ 1.000/mês, 10% enquanto ativo: cada mensalidade cobrada = 1.000 × 10% = 100
    logar("vene5");
    const r = await chamar("contratos", "POST", {}, { clienteId: "ce5", numero: "CT-PJ42B-1", tipo: "LOCACAO", status: "ATIVO", valorMensal: 1000, dataInicio: hoje(), dataFim: new Date(agora.getTime() + 120 * DIA).toISOString().slice(0, 10), diaFaturamento: 10 });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const id = r.json.id as string;
    const mensal = () => prisma.comissao.findMany({ where: { contratoId: id, itemTipo: "MENSALIDADE" }, orderBy: { competencia: "asc" } });
    const antes = await mensal();
    const previsoes = await prisma.contaReceber.count({ where: { contratoId: id } });
    expect(antes.length).toBe(previsoes);
    expect(antes.every((c: any) => r2(c.valor) === 100)).toBe(true);
    // A vigência é estendida ANTES de desativar: uma mensalidade de R$ 1.200 cobrada → ganha a sua (1.200 × 10% = 120) na desativação
    const ultima = antes.at(-1).competencia as string;
    const prox = (c: string) => { const [a, m] = c.split("-").map(Number); return m === 12 ? { ano: a + 1, mes: 1 } : { ano: a, mes: m + 1 }; };
    const p1 = prox(ultima);
    await prisma.contaReceber.create({ data: { empresaId: "e5", clienteId: "ce5", contratoId: id, refAno: p1.ano, refMes: p1.mes, numero: `X1-${id}`, descricao: "Mensalidade fictícia", valor: 1200, status: "PREVISTO" } });
    const regra = await prisma.comissaoRegra.findFirst({ where: { empresaId: "e5" } });
    logar("adme5");
    const des = await chamar("comissoes/regras/[id]", "PATCH", { id: regra.id }, { quemTipo: "TODOS", sobreTipo: "CONTRATOS", tipoContrato: "LOCACAO", base: "PERC_MENSALIDADE", valor: 10, meses: 0, ativo: false });
    expect(des.status, JSON.stringify(des.json)).toBe(200);
    const comp1 = `${p1.ano}-${String(p1.mes).padStart(2, "0")}`;
    expect((await mensal()).map((c: any) => [c.competencia, r2(c.valor)]).at(-1)).toEqual([comp1, 120]);
    // Depois de desativar: mais uma mensalidade cobrada → NÃO gera comissão
    const p2 = prox(comp1);
    await prisma.contaReceber.create({ data: { empresaId: "e5", clienteId: "ce5", contratoId: id, refAno: p2.ano, refMes: p2.mes, numero: `X2-${id}`, descricao: "Mensalidade fictícia", valor: 1200, status: "PREVISTO" } });
    await srv.sincronizarComissoes("e5");
    const depois = await mensal();
    expect(depois.length).toBe(previsoes + 1);
    expect(depois.some((c: any) => c.competencia === `${p2.ano}-${String(p2.mes).padStart(2, "0")}`)).toBe(false);
    // As já criadas seguem: (N × 100) + 120 previstos; a 1ª mensalidade recebida (R$ 1.000) libera os seus 100
    const linha = await daVenda("vene5", `ct:${id}`);
    expect(linha).toMatchObject({ prevista: previsoes * 100 + 120, liberada: 0 });
    const c = await prisma.contrato.findUnique({ where: { id }, include: { cliente: true } });
    const [ano, mes] = COMP(0).split("-").map(Number);
    const g = await med.gerarMedicaoDeContratos({ empresaId: "e5", cliente: c.cliente, contratos: [c], ano, mes, porContrato: true });
    expect(g.status).toBe("criada");
    const medId = (g as any).medicao.id;
    logar("adme5");
    expect((await chamar("medicoes/[id]/acao", "POST", { id: medId }, { acao: "ENVIAR" })).status).toBe(200);
    expect((await chamar("medicoes/[id]/acao", "POST", { id: medId }, { acao: "APROVAR_MANUAL" })).status).toBe(200);
    const conta = await contaDaFatura(medId);
    expect((await receber("e5", conta.id, 1000)).status).toBe(201);
    expect(await daVenda("vene5", `ct:${id}`)).toMatchObject({ prevista: (previsoes - 1) * 100 + 120, liberada: 100 });
  });
});
