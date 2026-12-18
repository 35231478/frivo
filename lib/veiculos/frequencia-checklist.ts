/**
 * FR 4 (decisão do Edione, 18/12): a "Frequência" do modelo de checklist de veículo vale. A empresa define de quanto em
 * quanto tempo o colaborador responde; um checklist feito vale até o fim do PERÍODO do modelo dele:
 *
 *   DIARIO     o dia (o comportamento de antes);
 *   SEMANAL    a semana, de domingo a sábado (como a semana do Calendário do Field e da nossa Agenda);
 *   QUINZENAL  a quinzena: dias 1 a 15 e dia 16 ao fim do mês;
 *   MENSAL     o mês.
 *
 * "Sem checklist" (Frota) e "Checklists pendentes" (sino) contam o veículo em uso sem checklist que valha no período;
 * o app do colaborador (checklist obrigatório) cobra nos dias marcados até o checklist do período ser feito.
 * Dias civis de Brasília, como chave "AAAA-MM-DD". Regras PURAS (servidor, app e testes usam as mesmas).
 */
import { instanteBR } from "@/lib/fuso";

export const FREQUENCIAS_CHECKLIST = ["DIARIO", "SEMANAL", "QUINZENAL", "MENSAL"] as const;
export type FrequenciaChecklist = (typeof FREQUENCIAS_CHECKLIST)[number];

export const ROTULO_FREQUENCIA: Record<FrequenciaChecklist, string> = {
  DIARIO: "Diário", SEMANAL: "Semanal", QUINZENAL: "Quinzenal", MENSAL: "Mensal",
};

/** O que cada frequência pede, numa frase (formulário do modelo e Configurações) */
export const EXPLICACAO_FREQUENCIA: Record<FrequenciaChecklist, string> = {
  DIARIO: "Um checklist por dia.",
  SEMANAL: "Um checklist por semana (domingo a sábado).",
  QUINZENAL: "Um checklist por quinzena (dias 1 a 15 e 16 ao fim do mês).",
  MENSAL: "Um checklist por mês.",
};

/** Valor desconhecido ou vazio = diário (o padrão do modelo e o comportamento de antes) */
export const frequenciaValida = (f: unknown): FrequenciaChecklist =>
  (FREQUENCIAS_CHECKLIST as readonly unknown[]).includes(f) ? (f as FrequenciaChecklist) : "DIARIO";

export const rotuloFrequencia = (f: unknown) => ROTULO_FREQUENCIA[frequenciaValida(f)];

const dois = (n: number) => String(n).padStart(2, "0");
const ultimoDiaDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate(); // mes 1–12

function somar(chave: string, n: number): string {
  const d = new Date(`${chave}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** O primeiro dia do período que contém `chave` */
export function inicioDoPeriodo(freq: FrequenciaChecklist, chave: string): string {
  const [ano, mes, dia] = chave.split("-").map(Number);
  switch (freq) {
    case "SEMANAL": {
      const dow = new Date(`${chave}T12:00:00Z`).getUTCDay(); // 0 = domingo
      return somar(chave, -dow); // volta até o domingo (prints do Field, 18/12: a semana do calendário começa no domingo)
    }
    case "QUINZENAL": return `${ano}-${dois(mes)}-${dia <= 15 ? "01" : "16"}`;
    case "MENSAL": return `${ano}-${dois(mes)}-01`;
    default: return chave;
  }
}

/** O último dia do período que contém `chave` (até quando o checklist pode ser feito) */
export function fimDoPeriodo(freq: FrequenciaChecklist, chave: string): string {
  const [ano, mes, dia] = chave.split("-").map(Number);
  switch (freq) {
    case "SEMANAL": return somar(inicioDoPeriodo("SEMANAL", chave), 6);
    case "QUINZENAL": return dia <= 15 ? `${ano}-${dois(mes)}-15` : `${ano}-${dois(mes)}-${dois(ultimoDiaDoMes(ano, mes))}`;
    case "MENSAL": return `${ano}-${dois(mes)}-${dois(ultimoDiaDoMes(ano, mes))}`;
    default: return chave;
  }
}

/** Os dois dias caem no mesmo período? */
export const mesmoPeriodo = (freq: FrequenciaChecklist, a: string, b: string) => inicioDoPeriodo(freq, a) === inicioDoPeriodo(freq, b);

/** O instante em que o período de `hoje` começa (meia-noite de Brasília do primeiro dia), para comparar com `criadoEm` */
export function instanteInicioDoPeriodo(freq: FrequenciaChecklist, hoje: string): Date {
  const [ano, mes, dia] = inicioDoPeriodo(freq, hoje).split("-").map(Number);
  return instanteBR(ano, mes - 1, dia, 0, 0);
}

/**
 * O filtro "este checklist ainda vale": feito (e não excluído) dentro do período do PRÓPRIO modelo. Um veículo sem
 * nenhum checklist assim está "Sem checklist" (mesma regra na lista da Frota e no sino).
 */
export function whereChecklistNoPeriodo(hoje: string) {
  return {
    inativadoEm: null,
    OR: FREQUENCIAS_CHECKLIST.map((f) => ({ template: { frequencia: f }, criadoEm: { gte: instanteInicioDoPeriodo(f, hoje) } })),
  };
}

/** O checklist (pela data em que foi feito e a frequência do modelo) ainda vale em `hoje`? */
export const checklistValeEm = (freq: unknown, diaDoChecklist: string, hoje: string) => mesmoPeriodo(frequenciaValida(freq), diaDoChecklist, hoje);

/** FR 4: linha do app com o prazo do checklist do período (a data vem já formatada pela tela). */
export const textoPrazoChecklist = (freq: FrequenciaChecklist, fimFormatado: string) =>
  `Checklist ${rotuloFrequencia(freq).toLowerCase()}: vale até ${fimFormatado.toLowerCase()}.`;

/** FR 4: aviso da configuração do checklist diário sobre a frequência do modelo escolhido. */
export function textoFrequenciaModelo(freq: unknown): string {
  const f = frequenciaValida(freq);
  const cobra = f !== "DIARIO" ? " Nos dias marcados, o app cobra até ele ser feito." : "";
  return `Frequência do modelo: ${rotuloFrequencia(f)}. ${EXPLICACAO_FREQUENCIA[f]}${cobra} Para mudar, edite o modelo abaixo.`;
}
