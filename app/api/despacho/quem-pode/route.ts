import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { filtroOrdens, soProprios } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { MAX_LOTE_ATIVIDADES, SEM_TECNICO_ATIVO } from "@/lib/despacho/regras";
import { distribuir, quemPode, type QuemPode } from "@/lib/despacho/quem-pode";
import { candidatosDoDia, localDe, minutosBR } from "@/lib/despacho/quem-pode-server";

const id = z.string().min(1).max(40);
const corpoSchema = z.object({ ids: z.array(id).min(1).max(MAX_LOTE_ATIVIDADES), /** Quem faltou: não entra na sugestão (SEM_TECNICO_ATIVO: as visitas sem técnico ou de quem saiu da empresa) */ exceto: id }).strict();

/**
 * QUEM PODE COBRIR estas visitas: para cada uma, os técnicos na ordem de quem está livre e perto, e o sugerido, sem dar duas
 * visitas no mesmo horário para a mesma pessoa. Só leitura (quem grava é app/api/atividades/lote). "ordens › editar"; só as
 * visitas da empresa, do escopo de quem pede, marcadas para um dia e ainda sem início.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos." }, { status: 400 });
  const { ids, exceto } = lido.data;
  const semTecnico = exceto === SEM_TECNICO_ATIVO;
  const visitas = await prisma.atividadeOs.findMany({
    where: {
      empresaId: u.empresaId, id: { in: [...new Set(ids)] }, status: "AGENDADA", dataAgendada: { not: null }, ordemServico: filtroOrdens(u),
      OR: semTecnico ? [{ tecnicoId: null }, { tecnico: { ativo: false } }] : [{ tecnicoId: exceto }, { tecnicosEquipe: { some: { tecnicoId: exceto } } }],
    },
    select: { id: true, dataAgendada: true, semHorario: true, duracaoMin: true, tipoOsId: true, ordemServico: { select: { unidade: { select: { latitude: true, longitude: true } } } } },
    orderBy: { dataAgendada: "asc" },
  });
  const itens: { id: string; sugerido: string | null; opcoes: QuemPode[] }[] = [];
  const agora = new Date();
  for (const dia of [...new Set(visitas.map((v) => chaveDiaBR(v.dataAgendada!)))]) {
    const doDia = visitas.filter((v) => chaveDiaBR(v.dataAgendada!) === dia).map((v) => ({
      id: v.id, inicioMin: v.semHorario ? null : minutosBR(v.dataAgendada!), duracaoMin: v.duracaoMin, tipoOsId: v.tipoOsId, local: localDe(v.ordemServico.unidade),
    }));
    const candidatos = await candidatosDoDia(u.empresaId, dia, { agora, exceto: semTecnico ? null : exceto, semNumero: soProprios(u, "ordens"), verPosicao: pode(u.permissoes, "equipes", "gerenciar", u.role) });
    const sugeridos = distribuir(doDia, candidatos);
    for (const v of doDia) itens.push({ id: v.id, sugerido: sugeridos.get(v.id) ?? null, opcoes: quemPode(v, candidatos) });
  }
  return NextResponse.json({ itens }, { headers: { "Cache-Control": "private, no-store" } });
}
