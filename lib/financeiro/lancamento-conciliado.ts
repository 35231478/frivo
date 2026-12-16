/**
 * Lançamento conciliado (docs/financeiro/paridade-demais-telas.md, Parte 1), como no Conta Azul: depois de conciliado
 * com o extrato do banco, o lançamento só deixa mudar a DESCRIÇÃO e os ANEXOS (os anexos têm rota própria). Valor,
 * datas, conta, categoria e o resto ficam travados até "Desfazer a conciliação". A tela avisa e o servidor confere
 * com esta regra (as rotas de editar receita e despesa).
 */

export const MSG_CONCILIADO =
  "Lançamento conciliado com o extrato do banco: só a descrição e os anexos mudam. Para alterar o resto, desfaça a conciliação.";

/** Os campos que o lançamento conciliado ainda deixa mudar pela rota de editar */
export const CAMPOS_LIVRES_CONCILIADO = ["descricao"] as const;

/** O pedido de editar só traz campos livres (o que vem como undefined não conta) */
export function soCamposLivres(corpo: Record<string, unknown>): boolean {
  const chaves = Object.keys(corpo).filter((k) => corpo[k] !== undefined);
  return chaves.length > 0 && chaves.every((k) => (CAMPOS_LIVRES_CONCILIADO as readonly string[]).includes(k));
}

/** Por que o pedido não passa (null = passa): conciliado só aceita os campos livres */
export function motivoEdicaoConciliada(conciliado: boolean, corpo: Record<string, unknown>): string | null {
  return conciliado && !soCamposLivres(corpo) ? MSG_CONCILIADO : null;
}
