import { empresasComModulo } from "@/lib/modulos/servidor";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { enviarLembreteOrcamento, type ResultadoEmail } from "@/lib/email";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { TEXTO_LEMBRETE, lembreteDoEnviado, passouIntervalo, podeLembrar, type OrcamentoDoLembrete } from "@/lib/orcamentos/lembretes";
import type { Contexto } from "@/lib/rotinas/servidor";
import { responderEmPartes } from "@/lib/rotinas/partes";
import { EMPRESAS_JUNTAS, ENVIOS_JUNTOS, emFila } from "@/lib/rotinas/fila";

/**
 * Processa os lembretes de orçamento (deve ser chamado 1x/dia por um cron).
 * SÓ autoriza por header `Authorization: Bearer <CRON_SECRET>` (S10): o segredo
 * na URL (?secret=) ficava em logs/histórico, e a sessão de ADMIN/GERENTE
 * permitia disparar o processamento de TODAS as empresas por um clique.
 * Em partes: perto do prazo da função para de começar envios e chama a parte seguinte (lib/rotinas/partes).
 */
function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // sem segredo configurado, o cron fica desligado
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

async function processar(prazo: number, ctx: Contexto): Promise<{ enviados: number; detalhes: Record<string, number>; faltam: number }> {
  const agora = new Date();
  const det = { nao_respondido: 0, vencendo: 0, vencido: 0, aprovado_sem_os: 0 };

  const ativas = await prisma.emailConfig.findMany({ where: { ativo: true } });
  // Loja de Módulos: os lembretes são das PROPOSTAS — empresa com Orçamentos desligado fica de fora. Religando,
  // os lembretes seguem as regras de sempre (no máx. 1 por dia, até o limite), sem disparar os dias perdidos.
  const comOrcamentos = new Set(await empresasComModulo(ativas.map((c) => c.empresaId), "orcamentos"));
  const configs = ativas.filter((c) => comOrcamentos.has(c.empresaId));

  // Rotinas: empresa inativa fica de fora; a falha de uma empresa não para as outras (fica registrada e o
  // administrador vê o aviso); falha passageira tenta de novo (o orçamento já lembrado hoje não repete: lembreteEnviadoEm)
  const porId = new Map(configs.map((c) => [c.empresaId, c]));
  const faltaram = await ctx.porEmpresa(porId.keys(), async (empresaId) => {
    const cfg = porId.get(empresaId)!;
    /** Reserva antes de mandar: duas rodadas ao mesmo tempo não mandam o mesmo lembrete. Se o envio falha, devolve */
    const mandar = async (o: OrcamentoDoLembrete & { id: string }, tipo: keyof typeof det) => {
      const reserva = await prisma.orcamento.updateMany({
        where: { id: o.id, empresaId, totalLembretes: o.totalLembretes, lembreteEnviadoEm: o.lembreteEnviadoEm },
        data: { lembreteEnviadoEm: agora, totalLembretes: o.totalLembretes + 1 },
      });
      if (!reserva.count) return;
      const r: ResultadoEmail = await enviarLembreteOrcamento(o.id, tipo).catch(() => ({ ok: false }));
      if (r.ok) {
        det[tipo]++;
        // Na linha do tempo do orçamento: qual lembrete saiu e para quem
        await registrarEvento({ empresaId, orcamentoId: o.id, tipo: "LEMBRETE_EMAIL", detalhe: [TEXTO_LEMBRETE[tipo], r.para, r.cc?.length ? `cópia: ${r.cc.join(", ")}` : null].filter(Boolean).join(" · ") })
          .catch((e) => console.error("[lembrete de orçamento] linha do tempo", o.id, e));
      }
      else await prisma.orcamento.updateMany({ where: { id: o.id, empresaId }, data: { lembreteEnviadoEm: o.lembreteEnviadoEm, totalLembretes: o.totalLembretes } });
    };

    // Orçamentos ENVIADOS (não respondidos / vencendo / vencido)
    const enviados = await prisma.orcamento.findMany({
      where: { empresaId, status: "ENVIADO", cliente: { ativo: true } }, // cliente inativado não recebe lembrete
      select: { id: true, enviadoEm: true, validadeEm: true, totalLembretes: true, lembretesAtivos: true, visualizadoEm: true, lembreteEnviadoEm: true },
    });
    const hoje: { o: OrcamentoDoLembrete & { id: string }; tipo: keyof typeof det }[] = enviados.flatMap((o) => {
      const tipo = podeLembrar(cfg, o, agora) ? lembreteDoEnviado(cfg, o, agora) : null;
      return tipo ? [{ o, tipo }] : [];
    });

    // Orçamentos APROVADOS sem OS vinculada
    if (cfg.lembreteOrcAprovadoSemOs) {
      const aprovados = await prisma.orcamento.findMany({
        // A proposta de contrato aprovada vira contrato, não OS
        where: { empresaId, status: "APROVADO", tipo: { not: "PROPOSTA_CONTRATO" }, cliente: { ativo: true } },
        select: { id: true, assinadoEm: true, atualizadoEm: true, totalLembretes: true, lembretesAtivos: true, visualizadoEm: true, lembreteEnviadoEm: true, _count: { select: { ordensServico: true } } },
      });
      for (const o of aprovados) {
        if (o._count.ordensServico > 0) continue;
        if (!podeLembrar(cfg, o, agora, true)) continue;
        if (!passouIntervalo(cfg.diasAposAprovacaoSemOs, o.assinadoEm ?? o.atualizadoEm, o.lembreteEnviadoEm, agora)) continue;
        hoje.push({ o, tipo: "aprovado_sem_os" });
      }
    }
    return emFila(hoje, ENVIOS_JUNTOS, ({ o, tipo }) => mandar(o, tipo), prazo);
  }, EMPRESAS_JUNTAS);

  const enviados = Object.values(det).reduce((a, b) => a + b, 0);
  return { enviados, detalhes: det, faltam: [...faltaram.values()].reduce((a, b) => a + b, 0) };
}

export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  return responderEmPartes(req, "email-lembretes", processar);
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  return responderEmPartes(req, "email-lembretes", processar);
}
