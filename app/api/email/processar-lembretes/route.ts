import { empresasComModulo } from "@/lib/modulos/servidor";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { enviarLembreteOrcamento } from "@/lib/email";
import { diasAteDiaCivil } from "@/lib/fuso";
import { responderRotina, type Contexto } from "@/lib/rotinas/servidor";

/**
 * Processa os lembretes de orçamento (deve ser chamado 1x/dia por um cron).
 * SÓ autoriza por header `Authorization: Bearer <CRON_SECRET>` (S10): o segredo
 * na URL (?secret=) ficava em logs/histórico, e a sessão de ADMIN/GERENTE
 * permitia disparar o processamento de TODAS as empresas por um clique.
 */
function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // sem segredo configurado, o cron fica desligado
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

async function processar(ctx: Contexto): Promise<{ enviados: number; detalhes: Record<string, number> }> {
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
  await ctx.porEmpresa(porId.keys(), async (empresaId) => {
    const cfg = porId.get(empresaId)!;
    const limite = cfg.maxLembretesOrcamento;
    const throttleMs = 24 * 60 * 60 * 1000; // no máx. 1 lembrete por dia por orçamento

    const podeEnviar = (o: { totalLembretes: number; lembretesAtivos: boolean; visualizadoEm: Date | null; lembreteEnviadoEm: Date | null }) => {
      if (!o.lembretesAtivos) return false;
      if (o.totalLembretes >= limite) return false;
      if (cfg.pararSeVisualizado && o.visualizadoEm) return false;
      if (o.lembreteEnviadoEm && agora.getTime() - new Date(o.lembreteEnviadoEm).getTime() < throttleMs) return false;
      return true;
    };
    const registrar = (id: string, total: number) =>
      prisma.orcamento.update({ where: { id }, data: { lembreteEnviadoEm: agora, totalLembretes: total + 1 } });

    // Orçamentos ENVIADOS (não respondidos / vencendo / vencido)
    const enviados = await prisma.orcamento.findMany({
      where: { empresaId, status: "ENVIADO" },
      select: { id: true, enviadoEm: true, validadeEm: true, totalLembretes: true, lembretesAtivos: true, visualizadoEm: true, lembreteEnviadoEm: true },
    });
    for (const o of enviados) {
      if (!podeEnviar(o)) continue;
      // Fuso: dias civis em Brasília (antes, a conta em horas arredondava e mudava o dia perto da meia-noite)
      const diasVal = diasAteDiaCivil(o.validadeEm, agora);
      const diasEnvio = o.enviadoEm ? -(diasAteDiaCivil(o.enviadoEm, agora) ?? 0) : 0;

      let tipo: "nao_respondido" | "vencendo" | "vencido" | null = null;
      if (cfg.lembreteOrcVencido && diasVal !== null && diasVal < 0) tipo = "vencido";
      else if (cfg.lembreteOrcVencendo && diasVal !== null && diasVal >= 0 && diasVal <= cfg.diasLembreteOrcamentoVencendo) tipo = "vencendo";
      else if (cfg.lembreteOrcNaoRespondido && diasEnvio >= cfg.diasLembreteOrcamento) tipo = "nao_respondido";
      if (!tipo) continue;

      const r = await enviarLembreteOrcamento(o.id, tipo);
      if (r.ok) { det[tipo]++; await registrar(o.id, o.totalLembretes); }
    }

    // Orçamentos APROVADOS sem OS vinculada
    if (cfg.lembreteOrcAprovadoSemOs) {
      const aprovados = await prisma.orcamento.findMany({
        where: { empresaId, status: "APROVADO" },
        select: { id: true, assinadoEm: true, atualizadoEm: true, totalLembretes: true, lembretesAtivos: true, visualizadoEm: true, lembreteEnviadoEm: true, _count: { select: { ordensServico: true } } },
      });
      for (const o of aprovados) {
        if (o._count.ordensServico > 0) continue;
        if (!podeEnviar(o)) continue;
        const base = o.assinadoEm ?? o.atualizadoEm;
        const dias = -(diasAteDiaCivil(base, agora) ?? 0);
        if (dias < cfg.diasAposAprovacaoSemOs) continue;
        const r = await enviarLembreteOrcamento(o.id, "aprovado_sem_os");
        if (r.ok) { det.aprovado_sem_os++; await registrar(o.id, o.totalLembretes); }
      }
    }
  });

  const enviados = Object.values(det).reduce((a, b) => a + b, 0);
  return { enviados, detalhes: det };
}

export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("email-lembretes", processar);
}

export async function POST(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("email-lembretes", processar);
}
