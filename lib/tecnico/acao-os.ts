/**
 * A TELA DA OS no app do técnico: qual é a AÇÃO PRINCIPAL do rodapé e qual FAIXA de aviso aparece.
 * Um botão só e uma faixa só, conforme o momento — regras puras (a tela só desenha o resultado).
 *
 * Botão principal (na ordem do dia de trabalho):
 *   antes de chegar ........ "Cheguei" — com o aviso ao cliente ligado e sem toque hoje, o "A caminho" vai ao lado,
 *                            discreto (C1, auditoria 05/12: a mesma ordem da linha do Meu dia)
 *   dia futuro ............. nenhum botão: o texto "Agendada para sex, 12 dez" (N4, decisão do Edione)
 *   pausada ................ "Retomar"
 *   formulário do tipo de OS obrigatório ao iniciar, sem resposta .. "Responder formulário"
 *   fotos sem equipamento .. "Conferir N fotos" (concluir espera a conferência)
 *   equipamento a fazer .... "Próximo equipamento"
 *   nada a fazer ........... "Concluir"
 * Atividade encerrada (concluída/cancelada) ou visita encerrada como não concluída: sem botão.
 * Sem permissão de registrar (só OS › Visualizar): nenhum botão de execução, só a linha que diz o porquê
 * (varredura do app, 22/12: o "Cheguei" ia para a fila, o servidor recusava e o app ficava em "Não enviado").
 *
 * Faixa (só uma, pela prioridade): gravação recusada > visita não concluída > esquecida em andamento > pausa >
 * somente leitura > gravações a enviar. Antes de chegar, a faixa diz o que libera a execução (ou que falta o pedido do cliente).
 */

import type { AbaOs } from "@/lib/tecnico/abas-os";

export type AcaoOs =
  /** `aCaminho`: o "A caminho" ainda por tocar hoje (botão discreto ao lado do "Cheguei") */
  | { tipo: "cheguei"; aCaminho?: true }
  /** N4: OS de dia futuro — sem botão principal, só o texto discreto com a data ("Agendada para sex, 12 dez") */
  | { tipo: "agendada"; dia: string }
  | { tipo: "aguardando-pedido" }
  | { tipo: "retomar" }
  /** O formulário do tipo de OS obrigatório ao iniciar: a atividade começa depois dele */
  | { tipo: "formulario"; formularioId: string }
  | { tipo: "conferir"; fotos: number }
  | { tipo: "proximo"; equipamentoId: string }
  | { tipo: "concluir"; pronto: boolean }
  | { tipo: "nenhuma" }
  /** Assinatura do Frivo em atraso: a OS que ainda não começou espera (lib/tecnico/assinatura-pendente) */
  | { tipo: "assinatura-pendente" }
  /** Só consulta: o acesso não registra a execução (sem OS › Editar nem OS › Concluir) */
  | { tipo: "consulta" };

/** A linha no lugar do botão para quem só consulta (a mesma regra do chat e das despesas: o `podeGravar` do app) */
export const MSG_EXECUCAO_SEM_PERMISSAO = "Somente consulta. Para registrar a execução é preciso a permissão OS › Editar ou OS › Concluir.";

export interface EntradaAcaoOs {
  /** A OS foi aberta antes do "Cheguei" de hoje (só leitura até chegar) */
  previa: boolean;
  /** Antes de chegar: já tocou "A caminho" hoje */
  aCaminho: boolean;
  /** "Avisar o cliente" ligado na empresa (sem ele, o "A caminho" não existe) */
  avisarCliente: boolean;
  /** O cliente exige o pedido dele antes da execução e o escritório ainda não informou */
  aguardandoPedido: boolean;
  /** Atividade concluída ou cancelada (só leitura) */
  encerrada: boolean;
  /** Visita encerrada como não concluída (o escritório reagenda) */
  naoConcluida: boolean;
  pausada: boolean;
  /** Fotos da câmera rápida ainda sem equipamento */
  aConferir: number;
  /** O próximo equipamento a fazer (lib/tecnico/offline/estado › proximoEquipamento) */
  proximoEquipamento: string | null;
  /** A conclusão já passa na trava (todos os atendidos completos) */
  podeConcluir: boolean;
  /**
   * T1: a aba aberta da OS. "Próximo equipamento" é da aba Equipamentos; em Materiais, Fotos e Extras o rodapé fica
   * só com o "Mais ações" (ausente = a OS sem abas, antes de chegar)
   */
  aba?: AbaOs;
  /** N4: o dia agendado ("AAAA-MM-DD") quando é depois de hoje em Brasília (lib/tecnico/aviso-cliente › ehDiaFuturo) */
  diaFuturo?: string | null;
  /** O acesso não grava (sem OS › Editar nem OS › Concluir): `usuario.podeGravar` falso */
  somenteConsulta?: boolean;
  /** O formulário do tipo de OS que falta para começar (lib/tecnico/formularios-atividade) */
  formularioParaIniciar?: string | null;
  /** Assinatura do Frivo em atraso e a OS ainda não começou */
  inicioBloqueado?: boolean;
}

