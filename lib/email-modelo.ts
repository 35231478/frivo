/** Regras puras da tela de modelos de e-mail: o tipo de cada modelo na lista e o que se guarda antes de uma troca */
import { TEMPLATES_PADRAO } from "@/lib/email-templates";
import { conversaoSemPerda } from "@/lib/email-texto";
import { temTextoProprio } from "@/lib/relatorio-envio/modelo";

const TIPOS: [string, RegExp][] = [
  ["ART", /^ART_/],
  ["Cobrança", /^(BOLETO|LEMBRETE_|CONFIRMACAO_PAGAMENTO|COBRANCA)/],
  ["Fatura", /^MEDICAO_/],
  ["Nota fiscal", /^NFSE_/],
  ["PMOC", /^PMOC_/],
  ["Obra", /^PROJETO_/],
  ["Orçamento", /^ORCAMENTO_/],
  ["Venda", /^VENDA_/],
  ["Ordem de serviço", /^(OS_|TECNICO_|RELATORIO_SERVICO|VISITA_|COMPROVANTE_VISITA)/],
  ["Contrato", /^(CONTRATO_|CARTA_REAJUSTE)/],
  ["Pedido de compra", /^PEDIDO_/],
  ["Acesso", /^(CONVITE_USUARIO|RECUPERACAO_SENHA|TROCA_EMAIL_LOGIN|PORTAL_)/],
  ["Admissão", /^ADMISSAO_/],
  ["Contador", /^(PACOTE|NFE)_CONTADOR/],
  ["Relatório", /^RELATORIO_AGENDADO/],
  ["Documentação", /^DOCUMENTACAO_/],
  ["Documento do colaborador", /^DOCUMENTO_/],
];

/** Do que o modelo trata: a coluna Tipo da lista */
export const tipoDoModelo = (tipo: string) => TIPOS.find(([, r]) => r.test(tipo))?.[0] ?? "Outro";

/**
 * O corpo de antes que precisa ficar guardado quando o modelo muda (null = nada a guardar): o que a empresa escreveu e
 * a troca apagaria. É o caso do HTML que não passa para texto sem perda e do texto próprio trocado pelo padrão. Só a
 * edição do texto não guarda nada: os parágrafos mantêm a formatação (lib/email-texto).
 */
export function corpoParaGuardar(antes: { tipo: string; assunto: string; corpo: string }, corpoNovo: string): string | null {
  if (antes.corpo === corpoNovo) return null;
  const padrao = TEMPLATES_PADRAO.find((t) => t.tipo === antes.tipo)?.corpo;
  if (antes.corpo === padrao) return null;
  const proprio = temTextoProprio(antes);
  return proprio && (!conversaoSemPerda(antes.corpo) || corpoNovo === padrao) ? antes.corpo : null;
}

/** "22/12/2026 14:05" da última vez que o modelo foi salvo; null = nunca depois de criado (a gravação de criar não conta) */
export function ultimaEdicao(t: { criadoEm?: string | Date; atualizadoEm?: string | Date }): string | null {
  if (!t.criadoEm || !t.atualizadoEm) return null;
  const em = new Date(t.atualizadoEm);
  if (!(em.getTime() - new Date(t.criadoEm).getTime() > 2000)) return null;
  return em.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}
