import { NextRequest, NextResponse } from "next/server";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";
import {
  atualizarCancelamento, contextoCancelamento, desistirDaSubstituicao, ErroCancelamento, iniciarSubstituicao, pedirCancelamento, registrarNaPrefeitura,
} from "@/lib/nfse/cancelamento-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Cancelar a NFS-e autorizada (lib/nfse/cancelamento-server). Permissão própria: Financeiro › Cancelar NFS-e. Empresa
 * da sessão (nota de outra = 404). O perfil somente leitura (Contador) nem chega ao POST: o middleware recusa.
 *  GET  → o que a tela mostra: a regra da prefeitura (prazo, cidade, substituição), os motivos e os efeitos possíveis
 *  POST { acao: "cancelar" | "prefeitura" | "substituir" | "desistir" | "consultar", codigo, motivo, efeitos[], protocolo }
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "cancelarNfse");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const { id } = await params;
  try {
    return NextResponse.json(await contextoCancelamento(user.empresaId, id, new Date(), pode(user.permissoes, "orcamentos", "excluir", user.role)));
  } catch (e) {
    if (e instanceof ErroCancelamento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "cancelarNfse");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const ator = { id: user.id ?? null, empresaId: user.empresaId, cancelaVenda: pode(user.permissoes, "orcamentos", "excluir", user.role) };
  const { id } = await params;
  const corpo = await req.json().catch(() => null);
  if (!corpo || typeof corpo !== "object") return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    switch (corpo.acao) {
      case "cancelar": return NextResponse.json(await pedirCancelamento(ator, id, corpo));
      case "prefeitura": return NextResponse.json(await registrarNaPrefeitura(ator, id, corpo));
      case "substituir": return NextResponse.json(await iniciarSubstituicao(ator, id, corpo));
      case "desistir": return NextResponse.json(await desistirDaSubstituicao(ator, id));
      case "consultar": {
        await contextoCancelamento(user.empresaId, id); // a nota é da empresa (senão 404)
        return NextResponse.json({ status: await atualizarCancelamento(id, ator.id, new Date(), { forcar: true }) });
      }
      default: return NextResponse.json({ erro: "Ação desconhecida." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof ErroCancelamento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
