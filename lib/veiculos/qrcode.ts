/**
 * QR Code do veículo (como no Field): leva ao checklist dele. Não há etiqueta gravada nem código público: o endereço é
 * a tela do checklist, que pede o login e confere a empresa e a permissão. Módulo PURO (aparelho e servidor).
 */
export const MAX_ETIQUETAS_VEICULO = 200;

/** O checklist do veículo no app (a tela já com ele escolhido) */
export const urlChecklistDoVeiculo = (veiculoId: string) => `/veiculos/checklist?veiculoId=${encodeURIComponent(veiculoId)}`;

export const urlQrDoVeiculo = (base: string, veiculoId: string) => `${base.replace(/\/+$/, "")}${urlChecklistDoVeiculo(veiculoId)}`;

/** O que a câmera do app leu é o QR de um veículo? Devolve o id dele (o endereço em volta não importa) */
export function veiculoDoQr(valorLido: string): string | null {
  const m = valorLido.trim().match(/\/veiculos\/checklist\?(?:[^#\s]*&)?veiculoId=([A-Za-z0-9_-]{1,64})(?:[&#]|$)/);
  return m ? m[1] : null;
}
