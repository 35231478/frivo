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
import { carregarConfigInter, consultarBoletoInter } from "@/lib/inter-api";
import { ErroConta, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import {
  codigosDaConsulta, conferenciaDaSituacao, dataDoPagamento, partesDoRecebimento, situacaoDaConsulta, valorRecebidoDaConsulta, type Conferencia,
} from "@/lib/financeiro/boleto-situacao";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { registrarConversaComBanco } from "@/lib/financeiro/integracao-avisos-server";

/**
 * A conta bancária onde o dinheiro do boleto do Inter entra: a ligada em "Emite boleto" (cadastro de contas
 * bancárias); sem ela, a cadastrada com o número da conta corrente da integração; sem ela, a única conta ativa do
 * banco Inter (código 077 ou "inter" no nome). Nenhuma (ou mais de uma sem o número): null, e vale a conta bancária
 * da própria conta a receber, como antes.
 */
export async function contaBancariaDoInter(empresaId: string): Promise<string | null> {
  const so = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
  const [integ, contas] = await Promise.all([
    prisma.integracaoInter.findUnique({ where: { empresaId }, select: { contaCorrente: true, contaBancariaId: true } }),
    prisma.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true, banco: true, conta: true, codigoBanco: true } }),
  ]);
  if (integ?.contaBancariaId && contas.some((c) => c.id === integ.contaBancariaId)) return integ.contaBancariaId;
  const numero = so(integ?.contaCorrente);
  const pelaConta = numero ? contas.filter((c) => so(c.conta) === numero) : [];
  if (pelaConta.length === 1) return pelaConta[0].id;
  const doInter = contas.filter((c) => c.codigoBanco === "077" || (!c.codigoBanco && /\binter\b/i.test(`${c.banco ?? ""} ${c.nome}`)));
  return doInter.length === 1 ? doInter[0].id : null;
}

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
      boletoId: true, boletoStatus: true, boletoNossoNumero: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true, boletoPixCopiaECola: true,
    },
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
    // O Pix só do boleto em aberto (o cliente não recebe código de boleto pago ou cancelado)
    ...(!conta.boletoPixCopiaECola && cod.pixCopiaECola && conferencia === "EM_ABERTO" ? { boletoPixCopiaECola: cod.pixCopiaECola } : {}),
  };
  if (Object.keys(faltando).length) {
    await prisma.contaReceber.update({ where: { id: conta.id }, data: faltando });
    mudou = true;
  }

  // Conta cancelada não é mexida pelo banco; já paga só acerta a situação do boleto
  if (conta.status === "CANCELADO") return { conferencia, situacaoBanco, mudou };

  if (conferencia === "PAGO" && conta.boletoStatus !== "PAGO") {
    // O valor que o banco recebeu (com juros e multa, ou com desconto), no dia que ele informou, na conta do Inter
    const partes = partesDoRecebimento(saldoDaConta(conta), valorRecebidoDaConsulta(det));
    const contaBancariaId = await contaBancariaDoInter(empresaId);
    try {
      await prisma.$transaction((tx) => registrarRecebimento(tx, {
        empresaId, contaId: conta.id, data: dataDoPagamento(det, reservaData), formaPagamento: "BOLETO", origem: "BOLETO", boletoPago: true,
        valor: partes.valor > 0 ? partes.valor : undefined, jurosMulta: partes.jurosMulta, desconto: partes.desconto, contaBancariaId,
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

const LOTE = 100;

/**
 * Confere os boletos ainda em aberto de uma empresa, dos mais antigos aos mais novos, em lotes (o que
 * continua em aberto não é visto de novo na mesma rodada). Para em `limite` boletos ou no `prazo`
 * (Date.now() máximo); `completo` diz se chegou ao fim.
 */
export async function conferirBoletosEmAberto(empresaId: string, o: { limite?: number; prazo?: number } = {}) {
  const limite = o.limite ?? 200;
  let total = 0, pagos = 0, cancelados = 0, erros = 0;
  let ultimaCausa: string | null = null;
  // Os já vistos nesta rodada ficam de fora (os que seguem em aberto continuam EMITIDO)
  const vistos: string[] = [];
  let completo = false;
  while (total < limite && (!o.prazo || Date.now() < o.prazo)) {
    const lote: { id: string }[] = await prisma.contaReceber.findMany({
      where: { empresaId, boletoStatus: "EMITIDO", boletoId: { not: null }, excluidaEm: null, ...(vistos.length ? { id: { notIn: vistos } } : {}) },
      select: { id: true },
      orderBy: [{ boletoEmitidoEm: { sort: "asc", nulls: "first" } }, { id: "asc" }],
      take: Math.min(LOTE, limite - total),
    });
    if (!lote.length) { completo = true; break; }
    for (const c of lote) {
      if (o.prazo && Date.now() >= o.prazo) break;
      total++;
      vistos.push(c.id);
      try {
        const r = await conferirBoletoDaConta(empresaId, c.id);
        if (r.conferencia === null) { erros++; ultimaCausa = r.erro ?? ultimaCausa; }
        else if (r.mudou && r.conferencia === "PAGO") pagos++;
        else if (r.mudou && (r.conferencia === "CANCELADO" || r.conferencia === "VENCIDO")) cancelados++;
      } catch (e) { erros++; ultimaCausa = (e as Error)?.message || ultimaCausa; }
    }
  }
  // A tela de integração: nenhuma conferência deu certo = "Com erro" com a causa; alguma deu = some o erro
  if (total > 0) await registrarConversaComBanco(empresaId, erros === total ? ultimaCausa ?? "o banco não respondeu" : null);
  return { total, pagos, cancelados, erros, completo };
}

/**
 * Conferência automática (cron diário): todas as empresas com o Inter ligado e completo. Cobre o aviso
 * de pagamento que não chegou (webhook fora do ar, URL errada, banco sem reenviar). Cada empresa com a
 * própria credencial; uma empresa com erro não para as outras.
 */
export async function conferirBoletosDeTodasEmpresas(prazo = Date.now() + 240_000) {
  const integracoes = await prisma.integracaoInter.findMany({ where: { ativo: true }, select: { empresaId: true }, orderBy: { empresaId: "asc" } });
  const empresas: Record<string, Awaited<ReturnType<typeof conferirBoletosEmAberto>> | { erro: string }> = {};
  for (const { empresaId } of integracoes) {
    if (Date.now() >= prazo) { empresas[empresaId] = { erro: "sem tempo nesta rodada" }; continue; }
    try {
      const { ativo } = await carregarConfigInter(empresaId);
      if (!ativo) continue;
      empresas[empresaId] = await conferirBoletosEmAberto(empresaId, { limite: 2000, prazo });
    } catch (e) {
      empresas[empresaId] = { erro: (e as Error)?.message || "erro" };
    }
  }
  return empresas;
}
