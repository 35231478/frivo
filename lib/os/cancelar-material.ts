/**
 * CANCELAR A OS e o material (regra pura): cancelar não mexe no estoque. O separado continua reservado até a devolução e
 * o usado continua baixado até o estorno; antes, a janela dizia só "nada é apagado".
 * `razao`: a soma do razão da OS por produto e tipo (com o sinal do lançamento: saída e reserva são negativas).
 */
export function avisosDoMaterial(razao: readonly { produtoId: string; tipo: string; quantidade: number }[]): string[] {
  const separado = new Map<string, number>(), usado = new Map<string, number>();
  for (const r of razao) {
    const mapa = r.tipo === "SAIDA" ? usado : separado;
    mapa.set(r.produtoId, (mapa.get(r.produtoId) ?? 0) - r.quantidade);
  }
  const quantos = (m: Map<string, number>) => [...m.values()].filter((q) => q > 0.0005).length;
  const s = quantos(separado), u = quantos(usado);
  const avisos: string[] = [];
  if (s) avisos.push(`${s === 1 ? "1 material separado continua reservado" : `${s} materiais separados continuam reservados`} até a devolução em Estoque › A devolver.`);
  if (u) avisos.push(`${u === 1 ? "1 material usado continua baixado" : `${u} materiais usados continuam baixados`} do estoque até o estorno na OS.`);
  return avisos;
}
