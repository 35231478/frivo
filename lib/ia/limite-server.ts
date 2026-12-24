/**
 * Frivo IA: o gasto do mês de UMA empresa contra o limite dela, e a porta por onde passa tudo o que vai ao modelo.
 *
 * O gasto soma `ia_uso` (chat, orçamento, documentos, resumos, edital, manuais, app) e a leitura de foto de etiqueta,
 * placa e CRLV (`uso_servicos_frivo`). O limite é `configuracoes.ia_limite_mensal_usd`; vazio, o padrão do sistema.
 * Falha ao ler o limite não derruba quem chamou: a IA segue e o erro fica no log.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioMesBR } from "@/lib/fuso";
import { custoDosTokens } from "@/lib/ia/precos";
import { conferirIaNoTeste, iaNoTeste } from "@/lib/assinatura/plano-da-empresa";
import { msgIaTesteAcabou, msgIaTesteAviso } from "@/lib/assinatura/regras";
import { avisoDoSino, faseDoLimite, msgLimiteAcabou, msgLimiteAviso, pctDoLimite, type EstadoLimite, type SituacaoLimite } from "@/lib/ia/limite";

/** O limite de quem não tem um próprio (US$) */
export const LIMITE_MENSAL_PADRAO_USD = Number(process.env.IA_LIMITE_MENSAL_USD) || 50;

const n = (v: unknown) => Number(v ?? 0);

/** O gasto com a IA no mês corrente (Brasília), por empresa; sem `empresaId`, de todas */
export async function gastosDoMes(agora: Date = new Date(), empresaId?: string): Promise<Map<string, number>> {
  const where = { ...(empresaId && { empresaId }), criadoEm: { gte: inicioMesBR(agora), lt: inicioMesBR(agora, 1) } };
  const [usos, fotos] = await Promise.all([
    prisma.iaUso.groupBy({ by: ["empresaId"], where, _sum: { custoUsd: true } }),
    // Sem o SQL dos custos aplicado, a leitura de foto não tem registro: o resto da conta segue
    prisma.usoServicoFrivo.groupBy({
      by: ["empresaId"], where: { ...where, item: "leitura-foto" },
      _sum: { tokensEntrada: true, tokensSaida: true, tokensCacheLeitura: true, tokensCacheEscrita: true },
    }).catch(() => []),
  ]);
  const r = new Map(usos.map((u) => [u.empresaId, n(u._sum.custoUsd)]));
  for (const f of fotos) {
    const t = f._sum;
    r.set(f.empresaId, (r.get(f.empresaId) ?? 0) + custoDosTokens({ entrada: n(t.tokensEntrada), saida: n(t.tokensSaida), cacheLeitura: n(t.tokensCacheLeitura), cacheEscrita: n(t.tokensCacheEscrita) }));
  }
  return r;
}

export const gastoDoMes = async (empresaId: string, agora: Date = new Date()): Promise<number> => (await gastosDoMes(agora, empresaId)).get(empresaId) ?? 0;

const lerLimite = (v: unknown): { limiteUsd: number; proprio: boolean } => {
  const x = v == null ? null : Number(v);
  return x != null && x >= 0 ? { limiteUsd: x, proprio: true } : { limiteUsd: LIMITE_MENSAL_PADRAO_USD, proprio: false };
};

export function montarEstado(usadoUsd: number, limite: { limiteUsd: number; proprio: boolean }, agora: Date): EstadoLimite {
  const [, m, d] = chaveDiaBR(inicioMesBR(agora, 1)).split("-");
  return { usadoUsd, ...limite, pct: pctDoLimite(usadoUsd, limite.limiteUsd), fase: faseDoLimite(usadoUsd, limite.limiteUsd), volta: `${d}/${m}` };
}

export async function estadoDoLimite(empresaId: string, agora: Date = new Date()): Promise<EstadoLimite> {
  const [usado, c] = await Promise.all([
    gastoDoMes(empresaId, agora),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { iaLimiteMensalUsd: true } }),
  ]);
  return montarEstado(usado, lerLimite(c?.iaLimiteMensalUsd), agora);
}

