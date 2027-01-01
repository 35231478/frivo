import { planoDaCopia } from "@/lib/orcamentos/entrada";
import { lerPlano } from "@/lib/orcamentos/venda";

/**
 * Clonar orçamento (Frente F, item 1): um orçamento NOVO com o conteúdo de outro, para o mesmo cliente ou para outro
 * cliente ou local. Regra pura: o servidor carrega o original (lib/orcamentos/inicial-server) e a página
 * /orcamentos/novo?copiarDe=… abre o construtor com o resultado, editável, como qualquer orçamento novo.
 *
 * O que vem do original: nome, descrição, observação, condições (prazo, pagamento, garantias, não incluso, normas),
 * descontos, cliente, local e contato, as linhas de serviço (com os materiais e os metros) e de produto, e os campos da
 * proposta. O que NÃO vem: código, situação, OS vinculadas, validade (a do padrão, contada de hoje), ISS (a regra de
 * hoje, pela cidade do local), ART (é do cliente e da obra do original) e a regra de cobrança dos materiais (a da
 * empresa hoje). Os preços das linhas são os do original; o item que está na tabela do cliente escolhido segue a tabela,
 * como um item novo. Nada no original muda: a cópia só é gravada quando a pessoa clica Criar orçamento.
 */
type Linha = { id?: string; materiais?: ({ id?: string } & Record<string, unknown>)[] } & Record<string, unknown>;

export interface OrcamentoParaCopiar {
  id?: string;
  codigo?: string;
  nome: string;
  clienteId: string;
  validadeEm?: Date | string | null;
  dataVenda?: string | null;
  dataOrcamento?: string | null;
  parcelasPlano?: unknown;
  outrasDespesas?: number;
  issAliquota: number;
  cobrancaMateriais?: string | null;
  servicos: Linha[];
  produtos: Linha[];
  ordensServicoIds: string[];
  osPreCarregadas?: unknown[];
  proposta?: { artId?: string | null; artNumero?: string | null; responsavelTecnicoId?: string | null } & Record<string, unknown>;
}

export function copiaDoOrcamento<T extends OrcamentoParaCopiar>(
  original: T,
  { cobrancaMateriais, responsaveisTecnicos, responsavelPadrao, hoje }: {
    /** A regra de cobrança dos materiais da empresa hoje (Configurações › Orçamentos) */
    cobrancaMateriais?: string | null;
    /** Os responsáveis técnicos que a empresa tem hoje: o do original só fica se ainda estiver entre eles */
    responsaveisTecnicos: string[];
    responsavelPadrao?: string | null;
    /** O dia de hoje (AAAA-MM-DD), a data da venda na cópia */
    hoje?: string;
  },
) {
  const { id: _id, codigo: _codigo, validadeEm: _validade, osPreCarregadas: _os, proposta, servicos, produtos, ordensServicoIds: _ordens, ...resto } = original;
  // A linha volta com o mesmo formato, só com o id vazio (linha nova) e os materiais sem id
  const semId = <L extends Linha>(l: L): L => {
    const { id: _l, materiais, ...linha } = l;
    return { ...linha, id: "", ...(materiais ? { materiais: materiais.map(({ id: _m, ...m }) => m) } : {}) } as unknown as L;
  };
  const rt = proposta?.responsavelTecnicoId;
  return {
    ...resto,
    servicos: servicos.map(semId) as T["servicos"],
    produtos: produtos.map(semId) as T["produtos"],
    ordensServicoIds: [] as string[],
    validadeEm: null,
    // Nova venda: a cópia de uma venda é venda, com a data de hoje; os vencimentos são refeitos a partir dela
    dataVenda: original.dataVenda ? hoje ?? original.dataVenda : null,
    dataOrcamento: hoje ?? null,
    // Com entrada, o plano vem junto, com as datas contadas de hoje; sem ela, os vencimentos são refeitos
    parcelasPlano: planoDaCopia(lerPlano(original.parcelasPlano), original.dataVenda ?? original.dataOrcamento, hoje),
    // As despesas não são copiadas (o frete sim)
    outrasDespesas: 0,
    cobrancaMateriais: cobrancaMateriais ?? null,
    proposta: proposta
      ? { ...proposta, artId: null, artNumero: null, responsavelTecnicoId: rt && responsaveisTecnicos.includes(rt) ? rt : responsavelPadrao ?? null }
      : undefined,
  };
}
