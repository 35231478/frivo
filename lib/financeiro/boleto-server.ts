/**
 * Emissão do boleto Inter de UMA conta a receber — o núcleo único da rota "Emitir boleto" (Contas a
 * Receber) e da rotina de faturamento dos contratos (PR3-B). A conta fica TRANCADA (FOR UPDATE)
 * enquanto o Inter responde: dois pedidos ao mesmo tempo (clique duplo, a tela e a rotina) não
 * emitem dois boletos — o segundo espera e encontra o boleto do primeiro.
 */
import { prisma } from "@/lib/prisma";
import { vencimentoOriginalAoTrocar } from "@/lib/financeiro/vencimento-original";
import { emitirBoletoInter, carregarConfigInter, alterarVencimentoBoletoInter, consultarBoletoInter, cancelarBoletoInter, type BoletoEmitido } from "@/lib/inter-api";
import { codigosDaConsulta, faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { statusReceberPeloVencimento } from "@/lib/financeiro-server";
import { enviarBoleto, type ResultadoEmail } from "@/lib/email";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { camposDoConjunto, mensagemBoletoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { ENCARGOS_FABRICA, encargosDaEmissao, type Encargos } from "@/lib/financeiro/boleto-encargos";

export class ErroBoleto extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Por que a conta NÃO pode receber boleto (null = pode). Mesmas regras de sempre da rota. */
export function motivoSemBoleto(c: { status: string; boletoId?: string | null; boletoStatus?: string | null }): string | null {
  // F5: previsão não é cobrança — boleto só depois que a medição for aprovada e a conta liberada
  if (c.status === "PREVISTO") return "Esta conta ainda é uma PREVISÃO do contrato. Gere e aprove a medição do mês (a previsão vira a cobrança) antes de emitir o boleto.";
  if (c.status === "RECEBIDO" || c.status === "CANCELADO") return "Conta recebida/cancelada não emite boleto.";
  if (c.status === "PERDA") return "Conta em perda: reverta a perda antes de cobrar.";
  if (c.status === "RENEGOCIADO") return "Conta renegociada: cobre pelas contas novas da renegociação.";
  if (c.status === "PARCELADO") return "Conta parcelada: emita o boleto em cada parcela.";
  if (c.boletoId && (c.boletoStatus === "EMITIDO" || c.boletoStatus === "PAGO")) return "Já existe um boleto emitido para esta conta.";
  return null;
}

export interface OpcoesBoleto {
  /** Quem emitiu (null = a rotina automática) */
  usuarioId: string | null;
  vencimento?: string;
  mensagem?: string;
  descontoValor?: number;
  /** Diferentes do padrão da empresa: só com podeMudarEncargos (Financeiro › "Mudar multa e juros do boleto") */
  multaPercentual?: number;
  jurosPercentualMes?: number;
  podeMudarEncargos?: boolean;
}

/** A multa e os juros que a empresa cobra (sem configuração: o padrão de fábrica) */
export async function encargosDaEmpresa(empresaId: string): Promise<Encargos> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { boletoMultaPercentual: true, boletoJurosMesPercentual: true } });
  if (!c) return { ...ENCARGOS_FABRICA };
  return { multaPercentual: Number(c.boletoMultaPercentual), jurosPercentualMes: Number(c.boletoJurosMesPercentual) };
}

/**
 * Emite o boleto da conta (empresa da sessão ou do contrato) e manda o e-mail ao cliente (D6; a
 * função do e-mail confere a chave da empresa e a preferência do cliente). Erros: ErroBoleto.
 */
