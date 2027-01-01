/**
 * Frivo IA, Fase 6: SUA SEMANA, a parte pura (sem banco): os cartões, as regras que escolhem o que entra e qual ação
 * fica preparada. O servidor (lib/ia/semana-server) consulta e chama daqui; a tela e os testes leem os mesmos tipos.
 *
 * Cada cartão traz o NÚMERO REAL (a mesma consulta da tela que o link abre), a LISTA clicável e, quando o nível de
 * autonomia da empresa deixa (2 ou 3) e o perfil pode gravar, a AÇÃO PREPARADA: um cartão de proposta assinado, que só
 * grava com o Confirmar (o mesmo da Fase 5). Nada aqui chama o modelo: consulta e regra.
 */
import type { ItemListaIA, Unidade } from "@/lib/ia/lista";
import type { PropostaIA } from "@/lib/ia/proposta";
import type { NivelAutonomia, TipoAutonomia } from "@/lib/ia/autonomia";

export const IDS_CARTAO = ["pmoc", "contratos", "devendo", "faturamento", "agenda", "repetido"] as const;
export type IdCartao = (typeof IDS_CARTAO)[number];

export interface DefCartao {
  titulo: string;
  unidade: Unidade;
  /** O tipo de autonomia da ação do cartão: no nível 0, o cartão some */
  autonomia: TipoAutonomia;
  /** O que aparece quando o número é zero */
  vazio: string;
}

export const CARTOES: Record<IdCartao, DefCartao> = {
  pmoc: { titulo: "OS do PMOC a gerar", unidade: ["OS", "OS"], autonomia: "gerar_os_pmoc", vazio: "Os cronogramas estão em dia." },
  contratos: { titulo: "Contratos vencendo", unidade: ["contrato", "contratos"], autonomia: "renovar_contrato", vazio: "Nenhum contrato vencendo." },
  devendo: { titulo: "Quem está devendo", unidade: ["cliente", "clientes"], autonomia: "lembrete_cobranca", vazio: "Nenhuma conta vencida." },
  faturamento: { titulo: "Faturamento do mês para revisar", unidade: ["cliente", "clientes"], autonomia: "faturar_mes", vazio: "Nada a faturar nesta competência." },
  agenda: { titulo: "Técnicos com agenda vazia", unidade: ["técnico", "técnicos"], autonomia: "agendar_visita", vazio: "Todos têm visita nos dias úteis." },
  repetido: { titulo: "Equipamento com problema repetido", unidade: ["equipamento", "equipamentos"], autonomia: "abrir_os", vazio: "Nenhum problema repetido em 90 dias." },
};

export interface CartaoSemana {
  id: IdCartao;
  titulo: string;
  numero: number;
  unidade: Unidade;
  /** A tela com a lista inteira */
  href: string;
  itens: ItemListaIA[];
  restantes: number;
  /** Soma em reais (só para quem vê valores) */
  total?: number;
  /** Uma linha sob o número ("Competência dezembro de 2026", "Próximos 7 dias") */
  legenda?: string;
  nivel: NivelAutonomia;
  /** A ação preparada (nível 2 ou 3 e o perfil pode gravar) */
  acao: PropostaIA | null;
  /** Por que não há ação (nível 1, sem permissão, nada a preparar) */
  semAcao?: string | null;
  /** Nível 3: o que a rotina fez sozinha nos últimos 7 dias */
  feito?: string | null;
  /** A consulta deste cartão falhou: o resto aparece mesmo assim */
  erro?: boolean;
}

export const MAX_ITENS_CARTAO = 5;
export const JANELA_REPETIDO_DIAS = 90;
export const MIN_VISITAS_REPETIDO = 2;
export const DIAS_AGENDA = 7;

export const SEM_ACAO = {
  nivel1: "A empresa deixou só para mostrar.",
  semPermissao: "Este perfil não grava esta ação.",
} as const;

/* ───────── agenda vazia ───────── */

const NOMES_DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Os dias úteis (seg a sex) da janela, a partir de hoje, como "AAAA-MM-DD" */
export function diasUteis(hoje: string, dias = DIAS_AGENDA): string[] {
  const [a, m, d] = hoje.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; i < dias; i++) {
    const x = new Date(Date.UTC(a, m - 1, d + i));
    const s = x.getUTCDay();
    if (s !== 0 && s !== 6) out.push(x.toISOString().slice(0, 10));
  }
  return out;
}

