/**
 * RELATÓRIOS DO OPERACIONAL: o Exportar (PDF, planilha e CSV) de cada aba e da lista de um número, no modelo comum dos
 * relatórios (lib/relatorios/tabela). Puro: monta as seções do que a tela já leu.
 */
import type { RelatorioTabela, SecaoTabela } from "@/lib/relatorios/tabela";
import { formatarData } from "@/lib/utils";
import { CARTOES_ATIVIDADES, ROTULO_CARTAO, textoHorasMin, type AbaRelatorio, type RecorteLista } from "./abas";
import { ROTULO_SITUACAO_RELATORIO } from "./atividades";
import type { LinhaAvaliacao, ListaDoNumero, PainelAtividades, PainelAvaliacoes, PainelColaboradores, SerieGrafico } from "./servidor";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-12-20" → "20/12/2026"; "2026-12" → "dez/2026" */
export const textoPonto = (c: string) => (c.length === 7 ? `${MESES[Number(c.slice(5)) - 1]}/${c.slice(0, 4)}` : c.split("-").reverse().join("/"));

const duas = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);
/** Horas com uma casa não fecham a soma: a planilha leva duas */
const horas = (h: number | null) => (h === null ? null : Math.round(h * 100) / 100);
const VAZIO = "Nenhum dado no período.";

const secaoSerie = (titulo: string, coluna: string, s: SerieGrafico): SecaoTabela => ({
  titulo, vazio: VAZIO, larguraPrimeiraPdf: 90, colunas: [{ titulo: s.porMes ? "Mês" : "Dia", largura: 14 }, { titulo: coluna, tipo: "numero" }],
  // O dia sem avaliação não tem média: não vira linha
  linhas: s.pontos.flatMap((p) => (p.valor === null ? [] : [{ celulas: [textoPonto(p.chave), duas(p.valor)] }])),
});

export function secoesAtividades(p: PainelAtividades): SecaoTabela[] {
  const total = p.porTipo.reduce((s, t) => s + t.quantas, 0);
  return [
    {
      titulo: "Atividades por situação", colunas: [{ titulo: "Situação" }, { titulo: "Atividades", tipo: "numero" }],
      linhas: CARTOES_ATIVIDADES.map((c) => ({ celulas: [c === "pendentes" ? `${ROTULO_CARTAO[c]} (todo o período)` : ROTULO_CARTAO[c], p.cartoes[c]] })),
    },
    secaoSerie("Atividades concluídas", "Concluídas", p.concluidas),
    {
      titulo: "Por tipo de OS", vazio: VAZIO, colunas: [{ titulo: "Tipo de OS" }, { titulo: "Atividades", tipo: "numero" }, { titulo: "% do total", tipo: "percentual" }],
      linhas: total ? [
        ...p.porTipo.map((t) => ({ celulas: [t.nome, t.quantas, Math.round((t.quantas / total) * 1000) / 10] })),
        { celulas: ["Total", total, 100], estilo: "total" as const },
      ] : [],
    },
    secaoSerie("Média de avaliação", "Média", p.media),
  ];
}