export async function emitirBoletoDaConta(empresaId: string, contaId: string, o: OpcoesBoleto) {
  const { ativo, config } = await carregarConfigInter(empresaId);
  if (!ativo) throw new ErroBoleto("Integração com o Banco Inter não está configurada/ativa.");
  // Certificado vencido: o banco recusaria a conexão com um erro técnico; aqui a causa e o caminho
  const cert = situacaoDoCertificadoPem(config?.certificado);
  if (cert?.vencido) throw new ErroBoleto(`O certificado do Banco Inter venceu em ${formatarData(cert.validoAte)}: envie o novo em Configurações › Banco Inter.`);
  // Multa e juros: os da empresa; outros valores só para quem pode mudar
  const enc = encargosDaEmissao(await encargosDaEmpresa(empresaId), { multaPercentual: o.multaPercentual, jurosPercentualMes: o.jurosPercentualMes }, o.podeMudarEncargos ?? false);
  if (!enc.ok) throw new ErroBoleto(enc.erro, enc.status);

  // O boleto que o banco já emitiu nesta chamada (se a gravação daqui falhar depois, ele não pode ficar órfão)
  const noBanco: { emitido: { boleto: BoletoEmitido; vencimento: string } | null } = { emitido: null };
  let emitida;
  try {
  emitida = await prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contas_receber WHERE id = ${contaId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroBoleto("Conta não encontrada", 404);
    const conta = await tx.contaReceber.findFirst({ where: { id: contaId, empresaId, excluidaEm: null }, include: { cliente: true, recorrencia: { select: { ocorrencias: true } } } });
    if (!conta) throw new ErroBoleto("Conta não encontrada", 404);
    const motivo = motivoSemBoleto(conta);
    if (motivo) throw new ErroBoleto(motivo);

    const cli = conta.cliente;
    // Nada de endereço inventado: faltando dado do pagador, o boleto não sai e a pessoa sabe o que completar
    const faltas = faltasDoPagador({ nome: cli.nomeFantasia ?? cli.nome, cpfCnpj: conta.clienteCnpj ?? cli.cpfCnpj, cep: cli.cep, endereco: cli.endereco, cidade: cli.cidade, uf: cli.estado });
    if (faltas.length) throw new ErroBoleto(textoFaltasDoPagador(faltas));
    const vencimento = (o.vencimento || (conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : "")) || chaveHojeBR(7);
    let boleto;
    try {
      boleto = await emitirBoletoInter(empresaId, {
        seuNumero: conta.numero.replace(/\D/g, "").slice(-15) || conta.id.slice(-15),
        // O que falta receber (baixa parcial já descontada); parcela = o valor dela
        valorNominal: saldoDaConta(conta),
        dataVencimento: vencimento,
        // Parcela: "Parcela 2/3" na frente do que a pessoa escreveu (o cliente vê de qual parcela é); ocorrência da
        // repetição: "Cobrança 5/12"
        mensagem: mensagemBoletoDaConta(camposDoConjunto(conta), o.mensagem),
        descontoValor: o.descontoValor,
        multaPercentual: enc.encargos.multaPercentual,
        jurosPercentualMes: enc.encargos.jurosPercentualMes,
        pagador: {
          nome: cli.nomeFantasia ?? cli.nome,
          cpfCnpj: conta.clienteCnpj ?? cli.cpfCnpj,
          tipoPessoa: cli.tipoPessoa === "FISICA" ? "FISICA" : "JURIDICA",
          cep: cli.cep ?? undefined,
          endereco: cli.endereco ?? undefined,
          numero: cli.numero ?? undefined,
          bairro: cli.bairro ?? undefined,
          cidade: cli.cidade ?? undefined,
          uf: cli.estado ?? undefined,
        },
      });
    } catch (e) {
      throw new ErroBoleto((e as Error)?.message || "Erro ao emitir boleto.", 502);
    }
    noBanco.emitido = { boleto, vencimento };
    const atualizada = await tx.contaReceber.update({ where: { id: contaId }, data: dadosDoBoletoEmitido(boleto, vencimento), select: SELECAO_EMITIDA });
    await registrarEventoCR({
      empresaId, contaReceberId: contaId, tipo: "BOLETO_EMITIDO",
      detalhe: `Banco Inter · vence ${formatarData(vencimento)}${o.usuarioId ? "" : " · pela rotina do contrato"}`, usuarioId: o.usuarioId,
    }, tx);
    return atualizada;
  }, { timeout: 45_000, maxWait: 45_000 });
  } catch (e) {
    // O banco emitiu e a gravação daqui falhou (tempo da transação, queda do banco de dados): o boleto não fica órfão
    const orfao = noBanco.emitido;
    if (!orfao) throw e;
    emitida = await salvarOuCancelarOrfao(empresaId, contaId, orfao.boleto, orfao.vencimento, o.usuarioId, e);
  }

  const email: ResultadoEmail = await enviarBoleto(contaId).catch((e) => ({ ok: false, erro: (e as Error)?.message ?? "Erro no envio." }));
  return { conta: emitida, email };
}

const SELECAO_EMITIDA = { id: true, boletoId: true, boletoNossoNumero: true, boletoCodigoBarras: true, boletoLinhaDigitavel: true, boletoPixCopiaECola: true, boletoEmitidoEm: true, boletoVencimento: true } as const;
const dadosDoBoletoEmitido = (b: BoletoEmitido, vencimento: string) => ({
  boletoId: b.codigoSolicitacao, boletoNossoNumero: b.nossoNumero, boletoCodigoBarras: b.codigoBarras, boletoLinhaDigitavel: b.linhaDigitavel,
  boletoPixCopiaECola: b.pixCopiaECola,
  boletoStatus: "EMITIDO" as const, boletoEmitidoEm: new Date(), boletoVencimento: new Date(vencimento),
});

/**
 * Boleto órfão: o banco emitiu, mas a gravação na transação falhou. Primeiro tenta gravar de novo, fora da
 * transação (só se a conta continuar sem boleto). Não deu: cancela no banco, para o cliente não receber um
 * boleto que o sistema não conhece. Nem isso: a mensagem traz o código no banco para cancelar à mão.
 */
