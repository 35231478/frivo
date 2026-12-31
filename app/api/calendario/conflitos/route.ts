import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { visitasDosTecnicosNoDia } from "@/lib/calendario/sugestao-server";
import { limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { conflitosNoHorario } from "@/lib/linha-do-tempo/regras";
import { semRepetir, textosDosConflitos } from "@/lib/calendario/conflito-visivel-server";
import { chaveDiaBR, partesBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";

/**
 * NOVA OS e ACEITE DA SOLICITAÇÃO — quem executa já tem visita nesse horário? Só avisa (a OS abre do mesmo jeito): a mesma conta do arrastar da
 * Agenda e da Linha do tempo. A visita que a pessoa não vê aparece sem o número (lib/calendario/conflito-visivel-server). `quando`: ISO; `tecnicos`: ids separados por vírgula; `duracao`: minutos (vazio = 60); `exceto`: a visita aberta na gaveta Editar a OS, que não choca com ela mesma.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "criar"], ["ordens", "editar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const sp = req.nextUrl.searchParams;
  const quando = new Date(sp.get("quando") ?? "");
  const pedidos = [...new Set((sp.get("tecnicos") ?? "").split(",").filter(Boolean))].slice(0, 30);
  if (Number.isNaN(quando.getTime())) return NextResponse.json({ erro: "Data inválida. Confira o dia, o mês e o ano." }, { status: 400 });
  if (!pedidos.length) return NextResponse.json({ conflitos: [], ids: [] });
  const duracao = Number(sp.get("duracao")) || null;
  const [visitas, tecnicos] = await Promise.all([
    visitasDosTecnicosNoDia(prisma, empresaId, pedidos, limitesDoDia(chaveDiaBR(quando)), sp.get("exceto") || undefined),
    prisma.tecnico.findMany({ where: { empresaId, id: { in: pedidos } }, select: { id: true, nome: true } }),
  ]);
  const p = partesBR(quando);
  const cruzam = conflitosNoHorario(visitas.map((v) => {
    const q = partesBR(v.dataAgendada!);
    return { id: v.id, inicioMin: q.hora * 60 + q.minuto, duracaoMin: v.duracaoMin, rotulo: rotuloDaOs(v.ordemServico.numero) };
  }), p.hora * 60 + p.minuto, duracao);
  const mostrados = cruzam.slice(0, 5);
  const textos = await textosDosConflitos(empresaId, mostrados);
  const conflitos = semRepetir(mostrados.map((c, i) => {
    const v = visitas.find((x) => x.id === c.id)!;
    const nomes = tecnicos.filter((t) => t.id === v.tecnicoId || v.tecnicosEquipe.some((x) => x.tecnicoId === t.id)).map((t) => t.nome);
    return `${textos[i]} (${nomes.join(", ")})`;
  }));
  // `ids`: o que a pessoa viu; o aceite recusa só o choque que apareceu depois
  return NextResponse.json({ conflitos, ids: cruzam.map((c) => c.id) });
}
