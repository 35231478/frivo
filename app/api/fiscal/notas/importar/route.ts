import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ErroEmissao } from "@/lib/nfse/emissao-server";
import { conferirImportacao, importarNotas } from "@/lib/nfse/importar-server";
import { MAX_ARQUIVOS_IMPORTAR, MAX_SOMA_IMPORTAR } from "@/lib/nfse/importar-xml";

const schema = z.object({
  arquivos: z.array(z.object({ nome: z.string().max(260), xml: z.string().max(MAX_SOMA_IMPORTAR) }).strict()).min(1).max(MAX_ARQUIVOS_IMPORTAR),
  /** Sem as escolhas, só confere */
  notas: z.array(z.object({ chave: z.string().max(20), clienteId: z.string().min(1).max(40), medicaoId: z.string().max(40).nullish() }).strict()).min(1).max(1000).optional(),
}).strict();

/**
 * POST /api/fiscal/notas/importar — "Importar" de Notas fiscais (lib/nfse/importar-server): sem `notas`, lê e confere os
 * XML; com `notas`, grava as escolhidas. Nada vai à prefeitura. Financeiro › Fiscal; vincular a uma fatura pede também
 * Financeiro › Faturas. Empresa da sessão; o somente leitura é barrado no middleware.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const lido = schema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Pedido inválido. Confira os arquivos e tente de novo." }, { status: 400 });
  const { arquivos, notas } = lido.data;
  const faturas = pode(user.permissoes as Permissoes, "financeiro", "medicoes", user.role);
  if (!faturas && notas?.some((n) => n.medicaoId)) return NextResponse.json({ erro: "Vincular à fatura requer a permissão Financeiro › Faturas." }, { status: 403 });
  try {
    if (notas) return NextResponse.json(await importarNotas({ id: user.id, empresaId: user.empresaId }, arquivos, notas));
    const linhas = await conferirImportacao(user.empresaId, arquivos);
    return NextResponse.json({ linhas: faturas ? linhas : linhas.map((l) => ({ ...l, faturas: [] })) });
  } catch (e) {
    if (e instanceof ErroEmissao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