const COLUNAS_AVALIACAO = [
  { titulo: "OS", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Nota", tipo: "numero" as const, largura: 8 }, { titulo: "Data", largura: 14 },
  { titulo: "Colaboradores", largura: 34 }, { titulo: "Comentário", largura: 60 },
];
const linhaAvaliacao = (l: LinhaAvaliacao) => ({ celulas: [l.numero, l.cliente, l.nota, l.confirmadoEm ? formatarData(l.confirmadoEm) : "", l.colaboradores.join(", "), l.comentario ?? ""] });

export function secoesAvaliacoes(p: PainelAvaliacoes): SecaoTabela[] {
  return [
    {
      titulo: "Avaliações por nota", colunas: [{ titulo: "Nota" }, { titulo: "Avaliações", tipo: "numero" }],
      linhas: [
        ...[5, 4, 3, 2, 1].map((n) => ({ celulas: [String(n), p.porNota[n]] })),
        { celulas: ["Total", p.total], estilo: "total" as const }, { celulas: ["Média", duas(p.media)], estilo: "total" as const },
      ],
    },
    secaoSerie("Avaliações no período", "Média", p.serie),
    { titulo: "Melhores avaliações", vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_AVALIACAO, linhas: p.melhores.map(linhaAvaliacao) },
    { titulo: "Piores avaliações", vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_AVALIACAO, linhas: p.piores.map(linhaAvaliacao) },
  ];
}

export function secoesColaboradores(p: PainelColaboradores): SecaoTabela[] {
  return [{
    titulo: "Colaboradores", vazio: VAZIO,
    colunas: [
      { titulo: "Nome" }, { titulo: "Média de avaliação", tipo: "numero" }, { titulo: "Avaliações", tipo: "numero" },
      { titulo: "Atividades concluídas", tipo: "numero" }, { titulo: "Tempo das atividades" }, { titulo: "Tempo em horas", tipo: "numero" },
    ],
    linhas: p.linhas.map((l) => ({ celulas: [l.nome, l.media, l.avaliacoes, l.atividades, textoHorasMin(l.horas), horas(l.horas)] })),
  }];
}

export function secoesLista(titulo: string, l: ListaDoNumero): SecaoTabela[] {
  if (l.tipo === "avaliacoes") return [{ titulo, vazio: VAZIO, larguraPrimeiraPdf: 80, colunas: COLUNAS_AVALIACAO, linhas: l.linhas.map(linhaAvaliacao) }];
  return [{
    titulo, vazio: VAZIO, larguraPrimeiraPdf: 80,
    colunas: [
      { titulo: "OS", largura: 16 }, { titulo: "Cliente", largura: 34 }, { titulo: "Local", largura: 26 }, { titulo: "Atividade", largura: 34 }, { titulo: "Tipo de OS", largura: 20 },
      { titulo: "Colaboradores", largura: 34 }, { titulo: "Situação", largura: 16 }, { titulo: "Data", largura: 18 }, { titulo: "Tempo", largura: 14 },
    ],
    linhas: l.linhas.map((a) => ({
      celulas: [
        a.numero, a.cliente, a.local ?? "", a.titulo, a.tipo ?? "", a.colaboradores.join(", "), ROTULO_SITUACAO_RELATORIO[a.situacao],
        a.quando ? formatarData(a.quando, a.semHora ? "dd/MM/yyyy" : "dd/MM/yyyy HH:mm") : "", a.horas === null ? "" : textoHorasMin(a.horas),
      ],
    })),
  }];
}

/** O nome da lista aberta: "Concluídas · 20/12/2026", "Avaliações · Nota 5", "Concluídas · Marcos Silva" */
export function tituloDaLista(r: RecorteLista, nomes: { colab?: string | null; tipo?: string | null }): string {
  const base = r.lista === "avaliacoes" ? "Avaliações" : r.lista === "periodo" ? "Atividades do período" : `Atividades ${ROTULO_CARTAO[r.lista].toLowerCase()}`;
  return [base, r.nota && `Nota ${r.nota}`, nomes.tipo, nomes.colab, r.em && textoPonto(r.em)].filter(Boolean).join(" · ");
}

export const TITULO_ABA: Record<AbaRelatorio, string> = { atividades: "Relatório de atividades", avaliacoes: "Relatório de avaliações", colaboradores: "Relatório de colaboradores" };

export function relatorioTabela(aba: AbaRelatorio, titulo: string | null, secoes: SecaoTabela[], filtros: string[], dia: string): RelatorioTabela {
  return { titulo: titulo ?? TITULO_ABA[aba], filtros, secoes, arquivo: `relatorio-${aba}${titulo ? "-lista" : ""}-${dia}` };
}
