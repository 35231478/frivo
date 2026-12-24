/**
 * NF-e de produto (PR2): o lado do servidor da série e numeração — a série 1 de cada empresa e a RESERVA do número.
 * A reserva é uma conta atômica no banco (UPDATE … RETURNING): duas emissões ao mesmo tempo nunca saem com o
 * mesmo número, e um número reservado não volta (a nota que falhar fica com ele; a inutilização é do PR4).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AMBIENTE_NFE_LIBERADO, NUMERO_NFE_MAXIMO, SERIE_PADRAO, serieNumera } from "@/lib/nfe/serie-nfe";

type Cliente = Prisma.TransactionClient | typeof prisma;

/** A empresa sem nenhuma série (nem inativa) no ambiente liberado recebe a série 1, padrão, começando no 1. */
export async function garantirSerieNfe(empresaId: string) {
  if (await prisma.nfeSerie.count({ where: { empresaId, ambiente: AMBIENTE_NFE_LIBERADO } })) return;
  await prisma.nfeSerie.createMany({ data: [{ empresaId, ...SERIE_PADRAO }], skipDuplicates: true });
}

export type ReservaNumero = { ok: true; serie: number; numero: number; ambiente: string } | { ok: false; status: number; erro: string };

/**
 * Reserva o próximo número da série (da empresa da sessão). Recusa série de outra empresa (404), inativa ou de
 * ambiente bloqueado (422) e o fim da numeração (422). Use dentro da transação que grava a nota.
 */
export async function reservarNumeroNfe(empresaId: string, serieId: string, db: Cliente = prisma): Promise<ReservaNumero> {
  const s = await db.nfeSerie.findFirst({ where: { id: serieId, empresaId }, select: { ativo: true, ambiente: true } });
  if (!s) return { ok: false, status: 404, erro: "Série não encontrada. Atualize a página." };
  const pode = serieNumera(s);
  if (!pode.ok) return { ok: false, status: 422, erro: pode.motivo };
  const linhas = await db.$queryRaw<{ serie: number; numero: number; ambiente: string }[]>`
    UPDATE "nfe_series" SET "proximo_numero" = "proximo_numero" + 1, "atualizado_em" = now()
    WHERE "id" = ${serieId} AND "empresa_id" = ${empresaId} AND "ativo" = true AND "ambiente" = ${AMBIENTE_NFE_LIBERADO}
      AND "proximo_numero" <= ${NUMERO_NFE_MAXIMO}
    RETURNING "serie", "proximo_numero" - 1 AS "numero", "ambiente"`;
  if (!linhas.length) return { ok: false, status: 422, erro: "A numeração desta série chegou ao fim. Crie outra série." };
  const l = linhas[0];
  return { ok: true, serie: Number(l.serie), numero: Number(l.numero), ambiente: l.ambiente };
}
