/**
 * Rotina de faturamento automático dos contratos — regras PURAS (sem banco).
 * Etapas: MEDICAO → APROVACAO → (NFSE → BOLETO, no PR3-B) → CONCLUIDA. Com a NFS-e só quando pago (Contratos PR2b):
 * MEDICAO → APROVACAO → BOLETO → NFSE (quando paga) → CONCLUIDA.
 * D7: 3 tentativas por etapa (1 por dia); na 3ª falha a execução fica em FALHA e avisa no sino.
 */
import { contratoCobraNaCompetencia, diaFaturamentoDe, passoCobranca, somarMeses } from "@/lib/financeiro/contrato-previsao";
import { inicioDiaBR } from "@/lib/fuso";

export const MAX_TENTATIVAS = 3;
/** Intervalo entre tentativas: a rotina roda 1×/dia; 23h garante que a próxima rodada diária pega */
export const INTERVALO_TENTATIVA_MS = 23 * 60 * 60 * 1000;
/** Quanto tempo uma rodada "segura" a execução (outra rodada simultânea pula) */
export const LEASE_MS = 10 * 60 * 1000;

export const ROTULO_ETAPA: Record<string, string> = {
  MEDICAO: "Fatura", APROVACAO: "Aprovação", NFSE: "NFS-e", BOLETO: "Boleto", CONCLUIDA: "Concluída",
};
/** A execução que ainda pede atenção: falhou ou parou numa pendência */
export const retentavel = (s: string) => ["FALHA", "PENDENCIA"].includes(s);
export const ROTULO_SITUACAO: Record<string, string> = {
  PENDENTE: "Na fila", AGUARDANDO: "Aguardando", PENDENCIA: "Pendência", FALHA: "Falhou", CONCLUIDA: "Concluída", CANCELADA: "Cancelada",
};

type ContratoDaRotina = {
  dataInicio: Date; dataFim: Date | null; periodicidade?: string | null; intervaloMeses?: number | null;
  diaFaturamento: number | null; diaFixoMes: number | null; diaVencimento: number | null;
};

const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** O dia (no mês) em que a cobrança da competência sai: D2 (contrato → cliente → 1), limitado ao fim do mês */
export const diaDeFaturar = (c: ContratoDaRotina, ano: number, mes: number, diaCliente?: number | null) =>
  Math.min(Math.max(diaFaturamentoDe(c, diaCliente), 1), ultimoDia(ano, mes));

/**
 * A competência que a rotina fatura HOJE para o contrato (ou null). Só a do mês corrente: o contrato
 * cobra neste mês (vigência + periodicidade) e o dia de faturamento já chegou. Mês passado nunca
 * nasce sozinho (ligar a chave no meio do mês não fatura o mês anterior).
 */
export function competenciaDevida(c: ContratoDaRotina, hoje: { ano: number; mes: number; dia: number }, diaCliente?: number | null) {
  if (!contratoCobraNaCompetencia(c.dataInicio, c.dataFim, hoje.ano, hoje.mes, passoCobranca(c))) return null;
  if (hoje.dia < diaDeFaturar(c, hoje.ano, hoje.mes, diaCliente)) return null;
  return { ano: hoje.ano, mes: hoje.mes };
}

/** FX-23: até que dia do mês a rotina ainda olha a competência que venceu no fim do mês anterior */
export const DIAS_PARA_RECUPERAR = 3;
/**
 * FX-23: a competência do mês ANTERIOR que ficou para trás porque a rotina não rodou nos últimos dias dele (dia de faturar
 * 31, rotina parada no dia 31). Só nos primeiros dias do mês e só o contrato que já estava assim no dia de faturar (nada
 * salvo nele depois): ligar a chave agora continua sem faturar o mês anterior.
 */
export function competenciaAtrasada(c: ContratoDaRotina & { atualizadoEm: Date }, hoje: { ano: number; mes: number; dia: number }, diaCliente?: number | null) {
  if (hoje.dia > DIAS_PARA_RECUPERAR) return null;
  const { ano, mes } = somarMeses(hoje.ano, hoje.mes, -1);
  if (!contratoCobraNaCompetencia(c.dataInicio, c.dataFim, ano, mes, passoCobranca(c))) return null;
  const dia = diaDeFaturar(c, ano, mes, diaCliente);
  if (dia <= ultimoDia(ano, mes) - DIAS_PARA_RECUPERAR) return null;
  return c.atualizadoEm.getTime() < inicioDiaBR(ano, mes - 1, dia + 1).getTime() ? { ano, mes } : null;
}

/**
 * A rotina ainda vai cobrar esta competência do contrato automático ativo? O mês corrente (e os próximos) e o que já está na
 * fila, sim. O mês que passou, só nos primeiros dias (competenciaAtrasada). O que ela encerrou, ou teve a fatura cancelada,
 * não volta sozinho: a mensalidade é faturada à mão.
 */
