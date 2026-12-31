/**
 * Contrato com um item por local ("Manutenção preventiva · Loja Centro"): o item não é ligado ao local, só o nome diz.
 * Quando um local sai ou entra, estas regras acham o item que ficou cobrando e o que falta. Só leitura: quem exclui ou
 * adiciona o item é a pessoa, no botão do aviso.
 */
import { semAcento } from "@/lib/listagem";

interface Item { id: string; descricao: string; quantidade: number; valorUnitario: number }
interface Local { id: string; nome: string }

const SEPARADOR = /\s*(?:[·•|:,;(/]|\s[-–—])\s*/;
const limpo = (s: string) => semAcento(s).replace(/\s+/g, " ").replace(/[).]+$/, "").trim();

/** O item nomeia o local? Nome de uma palavra só ("Matriz") vale apenas sozinho entre separadores; o composto, em qualquer ponto */
export function itemNomeiaOLocal(descricao: string, nome: string): boolean {
  const alvo = limpo(nome);
  if (!alvo) return false;
  if (descricao.split(SEPARADOR).slice(1).some((p) => limpo(p) === alvo)) return true;
  if (!alvo.includes(" ")) return false;
  const texto = ` ${semAcento(descricao).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  return texto.includes(` ${alvo.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `);
}

/** O local do item: entre os que o texto nomeia, o de nome mais longo ("Loja Sul 2" antes de "Loja Sul") */
function localDoItem(item: Item, locais: readonly Local[]): Local | null {
  return locais.filter((l) => itemNomeiaOLocal(item.descricao, l.nome)).sort((a, b) => b.nome.length - a.nome.length)[0] ?? null;
}

/** Os itens de um local do cliente que não está no contrato: continuam na cobrança */
export function itensDeLocalFora<T extends Item>(itens: readonly T[], locais: readonly Local[], noContrato: readonly string[]): { item: T; local: Local }[] {
  if (!noContrato.length) return []; // sem local marcado, o contrato cobre o cliente todo
  return itens.flatMap((item) => {
    const local = localDoItem(item, locais);
    return local && !noContrato.includes(local.id) ? [{ item, local }] : [];
  });
}

/**
 * O local do contrato sem item, quando os outros (dois ou mais) têm cada um o seu: a descrição do vizinho com o nome dele.
 * O valor só vem quando os vizinhos cobram todos o mesmo; senão, null (a pessoa digita).
 */
export function locaisSemItem(itens: readonly Item[], locais: readonly Local[], noContrato: readonly string[]): { local: Local; descricao: string; quantidade: number; valor: number | null; modeloId: string }[] {
  const cobertos = locais.filter((l) => noContrato.includes(l.id));
  const doLocal = new Map<string, Item[]>();
  for (const i of itens) { const l = localDoItem(i, locais); if (l) doLocal.set(l.id, [...(doLocal.get(l.id) ?? []), i]); }
  const com = cobertos.filter((l) => doLocal.has(l.id)), sem = cobertos.filter((l) => !doLocal.has(l.id));
  // Um item por local, com a mesma descrição a menos do nome: é o padrão que se repete para o que entrou
  const modelos = com.map((l) => ({ l, itens: doLocal.get(l.id)! }));
  if (modelos.length < 2 || modelos.some((m) => m.itens.length !== 1)) return [];
  const partes = modelos.map(({ l, itens: [i] }) => ({ i, base: i.descricao.split(l.nome) }));
  const [p0] = partes;
  if (partes.some((p) => p.base.length !== 2 || p.base[0] !== p0.base[0] || p.base[1] !== p0.base[1])) return [];
  const iguais = partes.every((p) => p.i.valorUnitario === p0.i.valorUnitario && p.i.quantidade === p0.i.quantidade);
  return sem.map((local) => ({
    local, descricao: p0.base.join(local.nome), quantidade: iguais ? p0.i.quantidade : 1, valor: iguais ? p0.i.valorUnitario : null, modeloId: p0.i.id,
  }));
}
