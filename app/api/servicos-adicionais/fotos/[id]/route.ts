import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { respostaAnexo } from "@/lib/anexos-server";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS } from "@/lib/arquivos/servidor";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";

type Params = { params: Promise<{ id: string }> };

/** A imagem de uma foto de serviço adicional, da empresa da sessão. */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "visualizar"], ["equipamentos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const escopo = escopoDaSessao(guard.session);
  const foto = await prisma.servicoAdicionalFoto.findFirst({
    where: { id, empresaId: guard.session.user.empresaId, ...(escopo.restrito && { servico: { atividade: filtroEscopo(escopo) } }) },
    select: { url: true },
  });
  if (!foto) return NextResponse.json({ erro: "Foto não encontrada" }, { status: 404 });
  // A foto de um id não muda: o navegador guarda a já vista (antes, cada visita relia a foto inteira do banco)
  const r = respostaAnexo({ nome: `adicional-${id}.jpg`, conteudo: foto.url }, true);
  r.headers.set("Cache-Control", `private, max-age=${CACHE_ARQUIVO_FIXO_SEGUNDOS}, immutable`);
  return r;
}
