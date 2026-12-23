import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { ehTipoLancamento } from "@/lib/importacoes/lancamentos";
import { buscarParaDocumento, type SituacaoBusca } from "@/lib/importacoes/parecidos-server";

const SITUACOES: SituacaoBusca[] = ["TODAS", "ABERTAS", "BAIXADAS"];

/**
 * GET /api/contas-pagar/importacoes/buscar?tipo=DESPESA&q=&situacao=&valor= — Pesquisar lançamento: as contas que já existem,
 * para anexar o documento da fila em vez de criar outra. Despesa pede Financeiro › fluxo de caixa; receita, Contas a
 * receber. Conta de folha só aparece para quem tem a permissão Folha.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, tipo = sp.get("tipo");
  if (!ehTipoLancamento(tipo)) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const guard = await exigirPermissao("financeiro", tipo === "RECEITA" ? "contasReceber" : "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!, valor = Number(sp.get("valor"));
  const situacao = SITUACOES.find((s) => s === sp.get("situacao")) ?? "TODAS";
  return NextResponse.json(await buscarParaDocumento(u.empresaId, { tipo, q: sp.get("q"), situacao, valor: Number.isFinite(valor) && valor > 0 ? valor : null }, semFolhaPara(u)));
}
