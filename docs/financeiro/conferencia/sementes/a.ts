// Semente do grupo A (contas a receber e a pagar, inadimplentes, contas financeiras): o que a empresa de demonstração não tem.
// Tudo o que é daqui tem id "conf-a-…": rodar de novo apaga e cria outra vez, com as datas de hoje.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EMPRESA, cnpjFicticio, telefone } from "@/scripts/vendas/demo-dados";
import { exigirBancoLocal } from "@/scripts/vendas/banco-local";

const hoje = new Date(Date.now() - 3 * 3600_000);
/** `dias` a partir de hoje, ao meio-dia (a data da conta) e o dia civil (competência, previsão) */
const em = (dias: number, hora = 12) => new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate() + dias, hora));
const dia = (dias: number) => em(dias, 0);
const noMes = (meses: number, d: number) => new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + meses, d, 12));
const id = (s: string | number) => `conf-a-${s}`;
const dec = (v: number) => new Prisma.Decimal(v.toFixed(2));
const MEU = { startsWith: "conf-a-" };

/** Um PDF de uma linha, válido */
const PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF").toString("base64")}`;

async function apagar(empresaId: string) {
  // o que o robô criou em cima das contas daqui (renegociação, recebimento, cópia) sai junto
  const w = { empresaId, OR: [{ id: MEU }, { clienteId: MEU }] };
  await prisma.contaReceber.updateMany({ where: w, data: { renegociadaEmId: null, lancamentoId: null } });
  await prisma.contaReceber.deleteMany({ where: w });
  await prisma.contaReceberRecorrencia.deleteMany({ where: { id: MEU } });
  const p = { empresaId, OR: [{ id: MEU }, { fornecedorId: MEU }] };
  await prisma.contaPagar.updateMany({ where: p, data: { lancamentoId: null } });
  await prisma.contaPagar.deleteMany({ where: p });
  await prisma.contaPagarRecorrencia.deleteMany({ where: { id: MEU } });
}

