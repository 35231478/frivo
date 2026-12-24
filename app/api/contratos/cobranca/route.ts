import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaRefEmpresa } from "@/lib/ref-empresa";
import { cobrancaLoteSchema, temEscolha } from "@/lib/contratos/cobranca-lote";
import { configurarCobrancas, opcoesDaCobranca } from "@/lib/contratos/cobranca-lote-server";

/**
 * "Configurar cobrança" dos contratos escolhidos na lista. GET: os serviços e as contas dos campos. POST { ids, simular?,
 * …campos }: o que muda em cada um e por que os outros ficam; sem `simular`, grava. Só contrato SUSPENSO da empresa da
 * sessão. Pede "Contratos › Editar" e, para o envio automático, as permissões do formulário (lib/contratos/automacao).
 */
export const maxDuration = 60;

export async function GET() {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await opcoesDaCobranca(guard.session.user!.empresaId), { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const lido = cobrancaLoteSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0]?.message ?? "Dados inválidos. Confira os campos." }, { status: 400 });
  const { ids, simular = false, ...escolha } = lido.data;
  if (!temEscolha(escolha)) return NextResponse.json({ erro: "Preencha ao menos um campo." }, { status: 400 });
  try {
    const linhas = await configurarCobrancas({ id: u.id, empresaId: u.empresaId, permissoes: u.permissoes, role: u.role }, ids, escolha, simular);
    return NextResponse.json({ linhas });
  } catch (e) {
    const r = respostaRefEmpresa(e);
    if (r) return r;
    throw e;
  }
}
