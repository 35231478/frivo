/**
 * PMOC do zero (22/12): a assinatura do cliente nos planos de manutenção do contrato (regras puras: tela e servidor).
 *
 * Um link por contrato: o cliente confere os documentos e assina uma vez, por todos os planos publicados. É opcional e
 * não substitui a assinatura no documento impresso. A impressão guarda o que foi assinado: o plano que muda depois (RT,
 * ART, vigência, equipamentos, cronograma) aparece como "alterado depois da assinatura" até o cliente assinar de novo.
 */
import { createHash } from "node:crypto";

export type SituacaoAssinatura = "SEM" | "ASSINADO" | "ALTERADO";
export interface AssinaturaDoPlano { situacao: SituacaoAssinatura; nome: string | null; em: string | null }
export const SEM_ASSINATURA: AssinaturaDoPlano = { situacao: "SEM", nome: null, em: null };

/** O que o cliente assina, no conteúdo que muda o plano (nome do plano e observação não mudam o que foi assinado) */
export interface ConteudoAssinado {
  dataInicio: string; dataExpiracao: string; rtNome: string | null; rtCrea: string | null; artNumero: string | null; descricao: string | null;
  equipamentos: string[];
  cronograma: { tipoOsId: string; tipoEquipamentoId: string | null; equipamentoId: string | null; dataInicio: string; intervaloMeses: number }[];
}

/** A impressão do conteúdo: a ordem dos equipamentos e dos itens não muda o resultado */
export function impressaoDoConteudo(c: ConteudoAssinado): string {
  const itens = c.cronograma.map((i) => [i.tipoOsId, i.tipoEquipamentoId ?? "", i.equipamentoId ?? "", i.dataInicio, i.intervaloMeses].join("|")).sort();
  return createHash("sha256").update(JSON.stringify([
    c.dataInicio, c.dataExpiracao, c.rtNome?.trim() ?? "", c.rtCrea?.trim() ?? "", c.artNumero?.trim() ?? "", c.descricao?.trim() ?? "", [...c.equipamentos].sort(), itens,
  ])).digest("hex");
}

/** "529.982.247-25" → "***.982.247-**" (o documento circula: o CPF inteiro fica só no registro) */
export function cpfMascarado(cpf: string | null | undefined): string {
  const n = (cpf ?? "").replace(/\D/g, "");
  return n.length === 11 ? `***.${n.slice(3, 6)}.${n.slice(6, 9)}-**` : "";
}

export const caminhoPublicoAssinatura = (token: string) => `/relatorio/pmoc-assinatura/${token}`;

/** A mensagem do WhatsApp que leva o link */
export function mensagemAssinatura(d: { contato: string | null; planos: number; empresa: string; url: string }): string {
  return `${d.contato ? `${d.contato}, ` : ""}${d.planos === 1 ? "o plano de manutenção está disponível" : `os ${d.planos} planos de manutenção estão disponíveis`} para conferência e assinatura:\n${d.url}\n\n${d.empresa}`;
}
