import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { MSG_SEM_TECNICO } from "@/lib/linha-do-tempo/regras";
import { moverAtividade } from "@/lib/despacho/mover-server";

const corpoSchema = z.object({
  atividadeId: z.string().min(1),
  /** O técnico da linha de onde a barra saiu (null = linha "Sem técnico") */
  de: z.string().min(1).nullable(),
  /** O técnico da linha onde ela caiu */
  para: z.string().min(1).nullable(),
  dia: z.string(),
  /** null = a atividade sem hora marcada só troca de linha e segue sem hora (D-65) */
  hora: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  /** A hora em que a barra estava na tela de quem arrastou (null = sem horário) */
  horaNaTela: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  /** A pessoa viu o conflito na confirmação e escolheu mover mesmo assim */
  confirmarConflito: z.boolean().optional(),
}).strict();

/**
 * LINHA DO TEMPO — arrastar a atividade para outro horário e/ou outro técnico (depois da confirmação na tela).
 *
 * As travas e regras são as da Agenda, reaproveitadas: "ordens › editar" (sem ela 403), o painel do técnico não
 * reagenda, "Ver só os próprios" (fora do escopo, 404), OS concluída ou cancelada não move (a mesma mensagem do
 * arrastar da Agenda), a COMPETÊNCIA do técnico no tipo de OS e técnico ativo (lib/atividade-tecnicos ›
 * resolverTecnicos, a mesma regra de quem edita a atividade) e o CONFLITO com outra visita marcada do técnico
 * (409 com a lista; só move com `confirmarConflito`). Depois: a data prevista da OS, o push "OS reagendada", o
 * histórico e o status — o mesmo helper do PATCH da Agenda (lib/os/reagendar-server). A regra fica em
 * lib/despacho/mover-server, a mesma da ação em lote da lista de Atividades.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id!;

  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { atividadeId, de, para, hora, horaNaTela, confirmarConflito } = lido.data;
  const dia = lerDia(lido.data.dia);
  const [hh, mm] = (hora ?? "00:00").split(":").map(Number);
  if (!dia) return NextResponse.json({ erro: "Data inválida. Confira o campo." }, { status: 400 });
  if (hh > 23 || mm > 59) return NextResponse.json({ erro: "Hora inválida. Use o formato 00:00." }, { status: 400 });
  if (!para) return NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 400 });

  const r = await moverAtividade({ empresaId, usuarioId }, { atividadeId, dia, hora, manterSemHora: hora === null, troca: { de, para }, confirmarConflito, conferirTela: true, ...(horaNaTela !== undefined && { naTela: { dia, hora: horaNaTela } }), origem: "na Linha do tempo" });
  if (!r.ok) {
    if (r.resposta) return r.resposta;
    return NextResponse.json({ erro: r.erro, ...(r.conflitos && { conflitos: r.conflitos }), ...(r.codigo && { codigo: r.codigo }) }, { status: r.status });
  }
  return NextResponse.json({ ok: true });
}
