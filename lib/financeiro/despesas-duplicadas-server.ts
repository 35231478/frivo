/**
 * COBRANÇA C5 — despesas possivelmente duplicadas (o servidor). A regra está em lib/financeiro/despesas-duplicadas.
 * Sempre da empresa da sessão: o banco só devolve contas dela, e "Não são duplicadas" só marca contas dela.
 */
import { prisma } from "@/lib/prisma";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import {
  detalheConferida, montarGrupos, TIPO_DUPLICIDADE_CONFERIDA, URL_DESPESAS_DUPLICADAS,
  type ContaDuplicidade, type GrupoDuplicidade,
} from "@/lib/financeiro/despesas-duplicadas";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";

interface LinhaBanco {
  id: string; numero: string; descricao: string; fornecedor_id: string | null; fornecedor: string;
  valor: unknown; vencimento: string; status: string; lancamento_id: string | null; conferida: boolean;
}

/**
 * As contas que têm uma "gêmea" (uma das duas em aberto): mesmo fornecedor (cadastro, ou o nome quando nenhuma das duas tem
 * cadastro), mesmo valor, mesmo dia de vencimento, lançamento diferente. O agrupamento final é o puro (montarGrupos).
 */
async function candidatas(empresaId: string): Promise<ContaDuplicidade[]> {
  const linhas = await prisma.$queryRaw<LinhaBanco[]>`
    SELECT c.id, c.numero, c.descricao, c.fornecedor_id, c.fornecedor, c.valor_total AS valor,
           to_char(c.data_vencimento, 'YYYY-MM-DD') AS vencimento, c.status::text AS status, c.lancamento_id,
           EXISTS (SELECT 1 FROM conta_pagar_eventos e WHERE e.conta_pagar_id = c.id AND e.tipo = ${TIPO_DUPLICIDADE_CONFERIDA}) AS conferida
      FROM contas_pagar c
     WHERE c.empresa_id = ${empresaId}
       AND c.status::text <> 'CANCELADO'
       AND c.data_vencimento IS NOT NULL
       AND c.valor_total > 0
       AND EXISTS (
         SELECT 1 FROM contas_pagar a
          WHERE a.empresa_id = c.empresa_id
            AND a.id <> c.id
            AND a.status::text <> 'CANCELADO'
            AND (a.status::text IN ('PENDENTE', 'VENCIDO', 'PAGO_PARCIAL') OR c.status::text IN ('PENDENTE', 'VENCIDO', 'PAGO_PARCIAL'))
            AND a.valor_total = c.valor_total
            AND a.data_vencimento::date = c.data_vencimento::date
            AND COALESCE(a.lancamento_id, a.id) <> COALESCE(c.lancamento_id, c.id)
            AND (a.fornecedor_id = c.fornecedor_id
                 OR (a.fornecedor_id IS NULL AND c.fornecedor_id IS NULL
                     AND lower(btrim(a.fornecedor)) = lower(btrim(c.fornecedor)) AND btrim(c.fornecedor) <> ''))
       )
     ORDER BY c.data_vencimento ASC, c.numero ASC
     LIMIT 500`;
  return linhas.map((l) => ({
    id: l.id, numero: l.numero, descricao: l.descricao, fornecedorId: l.fornecedor_id, fornecedor: l.fornecedor,
    valor: Number(l.valor), vencimento: l.vencimento, status: l.status, lancamentoId: l.lancamento_id, conferida: !!l.conferida,
  }));
}

export async function gruposDuplicados(empresaId: string): Promise<GrupoDuplicidade[]> {
  return montarGrupos(await candidatas(empresaId));
}

export const SEM_DESPESAS_DUPLICADAS = { despesasDuplicadas: 0, despesasDuplicadasHref: URL_DESPESAS_DUPLICADAS };

/**
 * O sino e o painel: quantos GRUPOS a conferir. O toque abre a tela de conferência; com um grupo só de duas contas,
 * também a tela (é nela que está o "Não são duplicadas").
 */
export async function contarDespesasDuplicadas(empresaId: string) {
  const grupos = await gruposDuplicados(empresaId);
  return { despesasDuplicadas: grupos.length, despesasDuplicadasHref: URL_DESPESAS_DUPLICADAS };
}

/**
 * "Não são duplicadas": um evento em cada conta do grupo (as da empresa, não canceladas, ainda sem a marca).
 * Devolve quantas contas da empresa vieram e quantas foram marcadas agora (menos de 2 encontradas = nada marcado).
 */
export async function marcarNaoDuplicadas(empresaId: string, ids: string[], usuarioId: string | null): Promise<{ encontradas: number; marcadas: number }> {
  const contas = await prisma.contaPagar.findMany({
    where: { empresaId, id: { in: ids }, status: { not: "CANCELADO" } },
    select: { id: true, numero: true, eventos: { where: { tipo: TIPO_DUPLICIDADE_CONFERIDA }, select: { id: true }, take: 1 } },
  });
  if (contas.length < 2) return { encontradas: contas.length, marcadas: 0 };
  const novas = contas.filter((c) => c.eventos.length === 0);
  await prisma.$transaction(async (tx) => {
    for (const c of novas) {
      const outras = contas.filter((o) => o.id !== c.id).map((o) => o.numero);
      await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: TIPO_DUPLICIDADE_CONFERIDA, detalhe: detalheConferida(outras), usuarioId }, tx);
    }
  });
  return { encontradas: contas.length, marcadas: novas.length };
}

/** A tela: os grupos com o link de cada conta */
export async function telaDuplicadas(empresaId: string) {
  const grupos = await gruposDuplicados(empresaId);
  return grupos.map((g) => ({ ...g, contas: g.contas.map((c) => ({ ...c, href: hrefContaPagar(c.id) })) }));
}
export type GrupoNaTela = Awaited<ReturnType<typeof telaDuplicadas>>[number];
