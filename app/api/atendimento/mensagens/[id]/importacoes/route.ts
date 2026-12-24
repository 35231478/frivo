import { NextResponse } from "next/server";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { ErroFila } from "@/lib/importacoes/servidor";
import { mandarMensagemParaFila } from "@/lib/importacoes/whatsapp-server";

// A leitura de PDF e foto: até 2 tentativas de 25 s
export const maxDuration = 60;

/**
 * POST /api/atendimento/mensagens/[id]/importacoes — manda a foto ou o PDF recebido nesta conversa para a fila de
 * Importações (lib/importacoes/whatsapp-server.ts). Precisa ver a conversa (Atendimento) e lançar no Financeiro (fluxo
 * de caixa, com o módulo ligado). 201 com o documento novo; 200 quando o mesmo arquivo já estava na fila.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const fin = await exigirPermissao("financeiro", "fluxoCaixa");
  if (fin.erro) return fin.resposta;
  if (!g.importacoes) return NextResponse.json({ erro: "Sem permissão para lançar despesas. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const comIa = empresaTemModulo(await modulosDesligados(g.empresaId), MODULO_IA);
  try {
    const r = await mandarMensagemParaFila(g.empresaId, g.usuarioId, g.papel, id, { comIa });
    return NextResponse.json(r, { status: r.repetido ? 200 : 201 });
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
