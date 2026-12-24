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
 *    "receber lembretes" no e-mail.
 *
 * Só em dia útil, com os feriados que a empresa cadastrou (./dia-util-cobranca).
 *
 * COBRANÇA C3 — a mesma régua também por WhatsApp (ligado à parte, com o módulo Atendimento pelo WhatsApp e o número
 * conectado). Fora da janela de 24 h a Meta só aceita MODELO aprovado: a empresa escolhe, entre os modelos que cadastrou
 * em Configurações › WhatsApp, um para até o vencimento (D-x, D0) e um para o atraso (D+x). A régua preenche as
 * variáveis do modelo nesta ordem: {{1}} o cliente, {{2}} o valor em aberto, {{3}} o vencimento, {{4}} a descrição.
 * Só recebe quem escolheu o WhatsApp: o WhatsApp de cobrança do cliente ou, sem ele, os contatos com o Financeiro por
 * WhatsApp (ou e-mail e WhatsApp) na aba Comunicação. O celular do cadastro sozinho não recebe lembrete automático.
 */

import { diaUtilAnterior, diasEntre, diaUtilSeguinte, ehDiaUtilDaCobranca, somarDias, ultimoDiaSemJuros, type FeriadosDaEmpresa } from "@/lib/financeiro/dia-util-cobranca";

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
  emailDesligado: "O e-mail da régua está desligado",
  dica: "Ligada, nos dias úteis, pela manhã, o Frivo manda por e-mail os lembretes das parcelas em aberto nos dias escolhidos. O WhatsApp da régua liga à parte, com os mesmos dias. Cada lembrete sai uma vez só por canal e fica no histórico da parcela; quando a parcela é paga, os lembretes param.",
  diasInvalidos: `Escolha de 1 a ${MAX_ETAPAS} dias, entre ${-DIA_MIN} dias antes e ${DIA_MAX} dias depois do vencimento, sem repetir.`,
  maxInvalido: `O limite de lembretes por parcela vai de 1 a ${MAX_ENVIOS_LIMITE}.`,
  limiteMenorQueEtapas: "O limite é menor que o número de dias da régua: as últimas etapas não vão sair.",
  semEmail: "O e-mail da empresa não está configurado: a régua não manda nada até ele estar ativo.",
  salvo: "Régua de cobrança salva.",
  clienteFora: "Cliente fora da régua: não recebe os lembretes automáticos.",
  clienteVolta: "Cliente de volta na régua.",
  vazioFora: "Nenhum cliente fora da régua.",
  vazioPrevia: "Nenhum lembrete para hoje.",
  naoUtil: "Hoje não é dia útil. Os lembretes saem no próximo dia útil.",
} as const;

/* ───────── C3: WhatsApp ───────── */

/** O que a régua põe em cada variável do modelo, na ordem ({{1}}, {{2}}…) */
export const VARIAVEIS_WHATSAPP = ["o nome do cliente", "o valor em aberto", "o vencimento", "a descrição da parcela"] as const;
export const MAX_VARIAVEIS_WHATSAPP = VARIAVEIS_WHATSAPP.length;
/** A Meta recusa variável vazia, com quebra de linha ou longa demais */
const VARIAVEL_MAX = 200;

export interface ConfigReguaWhatsapp { ativo: boolean; modeloAntesId: string | null; modeloAtrasoId: string | null }
export const WHATSAPP_DESLIGADO: ConfigReguaWhatsapp = { ativo: false, modeloAntesId: null, modeloAtrasoId: null };

export const MSG_REGUA_WHATSAPP = {
  titulo: "Também por WhatsApp",
  ligar: "Mandar os lembretes também por WhatsApp",
  ligarDescricao: "Com o modelo aprovado na Meta, só para quem escolheu o WhatsApp",
  dica: "Fora da conversa aberta nas últimas 24 h, o WhatsApp só aceita modelo aprovado na Meta. Cadastre os modelos em Configurações › WhatsApp e escolha aqui qual sai até o vencimento e qual sai no atraso.",
  destinatarios: "Recebe o WhatsApp de cobrança do cliente ou, sem ele, os contatos com o Financeiro por WhatsApp na aba Comunicação. O celular do cadastro sozinho não recebe.",
  semModulo: "O Atendimento pelo WhatsApp não está contratado nesta empresa: a régua manda só por e-mail.",
  semNumero: "Nenhum número de WhatsApp conectado: conecte em Configurações › WhatsApp.",
  semModelos: "Nenhum modelo ativo cadastrado em Configurações › WhatsApp.",
  escolhaModelo: "Escolha ao menos um modelo para ligar o WhatsApp na régua.",
  modeloInvalido: "O modelo escolhido não existe mais ou está inativo neste número. Escolha outro.",
  muitasVariaveis: `A régua preenche até ${MAX_VARIAVEIS_WHATSAPP} variáveis ({{1}} a {{${MAX_VARIAVEIS_WHATSAPP}}}). Escolha um modelo com menos variáveis.`,
  semModeloAntes: "Sem modelo para até o vencimento: as etapas D-x e D0 não saem por WhatsApp.",
  semModeloAtraso: "Sem modelo para o atraso: as etapas D+x não saem por WhatsApp.",
  modeloAntes: "Modelo até o vencimento (D-x e D0)",
  modeloAtraso: "Modelo do atraso (D+x)",
  nenhum: "Não mandar",
} as const;

