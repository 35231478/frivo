import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { recorrenciaSchema } from "@/lib/compras/recorrencia";
import { ErroRecorrencia, listarRecorrencias, salvarRecorrencia } from "@/lib/compras/recorrencia-server";
import { fornecedorAoGravar, prepararEscolha } from "@/lib/clientes/escolha-server";

/**
 * Frente F, item 3: os PEDIDOS DE COMPRA RECORRENTES da empresa.
 *   GET  → lista (Compras › Visualizar)
 *   POST → cria a regra (Compras › Gerenciar)
 */
export async function GET() {
  const { erro, resposta, session } = await exigirPermissao("compras", "visualizar");
  if (erro) return resposta;
  const semModulo = await exigirModuloNaApi(session.user.empresaId, "compras");
  if (semModulo) return semModulo;
  return NextResponse.json(await listarRecorrencias(session.user.empresaId), { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const { erro, resposta, session } = await exigirPermissao("compras", "gerenciar");
  if (erro) return resposta;
  const u = session.user;
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const p = recorrenciaSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  // Cadastro único, fase 2: quem é só Cliente vem com prefixo; confere sem gravar e marca ao gravar a regra
  const escolha = await prepararEscolha(u, "fornecedor", p.data.fornecedorId, "fornecedorId");
  if (!escolha.ok) return escolha.resposta;
  try {
    return NextResponse.json(await salvarRecorrencia(u.empresaId, u.id, { ...p.data, fornecedorId: escolha.marca ? null : p.data.fornecedorId }, undefined, escolha.marca ? fornecedorAoGravar(escolha.gravar) : undefined), { status: 201 });
  } catch (e) {
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
