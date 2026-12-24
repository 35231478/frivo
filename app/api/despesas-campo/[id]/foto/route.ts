import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { PERMISSOES_VER_DESPESAS } from "@/lib/despesas-campo/acesso";
import { fotoDaDespesa, soEscritorio } from "@/lib/execucao/despesas";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";

type Params = { params: Promise<{ id: string }> };

/** A foto do cupom (escritório: qualquer despesa da empresa). */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao(PERMISSOES_VER_DESPESAS);
  if (guard.erro) return guard.resposta;
  const fora = soEscritorio(guard.session);
  if (fora) return fora;
  const { id } = await params;
  const foto = await fotoDaDespesa(guard.session.user.empresaId, id);
  if (!foto) return NextResponse.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  // Fotos fora do banco (b): do banco ou do armazenamento (só chave da empresa). Sem cache fixo: a correção troca a foto
  return respostaDoArquivo(guard.session.user.empresaId, { nome: "cupom.jpg", ...foto }, true);
}
