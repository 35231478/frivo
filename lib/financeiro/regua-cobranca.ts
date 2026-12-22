/**
 * COBRANÇA C2 — a régua de cobrança automática (regra pura: servidor, tela, rotina diária e testes).
 *
 * A empresa liga a régua em Configurações › Régua de cobrança. Cada parcela a receber em aberto recebe lembretes nos dias
 * da régua, contados do vencimento: antes (D-3), no dia (D0) e depois (D+3, D+7). Padrão D-3, D0, D+3 e D+7.
 *  - cada etapa sai UMA vez por parcela e canal (a chave única do lembrete); a rotina pode rodar de novo no mesmo dia;
 *  - o limite de lembretes por parcela vale por canal (só os enviados contam);
 *  - para quando a parcela é paga (ou cancelada, perdida, renegociada, excluída): só entra o que está em aberto e tem saldo;
 *  - a etapa vale por uns dias (a JANELA): se a rotina não rodou num dia, o lembrete sai no seguinte; uma parcela vencida
 *    há meses não recebe o lembrete do D+7 quando a régua é ligada (passou da janela);
 *  - o cliente pode ficar fora da régua (desligar por cliente);
 *  - os destinatários são os da cobrança do cliente (os mesmos do boleto), respeitando a preferência do cliente
 *    "receber lembretes" no e-mail; o WhatsApp vem no C3, pelo canal de cada contato.
 */

export const CANAIS_REGUA = ["EMAIL", "WHATSAPP"] as const;
export type CanalRegua = (typeof CANAIS_REGUA)[number];

export const REGUA_PADRAO: readonly number[] = [-3, 0, 3, 7];
export const MAX_ENVIOS_PADRAO = 4;
/** Quantos dias depois do dia da etapa o lembrete ainda sai (a rotina parada um dia não perde a etapa) */
export const JANELA_ETAPA_DIAS = 3;
/** Os limites do que a empresa escolhe */
export const DIA_MIN = -30;
export const DIA_MAX = 90;
export const MAX_ETAPAS = 8;
export const MAX_ENVIOS_LIMITE = 20;

/** "D-3", "D0", "D+7" */
export function rotuloEtapa(d: number): string {
  return d === 0 ? "D0" : d < 0 ? `D${d}` : `D+${d}`;
}

/** "3 dias antes do vencimento", "no dia do vencimento", "1 dia depois do vencimento" */
export function textoEtapa(d: number): string {
  if (d === 0) return "no dia do vencimento";
  const n = Math.abs(d);
  return `${n} ${n === 1 ? "dia" : "dias"} ${d < 0 ? "antes" : "depois"} do vencimento`;
}

/** Os dias da régua: inteiros, sem repetir, em ordem, dentro dos limites. Vazio ou inválido: o padrão. */
export function lerRegua(v: unknown): number[] {
  if (!Array.isArray(v)) return [...REGUA_PADRAO];
  const dias = [...new Set(v.filter((d): d is number => Number.isInteger(d) && d >= DIA_MIN && d <= DIA_MAX))].sort((a, b) => a - b);
  return dias.length ? dias.slice(0, MAX_ETAPAS) : [...REGUA_PADRAO];
}

export function lerMaxEnvios(v: unknown): number {
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_ENVIOS_LIMITE ? (v as number) : MAX_ENVIOS_PADRAO;
}

export const MSG_REGUA = {
  titulo: "Régua de cobrança",
  descricao: "Lembretes automáticos antes e depois do vencimento de cada parcela",
  dica: "Ligada, todo dia de manhã o Frivo manda por e-mail os lembretes das parcelas em aberto nos dias escolhidos. Cada lembrete sai uma vez só e fica no histórico da parcela; quando a parcela é paga, os lembretes param.",
  diasInvalidos: `Escolha de 1 a ${MAX_ETAPAS} dias, entre ${-DIA_MIN} dias antes e ${DIA_MAX} dias depois do vencimento, sem repetir.`,
  maxInvalido: `O limite de lembretes por parcela vai de 1 a ${MAX_ENVIOS_LIMITE}.`,
  limiteMenorQueEtapas: "O limite é menor que o número de dias da régua: as últimas etapas não vão sair.",
  semEmail: "O e-mail transacional da empresa não está configurado: a régua não manda nada até ele estar ativo.",
  salvo: "Régua de cobrança salva.",
  clienteFora: "Cliente fora da régua: não recebe os lembretes automáticos.",
  clienteVolta: "Cliente de volta na régua.",
  vazioFora: "Nenhum cliente fora da régua.",
  vazioPrevia: "Nenhum lembrete para hoje.",
  falhaLeitura: "Não foi possível carregar a régua de cobrança. Recarregue a página.",
} as const;

