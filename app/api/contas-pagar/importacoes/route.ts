import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroFila, receberArquivos } from "@/lib/importacoes/servidor";
import { MAX_ARQUIVOS_POR_ENVIO, TAMANHO_MAX_DOCUMENTO } from "@/lib/importacoes/fila";

/**
 * POST /api/contas-pagar/importacoes — põe os arquivos na fila de Importações (campo `arquivo`, repetido; até 10).
 * XML da NF-e, PDF e foto, até 10 MB cada, tipo decidido pelos BYTES. O mesmo arquivo já na fila volta em `repetidos`.
 * Não lê: a tela chama /[id]/ler para cada recebido (uma leitura por pedido, dentro do tempo da função).
 * Quem pode: Financeiro › fluxo de caixa (a mesma permissão da Nova despesa); empresa da sessão.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("arquivo") ?? []).filter((f): f is File => f instanceof File && f.size > 0);
  if (!arquivos.length) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  if (arquivos.length > MAX_ARQUIVOS_POR_ENVIO) return NextResponse.json({ erro: `Envie até ${MAX_ARQUIVOS_POR_ENVIO} arquivos por vez.` }, { status: 400 });
  const lidos = [];
  for (const f of arquivos) {
    // Grande demais nem é lido para a memória
    lidos.push({ nome: f.name || "documento", bytes: f.size > TAMANHO_MAX_DOCUMENTO ? new Uint8Array(TAMANHO_MAX_DOCUMENTO + 1) : new Uint8Array(await f.arrayBuffer()) });
  }
  try {
    return NextResponse.json(await receberArquivos(u.empresaId, u.id ?? null, lidos), { status: 201 });
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
