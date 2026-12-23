/**
 * Caça aos fluxos, rodada 2 (docs/varredura/cacada-fluxos.md, FX-11 a FX-16). Rotas reais, PostgreSQL real.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/cacada-fluxos-2-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cacada2_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

vi.setConfig({ testTimeout: 60_000 });
const HOJE = chaveHojeBR();
const COMPETENCIA = HOJE.slice(0, 7);

describe.skipIf(!URL_PG)("Caça aos fluxos, rodada 2 (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const seq = () => String(++n).padStart(4, "0");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=12`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rafael", cpf: "12345678909", telefone: "11999990000" } });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Corretiva", colaboradoresCompetentes: { connect: [{ id: "t1" }] } } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /* ───────── contrato ───────── */
  const corpoContrato = (extra: Record<string, unknown> = {}) => ({
    numero: `CT-${seq()}`, clienteId: "c1", tipo: "LOCACAO", status: "ATIVO", dataInicio: `${COMPETENCIA}-01`, dataFim: `${Number(HOJE.slice(0, 4)) + 1}${HOJE.slice(4, 7)}-01`, diaVencimento: 28,
    itens: [{ descricao: "Locação de condicionadores", quantidade: 1, valorUnitario: 1000 }], ...extra,
  });
  const novoContrato = async (extra: Record<string, unknown> = {}) => {
    const corpo = corpoContrato(extra);
    const r = await chamar("contratos", "POST", {}, corpo);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return { id: r.json.id as string, corpo };
  };
  const previsoes = async (contratoId: string) =>
    (await prisma.contaReceber.findMany({ where: { contratoId }, orderBy: [{ refAno: "asc" }, { refMes: "asc" }], take: 2 })).map((c: any) => [c.status, Number(c.valor)]);
  const item = (valorUnitario: number, quantidade = 1) => [{ descricao: "Locação de condicionadores", quantidade, valorUnitario }];
  const linhaDoMes = async (id: string) => (await chamar("faturar-mes", "GET", {}, undefined, `?competencia=${COMPETENCIA}`)).json.clientes.flatMap((c: any) => c.linhas).find((l: any) => l.chave === `contrato:${id}`);
  const faturar = (id: string) => chamar("faturar-mes", "POST", {}, { competencia: COMPETENCIA, clientes: [{ clienteId: "c1", chaves: [`contrato:${id}`] }] });

  it("FX-11: o valor só da parcela vai para o Faturar o mês e para a fatura, e volta com o cancelamento e a reativação", async () => {
    const { id, corpo } = await novoContrato();
    expect((await chamar("contratos/[id]", "PUT", { id }, { ...corpo, itens: item(1500), aplicarValor: "PROXIMA" })).status).toBe(200);
    expect(await previsoes(id)).toEqual([["PREVISTO", 1500], ["PREVISTO", 1000]]);

    // Suspender e reativar não perde o combinado (a parcela do mês fica, como no Conta Azul; a seguinte sai e volta)
    expect((await chamar("contratos/[id]/status", "PATCH", { id }, { status: "SUSPENSO" })).status).toBe(200);
    expect(await previsoes(id)).toEqual([["PREVISTO", 1500], ["CANCELADO", 1000]]);
    expect((await chamar("contratos/[id]/status", "PATCH", { id }, { status: "ATIVO" })).status).toBe(200);
    expect(await previsoes(id)).toEqual([["PREVISTO", 1500], ["PREVISTO", 1000]]);

    expect((await linhaDoMes(id)).valor).toBe(1500);
    const f = await faturar(id);
    expect(f.status, JSON.stringify(f.json)).toBeLessThan(300);
    const fatura = await prisma.medicao.findFirst({ where: { contratoId: id, status: { not: "CANCELADA" } }, include: { itens: true } });
    expect([Number(fatura.valorLiquido), fatura.itens.map((i: any) => Number(i.valorTotal))]).toEqual([1500, [1500]]);

    expect((await chamar("medicoes/[id]/acao", "POST", { id: fatura.id }, { acao: "CANCELAR" })).status).toBe(200);
    expect((await previsoes(id))[0]).toEqual(["PREVISTO", 1500]);

    // O valor novo para todas as próximas passa por cima do combinado
    expect((await chamar("contratos/[id]", "PUT", { id }, { ...corpo, itens: item(1200), aplicarValor: "TODAS" })).status).toBe(200);
    expect((await linhaDoMes(id)).valor).toBe(1200);
    await chamar("contratos/[id]/status", "PATCH", { id }, { status: "SUSPENSO" });
    await chamar("contratos/[id]/status", "PATCH", { id }, { status: "ATIVO" });
    expect(await previsoes(id)).toEqual([["PREVISTO", 1200], ["PREVISTO", 1200]]);
  });

  it("FX-11 com o #1348: parcela de valor próprio com dois itens e desconto; fatura, nota e conta no mesmo valor", async () => {
    const { reajustarItens, totaisDoContrato } = await import("@/lib/contratos/itens");
    const doContrato = [{ descricao: "Locação", quantidade: 3, valorUnitario: 333.33 }, { descricao: "Visita", quantidade: 7, valorUnitario: 11.11 }];
    const d = { descontoTipo: "PERCENTUAL", desconto: 7.5 };
    const { id, corpo } = await novoContrato({ itens: doContrato, ...d });
    // Só a próxima: 1.234,57 − 7,5% = 1.141,98 (os itens do contrato continuam)
    expect((await chamar("contratos/[id]", "PUT", { id }, { ...corpo, itens: item(1234.57), ...d, aplicarValor: "PROXIMA" })).status).toBe(200);
    const parcela = (await previsoes(id))[0][1] as number;
    expect(parcela).toBe(1141.98);
    expect((await linhaDoMes(id)).valor).toBe(parcela);
    const f = await faturar(id);
    expect(f.status, JSON.stringify(f.json)).toBeLessThan(300);
    const fatura = await prisma.medicao.findFirst({ where: { contratoId: id, status: { not: "CANCELADA" } }, include: { itens: { orderBy: { ordem: "asc" } } } });
    const linhas = fatura.itens.map((i: any) => Number(i.valorTotal));
    const desconto = Number(fatura.valorTotal) - Number(fatura.valorLiquido);
    // A soma das linhas menos o desconto é a parcela; o desconto é o do contrato (a sobra de centavo não vai para ele)
    const base = reajustarItens(doContrato as any, { tipo: "PERCENTUAL", valor: 7.5 }, parcela);
    expect(Math.round(desconto * 100)).toBe(Math.round(totaisDoContrato(base.itens, base.desconto).desconto * 100));
    expect(Math.round((linhas.reduce((s: number, v: number) => s + v, 0) - desconto) * 100)).toBe(Math.round(parcela * 100));
    expect(Number(fatura.valorLiquido)).toBe(parcela);
    // A sobra fica na maior linha: a menor vale quantidade × unitário
    const menor = fatura.itens.reduce((m: any, i: any) => (Number(i.valorTotal) < Number(m.valorTotal) ? i : m));
    expect(Number(menor.valorTotal)).toBe(Math.round(Number(menor.quantidade) * Number(menor.valorUnitario) * 100) / 100);
    // A conta (e o boleto, que sai dela) cobra o mesmo valor da fatura e da nota (sem retenção)
    const contas = await prisma.contaReceber.findMany({ where: { medicaoId: fatura.id, excluidaEm: null } });
    expect(contas.map((c: any) => Number(c.valor))).toEqual([parcela]);
  });

  it("FX-20: receber pela fatura exige a conta de recebimento, e o dinheiro entra nela", async () => {
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Exemplo" } });
    await prisma.empresa.create({ data: { id: "eX", nome: "Outra", cnpj: "11444777000161", email: "x@x.com" } });
    await prisma.contaBancaria.create({ data: { id: "cbX", empresaId: "eX", nome: "De outra empresa" } });
    const { id } = await novoContrato();
    await faturar(id);
    const fatura = await prisma.medicao.findFirst({ where: { contratoId: id } });
    const receber = (extra: Record<string, unknown>) => chamar("medicoes/[id]/acao", "POST", { id: fatura.id }, { acao: "REGISTRAR_PAGAMENTO", dataPagamento: HOJE, formaPagamento: "PIX", ...extra });
    // Só com a permissão de faturas, a baixa não entra
    const dona = sessao.atual;
    sessao.atual = { user: { ...dona.user, role: "OPERADOR", permissoes: montarPermissoes({ financeiro: ["visualizar", "medicoes"] }) } };
    expect((await receber({ contaBancariaId: "cb1" })).status).toBe(403);
    sessao.atual = dona;
    const sem = await receber({});
    expect([sem.status, sem.json.erro]).toEqual([400, "Informe a conta de recebimento."]);
    expect((await receber({ contaBancariaId: "cbX" })).status).toBe(400);
    expect((await receber({ contaBancariaId: "cb1", dataPagamento: "2026-02-30" })).status).toBe(400);
    expect((await receber({ contaBancariaId: "cb1", dataPagamento: "2099-01-01" })).status).toBe(400);
    expect((await prisma.medicao.findUnique({ where: { id: fatura.id } })).status).not.toBe("PAGO");
    expect((await receber({ contaBancariaId: "cb1" })).status).toBe(200);
    const r = await prisma.contaReceberRecebimento.findMany({ where: { contaReceber: { medicaoId: fatura.id } } });
    expect(r.map((x: any) => [x.contaBancariaId, Number(x.valor), x.data.toISOString()])).toEqual([["cb1", 1000, `${HOJE}T00:00:00.000Z`]]);
  });

  it("FX-12: contrato alterado por outra pessoa não é gravado por cima; com a versão atual, grava", async () => {
    const { versaoDoContrato } = await import("@/lib/contratos/versao-server");
    const { id, corpo } = await novoContrato();
    const aberta = await versaoDoContrato(prisma, id);
    const outra = await chamar("contratos/[id]", "PUT", { id }, { ...corpo, itens: item(1100), versao: aberta });
    expect(outra.status).toBe(200);
    const antiga = await chamar("contratos/[id]", "PUT", { id }, { ...corpo, observacoes: "Portaria 24 h", versao: aberta });
    expect([antiga.status, antiga.json.erro]).toEqual([409, "O contrato foi alterado por outra pessoa enquanto estava aberto. Recarregue para ver a versão atual."]);
    expect(Number((await prisma.contrato.findUnique({ where: { id } })).valorMensal)).toBe(1100);
    // "Salvar e continuar": a resposta traz a versão nova. Trocar a situação não barra quem edita
    await chamar("contratos/[id]/status", "PATCH", { id }, { status: "SUSPENSO" });
    expect((await chamar("contratos/[id]", "PUT", { id }, { ...corpo, itens: item(1100), observacoes: "Portaria 24 h", versao: outra.json.versao })).status).toBe(200);
  });

  it("FX-12: orçamento alterado (ou enviado) enquanto a tela estava aberta não é gravado por cima", async () => {
    const corpo = { clienteId: "c1", nome: "Troca", servicos: [{ descricao: "Troca de compressor", quantidade: 1, valorUnitario: 100 }] };
    const o = (await chamar("orcamentos", "POST", {}, corpo)).json;
    const { orcamentoParaOFormulario } = await import("@/lib/orcamentos/inicial-server");
    const form: any = await orcamentoParaOFormulario("e1", o.id, { verCusto: true });
    const versao = (form.inicial ?? form).versao;
    expect(versao).toBeTruthy();
    const [a, b] = await Promise.all([
      chamar("orcamentos/[id]", "PUT", { id: o.id }, { ...corpo, nome: "Pessoa 1", versao }), chamar("orcamentos/[id]", "PUT", { id: o.id }, { ...corpo, nome: "Pessoa 2", versao }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await prisma.orcamentoServico.count({ where: { orcamentoId: o.id } })).toBe(1);
  });

  /* ───────── pedido recebido em partes ───────── */
  it("FX-13: o item recebido não sai do pedido nem fica abaixo do recebido; baixar ao recebido conclui", async () => {
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Frigelar" } });
    await prisma.produto.create({ data: { id: "pG", empresaId: "e1", nome: "Gás R410A", unidade: "kg" } });
    const criado = await chamar("pedidos-compra", "POST", {}, { fornecedorId: "f1", motivo: "Reposição", itens: [{ produtoId: "pG", descricao: "Gás R410A", quantidade: 10, unidade: "kg" }] });
    const id = criado.json.id;
    const nota = await prisma.notaCompra.create({ data: { empresaId: "e1", fornecedorId: "f1", chaveAcesso: "3".repeat(44), numero: "51", serie: "1", dataEmissao: new Date(), valorTotal: 400, emitenteNome: "Frigelar", emitenteCnpj: "11222333000181", xml: "<x/>",
      itens: { create: [{ numeroItem: 1, codigoFornecedor: "G", descricaoFornecedor: "GAS R410A", unidade: "KG", quantidade: 4, valorUnitario: 100, valorTotal: 400, produto: { connect: { id: "pG" } }, fatorConversao: 1 }] } } });
    const { vincularNota } = await import("@/lib/compras/conciliacao-server");
    await prisma.$transaction((tx: any) => vincularNota(tx, { empresaId: "e1", usuarioId: "uA", notaId: nota.id, pedidoId: id }));
    const tela = (await chamar("pedidos-compra/[id]", "GET", { id })).json;
    expect([tela.status, tela.itens[0].recebido]).toEqual(["PARCIAL", 4]);
    // Abrir o pedido (o aviso da NF sai do sino) não conta como alteração de outra pessoa
    const { marcarNfVista } = await import("@/lib/compras/conciliacao-server");
    const gravado = await prisma.pedidoCompraInterno.findUnique({ where: { id } });
    expect(await marcarNfVista(gravado, "uA", "e1")).toBe(true);
    const it0 = { id: tela.itens[0].id, produtoId: "pG", descricao: "Gás R410A", quantidade: 10, unidade: "kg" };
    const salvar = (itens: unknown[], versao = tela.versao) => chamar("pedidos-compra/[id]", "PUT", { id }, { fornecedorId: "f1", itens, versao });

    const semItem = await salvar([{ produtoId: "pG", descricao: "Outro", quantidade: 1, unidade: "kg" }]);
    expect([semItem.status, semItem.json.erro]).toEqual([409, '"Gás R410A" já tem 4 kg recebido pela NF e não sai do pedido. Desvincule a NF antes.']);
    expect((await salvar([{ ...it0, quantidade: 3 }])).status).toBe(409);
    expect(await prisma.pedidoCompraVinculo.count({ where: { pedidoId: id } })).toBe(1);

    const baixou = await salvar([{ ...it0, quantidade: 4 }]);
    expect([baixou.status, baixou.json.status]).toEqual([200, "CONCLUIDO"]);
    // A tela que ficou aberta com o pedido parcial não grava mais
    expect((await salvar([it0])).status).toBe(409);
  });

  /* ───────── despesa de campo ───────── */
  it("FX-14: a conta do reembolso não é cancelada nem muda de valor fora da despesa", async () => {
    const d = await prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: "t1", usuarioId: "uA", categoria: "COMBUSTIVEL", valor: 35.5, data: diaCivilDeChave(HOJE)!, pagamento: "PROPRIO", clientId: "d1" } });
    expect((await chamar("despesas-campo/[id]/aprovar", "POST", { id: d.id }, {})).status).toBe(200);
    const conta = (await prisma.despesaCampo.findUnique({ where: { id: d.id } })).reembolsoContaId;
    const cancelar = await chamar("contas-pagar/[id]", "DELETE", { id: conta }, { motivo: "Lançada errada" });
    expect([cancelar.status, cancelar.json.erro]).toEqual([409, "A conta vem de despesa de campo. Para cancelar, desaprove a despesa na OS."]);
    expect((await chamar("contas-pagar/[id]", "PUT", { id: conta }, { valorTotal: 99 })).status).toBe(409);
    expect((await chamar("contas-pagar/[id]", "PUT", { id: conta }, { valorTotal: 35.5, observacao: "Conferida" })).status).toBe(200);
    const { executarLotePagar } = await import("@/lib/financeiro/lote-server");
    const lote = await executarLotePagar({ empresaId: "e1", usuarioId: "uA", ids: [conta], acao: "cancelar", motivo: "Lançada errada" } as any);
    expect([lote.feitas.length, lote.ignoradas[0].motivo]).toEqual([0, "A conta vem de despesa de campo. Para cancelar, desaprove a despesa na OS."]);
    // O caminho certo: desaprovar cancela a conta
    expect((await chamar("despesas-campo/[id]/desaprovar", "POST", { id: d.id }, { motivo: "Lançada errada" })).status).toBe(200);
    expect((await prisma.contaPagar.findUnique({ where: { id: conta } })).status).toBe("CANCELADO");
  });

  /* ───────── retorno programado ───────── */
  it("FX-15: cancelar a OS ou o orçamento devolve o retorno para a fila; reabrir confirma de novo", async () => {
    const { confirmarRetorno } = await import("@/lib/retornos/pendencia-server");
    const novo = (dataOriginal: Date | null = null) => prisma.retornoProgramado.create({ data: { empresaId: "e1", clienteId: "c1", dataPrevista: diaCivilDeChave(HOJE)!, dataOriginal, criadoPorNome: "Ana" } });
    const situacao = async (id: string) => (await prisma.retornoProgramado.findUnique({ where: { id } })).situacao;
    const novaOs = () => prisma.ordemServico.create({ data: { empresaId: "e1", numero: `OS-${seq()}`, clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção" } });

    const r = await novo(), os = await novaOs();
    await confirmarRetorno("e1", r.id, { osId: os.id, clienteId: "c1" }, "Ana");
    expect((await chamar("ordens/[id]", "DELETE", { id: os.id }, { motivo: "Cliente viajou" })).status).toBe(200);
    expect(await situacao(r.id)).toBe("PREVISTO");
    expect((await chamar("ordens/[id]", "PUT", { id: os.id }, { status: "ABERTA" })).status).toBe(200);
    expect(await situacao(r.id)).toBe("CONFIRMADO");
    // Confirmado por outra OS: reabrir a antiga não mexe mais nele
    await chamar("ordens/[id]", "DELETE", { id: os.id }, { motivo: "Cliente viajou" });
    const os2 = await novaOs();
    await confirmarRetorno("e1", r.id, { osId: os2.id, clienteId: "c1" }, "Ana");
    expect((await prisma.retornoProgramado.findUnique({ where: { id: r.id } })).osGeradaId).toBe(os2.id);

    const adiado = await novo(new Date("2026-01-10T00:00:00Z"));
    const orc = (await chamar("orcamentos", "POST", {}, { clienteId: "c1", nome: "Manutenção", servicos: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 100 }] })).json;
    await confirmarRetorno("e1", adiado.id, { orcamentoId: orc.id, clienteId: "c1" }, "Ana");
    expect((await chamar("orcamentos/[id]", "DELETE", { id: orc.id })).status).toBe(200);
    expect(await situacao(adiado.id)).toBe("ADIADO");
    expect((await chamar("orcamentos/[id]", "PATCH", { id: orc.id }, { ativo: true })).status).toBe(200);
    expect(await situacao(adiado.id)).toBe("CONFIRMADO");
  });

  it("FX-18: duas pessoas confirmam o mesmo retorno: nasce uma OS só, ou um orçamento só", async () => {
    const novo = () => prisma.retornoProgramado.create({ data: { empresaId: "e1", clienteId: "c1", dataPrevista: diaCivilDeChave(HOJE)!, criadoPorNome: "Ana" } });
    const os = (retornoId: string) => chamar("ordens", "POST", {}, { clienteId: "c1", descricao: "Retorno em dobro", retornoId, execucao: { tipoOsId: "tp1", tecnicoIds: ["t1"] } });
    const orc = (retornoId: string) => chamar("orcamentos", "POST", {}, { clienteId: "c1", nome: "Retorno em dobro", retornoId, servicos: [{ descricao: "Limpeza", quantidade: 1, valorUnitario: 100 }] });
    for (const [criar, contar] of [
      [os, () => prisma.ordemServico.count({ where: { descricao: "Retorno em dobro" } })], [orc, () => prisma.orcamento.count({ where: { nome: "Retorno em dobro" } })],
    ] as const) {
      const r = await novo();
      const [a, b] = await Promise.all([criar(r.id), criar(r.id)]);
      expect([a.status, b.status].sort(), JSON.stringify([a.json, b.json])).toEqual([201, 409]);
      expect((await criar(r.id)).status).toBe(409);
      expect(await contar()).toBe(1);
      expect((await prisma.retornoProgramado.findUnique({ where: { id: r.id } })).situacao).toBe("CONFIRMADO");
    }
  });

  /* ───────── obra ───────── */
  it("FX-16: a etapa e o item da planilha com medição não são excluídos, e o valor da etapa não muda", async () => {
    const obra = (await chamar("projetos", "POST", {}, { titulo: "Retrofit", clienteId: "c1", dataInicio: HOJE, dataFim: `${Number(HOJE.slice(0, 4)) + 1}-12-31`, valorFechado: 20000 })).json;
    const etapa = { nome: "Dutos", valor: 12000, peso: 50, frequenciaOs: "UNICA" };
    expect((await chamar("projetos/[id]/etapas", "POST", { id: obra.id }, etapa)).status).toBe(201);
    const e = await prisma.projetoEtapa.findFirst({ where: { projetoId: obra.id } });
    const medicao = (dados: Record<string, unknown>) => prisma.projetoMedicao.create({ data: {
      empresaId: "e1", projetoId: obra.id, numero: ++n, periodoInicio: new Date(), periodoFim: new Date(), base: "ETAPAS", situacao: "APROVADA", valorBruto: 6000, valorLiquido: 6000, tokenPublico: `m-${n}`,
      itens: { create: [{ empresaId: "e1", ordem: 0, descricao: "Dutos", unidade: "vb", quantidadeContratada: 1, valorUnitario: 12000, quantidadeAnterior: 0, quantidadePeriodo: 0.5, valorPeriodo: 6000, ...dados }] },
    } });
    const m = await medicao({ etapaId: e.id });
    const p = { id: obra.id, etapaId: e.id };
    expect((await chamar("projetos/[id]/etapas/[etapaId]", "DELETE", p)).json.erro).toBe("A etapa já tem medição e não pode ser excluída. Cancele a medição antes.");
    expect((await chamar("projetos/[id]/etapas/[etapaId]", "PUT", p, { ...etapa, valor: 3000 })).status).toBe(409);
    expect((await chamar("projetos/[id]/etapas/[etapaId]", "PUT", p, { ...etapa, nome: "Dutos e difusores" })).status).toBe(200);
    await prisma.projetoMedicao.update({ where: { id: m.id }, data: { situacao: "CANCELADA" } });
    expect((await chamar("projetos/[id]/etapas/[etapaId]", "DELETE", p)).status).toBe(200);

    const planilha = { id: obra.id, planilha: "contrato" };
    const linha = { codigo: "1.1", descricao: "Duto TDC", unidade: "m²", quantidade: 10, valorUnitario: 100 };
    const { salvarPlanilha } = await import("@/lib/projetos/planilha-server");
    const quem = { usuarioId: "uA", usuarioNome: "Ana" };
    const grade = (itens: any[]) => ({ base: null, capitulos: [{ id: null, codigo: "1", nome: "Dutos", grupo: null, itens }] }) as any;
    await salvarPlanilha("e1", planilha.id, "CONTRATO", grade([linha]), quem);
    const it1 = await prisma.projetoItem.findFirst({ where: { projetoId: obra.id } });
    await medicao({ itemId: it1.id, descricao: "Duto TDC" });
    await expect(salvarPlanilha("e1", planilha.id, "CONTRATO", grade([{ ...linha, descricao: "Outro" }]), quem)).rejects.toThrow('O item "Duto TDC" já tem medição e não sai da planilha');
    expect(await prisma.projetoItem.count({ where: { id: it1.id } })).toBe(1);
  });

  it("FX-19: reabrir a execução tira a garantia da obra dos equipamentos; a nova entrega conta da data nova; a do fabricante fica", async () => {
    const { mudarSituacaoTx, aplicarGarantiaDaObra } = await import("@/lib/projetos/servidor");
    const antiga = new Date("2026-01-10T00:00:00Z");
    const dados = { empresaId: "eG", tipo: "AR_CONDICIONADO_SPLIT", marca: "Exemplo", modelo: "X" };
    const { empresa, projeto, equipamento, cliente, unidade } = prisma;
    await empresa.create({ data: { id: "eG", nome: "Garantia", cnpj: "98765432000110", email: "g@x.com" } });
    await cliente.create({ data: { id: "cG", empresaId: "eG", nome: "Hotel", cpfCnpj: "22333444000181" } });
    await unidade.create({ data: { id: "unG", empresaId: "eG", clienteId: "cG", nome: "Matriz" } });
    await projeto.create({ data: { id: "oG", empresaId: "eG", clienteId: "cG", numero: "1", titulo: "Obra", situacao: "ENTREGUE", dataEntrega: antiga, garantiaMeses: 12 } });
    await equipamento.create({ data: { ...dados, id: "eqObra", unidadeId: "unG", projetoId: "oG" } });
    await equipamento.create({ data: { ...dados, id: "eqFab", unidadeId: "unG", projetoId: "oG", garantiaInicio: antiga, garantiaAte: new Date("2028-01-10T00:00:00Z") } });
    expect(await aplicarGarantiaDaObra(prisma, "eG", "oG", "2026-01-10", 12)).toBe(1);
    const ler = async (id: string) => { const e = await equipamento.findUnique({ where: { id } }); return [e.garantiaInicio, e.garantiaAte].map((d: Date | null) => d?.toISOString().slice(0, 10) ?? null); };
    const quem = { usuarioId: null, usuarioNome: "Ana" };
    const mudar = (para: "EM_EXECUCAO" | "ENTREGUE", dia: string) => prisma.$transaction((tx: any) => mudarSituacaoTx(tx, "eG", "oG", para, "Refazer dutos", quem, new Date(`${dia}T15:00:00Z`)));
    await mudar("EM_EXECUCAO", "2026-02-01");
    expect(await ler("eqObra")).toEqual([null, null]);
    expect(await ler("eqFab")).toEqual(["2026-01-10", "2028-01-10"]);
    await mudar("ENTREGUE", "2026-03-20");
    expect((await ler("eqObra"))[0]).toBe("2026-03-20");
  });
});

