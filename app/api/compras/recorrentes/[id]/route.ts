import { juntarConfig, lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { recorrenciaSchema } from "@/lib/compras/recorrencia";
import { ErroRecorrencia, excluirRecorrencia, recorrenciaGravada, salvarRecorrencia } from "@/lib/compras/recorrencia-server";
import { fornecedorAoGravar, prepararEscolha } from "@/lib/clientes/escolha-server";

const ROTULOS = {
  nome: "Nome", fornecedorId: "Fornecedor", compradorId: "Comprador", motivo: "Motivo", observacao: "Observação", frequencia: "Repete",
  intervalo: "A cada", proximaEm: "Próxima data", fimEm: "Fim", itens: "Itens",
};

/** Frente F, item 3: edita o pedido recorrente (Compras › Gerenciar). Os pedidos já gerados não mudam. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("compras", "gerenciar");
  if (erro) return resposta;
  const u = session.user;
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const { id } = await params;
  const envio = lerEnvio(await req.json().catch(() => null));
  const p = recorrenciaSchema.safeParse(envio.corpo);
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  // Cadastro único, fase 2: quem é só Cliente vem com prefixo; confere sem gravar e marca ao gravar a regra
  try {
    // 41ª volta: duas pessoas na mesma regra. Com a tela antiga, o Salvar religava a pausada e voltava a próxima data já
    // gerada (um pedido em dobro): o que esta pessoa não mexeu fica como está gravado
    const { dados, mudou } = juntarConfig({ envio, lido: p.data, antesLido: recorrenciaSchema.safeParse(envio.antes).data, gravado: await recorrenciaGravada(u.empresaId, id), rotulos: ROTULOS });
    if (mudou) return NextResponse.json(mudou, { status: 409 });
    const escolha = await prepararEscolha(u, "fornecedor", dados.fornecedorId, "fornecedorId");
    if (!escolha.ok) return escolha.resposta;
    return NextResponse.json(await salvarRecorrencia(u.empresaId, u.id, { ...dados, fornecedorId: escolha.marca ? null : dados.fornecedorId }, id, escolha.marca ? fornecedorAoGravar(escolha.gravar) : undefined));
  } catch (e) {
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

/** Exclui o pedido recorrente (Compras › Gerenciar): para de repetir. Os pedidos já gerados continuam. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("compras", "gerenciar");
  if (erro) return resposta;
  const semModulo = await exigirModuloNaApi(session.user.empresaId, "compras");
  if (semModulo) return semModulo;
  try {
    await excluirRecorrencia(session.user.empresaId, (await params).id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