export function rotinaAindaCobra(
  c: ContratoDaRotina & { atualizadoEm: Date }, execucao: { situacao: string; medicao?: { status: string } | null } | undefined,
  comp: { ano: number; mes: number }, hoje: { ano: number; mes: number; dia: number }, diaCliente?: number | null,
): boolean {
  if (execucao) return !["CONCLUIDA", "CANCELADA"].includes(execucao.situacao) && execucao.medicao?.status !== "CANCELADA";
  if (comp.ano * 12 + comp.mes >= hoje.ano * 12 + hoje.mes) return true;
  const atrasada = competenciaAtrasada(c, hoje, diaCliente);
  return atrasada?.ano === comp.ano && atrasada.mes === comp.mes;
}

/** Depois de uma falha: conta a tentativa; na 3ª vira FALHA (sino), senão volta para a fila amanhã */
export function aposFalha(tentativas: number, agora: Date) {
  const n = tentativas + 1;
  return n >= MAX_TENTATIVAS
    ? { tentativas: n, situacao: "FALHA" as const, proximaTentativa: null }
    : { tentativas: n, situacao: "PENDENTE" as const, proximaTentativa: new Date(agora.getTime() + INTERVALO_TENTATIVA_MS) };
}

/** Status da medição já aprovada (a aprovação ficou para trás) */
export const MEDICAO_APROVADA = ["APROVADA", "AGUARDANDO_PC", "PC_RECEBIDO", "NF_EMITIDA", "BOLETO_GERADO", "PAGO"] as const;
export const medicaoJaAprovada = (status: string) => (MEDICAO_APROVADA as readonly string[]).includes(status);

/**
 * O erro que a tela e o sino mostram: curto e legível. O erro do banco (Prisma) vem com a consulta
 * inteira; fica só a mensagem do banco ("Message: `…`" ou message: "…") ou a última linha.
 */
export function mensagemDeErro(e: unknown): string {
  const msg = ((e as Error)?.message || "").trim();
  if (!msg) return "Não foi possível concluir. Tente de novo.";
  const doBanco = msg.match(/Message: `([^`]+)`/)?.[1] ?? msg.match(/message: "([^"]+)"/)?.[1] ?? msg.match(/ERROR: ([^\n]+)/)?.[1];
  const linhas = msg.split("\n").map((l) => l.trim()).filter(Boolean);
  return (doBanco ?? linhas[linhas.length - 1] ?? msg).slice(0, 300);
}


/** A NF da medição já está feita (pela rotina, pela tela ou registrada à mão): a conta foi liberada */
export const MEDICAO_COM_NF = ["NF_EMITIDA", "BOLETO_GERADO", "PAGO"] as const;
export const medicaoComNf = (status: string) => (MEDICAO_COM_NF as readonly string[]).includes(status);

type ChavesEtapas = { emitirNfseAuto?: boolean | null; emitirBoletoAuto?: boolean | null; nfseSoQuandoPago?: boolean | null };
type Etapa = "NFSE" | "BOLETO" | "CONCLUIDA";
/**
 * Contratos PR2b ("Emitir a NFS-e: só quando pago", como no CA): com a NFS-e automática, a nota espera o pagamento. A
 * cobrança é liberada já na aprovação (sem esperar a NF); o boleto (se ligado) sai antes; a nota sai quando a medição
 * fica paga. Sem a NFS-e automática a opção não muda nada.
 */
export const nfseQuandoPago = (c: ChavesEtapas) => !!c.emitirNfseAuto && !!c.nfseSoQuandoPago;
/** Depois da aprovação: a NFS-e (se a chave está ligada), senão o boleto (que espera a NF feita à mão), senão acabou.
 *  Com a NFS-e só quando pago: o boleto primeiro (se ligado), senão a NFS-e (que espera o pagamento) */
export function etapaAposAprovacao(c: ChavesEtapas): Etapa {
  if (nfseQuandoPago(c)) return c.emitirBoletoAuto ? "BOLETO" : "NFSE";
  return c.emitirNfseAuto ? "NFSE" : c.emitirBoletoAuto ? "BOLETO" : "CONCLUIDA";
}
/** Depois da NF: o boleto (se a chave está ligada), senão acabou. Com a NFS-e só quando pago o boleto já saiu: acabou */
export const etapaAposNf = (c: ChavesEtapas) => (c.emitirBoletoAuto && !nfseQuandoPago(c) ? "BOLETO" : "CONCLUIDA") as "BOLETO" | "CONCLUIDA";
/** Depois do boleto: acabou; com a NFS-e só quando pago, a NFS-e (que espera o pagamento) */
export const etapaAposBoleto = (c: ChavesEtapas) => (nfseQuandoPago(c) ? "NFSE" : "CONCLUIDA") as "NFSE" | "CONCLUIDA";

/** O texto da pendência da NFS-e (o mesmo da tela "Emitir NFS-e"), curto o bastante para a tela e o sino */
export function textoPendenciaNfse(pendencias: { texto: string }[]): string {
  const textos = [...new Set(pendencias.map((p) => p.texto.trim()).filter(Boolean))];
  return `Para a NFS-e sair: ${textos.join(" ")}`.slice(0, 600);
}

/** E-mail que a empresa desligou de propósito (chave da empresa ou preferência do cliente): não é pendência */
export const emailDesligado = (erro?: string | null) => erro === "Notificação desativada.";
