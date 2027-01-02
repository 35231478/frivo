import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { prisma } from "@/lib/prisma";
import { sugestaoDeHorario } from "@/lib/calendario/sugestao-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { moverAtividade } from "@/lib/despacho/mover-server";
import { agendarPush } from "@/lib/push/eventos";
import { notificarSaidaDaVisita } from "@/lib/push/saida-visita";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";
import {
  ACAO_HISTORICO_TROCA, ACOES_LOTE_ATIVIDADES, MAX_LOTE_ATIVIDADES, MSG_MESMO_TECNICO, MSG_SEM_HORA_LIVRE, MSG_TEM_TECNICO, SEM_TECNICO_ATIVO, TEMPLATE_OUTRO_TECNICO,
} from "@/lib/despacho/regras";

export const maxDuration = 60;
const AVISOS_POR_VEZ = 5;

const id = z.string().min(1).max(40);
const corpoSchema = z.object({
  acao: z.enum(ACOES_LOTE_ATIVIDADES),
  ids: z.array(id).min(1).max(MAX_LOTE_ATIVIDADES),
  /** Remarcar: o novo dia ("aaaa-mm-dd") e, se informada, a mesma hora para todas */
  dia: z.string().optional(),
  hora: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  /** Remarcar: "Chuva"; vai no Histórico e no e-mail ao cliente */
  motivo: z.string().trim().max(80).optional(),
  /** Trocar técnico: quem sai (SEM_TECNICO_ATIVO: o responsável inativo de cada visita, ou ninguém) e quem entra */
  de: id.optional(),
  para: id.optional(),
  /** Trocar técnico, um para cada visita (quem está livre e perto): { visita: técnico } no lugar de `para` */
  destinos: z.record(id, id).optional(),
  confirmarConflito: z.boolean().optional(),
  /** Remarcar as que chocaram: cada uma na primeira hora livre do técnico no novo dia, no lugar de empilhar */
  horarioLivre: z.boolean().optional(),
  /** Remarcar: o dia e a hora que a lista mostrava de cada visita (hora null = sem horário) */
  naTela: z.record(id, z.object({ dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), hora: z.string().regex(/^\d{2}:\d{2}$/).nullable() })).optional(),
  avisarClientes: z.boolean().optional(),
  /** "Mover mesmo assim": as visitas já trocadas na primeira vez entram no mesmo aviso a quem saiu */
  jaTrocadas: z.array(id).max(MAX_LOTE_ATIVIDADES).optional(),
}).strict();

