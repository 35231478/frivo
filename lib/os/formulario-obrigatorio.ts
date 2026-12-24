/**
 * Nova OS: o formulário que o tipo de OS obriga para concluir. Ele é preenchido em cada equipamento (tipo de OS × tipo de
 * equipamento); sem equipamento vinculado ele não aparece no app, e quem abre a OS precisa saber antes de salvar.
 */
export interface TipoComFormularios {
  formTypeMappings?: { tipoEquipamentoId: string; formularioTemplate: { nome: string } }[];
}

export function avisoFormularioObrigatorio(tipo: TipoComFormularios | null | undefined, equipamentos: { tipoEquipamento?: { id: string } | null }[]): string | null {
  const vinculos = tipo?.formTypeMappings ?? [];
  if (!vinculos.length) return null;
  const nomes = (l: typeof vinculos) => [...new Set(l.map((v) => v.formularioTemplate.nome))].join(", ");
  if (!equipamentos.length) return `Formulário obrigatório deste tipo de OS: ${nomes(vinculos)}. Preenchido em cada equipamento vinculado.`;
  const doTipo = new Set(equipamentos.map((e) => e.tipoEquipamento?.id));
  const valem = vinculos.filter((v) => doTipo.has(v.tipoEquipamentoId));
  return valem.length ? `Formulário obrigatório para concluir: ${nomes(valem)}.` : null;
}
