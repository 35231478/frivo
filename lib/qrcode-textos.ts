/** Os textos da etiqueta de um equipamento, e para onde volta a tela de impressão. Regras puras. */

export interface EquipamentoDaEtiqueta { marca: string; modelo: string; patrimonio: string | null; setor: string | null; localizacao: string | null; unidade: { nome: string } | null }

/**
 * O que distingue uma etiqueta da outra vem primeiro, porque o texto longo corta no fim: a TAG antes da marca e do
 * modelo (24 evaporadoras iguais no mesmo prédio), o setor e o ambiente antes do local.
 */
export function textosDaEtiqueta(e: EquipamentoDaEtiqueta | null): { equipamento: string | null; local: string | null } {
  if (!e) return { equipamento: null, local: null };
  const junta = (...p: (string | null | undefined)[]) => [...new Set(p.map((x) => x?.trim()).filter(Boolean))].join(" · ") || null;
  return { equipamento: junta(e.patrimonio, `${e.marca} ${e.modelo}`), local: junta(e.setor, e.localizacao, e.unidade?.nome) };
}

/** O nome da seta da impressão, conforme a tela de onde ela foi aberta */
export function rotuloDaVolta(rota: string): string {
  if (rota.startsWith("/equipamentos/")) return "Voltar ao equipamento";
  if (rota.startsWith("/localizacoes")) return "Voltar às localizações";
  if (rota.startsWith("/projetos/")) return "Voltar à obra";
  return "Voltar para QR Codes";
}
