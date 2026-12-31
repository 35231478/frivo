/**
 * Empresa fictícia da virada de 2026 para 2027 (docs/financeiro/conferencia-virada-2027.md): novembro, dezembro e janeiro,
 * tudo pelas rotas das telas e com o relógio andando. Folha com adiantamento em três meses, encargos, vale-alimentação no
 * cartão e direto, bônus; parcelado excluído dos dois lados; aluguel que se repete; contrato mensal faturado; desconto,
 * juros, multa, tarifa, perda, estorno, baixa em parte e rateio. "Hoje", no fim, é 20/01/2027, 12h de Brasília.
 */
import { expect, vi } from "vitest";
import { chamarRota } from "../../util/modulos-pg";

export const HOJE_VIRADA = "2027-01-20";
export const AGORA_VIRADA = new Date(`${HOJE_VIRADA}T15:00:00.000Z`);
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
/** O relógio: o dia e a hora de Brasília */
const relogio = (d: string, hora = 12) => vi.setSystemTime(new Date(new Date(`${d}T00:00:00.000Z`).getTime() + (hora + 3) * 3_600_000));

export async function montarEmpresaVirada(prisma: any, E = "e1") {
  const id: Record<string, string> = {};
  const rota = async (nome: string, metodo: string, corpo?: unknown, p: string | undefined = undefined, busca = "") => {
    const r = await chamarRota(nome, metodo, corpo, p ? { id: p } : {}, busca);
    expect(r.status, `${metodo} ${nome} ${JSON.stringify(r.json)?.slice(0, 400)}`).toBeLessThan(300);
    return r.json;
  };
  relogio("2026-11-01");
  await prisma.empresa.create({ data: { id: E, nome: "Clima Virada", cnpj: "12345678000190", email: "e@ficticio.test" } });
  await prisma.usuario.create({ data: { id: "uAdmin", empresaId: E, nome: "Admin", email: "a@ficticio.test", senha: "x", role: "ADMIN" } });
  await prisma.configuracao.create({ data: { empresaId: E, faturarEsperaConferencia: false } });
  await prisma.cliente.createMany({ data: [
    { id: "hotel", empresaId: E, nome: "Hotel Fictício", cpfCnpj: "11222333000181", diaFaturamento: 5 },
    { id: "clinica", empresaId: E, nome: "Clínica Fictícia", cpfCnpj: "11222333000262", diaFaturamento: 5 },
  ] });
  await prisma.contaBancaria.createMany({ data: [
    { id: "banco", empresaId: E, nome: "Banco Fictício", tipo: "CONTA_CORRENTE", padrao: true, saldoInicial: 20000, saldoInicialEm: dia("2026-11-01") },
    { id: "caixa", empresaId: E, nome: "Caixa da loja", tipo: "CAIXA", saldoInicial: 1000, saldoInicialEm: dia("2026-11-01") },
  ] });
  await prisma.centroCusto.createMany({ data: [{ id: "campo", empresaId: E, nome: "Campo", codigo: "2.01" }, { id: "sede", empresaId: E, nome: "Sede", codigo: "10.01" }] });
  const { criarPlanoPadrao } = await import("@/lib/financeiro/plano-categorias-server");
  await criarPlanoPadrao(prisma, E);
  const cat: Record<string, string> = {};
  for (const c of await prisma.categoriaFinanceira.findMany({ where: { empresaId: E, grupo: false } })) cat[c.nome] = c.id;
  const aluguel = cat["Aluguel"], servicos = cat["Receitas de Serviços"], produtos = cat["Receita de Produtos"];
  await prisma.fornecedor.create({ data: { id: "forn", empresaId: E, nome: "Imobiliária Fictícia", categoriaPadraoId: aluguel, centroCustoPadraoId: "sede" } });
  await prisma.modeloEncargos.create({ data: { empresaId: E, nome: "CLT", regime: "CLT", padrao: true, itens: [{ nome: "FGTS", percentual: 8 }, { nome: "INSS patronal", percentual: 20 }, { nome: "Provisão de 13º", percentual: 8.33 }] } });
  for (const [k, nome, salario, va, diretos] of [["ana", "Ana Prado", 3000, 400, undefined], ["bia", "Bia Reis", 2000, 300, { VA: "DIRETO" }], ["caio", "Caio Neves", null, null, undefined]] as const)
    await prisma.tecnico.create({ data: { id: k, empresaId: E, nome, cpf: k.padStart(11, "0"), telefone: "62999990000", salario, dataAdmissao: dia("2025-01-10"), folha: { create: { empresaId: E, regime: "CLT", valeAlimentacao: va, ...(diretos && { beneficiosPagoEm: diretos }) } } } });
  await prisma.folhaItemFixo.create({ data: { empresaId: E, colaboradorId: "caio", nome: "Pró-labore", valor: 5000, categoriaId: cat["Pró-labore"], comEncargos: false, criadoPorNome: "Admin" } });
  // A folha inteira na Sede
  const { configDaFolha } = await import("@/lib/folha/financeiro-server");
  const { config } = await configDaFolha(E);
  await rota("folha/financeiro/configuracao", "PUT", { ...config, itens: Object.fromEntries(Object.entries(config.itens).map(([k, v]) => [k, { ...v, centroCustoId: "sede" }])) });

  const receita = (corpo: object) => rota("contas-receber", "POST", { clienteId: "hotel", categoriaId: servicos, centroCustoId: "campo", contaBancariaId: "banco", ...corpo });
  const receber = (c: string, data: string, x: object = {}) => rota("contas-receber/[id]/recebimentos", "POST", { data, contaBancariaId: "banco", formaPagamento: "PIX", ...x }, c);
  const despesa = (corpo: object) => rota("contas-pagar", "POST", { fornecedorId: "forn", categoriaId: aluguel, centroCustoId: "sede", contaBancariaId: "banco", ...corpo });
  const pagar = (c: string, data: string, valor: number, x: object = {}) => rota("contas-pagar/[id]/pagamentos", "POST", { valor, dataPagamento: data, contaBancariaId: "banco", ...x }, c);
  const parcelasDe = async (lancamentoId: string) => (await prisma.contaReceber.findMany({ where: { lancamentoId }, orderBy: { parcelaNumero: "asc" } })).map((c: any) => c.id as string);
  const ocorrencias = async (tabela: "contaPagar" | "contaReceber", recorrenciaId: string) => (await prisma[tabela].findMany({ where: { recorrenciaId }, orderBy: { recorrenciaNumero: "asc" } })).map((c: any) => c.id as string);
  const gerarFolha = async (competencia: string) => {
    const { previa } = await rota("folha/financeiro", "GET", undefined, undefined, `?competencia=${competencia}`);
    const linhas = previa.linhas.filter((l: any) => !l.lancada && l.valor > 0);
    await rota("folha/financeiro", "POST", { competencia, linhas: linhas.map((l: any) => ({ chave: l.chave, descricao: l.descricao, valor: l.valor, vencimento: l.vencimento, competencia: l.competencia, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId, fornecedorId: l.fornecedorId, valorFolha: l.valorFolha, vale: l.vale })) });
    return Object.fromEntries((await prisma.folhaFinanceiroItem.findMany({ where: { empresaId: E, folha: { competencia } }, include: { contaPagar: true } })).map((i: any) => [i.chave, { id: i.contaPagarId, valor: Number(i.contaPagar.valorTotal), vencimento: i.contaPagar.dataVencimento.toISOString().slice(0, 10) }])) as Record<string, { id: string; valor: number; vencimento: string }>;
  };
  const adiantar = (colaboradorId: string, valor: number, data: string, meses: number) => rota("folha/vales", "POST", { colaboradorId, valor, data, contaBancariaId: "banco", pago: true, competencia: data.slice(0, 7), meses });
  const faturarContrato = async (competencia: string) => {
    await rota("faturar-mes", "POST", { competencia, clientes: [{ clienteId: "clinica", chaves: [`contrato:${id.contrato}`] }] });
    const [ano, mes] = competencia.split("-").map(Number);
    const m = await prisma.medicao.findFirstOrThrow({ where: { contratoId: id.contrato, ano, mes } });
    await rota("medicoes/[id]/acao", "POST", { acao: "REGISTRAR_NF", nfNumero: `NF-${competencia}` }, m.id);
    return prisma.contaReceber.findFirstOrThrow({ where: { contratoId: id.contrato, refAno: ano, refMes: mes, status: { not: "CANCELADO" } } });
  };

  /* ───────── Novembro ───────── */
  id.contrato = (await rota("contratos", "POST", { numero: "CT-0001", clienteId: "clinica", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1250, dataInicio: "2026-11-01", dataFim: "2027-10-31", diaFaturamento: 5, categoriaId: servicos })).id;
  relogio("2026-11-10");
  // R3 e D2: os parcelados lançados errado
  id.r3 = (await receita({ descricao: "R3 parcelado errado", valor: 3000, dataCompetencia: "2026-11-05", parcelas: ["2026-12-05", "2027-01-05", "2027-02-05"].map((vencimento) => ({ vencimento, valor: 1000 })) })).id;
  id.d2 = (await despesa({ descricao: "D2 parcelado errado", valorTotal: 900, dataCompetencia: "2026-11-12", dataVencimento: "2026-12-12", parcelas: ["2026-12-12", "2027-01-12", "2027-02-12"].map((vencimento) => ({ vencimento, valor: 300 })) })).id;
  const r1 = await receita({ descricao: "R1 rateada", valor: 700.01, dataCompetencia: "2026-11-10", dataVencimento: "2026-11-25", categoriaId: null, centroCustoId: null,
    rateio: [{ categoriaId: servicos, valor: 420.01, centros: [{ centroCustoId: "campo", valor: 420.01 }] }, { categoriaId: produtos, valor: 280, centros: [{ centroCustoId: "sede", valor: 280 }] }] });
  const r4 = await ocorrencias("contaReceber", (await receita({ descricao: "R4 mensal", valor: 250, dataCompetencia: "2026-11-15", dataVencimento: "2026-11-15", repeticao: { unidade: "MES", passo: 1, ocorrencias: 6, primeiroVencimento: "2026-11-15" } })).recorrenciaId);
  const d1 = await ocorrencias("contaPagar", (await despesa({ descricao: "D1 aluguel", valorTotal: 1800, dataCompetencia: "2026-11-10", dataVencimento: "2026-11-10", repeticao: { unidade: "MES", passo: 1, ocorrencias: 12, primeiroVencimento: "2026-11-10" } })).recorrenciaId);
  await pagar(d1[0], "2026-11-10", 1800);
  await adiantar("ana", 1000, "2026-11-10", 3);
  relogio("2026-11-20");
  await receber(r4[0], "2026-11-15");
  const r2 = await parcelasDe((await receita({ descricao: "R2 em três", valor: 1000, dataCompetencia: "2026-11-20", parcelas: [["2026-11-20", 333.34], ["2026-12-20", 333.33], ["2027-01-20", 333.33]].map(([vencimento, valor]) => ({ vencimento, valor })) })).id);
  await receber(r2[0], "2026-11-20");
  relogio("2026-11-30");
  await receber(r1.id, "2026-11-25");
  await pagar((await despesa({ descricao: "D6 fornecedor", valorTotal: 77.77, dataCompetencia: "2026-11-30", dataVencimento: "2026-11-30", centroCustoId: "campo" })).id, "2026-11-30", 77.77);

  /* ───────── Dezembro ───────── */
  relogio("2026-12-02");
  const nov = await gerarFolha("2026-11");
  const r9 = await receita({ descricao: "R9 estornada", valor: 600, dataCompetencia: "2026-12-02", dataVencimento: "2026-12-12" });
  relogio("2026-12-04");
  for (const c of Object.values(nov).filter((x) => x.vencimento <= "2026-12-04")) await pagar(c.id, "2026-12-04", c.valor);
  const r8 = await receita({ descricao: "R8 em parte", valor: 900, dataCompetencia: "2026-12-05", dataVencimento: "2026-12-28" });
  const ct11 = await faturarContrato("2026-11");
  relogio("2026-12-10");
  await rota("contas-receber/[id]", "DELETE", { motivo: "Lançado errado" }, id.r3);
  await rota("contas-pagar/[id]/exclusao", "DELETE", { motivo: "Lançado errado" }, id.d2, "?lancamento=1");
  await receber(ct11.id, "2026-12-10", { desconto: 50 });
  await pagar(d1[1], "2026-12-10", 1800);
  id.d4 = (await despesa({ descricao: "D4 cancelada", valorTotal: 123.45, dataCompetencia: "2026-12-10", dataVencimento: "2026-12-20" })).id;
  id.d5 = (await despesa({ descricao: "D5 cancelada e excluída", valorTotal: 222.22, dataCompetencia: "2026-12-10", dataVencimento: "2026-12-20" })).id;
  for (const c of [id.d4, id.d5]) await rota("contas-pagar/[id]", "DELETE", { motivo: "Engano" }, c);
  await rota("contas-pagar/[id]/exclusao", "DELETE", { motivo: "Engano" }, id.d5);
  relogio("2026-12-11");
  await rota("contador/fechamento", "POST", { mes: "2026-11", acao: "FECHAR" });
  relogio("2026-12-15");
  const b9 = await receber(r9.id, "2026-12-12");
  id.b9 = JSON.stringify(b9);
  const rec9 = await prisma.contaReceberRecebimento.findFirstOrThrow({ where: { contaReceberId: r9.id } });
  await prisma.$transaction(async (tx: any) => (await import("@/lib/financeiro/perda-estorno-server")).estornarRecebimento(tx, { empresaId: E, contaId: r9.id, recebimentoId: rec9.id, motivo: "Cheque devolvido", usuarioId: "uAdmin" }));
  await receber(r4[1], "2026-12-15");
  await adiantar("bia", 500, "2026-12-15", 1);
  const r7 = await receita({ descricao: "R7 perdida", valor: 400, dataCompetencia: "2026-12-15", dataVencimento: "2026-12-20" });
  relogio("2026-12-18");
  for (const c of Object.values(nov).filter((x) => x.vencimento > "2026-12-04")) await pagar(c.id, "2026-12-18", c.valor);
  const d7 = await despesa({ descricao: "D7 rateada", valorTotal: 100.01, dataCompetencia: "2026-12-18", dataVencimento: "2026-12-30", categoriaId: null, centroCustoId: null,
    rateio: [{ categoriaId: aluguel, valor: 66.67, centros: [{ centroCustoId: "campo", valor: 33.34 }, { centroCustoId: "sede", valor: 33.33 }] }, { categoriaId: cat["Materiais de Escritório"], valor: 33.34, centros: [{ centroCustoId: "sede", valor: 33.34 }] }] });
  relogio("2026-12-28");
  await receber(r8.id, "2026-12-28", { valor: 300.1 });
  const d3 = await despesa({ descricao: "D3 em três", valorTotal: 1000, dataCompetencia: "2026-12-28", dataVencimento: "2026-12-28", parcelas: [["2026-12-28", 333.34], ["2027-01-28", 333.33], ["2027-02-28", 333.33]].map(([vencimento, valor]) => ({ vencimento, valor })) });
  await rota("folha/lancamentos", "POST", { colaboradorId: "bia", tipo: "BONUS", valor: 200, data: "2026-12-28", observacao: "Bônus de fim de ano", competencia: "2026-12" });
  // 31/12, 22h30 e 23h30 de Brasília: já é 2027 em UTC
  relogio("2026-12-31", 22.5);
  await rota("contas-receber/[id]/perda", "POST", { motivo: "Encerrou as atividades" }, r7.id);
  await pagar(d7.id, "2026-12-31", 50);
  await rota("financeiro/transferencias", "POST", { contaOrigemId: "banco", contaDestinoId: "caixa", descricao: "Troco", data: "2026-12-31", valor: 500 });
  relogio("2026-12-31", 23.5);
  await receber(r2[1], "2026-12-31", { contaBancariaId: "caixa" });
  const r6 = await receita({ descricao: "R6 do último dia", valor: 2000, dataCompetencia: "2026-12-31", dataVencimento: "2027-01-05", clienteId: "clinica" });

  /* ───────── Janeiro ───────── */
  relogio("2027-01-04");
  await pagar(d3.id, "2027-01-01", 348.34, { jurosMulta: 15, multa: 10 });
  await receber(r6.id, "2027-01-04", { tarifa: 3.9 });
  const dez = await gerarFolha("2026-12");
  relogio("2027-01-05");
  await receber(r8.id, "2027-01-05", { valor: 100, juros: 5 });
  await faturarContrato("2026-12");
  relogio("2027-01-07");
  for (const [k, v] of [["SALARIO:ana", dez["SALARIO:ana"].valor], ["SALARIO:caio", dez["SALARIO:caio"].valor], ["SALARIO:bia", 1000]] as const) await pagar(dez[k].id, "2027-01-07", v);
  relogio("2027-01-15");
  await rota("contador/fechamento", "POST", { mes: "2026-12", acao: "FECHAR" });
  relogio(HOJE_VIRADA);
  return { id, cat, nov, dez };
}
