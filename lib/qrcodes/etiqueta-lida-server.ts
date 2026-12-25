/**
 * VINCULAR A ETIQUETA LIDA a um equipamento: a regra única do app (ficha, com e sem sinal; cadastro em campo) e do
 * escritório (ficha do equipamento). Quem chama confere a permissão, o módulo e o acesso ao equipamento.
 *  - etiqueta da empresa: a livre é ligada (lib/qrcodes/regras › vincularQrcode); de outro equipamento ou cancelada, recusa;
 *  - etiqueta que não existe: só com `criar` (a tela perguntou), o registro nasce com o valor lido, o número do
 *    contador normal (QR-n) e já no equipamento. Sem `criar`, volta `perguntar`;
 *  - valor já usado em outra empresa: a MESMA recusa da etiqueta que já está em outro equipamento, sem dizer de quem é.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { statusHttp, type ContextoItem } from "@/lib/acoes-massa/regras";
import { comNumero } from "@/lib/numeracao-server";
import { MSG_EQUIPAMENTO_COM_QR, MSG_QR_JA_VINCULADO, vincularQrcode } from "@/lib/qrcodes/regras";
import { etiquetaNova, MSG_ETIQUETA_RECUSADA } from "@/lib/qrcodes/etiqueta-lida";
import { lerValorQr, MSG_QR_NAO_RECONHECIDO } from "@/lib/tecnico/qr-campo";

export interface EtiquetaVinculada { ok: true; id: string; codigo: string; tokenPublico: string; jaEra: boolean; nova: boolean }
export interface EtiquetaNaoVinculada { ok: false; status: number; erro: string; /** Não existe ainda: a tela pergunta e manda de novo com `criar` */ perguntar?: true }

const recusa = (status: number, erro: string): EtiquetaNaoVinculada => ({ ok: false, status, erro });
const DADOS = { id: true, codigo: true, tokenPublico: true, equipamentoId: true } as const;

/** A etiqueta desta empresa que o leitor leu (pelo link, pelo token ou pelo código) */
export function etiquetaDaEmpresa(empresaId: string, valorLido: string) {
  const { token, codigo } = lerValorQr(valorLido);
  return prisma.qrcode.findFirst({ where: { empresaId, OR: [{ tokenPublico: token }, { codigo }] }, select: { ...DADOS, canceladoEm: true } });
}

/**
 * Cria a etiqueta com o valor lido, já no equipamento. O banco decide a disputa (token único no sistema, uma etiqueta
 * por equipamento): null = o valor já está em uso (nesta ou em outra empresa) ou o equipamento ganhou etiqueta agora.
 */
export async function criarEtiquetaLida(empresaId: string, equipamentoId: string, tokenPublico: string) {
  // sem-empresa: o token é único no sistema todo; lê só se ele já existe, nunca de quem é nem de qual empresa
  if (await prisma.qrcode.count({ where: { tokenPublico } })) return null;
  try {
    return await comNumero(empresaId, "qrcode", (codigo, tx) => tx.qrcode.create({ data: { empresaId, codigo, equipamentoId, tokenPublico }, select: DADOS }));
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null;
    throw e;
  }
}

export async function vincularEtiquetaLida(equipamentoId: string, valorLido: string, ctx: ContextoItem, criar: boolean): Promise<EtiquetaVinculada | EtiquetaNaoVinculada> {
  const { empresaId } = ctx;
  if (!lerValorQr(valorLido).token) return recusa(400, MSG_QR_NAO_RECONHECIDO);
  const qr = await etiquetaDaEmpresa(empresaId, valorLido);
  if (qr) {
    const feita = { ok: true as const, id: qr.id, codigo: qr.codigo, tokenPublico: qr.tokenPublico, nova: false };
    if (qr.equipamentoId === equipamentoId) return { ...feita, jaEra: true };
    const r = await vincularQrcode(qr.id, equipamentoId, ctx, { soAvulsa: true });
    return r.ok ? { ...feita, jaEra: false } : recusa(statusHttp(r), r.motivo);
  }

  const nova = etiquetaNova(valorLido);
  if ("recusa" in nova) return recusa(nova.recusa === "codigo" ? 404 : 400, MSG_ETIQUETA_RECUSADA[nova.recusa]);
  const equip = await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId }, select: { qrcode: { select: DADOS } } });
  if (!equip) return recusa(404, "Equipamento não encontrado. Atualize a página.");
  // Dois envios ao mesmo tempo: se foi esta mesma etiqueta neste mesmo equipamento, está feita
  const comOutra = (q: { id: string; codigo: string; tokenPublico: string }): EtiquetaVinculada | EtiquetaNaoVinculada =>
    q.tokenPublico === nova.token ? { ok: true, id: q.id, codigo: q.codigo, tokenPublico: q.tokenPublico, jaEra: true, nova: false } : recusa(400, MSG_EQUIPAMENTO_COM_QR);
  if (equip.qrcode) return comOutra(equip.qrcode);
  if (!criar) {
    // sem-empresa: o token é único no sistema todo; lê só se ele já existe, nunca de quem é nem de qual empresa
    if (await prisma.qrcode.count({ where: { tokenPublico: nova.token } })) return recusa(400, MSG_QR_JA_VINCULADO);
    return { ...recusa(404, MSG_QR_NAO_RECONHECIDO), perguntar: true };
  }
  const criada = await criarEtiquetaLida(empresaId, equipamentoId, nova.token);
  if (criada) return { ok: true, id: criada.id, codigo: criada.codigo, tokenPublico: criada.tokenPublico, jaEra: false, nova: true };
  const agora = await prisma.qrcode.findFirst({ where: { empresaId, equipamentoId }, select: DADOS });
  return agora ? comOutra(agora) : recusa(400, MSG_QR_JA_VINCULADO);
}