/** Todas as empresas de uma vez, para o painel do dono do Frivo */
export async function limitesDeTodas(empresaIds: string[], agora: Date = new Date()): Promise<Map<string, EstadoLimite>> {
  const [gastos, confs] = await Promise.all([
    gastosDoMes(agora),
    prisma.configuracao.findMany({ where: { empresaId: { in: empresaIds }, iaLimiteMensalUsd: { not: null } }, select: { empresaId: true, iaLimiteMensalUsd: true } }),
  ]);
  const proprio = new Map(confs.map((c) => [c.empresaId, c.iaLimiteMensalUsd]));
  return new Map(empresaIds.map((id) => [id, montarEstado(gastos.get(id) ?? 0, lerLimite(proprio.get(id)), agora)]));
}

const semDerrubar = (e: unknown) => {
  console.error("[frivo-ia] limite do mês não conferido:", e instanceof Error ? e.message.slice(0, 200) : e);
  return null;
};

/** O teste grátis (pedidos) primeiro, depois o limite do mês (gasto): a fase e o texto que a conversa mostra */
export async function situacaoDoLimite(empresaId: string): Promise<SituacaoLimite> {
  const t = await iaNoTeste(empresaId).catch(semDerrubar);
  if (t?.fase === "acabou") return { fase: "acabou", texto: msgIaTesteAcabou(t.limite) };
  const e = await estadoDoLimite(empresaId).catch(semDerrubar);
  if (e?.fase === "acabou") return { fase: "acabou", texto: msgLimiteAcabou(e.volta) };
  if (t?.fase === "aviso") return { fase: "aviso", texto: msgIaTesteAviso(t.usados, t.limite) };
  if (e?.fase === "aviso") return { fase: "aviso", texto: msgLimiteAviso(e.pct, e.volta) };
  return { fase: "livre", texto: null };
}

/**
 * A porta: null = pode ir ao modelo; senão, o texto para a tela. Todo pedido à IA passa por aqui antes de gastar
 * (tests/unit/frivo-ia-limite confere). `automatica`: o que a IA faz sem a pessoa pedir não entra na conta do teste
 * grátis (decisão do Edione, 22/12), mas entra no limite de gasto.
 */
export async function conferirLimiteIa(empresaId: string, op: { automatica?: boolean } = {}): Promise<string | null> {
  const teste = op.automatica ? null : await conferirIaNoTeste(empresaId).catch(semDerrubar);
  if (teste) return teste;
  const e = await estadoDoLimite(empresaId).catch(semDerrubar);
  return e?.fase === "acabou" ? msgLimiteAcabou(e.volta) : null;
}

/**
 * Depois de gravar um uso: passou de 80% ou acabou, o sino de quem gerencia as Configurações recebe um aviso. Um por
 * fase, por mês e por limite (aumentar o limite permite avisar de novo). Nunca atrapalha quem chamou.
 */
export async function avisarLimiteIa(empresaId: string, agora: Date = new Date()): Promise<void> {
  try {
    const e = await estadoDoLimite(empresaId, agora);
    const aviso = avisoDoSino(e);
    if (!aviso) return;
    const chave = `ia-limite:${chaveDiaBR(agora).slice(0, 7)}:${e.fase}:${e.limiteUsd}`;
    if (await prisma.pushEnvio.findFirst({ where: { empresaId, chave }, select: { id: true } })) return;
    const { enviarPush, usuariosDaEmpresa } = await import("@/lib/push/servidor");
    await enviarPush({
      empresaId, tipo: "IA_LIMITE", alcance: "escritorio", usuarios: await usuariosDaEmpresa(empresaId), chave,
      mensagem: { ...aviso, url: "/configuracoes/frivo-ia", tag: "ia-limite" },
    });
  } catch (e) { semDerrubar(e); }
}
