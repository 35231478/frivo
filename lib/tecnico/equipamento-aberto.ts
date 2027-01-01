/**
 * O equipamento que estava na tela quando o app fechou sozinho (o celular sem memória, a atualização, a bateria). Ao voltar
 * à OS, o botão principal leva a ele, e não ao próximo ainda não começado: o que ficou pela metade não fica para trás.
 * Guardado no aparelho ao abrir o equipamento e apagado ao sair dele por conta própria (voltar, próximo, concluir).
 */
export const EQUIPAMENTO_ABERTO = "frivo:equipamento-aberto";

export function guardarEquipamentoAberto(atividadeId: string, equipamentoId: string): void {
  try { globalThis.localStorage?.setItem(EQUIPAMENTO_ABERTO, JSON.stringify([atividadeId, equipamentoId])); } catch { /* sem armazenamento */ }
}
/** Só apaga o deste equipamento: o seguinte pode já ter guardado o dele */
export function saiuDoEquipamento(atividadeId: string, equipamentoId: string): void {
  try { if (equipamentoInterrompido(atividadeId) === equipamentoId) globalThis.localStorage?.removeItem(EQUIPAMENTO_ABERTO); } catch { /* sem armazenamento */ }
}
/** O equipamento desta atividade em que o app fechou (null = nenhum) */
export function equipamentoInterrompido(atividadeId: string): string | null {
  try {
    const v: unknown = JSON.parse(globalThis.localStorage?.getItem(EQUIPAMENTO_ABERTO) ?? "null");
    return Array.isArray(v) && v[0] === atividadeId && typeof v[1] === "string" ? v[1] : null;
  } catch { return null; }
}