/** "seg 28/12" */
export function rotuloDia(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  return `${NOMES_DIA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

export interface TecnicoLivre { id: string; nome: string; livres: string[] }

/** Os técnicos com dia útil sem visita na janela: quem tem mais dias livres primeiro, depois o nome */
export function tecnicosLivres(tecnicos: { id: string; nome: string }[], ocupados: Map<string, Set<string>>, uteis: string[]): TecnicoLivre[] {
  return tecnicos
    .map((t) => ({ ...t, livres: uteis.filter((dia) => !ocupados.get(t.id)?.has(dia)) }))
    .filter((t) => t.livres.length > 0)
    .sort((a, b) => b.livres.length - a.livres.length || a.nome.localeCompare(b.nome, "pt-BR"));
}

export const detalheLivre = (t: TecnicoLivre, uteis: number) =>
  t.livres.length === uteis ? "Sem nenhuma visita na semana" : `Sem visita: ${t.livres.slice(0, 4).map(rotuloDia).join(", ")}${t.livres.length > 4 ? "…" : ""}`;

/* ───────── problema repetido ───────── */

export interface RespostaAtencao { equipamentoId: string; atividadeId: string; textoItem: string; em: Date }
export interface EquipamentoRepetido { equipamentoId: string; visitas: number; itens: string[]; ultima: Date; ultimaAtividadeId: string }

/** Equipamentos com Atenção no checklist em pelo menos `min` visitas diferentes: mais visitas primeiro, depois a mais recente */
export function equipamentosRepetidos(respostas: RespostaAtencao[], min = MIN_VISITAS_REPETIDO): EquipamentoRepetido[] {
  const por = new Map<string, { atividades: Set<string>; itens: Map<string, number>; ultima: Date; ultimaAtividadeId: string }>();
  for (const r of respostas) {
    const e = por.get(r.equipamentoId) ?? { atividades: new Set<string>(), itens: new Map<string, number>(), ultima: r.em, ultimaAtividadeId: r.atividadeId };
    e.atividades.add(r.atividadeId);
    const item = cabecaDoItem(r.textoItem);
    e.itens.set(item, (e.itens.get(item) ?? 0) + 1);
    if (r.em >= e.ultima) { e.ultima = r.em; e.ultimaAtividadeId = r.atividadeId; }
    por.set(r.equipamentoId, e);
  }
  return [...por.entries()]
    .filter(([, e]) => e.atividades.size >= min)
    .map(([equipamentoId, e]) => ({
      equipamentoId, visitas: e.atividades.size, ultima: e.ultima, ultimaAtividadeId: e.ultimaAtividadeId,
      itens: [...e.itens.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([i]) => i),
    }))
    .sort((a, b) => b.visitas - a.visitas || b.ultima.getTime() - a.ultima.getTime());
}

/** "Dreno e bandeja: limpeza e…" → "Dreno e bandeja" */
export const cabecaDoItem = (t: string) => t.split(/[:(]/)[0].trim() || t.trim();

/* ───────── faturamento ───────── */

export interface LinhaFaturar { chave: string; valor: number; bloqueio: string | null; dentroDe?: string; conferir?: boolean }

/** O que pode ir para a fatura de cada cliente: sem bloqueio, sem nada a conferir no sistema anterior e, a OS de contrato consolidado, com o contrato junto */
export function selecaoProntaDoCliente(linhas: LinhaFaturar[]): { chaves: string[]; valor: number } {
  const livres = new Set(linhas.filter((l) => !l.bloqueio && !l.conferir).map((l) => l.chave));
  const prontas = linhas.filter((l) => livres.has(l.chave) && (!l.dentroDe || livres.has(l.dentroDe)));
  return { chaves: prontas.map((l) => l.chave), valor: Math.round(prontas.reduce((s, l) => s + l.valor, 0) * 100) / 100 };
}

/* ───────── o registro ───────── */

/** A linha que vai para ia_uso: os números de cada cartão ("PMOC 3 · contratos 2 · …") */
export function textoRegistro(cartoes: Pick<CartaoSemana, "id" | "numero" | "erro">[]): string {
  const curto: Record<IdCartao, string> = { pmoc: "PMOC", contratos: "contratos", devendo: "devendo", faturamento: "faturar", agenda: "agenda vazia", repetido: "repetido" };
  return `Sua semana: ${cartoes.map((c) => `${curto[c.id]} ${c.erro ? "erro" : c.numero}`).join(" · ") || "nenhum cartão"}`;
}

export const plural = (n: number, [um, varios]: Unidade) => `${n} ${n === 1 ? um : varios}`;
