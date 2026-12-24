import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { filtroOrdens, soProprios } from "@/lib/escopo/proprios";
import { chaveDiaBR, horaBR, inicioHojeBR } from "@/lib/fuso";
import { limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { quemPode } from "@/lib/despacho/quem-pode";
import { candidatosDoDia, localDe, minutosBR } from "@/lib/despacho/quem-pode-server";
import { moverAtividade } from "@/lib/despacho/mover-server";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";

const PASSO_MIN = 15, DIAS_ADIANTAR = 14, MOSTRAR = 6;
const corpoSchema = z.object({ vagaId: z.string().min(1).max(40), atividadeId: z.string().min(1).max(40), avisarCliente: z.boolean().optional() }).strict();
const SEM_VAGA = "Este horário já passou ou não tem técnico.";
type U = { id: string; empresaId: string };

/** A VAGA que a visita cancelada deixou: o técnico, o dia e a hora (hoje, no mínimo o próximo quarto de hora). null = já passou */
async function lerVaga(u: U, atividadeId: string) {
  const v = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId: u.empresaId, ordemServico: filtroOrdens(u), OR: [{ status: "CANCELADA" }, { ordemServico: { status: "CANCELADA" } }] },
    select: { dataAgendada: true, semHorario: true, duracaoMin: true, tecnicoId: true, tecnico: { select: { nome: true } } },
  });
  if (!v) return undefined;
  const agora = new Date(), hoje = chaveDiaBR(agora);
  if (!v.tecnicoId || !v.dataAgendada || v.semHorario) return null;
  const dia = chaveDiaBR(v.dataAgendada), marcada = minutosBR(v.dataAgendada);
  if (dia < hoje) return null;
  const inicioMin = dia === hoje ? Math.max(marcada, Math.ceil(minutosBR(agora) / PASSO_MIN) * PASSO_MIN) : marcada;
  if (inicioMin >= marcada + (v.duracaoMin && v.duracaoMin > 0 ? v.duracaoMin : 60)) return null;
  return { dia, inicioMin, hora: `${String(Math.floor(inicioMin / 60)).padStart(2, "0")}:${String(inicioMin % 60).padStart(2, "0")}`, tecnicoId: v.tecnicoId, tecnico: v.tecnico?.nome ?? "" };
}

async function entrar() {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  const bloqueio = bloqueioPainelTecnico(guard.session);
  return bloqueio ? { resposta: bloqueio } : { u: guard.session.user! };
}

/**
 * CLIENTE CANCELOU EM CIMA DA HORA: quem encaixar no buraco. Só visitas que o técnico atende (competência) e que cabem até a
 * próxima dele: as atrasadas, as sem data e as dele marcadas mais para a frente. Urgente antes, depois a mais perto.
 */
