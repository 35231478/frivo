import type { TipoAcaoTela } from "@/lib/ia/proposta";

/**
 * Frivo IA: o DESFAZER e a prévia do que muda, na parte pura (a tela e os testes leem daqui; quem grava é
 * app/api/ia/acoes/desfazer). O cartão diz ANTES do Confirmar se a ação volta atrás pelo chat. O que sai da empresa
 * (nota, boleto, e-mail) e o que não tem volta exata não ganham botão: o cartão diz onde se resolve.
 */
export const SEM_DESFAZER: Partial<Record<TipoAcaoTela, string>> = {
  gerar_os_pmoc: "Sem Desfazer: cada OS se cancela na tela dela.",
  renovar_contrato: "Sem Desfazer: a vigência se corrige no contrato.",
  lembrete_cobranca: "Sem Desfazer: o registro do lembrete fica nas contas.",
  faturar_mes: "Sem Desfazer: cada fatura se cancela em Faturas.",
  estornar_pagar: "Sem Desfazer: para voltar, informe o pagamento outra vez.",
  estornar_receber: "Sem Desfazer: para voltar, informe o recebimento outra vez.",
  comentar_os: "Sem Desfazer: o comentário fica na conversa da OS.",
  aprovar_orcamento: "Sem Desfazer: a aprovação pode abrir OS e fatura.",
  importar_extrato: "Sem Desfazer: a importação se exclui na conta financeira.",
  desfazer_conciliacao: "Sem Desfazer: para voltar, concilie outra vez.",
  gerar_boleto: "Sem Desfazer: o boleto emitido se cancela na conta a receber.",
  enviar_boleto: "Sem Desfazer: e-mail enviado não volta.",
  emitir_nota: "Sem Desfazer: a nota emitida se cancela na prefeitura.",
  enviar_contador: "Sem Desfazer: e-mail enviado não volta.",
  avisar_atraso: "Sem Desfazer: e-mail enviado não volta.",
  enviar_orcamento: "Sem Desfazer: e-mail enviado não volta.",
  fechar_os: "Sem Desfazer: cada passo se corrige na tela dele.",
};

/**
 * "Vencimento: 20/12/2026 (antes: 15/12/2026)" vira campo, de e para, que o cartão mostra lado a lado. A linha escrita
 * continua sendo a mesma que o modelo e o histórico leem: não há duas versões do que muda.
 */
export function mudancaDaLinha(linha: string): { campo: string; de: string; para: string } | null {
  const m = /^([^:]{1,80}): (.+) \(antes: ([^()]*(?:\([^()]*\))?[^()]*)\)$/.exec(linha);
  return m ? { campo: m[1], para: m[2], de: m[3] } : null;
}
