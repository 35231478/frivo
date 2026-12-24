/**
 * A PESQUISA DA OS, uma regra só: a lista de OS, a busca do topo, a API e "Adicionar vínculo" acham a OS pelos mesmos
 * campos. Quem atende o telefone costuma ter só o nome do prédio: o local entra pelo nome e pela rua. Só com número a
 * pesquisa é pela OS ("12" não traz toda a "Rua 12" nem a "Loja 12").
 */
import type { Prisma } from "@prisma/client";

export function buscaDaOs(texto: string): Prisma.OrdemServicoWhereInput[] {
  const contem = { contains: texto, mode: "insensitive" as const };
  return [
    { numero: contem },
    { chamadoNumero: contem },
    { descricao: contem },
    { cliente: { nome: contem } },
    // o nome que a equipe usa no dia a dia costuma ser o fantasia ("Mercado do Zé"), não a razão social
    { cliente: { nomeFantasia: contem } },
    ...(/\p{L}/u.test(texto) ? [{ unidade: { nome: contem } }, { unidade: { logradouro: contem } }] : []),
  ];
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * "Condomínio Central · Edifício Araguaia": o que separa as OS de um cliente com vários locais. Achada pelo local, ele vem
 * primeiro ("Edifício Araguaia · Condomínio Central"): a sugestão corta o fim, e o que a pessoa digitou tem de aparecer
 */
export function clienteELocal(cliente: string | null | undefined, local: string | null | undefined, busca = ""): string | null {
  const c = cliente?.trim(), l = local?.trim(), q = semAcento(busca.trim());
  const partes = [c, l && l !== c ? l : null];
  if (q && l && semAcento(l).includes(q) && !semAcento(c ?? "").includes(q)) partes.reverse();
  return partes.filter(Boolean).join(" · ") || null;
}
