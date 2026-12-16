/**
 * O adaptador do Banco Inter: delega tudo ao cliente que já emite em produção (lib/inter-api.ts) e às regras de
 * leitura de sempre (lib/financeiro/boleto-situacao.ts). Nada do comportamento do Inter muda aqui: mesma credencial,
 * mesmas chamadas, mesmas mensagens.
 */
import { prisma } from "@/lib/prisma";
import {
  alterarVencimentoBoletoInter, baixarPdfBoletoInter, cancelarBoletoInter, carregarConfigInter, consultarBoletoInter, emitirBoletoInter,
} from "@/lib/inter-api";
import { codigosDaConsulta, conferenciaDaSituacao, dataDoPagamento, situacaoDaConsulta, valorRecebidoDaConsulta } from "@/lib/financeiro/boleto-situacao";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { formatarData } from "@/lib/utils";
import type { AdaptadorBanco } from "@/lib/bancos/tipos";

/** A frase de sempre (a rotina dos contratos reconhece pelo começo) */
export const TEXTO_INTER_DESLIGADO = "Integração com o Banco Inter não está configurada/ativa.";

/**
 * A conta bancária onde o dinheiro do boleto do Inter entra: a ligada na integração; sem ela, a cadastrada com o
 * número da conta corrente da integração; sem ela, a única conta ativa do banco Inter (código 077 ou "inter" no nome).
 * Nenhuma (ou mais de uma sem o número): null, e vale a conta bancária da própria conta a receber.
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

export const adaptadorInter: AdaptadorBanco = {
  id: "INTER",
  nome: "Banco Inter",
  async ativo(empresaId) {
    return (await carregarConfigInter(empresaId)).ativo;
  },
  async bloqueioDeEmissao(empresaId) {
    const { ativo, config } = await carregarConfigInter(empresaId);
    if (!ativo) return TEXTO_INTER_DESLIGADO;
    // Certificado vencido: o banco recusaria a conexão com um erro técnico; aqui a causa e o caminho
    const cert = situacaoDoCertificadoPem(config?.certificado);
    if (cert?.vencido) return `O certificado do Banco Inter venceu em ${formatarData(cert.validoAte)}: envie o novo em Configurações › Banco Inter.`;
    return null;
  },
  emitir: (empresaId, d) => emitirBoletoInter(empresaId, d),
  consultar: (empresaId, boletoId) => consultarBoletoInter(empresaId, boletoId),
  ler(det: any) {
    const situacaoBanco = situacaoDaConsulta(det);
    return {
      situacaoBanco,
      conferencia: conferenciaDaSituacao(situacaoBanco || null),
      codigos: codigosDaConsulta(det),
      dataPagamento: (reserva) => dataDoPagamento(det, reserva),
      valorRecebido: valorRecebidoDaConsulta(det),
    };
  },
  cancelar: (empresaId, boletoId, motivo) => cancelarBoletoInter(empresaId, boletoId, motivo),
  alterarVencimento: (empresaId, boletoId, vencimento) => alterarVencimentoBoletoInter(empresaId, boletoId, vencimento),
  pdf: (empresaId, boletoId) => baixarPdfBoletoInter(empresaId, boletoId),
  contaDeRecebimento: contaBancariaDoInter,
  async empresasLigadas() {
    const r = await prisma.integracaoInter.findMany({ where: { ativo: true }, select: { empresaId: true }, orderBy: { empresaId: "asc" } });
    return r.map((i) => i.empresaId);
  },
};
