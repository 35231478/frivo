import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { daOs, filtroOrdens, soProprios } from "@/lib/escopo/proprios";
import { respostaFotoAtendimento, SELECT_LEITURA_FOTO_ATENDIMENTO } from "@/lib/arquivos/foto-atendimento";
import { CACHE_ARQUIVO_FIXO_SEGUNDOS } from "@/lib/arquivos/servidor";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";

type Params = { params: Promise<{ id: string }> };

/**
 * A imagem de uma foto de serviço adicional, da empresa da sessão. Fotos fora do banco (b): a foto mora no banco (as
 * antigas) ou no armazenamento (as novas); a leitura é a mesma da foto do atendimento (chave de outra empresa → 404).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirAlgumaPermissao([["ordens", "visualizar"], ["equipamentos", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const escopo = escopoDaSessao(guard.session);
  const foto = await prisma.servicoAdicionalFoto.findFirst({
    where: {
      id, empresaId: guard.session.user.empresaId,
      // Técnico: as atividades dele; "Ver só os próprios": as OS dele (a mesma regra da foto do atendimento)
      ...(escopo.restrito ? { servico: { atividade: filtroEscopo(escopo) } } : soProprios(guard.session.user, "ordens") && { servico: { atividade: daOs(filtroOrdens(guard.session.user)) } }),
    },
    select: SELECT_LEITURA_FOTO_ATENDIMENTO,
  });
  if (!foto) return NextResponse.json({ erro: "Foto não encontrada. Atualize a página." }, { status: 404 });
  const r = await respostaFotoAtendimento(guard.session.user.empresaId, foto, { miniatura: req?.nextUrl?.searchParams.get("tam") === "mini" });
  // A foto de um id não muda: o navegador guarda a já vista (antes, cada visita relia a foto inteira do banco)
  if (r.status === 200) r.headers.set("Cache-Control", `private, max-age=${CACHE_ARQUIVO_FIXO_SEGUNDOS}, immutable`);
  return r;
}
