import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { escolherFoto, respostaFotoEquipamento } from "@/lib/arquivos/foto-equipamento";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { MAX_FOTOS_EXTERNA } from "@/lib/tecnico/unidade-externa";

type Params = { params: Promise<{ id: string }> };

/**
 * Item 7 (ficha do equipamento no app): a FOTO DO CADASTRO para o técnico. A mesma porta do retrato da OS (OS ›
 * Visualizar + módulo App do técnico) e só equipamento de uma atividade que ele vê (no modo técnico, as DELE) — o
 * técnico sem "Equipamentos › Visualizar" vê a foto do equipamento que está atendendo, nunca a de outro cadastro.
 * Mesmos formatos e cabeçalhos da rota do escritório (app/api/equipamentos/[id]/foto): `?f=<id>` = a foto "arquivo:"
 * com esse id; senão `?i=` = a posição (0 = a capa). O aparelho guarda a imagem no cache do app (abre sem sinal).
 *
 * Item 12 (A30+A31): `?x=1` = as fotos da UNIDADE EXTERNA (mesmos `f`/`i`). A condensadora cadastrada guarda as fotos
 * dela: abre também para quem atende uma evaporadora LIGADA a ela (a condensadora quase nunca está na OS).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  const { id } = await params;
  const externa = req.nextUrl.searchParams.get("x") === "1";

  const atividade = { empresaId, ...filtroEscopo(escopoDaSessao(guard.session)) };
  const vinculo = await prisma.atividadeEquipamento.findFirst({
    where: externa
      ? { atividade, OR: [{ equipamentoId: id, equipamento: { empresaId } }, { equipamento: { empresaId, ligadaAId: id } }] }
      : { equipamentoId: id, equipamento: { empresaId }, atividade },
    select: { atividadeId: true },
  });
  if (!vinculo) return NextResponse.json({ erro: "Sem foto" }, { status: 404 });

  const f = req.nextUrl.searchParams.get("f");
  let foto: string | null;
  if (externa) {
    const linhas = await prisma.$queryRaw<{ fotos: string[] | null }[]>`SELECT externa_fotos AS fotos FROM equipamentos WHERE id = ${id} AND empresa_id = ${empresaId} LIMIT 1`;
    const lista = linhas[0]?.fotos ?? [];
    const indice = Math.max(0, Math.min(MAX_FOTOS_EXTERNA - 1, Number(req.nextUrl.searchParams.get("i") ?? 0) || 0));
    foto = f ? escolherFoto(lista, { f }) : lista[indice] ?? null;
  } else if (f) {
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
  return respostaFotoEquipamento(empresaId, foto);
}
