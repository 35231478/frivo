/**
 * CE-07: o passo da fatura registrado à mão se desfaz, um de cada vez, de trás para frente: boleto, nota, envio.
 * A nota emitida pelo sistema e o boleto do banco têm o próprio cancelamento. Regras puras (tela e rota).
 */
export type AcaoDesfazer = "VOLTAR_RASCUNHO" | "DESFAZER_NF" | "DESFAZER_BOLETO";

export const MSG_VOLTOU_RASCUNHO = "A fatura voltou a rascunho. Envie ao cliente de novo.";
export const ROTULO_DESFAZER: Record<AcaoDesfazer, string> = {
  VOLTAR_RASCUNHO: "Voltar a rascunho", DESFAZER_NF: "Desfazer registro da NF", DESFAZER_BOLETO: "Desfazer registro do boleto",
};
export const EXPLICA_DESFAZER: Record<AcaoDesfazer, string> = {
  VOLTAR_RASCUNHO: "O cliente deixa de poder aprovar pelo link até o novo envio. Os itens voltam a aceitar edição.",
  DESFAZER_NF: "O número da nota sai da fatura e a cobrança volta a prevista. A nota na prefeitura não muda.",
  DESFAZER_BOLETO: "O link e o código do boleto saem da fatura. O boleto no banco não muda.",
};

/** O passo que dá para desfazer nesta situação (null = nenhum) */
export function passoADesfazer(status: string): AcaoDesfazer | null {
  if (status === "AGUARDANDO_APROVACAO") return "VOLTAR_RASCUNHO";
  if (status === "NF_EMITIDA") return "DESFAZER_NF";
  if (status === "BOLETO_GERADO") return "DESFAZER_BOLETO";
  return null;
}

/** Por que não desfaz (null = pode) */
export function motivoNaoDesfazer(acao: AcaoDesfazer, f: { status: string; notaDoSistema?: boolean; nfeDoSistema?: boolean; boletoDoBanco?: boolean; comRecebimento?: boolean }): string | null {
  if (passoADesfazer(f.status) !== acao) return "A fatura mudou. Atualize a tela.";
  if (acao === "VOLTAR_RASCUNHO") return null;
  if (f.boletoDoBanco) return "Há boleto em aberto no banco. Cancele o boleto pela conta a receber.";
  if (f.comRecebimento) return "A cobrança já teve recebimento. Estorne antes.";
  if (acao === "DESFAZER_NF" && f.notaDoSistema) return "A NFS-e foi emitida pelo sistema. Cancele a nota no quadro da NFS-e.";
  if (acao === "DESFAZER_NF" && f.nfeDoSistema) return "A NF-e foi emitida pelo sistema. Cancele a nota em Notas fiscais › NF-e.";
  return null;
}
