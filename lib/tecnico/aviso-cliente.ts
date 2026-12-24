/**
 * Aviso ao cliente pelo app do técnico: "A caminho" e "Cheguei". Este módulo é PURO (sem Prisma):
 * serve ao servidor (o que enviar, quando NÃO enviar) e ao aparelho (o que a tela mostra, sem sinal
 * também). Regras:
 *  - um aviso de cada evento por atividade, por DIA (Brasília): tocar de novo não avisa de novo;
 *  - o aviso é sensível ao tempo: só sai se o toque chegar ao servidor dentro da JANELA. Tocou sem
 *    sinal e a fila subiu depois disso = o horário fica registrado, o cliente NÃO recebe aviso velho;
 *  - a mensagem é curta, com o nome da empresa, sem tom de assistente e sem emoji.
 */
import { agoraMs } from "@/lib/tecnico/relogio";
import { z } from "zod";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { longeSchema } from "@/lib/tecnico/chegada-longe";
import { posicaoLocalSchema } from "@/lib/tecnico/chegada-gps";
import { dataCurtaDaChave } from "@/lib/tecnico/linha-os";

export const EVENTOS_AVISO = ["A_CAMINHO", "CHEGOU"] as const;
export type EventoAviso = (typeof EVENTOS_AVISO)[number];

/**
 * O que aconteceu com o aviso ao cliente:
 *  PENDENTE (o servidor registrou e ainda está enviando) · ENVIADO · ATRASADO (o toque chegou tarde
 *  demais para avisar) · SEM_DESTINO (o cliente não tem e-mail para avisos de OS) · INDISPONIVEL
 *  (e-mail da empresa não configurado, aviso desligado ou falha no envio).
 */
export type StatusAviso = "PENDENTE" | "ENVIADO" | "ATRASADO" | "SEM_DESTINO" | "INDISPONIVEL";

/**
 * `longe` (só no "Cheguei"): o técnico confirmou a chegada longe do endereço da OS (lib/tecnico/chegada-longe).
 * `posicaoLocal` (só no "Cheguei"): a unidade da OS estava sem posição no cadastro — a leitura do aparelho na chegada,
 * que o servidor grava na unidade se ela ainda estiver sem posição (lib/tecnico/chegada-gps).
 */
export const avisoClienteSchema = z.object({ evento: z.enum(EVENTOS_AVISO), longe: longeSchema.optional(), posicaoLocal: posicaoLocalSchema.optional() }).strict();
export type AvisoCliente = z.infer<typeof avisoClienteSchema>;

/** Quanto o toque pode demorar para chegar ao servidor e o aviso ainda fazer sentido para o cliente */
export const JANELA_AVISO_MS = 5 * 60_000;

/** O texto do botão */
export const ROTULO_EVENTO: Record<EventoAviso, string> = { A_CAMINHO: "A caminho", CHEGOU: "Cheguei" };
/** Como o escritório lê no histórico da OS */
export const ACAO_HISTORICO: Record<EventoAviso, string> = { A_CAMINHO: "Técnico a caminho", CHEGOU: "Técnico chegou ao local" };
/** O modelo de e-mail (Configurações › E-mail › Modelos) de cada evento */
export const TEMPLATE_AVISO: Record<EventoAviso, string> = { A_CAMINHO: "TECNICO_A_CAMINHO", CHEGOU: "TECNICO_CHEGOU" };

const FRASE: Record<EventoAviso, string> = {
  A_CAMINHO: "o técnico está a caminho do atendimento.",
  CHEGOU: "o técnico chegou ao local.",
};

/** A mensagem pronta (WhatsApp): "{Empresa}: o técnico está a caminho do atendimento." */
export function mensagemAviso(evento: EventoAviso, empresa: string | null | undefined): string {
  const nome = (empresa ?? "").trim();
  const frase = FRASE[evento];
  return nome ? `${nome}: ${frase}` : frase[0].toUpperCase() + frase.slice(1);
}

/** Link que abre o WhatsApp com a mensagem pronta para o número do cliente. Sem número válido = sem link. */
export function linkWhatsappAviso(numero: string | null | undefined, evento: EventoAviso, empresa: string | null | undefined): string | null {
  const digitos = (numero ?? "").replace(/\D/g, "");
  if (digitos.length < 10) return null;
  const comDdi = digitos.length >= 12 ? digitos : `55${digitos}`;
  return `https://wa.me/${comDdi}?text=${encodeURIComponent(mensagemAviso(evento, empresa))}`;
}

/* ───────── o horário do toque e a janela ───────── */