/** O modelo da etapa: até o vencimento (D-x, D0) ou do atraso (D+x) */
export const modeloWhatsappDaEtapa = (etapa: number, w: ConfigReguaWhatsapp) => (etapa <= 0 ? w.modeloAntesId : w.modeloAtrasoId);

const limparVariavel = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, VARIAVEL_MAX) || "-";

/** Os valores das variáveis, na ordem da régua, cortados ao tanto de variáveis do modelo */
export function valoresWhatsapp(d: { cliente: string; valor: string; vencimento: string; descricao: string }, qtd: number): string[] {
  return [d.cliente, d.valor, d.vencimento, d.descricao].slice(0, Math.max(0, qtd)).map(limparVariavel);
}

/**
 * Com o WhatsApp da régua DESLIGADO, o modelo escolhido que não existe mais (excluído, inativo, número ou módulo
 * desligados) vira "Não mandar" ao salvar. Sem isso a tela travava: recusava salvar até os dias do e-mail por causa de um
 * modelo que a pessoa não vê nem consegue trocar. Ligado, nada muda: o modelo sumido é recusado (motivoNaoSalvarWhatsapp).
 */
export function semModelosSumidos(w: ConfigReguaWhatsapp, modelos: readonly { id: string }[]): ConfigReguaWhatsapp {
  if (w.ativo) return w;
  const existe = (id: string | null) => (id && modelos.some((m) => m.id === id) ? id : null);
  return { ativo: false, modeloAntesId: existe(w.modeloAntesId), modeloAtrasoId: existe(w.modeloAtrasoId) };
}

