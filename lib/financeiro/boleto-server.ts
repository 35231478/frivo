/**
 * Emissão do boleto Inter de UMA conta a receber — o núcleo único da rota "Emitir boleto" (Contas a
 * Receber) e da rotina de faturamento dos contratos (PR3-B). A conta fica TRANCADA (FOR UPDATE)
 * enquanto o Inter responde: dois pedidos ao mesmo tempo (clique duplo, a tela e a rotina) não
 * emitem dois boletos — o segundo espera e encontra o boleto do primeiro.
 */
import { prisma } from "@/lib/prisma";
import { vencimentoOriginalAoTrocar } from "@/lib/financeiro/vencimento-original";
import { faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";
import { adaptadorDoBoleto, bancoDeEmissao } from "@/lib/bancos";
import type { AdaptadorBanco, BoletoEmitido, CodigosBoleto } from "@/lib/bancos/tipos";
import { statusReceberPeloVencimento } from "@/lib/financeiro-server";
import { enviarBoleto, type ResultadoEmail } from "@/lib/email";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { mensagemBoletoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { serieDaConta } from "@/lib/financeiro/serie";
import { ENCARGOS_FABRICA, encargosDaEmissao, type Encargos } from "@/lib/financeiro/boleto-encargos";
import { motivoSemBoleto } from "@/lib/financeiro/boleto-motivo";
import { emDuvida, pedidoConfirmadoNoAmbiente, type SituacaoPedido } from "@/lib/financeiro/boleto-pedido";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { textoDoCombinado } from "@/lib/bancos/itau-combinado";

export class ErroBoleto extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** O boleto não saiu agora e a rotina segue sozinha (só com a chave do pedido confirmado: lib/financeiro/boleto-pedido) */
export class BoletoEmEspera extends ErroBoleto {
  constructor(message: string, public situacao: SituacaoPedido) { super(message, 202); }
}
/** O banco leu e recusou o dado: vira pendência na hora, sem insistir (só com a chave da nova tentativa) */
export class BoletoRecusado extends ErroBoleto {
  constructor(message: string, status = 502) { super(message, status); }
}

// A regra é pura (a tela do lote usa a mesma): lib/financeiro/boleto-motivo
export { motivoSemBoleto } from "@/lib/financeiro/boleto-motivo";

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
  /** Só com a chave do pedido confirmado: a rotina seguindo o pedido de uma pessoa; quem clicou em "Tentar de novo" no
   * contrato; e a fatura que passa a "Boleto gerado" quando o boleto sair */
  daRotina?: boolean;
  insistir?: boolean;
  /** "Procurar no banco": só procura, nunca pede outro */
  soProcurar?: boolean;
  medicaoId?: string;
}

/** "Procurar no banco" numa conta que já não tem pedido em dúvida */
export const SEM_PROCURA = "Não há boleto desta conta para procurar. Atualize a página.";
/** As chaves da correção da emissão do Inter; a 2 e a 3 só valem com a 1 */
export interface ChavesInter { novaTentativa: boolean; fila: boolean }
/**
 * O pedido confirmado vale para esta emissão? null = não (chave desligada, a emissão de sempre). A conta com pedido em
 * dúvida no Inter não emite por outro banco antes da busca.
 */
async function chavesDoPedido(empresaId: string, contaId: string, banco: AdaptadorBanco): Promise<ChavesInter | null> {
  if (!pedidoConfirmadoNoAmbiente()) return null; // sem a chave geral, nenhuma consulta a mais
  const i = await prisma.integracaoInter.findUnique({ where: { empresaId }, select: { boletoConfirmar: true, boletoNovaTentativa: true, boletoFila: true } });
  if (!i?.boletoConfirmar) return null;
  if (banco.id !== "INTER") {
    const c = await prisma.contaReceber.findFirst({ where: { id: contaId, empresaId }, select: { boletoPedidoSituacao: true } });
    if (!emDuvida(c?.boletoPedidoSituacao)) {
      if (c?.boletoPedidoSituacao) await import("@/lib/financeiro/boleto-pedido-server").then((m) => m.largarPedido(empresaId, contaId));
      return null;
    }
  }
  return { novaTentativa: i.boletoNovaTentativa, fila: i.boletoFila };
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
  // O banco ligado da empresa (interface única, lib/bancos), pela conta de recebimento da conta (a do Itaú emite pelo
  // Itaú; sem conta ou outra: o primeiro ligado, o Inter de sempre); desligado ou com certificado vencido: a causa
  const daConta = await prisma.contaReceber.findFirst({ where: { id: contaId, empresaId }, select: { contaBancariaId: true } });
  const banco = await bancoDeEmissao(empresaId, daConta?.contaBancariaId);
  const bloqueio = await banco.bloqueioDeEmissao(empresaId);
  if (bloqueio) throw new ErroBoleto(bloqueio);
  // Multa e juros: os da empresa; outros valores só para quem pode mudar
  const enc = encargosDaEmissao(await encargosDaEmpresa(empresaId), { multaPercentual: o.multaPercentual, jurosPercentualMes: o.jurosPercentualMes }, o.podeMudarEncargos ?? false);
  if (!enc.ok) throw new ErroBoleto(enc.erro, enc.status);

  // [pedido-confirmado] Com a chave da empresa ligada, a emissão segue por outro arquivo; desligada, nada abaixo muda
  const chaves = await chavesDoPedido(empresaId, contaId, banco);
  if (chaves) {
    const { emitirComPedido } = await import("@/lib/financeiro/boleto-pedido-server");
    return emitirComPedido({ empresaId, contaId, o, banco: adaptadorDoBoleto("INTER"), encargos: enc.encargos, chaves });
  }
  if (o.soProcurar) throw new ErroBoleto(SEM_PROCURA);
  // [/pedido-confirmado]

  // O boleto que o banco já emitiu nesta chamada (se a gravação daqui falhar depois, ele não pode ficar órfão)
  const noBanco: { emitido: { boleto: BoletoEmitido; vencimento: string } | null } = { emitido: null };
  let emitida;
  try {
  emitida = await prisma.$transaction(async (tx) => {
    const [trava] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM contas_receber WHERE id = ${contaId} AND empresa_id = ${empresaId} FOR UPDATE`;
    if (!trava) throw new ErroBoleto("Conta não encontrada", 404);
    const conta = await tx.contaReceber.findFirst({ where: { id: contaId, empresaId, excluidaEm: null }, include: { cliente: true, recorrencia: { select: { ocorrencias: true } }, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true } } } });
    if (!conta) throw new ErroBoleto("Conta não encontrada", 404);
    const motivo = motivoSemBoleto(conta);
    if (motivo) throw new ErroBoleto(motivo);

    const cli = conta.cliente;
    if (!cli) throw new ErroBoleto(MSG_SEM_CLIENTE);
    // Nada de endereço inventado: faltando dado do pagador, o boleto não sai e a pessoa sabe o que completar
    const faltas = faltasDoPagador({ nome: nomeExibido(cli), cpfCnpj: conta.clienteCnpj ?? cli.cpfCnpj ?? "", cep: cli.cep, endereco: cli.endereco, cidade: cli.cidade, uf: cli.estado });
    if (faltas.length) throw new ErroBoleto(textoFaltasDoPagador(faltas));
    const vencimento = (o.vencimento || (conta.dataVencimento ? chaveDiaCivil(conta.dataVencimento) : "")) || chaveHojeBR(7);
    let boleto;
    try {
      boleto = await banco.emitir(empresaId, {
        seuNumero: conta.numero.replace(/\D/g, "").slice(-15) || conta.id.slice(-15),
        // O que falta receber (baixa parcial já descontada); parcela = o valor dela
        valorNominal: saldoDaConta(conta),
        dataVencimento: vencimento,
        // Parcela: "Parcela 2/3" na frente do que a pessoa escreveu (o cliente vê de qual parcela é); ocorrência da
        // repetição: "Cobrança 5/12"
        mensagem: mensagemBoletoDaConta(serieDaConta(conta), o.mensagem),
        descontoValor: o.descontoValor,
        multaPercentual: enc.encargos.multaPercentual,
        jurosPercentualMes: enc.encargos.jurosPercentualMes,
        pagador: {
          nome: nomeExibido(cli),
          cpfCnpj: conta.clienteCnpj ?? cli.cpfCnpj ?? "",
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
      throw new ErroBoleto((e as Error)?.message || "Não foi possível emitir o boleto. Tente de novo.", 502);
    }
    noBanco.emitido = { boleto, vencimento };
    // Itaú: o combinado fica no evento, para o PDF que o Frivo monta e para a baixa (no Inter, o evento é o de sempre)
    const combinado = banco.id === "ITAU"
      ? textoDoCombinado({ ...enc.encargos, descontoValor: o.descontoValor, vencimento, mensagem: mensagemBoletoDaConta(serieDaConta(conta), o.mensagem) }) : "";
    const atualizada = await tx.contaReceber.update({ where: { id: contaId }, data: dadosDoBoletoEmitido(banco, boleto, vencimento), select: SELECAO_EMITIDA });
    await registrarEventoCR({
      empresaId, contaReceberId: contaId, tipo: "BOLETO_EMITIDO",
      detalhe: `${banco.nome} · vence ${formatarData(vencimento)}${o.usuarioId ? "" : " · pela rotina do contrato"}${combinado}`, usuarioId: o.usuarioId,
    }, tx);
    return atualizada;
  }, { timeout: 45_000, maxWait: 45_000 });
  } catch (e) {
    // O banco emitiu e a gravação daqui falhou (tempo da transação, queda do banco de dados): o boleto não fica órfão
    const orfao = noBanco.emitido;
    if (!orfao) throw e;
    emitida = await salvarOuCancelarOrfao(banco, empresaId, contaId, orfao.boleto, orfao.vencimento, o.usuarioId, e);
  }

  const email: ResultadoEmail = await enviarBoleto(contaId).catch((e) => ({ ok: false, erro: (e as Error)?.message ?? "Erro no envio." }));
  return { conta: emitida, email };
}

export const SELECAO_EMITIDA = { id: true, boletoId: true, boletoNossoNumero: true, boletoCodigoBarras: true, boletoLinhaDigitavel: true, boletoPixCopiaECola: true, boletoEmitidoEm: true, boletoVencimento: true } as const;
export const dadosDoBoletoEmitido = (banco: AdaptadorBanco, b: BoletoEmitido, vencimento: string) => ({
  boletoBanco: banco.id,
  boletoId: b.codigoSolicitacao, boletoNossoNumero: b.nossoNumero, boletoCodigoBarras: b.codigoBarras, boletoLinhaDigitavel: b.linhaDigitavel,
  boletoPixCopiaECola: b.pixCopiaECola,
  // Só o banco que informa o txid (Itaú): na emissão do Inter, a gravação é a mesma de sempre
  ...(b.txid !== undefined ? { boletoTxid: b.txid } : {}),
  boletoStatus: "EMITIDO" as const, boletoEmitidoEm: new Date(), boletoVencimento: new Date(vencimento),
});

/**
 * Boleto órfão: o banco emitiu, mas a gravação na transação falhou. Primeiro tenta gravar de novo, fora da
 * transação (só se a conta continuar sem boleto). Não deu: cancela no banco, para o cliente não receber um
 * boleto que o sistema não conhece. Nem isso: a mensagem traz o código no banco para cancelar à mão.
 */
async function salvarOuCancelarOrfao(banco: AdaptadorBanco, empresaId: string, contaId: string, boleto: BoletoEmitido, vencimento: string, usuarioId: string | null, causa: unknown) {
  console.error("[boleto] o banco emitiu e a gravação falhou", { contaId, codigoSolicitacao: boleto.codigoSolicitacao, causa: (causa as Error)?.message });
  try {
    const r = await prisma.contaReceber.updateMany({
      where: { id: contaId, empresaId, OR: [{ boletoId: null }, { boletoStatus: { notIn: ["EMITIDO", "PAGO"] } }] },
      data: dadosDoBoletoEmitido(banco, boleto, vencimento),
    });
    if (r.count === 1) {
      await registrarEventoCR({ empresaId, contaReceberId: contaId, tipo: "BOLETO_EMITIDO", detalhe: `${banco.nome} · vence ${formatarData(vencimento)}`, usuarioId }).catch(() => {});
      return prisma.contaReceber.findUniqueOrThrow({ where: { id: contaId }, select: SELECAO_EMITIDA });
    }
  } catch { /* segue para cancelar no banco */ }
  try {
    await banco.cancelar(empresaId, boleto.codigoSolicitacao, "Falha ao gravar no sistema");
  } catch {
    throw new ErroBoleto(`O banco emitiu o boleto, mas o sistema não conseguiu gravar nem cancelar. Cancele no Internet Banking do ${banco.id === "INTER" ? "Inter" : banco.nome} o boleto de código ${boleto.codigoSolicitacao} antes de emitir de novo.`, 500);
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
      await adaptadorDoBoleto(conta.boletoBanco).alterarVencimento(empresaId, conta.boletoId!, vencimento);
    } catch (e) {
      throw new ErroBoleto((e as Error)?.message || "O banco recusou a alteração.", 502);
    }
    // Códigos novos (o vencimento entra no código de barras); banco sem resposta: ficam os de antes até a conferência
    let codigos: CodigosBoleto | null = null;
    const bancoDoBoleto = adaptadorDoBoleto(conta.boletoBanco);
    try { codigos = bancoDoBoleto.ler(await bancoDoBoleto.consultar(empresaId, conta.boletoId!)).codigos; } catch { /* segue */ }
    // Itaú: sem os códigos novos, os antigos (do outro vencimento) saem, e a conferência preenche os certos. O PDF do
    // Itaú é montado com eles; o do Inter vem pronto do banco
    const apagarAntigos = bancoDoBoleto.id === "ITAU" && !codigos?.linhaDigitavel;

    const nova = new Date(`${vencimento}T00:00:00.000Z`);
    const antes = conta.boletoVencimento ?? conta.dataVencimento;
    const atualizada = await tx.contaReceber.update({
      where: { id: contaId },
      data: {
        boletoVencimento: nova,
        dataVencimento: nova,
        ...vencimentoOriginalAoTrocar(conta, nova),
        status: statusReceberPeloVencimento(conta.status, nova),
        ...(apagarAntigos ? { boletoLinhaDigitavel: null, boletoCodigoBarras: null } : {}),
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
