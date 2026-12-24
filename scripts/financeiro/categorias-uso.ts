/**
 * USO DAS CATEGORIAS FINANCEIRAS, por empresa (plano de categorias, PR 2; docs/contas-receber/proposta.md, 1.5, passo 2).
 * SÓ LEITURA: só SELECT. Não grava nada, não muda nenhuma categoria nem conta.
 *
 * Roda ANTES do SQL do PR 2 (prisma/sql/2027-05-17_plano_categorias.sql): lê só colunas que já existem hoje. Para cada
 * categoria de cada empresa, mostra onde ela é usada (contas a receber, contas a pagar, recorrências de conta a pagar,
 * notas de compra, fornecedor como padrão e o mapa das despesas de campo) e a sugestão:
 *   só em receita → Receita · só em despesa → Despesa · nos dois lados → Usada nos dois · sem uso → (sem sugestão)
 * O resultado vai para o Edione decidir. Classificar é na tela (Categorias financeiras › A classificar).
 *
 *   DATABASE_URL=… npx vite-node --config vitest.config.ts scripts/financeiro/categorias-uso.ts
 *   … -- --csv                      (uma linha por categoria, separada por ";", para abrir na planilha)
 *   … -- --empresa <id>[,<id>]      (só essas empresas)
 */
import { prisma } from "@/lib/prisma";
import { lerMapa } from "@/lib/tecnico/despesas";
import { ROTULO_SUGESTAO, sugestaoDeUso, type UsoCategoria } from "@/lib/financeiro/plano-categorias";

interface Linha { empresa_id: string; empresa: string; id: string; nome: string; ativo: boolean; rec: number; pag: number; recor: number; notas: number; forn: number; contr: number; recrec: number; padr: number; auto: number; orc: number; comp: number }

export interface CategoriaComUso { empresaId: string; empresa: string; id: string; nome: string; ativo: boolean; uso: UsoCategoria; sugestao: string }

/** As categorias de cada empresa com o uso e a sugestão (só SELECT, só colunas de antes do PR 2) */
export async function usoPorEmpresa(empresas?: string[]): Promise<CategoriaComUso[]> {
  const linhas = await prisma.$queryRawUnsafe<Linha[]>(`
    SELECT c."empresa_id", coalesce(e."nomeFantasia", e."nome") AS "empresa", c."id", c."nome", c."ativo",
      (SELECT count(*)::int FROM "contas_receber" x WHERE x."categoria_id" = c."id") AS "rec",
      (SELECT count(*)::int FROM "contas_pagar" x WHERE x."categoria_id" = c."id") AS "pag",
      (SELECT count(*)::int FROM "contas_pagar_recorrencias" x WHERE x."categoria_id" = c."id") AS "recor",
      (SELECT count(*)::int FROM "notas_compra" x WHERE x."categoria_id" = c."id") AS "notas",
      (SELECT count(*)::int FROM "fornecedores" x WHERE x."categoria_padrao_id" = c."id") AS "forn",
      (SELECT count(*)::int FROM "contratos" x WHERE x."categoria_id" = c."id") AS "contr",
      (SELECT count(*)::int FROM "contas_receber_recorrencias" x WHERE x."categoria_id" = c."id") AS "recrec",
      (SELECT count(*)::int FROM "categorias_padrao" x WHERE x."categoria_id" = c."id") AS "padr",
      (SELECT count(*)::int FROM "conciliacao_automacoes" x WHERE x."categoria_id" = c."id") AS "auto",
      (SELECT count(*)::int FROM "orcamentos" x WHERE x."categoria_id" = c."id") AS "orc",
      (SELECT count(*)::int FROM "pedidos_compra_interno" x WHERE x."categoria_id" = c."id") AS "comp"
    FROM "categorias_financeiras" c JOIN "empresas" e ON e."id" = c."empresa_id"
    ${empresas?.length ? `WHERE c."empresa_id" = ANY($1::text[])` : ""}
    ORDER BY 2, c."nome"`, ...(empresas?.length ? [empresas] : []));
  const configs = await prisma.$queryRawUnsafe<{ empresa_id: string; mapa: unknown }[]>(`SELECT "empresa_id", "despesas_campo_categorias" AS "mapa" FROM "configuracoes"`);
  const doMapa = new Set(configs.flatMap((c) => Object.values(lerMapa(c.mapa))));
  return linhas.map((l) => {
    const uso: UsoCategoria = { contasReceber: l.rec, contasPagar: l.pag, recorrenciasPagar: l.recor, notasCompra: l.notas, fornecedores: l.forn, despesasCampo: doMapa.has(l.id) ? 1 : 0,
      contratos: l.contr, recorrenciasReceber: l.recrec, padroes: l.padr, automacoes: l.auto, orcamentos: l.orc, compras: l.comp };
    const s = sugestaoDeUso(uso);
    return { empresaId: l.empresa_id, empresa: l.empresa, id: l.id, nome: l.nome, ativo: l.ativo, uso, sugestao: s ? ROTULO_SUGESTAO[s] : "" };
  });
}

async function main() {
  const args = process.argv.slice(2);
  const csv = args.includes("--csv");
  const empresas = args.flatMap((a, i) => (args[i - 1] === "--empresa" ? a.split(",") : [])).filter(Boolean);
  const todas = await usoPorEmpresa(empresas);
  if (csv) {
    console.log("empresa;categoria;ativa;contas a receber;contas a pagar;recorrências;notas de compra;fornecedores;despesas de campo;sugestão");
    for (const c of todas) {
      const u = c.uso;
      console.log([c.empresa, c.nome, c.ativo ? "sim" : "não", u.contasReceber, u.contasPagar, u.recorrenciasPagar, u.notasCompra, u.fornecedores, u.despesasCampo ? "sim" : "não", c.sugestao]
        .map((v) => String(v).replaceAll(";", ",")).join(";"));
    }
    return;
  }
  const porEmpresa = new Map<string, CategoriaComUso[]>();
  for (const c of todas) porEmpresa.set(c.empresa, [...(porEmpresa.get(c.empresa) ?? []), c]);
  for (const [empresa, cats] of porEmpresa) {
    const conta = (s: string) => cats.filter((c) => c.sugestao === s).length;
    console.log(`\n${empresa}: ${cats.length} categorias — Receita ${conta("Receita")}, Despesa ${conta("Despesa")}, Usada nos dois ${conta("Usada nos dois")}, sem uso ${conta("")}`);
    for (const c of cats) {
      const u = c.uso;
      const onde = [u.contasReceber && `${u.contasReceber} a receber`, u.contasPagar && `${u.contasPagar} a pagar`, u.recorrenciasPagar && `${u.recorrenciasPagar} recorr.`,
        u.notasCompra && `${u.notasCompra} notas`, u.fornecedores && `${u.fornecedores} fornec.`, u.despesasCampo && "despesas de campo",
        u.orcamentos && `${u.orcamentos} orçam.`, u.compras && `${u.compras} compras`].filter(Boolean).join(", ") || "sem uso";
      console.log(`  ${(c.sugestao || "—").padEnd(15)} ${c.nome}${c.ativo ? "" : " (inativa)"}  [${onde}]`);
    }
  }
}

if (!process.env.VITEST) {
  main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
}
