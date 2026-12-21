/**
 * Frivo IA, Fase 1 — as PERGUNTAS PRONTAS da página do Frivo IA (item 2): 3 ou 4 perguntas escolhidas pelos dados do
 * dia. Cada candidata roda a PRÓPRIA ferramenta que a IA vai usar para responder (com o contexto de quem abriu a
 * página): só aparece se a pessoa pode usar a ferramenta e se há o que responder hoje, e o número ao lado da pergunta
 * é o mesmo que a resposta e a tela vão mostrar. Nada é fixo por empresa.
 */
import { executarFerramenta, ferramentasDisponiveis, type ContextoIA } from "@/lib/ia/ferramentas";
import { formatarMoeda } from "@/lib/utils";

export interface PerguntaPronta {
  pergunta: string;
  /** O número de hoje, em poucas palavras ("2 contas · R$ 8.130,00"); vazio na pergunta de reserva */
  detalhe: string;
  ferramenta: string;
}

/** No máximo 4 na página (pedido do Edione: "3 ou 4 perguntas prontas") */
export const MAX_PERGUNTAS = 4;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const comTotal = (n: number, um: string, varios: string, total: unknown) =>
  typeof total === "number" ? `${plural(n, um, varios)} · ${formatarMoeda(total)}` : plural(n, um, varios);

interface Candidata {
  pergunta: string;
  ferramenta: string;
  entrada: Record<string, unknown>;
  /** O número de hoje a partir do resultado da ferramenta; null = nada a responder hoje (a pergunta não aparece) */
  detalhe: (d: any) => string | null;
}

/** Em ordem de prioridade: o que pede ação primeiro (dinheiro parado, atraso), depois a semana. */
export const CANDIDATAS: Candidata[] = [
  {
    pergunta: "Quem está com conta vencida?", ferramenta: "contas_receber", entrada: { situacao: "vencidas", periodo: "todos" },
    detalhe: (d) => (d.quantidade > 0 ? comTotal(d.quantidade, "conta", "contas", d.total) : null),
  },
  {
    pergunta: "O que vence hoje para pagar?", ferramenta: "contas_pagar", entrada: { situacao: "vence_hoje", periodo: "hoje" },
    detalhe: (d) => (d.quantidade > 0 ? comTotal(d.quantidade, "conta", "contas", d.total) : null),
  },
  {
    pergunta: "Quais contas a pagar estão vencidas?", ferramenta: "contas_pagar", entrada: { situacao: "vencidas", periodo: "todos" },
    detalhe: (d) => (d.quantidade > 0 ? comTotal(d.quantidade, "conta", "contas", d.total) : null),
  },
  {
    pergunta: "Quais OS estão atrasadas?", ferramenta: "listar_os", entrada: { apenasAtrasadas: true, limite: 1 },
    detalhe: (d) => (d.total > 0 ? plural(d.total, "OS", "OS") : null),
  },
  {
    pergunta: "Como está a agenda da semana por técnico?", ferramenta: "agenda_semana", entrada: { semana: "atual" },
    detalhe: (d) => (d.quantidade > 0 ? plural(d.quantidade, "atividade", "atividades") : null),
  },
  {
    pergunta: "Quais PMOC estão pendentes?", ferramenta: "pendencias_pmoc", entrada: {},
    detalhe: (d) => (d.quantidade > 0 ? plural(d.quantidade, "pendência", "pendências") : null),
  },
];

/** Se o dia não tiver nada das candidatas: o resumo de hoje (quando a pessoa pode pedir), para a página não abrir vazia */
const RESERVA = { pergunta: "Resumo de hoje", ferramenta: "resumo_periodo" };

export async function perguntasProntas(ctx: ContextoIA): Promise<PerguntaPronta[]> {
  const liberadas = new Set(ferramentasDisponiveis(ctx).map((f) => f.nome));
  const rodar = CANDIDATAS.filter((c) => liberadas.has(c.ferramenta));
  const resultados = await Promise.all(rodar.map(async (c) => {
    try {
      const r = await executarFerramenta(c.ferramenta, c.entrada, ctx);
      const detalhe = r.ok ? c.detalhe(r.dados) : null;
      return detalhe ? { pergunta: c.pergunta, detalhe, ferramenta: c.ferramenta } : null;
    } catch {
      // uma consulta que falha não derruba a página: a pergunta só não aparece
      return null;
    }
  }));
  // "O que vence hoje para pagar?" e "vencidas" são do mesmo assunto: primeiro uma por ferramenta, a segunda só se
  // sobrar lugar (a ordem de prioridade se mantém)
  const comDados = resultados.filter((p): p is PerguntaPronta => !!p);
  const vistas = new Set<string>();
  const primeiras = comDados.filter((p) => !vistas.has(p.ferramenta) && vistas.add(p.ferramenta));
  const entram = new Set([...primeiras, ...comDados.filter((p) => !primeiras.includes(p))].slice(0, MAX_PERGUNTAS));
  const escolhidas = comDados.filter((p) => entram.has(p));
  if (escolhidas.length === 0 && liberadas.has(RESERVA.ferramenta)) return [{ ...RESERVA, detalhe: "" }];
  return escolhidas;
}
