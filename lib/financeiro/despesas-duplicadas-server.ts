/**
 * COBRANÇA C5 — despesas possivelmente duplicadas (o servidor). A regra está em lib/financeiro/despesas-duplicadas.
 * Sempre da empresa da sessão: o banco só devolve contas dela, e "Não são duplicadas" só marca contas dela.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import {
  detalheConferida, DIAS_PAGAS_EM_DOBRO, montarGrupos, TIPO_DUPLICIDADE_CONFERIDA, URL_DESPESAS_DUPLICADAS,
  type ContaDuplicidade, type GrupoDuplicidade,
} from "@/lib/financeiro/despesas-duplicadas";
import { chaveHojeBR } from "@/lib/fuso";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";
import { contasDeFolha } from "@/lib/financeiro/sigilo-folha-server";

/**
 * O nome do fornecedor comparável no SQL, como o nomeComparavel do JS: minúsculo, sem acento (translate, sem depender
 * da extensão unaccent) e com os espaços juntados. O SQL só pré-seleciona; o agrupamento final é o do JS.
 */
const COM_ACENTO = "áàâãäåéèêëíìîïóòôõöúùûüçñýÿ";
const SEM_ACENTO = "aaaaaaeeeeiiiiooooouuuucnyy";
const nomeSql = (col: Prisma.Sql) =>
  Prisma.sql`btrim(regexp_replace(translate(lower(${col}), ${COM_ACENTO}, ${SEM_ACENTO}), '[[:space:]]+', ' ', 'g'))`;

interface LinhaBanco {
  id: string; numero: string; descricao: string; fornecedor_id: string | null; fornecedor: string;
  valor: unknown; vencimento: string; status: string; lancamento_id: string | null; conferida: boolean;
}

/**
 * As contas que têm uma "gêmea" (uma das duas em aberto, ou as duas pagas e vencidas de `pagasDesde` em diante): mesmo fornecedor (cadastro, ou o nome quando nenhuma das duas tem
 * cadastro), mesmo valor, mesmo dia de vencimento, lançamento diferente. O agrupamento final é o puro (montarGrupos).
 */
async function candidatas(empresaId: string, pagasDesde: string): Promise<ContaDuplicidade[]> {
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
            AND (a.status::text IN ('PENDENTE', 'VENCIDO', 'PAGO_PARCIAL') OR c.status::text IN ('PENDENTE', 'VENCIDO', 'PAGO_PARCIAL')
                 OR to_char(c.data_vencimento, 'YYYY-MM-DD') >= ${pagasDesde})
            AND a.valor_total = c.valor_total
            AND a.data_vencimento::date = c.data_vencimento::date
            AND COALESCE(a.lancamento_id, a.id) <> COALESCE(c.lancamento_id, c.id)
            AND (a.fornecedor_id = c.fornecedor_id
                 OR (a.fornecedor_id IS NULL AND c.fornecedor_id IS NULL
                     AND ${nomeSql(Prisma.sql`a.fornecedor`)} = ${nomeSql(Prisma.sql`c.fornecedor`)} AND btrim(c.fornecedor) <> ''))
       )
     ORDER BY c.data_vencimento ASC, c.numero ASC`;
  return linhas.map((l) => ({
    id: l.id, numero: l.numero, descricao: l.descricao, fornecedorId: l.fornecedor_id, fornecedor: l.fornecedor,
    valor: Number(l.valor), vencimento: l.vencimento, status: l.status, lancamentoId: l.lancamento_id, conferida: !!l.conferida,
  }));
}

export async function gruposDuplicados(empresaId: string): Promise<GrupoDuplicidade[]> {
  const pagasDesde = chaveHojeBR(-DIAS_PAGAS_EM_DOBRO);
  return montarGrupos(await candidatas(empresaId, pagasDesde), pagasDesde);
}

export const SEM_DESPESAS_DUPLICADAS = { despesasDuplicadas: 0, despesasDuplicadasHref: URL_DESPESAS_DUPLICADAS };

/**
 * O sino e o painel: quantos GRUPOS a conferir. O toque abre a tela de conferência; com um grupo só de duas contas,
 * também a tela (é nela que está o "Não são duplicadas"). `semFolha`: sem os grupos de folha, como a tela, para quem não
 * tem a permissão (senão o aviso diz 1, a tela abre vazia e a pessoa fica sabendo que há folha lançada em dobro).
 */
export async function contarDespesasDuplicadas(empresaId: string, semFolha = false) {
  const grupos = await telaDuplicadas(empresaId, semFolha);
  return { despesasDuplicadas: grupos.length, despesasDuplicadasHref: URL_DESPESAS_DUPLICADAS };
}

/**
 * "Não são duplicadas": um evento em cada conta do grupo (as da empresa, não canceladas, ainda sem a marca).
 * Devolve quantas contas da empresa vieram e quantas foram marcadas agora (menos de 2 encontradas = nada marcado).
 */
export async function marcarNaoDuplicadas(empresaId: string, ids: string[], usuarioId: string | null): Promise<{ encontradas: number; marcadas: number }> {
  const contas = await prisma.contaPagar.findMany({
    where: { empresaId, id: { in: ids }, status: { not: "CANCELADO" } },
    select: { id: true, numero: true },
  });
  if (contas.length < 2) return { encontradas: contas.length, marcadas: 0 };
  // Duas abas (ou clique duplo) ao mesmo tempo: as contas ficam travadas e a marca é relida DENTRO da transação, para o
  // evento entrar uma vez só em cada conta
  const marcadas = await prisma.$transaction(async (tx) => {
    const ids = contas.map((c) => c.id);
    await tx.$queryRaw`SELECT id FROM contas_pagar WHERE empresa_id = ${empresaId} AND id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const jaMarcadas = new Set((await tx.contaPagarEvento.findMany({
      where: { contaPagarId: { in: ids }, tipo: TIPO_DUPLICIDADE_CONFERIDA }, select: { contaPagarId: true },
    })).map((e) => e.contaPagarId));
    const novas = contas.filter((c) => !jaMarcadas.has(c.id));
    for (const c of novas) {
      const outras = contas.filter((o) => o.id !== c.id).map((o) => o.numero);
      await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: TIPO_DUPLICIDADE_CONFERIDA, detalhe: detalheConferida(outras), usuarioId }, tx);
    }
    return novas.length;
  });
  return { encontradas: contas.length, marcadas };
}

/** A tela: os grupos com o link de cada conta (`semFolha`: sem os grupos de folha, para quem não tem a permissão) */
export async function telaDuplicadas(empresaId: string, semFolha = false) {
  const todos = await gruposDuplicados(empresaId);
  const folha = semFolha ? await contasDeFolha(empresaId, todos.flatMap((g) => g.contas.map((c) => c.id))) : new Set<string>();
  const grupos = todos.filter((g) => !g.contas.some((c) => folha.has(c.id)));
  return grupos.map((g) => ({ ...g, contas: g.contas.map((c) => ({ ...c, href: hrefContaPagar(c.id) })) }));
}
export type GrupoNaTela = Awaited<ReturnType<typeof telaDuplicadas>>[number];