// FX-11 com o #1348: uma regra só (mensalidadePrevista). A sobra de centavos vai para a maior linha, nunca para o desconto
describe("valor da parcela na fatura (mensalidadePrevista)", () => {
  it("fecha exatamente no valor da parcela, com e sem desconto; a sobra fica na maior linha e o desconto é o do contrato", async () => {
    const { mensalidadePrevista, reajustarItens, subtotalDoItem, totaisDoContrato } = await import("@/lib/contratos/itens");
    const { totaisDaNota } = await import("@/lib/nfse/totais-nota");
    const itens = [{ descricao: "A", quantidade: 3, valorUnitario: 333.33 }, { descricao: "B", quantidade: 7, valorUnitario: 11.11 }] as any[];
    const c = (v: number) => Math.round(v * 100);
    let comSobra = 0;
    for (const d of [{ tipo: null, valor: null }, { tipo: "PERCENTUAL", valor: 7.5 }, { tipo: "VALOR", valor: 50 }] as any[]) {
      for (const valor of [1500, 1234.57, 499.99]) {
        const r = mensalidadePrevista(itens, d, valor);
        const soma = r.linhas.reduce((s, l) => s + c(l.subtotal), 0);
        // fatura: as linhas menos o desconto dão a parcela, sem um centavo de diferença
        expect(soma - c(r.desconto)).toBe(c(valor));
        // o desconto é o do contrato sobre os itens na proporção: a sobra não entra nele
        const base = reajustarItens(itens, d, valor);
        expect(r.desconto).toBe(totaisDoContrato(base.itens, base.desconto).desconto);
        // só a maior linha pode ter a sobra; as outras valem quantidade × unitário
        const maior = r.linhas.reduce((m, l) => (subtotalDoItem(l) > subtotalDoItem(m) ? l : m));
        for (const l of r.linhas) if (l !== maior) expect(l.subtotal).toBe(subtotalDoItem(l));
        if (maior.subtotal !== subtotalDoItem(maior)) comSobra++;
        // nota: valor dos serviços e desconto da fatura; sem retenção, o líquido é a mesma parcela (a conta e o boleto)
        expect(totaisDaNota({ valorServicos: soma / 100, valorDesconto: r.desconto, aliquotaIss: 5, issRetido: false }).liquido).toBe(valor);
      }
    }
    // a conferência acima passou de fato por casos com sobra
    expect(comSobra).toBeGreaterThan(0);
  });
  it("lê o valor próprio na linha do tempo e esquece quando o contrato muda todas", async () => {
    const { detalheSoEstaParcela, valorProprioDaParcela } = await import("@/lib/contratos/valor-contrato");
    const so = detalheSoEstaParcela("CT-1", 1000, 12345.6);
    expect(valorProprioDaParcela([so])).toBe(12345.6);
    expect(valorProprioDaParcela(["Pelo contrato: contrato CT-1 alterado — vencimento 10/01/2027 → 15/01/2027.", so])).toBe(12345.6);
    expect(valorProprioDaParcela(["Pelo contrato: contrato CT-1 alterado — valor R$ 1.000,00 → R$ 1.200,00.", so])).toBeNull();
    expect(valorProprioDaParcela(["Observações alteradas"])).toBeNull();
  });
});
