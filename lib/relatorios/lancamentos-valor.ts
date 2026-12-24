/**
 * OS LANÇAMENTOS QUE FORMAM UM VALOR de relatório (DRE, Visão de caixa e Fluxo de caixa): clicar no valor abre esta
 * lista, e a soma dela é o próprio valor. Regras PURAS: a lista, os textos e o Exportar.
 *  - A conta com rateio entra só com a parte que forma o valor, com o valor inteiro ao lado.
 *  - Quem não tem a permissão Folha vê a folha somada, sem nome (lib/financeiro/sigilo-folha › juntarFolhaDosCentros).
 */
import { compararTexto } from "@/lib/ordem-texto";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";
import { dataBr } from "@/lib/financeiro/relacao-contas";

export interface LancamentoDoValor {
  chave: string;
  /** AAAA-MM-DD */
  dia: string;
  descricao: string;
  nome: string;
  numero: string;
  categoria: string;
  centro: string;
  /** A conta de onde veio (null = não abre) */
  href: string | null;
  /** Com o sinal: a saída, negativa */
  valor: number;
  /** O valor inteiro da conta, quando `valor` é só uma parte (rateio) */
  valorConta: number | null;
}

export interface LancamentosDoValor {
  /** A linha do relatório ("04.2 Despesas com imóvel") */
  titulo: string;
  /** A coluna ("jan/2026", "Total 2026") */
  periodo: string;
  filtros: string[];
  total: number;
  linhas: LancamentoDoValor[];
  /** As listas com os mesmos lançamentos (Extrato, Contas a receber, Contas a pagar) */
  links: { rotulo: string; href: string }[];
}

const cent = (n: number) => Math.round(Number(n) * 100);

export function montarLancamentosDoValor(movimentos: readonly (MovimentoComOrigem & { categoria?: string | null })[], o: {
  categorias: readonly { id: string; nome: string }[];
  centros: readonly { id: string; nome: string }[];
}): { linhas: LancamentoDoValor[]; total: number } {
  const categoria = new Map(o.categorias.map((c) => [c.id, c.nome]));
  const centro = new Map(o.centros.map((c) => [c.id, c.nome]));
  const linhas: LancamentoDoValor[] = [];
  let total = 0;
  movimentos.forEach((m, i) => {
    const valor = cent(m.valor) * (m.tipo === "ENTRADA" ? 1 : -1);
    if (!valor) return;
    total += valor;
    const c = m.origem;
    linhas.push({
      chave: `${c?.lista ?? "x"}-${c?.contaId ?? ""}-${i}`, dia: m.dia, descricao: c?.descricao || "(Sem descrição)", nome: c?.nome ?? "", numero: c?.numero ?? "",
      categoria: (m.categoriaId && categoria.get(m.categoriaId)) || m.categoria || "Sem categoria", centro: (m.centroCustoId && centro.get(m.centroCustoId)) || "",
      href: c?.href || null, valor: valor / 100,
      valorConta: c && cent(c.valorConta) !== Math.abs(valor) ? (cent(c.valorConta) * Math.sign(valor)) / 100 : null,
    });
  });
  linhas.sort((a, b) => a.dia.localeCompare(b.dia) || compararTexto(a.descricao, b.descricao) || b.valor - a.valor);
  return { linhas, total: total / 100 };
}

/** O Exportar da lista */
export function tabelaDoValor(l: LancamentosDoValor, relatorio: string, arquivo: string): RelatorioTabela {
  return {
    titulo: `${relatorio}: ${l.titulo}`, filtros: [`Período: ${l.periodo}`, ...l.filtros], arquivo,
    secoes: [{
      titulo: "Lançamentos", vazio: "Nenhum lançamento.", larguraPrimeiraPdf: 60,
      colunas: [
        { titulo: "Data", largura: 12 }, { titulo: "Descrição", largura: 40 }, { titulo: "Cliente ou fornecedor", largura: 32 },
        { titulo: "Categoria", largura: 28 }, { titulo: "Centro de custo", largura: 22 }, { titulo: "Valor", tipo: "valor" },
      ],
      linhas: [
        ...l.linhas.map((x) => ({ celulas: [dataBr(x.dia), x.descricao, x.nome, x.categoria, x.centro, x.valor] })),
        ...(l.linhas.length ? [{ celulas: ["Total", "", "", "", "", l.total], estilo: "total" as const }] : []),
      ],
    }],
  };
}
