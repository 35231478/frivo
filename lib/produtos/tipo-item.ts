/** Tipo do item, na tabela do SPED Fiscal (registro 0200): o "Tipo de produto" dos dados fiscais */
export const TIPOS_ITEM = [
  { value: "00", label: "00 – Mercadoria para revenda" },
  { value: "01", label: "01 – Matéria-prima" },
  { value: "02", label: "02 – Embalagem" },
  { value: "03", label: "03 – Produto em processo" },
  { value: "04", label: "04 – Produto acabado" },
  { value: "05", label: "05 – Subproduto" },
  { value: "06", label: "06 – Produto intermediário" },
  { value: "07", label: "07 – Material de uso e consumo" },
  { value: "08", label: "08 – Ativo imobilizado" },
  { value: "09", label: "09 – Serviços" },
  { value: "10", label: "10 – Outros insumos" },
  { value: "99", label: "99 – Outras" },
] as const;
export const CODIGOS_TIPO_ITEM = TIPOS_ITEM.map((t) => t.value) as string[];
