import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { chaveDiaBR, chaveHojeBR, partesBR } from "@/lib/fuso";
import { limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { expedienteDoDia } from "@/lib/atendimento/prazo";
import { DURACAO_PADRAO_MIN } from "@/lib/calendario/sugestao-horario";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { OPCOES_TERMINA, empurrar } from "@/lib/despacho/empurrar";
import { moverAtividade } from "@/lib/despacho/mover-server";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";

const id = z.string().min(1).max(40);
const corpoSchema = z.object({
  tecnicoId: id, mudancas: z.array(z.object({ id, hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).strict()).min(1).max(30), avisarClientes: z.boolean().optional(),
}).strict();
const minutos = (d: Date) => { const p = partesBR(d); return p.hora * 60 + p.minuto; };
const hora = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

async function entrar() {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  const bloqueio = bloqueioPainelTecnico(guard.session);
  return bloqueio ? { resposta: bloqueio } : { u: guard.session.user! };
}

/** Quem está em visita que estourou e empurra as seguintes de hoje. `termina`: daqui a quantos minutos ela acaba; sem ele, já */
export async function GET(req: NextRequest) {
  const e = await entrar();
  if (!e.u) return e.resposta;
  const { u } = e, hoje = chaveHojeBR(), agora = new Date(), agoraMin = minutos(agora);
  const so = req.nextUrl.searchParams.get("tecnicoId");
  const pedido = Number(req.nextUrl.searchParams.get("termina")), termina = (OPCOES_TERMINA as readonly number[]).includes(pedido) ? pedido : 0;
  const local = { unidade: { select: { latitude: true, longitude: true } } } as const;
  const emCurso = await prisma.atividadeOs.findMany({
    where: { empresaId: u.empresaId, status: "EM_ANDAMENTO", concluidaEm: null, tecnicoId: so ?? { not: null }, dataAgendada: limitesDoDia(hoje), iniciadaEm: { not: null }, ordemServico: { AND: [filtroOrdens(u), { status: { notIn: ["CONCLUIDA", "CANCELADA"] } }] } },
    select: { tecnicoId: true, iniciadaEm: true, duracaoMin: true, tecnico: { select: { nome: true } }, ordemServico: { select: { numero: true, ...local } } },
    orderBy: { iniciadaEm: "desc" },
  });
  if (!emCurso.length) return NextResponse.json({ atrasos: [] });
  const [marcadas, jornada] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: { empresaId: u.empresaId, status: "AGENDADA", semHorario: false, tecnicoId: { in: emCurso.map((c) => c.tecnicoId!) }, dataAgendada: limitesDoDia(hoje), ordemServico: { AND: [filtroOrdens(u), { status: { notIn: ["CONCLUIDA", "CANCELADA"] } }] } },
      select: { id: true, tecnicoId: true, dataAgendada: true, duracaoMin: true, ordemServico: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } }, ...local } } },
    }),
    jornadaDaEmpresa(prisma, u.empresaId),
  ]);
  const ponto = (x: { latitude: number | null; longitude: number | null } | null) => (x ? { lat: x.latitude, lng: x.longitude } : null);
  const fimExpediente = expedienteDoDia(jornada, hoje)?.fim ?? null;
  const vistos = new Set<string>();
  const atrasos = emCurso.flatMap((c) => {
    if (vistos.has(c.tecnicoId!)) return [];
    vistos.add(c.tecnicoId!);
    const inicio = chaveDiaBR(c.iniciadaEm!) === hoje ? minutos(c.iniciadaEm!) : 0;
    const previsto = inicio + (c.duracaoMin && c.duracaoMin > 0 ? c.duracaoMin : DURACAO_PADRAO_MIN);
    // Só a que passou do previsto; a visita dentro do tempo não empurra ninguém
    if (agoraMin <= previsto) return [];
    const dele = marcadas.filter((m) => m.tecnicoId === c.tecnicoId);
    const novas = empurrar({
      terminaMin: agoraMin + termina, local: ponto(c.ordemServico.unidade), fimExpediente,
      seguintes: dele.map((m) => ({ id: m.id, inicioMin: minutos(m.dataAgendada!), duracaoMin: m.duracaoMin, local: ponto(m.ordemServico.unidade) })),
    });
    if (!novas.length) return [];
    return [{
      tecnicoId: c.tecnicoId!, tecnico: c.tecnico?.nome ?? "", os: rotuloDaOs(c.ordemServico.numero), alemMin: agoraMin - previsto,
      visitas: novas.map((n) => {
        const os = dele.find((m) => m.id === n.id)!.ordemServico;
        return { id: n.id, os: rotuloDaOs(os.numero), cliente: os.cliente?.nomeFantasia || os.cliente?.nome || "Sem cliente", de: hora(n.de), para: hora(n.para), fora: n.fora };
      }),
    }];
  });
  return NextResponse.json({ atrasos }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Grava as horas que a pessoa conferiu, da última para a primeira (uma não esbarra na outra), com as travas de sempre */
export async function POST(req: NextRequest) {
  const e = await entrar();
  if (!e.u) return e.resposta;
  const { u } = e;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos." }, { status: 400 });
  const { tecnicoId, mudancas, avisarClientes } = lido.data, dia = chaveHojeBR();
  const dele = new Map((await prisma.atividadeOs.findMany({
    where: { empresaId: u.empresaId, tecnicoId, id: { in: mudancas.map((m) => m.id) }, dataAgendada: limitesDoDia(dia) }, select: { id: true, ordemServico: { select: { numero: true } } },
  })).map((v) => [v.id, rotuloDaOs(v.ordemServico.numero)]));
  const itens: { id: string; os: string; ok: boolean; motivo?: string; avisado?: boolean }[] = [];
  const avisos: { item: (typeof itens)[number]; osId: string; quando: Date }[] = [];
  for (const m of [...mudancas].sort((a, b) => b.hora.localeCompare(a.hora))) {
    const os = dele.get(m.id);
    if (!os) { itens.push({ id: m.id, os: "Visita", ok: false, motivo: "A visita mudou nesse meio-tempo. Atualize a página." }); continue; }
    const r = await moverAtividade({ empresaId: u.empresaId, usuarioId: u.id }, { atividadeId: m.id, dia, hora: m.hora, origem: "porque a visita anterior passou do horário" });
    const item: (typeof itens)[number] = r.ok ? { id: m.id, os, ok: true } : { id: m.id, os, ok: false, motivo: r.erro };
    itens.push(item);
    if (r.ok && avisarClientes) avisos.push({ item, osId: r.visita.osId, quando: r.visita.quando });
  }
  for (let i = 0; i < avisos.length; i += 5) {
    await Promise.all(avisos.slice(i, i + 5).map(async ({ item, osId, quando }) => {
      const a = await avisarClienteRemarcacao(u.empresaId, u.id, { osId, quando });
      item.avisado = a.ok;
      if (!a.ok) item.motivo = `Cliente sem aviso: ${a.motivo}`;
    }));
  }
  return NextResponse.json({ itens: itens.reverse() });
}
