/**
 * PMOC B-1 (B3) — um equipamento em UM plano vigente só; dois planos vigentes no mesmo local, só com aviso.
 *  - "Vigente" aqui é publicado, ativo e com a vigência CRUZANDO a do plano (a renovação, que começa depois que o
 *    plano atual termina, não cruza: o mesmo equipamento pode estar no plano deste ano e no do próximo).
 *  - O equipamento conta só se o plano o cobre (ativo e do mesmo cliente: lib/pmoc › cobertoPeloPlano).
 *  - Dois planos no mesmo local são permitidos (há clientes com um plano por sistema): a tela avisa, não barra.
 */
import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { prisma } from "@/lib/prisma";
import { dataBR } from "@/lib/pmoc";
import { plural } from "@/lib/texto/plural";

export interface Vigencia { dataInicio: Date; dataExpiracao: Date }
export interface Conflito { equipamento: string; plano: string; ate: string }

const rotulo = (e: { nome: string | null; marca: string; modelo: string; patrimonio: string | null }) =>
  [e.patrimonio, nomeOuFabricante(e)].filter(Boolean).join(" · ");

/** Os planos publicados e ativos da empresa, fora este, cuja vigência cruza a dada */
const cruzando = (empresaId: string, pmocId: string | null, v: Vigencia) => ({
  empresaId, ativo: true, status: "PUBLICADO" as const, ...(pmocId ? { id: { not: pmocId } } : {}),
  dataInicio: { lte: v.dataExpiracao }, dataExpiracao: { gte: v.dataInicio },
});

/** Os equipamentos (da lista) que já estão em OUTRO plano vigente no mesmo período */
export async function conflitosVigentes(empresaId: string, pmocId: string | null, equipamentoIds: string[], v: Vigencia): Promise<Conflito[]> {
  if (!equipamentoIds.length) return [];
  const linhas = await prisma.pmocEquipamento.findMany({
    where: { equipamentoId: { in: equipamentoIds }, equipamento: { ativo: true }, pmoc: cruzando(empresaId, pmocId, v) },
    select: {
      equipamento: { select: { nome: true, marca: true, modelo: true, patrimonio: true, unidade: { select: { clienteId: true } } } },
      pmoc: { select: { nome: true, clienteId: true, dataExpiracao: true } },
    },
  });
  return linhas
    .filter((l) => l.equipamento.unidade?.clienteId === l.pmoc.clienteId) // o outro plano só "tem" o que ele cobre
    .map((l) => ({ equipamento: rotulo(l.equipamento), plano: l.pmoc.nome, ate: dataBR(l.pmoc.dataExpiracao) }));
}

/** O texto da recusa: o primeiro conflito pelo nome e quantos mais */
export function mensagemConflito(c: Conflito[]): string {
  const [p, ...resto] = c;
  return `${p.equipamento} já está no ${/pmoc/i.test(p.plano) ? p.plano : `PMOC ${p.plano}`}, vigente até ${p.ate}${resto.length ? ` (e mais ${plural(resto.length, "equipamento", "equipamentos")} em planos vigentes)` : ""}. Um equipamento só pode estar em um plano vigente: tire-o de um dos dois.`;
}

/** Os outros planos vigentes no mesmo local (o aviso ao publicar) */
export async function outrosPlanosNoLocal(empresaId: string, pmocId: string, unidadeId: string, v: Vigencia): Promise<string[]> {
  const outros = await prisma.pmoc.findMany({ where: { ...cruzando(empresaId, pmocId, v), unidadeId }, select: { nome: true, dataExpiracao: true }, orderBy: { nome: "asc" } });
  return outros.map((o) => `Já há o ${/pmoc/i.test(o.nome) ? o.nome : `PMOC ${o.nome}`} vigente neste local (até ${dataBR(o.dataExpiracao)}). Os dois valem: confira se cada um cobre um sistema.`);
}
