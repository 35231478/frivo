/**
 * REGRAS DE REPETIÇÃO SEM FIM, por empresa (Contas a pagar, P4; docs/contas-pagar/p4-repeticao.md).
 * SÓ LEITURA: só SELECT. Não grava nada, não muda nenhuma regra nem conta.
 *
 * Roda ANTES do SQL do P4 (prisma/sql/2027-05-22_repeticao_contas_pagar.sql): lê só colunas que já existem hoje. Para
 * cada empresa, conta as regras ATIVAS sem término (sem data final e sem número de ocorrências), que o cron segue
 * abrindo, e quantas contas cada uma já abriu (em aberto, pagas e canceladas). O resultado vai para o Edione: quando não
 * sobrar nenhuma, o passo do cron sai num PR próprio.
 *
 *   DATABASE_URL=… npx vite-node --config vitest.config.ts scripts/financeiro/recorrencias-sem-fim.ts
 *   … -- --csv                      (uma linha por regra, separada por ";", para abrir na planilha)
 *   … -- --empresa <id>[,<id>]      (só essas empresas)
 */
import { prisma } from "@/lib/prisma";

export interface RegraSemFim {
  empresaId: string; empresa: string; id: string; descricao: string; favorecido: string;
  passoMeses: number; valor: number; inicio: string; contas: number; abertas: number; pagas: number; canceladas: number;
}

/** As regras ativas sem término, com as contas que cada uma já abriu (só SELECT, só colunas de antes do P4) */
export async function regrasSemFim(empresas?: string[]): Promise<RegraSemFim[]> {
  const linhas = await prisma.$queryRawUnsafe<{
    empresa_id: string; empresa: string; id: string; descricao: string; favorecido: string; passo: number; valor: string;
    ano: number; mes: number; contas: number; abertas: number; pagas: number; canceladas: number;
  }[]>(`
    SELECT r."empresa_id", coalesce(e."nomeFantasia", e."nome") AS "empresa", r."id", r."descricao",
      r."favorecido_nome" AS "favorecido", r."passo_meses" AS "passo", r."valor"::text AS "valor",
      r."inicio_ano" AS "ano", r."inicio_mes" AS "mes",
      count(c."id")::int AS "contas",
      count(c."id") FILTER (WHERE c."status" IN ('PENDENTE', 'VENCIDO', 'PAGO_PARCIAL'))::int AS "abertas",
      count(c."id") FILTER (WHERE c."status" = 'PAGO_TOTAL')::int AS "pagas",
      count(c."id") FILTER (WHERE c."status" = 'CANCELADO')::int AS "canceladas"
    FROM "contas_pagar_recorrencias" r
    JOIN "empresas" e ON e."id" = r."empresa_id"
    LEFT JOIN "contas_pagar" c ON c."recorrencia_id" = r."id"
    WHERE r."situacao" = 'ATIVA' AND r."ocorrencias" IS NULL AND (r."fim_ano" IS NULL OR r."fim_mes" IS NULL)
      ${empresas?.length ? `AND r."empresa_id" = ANY($1::text[])` : ""}
    GROUP BY r."id", e."id"
    ORDER BY 2, r."descricao"`, ...(empresas?.length ? [empresas] : []));
  return linhas.map((l) => ({
    empresaId: l.empresa_id, empresa: l.empresa, id: l.id, descricao: l.descricao, favorecido: l.favorecido,
    passoMeses: l.passo, valor: Number(l.valor), inicio: `${String(l.mes).padStart(2, "0")}/${l.ano}`,
    contas: l.contas, abertas: l.abertas, pagas: l.pagas, canceladas: l.canceladas,
  }));
}

async function main() {
  const args = process.argv.slice(2);
  const csv = args.includes("--csv");
  const empresas = args.flatMap((a, i) => (args[i - 1] === "--empresa" ? a.split(",") : [])).filter(Boolean);
  const todas = await regrasSemFim(empresas);
  if (csv) {
    console.log("empresa;regra;favorecido;a cada (meses);valor;início;contas;em aberto;pagas;canceladas");
    for (const r of todas) {
      console.log([r.empresa, r.descricao, r.favorecido, r.passoMeses, r.valor.toFixed(2).replace(".", ","), r.inicio, r.contas, r.abertas, r.pagas, r.canceladas]
        .map((v) => String(v).replaceAll(";", ",")).join(";"));
    }
    return;
  }
  if (!todas.length) { console.log("Nenhuma regra sem fim ativa."); return; }
  const porEmpresa = new Map<string, RegraSemFim[]>();
  for (const r of todas) porEmpresa.set(r.empresa, [...(porEmpresa.get(r.empresa) ?? []), r]);
  for (const [empresa, regras] of porEmpresa) {
    console.log(`\n${empresa}: ${regras.length} ${regras.length === 1 ? "regra sem fim" : "regras sem fim"}, ${regras.reduce((s, r) => s + r.contas, 0)} contas abertas por elas`);
    for (const r of regras) {
      console.log(`  ${r.descricao} (${r.favorecido || "sem fornecedor"}), a cada ${r.passoMeses} ${r.passoMeses === 1 ? "mês" : "meses"} desde ${r.inicio}: ${r.contas} contas (${r.abertas} em aberto, ${r.pagas} pagas, ${r.canceladas} canceladas)`);
    }
  }
}

if (!process.env.VITEST) {
  main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
}
