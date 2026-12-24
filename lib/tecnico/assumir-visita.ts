/**
 * ASSUMIR VISITA (24/12, decisão do Edione) — o que o app e o servidor dizem igual. O técnico assume, pelo app, a visita
 * de HOJE de um colega da mesma equipe. Vem desligado; cada empresa liga em Configurações › App do colaborador.
 * As regras são conferidas no servidor (lib/tecnico/assumir-visita-server), também quando o pedido subiu depois, sem sinal.
 */
export interface VisitaDaEquipe {
  atividadeId: string;
  osNumero: string;
  hora: string | null;
  /** Vazio quando a empresa esconde os dados do cliente no app */
  cliente: string;
  unidade: string | null;
  cidade: string | null;
  tipoOs: string | null;
  /** Com quem a visita está; na já assumida, de quem ela veio */
  colega: { id: string; nome: string };
  /** Assumida por este técnico hoje e ainda não iniciada: dá para desfazer */
  assumida: boolean;
}

export const ACAO_ASSUMIDA = "Visita assumida pelo app";
export const ACAO_DEVOLVIDA = "Visita devolvida pelo app";

export const MSG_ASSUMIR_DESLIGADO = "Assumir visita está desligado nesta empresa. Fale com o escritório.";
export const MSG_ASSUMIR_INICIADA = "O atendimento desta visita já começou. Ela continua com o colega.";
export const MSG_ASSUMIR_OUTRO = "Esta visita já passou para outro técnico.";
export const MSG_ASSUMIR_DIA = "Esta visita não é mais de hoje.";
export const MSG_ASSUMIR_EQUIPE = "Só a visita de um colega da mesma equipe pode ser assumida.";
export const MSG_ASSUMIR_TIPO = "Este tipo de OS não está nas habilidades do seu cadastro. Fale com o escritório.";
export const MSG_ASSUMIR_FECHADA = "Esta OS foi encerrada ou cancelada.";
export const MSG_DESFAZER_INICIADA = "O atendimento já começou. Para trocar o técnico, fale com o escritório.";
export const MSG_DESFAZER_MUDOU = "A visita mudou depois de assumida. Para trocar o técnico, fale com o escritório.";

interface OpNaFila { tipo: string; atividadeId: string; estado: string; enviadaEm?: number | null }
const ehPedido = (o: { tipo: string }) => o.tipo === "assumirVisita" || o.tipo === "devolverVisita";

/**
 * O último pedido desta visita que a lista ainda não conta: o que espera sinal, o recusado e o confirmado depois de a
 * lista descer (até ela ser pedida de novo).
 */
export const pedidoDaVisita = <T extends OpNaFila>(fila: readonly T[], atividadeId: string, listaEm: number | null | undefined): T | null => {
  const o = fila.filter((x) => ehPedido(x) && x.atividadeId === atividadeId).pop();
  return o && (o.estado !== "enviada" || (o.enviadaEm ?? 0) > (listaEm ?? 0)) ? o : null;
};

/** Desfeita aqui e ainda não contada pela lista: a visita sai do dia na hora (volta à lista da equipe), sem aparecer duas vezes */
export const devolvidaAqui = (fila: readonly OpNaFila[], atividadeId: string, listaEm: number | null | undefined): boolean => {
  const p = pedidoDaVisita(fila, atividadeId, listaEm);
  return p?.tipo === "devolverVisita" && p.estado !== "erro";
};

type PedidoDaFila = OpNaFila & { seq?: number };
/** Os pedidos da fila em uma linha ("7:pendente,8:enviada"): a tela compara com a de antes (houveResposta) */
export const situacaoDosPedidos = (fila: readonly PedidoDaFila[]) => fila.filter(ehPedido).map((o) => `${o.seq}:${o.estado}`).join(",");

/**
 * O servidor respondeu a algum pedido desde a última vez: um que esperava já não espera, ou apareceu um respondido (com sinal
 * bom, sobe antes de a tela vê-lo esperando). Contar os respondidos não servia: o pedido antigo sai da fila na hora em que o
 * novo é confirmado, e a conta fica igual.
 */
export function houveResposta(antes: string, agora: string): boolean {
  const a = antes.split(",").filter(Boolean), b = agora.split(",").filter(Boolean);
  return a.some((x) => x.endsWith(":pendente") && !b.includes(x)) || b.some((x) => !x.endsWith(":pendente") && !a.includes(x));
}