/** O que a empresa manda salvar no WhatsApp da régua, conferido com os modelos ativos do número (null = pode salvar) */
export function motivoNaoSalvarWhatsapp(w: ConfigReguaWhatsapp, modelos: readonly { id: string; variaveis: number }[]): string | null {
  const escolhidos = [w.modeloAntesId, w.modeloAtrasoId].filter((x): x is string => !!x);
  if (w.ativo && !escolhidos.length) return MSG_REGUA_WHATSAPP.escolhaModelo;
  for (const id of escolhidos) {
    const m = modelos.find((x) => x.id === id);
    if (!m) return MSG_REGUA_WHATSAPP.modeloInvalido;
    if (m.variaveis > MAX_VARIAVEIS_WHATSAPP) return MSG_REGUA_WHATSAPP.muitasVariaveis;
  }
  return null;
}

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
  const etapa = etapaQueChegou(regua, atraso);
  return etapa !== null && atraso - etapa <= JANELA_ETAPA_DIAS ? etapa : null;
}
function etapaQueChegou(regua: readonly number[], atraso: number): number | null {
  const chegaram = regua.filter((d) => d <= atraso);
  return chegaram.length ? Math.max(...chegaram) : null;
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

/** A etapa ainda vale: dentro da janela, ou hoje é o primeiro dia útil desde ela (o feriado emendado não perde o lembrete) */
const etapaVale = (passados: number, hoje: string, f: FeriadosDaEmpresa) =>
  passados <= JANELA_ETAPA_DIAS || diaUtilSeguinte(somarDias(hoje, -passados), f) === hoje;

/**
 * A mesma decisão, só em dia útil (como no Conta Azul). `hoje` e `vencimento`: "AAAA-MM-DD".
 *  - a etapa que cai em fim de semana ou feriado sai no dia útil seguinte;
 *  - o boleto que vence em dia sem banco pode ser pago no dia útil seguinte sem juros: o lembrete do dia sai nesse dia, e o
 *    atraso só começa depois dele;
 *  - o Pix e as outras formas não têm esse prazo: o lembrete do dia sai no dia útil anterior (o texto diz "amanhã"), menos
 *    quando a régua já tem outra etapa nesse dia. Passado o vencimento, ele não sai mais.
 */
export function decidirEmDiaUtil(p: Omit<Parameters<typeof decidirLembrete>[0], "atraso"> & { hoje: string; vencimento: string; boleto: boolean; feriados: FeriadosDaEmpresa }): ReturnType<typeof decidirLembrete> {
  if (!ehDiaUtilDaCobranca(p.hoje, p.feriados)) return { motivo: "FORA_DA_ETAPA" };
  const passou = diasEntre(p.vencimento, p.hoje);
  const atraso = passou > 0 && p.hoje <= ultimoDiaSemJuros(p.vencimento, p.boleto, p.feriados) ? 0 : passou;
  const etapa = etapaQueChegou(p.regua, atraso);
  const adiantado = !p.boleto && !ehDiaUtilDaCobranca(p.vencimento, p.feriados) && p.regua.includes(0);
  if (adiantado && passou < 0 && p.hoje === diaUtilAnterior(p.vencimento, p.feriados) && !p.regua.includes(passou)) return decidirLembrete({ ...p, atraso: 0 });
  if (etapa === null || (adiantado && etapa === 0) || !etapaVale(atraso - etapa, p.hoje, p.feriados)) return { motivo: "FORA_DA_ETAPA" };
  return decidirLembrete({ ...p, atraso: etapa });
}

/**
 * A chave do lembrete: uma por parcela, canal, etapa e VENCIMENTO ("AAAA-MM-DD"). Caçada da cobrança K-6: sem o
 * vencimento, a parcela que mudou de data (prorrogação, segunda via do boleto) tinha as etapas da data antiga como já
 * enviadas, e o cliente não recebia o lembrete antes nem no dia da data nova.
 */
export const chaveLembrete = (contaReceberId: string, canal: CanalRegua, etapa: number, vencimento: string) =>
  `cr:${contaReceberId}:${canal}:${etapa}:${vencimento}`;

/** O lembrete gravado vale para o vencimento atual? A chave antiga (sem a data, de antes do K-6) conta como do atual */
export function lembreteDoVencimento(chave: string, vencimento: string): boolean {
  const partes = chave.split(":");
  return partes.length < 5 || partes[4] === vencimento;
}

/** O modelo do e-mail: até o vencimento, o lembrete de vencimento; depois, a cobrança em atraso */
export const modeloDaEtapa = (etapa: number) => (etapa <= 0 ? "LEMBRETE_VENCIMENTO" : "COBRANCA_ATRASO") as "LEMBRETE_VENCIMENTO" | "COBRANCA_ATRASO";

/** O texto é o do dia em que o lembrete sai: o "no dia" que atrasou e sai com a conta vencida já é cobrança em atraso */
export const etapaDoTexto = (etapa: number, vencida: boolean) => (vencida ? Math.max(1, etapa) : etapa);

/** O que fica no histórico da parcela */
export function detalheDoLembrete(etapa: number, canal: CanalRegua, para: string): string {
  return `Lembrete automático ${rotuloEtapa(etapa)} (${textoEtapa(etapa)}) por ${canal === "EMAIL" ? "e-mail" : "WhatsApp"} para ${para}`;
}

/** O lembrete que não saiu, com o motivo */
export function detalheDoNaoEnviado(etapa: number, canal: CanalRegua, motivo: string | null): string {
  return `Lembrete automático ${rotuloEtapa(etapa)} (${textoEtapa(etapa)}) por ${canal === "EMAIL" ? "e-mail" : "WhatsApp"}. ${motivo?.trim() || "Motivo não informado."}`;
}

/**
 * As datas de vencimento que podem ter etapa hoje: do dia mais antigo (última etapa + janela) ao mais novo (a primeira
 * etapa), como deslocamentos a partir de hoje (`de` e `ate` em dias; negativo = passado). A folga dos dois lados é o
 * feriado emendado: a etapa espera o dia útil seguinte, e o lembrete do dia do Pix sai no anterior.
 */
export const FOLGA_FERIADO_DIAS = 7;
export function faixaDeVencimentos(regua: readonly number[]): { de: number; ate: number } {
  return { de: -(Math.max(...regua) + JANELA_ETAPA_DIAS + FOLGA_FERIADO_DIAS), ate: Math.max(-Math.min(...regua), FOLGA_FERIADO_DIAS) };
}
