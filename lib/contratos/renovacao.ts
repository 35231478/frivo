/**
 * RENOVAÇÃO DO CONTRATO (varredura operacional, proposta 5.4 aprovada: CT-03, CT-07, CT-08).
 *
 * "Renovação nunca automática: o sistema avisa antes do fim da vigência e o usuário clica em Renovar, já com o
 * reajuste. Os prazos de aviso viram configuração da empresa, com o padrão de hoje."
 *
 * - Aviso: o contrato ativo com o fim da vigência nos próximos `contratoAvisoDias` dias (Configurações; padrão de
 *   fábrica 60, o do painel inicial) aparece como "vencendo" na lista, no filtro, no painel inicial, em Pendências e
 *   na faixa da ficha. Vencido continua a regra única de lib/contratos/vigencia.
 * - Renovar: a pessoa escolhe o fim novo (sugestão: 12 meses depois do fim atual); o contrato em "Em renovação" volta
 *   a "Ativo"; o histórico de status guarda a renovação; o reajuste pendente (aniversário já chegou) pode ir junto.
 *
 * Regra pura: a tela, a rota e os testes (o servidor está em lib/contratos/renovacao-server).
 */
import { z } from "zod";
import { STATUS_CONTRATO_ATIVO } from "@/lib/contratos/vigencia";
import { passoCobranca, type Repeticao } from "@/lib/financeiro/contrato-previsao";
import { MSG_PERCENTUAL, percentualVale, textoCompetencia, type SugestaoReajuste } from "@/lib/contratos/reajuste";

/** Padrão de fábrica dos dias de aviso do fim da vigência (Configurações › contratoAvisoDias) */
export const CONTRATO_AVISO_DIAS_PADRAO = 60;
export const CONTRATO_AVISO_DIAS_MAX = 365;
/** A sugestão do fim novo: 12 meses depois do fim atual */
export const MESES_RENOVACAO_PADRAO = 12;

/** O que a rota própria (/api/configuracoes/contratos) aceita: inteiro de 0 a 365 */
export const contratoAvisoDiasSchema = z.object({
  avisoDias: z.number({ invalid_type_error: "Informe os dias em número." }).int("Informe os dias em número inteiro.")
    .min(0, "Os dias não podem ser negativos. Informe zero ou mais.").max(CONTRATO_AVISO_DIAS_MAX, `No máximo ${CONTRATO_AVISO_DIAS_MAX} dias.`),
}).strict();

/** Os dias de aviso da empresa (vazio ou fora da faixa = o padrão de fábrica) */
export function diasAvisoContrato(v: number | null | undefined): number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= CONTRATO_AVISO_DIAS_MAX ? (v as number) : CONTRATO_AVISO_DIAS_PADRAO;
}