/** O que a empresa manda salvar: os dias e o limite certos, ou o motivo para não salvar */
export function motivoNaoSalvarRegua(c: { dias: unknown; maxEnvios: unknown }): string | null {
  if (!Array.isArray(c.dias) || !c.dias.length || c.dias.length > MAX_ETAPAS) return MSG_REGUA.diasInvalidos;
  if (c.dias.some((d) => !Number.isInteger(d) || d < DIA_MIN || d > DIA_MAX)) return MSG_REGUA.diasInvalidos;
  if (new Set(c.dias).size !== c.dias.length) return MSG_REGUA.diasInvalidos;
  if (!Number.isInteger(c.maxEnvios) || (c.maxEnvios as number) < 1 || (c.maxEnvios as number) > MAX_ENVIOS_LIMITE) return MSG_REGUA.maxInvalido;
  return null;
}

/**
 * A etapa de HOJE para uma parcela: o último dia da régua que já chegou (`atraso` = dias desde o vencimento; negativo =
 * faltam), se ainda dentro da janela. Antes da primeira etapa, ou passada a janela da última que chegou: nenhuma.
 */
export function etapaDoDia(regua: readonly number[], atraso: number): number | null {
  const chegaram = regua.filter((d) => d <= atraso);
  if (!chegaram.length) return null;
  const etapa = Math.max(...chegaram);
  return atraso - etapa <= JANELA_ETAPA_DIAS ? etapa : null;
}

export type MotivoSemLembrete = "FORA_DA_ETAPA" | "JA_ENVIADA" | "LIMITE";

/**
 * Sai lembrete hoje? `enviadas`: as etapas que já saíram por este canal (ENVIADO); o limite conta só essas.
 */
export function decidirLembrete(p: { regua: readonly number[]; maxEnvios: number; atraso: number; enviadas: readonly number[] }):
  { etapa: number } | { motivo: MotivoSemLembrete; etapa?: number } {
  const etapa = etapaDoDia(p.regua, p.atraso);
  if (etapa === null) return { motivo: "FORA_DA_ETAPA" };
  if (p.enviadas.includes(etapa)) return { motivo: "JA_ENVIADA", etapa };
  if (p.enviadas.length >= p.maxEnvios) return { motivo: "LIMITE", etapa };
  return { etapa };
}

/** A chave do lembrete: uma por parcela, canal e etapa */
export const chaveLembrete = (contaReceberId: string, canal: CanalRegua, etapa: number) => `cr:${contaReceberId}:${canal}:${etapa}`;

/** O modelo do e-mail: até o vencimento, o lembrete de vencimento; depois, a cobrança em atraso */
export const modeloDaEtapa = (etapa: number) => (etapa <= 0 ? "LEMBRETE_VENCIMENTO" : "COBRANCA_ATRASO") as "LEMBRETE_VENCIMENTO" | "COBRANCA_ATRASO";

/** O que fica no histórico da parcela */
export function detalheDoLembrete(etapa: number, canal: CanalRegua, para: string): string {
  return `Lembrete automático ${rotuloEtapa(etapa)} (${textoEtapa(etapa)}) por ${canal === "EMAIL" ? "e-mail" : "WhatsApp"} para ${para}`;
}

/**
 * As datas de vencimento que podem ter etapa hoje: do dia mais antigo (última etapa + janela) ao mais novo (a primeira
 * etapa), como deslocamentos a partir de hoje (`de` e `ate` em dias; negativo = passado).
 */
export function faixaDeVencimentos(regua: readonly number[]): { de: number; ate: number } {
  return { de: -(Math.max(...regua) + JANELA_ETAPA_DIAS), ate: -Math.min(...regua) };
}