async function salvarOuCancelarOrfao(empresaId: string, contaId: string, boleto: BoletoEmitido, vencimento: string, usuarioId: string | null, causa: unknown) {
  console.error("[boleto] o banco emitiu e a gravação falhou", { contaId, codigoSolicitacao: boleto.codigoSolicitacao, causa: (causa as Error)?.message });
  try {
    const r = await prisma.contaReceber.updateMany({
      where: { id: contaId, empresaId, OR: [{ boletoId: null }, { boletoStatus: { notIn: ["EMITIDO", "PAGO"] } }] },
      data: dadosDoBoletoEmitido(boleto, vencimento),
    });
    if (r.count === 1) {
      await registrarEventoCR({ empresaId, contaReceberId: contaId, tipo: "BOLETO_EMITIDO", detalhe: `Banco Inter · vence ${formatarData(vencimento)}`, usuarioId }).catch(() => {});
      return prisma.contaReceber.findUniqueOrThrow({ where: { id: contaId }, select: SELECAO_EMITIDA });
    }
  } catch { /* segue para cancelar no banco */ }
  try {
    await cancelarBoletoInter(empresaId, boleto.codigoSolicitacao, "Falha ao gravar no sistema");
  } catch {
    throw new ErroBoleto(`O banco emitiu o boleto, mas o sistema não conseguiu gravar nem cancelar. Cancele no Internet Banking do Inter o boleto de código ${boleto.codigoSolicitacao} antes de emitir de novo.`, 500);
  }
  throw new ErroBoleto("O banco emitiu o boleto, mas o sistema não conseguiu gravar. O boleto foi cancelado no banco: emita de novo.", 500);
}

/** Por que o vencimento do boleto NÃO pode mudar (null = pode). `vencimento` = AAAA-MM-DD */
export function motivoNaoAlterarVencimento(c: { status: string; boletoId?: string | null; boletoStatus?: string | null; boletoVencimento?: Date | string | null }, vencimento: string, hoje: string): string | null {
  if (!c.boletoId || c.boletoStatus !== "EMITIDO") return "Só boleto emitido e em aberto muda de vencimento.";
  if (c.status !== "A_RECEBER" && c.status !== "ATRASADO") return "Conta recebida, cancelada ou fora de cobrança.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento) || Number.isNaN(new Date(`${vencimento}T12:00:00Z`).getTime())) return "Vencimento inválido.";
  if (vencimento < hoje) return "O vencimento novo não pode ser antes de hoje.";
  if (c.boletoVencimento && chaveDiaCivil(c.boletoVencimento) === vencimento) return "O boleto já vence nesse dia.";
  return null;
}

/**
 * Muda o vencimento do boleto no banco (sem cancelar e emitir outro). A conta fica trancada enquanto o
 * banco responde; o vencimento da conta acompanha (e o A vencer/Vencida dela), e os códigos são lidos
 * de novo (o vencimento entra no código de barras). Erros: ErroBoleto.
 */
export async function alterarVencimentoDoBoleto(empresaId: string, contaId: string, vencimento: string, usuarioId: string | null) {
  return prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contas_receber WHERE id = ${contaId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroBoleto("Conta não encontrada", 404);
    const conta = await tx.contaReceber.findFirst({ where: { id: contaId, empresaId, excluidaEm: null } });
    if (!conta) throw new ErroBoleto("Conta não encontrada", 404);
    const motivo = motivoNaoAlterarVencimento(conta, vencimento, chaveHojeBR());
    if (motivo) throw new ErroBoleto(motivo);

    try {
      await alterarVencimentoBoletoInter(empresaId, conta.boletoId!, vencimento);
    } catch (e) {
      throw new ErroBoleto((e as Error)?.message || "O banco recusou a alteração.", 502);
    }
    // Códigos novos (o vencimento entra no código de barras); banco sem resposta: ficam os de antes até a conferência
    let codigos: ReturnType<typeof codigosDaConsulta> | null = null;
    try { codigos = codigosDaConsulta(await consultarBoletoInter(empresaId, conta.boletoId!)); } catch { /* segue */ }

    const nova = new Date(`${vencimento}T00:00:00.000Z`);
    const antes = conta.boletoVencimento ?? conta.dataVencimento;
    const atualizada = await tx.contaReceber.update({
      where: { id: contaId },
      data: {
        boletoVencimento: nova,
        dataVencimento: nova,
        ...vencimentoOriginalAoTrocar(conta, nova),
        status: statusReceberPeloVencimento(conta.status, nova),
        ...(codigos?.linhaDigitavel ? { boletoLinhaDigitavel: codigos.linhaDigitavel } : {}),
        ...(codigos?.codigoBarras ? { boletoCodigoBarras: codigos.codigoBarras } : {}),
        ...(codigos?.pixCopiaECola ? { boletoPixCopiaECola: codigos.pixCopiaECola } : {}),
      },
      select: { id: true, status: true, dataVencimento: true, boletoVencimento: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true, boletoPixCopiaECola: true },
    });
    await registrarEventoCR({
      empresaId, contaReceberId: contaId, tipo: "BOLETO_VENCIMENTO",
      detalhe: `${antes ? `de ${formatarData(antes)} ` : ""}para ${formatarData(vencimento)}`, usuarioId,
    }, tx);
    return atualizada;
  }, { timeout: 45_000, maxWait: 45_000 });
}
