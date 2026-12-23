/**
 * Duas pessoas na mesma tabela de preços (ou o reajuste aplicado em outra aba): o editor manda a lista inteira, e a
 * gravação de quem salvava por último voltava os preços que a outra tinha acabado de mudar. O editor manda também os
 * itens como os ABRIU (`itensAntes`), e aqui cada item é conferido sozinho:
 *  - o que esta pessoa não mexeu fica como está gravado agora (mudado, incluído ou tirado pela outra);
 *  - o que só ela mexeu é gravado;
 *  - o que as duas mudaram para valores diferentes é recusado.
 * Mesma ideia de lib/ao-mesmo-tempo/edicao, para uma lista. Sem `itensAntes`, vale a lista enviada, como sempre.
 */
export interface ItemDaLista { servicoId?: string | null; produtoId?: string | null; tipoPreco: string; valorFixo?: unknown; descontoPercent?: unknown }

const chave = (i: ItemDaLista) => (i.servicoId ? `s:${i.servicoId}` : `p:${i.produtoId}`);
const numero = (v: unknown) => (v == null || v === "" ? 0 : Number(v)).toFixed(2);
const preco = (i: ItemDaLista | undefined) => (!i ? "" : i.tipoPreco === "DESCONTO_PERCENTUAL" ? `d${numero(i.descontoPercent)}` : i.valorFixo == null || i.valorFixo === "" ? "v" : `v${numero(i.valorFixo)}`);

/** `conflitos`: as chaves ("s:id" / "p:id") que as duas pessoas mudaram */
export function juntarItens<E extends ItemDaLista, A extends ItemDaLista>(antes: readonly ItemDaLista[], enviados: readonly E[], atuais: readonly A[]): { itens: (E | A)[]; conflitos: string[] } {
  const de = new Map(antes.map((i) => [chave(i), i])), novo = new Map(enviados.map((i) => [chave(i), i])), agora = new Map(atuais.map((i) => [chave(i), i]));
  const itens: (E | A)[] = [], conflitos: string[] = [];
  for (const k of new Set([...novo.keys(), ...agora.keys()])) {
    const [era, quer, esta] = [preco(de.get(k)), preco(novo.get(k)), preco(agora.get(k))];
    const fica = quer === era ? agora.get(k) : novo.get(k);
    if (quer !== era && esta !== era && quer !== esta) conflitos.push(k);
    else if (fica) itens.push(fica);
  }
  return { itens, conflitos };
}