async function main() {
  exigirBancoLocal();
  const empresa = await prisma.empresa.findUniqueOrThrow({ where: { cnpj: EMPRESA.cnpj }, select: { id: true } });
  const empresaId = empresa.id;
  const usuario = await prisma.usuario.findFirstOrThrow({ where: { empresaId, email: "marina@polarclima.exemplo" }, select: { id: true } });
  const categoria = async (nome: string) => (await prisma.categoriaFinanceira.findFirstOrThrow({ where: { empresaId, nome }, select: { id: true } })).id;
  const [avulsos, contratos, materiais, combustivel, aluguel] = await Promise.all(["Serviços avulsos", "Contratos de manutenção", "Materiais e peças", "Combustível", "Aluguel"].map(categoria));
  const banco = (await prisma.contaBancaria.findFirstOrThrow({ where: { empresaId, nome: "Conta principal" }, select: { id: true } })).id;
  await apagar(empresaId);

  /* ── cadastros ── */
  const cliente = (k: string, nome: string, raiz: string) => prisma.cliente.upsert({
    where: { id: id(k) }, update: {}, create: { id: id(k), empresaId, nome, nomeFantasia: nome, cpfCnpj: cnpjFicticio(raiz), email: `${k}@exemplo.exemplo`, telefone: telefone(91), celular: telefone(92), cidade: "Goiânia", estado: "GO" },
  });
  await cliente("padaria", "Padaria Grão Dourado", "714455880001");
  await cliente("clinica", "Clínica Vale Verde", "714455890001");
  await cliente("restaurante", "Restaurante Fogo Manso", "714455900001");
  const centro = (k: string, nome: string) => prisma.centroCusto.upsert({ where: { id: id(k) }, update: {}, create: { id: id(k), empresaId, nome } });
  await centro("instalacoes", "Instalações"); await centro("manutencao", "Manutenção");
  await prisma.fornecedor.upsert({ where: { id: id("locadora") }, update: {}, create: { id: id("locadora"), empresaId, nome: "Locadora Rota Livre", documento: cnpjFicticio("714455910001") } });
  const conta = (k: string, nome: string, tipo: string, extra = {}) => prisma.contaBancaria.upsert({ where: { id: id(k) }, update: { nome, ativo: true }, create: { id: id(k), empresaId, nome, tipo, saldoInicial: dec(500), saldoInicialEm: dia(-120), ...extra } });
  await conta("caixinha", "Caixinha da oficina", "CAIXINHA");
  await conta("cartao", "Cartão da frota", "CARTAO_CREDITO", { cartaoFinal: "4321", cartaoBandeira: "VISA", diaFechamento: 3, diaVencimento: 10, saldoInicial: null, saldoInicialEm: null });
  await conta("reserva", "Conta reserva", "POUPANCA", { banco: "Banco Exemplo", agencia: "0001", conta: "99887-0" });

  /* ── contas a receber ── */
  let n = 7000;
  const receber = (k: string, cli: string | null, descricao: string, valor: number, dias: number, x: Partial<Prisma.ContaReceberUncheckedCreateInput> = {}) => prisma.contaReceber.create({
    data: { id: id(k), empresaId, clienteId: cli && id(cli), numero: `CR-${++n}`, descricao, valor: dec(valor), dataVencimento: em(dias), status: "A_RECEBER", formaPagamento: "BOLETO", categoriaId: avulsos, contaBancariaId: banco, dataCompetencia: dia(dias - 20), ...x },
  });
  const recebimento = (k: string, valor: number, dias: number) => prisma.contaReceberRecebimento.create({ data: { empresaId, contaReceberId: id(k), valor: dec(valor), data: em(dias), formaPagamento: "PIX", contaBancariaId: banco, usuarioId: usuario.id } });

  await receber("r-vencida", "padaria", "Troca de compressor da câmara fria", 1280, -12, { centroCustoId: id("instalacoes"), codigoReferencia: "REF-71", observacao: "Combinado com a gerência" });
  await receber("r-vencida2", "padaria", "Limpeza dos dutos da cozinha", 640, -5);
  await receber("r-vencida3", "clinica", "Recarga de gás da recepção", 390, -20);
  await receber("r-semconta", "clinica", "Visita técnica na sala de exames", 250, -3, { contaBancariaId: null, formaPagamento: null });
  await receber("r-caixinha", "restaurante", "Conserto da coifa pago no balcão", 90, 20, { contaBancariaId: id("caixinha"), formaPagamento: "DINHEIRO" });
  await receber("r-avencer", "clinica", "Instalação de cortina de ar", 1750, 12, { centroCustoId: id("instalacoes") });
  await receber("r-lote1", "restaurante", "Ajuste de termostato do salão", 180, 15);
  await receber("r-lote2", "restaurante", "Ajuste de termostato da adega", 210, 16);
  await receber("r-anexo", "restaurante", "Laudo de vazão da coifa", 560, 9, { anexos: { create: { empresaId, nome: "laudo.pdf", tipo: "application/pdf", tamanho: 280, conteudo: PDF } } });
  await receber("r-boleto", "restaurante", "Manutenção da ilha de congelados", 930, 11, { boletoId: "conf-a-boleto", boletoStatus: "EMITIDO", boletoBanco: "INTER", boletoNossoNumero: "00071", boletoLinhaDigitavel: "00000000000000000000000000000000000000000000000", boletoEmitidoEm: em(-1), boletoVencimento: em(11) });
  await receber("r-cobrada", "restaurante", "Reparo da evaporadora do depósito", 470, -8, { notificacaoEnviadaEm: em(-2), eventos: { create: { empresaId, tipo: "COBRANCA_ENVIADA", detalhe: "Cobrança enviada por WhatsApp", usuarioId: usuario.id, criadoEm: em(-2) } } });
  await receber("r-rateio", "padaria", "Reforma da sala de máquinas", 3000, -9, { rateios: { create: [
    { empresaId, categoriaId: avulsos, valor: dec(2000), percentual: 66.6667, ordem: 0, centros: { create: [{ empresaId, centroCustoId: id("instalacoes"), valor: dec(2000), percentual: 100 }] } },
    { empresaId, categoriaId: contratos, valor: dec(1000), percentual: 33.3333, ordem: 1, centros: { create: [{ empresaId, centroCustoId: id("manutencao"), valor: dec(1000), percentual: 100 }] } },
  ] } });
  await receber("r-perda", "padaria", "Peças do balcão refrigerado", 320, -60, { status: "PERDA", perdaEm: em(-15), valorPerda: dec(320), perdaPorId: usuario.id });
  await receber("r-parcial", "clinica", "Projeto de renovação de ar", 2400, 6, { valorRecebido: dec(900) }); await recebimento("r-parcial", 900, -4);
  await receber("r-atraso", "clinica", "Troca de filtros da sala de coleta", 410, -30, { status: "RECEBIDO", dataRecebimento: em(-10), valorRecebido: dec(410) }); await recebimento("r-atraso", 410, -10);
  // recebidas do mesmo dia: servem ao lote das que não cabem
  for (const k of [1, 2]) { await receber(`r-paga${k}`, "restaurante", `Higienização de split, sala ${k}`, 150 * k, -40, { status: "RECEBIDO", dataRecebimento: em(-40), valorRecebido: dec(150 * k), formaPagamento: "PIX" }); await recebimento(`r-paga${k}`, 150 * k, -40); }
  // um lançamento em 3 parcelas
  await receber("r-lanc", "padaria", "Câmara de resfriamento", 4500, -10, { status: "PARCELADO", categoriaId: avulsos });
  for (const k of [1, 2, 3]) await receber(`r-parc${k}`, "padaria", "Câmara de resfriamento", 1500, -10 + 30 * (k - 1), { lancamentoId: id("r-lanc"), parcelaNumero: k, parcelaTotal: 3, centroCustoId: id("instalacoes"), codigoReferencia: "REF-72" });
  // uma receita que se repete, 4 vezes
  await prisma.contaReceberRecorrencia.create({ data: { id: id("r-rec"), empresaId, clienteId: id("clinica"), descricao: "Climatizador locado", valor: dec(380), categoriaId: contratos, contaBancariaId: banco, formaPagamento: "BOLETO", diaVencimento: noMes(0, 20).getUTCDate(), primeiroVencimento: noMes(0, 20), competenciaInicial: noMes(0, 1), ocorrencias: 4, criadoPorId: usuario.id } });
  for (const k of [1, 2, 3, 4]) { const v = noMes(k - 1, 20); await receber(`r-rec${k}`, "clinica", "Climatizador locado", 380, 0, { dataVencimento: v, dataCompetencia: new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), 1)), categoriaId: contratos, recorrenciaId: id("r-rec"), recorrenciaNumero: k }); }

  /* ── contas a pagar ── */
  n = 7000;
  const pagar = (k: string, descricao: string, valor: number, dias: number, x: Partial<Prisma.ContaPagarUncheckedCreateInput> = {}) => prisma.contaPagar.create({
    data: { id: id(k), empresaId, fornecedorId: id("locadora"), fornecedor: "Locadora Rota Livre", numero: `CP-${++n}`, descricao, valorTotal: dec(valor), saldoRestante: dec(valor), status: "PENDENTE", dataVencimento: em(dias), formaPagamento: "BOLETO", categoriaId: materiais, contaBancariaId: banco, dataCompetencia: dia(dias - 20), criadoPorId: usuario.id, ...x },
  });
  const paga = async (k: string, valor: number, data: Date) => prisma.pagamentoContaPagar.create({ data: { contaPagarId: id(k), valor: dec(valor), dataPagamento: data, formaPagamento: "PIX", contaBancariaId: banco, usuarioId: usuario.id } });
  await pagar("p-vencida", "Locação da plataforma elevatória", 860, -11, { centroCustoId: id("instalacoes"), codigoReferencia: "REF-81" });
  await pagar("p-semconta", "Frete de condensadoras", 240, -4, { contaBancariaId: null, formaPagamento: null });
  await pagar("p-avencer", "Revisão do furgão", 1100, 13, { centroCustoId: id("manutencao") });
  await pagar("p-lote1", "Pedágio da equipe norte", 95, 14); await pagar("p-lote2", "Pedágio da equipe sul", 88, 15);
  await pagar("p-anexo", "Aluguel do andaime", 430, 8, { categoriaId: aluguel, anexos: { create: { empresaId, nome: "contrato.pdf", tipo: "application/pdf", tamanho: 280, conteudo: PDF } } });
  await pagar("p-rateio", "Compra para duas frentes", 1200, 7, { rateios: { create: [{ empresaId, categoriaId: materiais, valor: dec(800), percentual: 66.6667, ordem: 0 }, { empresaId, categoriaId: combustivel, valor: dec(400), percentual: 33.3333, ordem: 1 }] } });
  for (const k of [1, 2]) { await pagar(`p-paga${k}`, `Lavagem do veículo ${k}`, 70 * k, -41, { status: "PAGO_TOTAL", valorPago: dec(70 * k), saldoRestante: dec(0), dataPagamento: em(-41), formaPagamento: "PIX" }); await paga(`p-paga${k}`, 70 * k, em(-41)); }
  await prisma.contaPagarRecorrencia.create({ data: { id: id("p-rec"), empresaId, descricao: "Rastreador da frota", fornecedorId: id("locadora"), favorecidoNome: "Locadora Rota Livre", categoriaId: combustivel, formaPagamento: "BOLETO", contaBancariaId: banco, diaVencimento: 22, valor: dec(130), inicioAno: noMes(0, 1).getUTCFullYear(), inicioMes: noMes(0, 1).getUTCMonth() + 1, ocorrencias: 4, frequencia: "MES", passo: 1, primeiroVencimento: noMes(0, 22), criadoPorId: usuario.id } });
  for (const k of [1, 2, 3, 4]) { const v = noMes(k - 1, 22); await pagar(`p-rec${k}`, "Rastreador da frota", 130, 0, { dataVencimento: v, categoriaId: combustivel, recorrenciaId: id("p-rec"), recorrenciaNumero: k, refAno: v.getUTCFullYear(), refMes: v.getUTCMonth() + 1 }); }
  // o furgão em 30 parcelas: as que venceram estão pagas. É o que faz a lista ter mais de uma página
  for (let k = 1; k <= 30; k++) {
    const v = noMes(k - 25, 15), pg = v < em(0), chave = `p-parc${k}`;
    await pagar(chave, "Financiamento do furgão", 980, 0, { ...(k > 1 && { lancamentoId: id("p-parc1") }), parcelaNumero: k, parcelaTotal: 30, dataVencimento: v, categoriaId: combustivel, ...(pg && { status: "PAGO_TOTAL", valorPago: dec(980), saldoRestante: dec(0), dataPagamento: v }) });
    if (k === 1) await prisma.contaPagar.update({ where: { id: id(chave) }, data: { lancamentoId: id(chave) } }); // a 1ª parcela é o lançamento
    if (pg) await paga(chave, 980, v);
  }
  const r = await prisma.contaReceber.count({ where: { id: MEU } }), p = await prisma.contaPagar.count({ where: { id: MEU } });
  console.log(`Semente A: ${r} contas a receber e ${p} a pagar.`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
