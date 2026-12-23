import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaFoto } from "@/lib/anexos-server";
import { fotoDoUsuario } from "@/lib/usuario/foto-server";

type Params = { params: Promise<{ id: string }> };

/**
 * A foto de um usuário DA MESMA EMPRESA, como imagem: quem fez cada registro no Histórico da OS (que mostra o nome a quem vê
 * ordens de serviço). O tipo sai dos bytes e só imagem é servida (lib/anexos-server › respostaFoto).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foto = await fotoDoUsuario(guard.session.user!.empresaId, id);
  if (!foto) return NextResponse.json({ erro: "Sem foto" }, { status: 404 });
  return respostaFoto(foto);
}
