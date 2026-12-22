import { NextResponse } from "next/server";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";
import { temModulo } from "@/lib/modulos/servidor";
import { entraNoAtendimento, papelNoAtendimento } from "@/lib/whatsapp/atendimento";
import { contadorDaCaixa } from "@/lib/whatsapp/atendimento-server";

/**
 * O CONTADOR das solicitações pendentes — o mínimo para o Calendário saber que chegou chamado novo
 * sem pagar a lista inteira a cada minuto: quantas há e o `criadoEm` da mais recente. Um count e um
 * max no índice que já existe; nada de descrição, joins ou fotos (isso é /api/solicitacoes, que só
 * roda quando a gaveta abre). Mesma permissão da gaveta.
 *
 * Atendimento WhatsApp (PR 2): a MESMA caixa conta as conversas abertas do WhatsApp que a pessoa vê (quem atende ou
 * vê todas, com o módulo ligado) — e a conversa nova (ou reaberta) é "chegou coisa nova" para o vigia, como o chamado.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "excluir"], ["atendimento", "atender"], ["atendimento", "verTodas"]]);
  if (guard.erro) return guard.resposta;
  const barrado = bloqueioPainelTecnico(guard.session); // a caixa é do escritório: o app do técnico não a usa
  if (barrado) return barrado;
  const u = guard.session.user!;
  const empresaId = u.empresaId;

  const veOs = pode(u.permissoes, "ordens", "editar", u.role) || pode(u.permissoes, "ordens", "excluir", u.role);
  const papel = papelNoAtendimento({ id: u.id!, permissoes: u.permissoes, role: u.role });
  const veWhatsapp = entraNoAtendimento(papel) && (await temModulo(empresaId, "whatsapp"));

  const where = comEscopo({ empresaId, ...SOLICITACAO_PENDENTE }, filtroOrdens(u)); // COM-1: escopo
  const [totalOs, ultima, wa] = await Promise.all([
    veOs ? prisma.ordemServico.count({ where }) : Promise.resolve(0),
    veOs ? prisma.ordemServico.findFirst({ where, orderBy: { criadoEm: "desc" }, select: { criadoEm: true } }) : Promise.resolve(null),
    veWhatsapp ? contadorDaCaixa(empresaId, papel) : Promise.resolve({ total: 0, maisRecenteEm: null }),
  ]);
  const datas = [ultima?.criadoEm, wa.maisRecenteEm].filter((d): d is Date => !!d);
  const maisRecenteEm = datas.length ? new Date(Math.max(...datas.map((d) => d.getTime()))) : null;

  return NextResponse.json(
    { total: totalOs + wa.total, maisRecenteEm },
    { headers: { "Cache-Control": "no-store" } },
  );
}