/**
 * LISTA DE ATIVIDADES — remarcar ou trocar o técnico de várias visitas de uma vez (auditoria Field, lote 9;
 * lib/despacho/regras). "ordens › editar"; o painel do técnico não reagenda. Cada visita passa pela regra da Linha do
 * tempo (lib/despacho/mover-server) e volta com o resultado dela: nunca falha o lote inteiro em silêncio. Visita de
 * outra empresa ou fora do escopo = "não encontrada". Com `avisarClientes`, a visita remarcada (dia ou hora mudou)
 * manda o e-mail "Visita remarcada" ao cliente (na troca de técnico, "Outro técnico na visita"); o resultado do aviso fica no Histórico da OS.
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
  const { acao, dia: diaTexto, hora, de, para, destinos, motivo, confirmarConflito, avisarClientes, horarioLivre } = lido.data;
  const ids = [...new Set(lido.data.ids)];

  let dia: string | null = null;
  if (acao === "remarcar") {
    dia = diaTexto ? lerDia(diaTexto) : null;
    if (!dia) return NextResponse.json({ erro: "Informe o novo dia." }, { status: 400 });
    if (hora) {
      const [hh, mm] = hora.split(":").map(Number);
      if (hh > 23 || mm > 59) return NextResponse.json({ erro: "Hora inválida. Use o formato 00:00." }, { status: 400 });
    }
  } else {
    const entram = [...new Set(destinos ? ids.map((x) => destinos[x]) : [para])];
    if (!de || entram.some((t) => !t)) return NextResponse.json({ erro: "Escolha quem sai e quem entra." }, { status: 400 });
    if (entram.includes(de)) return NextResponse.json({ erro: MSG_MESMO_TECNICO }, { status: 400 });
    // O técnico que entra é desta empresa e está ativo (o de outra empresa não existe)
    const achados = await prisma.tecnico.count({ where: { id: { in: entram as string[] }, empresaId } });
    if (achados !== entram.length) return NextResponse.json({ erro: "Técnico não encontrado. Atualize a página." }, { status: 404 });
  }

  // O rótulo de cada linha do resultado (a OS da visita, só desta empresa)
  const lidas = await prisma.atividadeOs.findMany({
    where: { id: { in: ids }, empresaId }, select: { id: true, ordemServicoId: true, tecnicoId: true, tecnico: { select: { ativo: true } }, ordemServico: { select: { numero: true } } },
  });
  const visitaDe = new Map(lidas.map((a) => [a.id, a]));
  // Lista de OS sem técnico: quem sai muda de visita para visita, e a que já tem técnico ativo fica com ele
  const cadaUma = de === SEM_TECNICO_ATIVO;
  const quemSai = (x: string) => (cadaUma ? visitaDe.get(x)?.tecnicoId ?? null : de!);
  const osDa = new Map(lidas.map((a) => [a.id, a.ordemServicoId]));
  const rotulos = new Map(lidas.map((a) => [a.id, rotuloDaOs(a.ordemServico.numero)]));

  const itens: { id: string; rotulo: string; ok: boolean; motivo?: string; conflito?: boolean; aviso?: string; avisado?: boolean; hora?: string }[] = [];
  const avisos: { item: (typeof itens)[number]; osId: string; quando: Date; semHora: boolean }[] = [];
  for (const atividadeId of ids) {
    const rotulo = rotulos.get(atividadeId) ?? "Atividade";
    // Uma por vez, depois das anteriores gravadas: duas visitas do mesmo técnico não caem na mesma hora
    let horaLivre: string | null = null;
    if (acao === "remarcar" && horarioLivre && osDa.has(atividadeId)) {
      horaLivre = (await sugestaoDeHorario(prisma, empresaId, osDa.get(atividadeId)!, atividadeId, dia!))?.hora ?? null;
      if (!horaLivre) { itens.push({ id: atividadeId, rotulo, ok: false, motivo: MSG_SEM_HORA_LIVRE, conflito: true }); continue; }
    }
    if (cadaUma && visitaDe.get(atividadeId)?.tecnico?.ativo) { itens.push({ id: atividadeId, rotulo, ok: false, motivo: MSG_TEM_TECNICO }); continue; }
    const r = await moverAtividade({ empresaId, usuarioId }, {
      atividadeId,
      dia: acao === "remarcar" ? dia : null,
      hora: acao === "remarcar" ? horaLivre ?? hora ?? null : null,
      ...(acao === "trocar-tecnico" && { troca: { de: quemSai(atividadeId), para: para! }, exigirDe: !!quemSai(atividadeId), acaoSoTroca: ACAO_HISTORICO_TROCA, avisarSaida: false }),
      ...(acao === "remarcar" && lido.data.naTela?.[atividadeId] && { naTela: lido.data.naTela[atividadeId] }),
      confirmarConflito,
      // Remarcar sem escolher a hora ou trocar o técnico: a visita sem hora continua sem hora
      manterSemHora: true,
      // Um técnico para cada visita
      ...(acao === "trocar-tecnico" && { troca: { de: quemSai(atividadeId), para: destinos?.[atividadeId] ?? para! } }),
      origem: `${cadaUma ? "pela lista de OS" : "pela lista de Atividades"}${acao === "remarcar" && motivo ? ` (motivo: ${motivo})` : ""}`,
    });
    if (!r.ok) { itens.push({ id: atividadeId, rotulo, ok: false, motivo: r.erro, ...(r.conflitos && { conflito: true }) }); continue; }
    const item: (typeof itens)[number] = { id: atividadeId, rotulo, ok: true, ...(horaLivre && { hora: horaLivre }) };
    const mudouHorario = r.visita.dataAnterior?.getTime() !== r.visita.quando.getTime();
    if (avisarClientes && (mudouHorario || acao === "trocar-tecnico")) avisos.push({ item, osId: r.visita.osId, quando: r.visita.quando, semHora: r.visita.semHora });
    itens.push(item);
  }
  // Quem saiu recebe um aviso só, com todas as visitas trocadas
  const trocadas = acao === "trocar-tecnico" ? itens.filter((i) => i.ok).map((i) => i.id) : [];
  if (trocadas.length && !cadaUma) agendarPush(() => notificarSaidaDaVisita({ empresaId, tecnicoId: de!, atividadeIds: [...new Set([...(lido.data.jaTrocadas ?? []), ...trocadas])], trocou: true }));
  // Os e-mails só depois de todas as visitas gravadas (o envio lento não deixa visita sem remarcar), 5 de cada vez
  for (let i = 0; i < avisos.length; i += AVISOS_POR_VEZ) {
    await Promise.all(avisos.slice(i, i + AVISOS_POR_VEZ).map(async ({ item, osId, quando, semHora }) => {
      const aviso = await avisarClienteRemarcacao(empresaId, usuarioId, { osId, quando, motivo, semHora, ...(acao === "trocar-tecnico" && { modelo: TEMPLATE_OUTRO_TECNICO }) });
      item.avisado = aviso.ok;
      if (!aviso.ok) item.aviso = aviso.motivo;
    }));
  }
  console.info(`[atividades/lote] ${acao} empresa=${empresaId} usuario=${usuarioId} ids=${ids.length} feitas=${itens.filter((i) => i.ok).length}`);
  return NextResponse.json({ itens });
}
