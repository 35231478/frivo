/**
 * Conferência do boleto no banco: o ÚNICO caminho que muda a conta pelo que o Inter diz — usado pelo
 * webhook (o aviso só dispara a conferência, nunca vale como prova), pelo "Sincronizar boletos" e pelo
 * "Conferir no banco" da conta. A empresa vem sempre de quem chama.
 *
 *  - pago no banco: baixa pelo caminho único (registrarRecebimento), na data que o banco informou;
 *  - pago no banco numa conta encerrada (cancelada, renegociada ou em perda): a conta não muda, o boleto passa a Pago, o
 *    histórico registra e o sino avisa uma vez. Reaberta, a conferência dá a baixa;
 *  - pago no banco com a conta já recebida à mão: idem (o cliente pode ter pago duas vezes);
 *  - cancelado/expirado no banco: o boleto passa a Cancelado/Vencido;
 *  - códigos que o Inter ainda não tinha na emissão (nosso número, linha digitável) entram agora.
 */
import { agendarJunto, agendarPush, comLoteDePush } from "@/lib/push/eventos";
import { notificarBoletoSemBaixa, notificarRecebimento } from "@/lib/push/eventos-financeiro";
import { prisma } from "@/lib/prisma";
import { adaptadorDoBoleto, adaptadores } from "@/lib/bancos";
import type { IdBancoCobranca } from "@/lib/bancos/registro";
import { ErroConta, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { type Conferencia } from "@/lib/financeiro/boleto-situacao";
import { partesDoBoletoPago } from "@/lib/financeiro/boleto-problema";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { descontoCombinadoItau } from "@/lib/bancos/itau";
import { voltarFaturaSemBoleto } from "@/lib/financeiro/fatura-boleto-server";
import { contaEncerrada } from "@/lib/financeiro/boleto-problema";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { confirmarQuitadas } from "@/lib/financeiro/confirmacao-pagamento";
import { registrarConversaComBanco } from "@/lib/financeiro/integracao-avisos-server";

/** A conta bancária onde o dinheiro do boleto do Inter entra (mudou para o adaptador do Inter; o nome de sempre fica) */
export { contaBancariaDoInter } from "@/lib/bancos/inter";

export interface ResultadoConferencia {
  /** null = não deu para consultar o banco (fora do ar, sem integração, conta sem boleto) */
  conferencia: Conferencia | null;
  situacaoBanco: string | null;
  /** A conta mudou (baixa, situação ou códigos) */
  mudou: boolean;
  erro?: string;
}

/**
 * Confere UMA conta. `reservaData` é a data usada quando o banco não informa o dia do pagamento
 * (a do aviso do webhook, ou hoje).
 */
export async function conferirBoletoDaConta(empresaId: string, contaId: string, reservaData = new Date()): Promise<ResultadoConferencia> {
  const conta = await prisma.contaReceber.findFirst({
    where: { id: contaId, empresaId, excluidaEm: null },
    select: {
      id: true, status: true, valor: true, valorRecebido: true,
      boletoId: true, boletoBanco: true, boletoStatus: true, boletoNossoNumero: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true, boletoPixCopiaECola: true, boletoTxid: true,
      recebimentos: { where: { origem: "BOLETO" }, select: { id: true }, take: 1 },
    },
  });
  if (!conta?.boletoId) return { conferencia: null, situacaoBanco: null, mudou: false, erro: "Esta conta não tem boleto." };

  // O banco que emitiu este boleto (vazio = Inter, os de antes)
  const banco = adaptadorDoBoleto(conta.boletoBanco);
  let leitura: ReturnType<typeof banco.ler>;
  try {
    leitura = banco.ler(await banco.consultar(empresaId, conta.boletoId));
  } catch (e) {
    return { conferencia: null, situacaoBanco: null, mudou: false, erro: (e as Error)?.message || "Banco fora do ar." };
  }
  const situacaoBanco = leitura.situacaoBanco || null;
  const conferencia = leitura.conferencia;
  let mudou = false;

  // Códigos que faltavam (só preenche o que está vazio: nunca troca o código de um boleto)
  const cod = leitura.codigos;
  const faltando = {
    ...(!conta.boletoNossoNumero && cod.nossoNumero ? { boletoNossoNumero: cod.nossoNumero } : {}),
    ...(!conta.boletoLinhaDigitavel && cod.linhaDigitavel ? { boletoLinhaDigitavel: cod.linhaDigitavel } : {}),
    ...(!conta.boletoCodigoBarras && cod.codigoBarras ? { boletoCodigoBarras: cod.codigoBarras } : {}),
    // O Pix só do boleto em aberto (o cliente não recebe código de boleto pago ou cancelado)
    ...(!conta.boletoPixCopiaECola && cod.pixCopiaECola && conferencia === "EM_ABERTO" ? { boletoPixCopiaECola: cod.pixCopiaECola } : {}),
    ...(!conta.boletoTxid && cod.txid ? { boletoTxid: cod.txid } : {}),
  };
  if (Object.keys(faltando).length) {
    await prisma.contaReceber.update({ where: { id: conta.id }, data: faltando });
    mudou = true;
  }

  // Conta encerrada não é mexida pelo banco: o dinheiro que entrou fica à vista, com um aviso só
  if (contaEncerrada(conta.status)) {
    if (conferencia === "PAGO") mudou = (await boletoPagoSemBaixa(empresaId, conta.id, leitura.valorRecebido ?? Number(conta.valor), leitura.dataPagamento(reservaData))) || mudou;
    return { conferencia, situacaoBanco, mudou };
  }

  // Já paga só acerta a situação do boleto; a reaberta com o boleto pago (sem baixa nenhuma do boleto) recebe agora
  const semBaixa = conta.boletoStatus === "PAGO" && (conta.status === "A_RECEBER" || conta.status === "ATRASADO") && !conta.recebimentos.length;
  if (conferencia === "PAGO" && (conta.boletoStatus !== "PAGO" || semBaixa)) {
    // O valor que o banco recebeu (com juros e multa, ou com desconto), no dia que ele informou, na conta do Inter
    const partes = partesDoBoletoPago(banco.id, saldoDaConta(conta), leitura.valorRecebido, banco.id === "ITAU" ? await descontoCombinadoItau(empresaId, conta.id) : 0);
    const contaBancariaId = await banco.contaDeRecebimento(empresaId);
    try {
      const r = await prisma.$transaction((tx) => registrarRecebimento(tx, {
        empresaId, contaId: conta.id, data: leitura.dataPagamento(reservaData), formaPagamento: "BOLETO", origem: "BOLETO", boletoPago: true,
        valor: partes.valor > 0 ? partes.valor : undefined, jurosMulta: partes.jurosMulta, desconto: partes.desconto, contaBancariaId,
      }), { timeout: 20_000 });
      // O aviso do escritório e, se a conta ficou quitada, a confirmação ao cliente (Confirmação de pagamento)
      agendarPush(() => notificarRecebimento(empresaId, r.recebimentoId));
      if (r.quitou) agendarJunto("confirmacao-pagamento", [conta.id], confirmarQuitadas);
    } catch (e) {
      if (!(e instanceof ErroConta)) throw e;
      // Já recebida à mão (ou travada por outra regra): só o boleto passa a pago, com registro e aviso (pode ser pagamento em dobro)
      await boletoPagoSemBaixa(empresaId, conta.id, leitura.valorRecebido ?? Number(conta.valor), leitura.dataPagamento(reservaData));
    }
    mudou = true;
  } else if ((conferencia === "CANCELADO" || conferencia === "VENCIDO") && conta.boletoStatus === "EMITIDO") {
    await prisma.contaReceber.update({ where: { id: conta.id }, data: { boletoStatus: conferencia } });
    await voltarFaturaSemBoleto(conta.id);
    mudou = true;
  }
  return { conferencia, situacaoBanco, mudou };
}

/** Uma vez por boleto: dois avisos do banco ao mesmo tempo não registram nem avisam em dobro */
async function boletoPagoSemBaixa(empresaId: string, contaId: string, valor: number, dia: Date): Promise<boolean> {
  const { count } = await prisma.contaReceber.updateMany({
    where: { id: contaId, empresaId, OR: [{ boletoStatus: null }, { boletoStatus: { not: "PAGO" } }] }, data: { boletoStatus: "PAGO" },
  });
  if (!count) return false;
  await registrarEventoCR({ empresaId, contaReceberId: contaId, tipo: "BOLETO_PAGO_ENCERRADA", detalhe: `${formatarMoeda(valor)} em ${formatarData(dia)}` });
  agendarPush(() => notificarBoletoSemBaixa(empresaId, contaId, valor));
  return true;
}

const LOTE = 100;

/**
 * Confere os boletos ainda em aberto de uma empresa, dos mais antigos aos mais novos, em lotes (o que
 * continua em aberto não é visto de novo na mesma rodada). Para em `limite` boletos ou no `prazo`
 * (Date.now() máximo); `completo` diz se chegou ao fim.
 */
export async function conferirBoletosEmAberto(empresaId: string, o: { limite?: number; prazo?: number } = {}) {
  const limite = o.limite ?? 200;
  let total = 0, pagos = 0, cancelados = 0, erros = 0;
  // Por banco (o boleto é conferido no banco que o emitiu; vazio = Inter): a falha vai para o cartão de cada um
  const porBanco = new Map<IdBancoCobranca, { total: number; erros: number; causa: string | null }>();
  // Os já vistos nesta rodada ficam de fora (os que seguem em aberto continuam EMITIDO)
  const vistos: string[] = [];
  let completo = false;
  // Muitos boletos pagos na mesma rodada: um resumo no celular, não um aviso por boleto
  await comLoteDePush(async () => { while (total < limite && (!o.prazo || Date.now() < o.prazo)) {
    const lote: { id: string; boletoBanco: string | null }[] = await prisma.contaReceber.findMany({
      where: { empresaId, boletoStatus: "EMITIDO", boletoId: { not: null }, excluidaEm: null, ...(vistos.length ? { id: { notIn: vistos } } : {}) },
      select: { id: true, boletoBanco: true },
      orderBy: [{ boletoEmitidoEm: { sort: "asc", nulls: "first" } }, { id: "asc" }],
      take: Math.min(LOTE, limite - total),
    });
    if (!lote.length) { completo = true; break; }
    for (const c of lote) {
      if (o.prazo && Date.now() >= o.prazo) break;
      total++;
      vistos.push(c.id);
      const id = adaptadorDoBoleto(c.boletoBanco).id;
      const b = porBanco.get(id) ?? { total: 0, erros: 0, causa: null };
      porBanco.set(id, b);
      b.total++;
      try {
        const r = await conferirBoletoDaConta(empresaId, c.id);
        if (r.conferencia === null) { erros++; b.erros++; b.causa = r.erro ?? b.causa; }
        else if (r.mudou && r.conferencia === "PAGO") pagos++;
        else if (r.mudou && (r.conferencia === "CANCELADO" || r.conferencia === "VENCIDO")) cancelados++;
      } catch (e) { erros++; b.erros++; b.causa = (e as Error)?.message || b.causa; }
    }
  } });
  // A tela de integração, por banco: nenhuma conferência deu certo = "Com erro" com a causa; alguma deu = some o erro
  for (const [banco, b] of porBanco) {
    const erro = b.erros === b.total ? b.causa ?? "o banco não respondeu" : null;
    if (banco === "INTER") await registrarConversaComBanco(empresaId, erro);
    else await registrarConversaComBanco(empresaId, erro, new Date(), banco);
  }
  return { total, pagos, cancelados, erros, completo };
}

/**
 * Conferência automática (cron diário): todas as empresas com o Inter ligado e completo. Cobre o aviso
 * de pagamento que não chegou (webhook fora do ar, URL errada, banco sem reenviar). Cada empresa com a
 * própria credencial; uma empresa com erro não para as outras.
 */
export async function conferirBoletosDeTodasEmpresas(prazo = Date.now() + 240_000) {
  // Todas as empresas com algum banco ligado (cada boleto é conferido no banco que o emitiu)
  const ligadas = new Set<string>();
  for (const a of adaptadores()) for (const e of await a.empresasLigadas()) ligadas.add(e);
  const empresas: Record<string, Awaited<ReturnType<typeof conferirBoletosEmAberto>> | { erro: string }> = {};
  // A lista começa em outra empresa a cada dia: quem ficou sem tempo ontem não fica de novo hoje
  const ordem = [...ligadas].sort(), inicio = Math.floor(Date.now() / 86_400_000) % (ordem.length || 1);
  for (const empresaId of [...ordem.slice(inicio), ...ordem.slice(0, inicio)]) {
    if (Date.now() >= prazo) { empresas[empresaId] = { erro: "sem tempo nesta rodada" }; continue; }
    try {
      let ativo = false;
      for (const a of adaptadores()) if (await a.ativo(empresaId)) { ativo = true; break; }
      if (!ativo) continue;
      empresas[empresaId] = await conferirBoletosEmAberto(empresaId, { limite: 2000, prazo });
    } catch (e) {
      empresas[empresaId] = { erro: (e as Error)?.message || "erro" };
    }
  }
  return empresas;
}
