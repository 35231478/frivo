/**
 * A PESQUISA DA OS, uma regra só: a lista de OS, a busca do topo, a API e "Adicionar vínculo" acham a OS pelos mesmos
 * campos. Quem atende o telefone costuma ter só o nome do prédio: o local entra pelo nome, pela rua (com o número: "Rua
 * das Flores, 120") e pelo bairro. Só com número a pesquisa é pela OS ("12" não traz toda a "Rua 12" nem a "Loja 12").
 * O telefone chega resolvido em `telefone` (lib/clientes/busca-telefone-server); a série e o patrimônio acham o equipamento da
 * OS e o de cada visita.
 */
import type { Prisma } from "@prisma/client";
import type { DonosDoTelefone } from "@/lib/clientes/busca-telefone-server";

/** Parece série ou patrimônio: uma palavra só, com algarismo e 4 ou mais letras e números (só algarismos, 6 ou mais) */
export const pareceSerie = (texto: string) => {
  const t = texto.trim();
  return /^[\p{L}\d./-]+$/u.test(t) && /\d/.test(t) && t.replace(/[^\p{L}\d]/gu, "").length >= (/\p{L}/u.test(t) ? 4 : 6);
};

/** "Rua das Flores, 120": a rua e o número, que o cadastro guarda separados */
function ruaENumero(texto: string): Prisma.UnidadeWhereInput | null {
  const m = /^(.*\p{L}.*?)[\s,]+(\d+\p{L}?)$/u.exec(texto.trim().replace(/[\s,]+n[ºo°.]*\s*(?=\d+\p{L}?$)/iu, " "));
  return m ? { logradouro: { contains: m[1].trim(), mode: "insensitive" }, numero: { equals: m[2], mode: "insensitive" } } : null;
}

export function buscaDaOs(texto: string, telefone?: DonosDoTelefone | null): Prisma.OrdemServicoWhereInput[] {
  const contem = { contains: texto, mode: "insensitive" as const };
  const endereco = ruaENumero(texto);
  return [
    { numero: contem },
    { chamadoNumero: contem },
    { descricao: contem },
    { cliente: { nome: contem } },
    // o nome que a equipe usa no dia a dia costuma ser o fantasia ("Mercado do Zé"), não a razão social
    { cliente: { nomeFantasia: contem } },
    ...(/\p{L}/u.test(texto) ? [{ unidade: { nome: contem } }, { unidade: { logradouro: contem } }, { unidade: { bairro: contem } }] : []),
    ...(endereco ? [{ unidade: endereco }] : []),
    ...(pareceSerie(texto) ? [
      { equipamento: { OR: [{ numeroSerie: contem }, { patrimonio: contem }] } },
      { atividades: { some: { equipamentos: { some: { equipamento: { OR: [{ numeroSerie: contem }, { patrimonio: contem }] } } } } } },
    ] : []),
    ...(telefone?.clientes.length ? [{ clienteId: { in: telefone.clientes } }] : []),
    ...(telefone?.locais.length ? [{ unidadeId: { in: telefone.locais } }] : []),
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