export function acaoPrincipalDaOs(e: EntradaAcaoOs): AcaoOs {
  if (e.encerrada || e.naoConcluida) return { tipo: "nenhuma" };
  if (e.somenteConsulta) return { tipo: "consulta" };
  if (e.previa) {
    if (e.inicioBloqueado) return { tipo: "assinatura-pendente" };
    // N4 (decisão do Edione): dia futuro não tem "Cheguei" nem "A caminho" — só a data, discreta
    if (e.diaFuturo) return { tipo: "agendada", dia: e.diaFuturo };
    if (e.aguardandoPedido) return { tipo: "aguardando-pedido" };
    return e.avisarCliente && !e.aCaminho ? { tipo: "cheguei", aCaminho: true } : { tipo: "cheguei" };
  }
  if (e.pausada) return { tipo: "retomar" };
  if (e.formularioParaIniciar) return { tipo: "formulario", formularioId: e.formularioParaIniciar };
  if (e.aConferir > 0) return { tipo: "conferir", fotos: e.aConferir };
  if (e.proximoEquipamento) return e.aba && e.aba !== "equipamentos" ? { tipo: "nenhuma" } : { tipo: "proximo", equipamentoId: e.proximoEquipamento };
  return { tipo: "concluir", pronto: e.podeConcluir };
}

export type FaixaOs = "passou" | "recusada" | "nao-concluida" | "antes-de-chegar" | "aguardando-pedido" | "esquecida" | "pausa" | "somente-leitura" | "a-enviar" | null;

export function faixaDaOs(e: {
  previa: boolean; aguardandoPedido: boolean; naoConcluida: boolean; pausada: boolean;
  /** Em andamento há mais do que devia (passou do limite, fim do expediente ou outro dia) */
  esquecida: boolean; encerrada: boolean; aEnviar: number;
  /** B7 (auditoria 05/12): gravações desta OS que o servidor NÃO aceitou (não sobem sozinhas: o técnico resolve) */
  recusadas?: number;
  /** N4: OS de dia futuro — o "Toque em Cheguei" não vale (a data fica no rodapé, no lugar do botão) */
  diaFuturo?: boolean;
  /** 23/12: passada para outro técnico com a OS aberta aqui */
  passou?: boolean;
}): FaixaOs {
  if (e.passou) return "passou";
  // B7: a recusa vem antes de tudo — as próximas gravações desta OS esperam por ela, e nada na OS apontava o caminho
  if (e.recusadas) return "recusada";
  if (e.naoConcluida) return "nao-concluida";
  if (e.previa) return e.aguardandoPedido ? "aguardando-pedido" : e.diaFuturo ? null : "antes-de-chegar";
  // Pausada, o relógio está parado: "esquecida" não vale (D1)
  if (e.esquecida && !e.pausada && !e.encerrada) return "esquecida";
  if (e.pausada) return "pausa";
  if (e.encerrada) return "somente-leitura"; // o texto já diz se há gravação a enviar
  if (e.aEnviar > 0) return "a-enviar";
  return null;
}

export const MSG_PASSOU_PARA_OUTRO = "OS com outro técnico. O que já foi gravado aqui está guardado.";

/** Quantas fotos esperam a conferência, no rótulo do botão. */
export const rotuloConferir = (n: number) => (n === 1 ? "Conferir 1 foto" : `Conferir ${n} fotos`);

/**
 * B7 (auditoria 05/12): a faixa da gravação recusada — o que foi, o motivo do servidor e que as próximas esperam. O
 * caminho (Tentar de novo / Descartar) fica em Perfil › Sincronização, no botão da faixa.
 */
export function textoRecusada(n: number, motivo: string | null | undefined, conclusao: boolean): string {
  const oQue = conclusao ? "A conclusão não foi aceita" : n === 1 ? "1 gravação desta OS não foi aceita" : `${n} gravações desta OS não foram aceitas`;
  const porque = motivo?.trim().replace(/\.$/, "");
  return `${oQue}${porque ? `: ${porque}` : ""}. As próximas gravações desta OS aguardam a solução.`;
}

/** "1 gravação desta OS no aparelho" — a faixa de envio pendente. */
export const textoAEnviar = (n: number) => `${n === 1 ? "1 gravação" : `${n} gravações`} desta OS no celular`;
