import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { linhaAtividade } from "@/lib/atividades/lista";
import { SELECT_ATIVIDADE_LISTA } from "@/lib/atividades/lista-server";
import { MAX_LOTE_ATIVIDADES } from "@/lib/despacho/regras";
import { ATIVIDADE_EM_ABERTO, STATUS_OS_EM_ABERTO } from "@/lib/os/sem-tecnico";
import { rotuloDaOs } from "@/lib/os/rotulo";

const id = z.string().min(1).max(40);
const corpoSchema = z.union([z.object({ tecnicoId: id }).strict(), z.object({ osIds: z.array(id).min(1).max(2000) }).strict()]);

/**
 * AS VISITAS A TROCAR DE TÉCNICO, para a janela "Trocar técnico" aberta fora da lista de Atividades:
 *  - `tecnicoId`: as visitas marcadas e sem início de quem está saindo da empresa (o responsável ou alguém da equipe);
 *  - `osIds`: nas OS marcadas em "OS sem técnico", as visitas sem técnico ou com o de quem já saiu.
 * Só leitura (quem grava é app/api/atividades/lote, com as mesmas travas). Volta também o que a janela não troca, com o número da
 * OS: a OS sem visita marcada (agenda na própria OS) e a visita que já começou.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const u = guard.session.user!;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos." }, { status: 400 });
  const osIds = "osIds" in lido.data ? [...new Set(lido.data.osIds)] : null;
  const tecnicoId = "tecnicoId" in lido.data ? lido.data.tecnicoId : null;
  const daOs = { ...(osIds && { id: { in: osIds } }), status: { in: [...STATUS_OS_EM_ABERTO] } };
  const quem = tecnicoId
    ? { OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }] }
    : { OR: [{ tecnicoId: null }, { tecnico: { ativo: false } }] };

  const [visitas, colaboradores, ordens] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: { empresaId: u.empresaId, status: { in: [...ATIVIDADE_EM_ABERTO] }, ordemServico: { AND: [filtroOrdens(u), daOs] }, ...quem },
      select: SELECT_ATIVIDADE_LISTA, orderBy: [{ dataAgendada: "asc" }, { id: "asc" }],
    }),
    prisma.tecnico.findMany({ where: { empresaId: u.empresaId, ativo: true, ...(tecnicoId && { id: { not: tecnicoId } }) }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    osIds ? prisma.ordemServico.findMany({ where: { AND: [filtroOrdens(u), daOs], empresaId: u.empresaId }, select: { id: true, numero: true }, orderBy: { numero: "asc" } }) : [],
  ]);
  const podeTrocar = visitas.filter((v) => v.status === "AGENDADA" && v.dataAgendada);
  const comVisita = new Set(visitas.filter((v) => v.dataAgendada).map((v) => v.ordemServico.id));
  return NextResponse.json({
    linhas: podeTrocar.slice(0, MAX_LOTE_ATIVIDADES).map((a) => linhaAtividade(a)),
    restantes: Math.max(0, podeTrocar.length - MAX_LOTE_ATIVIDADES),
    semData: (osIds ? ordens.filter((o) => !comVisita.has(o.id)).map((o) => o.numero) : [...new Set(visitas.filter((v) => !v.dataAgendada).map((v) => v.ordemServico.numero))]).map((n) => rotuloDaOs(n)),
    emAndamento: [...new Set(visitas.filter((v) => v.status === "EM_ANDAMENTO").map((v) => rotuloDaOs(v.ordemServico.numero)))],
    colaboradores: colaboradores.map((c) => ({ value: c.id, label: c.nome })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}
