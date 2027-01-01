/**
 * MUITOS AVISOS JUNTOS VIRAM UM RESUMO: regra pura (o envio em lib/push/servidor; os testes também).
 *
 * Cada pessoa recebe, de cada tipo, até LIMITE_AVULSOS avisos separados dentro da janela. Passou disso, o que chega vira
 * UM aviso com a contagem ("50 avisos: OS cancelada") que abre a lista. O resumo tem uma tag por tipo: o seguinte
 * substitui o anterior no aparelho e chega sem tocar de novo.
 *
 * Mensagem do chat conta por CONVERSA, não por mensagem: a mesma conversa já se atualiza num aviso só (a tag dela).
 */
import type { MensagemPush, QuemRecebe, TipoPush } from "@/lib/push/tipos";
import { TIPOS_PUSH } from "@/lib/push/tipos";
import { URL_SOLICITACOES } from "@/lib/solicitacoes";

/** Avisos separados do mesmo tipo, por pessoa, antes de virar resumo */
export const LIMITE_AVULSOS = 5;
/** A janela em que os avisos contam como "juntos" */
export const JANELA_RESUMO_MS = 10 * 60_000;

/** Para onde o resumo leva: a lista do tipo (no app do colaborador, a tela dele) */
export function urlDoResumo(tipo: TipoPush, q: Pick<QuemRecebe, "restrito">): string {
  if (q.restrito) {
    if (tipo === "OS_COMENTARIO") return "/tecnico?ver=chat";
    if (tipo === "DESPESA") return "/tecnico?ver=despesas";
    return tipo === "ATIVIDADE_ESQUECIDA" ? "/tecnico" : "/tecnico?ver=agenda";
  }
  switch (tipo) {
    case "OS_CANCELADA": return "/ordens?status=CANCELADA&periodo=todos";
    case "OS_COMENTARIO": return "/conversas";
    case "DESPESA": return "/financeiro/despesas-campo";
    case "PAGAMENTO_RECEBIDO": return "/financeiro/contas-receber";
    case "CONTA_VENCE": return "/financeiro";
    case "SOLICITACAO_PORTAL": return URL_SOLICITACOES;
    case "ORCAMENTO_RESPOSTA": return "/orcamentos?resposta=nova&periodo=todos";
    case "ORCAMENTO_DESCONTO": return "/orcamentos?desconto=AGUARDANDO&periodo=todos";
    case "ESTOQUE_NEGATIVO": return "/estoque?situacao=negativo";
    case "NOTA_CANCELADA": return "/estoque/notas";
    case "PEDIDO_CLIENTE": return "/ordens?pedido=conferir&periodo=todos";
    case "IA_LIMITE": return "/configuracoes/frivo-ia";
    case "WHATSAPP_ALARME": return "/atendimento?filtro=alarmes";
    case "OCORRENCIA": return "/ocorrencias";
    case "ATIVIDADE_ESQUECIDA": case "IMPEDIMENTO": return "/pendencias";
    default: return "/ordens?periodo=todos";
  }
}

/** O que conta para o limite: no chat, a conversa (o destino); no resto, cada aviso */
export function contarAvisos(tipo: TipoPush, urls: (string | null | undefined)[]): number {
  return tipo === "OS_COMENTARIO" ? new Set(urls.map((u) => u ?? "")).size : urls.length;
}

export type DecisaoEnvio = { modo: "avulso" } | { modo: "resumo"; total: number; silencioso: boolean };

/**
 * `anteriores`: os destinos dos avisos deste tipo que a pessoa já recebeu na janela; `novos`: os de agora.
 * O teste (botão "Enviar teste") nunca vira resumo.
 */
export function decidirEnvio(tipo: TipoPush, anteriores: (string | null)[], novos: string[]): DecisaoEnvio {
  if (tipo === "TESTE") return { modo: "avulso" };
  const total = contarAvisos(tipo, [...anteriores, ...novos]);
  if (total <= LIMITE_AVULSOS) return { modo: "avulso" };
  return { modo: "resumo", total, silencioso: contarAvisos(tipo, anteriores) > LIMITE_AVULSOS };
}

const ROTULO: Partial<Record<TipoPush, string>> = { OS_COMENTARIO: "conversas com mensagem nova", PAGAMENTO_RECEBIDO: "pagamentos recebidos" };

/** O aviso único: a contagem no título, os primeiros no corpo e a lista no toque */
export function msgResumo(tipo: TipoPush, total: number, titulos: string[], q: Pick<QuemRecebe, "restrito">, silencioso = false): MensagemPush {
  const rotulo = TIPOS_PUSH.find((t) => t.id === tipo)?.rotulo ?? "Frivo";
  const mostrados = [...new Set(titulos)].slice(0, 3);
  const faltam = total - mostrados.length;
  return {
    titulo: ROTULO[tipo] ? `${total} ${ROTULO[tipo]}` : `${total} avisos: ${rotulo}`,
    corpo: `${mostrados.join(" · ")}${faltam > 0 ? ` e mais ${faltam}` : ""}`,
    url: urlDoResumo(tipo, q), tag: `resumo-${tipo.toLowerCase()}`, acao: "Ver lista", ...(silencioso && { silencioso: true }),
  };
}
