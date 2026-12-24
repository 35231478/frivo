/**
 * A CHAVE PIX DO FORNECEDOR na conta a pagar: digitada na despesa (forma Pix), guardada em `pagamentoDestino` da conta (o
 * mesmo formato do reembolso, lib/reembolso/pagamento) e copiada em um toque na lista. O tipo sai da própria chave; a tela
 * mostra qual foi entendido. Puro (tela, rotas e testes).
 */
import { deduzirTipo, normalizarChavePix, ROTULO_TIPO_CHAVE, type DestinoPagamento, type TipoChavePix } from "@/lib/reembolso/pagamento";
import { digitos } from "@/lib/documento";

export const MSG_CHAVE_PIX = "Chave Pix inválida. Use CNPJ, CPF, celular com DDD, e-mail ou a chave aleatória.";

export type ChavePixLida = { ok: true; tipo: TipoChavePix; chave: string; rotulo: string } | { ok: false; erro: string };

/** A chave digitada: "+55…" e "(31) 9…" são celular; senão CPF, CNPJ, e-mail ou aleatória; só dígitos que não são CPF, celular */
export function lerChavePix(texto: string): ChavePixLida {
  const c = texto.trim();
  const tipo = /^[+(]/.test(c) ? "TELEFONE" : deduzirTipo(c) ?? (/^[\d()\s.-]+$/.test(c) ? "TELEFONE" : null);
  const chave = tipo && normalizarChavePix(tipo, c);
  return tipo && chave ? { ok: true, tipo, chave, rotulo: ROTULO_TIPO_CHAVE[tipo] } : { ok: false, erro: MSG_CHAVE_PIX };
}

/** O destino que a conta guarda. O que já havia de conta bancária fica */
export function destinoComPix(pix: { tipo: TipoChavePix; chave: string }, titular: { nome: string; documento?: string | null }, atual?: DestinoPagamento | null): DestinoPagamento {
  return { ...(atual?.conta && { conta: atual.conta }), forma: "PIX", pix: { tipo: pix.tipo, chave: pix.chave }, titular: { nome: titular.nome, documento: titular.documento ? digitos(titular.documento) : null } };
}

export const chaveDoDestino = (destino: unknown): string | null => (destino as DestinoPagamento | null)?.pix?.chave ?? null;
