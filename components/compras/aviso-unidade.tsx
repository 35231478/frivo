import { avisoUnidadeDoItem } from "@/lib/compras/unidade-do-item";

/** A linha do item pedida em unidade diferente da do estoque (rolo num produto em metro) */
export function AvisoUnidade({ item, produto }: { item: string; produto: unknown }) {
  const aviso = avisoUnidadeDoItem(item, produto);
  return aviso ? <p className="text-[11px] text-atencao-texto mt-1" role="status" data-aviso-unidade>{aviso}</p> : null;
}
