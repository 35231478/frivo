/**
 * P-11 (g3-35): o QR na ficha do equipamento, no app. Módulo PURO (aparelho e testes).
 *
 * A ficha diz "Sem QR" quando o aparelho SABE que o equipamento não tem etiqueta (ele está na lista da unidade do
 * retrato, sem QR). Com a permissão de vincular QR no escritório (Equipamentos › Editar ou Criar, a mesma da rota
 * POST /api/equipamentos/[id]/qrcode) e o módulo QR Codes, aparece "Colar etiqueta QR": o leitor do app lê a etiqueta e
 * o servidor liga o QR ao equipamento (lib/qrcodes/regras › vincularQrcode, sem tirar o QR de outro equipamento).
 * Precisa de sinal: a resposta do servidor (etiqueta de outro equipamento, cancelada, de outra empresa) vem na hora.
 */
import type { RetratoAtividade } from "@/lib/tecnico/offline/tipos";

export const ROTULO_SEM_QR = "Sem QR";
export const ROTULO_COLAR_QR = "Colar etiqueta QR";
/** O mesmo texto das outras ações do app que precisam de sinal (ex.: Minha assinatura) */
export const MSG_QR_SEM_SINAL = "Sem sinal. Tente de novo quando o sinal voltar.";
export const msgQrColado = (codigo: string) => `Etiqueta ${codigo} ligada ao equipamento.`;

/** O endereço da gravação no servidor */
export const urlColarQr = (equipamentoId: string) => `/api/tecnico/equipamentos/${encodeURIComponent(equipamentoId)}/qr`;

/**
 * O aparelho sabe que o equipamento está sem QR? Só quando ele está na lista da unidade (o retrato traz o QR de cada
 * um) e a empresa usa QR Codes. Retrato antigo, equipamento de fora da lista ou módulo desligado: não diz nada.
 */
export function semQrNoAparelho(r: Pick<RetratoAtividade, "equipamentosUnidade" | "modulos"> | null | undefined, equipamentoId: string): boolean {
  if (!r || r.modulos?.qrcodes === false) return false;
  const u = r.equipamentosUnidade.find((e) => e.id === equipamentoId);
  return !!u && !u.qr;
}

/**
 * "Colar etiqueta QR" aparece? Sem QR no aparelho, a OS aberta para gravar (o equipamento é desta OS), os módulos
 * Equipamentos e QR Codes e a permissão de vincular QR no escritório (Equipamentos › Editar ou Criar).
 */
export function podeColarQr(p: {
  semQr: boolean; podeGravar: boolean; modulos?: { equipamentos: boolean; qrcodes: boolean } | null;
  permissao: { editar: boolean; criar: boolean };
}): boolean {
  return p.semQr && p.podeGravar && p.modulos?.equipamentos !== false && p.modulos?.qrcodes !== false && (p.permissao.editar || p.permissao.criar);
}
