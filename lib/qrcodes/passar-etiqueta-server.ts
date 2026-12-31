/**
 * PASSAR A ETIQUETA de um cadastro INATIVO para um equipamento ativo do mesmo local, pelo app (lib/tecnico/etiqueta-inativo).
 * Quem chama confere a permissão (a mesma de vincular etiqueta em campo) e o módulo; o contexto da execução, que a
 * atividade é de quem grava. Aqui:
 *  - a etiqueta só sai de equipamento INATIVO (de um ativo, continua valendo a regra "nunca tira": vincularQrcode);
 *  - o destino é ativo, do mesmo local do inativo e do local da OS;
 *  - a etiqueta que o destino já tinha fica livre, só se é a que a pessoa viu ao confirmar (sem sinal, o escritório pode
 *    ter mudado no meio: recusa e pede a leitura de novo);
 *  - tudo numa transação, com o Histórico do cadastro dos dois equipamentos e o da OS. Reenvio não repete.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { DO_APP } from "@/lib/colaborador/app";
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { fecharAvisoDeQrInativo } from "@/lib/equipamento/etiqueta-inativo-server";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { WHERE_QR_VALIDO } from "@/lib/qrcode-server";
import { lerValorQr, MSG_QR_NAO_RECONHECIDO } from "@/lib/tecnico/qr-campo";

export const ACAO_QR_PASSADA = "Etiqueta QR passada para outro equipamento";
export const MSG_ETIQUETA_MUDOU = "A etiqueta mudou de equipamento. Escanear de novo.";
export const MSG_FORA_DO_LOCAL = "O equipamento é de outro local. Escolher um do mesmo local.";
export const msgReativado = (nome: string) => `O cadastro de ${nome} está ativo. A etiqueta continua nele.`;
export const msgDestinoInativo = (nome: string) => `O cadastro de ${nome} está inativo. Escolher outro equipamento.`;
export const msgOutraEtiqueta = (nome: string, codigo: string) => `${nome} já tem a etiqueta ${codigo}. Escanear de novo para confirmar a troca.`;

export interface DadosPassarEtiqueta { valor: string; deEquipamentoId: string; paraEquipamentoId: string; /** O código que o destino tinha quando a pessoa confirmou (null = nenhum) */ etiquetaAtual: string | null }

const recusa = (status: number, erro: string) => ({ ok: false as const, status, erro });
class Mudou extends Error {}
const SELECT_EQ = {
  id: true, ativo: true, unidadeId: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } },
  unidade: { select: { clienteId: true } }, qrcode: { select: { id: true, codigo: true } },
} as const;

export async function passarEtiqueta(ctx: ContextoExecucao, d: DadosPassarEtiqueta): Promise<ResultadoAcao<{ codigo: string; equipamentoId: string; jaEra: boolean }>> {
  const { empresaId, usuarioId } = ctx, os = ctx.atividade.ordemServico;
  const { token, codigo } = lerValorQr(d.valor);
  const qr = await prisma.qrcode.findFirst({ where: { empresaId, ...WHERE_QR_VALIDO, OR: [{ tokenPublico: token }, { codigo }] }, select: { id: true, codigo: true, equipamentoId: true } });
  if (!qr) return recusa(404, MSG_QR_NAO_RECONHECIDO);
  const feito = (jaEra: boolean) => ({ ok: true as const, status: 200, dados: { codigo: qr.codigo, equipamentoId: d.paraEquipamentoId, jaEra } });
  const [de, para, quem] = await Promise.all([
    prisma.equipamento.findFirst({ where: { id: d.deEquipamentoId, empresaId }, select: SELECT_EQ }),
    prisma.equipamento.findFirst({ where: { id: d.paraEquipamentoId, empresaId }, select: SELECT_EQ }),
    prisma.usuario.findFirst({ where: { id: usuarioId, empresaId }, select: { nome: true } }),
  ]);
  if (!de || !para) return recusa(404, "Equipamento não encontrado. Atualize a página.");
  if (qr.equipamentoId === para.id) return feito(true);
  if (qr.equipamentoId !== de.id) return recusa(409, MSG_ETIQUETA_MUDOU);
  const nomeDe = nomeOuFabricante(de), nomePara = nomeOuFabricante(para);
  if (de.ativo) return recusa(409, msgReativado(nomeDe));
  if (!para.ativo) return recusa(409, msgDestinoInativo(nomePara));
  if (para.unidadeId !== de.unidadeId || para.unidade?.clienteId !== os.clienteId || (os.unidadeId && para.unidadeId !== os.unidadeId)) return recusa(409, MSG_FORA_DO_LOCAL);
  const antiga = para.qrcode;
  // O mesmo envio, ao mesmo tempo: o outro acabou de passar a etiqueta
  if (antiga?.id === qr.id) return feito(true);
  if (antiga && antiga.codigo !== d.etiquetaAtual) return recusa(409, msgOutraEtiqueta(nomePara, antiga.codigo));

  try {
    await prisma.$transaction(async (tx) => {
      // Cada gravação confere o que foi lido: duas pessoas (ou o escritório) ao mesmo tempo, só uma vale
      const mover = async (id: string, onde: Prisma.QrcodeWhereInput, equipamentoId: string | null) => {
        const { count } = await tx.qrcode.updateMany({ where: { ...onde, id, empresaId }, data: { equipamentoId } });
        if (!count) throw new Mudou();
      };
      await mover(qr.id, { ...WHERE_QR_VALIDO, equipamentoId: de.id, equipamento: { ativo: false } }, null);
      if (antiga) await mover(antiga.id, { equipamentoId: para.id }, null);
      await mover(qr.id, { equipamentoId: null }, para.id);
      const linha = (equipamentoId: string, deValor: string | null, paraValor: string) => ({
        empresaId, equipamentoId, acao: "ATUALIZADO", usuarioId, usuarioNome: quem?.nome ?? null,
        alteracoes: [{ campo: "etiquetaQr", rotulo: "Etiqueta QR", de: deValor, para: paraValor }] as unknown as Prisma.InputJsonValue,
      });
      await tx.equipamentoAlteracao.createMany({ data: [linha(de.id, qr.codigo, `Passou para ${nomePara}`), linha(para.id, antiga?.codigo ?? null, `${qr.codigo} (era de ${nomeDe}, inativo)`)] });
      await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId, acao: ACAO_QR_PASSADA, detalhes: `${qr.codigo}: de ${nomeDe} (inativo) para ${nomePara}${antiga ? `, no lugar da ${antiga.codigo}` : ""} ${DO_APP}.` } });
      await fecharAvisoDeQrInativo(empresaId, de.id, usuarioId, tx);
    });
  } catch (e) {
    // P2002: o destino ganhou outra etiqueta no meio (uma por equipamento)
    if (e instanceof Mudou || (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) {
      const agora = await prisma.qrcode.findFirst({ where: { id: qr.id, empresaId }, select: { equipamentoId: true } });
      return agora?.equipamentoId === para.id ? feito(true) : recusa(409, MSG_ETIQUETA_MUDOU);
    }
    throw e;
  }
  return feito(false);
}
