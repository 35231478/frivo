import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { atorDaSessao } from "@/lib/execucao/contexto";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { fotoDaDespesa } from "@/lib/execucao/despesas";

type Params = { params: Promise<{ id: string }> };

/** A foto do cupom de uma despesa DO PRÓPRIO colaborador (a de outro: não encontrada). */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const { id } = await params;
  const foto = await fotoDaDespesa(guard.session.user.empresaId, id, { ator: atorDaSessao(guard.session) });
  if (!foto) return NextResponse.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  // Fotos fora do banco (b): do banco ou do armazenamento (só chave da empresa). Sem cache fixo: a correção troca a foto
  return respostaDoArquivo(guard.session.user.empresaId, { nome: "cupom.jpg", ...foto }, true);
}
