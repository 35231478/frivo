/**
 * Pedido da sessão App: o "Cheguei" do técnico registra a chegada e tenta avisar o cliente por e-mail
 * (lib/execucao/aviso-cliente). Quando o aviso NÃO sai por algo que o escritório resolve (o cliente sem e-mail para
 * avisos de OS, o e-mail da empresa não configurado, o envio falhou), isso vira aviso na OS (Resumo) e no painel de
 * Pendências, até alguém do escritório marcar "Ciente". Regra PURA (servidor, tela e testes).
 *
 * Fica de fora o que não pede ação do escritório: o aviso desligado na empresa (Equipes › App do colaborador), o
 * cliente que escolheu não receber e-mails de OS, a OS cancelada e o toque que chegou tarde (sem sinal).
 */

/** Os motivos gravados em `atividade_avisos.aviso_detalhe` (o servidor do aviso escreve estes mesmos textos) */
export const MOTIVO_CLIENTE_NAO_RECEBE = "o cliente não recebe e-mails de OS (cadastro do cliente)";
export const MOTIVO_CLIENTE_SEM_EMAIL = "o cliente não tem e-mail para avisos de OS";
/** A aba Comunicação tem contatos com e-mail para a OS, mas nenhum deles recebe os avisos deste local */
export const MOTIVO_LOCAL_SEM_CONTATO = "nenhum contato recebe os avisos de OS deste local";
export const MOTIVO_EMPRESA_SEM_EMAIL = "e-mail da empresa não configurado (Configurações › E-mail)";
export const PREFIXO_FALHA_ENVIO = "falha no envio do e-mail";

/** Os status em que a causa pode pedir ação (o filtro da consulta; a causa decide) */
export const STATUS_AVISO_NAO_SAIU = ["SEM_DESTINO", "INDISPONIVEL"] as const;
export const EVENTO_CHEGADA = "CHEGOU";

export type CausaAvisoNaoSaiu = "CLIENTE_SEM_EMAIL" | "LOCAL_SEM_CONTATO" | "EMPRESA_SEM_EMAIL" | "FALHA_ENVIO";

export function causaDoAvisoNaoSaiu(a: { evento: string; avisoStatus: string; avisoDetalhe: string | null | undefined }): CausaAvisoNaoSaiu | null {
  if (a.evento !== EVENTO_CHEGADA) return null;
  const detalhe = (a.avisoDetalhe ?? "").trim();
  if (a.avisoStatus === "SEM_DESTINO" && detalhe === MOTIVO_CLIENTE_SEM_EMAIL) return "CLIENTE_SEM_EMAIL";
  if (a.avisoStatus === "SEM_DESTINO" && detalhe === MOTIVO_LOCAL_SEM_CONTATO) return "LOCAL_SEM_CONTATO";
  if (a.avisoStatus === "INDISPONIVEL" && detalhe === MOTIVO_EMPRESA_SEM_EMAIL) return "EMPRESA_SEM_EMAIL";
  if (a.avisoStatus === "INDISPONIVEL" && detalhe.startsWith(PREFIXO_FALHA_ENVIO)) return "FALHA_ENVIO";
  return null;
}

export const TITULO_AVISO_CHEGADA = "Cliente não avisado da chegada do técnico";
export const ROTULO_PENDENCIA_AVISO_CHEGADA = "Cliente não avisado da chegada";
/** A lista de OS só com as que têm o aviso esperando o "Ciente" (o toque das Pendências, com mais de uma) */
export const FILTRO_AVISO_CHEGADA = "chegada";
export const URL_AVISOS_CHEGADA = `/ordens?aviso=${FILTRO_AVISO_CHEGADA}&periodo=todos`;

/** Por que não saiu e onde se resolve (o link a tela monta: cadastro do cliente ou Configurações › E-mail) */
export const CAUSA_AVISO: Record<CausaAvisoNaoSaiu, { texto: string; acao: string; onde: "cliente" | "email" }> = {
  CLIENTE_SEM_EMAIL: { texto: "O cliente não tem e-mail para avisos de OS.", acao: "Cadastrar o e-mail do cliente", onde: "cliente" },
  LOCAL_SEM_CONTATO: { texto: "Nenhum contato recebe os avisos de OS deste local.", acao: "Escolher quem recebe", onde: "cliente" },
  EMPRESA_SEM_EMAIL: { texto: "O e-mail da empresa não está configurado.", acao: "Configurar o e-mail da empresa", onde: "email" },
  FALHA_ENVIO: { texto: "O e-mail não saiu. Tente de novo.", acao: "Conferir o e-mail da empresa", onde: "email" },
};

/** Um aviso que não saiu, como a OS mostra */
export interface AvisoChegadaNaoSaiu { id: string; em: string; atividade: string; causa: CausaAvisoNaoSaiu }

/** As linhas do banco que pedem ação, já com a causa (as demais ficam de fora) */
export function avisosQuePedemAcao<T extends { id: string; evento: string; avisoStatus: string; avisoDetalhe: string | null; registradoEm: Date | string; atividade: { titulo: string } }>(linhas: readonly T[]): AvisoChegadaNaoSaiu[] {
  const r: AvisoChegadaNaoSaiu[] = [];
  for (const l of linhas) {
    const causa = causaDoAvisoNaoSaiu(l);
    if (causa) r.push({ id: l.id, em: new Date(l.registradoEm).toISOString(), atividade: l.atividade.titulo, causa });
  }
  return r.sort((a, b) => b.em.localeCompare(a.em));
}

/** As causas distintas, na ordem em que a tela explica (uma frase por causa) */
export const causasDistintas = (avisos: readonly AvisoChegadaNaoSaiu[]) =>
  (Object.keys(CAUSA_AVISO) as CausaAvisoNaoSaiu[]).filter((c) => avisos.some((a) => a.causa === c));
