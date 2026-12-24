/**
 * CRIAR VENDA E EDITAR A VENDA APROVADA (23/12), rotas reais e PostgreSQL real:
 *  - sem nota nem recebimento, editar refaz a cobrança (valor, vencimentos, forma de cada parcela) sem duplicar conta;
 *  - "Criar venda" do orçamento aprovado grava a data da venda e refaz a cobrança com a classificação;
 *  - OS que não começou recebe os itens novos; começada, os itens ficam travados e o resto muda;
 *  - com nota, recebimento, aprovação pelo link ou versão velha: recusa e nada muda;
 *  - a lista filtra e ordena pela data; o lote de NFS-e diz o motivo do que não emite;
 *  - o SQL de produção roda duas vezes e preenche a data dos antigos.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/venda-editar-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_venda_editar_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", async (o) => ({ ...(await o<typeof import("@/lib/email")>()), enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

const logar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const BASE = {
  nome: "Venda de filtros", clienteId: "c1", tipo: "COMUM", ordensServicoIds: [], produtos: [], issAliquota: 0,
  servicos: [{ servicoId: "s1", descricao: "Instalação", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, unidade: "UN" }],
};
const criar = (d: object = {}) => chamar("orcamentos", "POST", {}, { ...BASE, ...d });
const aprovar = (id: string) => chamar("orcamentos/[id]/aprovacao-equipe", "POST", { id }, { nome: "Hospital", canal: "OUTRO" });
const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Editar a venda aprovada (PostgreSQL real)", () => {
  let prisma: any;
  const orc = (id: string) => prisma.orcamento.findUniqueOrThrow({ where: { id } });
  const contas = (orcamentoId: string) => prisma.contaReceber.findMany({
    where: { excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] }, OR: [{ medicao: { itens: { some: { orcamentoId } } } }, { orcamentoId }, { lancamento: { medicao: { itens: { some: { orcamentoId } } } } }] },
    orderBy: { dataVencimento: "asc" },
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (let i = 0; i < 2; i++) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-07-07_venda_data_natureza.sql")], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 0, faturarEsperaConferencia: false } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uV", empresaId: "e1", nome: "Vera", email: "v@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Instalação", codigo: "INST01" } });
    for (const e of ["e1", "e2"]) {
      await prisma.categoriaFinanceira.create({ data: { id: `cat-${e}`, empresaId: e, nome: "Vendas", tipo: "RECEITA" } });
      await prisma.centroCusto.create({ data: { id: `cc-${e}`, empresaId: e, nome: "Loja" } });
      await prisma.contaBancaria.create({ data: { id: `cb-${e}`, empresaId: e, nome: "Banco" } });
    }
    logar();
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const CLASSIFICACAO = { categoriaId: "cat-e1", centroCustoId: "cc-e1", contaBancariaId: "cb-e1" };
  const PLANO = [{ vencimento: "2027-01-05", valor: 400, forma: "PIX" }, { vencimento: "2027-02-05", valor: 600 }];
  const VENDA = { dataVenda: "2026-12-20", ...CLASSIFICACAO, formaPagamento: "Boleto", parcelasPlano: PLANO };
  const dobro = [{ ...BASE.servicos[0], quantidade: 2, valorTotal: 2000 }];
  const editar = (id: string, d: object) => chamar("orcamentos/[id]", "PUT", { id }, { ...BASE, ...VENDA, ...d });
  const vendaAprovada = async (d: object = {}) => { const r = await criar({ ...VENDA, ...d }); expect(r.status).toBe(201); expect((await aprovar(r.json.id)).status).toBe(200); return r.json.id as string; };
  const osDe = async (id: string) => {
    const os = await prisma.ordemServico.findFirst({ where: { orcamentoOrigemId: id, status: { not: "CANCELADA" } } });
    expect(os, "a aprovação gera a OS").toBeTruthy();
    return { ...os, itens: await prisma.osItemOrcamento.findMany({ where: { ordemServicoId: os.id } }) };
  };

  it("orçamento já enviado: editar com `reabrir` grava e volta a Rascunho; sem ele, ou aprovado no meio, recusa", async () => {
    logar();
    const id = (await criar()).json.id;
    await prisma.orcamento.update({ where: { id }, data: { status: "ENVIADO", enviadoEm: new Date(), visualizadoEm: new Date(), visualizacoes: 2 } });
    const put = (d: object) => chamar("orcamentos/[id]", "PUT", { id }, { ...BASE, ...d });
    expect((await put({ nome: "Outro nome" })).status).toBe(400);
    expect((await orc(id)).status).toBe("ENVIADO");
    expect((await put({ nome: "Outro nome", reabrir: true })).status).toBe(200);
    expect(await orc(id)).toMatchObject({ nome: "Outro nome", status: "RASCUNHO", enviadoEm: null, visualizadoEm: null, visualizacoes: 0 });
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: id, tipo: "STATUS", detalhe: { endsWith: "Rascunho" } } })).toBe(1);
    // `reabrir` não abre o cancelado
    await prisma.orcamento.update({ where: { id }, data: { status: "CANCELADO" } });
    expect((await put({ nome: "De novo", reabrir: true })).status).toBe(400);
  });

  it("a forma de cada parcela chega à conta; sem forma, vale a da venda", async () => {
    const id = await vendaAprovada();
    expect((await contas(id)).map((c: any) => [Number(c.valor), c.formaPagamento])).toEqual([[400, "PIX"], [600, "BOLETO"]]);
  });

  it("editar valor e vencimentos: a cobrança é refeita, sem conta nem comissão em dobro", async () => {
    const id = await vendaAprovada();
    const r = await editar(id, { servicos: dobro, parcelasPlano: [{ vencimento: "2027-03-10", valor: 500, forma: "DINHEIRO" }, { vencimento: "2027-04-10", valor: 1500 }], centroCustoId: null });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.vendaEditada.fatura).not.toBeNull();
    const cs = await contas(id);
    expect(cs.map((c: any) => [dia(c.dataVencimento), Number(c.valor), c.formaPagamento, c.centroCustoId])).toEqual([["2027-03-10", 500, "DINHEIRO", null], ["2027-04-10", 1500, "BOLETO", null]]);
    expect((await prisma.medicao.findMany({ where: { itens: { some: { orcamentoId: id } }, status: { not: "CANCELADA" } } })).length).toBe(1);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: id, tipo: "VENDA_EDITADA" } })).toBe(1);
    expect((await osDe(id)).itens.map((i: any) => [Number(i.quantidade), Number(i.valorTotal)])).toEqual([[2, 2000]]);
    const e = await orc(id);
    expect([e.status, Number(e.totalGeral)]).toEqual(["APROVADO", 2000]);
  });

  it("mês fechado: a cobrança não é refeita, a venda não muda e a tela diz o mês", async () => {
    const id = await vendaAprovada();
    const antes = (await contas(id)).map((c: any) => [c.id, Number(c.valor)]);
    const ato = await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-12", acao: "FECHAR", usuarioId: "uA", usuarioNome: "Ana" } });
    try {
      const r = await editar(id, { servicos: dobro, parcelasPlano: null });
      expect([r.status, r.json.error ?? r.json.erro]).toEqual([409, expect.stringMatching(/dezembro.*fechado/i)]);
      expect((await contas(id)).map((c: any) => [c.id, Number(c.valor)])).toEqual(antes);
      expect(Number((await orc(id)).totalGeral)).toBe(1000);
      expect((await editar(id, { descricao: "Entrega na portaria" })).status).toBe(200);
    } finally { await prisma.financeiroFechamento.delete({ where: { id: ato.id } }); }
  });

  it("salvar sem mudar a cobrança (só a descrição) não refaz a fatura", async () => {
    const id = await vendaAprovada();
    const antes = (await contas(id)).map((c: any) => c.id);
    const r = await editar(id, { descricao: "Entrega na portaria" });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await contas(id)).map((c: any) => c.id)).toEqual(antes);
    expect((await orc(id)).descricao).toBe("Entrega na portaria");
  });

  it("Criar venda do orçamento aprovado: ganha a data, a classificação e a cobrança nova", async () => {
    const o = (await criar()).json.id; await aprovar(o);
    const r = await editar(o, {});
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await orc(o)).toMatchObject({ ...CLASSIFICACAO, status: "APROVADO" });
    expect(dia((await orc(o)).dataVenda)).toBe("2026-12-20");
    expect((await contas(o)).map((c: any) => [dia(c.dataVencimento), Number(c.valor), c.categoriaId])).toEqual([["2027-01-05", 400, "cat-e1"], ["2027-02-05", 600, "cat-e1"]]);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: o, tipo: "VENDA_CRIADA" } })).toBe(1);
  });

  it("a observação da linha vai para a OS; a OS de antes, só com o nome, não conta como alterada nela", async () => {
    const comObs = (l: object[]) => l.map((x) => ({ ...x, observacao: "Térreo · Loja 1" }));
    const id = await vendaAprovada({ servicos: comObs(BASE.servicos) });
    const os = await osDe(id);
    const nome = BASE.servicos[0].descricao;
    expect(os.itens[0].descricao).toBe(`${nome} — Térreo · Loja 1`);
    await prisma.osItemOrcamento.updateMany({ where: { ordemServicoId: os.id }, data: { descricao: nome } });
    const r = await editar(id, { servicos: comObs(dobro), parcelasPlano: null });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect((await osDe(id)).itens.map((i: any) => [i.descricao, Number(i.quantidade)])).toEqual([[`${nome} — Térreo · Loja 1`, 2]]);
  });

  it("OS começada: os itens não mudam, os vencimentos sim", async () => {
    const id = await vendaAprovada();
    const os = await osDe(id);
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "EM_ANDAMENTO" } });
    const r = await editar(id, { servicos: dobro, parcelasPlano: null });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(Number((await orc(id)).totalGeral)).toBe(1000);
    expect((await editar(id, { parcelasPlano: [{ vencimento: "2027-05-05", valor: 1000 }] })).status).toBe(200);
    expect((await contas(id)).map((c: any) => dia(c.dataVencimento))).toEqual(["2027-05-05"]);
  });

  it("recusas: nota viva, recebimento, link, versão velha, orçamento aprovado sem data e falta de permissão", async () => {
    const recusa = async (id: string, trecho: RegExp, d: object = {}) => {
      const antes = await contas(id);
      const r = await editar(id, { servicos: dobro, parcelasPlano: null, ...d });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
      expect(r.json.erro).toMatch(trecho);
      expect((await contas(id)).map((c: any) => c.id)).toEqual(antes.map((c: any) => c.id));
      expect(Number((await orc(id)).totalGeral)).toBe(1000);
    };
    const nota = await vendaAprovada();
    const medicaoId = (await prisma.medicaoItem.findFirstOrThrow({ where: { orcamentoId: nota } })).medicaoId;
    const nf = await prisma.notaFiscal.create({ data: { empresaId: "e1", clienteId: "c1", origem: "AVULSA", ambiente: "PRODUCAO", grupo: "x", valorServicos: 1000, discriminacao: "x", tomadorCpfCnpj: "11222333000181", tomadorNome: "Hospital", medicaoId, status: "CONCLUIDO", numero: "259" } });
    await recusa(nota, /259/);
    await prisma.notaFiscal.update({ where: { id: nf.id }, data: { status: "CANCELADO" } });
    expect((await editar(nota, { servicos: dobro, parcelasPlano: null })).status).toBe(200);

    const paga = await vendaAprovada();
    await prisma.contaReceber.update({ where: { id: (await contas(paga))[0].id }, data: { status: "RECEBIDO", valorRecebido: 400, dataRecebimento: new Date() } });
    await recusa(paga, /Recebimento|paga/i);

    const link = await vendaAprovada();
    await prisma.orcamento.update({ where: { id: link }, data: { aprovadoIp: "10.0.0.1" } });
    await recusa(link, /link/);

    const velha = await vendaAprovada();
    // Outra pessoa editou enquanto isso: diz quem e pergunta; confirmando, grava
    await recusa(velha, /^Alterado por /, { versao: "2020-01-01T00:00:00.000Z" });
    const pergunta = await editar(velha, { servicos: dobro, parcelasPlano: null, versao: "2020-01-01T00:00:00.000Z" });
    expect([pergunta.status, pergunta.json.mudou]).toEqual([409, true]);
    expect((await editar(velha, { servicos: dobro, parcelasPlano: null, versao: "2020-01-01T00:00:00.000Z", gravarPorCima: true })).status).toBe(200);
    const semData = (await criar()).json.id; await aprovar(semData);
    expect((await chamar("orcamentos/[id]", "PUT", { id: semData }, BASE)).status).toBeGreaterThanOrEqual(400);
    const p = permissoesTotais() as any; p.orcamentos.aprovar = false; logar(p);
    expect((await editar(velha, {})).status).toBe(403);
    logar();
    sessao.atual.user.empresaId = "e2";
    expect((await editar(velha, {})).status).toBeGreaterThanOrEqual(400);
    logar();
    expect(Number((await orc(velha)).totalGeral)).toBe(2000); // o valor da edição confirmada
  });

  it("o histórico diz quem mudou cada campo, com o antes e o depois; salvar sem mudar não grava", async () => {
    const { mudancasDoEvento } = await import("@/lib/orcamentos/historico-campos");
    const historico = async (id: string) => (await prisma.orcamentoEvento.findMany({ where: { orcamentoId: id, tipo: "CAMPOS" }, orderBy: { criadoEm: "asc" } }))
      .map((e: any) => ({ quem: e.usuarioId, empresa: e.empresaId, m: mudancasDoEvento(e.tipo, e.detalhe).map((x) => [x.campo, x.antes, x.depois].map((v) => v.replace(/\u00a0/g, " "))) }));
    // O rascunho, no formulário
    const base = { validadeEm: "2026-12-30", dataOrcamento: "2026-12-20" };
    const id = (await criar(base)).json.id;
    const salvar = (d: object) => chamar("orcamentos/[id]", "PUT", { id }, { ...BASE, ...base, ...d });
    expect((await salvar({})).status).toBe(200);
    expect(await historico(id)).toEqual([]);
    expect((await salvar({ validadeEm: "2027-01-15", descricao: "Troca dos filtros", servicos: dobro })).status).toBe(200);
    expect(await historico(id)).toEqual([{ quem: "uA", empresa: "e1", m: [
      ["Validade", "30/12/2026", "15/01/2027"], ["Descrição", "", "Troca dos filtros"], ["Serviço: Instalação", "1 × R$ 1.000,00", "2 × R$ 1.000,00"],
    ] }]);
    // A venda já aprovada
    const v = await vendaAprovada();
    expect((await editar(v, { centroCustoId: null })).status).toBe(200);
    expect((await historico(v)).map((h: any) => h.m)).toEqual([[["Centro de custo", "Loja", ""]]]);
  });

  it("a lista filtra e ordena pela data; com ela vazia (registro antigo) vale a da criação, e só o arquivo à parte preenche", async () => {
    const a = (await criar({ dataOrcamento: "2025-03-02" })).json.id, b = (await criar({ dataVenda: "2025-03-20", parcelasPlano: null })).json.id;
    const x = (await criar()).json.id, y = (await criar()).json.id;
    const { whereListaOrcamentos } = await import("@/lib/listas/filtros");
    const { lerPeriodo } = await import("@/lib/periodo");
    const { ORDEM_ORCAMENTOS, ORDEM_PADRAO_ORCAMENTOS } = await import("@/lib/listas/ordenacao");
    const lista = async (de: string, ate: string, orderBy: any = ORDEM_PADRAO_ORCAMENTOS) => {
      const sp = { de, ate, periodo: "intervalo" };
      return (await prisma.orcamento.findMany({ where: whereListaOrcamentos("e1", sp as any, lerPeriodo(sp)), orderBy })).map((o: any) => o.id);
    };
    expect(await lista("2025-03-01", "2025-03-31")).toEqual([b, a]);
    // 22h30 do dia 30/04 em Brasília e 10h de 15/04
    await prisma.$executeRawUnsafe(`UPDATE orcamentos SET data_orcamento = NULL, criado_em = '2024-05-01 01:30:00' WHERE id = '${x}'`);
    await prisma.$executeRawUnsafe(`UPDATE orcamentos SET data_orcamento = NULL, criado_em = '2024-04-15 13:00:00' WHERE id = '${y}'`);
    expect(await lista("2024-04-01", "2024-04-30")).toEqual([x, y]);
    expect(await lista("2024-05-01", "2024-05-31")).toEqual([]);
    expect(await lista("2024-04-01", "2025-03-31")).toEqual([b, a, x, y]);
    expect(await lista("2024-04-01", "2025-03-31", ORDEM_ORCAMENTOS.data("asc"))).toEqual([y, x, a, b]);
    // Editar o antigo abre com a data da criação, não com a de hoje
    const { vendaInicial } = await import("@/lib/orcamentos/venda-server");
    expect(vendaInicial(await orc(x)).dataOrcamento).toBe("2024-04-30");
    // O SQL que cria a coluna não toca em dado; o de preencher grava a mesma data que a tela já mostrava
    const rodar = (f: string) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql", f)], { env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe" });
    rodar("2027-07-07_venda_data_natureza.sql");
    expect((await orc(x)).dataOrcamento).toBeNull();
    const antes = (await orc(x)).atualizadoEm.getTime();
    for (let i = 0; i < 2; i++) rodar("2027-07-07_venda_data_natureza_preencher.sql");
    expect(dia((await orc(x)).dataOrcamento)).toBe("2024-04-30");
    expect((await orc(x)).atualizadoEm.getTime()).toBe(antes);
    expect(dia((await orc(a)).dataOrcamento)).toBe("2025-03-02");
    expect(await lista("2024-04-01", "2025-03-31")).toEqual([b, a, x, y]);
  });

  it("enviar a venda aprovada registra o envio e não muda a situação; o orçamento aprovado continua recusado", async () => {
    const id = await vendaAprovada();
    expect((await chamar("orcamentos/[id]/enviar", "POST", { id }, { canal: "LINK" })).status).toBe(200);
    expect((await orc(id)).status).toBe("APROVADO");
    const o = (await criar()).json.id; await aprovar(o);
    expect((await chamar("orcamentos/[id]/enviar", "POST", { id: o }, { canal: "LINK" })).status).toBe(400);
  });

  it("cancelar: a janela recebe tudo que impede de uma vez, na ordem de desfazer, e só libera com a lista vazia", async () => {
    const id = await vendaAprovada();
    const impacto = async () => (await chamar("orcamentos/[id]/impacto", "GET", { id })).json;
    const textos = (i: any) => i.obstaculos.map((o: any) => o.texto.replace(/[\d/-]+$/, "#"));
    const c = (await contas(id))[0];
    const os = await osDe(id);
    await prisma.contaReceber.update({ where: { id: c.id }, data: { valorRecebido: 100, boletoStatus: "EMITIDO" } });
    const tudo = await impacto();
    expect(tudo.bloqueio).toBeTruthy();
    expect(textos(tudo)).toEqual([expect.stringMatching(/^Recebimento na conta/), expect.stringMatching(/^Boleto emitido na conta/), expect.stringMatching(/^Fatura .* em aberto$/), expect.stringMatching(/^OS.*vinculada$/)]);
    expect(tudo.obstaculos.every((o: any) => o.href.startsWith("/") && o.acao)).toBe(true);
    expect((await chamar("orcamentos/[id]", "DELETE", { id }, {})).status).toBe(409);
    // Desfeito tudo, nada na lista e o cancelar passa
    await prisma.contaReceber.update({ where: { id: c.id }, data: { valorRecebido: 0, boletoStatus: "CANCELADO" } });
    await prisma.contaReceber.updateMany({ where: { id: { in: (await contas(id)).map((x: any) => x.id) } }, data: { status: "CANCELADO" } });
    await prisma.medicao.updateMany({ where: { itens: { some: { orcamentoId: id } } }, data: { status: "CANCELADA" } });
    await prisma.ordemServico.update({ where: { id: os.id }, data: { status: "CANCELADA" } });
    expect(await impacto()).toMatchObject({ bloqueio: null, obstaculos: [] });
    expect((await chamar("orcamentos/[id]", "DELETE", { id }, {})).status).toBe(200);
  });

  it("cancelar com contrato ou obra: o contrato mostra o motivo, sem lista que não libera; a obra entra na lista", async () => {
    const id = await vendaAprovada();
    const impacto = async () => (await chamar("orcamentos/[id]/impacto", "GET", { id })).json;
    const cli = (await prisma.orcamento.findUniqueOrThrow({ where: { id } })).clienteId!;
    const obra = await prisma.projeto.create({ data: { empresaId: "e1", numero: "OBR-77", titulo: "Obra", clienteId: cli, orcamentoId: id } as any });
    await prisma.contaReceber.create({ data: { empresaId: "e1", numero: "CR-OBR-77", clienteId: cli, projetoId: obra.id, descricao: "Parcela da obra", valor: 100, dataVencimento: new Date("2026-12-30T12:00:00Z") } as any });
    expect((await impacto()).obstaculos).toContainEqual({ texto: "Obra OBR-77 cobra este orçamento", acao: "Abrir a obra", href: `/projetos/${obra.id}?aba=financeiro`, modulo: "projetos" });
    await prisma.contrato.create({ data: { empresaId: "e1", numero: "CT-77", tipo: "MANUTENCAO_PREVENTIVA", clienteId: cli, origemOrcamentoId: id, dataInicio: new Date("2026-12-01T12:00:00Z") } as any });
    const com = await impacto();
    expect(com.bloqueio).toContain("CT-77");
    expect(com.obstaculos).toEqual([]);
  });

  it("Gerar notas fiscais de serviço em lote: cada linha que não emite diz o motivo", async () => {
    const { emitirNfseDoOrcamento } = await import("@/lib/nfse/emitir-orcamento-server");
    const ctx = { empresaId: "e1", usuarioId: "uA", permissoes: permissoesTotais(), role: "OPERADOR" } as any;
    const rascunho = (await criar()).json.id;
    expect(await emitirNfseDoOrcamento(rascunho, ctx)).toMatchObject({ ok: false });
    expect(await emitirNfseDoOrcamento(await vendaAprovada(), { ...ctx, empresaId: "e2" })).toMatchObject({ ok: false });
    // Sem os Dados fiscais da empresa, a emissão da fatura recusa com o motivo (nada sai)
    const r: any = await emitirNfseDoOrcamento(await vendaAprovada(), ctx);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(/undefined/);
    expect(await prisma.notaFiscal.count({ where: { status: { not: "CANCELADO" } } })).toBe(0);
  });
});