/**
 * O horário do toque e há quanto tempo ele aconteceu. `em` é o relógio do APARELHO na hora do toque;
 * `agoraAparelho` é o mesmo relógio na hora do envio — a diferença entre os dois é o atraso real,
 * mesmo com o relógio do aparelho errado. Sem `agoraAparelho`, compara com o relógio do servidor.
 * Toque "no futuro" ou sem horário válido conta como agora.
 */
export function horarioDoToque(em: string | null | undefined, agoraServidor: number, agoraAparelho?: string | null): { registradoEm: Date; atrasoMs: number } {
  const toque = em ? Date.parse(em) : NaN;
  if (!Number.isFinite(toque)) return { registradoEm: new Date(agoraServidor), atrasoMs: 0 };
  const envio = agoraAparelho ? Date.parse(agoraAparelho) : NaN;
  const atrasoMs = Math.max(0, (Number.isFinite(envio) ? envio : agoraServidor) - toque);
  return { registradoEm: new Date(agoraServidor - atrasoMs), atrasoMs };
}

const minutos = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/** O aviso ainda pode sair? Quando não, o status e o motivo (para o histórico da OS). OS cancelada nunca avisa o cliente. */
export function decidirAviso(p: { ligado: boolean; atrasoMs: number; evento: EventoAviso; chegadaRegistrada: boolean; osCancelada?: boolean }):
  { enviar: true } | { enviar: false; status: StatusAviso; detalhe: string } {
  if (p.osCancelada) return { enviar: false, status: "INDISPONIVEL", detalhe: "OS cancelada" };
  if (!p.ligado) return { enviar: false, status: "INDISPONIVEL", detalhe: "aviso ao cliente desligado em Equipes › App do colaborador" };
  if (p.atrasoMs > JANELA_AVISO_MS) return { enviar: false, status: "ATRASADO", detalhe: `tocado sem sinal; chegou ao sistema ${minutos(p.atrasoMs)} min depois` };
  if (p.evento === "A_CAMINHO" && p.chegadaRegistrada) return { enviar: false, status: "ATRASADO", detalhe: "a chegada já estava registrada" };
  return { enviar: true };
}

/* ───────── o que a tela do técnico mostra ───────── */

/** Um toque registrado, como a tela vê. `status` null = ainda só no aparelho (a enviar). */
export interface AvisoTela { em: string; status: StatusAviso | null; pendente?: boolean }
export type AvisosTela = Partial<Record<EventoAviso, AvisoTela>>;

/** O que o retrato da atividade leva para o app avisar: null = permissão desligada na empresa. */
export interface AvisoClienteRetrato {
  /** Nome da empresa (entra na mensagem) */
  empresa: string;
  /** WhatsApp do cliente para o toque manual; null sem número ou com "Exibir contatos do cliente" desligado */
  whatsapp: string | null;
}

export const mesmoDia = (a: string | number | Date, b: string | number | Date) => chaveDiaBR(a) === chaveDiaBR(b);

/**
 * N4 (decisão do Edione): a OS é de um DIA FUTURO? (o dia agendado, chave "AAAA-MM-DD" de Brasília, depois de hoje em
 * Brasília). Dia futuro não tem "Cheguei" nem "A caminho" no app (nem o servidor aceita); hoje e os dias passados
 * (atrasadas) seguem como sempre. Sem dia agendado: não é futuro.
 */
export const ehDiaFuturo = (dia: string | null | undefined, agora: string | number | Date = agoraMs()): boolean => !!dia && dia > chaveDiaBR(agora);

/** N4: o que a OS de dia futuro mostra no lugar do botão principal ("Agendada para sex, 12 dez") */
export const textoAgendadaPara = (dia: string) => `Agendada para ${dataCurtaDaChave(dia).toLowerCase()}`;

/** N4: a recusa do servidor ao "Cheguei"/"A caminho"/início de uma OS de dia futuro */
export const msgDiaFuturo = (dia: string) => `${textoAgendadaPara(dia)}: “Cheguei” e “A caminho” só no dia dela.`;

/**
 * Um toque entra nos avisos da tela: vale o horário do toque, já (sem sinal também). Um por evento,
 * por dia — o que já está registrado hoje fica, e o toque repetido não muda nada.
 */
export function aplicarToque(avisos: AvisosTela | null | undefined, evento: EventoAviso, em: string): AvisosTela {
  const atual = avisos?.[evento];
  if (atual && mesmoDia(atual.em, em)) return avisos!;
  return { ...avisos, [evento]: { em, status: null, pendente: true } };
}

/**
 * Junta o que se sabe dos avisos de várias fontes (a lista do Meu dia, o retrato guardado da OS):
 * por evento, fica o registro que o servidor já respondeu; sem nenhum, o primeiro que houver.
 */
