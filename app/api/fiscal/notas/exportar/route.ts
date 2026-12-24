import { NextRequest, NextResponse } from "next/server";
import { chaveHojeBR } from "@/lib/fuso";
import { csvDasNotas } from "@/lib/nfse/central-server";
import { guardaDoLote } from "@/lib/nfse/lote-rota";
import { corpoDoTexto } from "@/lib/pdf/fluxo";

/** O arquivo do ano inteiro de uma empresa grande passa dos segundos do padrão da hospedagem */
export const maxDuration = 60;

/**
 * "Exportar" da tela Notas fiscais de serviço: GET com os parâmetros da URL da tela (período, busca, situação,
 * ambiente, ordem) = o CSV das notas do filtro. A mesma guarda da tela (Financeiro › Fiscal e o módulo Fiscal ligado);
 * só leitura, então o Contador também exporta. Empresa da sessão.
 */
export async function GET(req: NextRequest) {
  const guard = await guardaDoLote();
  if (guard.erro) return guard.resposta;
  const csv = await csvDasNotas(guard.session.user!.empresaId, Object.fromEntries(req.nextUrl.searchParams));
  return new NextResponse(corpoDoTexto(csv), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="notas-fiscais-de-servico-${chaveHojeBR()}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
