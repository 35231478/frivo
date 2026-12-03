import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escolherFoto, respostaFotoEquipamento } from "@/lib/arquivos/foto-equipamento";

type Params = { params: Promise<{ id: string }> };

/**
 * Serve uma foto do equipamento como imagem (escritório: Equipamentos › Visualizar), nos dois formatos
 * (lib/arquivos/foto-equipamento): `?f=<id>` = a foto "arquivo:" com esse id; senão `?i=` = a posição (0 = a capa).
 * Lê do banco só o que precisa: com `f`, só as referências curtas (nunca as data URLs); com `i`, só aquele item.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const f = req.nextUrl.searchParams.get("f");

  let foto: string | null;
  if (f) {
    const linhas = await prisma.$queryRaw<{ fotos: string[] | null }[]>`
      SELECT ARRAY(SELECT x FROM unnest(fotos) x WHERE x LIKE 'arquivo:%') AS fotos FROM equipamentos WHERE id = ${id} AND empresa_id = ${empresaId} LIMIT 1
    `;
    foto = escolherFoto(linhas[0]?.fotos, { f });
  } else {
    const indice = Math.max(0, Math.min(4, Number(req.nextUrl.searchParams.get("i") ?? 0) || 0));
    // Arrays do Postgres são 1-based
    const linhas = await prisma.$queryRaw<{ foto: string | null }[]>`
      SELECT fotos[${indice + 1}] AS foto FROM equipamentos WHERE id = ${id} AND empresa_id = ${empresaId} LIMIT 1
    `;
    foto = linhas[0]?.foto ?? null;
  }
  // O tipo sai dos BYTES e só imagem é servida (nosniff + sandbox); valor antigo que não seja imagem (HTML/SVG
  // disfarçado, URL) vira 404 — nunca executa nem redireciona. Chave de outra empresa: 404.
  return respostaFotoEquipamento(empresaId, foto);
}