export function juntarAvisos(...fontes: (AvisosTela | null | undefined)[]): AvisosTela {
  const junto: AvisosTela = {};
  for (const evento of EVENTOS_AVISO) {
    const achados = fontes.map((f) => f?.[evento]).filter((a): a is AvisoTela => !!a);
    const escolhido = achados.find((a) => a.status !== null) ?? achados[0];
    if (escolhido) junto[evento] = escolhido;
  }
  return junto;
}

/** Os avisos registrados depois de `corte` (a visita encerrada sem concluir leva junto a chegada e o "a caminho" dela) */
export function avisosDepoisDe(avisos: AvisosTela | null | undefined, corte: string | number | Date): AvisosTela {
  const t = new Date(corte).getTime();
  return Object.fromEntries(Object.entries(avisos ?? {}).filter(([, a]) => a && new Date(a.em).getTime() > t)) as AvisosTela;
}

/** O toque de HOJE deste evento (o de outro dia não conta: a atividade que continua pode avisar de novo). */
export function avisoDoDia(avisos: AvisosTela | null | undefined, evento: EventoAviso, agora: number = agoraMs()): AvisoTela | null {
  const a = avisos?.[evento];
  return a && mesmoDia(a.em, agora) ? a : null;
}

/**
 * A chegada feita às `em` ainda vale para uma visita AGENDADA para `dia` ("AAAA-MM-DD")? A de hoje, sempre. A de outro
 * dia, quando a visita é daquele dia ou de antes (chegou às 23:58, abriu o app às 00:02: segue no mesmo atendimento).
 * Reagendada depois da chegada, ou sem dia (a "não concluída"), a chegada antiga não vale.
 */
export const chegadaVale = (em: string | number | Date, dia: string | null | undefined, agora: string | number | Date = agoraMs()): boolean =>
  mesmoDia(em, agora) || (!!dia && chaveDiaBR(em) >= dia && chaveDiaBR(em) <= chaveDiaBR(agora));

/** O "Cheguei" que ainda abre a OS: o de hoje ou o de um dia anterior que atravessou a meia-noite (`chegadaVale`) */
export function chegadaAberta(avisos: AvisosTela | null | undefined, dia: string | null | undefined, agora: number = agoraMs()): AvisoTela | null {
  const a = avisos?.CHEGOU;
  return a && chegadaVale(a.em, dia, agora) ? a : null;
}

export type TomAviso = "ok" | "espera" | "neutro";

/**
 * O que o botão mostra depois do toque: o evento em cima e, embaixo, "avisado às 14:02" — ou o horário
 * com o motivo de o aviso não ter saído. `texto` junta os dois (leitor de tela).
 */
export function rotuloAviso(evento: EventoAviso, a: AvisoTela, agora: number = agoraMs(), /** "Avisar o cliente" ligado na empresa? */ avisa = true): { titulo: string; detalhe: string; texto: string; tom: TomAviso } {
  const titulo = ROTULO_EVENTO[evento];
  const hora = horaBR(a.em);
  const montar = (detalhe: string, tom: TomAviso) => ({ titulo, detalhe, texto: `${titulo} · ${detalhe}`, tom });
  // Aviso desligado na empresa: o toque só registra o horário — não há aviso de que falar
  if (!avisa) return montar(`registrado às ${hora}`, "neutro");
  if (a.status === "ENVIADO") return montar(`avisado às ${hora}`, "ok");
  // Ainda no aparelho (ou o servidor acabou de receber): dentro da janela o aviso ainda sai. Varredura g1-19: só o horário
  // (o indicador do topo já conta o que está a enviar; antes o mesmo pendente aparecia 3 vezes)
  if ((a.status === null || a.status === "PENDENTE") && agora - Date.parse(a.em) <= JANELA_AVISO_MS) return montar(hora, "espera");
  // QA-07: o aviso não saiu (sem e-mail, e-mail da empresa, sinal): o técnico vê só o horário registrado; o motivo é
  // do escritório e fica no histórico da OS ("cliente não avisado", com o motivo)
  return montar(`registrado às ${hora}`, "neutro");
}

export const RECADO_HORARIO_REGISTRADO = "Horário registrado.";

/** O recado ao técnico quando a gravação sobe (só o que ele precisa saber; nada do cliente). QA-07: a falha do aviso não é com ele */
export function recadoAviso(evento: EventoAviso, status: StatusAviso): string {
  if (status === "ENVIADO") return evento === "A_CAMINHO" ? "Cliente avisado: técnico a caminho." : "Cliente avisado: técnico no local.";
  return RECADO_HORARIO_REGISTRADO;
}
