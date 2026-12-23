import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { ROTA_FOTO, srcsDasFotos } from "@/lib/arquivos/foto-equipamento-ref";

const LIMITE = 200;

/**
 * Os Anexos do equipamento (como no Field), só leitura e dos registros reais: as fotos do cadastro, as fotos tiradas
 * nos atendimentos e os arquivos anexados às OS deste equipamento. As duas últimas respeitam "Ver só os próprios" e,
 * os anexos da OS, a permissão de ver OS (é a rota da OS que serve o arquivo).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("equipamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const equipamento = await prisma.equipamento.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true, fotos: true } });
  if (!equipamento) return NextResponse.json({ erro: "Equipamento não encontrado. Atualize a página." }, { status: 404 });

  const veOs = pode(u.permissoes, "ordens", "visualizar", u.role);
  const escopo = { empresaId: u.empresaId, ...filtroOrdens(u) };
  const [fotos, anexos] = await Promise.all([
    prisma.fotoAtendimento.findMany({
      where: { equipamentoId: id, empresaId: u.empresaId, atividade: { ordemServico: escopo } },
      orderBy: { criadoEm: "desc" }, take: LIMITE,
      select: { id: true, legenda: true, momento: true, criadoEm: true, atividade: { select: { ordemServico: { select: { id: true, numero: true } } } } },
    }),
    veOs
      ? prisma.osAnexo.findMany({
        where: { equipamentoId: id, ordemServico: escopo },
        orderBy: { criadoEm: "desc" }, take: LIMITE,
        select: { id: true, nome: true, tipo: true, tamanho: true, legenda: true, criadoEm: true, ordemServico: { select: { id: true, numero: true } } },
      })
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    cadastro: srcsDasFotos(equipamento.fotos, ROTA_FOTO.escritorio(id)),
    fotos: fotos.map((f) => ({
      id: f.id, legenda: f.legenda, momento: f.momento, em: f.criadoEm.toISOString(),
      mini: `/api/fotos-atendimento/${f.id}?tam=mini`, grande: `/api/fotos-atendimento/${f.id}`,
      os: { id: f.atividade.ordemServico.id, numero: String(f.atividade.ordemServico.numero) },
    })),
    anexos: anexos.map((a) => ({
      id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, legenda: a.legenda, em: a.criadoEm.toISOString(),
      href: `/api/ordens/${a.ordemServico.id}/anexos/${a.id}`,
      os: { id: a.ordemServico.id, numero: String(a.ordemServico.numero) },
    })),
    semPermissaoOs: !veOs,
  });
}
