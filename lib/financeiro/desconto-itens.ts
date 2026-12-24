/**
 * O desconto de cada item da venda, para os relatórios que abrem a venda por item (Vendas por item, relatórios prontos e
 * personalizados, Margem). O sistema guarda o desconto por grupo (serviços ou produtos do orçamento) e por origem (o
 * contrato, dentro da fatura com mais coisas): ele sai só dos itens a que pertence. O desconto geral, digitado na fatura
 * inteira, continua na proporção de todos. Regras puras; o banco fica em desconto-itens-server.ts.
 */
import { calcularOrcamento, valorDesconto, repartir, versaoCliente, type EntradaCalculo } from "@/lib/orcamentos/calculo";
import { mensalidadesDaFatura, type ContratoDaFatura } from "@/lib/contratos/itens";

const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: unknown) => Number(v) || 0;
const soma = (xs: readonly number[]) => r2(xs.reduce((s, x) => s + x, 0));

/** `desconto`: a parte do item no desconto; `liquido`: o que o cliente paga por ele (com o ISS dos serviços dentro) */
export interface PrecoDoItem { desconto: number; liquido: number }

/** Os itens do orçamento: o desconto dos serviços só nos serviços, o dos produtos só nos produtos, e o ISS nos serviços */
export function precosDoOrcamento(o: {
  servicos: readonly number[]; produtos: readonly number[];
  descontoServicos?: unknown; tipoDescontoServicos?: "VALOR" | "PERCENTUAL"; descontoProdutos?: unknown; tipoDescontoProdutos?: "VALOR" | "PERCENTUAL"; issAliquota?: unknown;
}): { servicos: PrecoDoItem[]; produtos: PrecoDoItem[] } {
  const grupo = (valores: readonly number[], desconto: unknown, tipo: "VALOR" | "PERCENTUAL" | undefined, iss: number): PrecoDoItem[] => {
    const bruto = soma(valores), d = valorDesconto(bruto, desconto, tipo ?? "VALOR");
    const base = r2(bruto - d);
    const descontos = repartir(d, [...valores]), liquidos = repartir(r2(base + r2((base * iss) / 100)), [...valores]);
    return valores.map((_, i) => ({ desconto: descontos[i], liquido: liquidos[i] }));
  };
  return {
    servicos: grupo(o.servicos, o.descontoServicos, o.tipoDescontoServicos, Math.min(100, Math.max(0, num(o.issAliquota)))),
    produtos: grupo(o.produtos, o.descontoProdutos, o.tipoDescontoProdutos, 0),
  };
}

export interface LinhaDaFatura {
  descricao: string; quantidade: number; valorTotal: number; tipo: string;
  orcamentoId: string | null; ordemServicoId: string | null; osItemId: string | null;
}

/**
 * As linhas da fatura com desconto: o do contrato sai só das mensalidades dele, e o do orçamento (fatura de antes de
 * 23/12, com o desconto fora das linhas) só do grupo dele. O que sobra é o desconto da fatura, na proporção do líquido de
 * todas. Quando os das origens passam do gravado (o desconto foi mudado à mão), vale só a proporção: a mesma regra da
 * divisão das contas (lib/financeiro-server.ts, repartirPorContrato).
 */
export function precosDaFatura(f: {
  desconto: number; linhas: readonly LinhaDaFatura[]; contratos: readonly ContratoDaFatura[]; ligados: readonly string[];
  orcamentos: ReadonlyMap<string, EntradaCalculo>; ano: number | null; mes: number | null;
}): PrecoDoItem[] {
  const brutos = f.linhas.map((l) => r2(l.valorTotal));
  const total = r2(Math.min(Math.max(0, f.desconto), soma(brutos)));
  const descontos = brutos.map(() => 0);
  if (total > 0) {
    const grupos = [...doContrato(f), ...doOrcamento(f)].filter((g) => g.desconto > 0);
    const dasOrigens = soma(grupos.map((g) => g.desconto));
    // Um centavo por origem de folga: o desconto em % arredonda no contrato e de novo na fatura
    if (Math.round((dasOrigens - total) * 100) <= grupos.length) {
      let resta = total;
      for (const g of grupos) {
        const partes = repartir(Math.min(g.desconto, resta), g.posicoes.map((k) => brutos[k]));
        g.posicoes.forEach((k, i) => { descontos[k] = r2(descontos[k] + partes[i]); });
        resta = r2(resta - soma(partes));
      }
      if (resta > 0) repartir(resta, brutos.map((b, k) => r2(b - descontos[k]))).forEach((p, k) => { descontos[k] = r2(descontos[k] + p); });
    } else repartir(total, brutos).forEach((p, k) => { descontos[k] = p; });
  }
  return brutos.map((b, k) => ({ desconto: descontos[k], liquido: r2(b - descontos[k]) }));
}

type Grupo = { posicoes: number[]; desconto: number };
type Fatura = Parameters<typeof precosDaFatura>[0];

function doContrato(f: Fatura): Grupo[] {
  if (!f.ano || !f.mes || !f.contratos.length) return [];
  // A linha de mensalidade: a que não veio de OS, orçamento nem material
  const mensais = f.linhas.flatMap((l, k) => (l.ordemServicoId || l.orcamentoId || l.osItemId ? [] : [k]));
  const { contratoDa, desconto } = mensalidadesDaFatura(mensais.map((k) => f.linhas[k]), f.contratos, f.ligados, f.ano, f.mes);
  return [...desconto].map(([id, d]) => ({ posicoes: mensais.filter((_, i) => contratoDa[i] === id), desconto: d }));
}

function doOrcamento(f: Fatura): Grupo[] {
  return [...f.orcamentos].flatMap(([id, o]): Grupo[] => {
    const dele = f.linhas.flatMap((l, k) => (l.orcamentoId === id ? [k] : []));
    // Aquelas linhas foram cobradas com o imposto na mesma proporção no preço e no desconto
    const t = calcularOrcamento(o);
    const v = versaoCliente(o, { pavimentos: [], geral: { valor: t.descontoServicos, tipo: "PERCENTUAL", percentual: t.subtotalServicos > 0 ? (t.descontoServicos / t.subtotalServicos) * 100 : 0 } });
    const cobrado = soma(dele.map((k) => f.linhas[k].valorTotal));
    // O preço da linha já é o aprovado: o desconto está dentro dela
    if (!dele.length || cobrado <= v.totalGeral + 0.01) return [];
    const grupo = (tipo: string, subtotal: number, desconto: number): Grupo => {
      const posicoes = dele.filter((k) => f.linhas[k].tipo === tipo && !f.linhas[k].descricao.startsWith("Despesa — "));
      return { posicoes, desconto: subtotal > 0 ? r2((desconto * Math.min(subtotal, soma(posicoes.map((k) => f.linhas[k].valorTotal)))) / subtotal) : 0 };
    };
    return [grupo("SERVICO", v.subtotalServicos, v.descontoServicos), grupo("PRODUTO", v.subtotalProdutos, v.descontoProdutos)];
  });
}
