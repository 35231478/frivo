import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Pesquisa que ignora acento ("manutencao" acha "Manutenção"). O `contains` do Prisma ignora só maiúsculas, e a
 * extensão unaccent não existe no banco; a conta é feita com `translate`, que é do próprio PostgreSQL.
 * Devolve os ids da empresa que batem; quem lista soma ao OR de sempre. Só leitura.
 */
const COM = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const SEM = "aaaaaeeeeiiiiooooouuuucn";
/** Acima disto (a lista inteira de uma empresa grande) não cabe mandar id por id, com até três listas na consulta; o `contains` de sempre continua valendo */
const MAX_IDS = 10_000;

export const tirarAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const escaparLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** O modelo e os campos escalares que existem mesmo nele (nome de tabela e coluna saem daqui, nunca da URL) */
function tabelaDe(modelo: string, campos: readonly string[]) {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name.toLowerCase() === modelo.toLowerCase());
  if (!m) return null;
  const coluna = (campo: string) => { const f = m.fields.find((x) => x.name === campo && x.kind === "scalar"); return f ? f.dbName ?? f.name : null; };
  const colunas = campos.map(coluna).filter((c): c is string => !!c);
  const empresa = coluna("empresaId");
  return empresa && colunas.length ? { tabela: m.dbName ?? m.name, empresa, colunas } : null;
}
const id = (nome: string) => Prisma.raw(`"${nome.replace(/"/g, "")}"`);

/** Ids do modelo (na empresa) em que algum dos campos contém o texto, sem diferença de acento nem de maiúsculas */
export async function idsSemAcento(modelo: string, campos: readonly string[], empresaId: string, q: string | null | undefined): Promise<string[]> {
  const alvo = tirarAcento(q ?? "");
  // Sem letra que leve acento, o `contains` já basta
  if (!/[aeioucn]/.test(alvo)) return [];
  const t = tabelaDe(modelo, campos);
  if (!t) return [];
  const padrao = `%${escaparLike(alvo)}%`;
  const condicoes = t.colunas.map((c) => Prisma.sql`translate(lower(${id(c)}::text), ${COM}, ${SEM}) LIKE ${padrao}`);
  const linhas = await prisma.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT "id" FROM ${id(t.tabela)} WHERE ${id(t.empresa)} = ${empresaId} AND (${Prisma.join(condicoes, " OR ")}) LIMIT ${MAX_IDS + 1}`);
  return linhas.length > MAX_IDS ? [] : linhas.map((l) => l.id);
}

const emIds = (ids: string[]) => (ids.length ? { id: { in: ids } } : null);
const juntar = (...c: (object | null)[]): any[] => c.filter(Boolean);

/** O que somar ao OR da pesquisa de cada lista própria (as do motor de cadastros usam `idsSemAcento` direto) */
export const BUSCA_SEM_ACENTO = {
  clientes: async (empresaId: string, q?: string | null) => juntar(emIds(await idsSemAcento("Cliente", ["nome", "nomeFantasia"], empresaId, q))),
  veiculos: async (empresaId: string, q?: string | null) => {
    const [proprios, pessoas, equipes] = await Promise.all([
      idsSemAcento("Veiculo", ["modelo", "marca"], empresaId, q), idsSemAcento("Tecnico", ["nome"], empresaId, q), idsSemAcento("Equipe", ["nome"], empresaId, q),
    ]);
    return juntar(emIds(proprios), pessoas.length ? { responsavelId: { in: pessoas } } : null, equipes.length ? { equipeId: { in: equipes } } : null);
  },
  colaboradores: async (empresaId: string, q?: string | null) => {
    const [proprios, cargos] = await Promise.all([idsSemAcento("Tecnico", ["nome"], empresaId, q), idsSemAcento("Cargo", ["nome"], empresaId, q)]);
    return juntar(emIds(proprios), cargos.length ? { cargoId: { in: cargos } } : null);
  },
  equipamentos: async (empresaId: string, q?: string | null) => {
    const [proprios, clientes, locais] = await Promise.all([
      idsSemAcento("Equipamento", ["nome", "modelo", "marca", "setor", "localizacao"], empresaId, q),
      idsSemAcento("Cliente", ["nome", "nomeFantasia"], empresaId, q), idsSemAcento("Unidade", ["nome"], empresaId, q),
    ]);
    return juntar(emIds(proprios), clientes.length ? { unidade: { clienteId: { in: clientes } } } : null, locais.length ? { unidadeId: { in: locais } } : null);
  },
};
