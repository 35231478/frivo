import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import type { PodeCancelarVenda } from "@/lib/nfse/venda-da-nfse-server";
import {
  atualizarCancelamento, contextoCancelamento, desistirDaSubstituicao, ErroCancelamento, iniciarSubstituicao, pedirCancelamento, registrarNaPrefeitura,
} from "@/lib/nfse/cancelamento-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Cancelar a NFS-e autorizada (lib/nfse/cancelamento-server). Permissão própria: Financeiro › Cancelar NFS-e. Empresa
 * da sessão (nota de outra = 404). O perfil somente leitura (Contador) nem chega ao POST: o middleware recusa.
 *  GET  → o que a tela mostra: a regra da prefeitura (prazo, cidade, substituição), os motivos, os efeitos possíveis e a
 *         venda da nota (o que sai, o que continua e o que impede)
 *  POST { acao: "cancelar" | "prefeitura" | "substituir" | "desistir" | "consultar", codigo, motivo, efeitos[], venda, protocolo }
 *         venda: true = a nota e a venda. Pede também a permissão de cada parte, a mesma das telas delas
 */
/** O que o perfil cancela além da nota. O orçamento respeita também o "ver só os próprios" */
function oQuePode(u: { permissoes?: unknown; role?: string }): PodeCancelarVenda {
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes as Parameters<typeof pode>[0], m, a, u.role as Parameters<typeof pode>[3]);
  return {
    fatura: p("financeiro", "medicoes"), conta: p("financeiro", "contasReceber"),
    orcamento: async (id) => p("orcamentos", "excluir") && !(await escopoBarra("orcamento", id)),
  };
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "cancelarNfse");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  try {
    return NextResponse.json(await contextoCancelamento(guard.session.user!.empresaId, id, new Date(), oQuePode(guard.session.user!)));
  } catch (e) {
    if (e instanceof ErroCancelamento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "cancelarNfse");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const ator = { id: user.id ?? null, empresaId: user.empresaId };
  const { id } = await params;
  const corpo = await req.json().catch(() => null);
  if (!corpo || typeof corpo !== "object") return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    switch (corpo.acao) {
      case "cancelar": return NextResponse.json(await pedirCancelamento(ator, id, corpo, new Date(), oQuePode(user)));
      case "prefeitura": return NextResponse.json(await registrarNaPrefeitura(ator, id, corpo, new Date(), oQuePode(user)));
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
