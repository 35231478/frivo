import { z } from "zod";
import { centavos as r2 } from "./calculo";

/**
 * Lançamentos do mês — as regras puras (tela e servidor). Anotação do dono, 30/11.
 *
 * Hora extra, bônus e desconto de UM colaborador numa competência ("AAAA-MM"), lançados rápido na tela do Custo de
 * pessoal. Entram no custo do mês pelo mesmo cálculo de sempre (lib/folha/calculo › calcularCusto, intocado):
 *  - **hora extra e bônus** somam às horas extras do mês → entram na remuneração e PAGAM encargo (como a HE do cadastro);
 *  - **desconto** soma aos descontos do mês → reduz o custo total (como o desconto do cadastro).
 * A foto do "Fechar mês" grava o custo já com eles, e o detalhe dela guarda quanto veio dos lançamentos.
 *
 * Editar e excluir: só na competência ABERTA (sem a foto do mês). "Excluir" marca quem e quando — a linha fica.
 */

export const TIPOS_LANCAMENTO = ["HORA_EXTRA", "BONUS", "DESCONTO"] as const;
export type TipoLancamento = (typeof TIPOS_LANCAMENTO)[number];
export const TIPO_LANCAMENTO_LABEL: Record<TipoLancamento, string> = { HORA_EXTRA: "Hora extra", BONUS: "Bônus", DESCONTO: "Desconto" };

/** O adicional de hora extra que a tela SUGERE sobre o valor da hora normal (o mínimo da CLT); a pessoa pode trocar */
export const ADICIONAL_HE_SUGERIDO = 0.5;

/** O valor da hora normal do colaborador: (base + adicional) ÷ horas do mês, como o custo-hora usa as mesmas horas */
export function valorHoraNormal(c: { base: number; adicional: number; horasMes: number }) {
  return c.horasMes > 0 ? r2((c.base + c.adicional) / c.horasMes) : 0;
}
/** A sugestão do valor da hora extra: a hora normal + 50% */
export const valorHoraExtraSugerido = (c: { base: number; adicional: number; horasMes: number }) => r2(valorHoraNormal(c) * (1 + ADICIONAL_HE_SUGERIDO));

/** O último dia da competência, "AAAA-MM-DD" (a data do lançamento não passa dele) */
export function fimDaCompetencia(competencia: string) {
  const [a, m] = competencia.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${competencia}-${String(dia).padStart(2, "0")}`;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dinheiro = (rotulo: string) => z.coerce.number({ invalid_type_error: `${rotulo} inválido` }).finite(`${rotulo} inválido`);

/**
 * O que a tela manda. Dois jeitos de informar o valor, um só gravado:
 *  - `valor` direto; ou
 *  - `horas` × `valorHora` (o valor é a conta, com centavos).
 */
export const lancamentoSchema = z.object({
  tipo: z.enum(TIPOS_LANCAMENTO, { errorMap: () => ({ message: "Escolha o tipo: hora extra, bônus ou desconto" }) }),
  data: z.string().regex(DATA, "Data inválida. Confira o dia, o mês e o ano."),
  porHoras: z.boolean().default(false),
  valor: dinheiro("Valor").optional().nullable(),
  horas: dinheiro("Horas").optional().nullable(),
  valorHora: dinheiro("Valor da hora").optional().nullable(),
  observacao: z.string().trim().max(500, "Observação com até 500 caracteres").optional().nullable(),
}).strict().superRefine((d, ctx) => {
  if (d.porHoras) {
    if (!(d.horas && d.horas > 0)) ctx.addIssue({ code: "custom", path: ["horas"], message: "Informe as horas" });
    else if (d.horas > 744) ctx.addIssue({ code: "custom", path: ["horas"], message: "Horas demais para um mês" });
    if (!(d.valorHora && d.valorHora > 0)) ctx.addIssue({ code: "custom", path: ["valorHora"], message: "Informe o valor da hora" });
  } else if (!(d.valor && d.valor > 0)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "Informe o valor" });
  }
  const total = valorDoLancamento(d);
  if (total > 10_000_000) ctx.addIssue({ code: "custom", path: [d.porHoras ? "horas" : "valor"], message: "Valor alto demais" });
});
export type LancamentoEntrada = z.infer<typeof lancamentoSchema>;

/** O valor gravado: horas × valor da hora (com centavos) ou o valor digitado */
export function valorDoLancamento(d: { porHoras?: boolean; valor?: number | null; horas?: number | null; valorHora?: number | null }) {
  return d.porHoras ? r2((d.horas ?? 0) * (d.valorHora ?? 0)) : r2(d.valor ?? 0);
}

/** A data do lançamento cabe na competência: não passa do último dia dela (a HE do fim do mês anterior pode entrar) */
export function erroDaData(data: string, competencia: string): string | null {
  return data > fimDaCompetencia(competencia) ? "A data não pode passar do fim do mês da folha" : null;
}

/** Soma por tipo (só os não excluídos) — o que entra no cálculo do mês */
export interface SomaLancamentos { horasExtras: number; bonus: number; descontos: number; quantidade: number }
export const SOMA_VAZIA: SomaLancamentos = { horasExtras: 0, bonus: 0, descontos: 0, quantidade: 0 };

export function somarLancamentos(ls: { tipo: string; valor: number; excluidoEm?: Date | string | null }[]): SomaLancamentos {
  const s = { ...SOMA_VAZIA };
  for (const l of ls) {
    if (l.excluidoEm) continue;
    if (l.tipo === "HORA_EXTRA") s.horasExtras = r2(s.horasExtras + l.valor);
    else if (l.tipo === "BONUS") s.bonus = r2(s.bonus + l.valor);
    else if (l.tipo === "DESCONTO") s.descontos = r2(s.descontos + l.valor);
    else continue;
    s.quantidade++;
  }
  return s;
}

/** O efeito no mês: + hora extra + bônus − desconto (o que a coluna "Lançamentos" mostra) */
export const saldoDosLancamentos = (s: SomaLancamentos) => r2(s.horasExtras + s.bonus - s.descontos);

/**
 * Os dados do cadastro com os lançamentos do mês somados — o encaixe no cálculo de sempre (sem mudar calcularCusto):
 * HE e bônus nas horas extras do mês; desconto nos descontos do mês.
 */
export function comLancamentos<T extends { horasExtrasValor?: number | null; descontos?: number | null }>(dados: T, s: SomaLancamentos): T {
  if (!s.quantidade) return dados;
  return {
    ...dados,
    horasExtrasValor: r2((dados.horasExtrasValor ?? 0) + s.horasExtras + s.bonus),
    descontos: r2((dados.descontos ?? 0) + s.descontos),
  };
}
