/**
 * O certificado dos bancos de cobrança da empresa para os avisos (Pendências e Frivo IA): o do Inter, o do Itaú ou, com os
 * dois ligados, o que vence primeiro. Só o banco ligado conta. A validade sai do certificado guardado, sem consulta ao
 * banco e sem coluna nova.
 */
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { situacaoCertificadoInter } from "@/lib/inter-api";
import { situacaoDoCertificadoPem, type SituacaoCertificadoBanco } from "@/lib/financeiro/certificado-banco";

async function situacaoCertificadoItau(empresaId: string, agora: Date): Promise<SituacaoCertificadoBanco | null> {
  const reg = await prisma.integracaoBancaria.findUnique({ where: { empresaId_banco: { empresaId, banco: "ITAU" } }, select: { ativo: true, certificado: true } });
  if (!reg?.ativo || !reg.certificado) return null;
  try { return situacaoDoCertificadoPem(descriptografar(reg.certificado), agora); } catch { return null; }
}

export async function situacaoCertificadoDosBancos(empresaId: string, agora: Date = new Date()): Promise<SituacaoCertificadoBanco | null> {
  const [inter, itau] = await Promise.all([situacaoCertificadoInter(empresaId, agora), situacaoCertificadoItau(empresaId, agora)]);
  if (!inter || !itau) return inter ?? itau;
  return itau.validoAte < inter.validoAte ? itau : inter;
}
