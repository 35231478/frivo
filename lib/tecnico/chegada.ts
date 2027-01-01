/**
 * A CHEGADA do técnico, vista pelo card da OS (Meu dia / Agenda) e pela entrada da OS. Módulo PURO.
 *
 * O "A caminho" e o "Cheguei" são os mesmos toques de antes (lib/tecnico/aviso-cliente: um por evento,
 * por dia; horário registrado; aviso ao cliente se houver sinal). O que este módulo decide é ONDE o
 * card está e se a OS abre:
 *
 *   antes         — agendada, nenhum toque hoje: o card só se lê (expande); a OS não abre
 *   a-caminho     — tocou "A caminho" hoje: idem, falta o "Cheguei"
 *   chegou        — tocou "Cheguei" hoje, ou ontem e a meia-noite passou (chegadaAberta): a OS abre (ainda "Agendada"
 *                   até a 1ª gravação)
 *   em-andamento  — já tem gravação (de hoje ou de outro dia): a OS abre direto, sem "Cheguei" de novo
 *   concluida / cancelada — abre para leitura
 *
 * A trava vale para a atividade AGENDADA: é o "Cheguei" desta visita que abre a porta.
 */
import { agoraMs, horaDoToque } from "@/lib/tecnico/relogio";
import { faltaAssinatura } from "@/lib/os/aceite";
import { aplicarToque, avisoDoDia, avisosDepoisDe, chegadaAberta, juntarAvisos, type AvisoClienteRetrato, type AvisosTela } from "@/lib/tecnico/aviso-cliente";
import { estadoDaAtividade, naoAtendido } from "@/lib/tecnico/offline/estado";
import { linhaDoEquipamento, ordemNoApp, textoCurto } from "@/lib/tecnico/equipamento-na-lista";
import type { CartaoTela, EquipamentoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

export type EstadoCartao = "antes" | "a-caminho" | "chegou" | "em-andamento" | "concluida" | "cancelada";

/** O que o retrato da OS guardado no aparelho sabe (é o mesmo que a tela da OS usa para abrir). */
export interface Guardado {
  status: string;
  avisos?: AvisosTela;
  /** Empresa e WhatsApp do cliente para o toque manual; null = "Avisar o cliente" desligado */
  avisoCliente?: AvisoClienteRetrato | null;
  /** Quando o retrato foi guardado (relógio do aparelho) */
  salvoEm: number;
  /** T1 (4): equipamentos da atividade e quantos já estão resolvidos (retrato + fila do aparelho) */
  equipamentos?: { total: number; resolvidos: number };
  /**
   * T1 (2): os equipamentos da atividade para os detalhes na linha. Varredura g1-12: a mesma linha da lista da OS — a
   * sala (sem sala, o nome) e a linha curta (tipo, marca e o QR; sem QR, a TAG), de lib/tecnico/equipamento-na-lista
   */
  listaEquipamentos?: { id: string; sala: string; curto: string; /** Nova tela inicial: já resolvido (o "Próximo" pula) */ resolvido?: boolean }[];
  /** Concluída sem a assinatura que o relatório do cliente mostra, e sem o motivo */
  faltaAssinatura?: boolean;
}

/** O que o card aproveita de um retrato guardado. */
export function guardadoDoRetrato(r: RetratoAtividade, salvoEm: number, fila?: OperacaoFila[]): Guardado {
  const g: Guardado = { status: r.execucao.atividade.status, avisos: r.execucao.avisos, avisoCliente: r.avisoCliente, salvoEm };
  if (fila) {
    const tela = estadoDaAtividade(r, fila), lista = tela.equipamentos;
    g.faltaAssinatura = faltaAssinatura({ atividadeConcluida: tela.atividade.status === "CONCLUIDA", retrato: r.aceite, aceiteLocal: tela.aceiteLocal, recusaLocal: tela.recusaLocal });
    // T1 (4): o andamento dos equipamentos (com o que está no aparelho, sem sinal também) para a barra do dia
    g.equipamentos = equipamentosResolvidos(lista);
    // T1 (2): os equipamentos da OS, para os detalhes abertos na própria linha do Meu dia
    const qrDe = (id: string) => r.equipamentosUnidade?.find((u) => u.id === id)?.qr?.codigo ?? null;
    g.listaEquipamentos = ordemNoApp(lista).map((e) => {
      const l = linhaDoEquipamento(e.equipamento);
      return { id: e.equipamento.id, sala: l.sala, curto: textoCurto(l, qrDe(e.equipamento.id)), resolvido: resolvido(e) };
    });
  }
  return g;
}

/** T1 (4): resolvido = atendido e completo, ou marcado como não atendido (o técnico já decidiu) */
export function equipamentosResolvidos(lista: readonly EquipamentoTela[]): { total: number; resolvidos: number } {
  return { total: lista.length, resolvidos: lista.filter(resolvido).length };
}
const resolvido = (e: EquipamentoTela) => (e.feito && e.completo) || naoAtendido(e);

/** A execução da OS abre? Agendada só depois do "Cheguei"; qualquer outra situação, sim. `dia` = o dia agendado */
export function podeEntrar(status: string, avisos: AvisosTela | null | undefined, agora: number = agoraMs(), dia: string | null = null): boolean {
  return status !== "AGENDADA" || !!chegadaAberta(avisos, dia, agora);
}

export function estadoDoCartao(status: string, avisos: AvisosTela | null | undefined, agora: number = agoraMs(), dia: string | null = null): EstadoCartao {
  if (status === "CONCLUIDA") return "concluida";
  if (status === "CANCELADA") return "cancelada";
  if (status !== "AGENDADA") return "em-andamento";
  if (chegadaAberta(avisos, dia, agora)) return "chegou";
  return avisoDoDia(avisos, "A_CAMINHO", agora) ? "a-caminho" : "antes";
}

/**
 * A gravação que a lista do dia ainda não sabe: a que não subiu, e a que subiu DEPOIS de a lista ser pedida. O sinal volta
 * por um instante, a lista é pedida, a conclusão sobe em seguida e o sinal cai: sem isto, a OS já concluída (e assinada)
 * voltava a "Em andamento" e segurava a próxima com "Outra OS em andamento" até a internet voltar de vez. Sem a hora da lista, vale o que ela disser.
 */
export const listaAindaNaoSabe = (o: OperacaoFila, listaEm?: number | null): boolean =>
  o.estado !== "enviada" || (listaEm != null && (o.enviadaEm ?? new Date(o.criadoEm).getTime()) > listaEm);

/**
 * 23/12: a visita encerrada sem concluir neste aparelho, que a lista na tela ainda não sabe. O escritório é quem dá a
 * nova data: a OS sai do Meu dia e da Agenda na hora, sem sinal também (com sinal, a lista nova já vem sem ela).
 */
export function visitaEncerradaAqui(atividadeId: string, fila: readonly OperacaoFila[], listaEm?: number | null): boolean {
  return fila.some((o) => o.atividadeId === atividadeId && o.tipo === "naoConcluida" && o.estado !== "erro"
    && listaAindaNaoSabe(o, listaEm ?? 0));
}

/**
 * A situação do card: o que a lista baixou + o retrato guardado da OS (se for mais novo que a lista)
 * + o que o técnico gravou no aparelho e ainda não está em nenhum dos dois.
 *  - situação: iniciar/concluir ainda a enviar, ou que subiram depois de a lista ser pedida, já contam;
 *  - toques de hoje: a lista, o retrato e a fila (inclusive o que já subiu e espera o retrato novo).
 */
export function situacaoDoCartao(
  c: CartaoTela, fila: OperacaoFila[],
  op: { guardado?: Guardado | null; /** quando a lista foi baixada */ listaEm?: number | null; agora?: number } = {},
) {
  const agora = op.agora ?? agoraMs();
  const g = op.guardado ?? null;
  const minhas = fila.filter((o) => o.atividadeId === c.atividadeId).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const aEnviar = minhas.filter((o) => o.estado !== "enviada");
  const base = g && g.salvoEm > (op.listaEm ?? 0) ? g.status : c.status;
  const novas = minhas.filter((o) => listaAindaNaoSabe(o, op.listaEm));
  const status = novas.some((o) => o.tipo === "concluir") ? "CONCLUIDA" : novas.some((o) => o.tipo === "iniciar") && base === "AGENDADA" ? "EM_ANDAMENTO" : base;
  // A cópia guardada sabe a chegada que a lista ainda não sabe. A exceção é o retorno: a cópia ainda em andamento e a
  // lista mais nova dizendo Agendada (o escritório reagendou) — aquela chegada é da visita que já foi encerrada
  const deOutraVisita = !!g && g.status === "EM_ANDAMENTO" && c.status === "AGENDADA" && g.salvoEm < (op.listaEm ?? 0);
  let avisos = juntarAvisos(c.avisos, deOutraVisita ? null : g?.avisos);
  for (const o of minhas) {
    if (o.tipo === "avisoCliente") avisos = aplicarToque(avisos, o.dados.evento, horaDoToque(o));
    else if (o.tipo === "naoConcluida" && o.estado !== "erro") avisos = avisosDepoisDe(avisos, horaDoToque(o));
  }
  const estado = estadoDoCartao(status, avisos, agora, c.dia ?? null);
  return {
    status, aEnviar: aEnviar.length, avisos, estado,
    /** A OS abre ao tocar no card? */
    entra: estado !== "antes" && estado !== "a-caminho",
    aCaminho: avisoDoDia(avisos, "A_CAMINHO", agora),
    chegou: status === "AGENDADA" ? chegadaAberta(avisos, c.dia ?? null, agora) : avisoDoDia(avisos, "CHEGOU", agora),
  };
}
