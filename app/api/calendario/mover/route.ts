import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { moverAtividade } from "@/lib/despacho/mover-server";

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const corpoSchema = z.object({
  atividadeId: z.string().min(1),
  /** Para onde vai: o dia, a hora e, quando muda, a equipe da coluna e a duração */
  dia: z.string(),
  hora,
  equipe: z.object({ de: z.string().min(1).nullable(), para: z.string().min(1) }).strict().optional(),
  duracaoMin: z.number().int().min(15).max(24 * 60).optional(),
  /** O que o cartão mostrava ao ser pego: se outra pessoa já mudou a visita, a resposta é 409 com o código MUDOU */
  naTela: z.object({ dia: z.string(), hora: hora.nullable() }).strict(),
  confirmarConflito: z.boolean().optional(),
}).strict();

/**
 * AGENDA, VISÃO DIA — mudar a hora, a equipe ou a duração de uma visita. As travas são as da Linha do tempo e do arrastar
 * da Semana e do Mês (lib/despacho/mover-server): "ordens › editar", o painel do técnico não reagenda, "Ver só os
 * próprios", OS fechada, visita já começada, equipe com gente apta, choque de horário e a tela que ficou velha.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;

  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 });
  const p = lido.data;
  const dia = lerDia(p.dia);
  if (!dia) return NextResponse.json({ erro: "Data inválida." }, { status: 400 });

  const r = await moverAtividade({ empresaId: session.user!.empresaId, usuarioId: session.user!.id! }, {
    atividadeId: p.atividadeId, dia, hora: p.hora, trocaEquipe: p.equipe, duracaoMin: p.duracaoMin, naTela: p.naTela,
    confirmarConflito: p.confirmarConflito, origem: "na Agenda",
  });
  if (!r.ok) {
    if (r.resposta) return r.resposta;
    return NextResponse.json({ erro: r.erro, ...(r.conflitos && { conflitos: r.conflitos }), ...(r.codigo && { codigo: r.codigo }) }, { status: r.status });
  }
  return NextResponse.json({ ok: true });
}