const CHAVE = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-08-31" é um dia que existe? */
export function chaveValida(chave: string | null | undefined): chave is string {
  if (!chave || !CHAVE.test(chave)) return false;
  const [a, m, d] = chave.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** O mesmo dia N meses depois (31/01 + 1 mês = 28 ou 29/02: o último dia do mês, sem pular para março) */
export function maisMeses(chave: string, meses: number): string {
  const [a, m, d] = chave.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** "31/08/2027" */
export const dataDaChave = (chave: string) => `${chave.slice(8, 10)}/${chave.slice(5, 7)}/${chave.slice(0, 4)}`;

/** Só o contrato ativo (Ativo ou Em renovação) e com fim de vigência se renova; o de prazo indeterminado não vence */
export function podeRenovar(c: { status: string; dataFim: unknown }): boolean {
  return (STATUS_CONTRATO_ATIVO as readonly string[]).includes(c.status) && !!c.dataFim;
}

const ehFimDeMes = (chave: string) => { const [a, m, d] = chave.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate() === d; };

/**
 * O fim da vigência N meses depois. A que termina no último dia do mês continua terminando no último dia: 28/02/2027 + 12
 * meses = 29/02/2028 (e não 28/02, que deixaria um dia sem contrato), 30/04 + 6 meses = 31/10. As outras, o mesmo dia.
 */
export function fimMaisMeses(fimAtual: string, meses: number): string {
  const fim = maisMeses(fimAtual, meses);
  if (!ehFimDeMes(fimAtual)) return fim;
  const [a, m] = fim.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/** O fim novo sugerido: 12 meses depois do fim atual */
export const fimSugerido = (fimAtual: string) => fimMaisMeses(fimAtual, MESES_RENOVACAO_PADRAO);

/** A situação da vigência para a faixa da ficha e a lista: vencido, vencendo (nos dias da empresa) ou nada */
export function situacaoDaVigencia(fim: string | null | undefined, dias: number, hoje: string): "vencido" | "vencendo" | null {
  if (!fim) return null;
  const dia = fim.slice(0, 10);
  if (dia < hoje) return "vencido";
  return dia <= maisDias(hoje, dias) ? "vencendo" : null;
}

function maisDias(chave: string, dias: number): string {
  const d = new Date(`${chave}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/**
 * Meses COBRADOS na vigência (CO4, a mesma conta do formulário e da ficha): fim no aniversário do início conta até o
 * mês anterior (01/01 a 01/01 do ano seguinte = 12 meses); qualquer dia depois disso inclui o mês do fim.
 */
export function mesesDaVigencia(inicio: string, fim: string | null): number | null {
  if (!fim) return null;
  const [a, b] = [inicio, fim].map((k) => k.slice(0, 10).split("-").map(Number));
  if (fim.slice(0, 10) < inicio.slice(0, 10)) return null;
  const diff = (b[0] - a[0]) * 12 + (b[1] - a[1]);
  return b[2] < a[2] ? diff : b[2] === a[2] ? Math.max(diff, 1) : diff + 1;
}

/** O valor total da vigência (D1): o valor de cada cobrança x as cobranças entre o início e o fim */
export function valorTotalDaVigencia(valor: number | null, inicio: string, fim: string | null, repeticao: Repeticao | string): number | null {
  const meses = mesesDaVigencia(inicio, fim);
  if (valor == null || meses == null) return null;
  return Math.round(valor * Math.ceil(meses / passoCobranca(repeticao)) * 100) / 100;
}

/** O percentual que a pessoa digitou ao renovar (ou ao só reajustar); `valorEsperado`: o valor do contrato que ela viu */
export const percentualAvulsoSchema = z.object({
  indice: z.enum(["IPCA", "IGPM", "INPC", "PERCENTUAL_FIXO"]),
  percentual: z.number().refine(percentualVale, MSG_PERCENTUAL),
  valorEsperado: z.number().positive(),
}).strict();
export type PercentualAvulso = z.infer<typeof percentualAvulsoSchema>;

/** O que a tela manda para renovar */
export const renovacaoSchema = z.object({
  fimNovo: z.string().refine(chaveValida, "Informe o novo fim da vigência."),
  /** O fim que a pessoa viu (outra aba ou outra pessoa pode ter renovado antes) */
  fimEsperado: z.string().refine(chaveValida, "Atualize a tela e tente de novo."),
  /** Reajustar junto: o do aniversário que já chegou (o ano e o valor que a pessoa viu) ou o percentual que ela digitou */
  reajuste: z.union([z.object({ ano: z.number().int(), valorEsperado: z.number() }).strict(), percentualAvulsoSchema]).nullable().optional(),
}).strict();
export type EntradaRenovacao = z.infer<typeof renovacaoSchema>;

/** O fim novo vale? (depois do fim atual; no máximo 10 anos à frente) */
export function erroDoFimNovo(fimAtual: string, fimNovo: string): string | null {
  if (!chaveValida(fimNovo)) return "Informe o novo fim da vigência.";
  if (fimNovo <= fimAtual) return `O novo fim precisa ser depois de ${dataDaChave(fimAtual)}.`;
  if (fimNovo > fimMaisMeses(fimAtual, 120)) return "O novo fim pode ser de no máximo 10 anos depois do fim atual.";
  return null;
}

/** O que a tela manda quando o cliente recusa a renovação: o motivo e o fim da vigência que a pessoa viu */
export const recusaRenovacaoSchema = z.object({
  motivo: z.string().trim().min(3, "Informe o motivo da recusa.").max(500, "O motivo vai até 500 caracteres."),
  fimEsperado: z.string().refine(chaveValida, "Atualize a tela e tente de novo."),
}).strict();
export type EntradaRecusaRenovacao = z.infer<typeof recusaRenovacaoSchema>;

/** Como a recusa começa no histórico de situação: diz de qual vigência é, para a renovada depois não herdar */
export const prefixoDaRecusa = (fim: string) => `Renovação recusada pelo cliente (vigência até ${dataDaChave(fim)}): `;
export const motivoDaRecusa = (fim: string, motivo: string) => `${prefixoDaRecusa(fim)}${motivo.trim()}`;
export const ehRecusaDeRenovacao = (motivo: string | null | undefined) => !!motivo?.startsWith("Renovação recusada");

export interface RecusaRegistrada { em: string; motivo: string }
/** A recusa que vale para a vigência de agora (a mais recente): renovado o contrato, o fim muda e ela fica só no Histórico */
export function recusaDaVigencia(historico: readonly { motivo: string | null; createdAt: Date | string }[], fim: string): RecusaRegistrada | null {
  const prefixo = prefixoDaRecusa(fim);
  const quando = (h: { createdAt: Date | string }) => new Date(h.createdAt).getTime();
  const h = historico.filter((x) => x.motivo?.startsWith(prefixo)).sort((a, b) => quando(b) - quando(a))[0];
  return h ? { em: new Date(h.createdAt).toISOString(), motivo: h.motivo!.slice(prefixo.length) } : null;
}

/** O motivo gravado no histórico de status (a renovação mora lá, como a troca de vendedor) */
export const motivoDaRenovacao = (fimAnterior: string, fimNovo: string, reajusteTexto?: string | null) =>
  `Renovação: vigência de ${dataDaChave(fimAnterior)} para ${dataDaChave(fimNovo)}${reajusteTexto ? `. ${reajusteTexto}` : ""}`;

/**
 * O reajuste que vai junto da renovação: o que já pode ser aplicado (o aniversário chegou ou é no mês que vem, com o
 * percentual e o aceite que o contrato pede) vai ali, se a pessoa marcar; o resto fica para Contratos › Reajustes.
 */
export function reajusteNaRenovacao(s: SugestaoReajuste | null): { aplicavel: boolean; sugestao: SugestaoReajuste } | null {
  if (!s || !s.percentual) return null;
  return { aplicavel: s.aplicavel, sugestao: s };
}

/**
 * O índice em que a janela de renovar abre quando não há percentual combinado (IPCA, IGP-M), e o aniversário que já
 * chegou e espera o percentual. Sem isto a janela abria em "Percentual fixo", e a renovação gravava o índice errado.
 */
export function indiceNaRenovacao(c: { reajusteAtivo?: boolean | null; reajusteIndice?: string | null }, s: SugestaoReajuste | null): { indice: string | null; aniversarioPendente: string | null } {
  if (!c.reajusteAtivo) return { indice: null, aniversarioPendente: null };
  const espera = s?.situacao === "PENDENTE" && !s.percentual;
  return { indice: c.reajusteIndice ?? null, aniversarioPendente: espera ? textoCompetencia(s.aniversario) : null };
}

/**
 * D3 (decisão do Edione, 21/12: "conforme o Conta Azul"): renovar é prorrogar o fim do MESMO contrato, e a numeração das
 * parcelas segue a dele. No CA cada venda mostra "Contrato X de Y", com Y = o total de repetições do contrato; renovar
 * 24 por mais 12 faz as novas seguirem como 25 de 36. No Frivo a parcela já é derivada assim (lib/contratos/parcela):
 * o número conta do início e o total é o da vigência, então todas passam a mostrar "de 36" (nada é gravado ou renumerado).
 * Aqui, só a prévia que o diálogo de renovação mostra antes de confirmar.
 */
export const RENOVAR_MESES_MAX = 120;

/** As parcelas da vigência (null = sem fim) */
export function parcelasDaVigencia(inicio: string, fim: string | null, repeticao: Repeticao | string | null | undefined): number | null {
  const meses = mesesDaVigencia(inicio, fim);
  return meses == null ? null : Math.ceil(meses / passoCobranca(repeticao));
}

/** A numeração antes e depois da renovação: hoje 1 a 24; renovado, 1 a 36, e as novas de 25 a 36 */
export function numeracaoNaRenovacao(c: Repeticao & { inicio: string; fimAtual: string; fimNovo: string }) {
  const antes = parcelasDaVigencia(c.inicio, c.fimAtual, c);
  const depois = chaveValida(c.fimNovo) ? parcelasDaVigencia(c.inicio, c.fimNovo, c) : null;
  if (antes == null || depois == null || depois <= antes) return null;
  return { antes, depois, primeiraNova: antes + 1 };
}

/** "Hoje: parcelas 1 a 24. Renovado até 30/11/2029: 1 a 36, e as novas seguem de 25/36 a 36/36." */
export function textoNumeracaoNaRenovacao(n: { antes: number; depois: number; primeiraNova: number }, fimNovo: string): string {
  const novas = n.primeiraNova === n.depois ? `a nova é a ${n.depois}/${n.depois}` : `as novas seguem de ${n.primeiraNova}/${n.depois} a ${n.depois}/${n.depois}`;
  return `Hoje: parcelas 1 a ${n.antes}. Renovado até ${dataDaChave(fimNovo)}: 1 a ${n.depois}, e ${novas}.`;
}

/** "Por mais N meses" (como o "Renovar por mais meses" do CA): o N que leva do fim atual ao fim escolhido; null = data avulsa */
export function mesesAteOFimNovo(fimAtual: string, fimNovo: string): number | null {
  if (!chaveValida(fimAtual) || !chaveValida(fimNovo) || fimNovo <= fimAtual) return null;
  const [a, b] = [fimAtual, fimNovo].map((k) => k.split("-").map(Number));
  const n = (b[0] - a[0]) * 12 + (b[1] - a[1]);
  return n >= 1 && n <= RENOVAR_MESES_MAX && fimMaisMeses(fimAtual, n) === fimNovo ? n : null;
}
