import { prisma } from "@/lib/prisma";
import { comNumero, reservarNumeros } from "@/lib/numeracao-server";
import { mesmoCodigo } from "@/lib/tecnico/qr-campo";

/** Gera um QR Code novo ("QR-42") já vinculado ao equipamento — número pelo contador, sob trava. */
export function gerarQrCodeEquipamento(empresaId: string, equipamentoId: string) {
  return comNumero(empresaId, "qrcode", (codigo, tx) => tx.qrcode.create({ data: { empresaId, codigo, equipamentoId } }));
}

/** Gera um lote de QR Codes avulsos (sem equipamento), numerados em sequência pelo contador. */
export function gerarLoteQrCodes(empresaId: string, quantidade: number) {
  return prisma.$transaction(async (tx) => {
    const codigos = await reservarNumeros(tx, empresaId, "qrcode", quantidade);
    await tx.qrcode.createMany({ data: codigos.map((codigo) => ({ empresaId, codigo })) });
    return codigos;
  });
}

/**
 * Etiqueta que VALE (pode ser lida e vinculada): ativa e não cancelada. Use em toda consulta que lê ou oferece
 * etiqueta (leitor do app, página pública, lista de "livres" para vincular). Cancelada também fica inativa, mas o
 * filtro diz as duas coisas de propósito: o cancelamento é a trava definitiva, a inativação é reversível.
 */
export const WHERE_QR_VALIDO = { ativo: true, canceladoEm: null } as const;
/** Etiqueta que não foi cancelada (inativa ainda pode ser vinculada e reativada; cancelada nunca mais) */
export const WHERE_QR_NAO_CANCELADO = { canceladoEm: null } as const;

/** A etiqueta vale para leitura/vínculo? (ativa e não cancelada) */
export const qrUtilizavel = (q: { ativo: boolean; canceladoEm?: Date | null } | null | undefined) => !!q && q.ativo && !q.canceladoEm;

/** Recusa padrão de qualquer caminho que tente usar uma etiqueta cancelada */
export const MSG_QR_CANCELADO = (codigo: string) =>
  `A etiqueta ${codigo} foi cancelada (perdida ou danificada) e não vale mais. Gere uma etiqueta nova para o equipamento.`;

/** O código digitado à mão sem o prefixo, sem o traço ou em minúsculas ("2277" por "QR-2277"). Mais de uma etiqueta: nenhuma */
export async function qrPeloCodigoDigitado(empresaId: string, digitado: string): Promise<{ equipamentoId: string | null } | null> {
  const numero = /^[a-z\s-]{0,10}(\d{1,10})\s*$/i.exec(digitado)?.[1].replace(/^0+/, "");
  if (!numero) return null;
  const perto = await prisma.qrcode.findMany({ where: { empresaId, ...WHERE_QR_VALIDO, codigo: { endsWith: numero } }, select: { codigo: true, equipamentoId: true } });
  const achados = perto.filter((q) => mesmoCodigo(q.codigo, digitado));
  return achados.length === 1 ? achados[0] : null;
}
