/**
 * Conferência do boleto no banco: o ÚNICO caminho que muda a conta pelo que o Inter diz — usado pelo
 * webhook (o aviso só dispara a conferência, nunca vale como prova), pelo "Sincronizar boletos" e pelo
 * "Conferir no banco" da conta. A empresa vem sempre de quem chama.
 *
 *  - pago no banco: baixa pelo caminho único (registrarRecebimento), na data que o banco informou;
 *  - cancelado/expirado no banco: o boleto passa a Cancelado/Vencido;
 *  - códigos que o Inter ainda não tinha na emissão (nosso número, linha digitável) entram agora.
 */
import { prisma } from "@/lib/prisma";
import { consultarBoletoInter } from "@/lib/inter-api";
import { ErroConta, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { codigosDaConsulta, conferenciaDaSituacao, dataDoPagamento, situacaoDaConsulta, type Conferencia } from "@/lib/financeiro/boleto-situacao";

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
    select: { id: true, status: true, boletoId: true, boletoStatus: true, boletoNossoNumero: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true },
  });
  if (!conta?.boletoId) return { conferencia: null, situacaoBanco: null, mudou: false, erro: "Esta conta não tem boleto." };

  let det: any;
  try {
    det = await consultarBoletoInter(empresaId, conta.boletoId);
  } catch (e) {
    return { conferencia: null, situacaoBanco: null, mudou: false, erro: (e as Error)?.message || "Banco fora do ar." };
  }
  const situacaoBanco = situacaoDaConsulta(det) || null;
  const conferencia = conferenciaDaSituacao(situacaoBanco);
  let mudou = false;

  // Códigos que faltavam (só preenche o que está vazio: nunca troca o código de um boleto)
  const cod = codigosDaConsulta(det);
  const faltando = {
    ...(!conta.boletoNossoNumero && cod.nossoNumero ? { boletoNossoNumero: cod.nossoNumero } : {}),
    ...(!conta.boletoLinhaDigitavel && cod.linhaDigitavel ? { boletoLinhaDigitavel: cod.linhaDigitavel } : {}),
    ...(!conta.boletoCodigoBarras && cod.codigoBarras ? { boletoCodigoBarras: cod.codigoBarras } : {}),
  };
  if (Object.keys(faltando).length) {
    await prisma.contaReceber.update({ where: { id: conta.id }, data: faltando });
    mudou = true;
  }

  // Conta cancelada não é mexida pelo banco; já paga só acerta a situação do boleto
  if (conta.status === "CANCELADO") return { conferencia, situacaoBanco, mudou };

  if (conferencia === "PAGO" && conta.boletoStatus !== "PAGO") {
    try {
      await prisma.$transaction((tx) => registrarRecebimento(tx, {
        empresaId, contaId: conta.id, data: dataDoPagamento(det, reservaData), formaPagamento: "BOLETO", origem: "BOLETO", boletoPago: true,
      }), { timeout: 20_000 });
    } catch (e) {
      if (!(e instanceof ErroConta)) throw e;
      // Já recebida à mão (ou travada por outra regra): só o boleto passa a pago
      await prisma.contaReceber.updateMany({ where: { id: conta.id, empresaId, boletoStatus: { not: "PAGO" } }, data: { boletoStatus: "PAGO" } });
    }
    mudou = true;
  } else if ((conferencia === "CANCELADO" || conferencia === "VENCIDO") && conta.boletoStatus === "EMITIDO") {
    await prisma.contaReceber.update({ where: { id: conta.id }, data: { boletoStatus: conferencia } });
    mudou = true;
  }
  return { conferencia, situacaoBanco, mudou };
}

/** Confere os boletos ainda em aberto de uma empresa, dos mais antigos aos mais novos */
export async function conferirBoletosEmAberto(empresaId: string, limite = 200) {
  const contas = await prisma.contaReceber.findMany({
    where: { empresaId, boletoStatus: "EMITIDO", boletoId: { not: null }, excluidaEm: null },
    select: { id: true },
    orderBy: [{ boletoEmitidoEm: "asc" }, { id: "asc" }],
    take: limite,
  });
  let pagos = 0, cancelados = 0, erros = 0;
  for (const c of contas) {
    try {
      const r = await conferirBoletoDaConta(empresaId, c.id);
      if (r.conferencia === null) erros++;
      else if (r.mudou && r.conferencia === "PAGO") pagos++;
      else if (r.mudou && (r.conferencia === "CANCELADO" || r.conferencia === "VENCIDO")) cancelados++;
    } catch { erros++; }
  }
  return { total: contas.length, pagos, cancelados, erros };
}