export async function GET(req: NextRequest) {
  const e = await entrar();
  if (!e.u) return e.resposta;
  const { u } = e;
  const vaga = await lerVaga(u, req.nextUrl.searchParams.get("vagaId") ?? "");
  if (vaga === undefined) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  if (!vaga) return NextResponse.json({ vaga: null, opcoes: [] });
  const inicioHoje = inicioHojeBR(), depois = limitesDoDia(vaga.dia).lt;
  const [tecnicos, visitas] = await Promise.all([
    candidatosDoDia(u.empresaId, vaga.dia, { verPosicao: pode(u.permissoes, "equipes", "gerenciar", u.role), semNumero: soProprios(u, "ordens") }),
    prisma.atividadeOs.findMany({
      where: {
        empresaId: u.empresaId, status: "AGENDADA", arquivadaEm: null, equipeId: null,
        ordemServico: { AND: [filtroOrdens(u), { status: { notIn: ["CONCLUIDA", "CANCELADA"] } }] },
        OR: [
          { dataAgendada: null }, { dataAgendada: { lt: inicioHoje } },
          { dataAgendada: { gte: depois, lt: new Date(+depois + DIAS_ADIANTAR * 86_400_000) }, tecnicoId: vaga.tecnicoId },
        ],
      },
      orderBy: [{ dataAgendada: { sort: "desc", nulls: "first" } }, { criadoEm: "desc" }], take: 300,
      select: {
        id: true, titulo: true, dataAgendada: true, duracaoMin: true, tipoOsId: true, tipoOs: { select: { nome: true } },
        ordemServico: { select: { id: true, numero: true, prioridade: true, unidade: { select: { nome: true, latitude: true, longitude: true } }, cliente: { select: { nome: true, nomeFantasia: true, telefone: true } } } },
      },
    }),
  ]);
  const tecnico = tecnicos.filter((t) => t.id === vaga.tecnicoId);
  const opcoes = visitas.flatMap((v) => {
    const os = v.ordemServico;
    const [q] = quemPode({ id: v.id, inicioMin: vaga.inicioMin, duracaoMin: v.duracaoMin, tipoOsId: v.tipoOsId, local: localDe(os.unidade) }, tecnico);
    if (!q?.livre) return [];
    const grupo = !v.dataAgendada ? 1 : v.dataAgendada < inicioHoje ? 0 : 2;
    return [{
      id: v.id, osId: os.id, os: rotuloDaOs(os.numero), cliente: os.cliente?.nomeFantasia || os.cliente?.nome || "Sem cliente", local: os.unidade?.nome ?? null, telefone: os.cliente?.telefone || null,
      servico: v.tipoOs?.nome ?? v.titulo, urgente: os.prioridade === "URGENTE", quando: v.dataAgendada?.toISOString() ?? null, atrasada: grupo === 0, km: q.km, texto: q.texto.replace(/^Livre( depois da visita em andamento)?(, )?/, ""), grupo,
    }];
  }).sort((a, b) => Number(b.urgente) - Number(a.urgente) || a.grupo - b.grupo || (a.km ?? Infinity) - (b.km ?? Infinity));
  return NextResponse.json({ vaga: { dia: vaga.dia, hora: vaga.hora, tecnico: vaga.tecnico }, total: opcoes.length, opcoes: opcoes.slice(0, MOSTRAR) }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Encaixa: a visita vai para o dia, a hora e o técnico da vaga, com as travas de sempre (lib/despacho/mover-server) */
export async function POST(req: NextRequest) {
  const e = await entrar();
  if (!e.u) return e.resposta;
  const { u } = e;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos." }, { status: 400 });
  const { vagaId, atividadeId, avisarCliente } = lido.data;
  const vaga = await lerVaga(u, vagaId);
  if (!vaga) return NextResponse.json({ erro: vaga === null ? SEM_VAGA : "Atividade não encontrada. Atualize a página." }, { status: vaga === null ? 422 : 404 });
  const atual = await prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId: u.empresaId }, select: { tecnicoId: true, dataAgendada: true } });
  if (!atual) return NextResponse.json({ erro: "Atividade não encontrada. Atualize a página." }, { status: 404 });
  const r = await moverAtividade({ empresaId: u.empresaId, usuarioId: u.id }, {
    atividadeId, dia: vaga.dia, hora: vaga.hora, troca: { de: atual.tecnicoId, para: vaga.tecnicoId }, origem: "no lugar de uma visita cancelada",
  });
  if (!r.ok) return r.resposta ?? NextResponse.json({ erro: r.erro }, { status: r.status });
  // "Visita remarcada" só para quem já tinha uma data: o cliente da visita sem data combina pelo telefone
  const aviso = avisarCliente && atual.dataAgendada ? await avisarClienteRemarcacao(u.empresaId, u.id, { osId: r.visita.osId, quando: r.visita.quando }) : null;
  return NextResponse.json({ ok: true, os: rotuloDaOs(r.visita.osNumero), hora: horaBR(r.visita.quando), ...(aviso && { avisado: aviso.ok, ...(!aviso.ok && { motivo: aviso.motivo }) }) });
}
