import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { escopoDoSino } from "@/lib/alertas/sino";
import { contarSino } from "@/lib/alertas/sino-server";
import { reconciliarEmpresa } from "@/lib/nfse/webhook-server";
import { registrarAvisosPmoc } from "@/lib/pmoc-avisos-server";
import { temModulo } from "@/lib/modulos/servidor";
import { escopoDaSessao, filtroEscopo } from "@/lib/tecnico/escopo";
import { vezDaVigia, vigiarRotinas } from "@/lib/rotinas/vigia";
import { conferirAlarmesWhatsappPeloSino, conferirEsquecidasPeloSino } from "@/lib/push/eventos";
import { prisma } from "@/lib/prisma";
import { mudarLidos } from "@/lib/alertas/lidos-server";
import { CHAVE_SINO_LIDOS, acompanharQueda, avisosLidos, lerLidos, totalDoSino } from "@/lib/alertas/lidos";
import { resumoPendencias } from "@/lib/alertas/resumo";
import { emSomenteLeitura } from "@/lib/acesso/somente-leitura";
import { chaveHojeBR } from "@/lib/fuso";
import { semDispensados } from "@/lib/alertas/dispensados";
import { dispensadosDoUsuario } from "@/lib/alertas/dispensados-server";
import { contarNaoLidas } from "@/lib/notificacoes/servidor";

export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const empresaId = session.user!.empresaId;
  const { permissoes, role } = session.user!;

  // O sino só conta o que o usuário PODE ver (permissão) e o que é DELE (escopo do técnico): a regra pura
  // está em lib/alertas/sino › escopoDoSino. No modo técnico, nada da empresa inteira — só os aceites das OS
  // em que ele tem atividade e a NF dos pedidos que ele fez.
  const escopoTecnico = escopoDaSessao(session);
  const e = escopoDoSino({ permissoes, role, restrito: escopoTecnico.restrito, somenteLeitura: emSomenteLeitura(session.user) });

  // NFS-e paradas sem aviso do PlugNotas: o sino (2 em 2 min) puxa a reconciliação da empresa
  // DEPOIS de responder (no máximo 1 rodada por minuto por empresa; não atrasa o sino)
  after(() => reconciliarEmpresa(empresaId).catch((erro) => console.error("[nfse] reconciliação", (erro as Error)?.name)));

  // PMOC: o aviso de vencimento é calculado pela data; aqui ele é REGISTRADO no histórico do plano,
  // uma vez por plano e data de expiração (idempotente), depois de responder
  // (Loja de Módulos: com o PMOC desligado não registra nada; religando, registra o que estiver valendo — sem retroativo)
  if (e.pmoc) after(async () => {
    if (await temModulo(empresaId, "pmoc")) await registrarAvisosPmoc(empresaId).catch((erro) => console.error("[pmoc] avisos", (erro as Error)?.name));
  });

  // PUSH: atividade esquecida em andamento com o app fechado — o sino (2 em 2 min) puxa a conferência da
  // empresa, no máximo 1 a cada 5 min; push_envios não deixa repetir o aviso
  // O mesmo para os alarmes do WhatsApp (PR 5): conversa sem resposta ou sem OS além do tempo da empresa
  conferirEsquecidasPeloSino(empresaId);
  conferirAlarmesWhatsappPeloSino(empresaId);
  // Rotinas: se o agendador inteiro parar, nenhuma rodada confere as outras; o sino confere, no máximo de hora em hora
  if (vezDaVigia()) after(async () => { await vigiarRotinas(); });

  // A contagem é a mesma do painel de pendências (lib/alertas/sino-server), inteira: o número do sino, a aba Pendências e
  // a tela Pendências dão o mesmo total (lib/alertas/resumo)
  // O que a pessoa já leu hoje (lib/alertas/lidos) vem junto, em paralelo: sai do total
  const usuarioId = session.user!.id;
  const [{ foraDoNumero, ...sino }, guardado, notificacoes, dispensados] = await Promise.all([
    contarSino({ empresaId, usuarioId, escopo: e, filtroTecnico: filtroEscopo(escopoTecnico), quem: session.user, painel: true }),
    prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId, chave: CHAVE_SINO_LIDOS } }, select: { valor: true } }),
    // As notificações por ler (o ponto do sino); uma falha aqui não tira as pendências da tela
    contarNaoLidas({ empresaId, usuarioId }).catch((erro) => { console.error("[sino] notificações", (erro as Error)?.name); return 0; }),
    dispensadosDoUsuario(usuarioId),
  ]);
  const hoje = chaveHojeBR();
  const lidos = lerLidos(guardado?.valor, hoje);
  // O lido acompanha a contagem que caiu (o que chegar depois volta a contar); só grava quando mudou
  if (acompanharQueda(lidos, sino, hoje)) {
    await mudarLidos(usuarioId, hoje, (l) => acompanharQueda(l, sino, hoje)).catch((erro) => console.error("[sino] lidos", (erro as Error)?.name));
  }
  // O que a pessoa dispensou em Pendências sai da lista e dos números (o lido acima segue a contagem de verdade)
  const v = semDispensados(sino, foraDoNumero, dispensados);
  const lidosHoje = avisosLidos(v.sino, lidos, hoje);
  return NextResponse.json({
    ...v.sino, foraDoNumero: v.foraDoNumero, total: resumoPendencias({ ...sino, foraDoNumero }, e, dispensados, lidosHoje).total, totalGeral: totalDoSino(v.sino),
    lidos: lidosHoje, dispensados, notificacoes,
  });
}
