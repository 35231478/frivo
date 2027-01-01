import { contaDoDesconto, passaDoPercentual, pctBR, type LinhaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { valorDaLinha, type CobrancaMateriais } from "@/lib/orcamentos/materiais";
import type { CatalogoItem, ItemTabela, TabelaPrecoCliente } from "@/components/orcamento/itens-tabela";
import { formatarMoeda } from "@/lib/utils";

/** A mesma conta do servidor, com o que está na tela: o preço da tabela do cliente ou, sem ela, o do cadastro */
export function contaDaTela(p: {
  servicos: ItemTabela[]; produtos: ItemTabela[]; pecas: ItemTabela[]; desconto: number; regra: CobrancaMateriais;
  tabela?: TabelaPrecoCliente | null; catalogoServicos: CatalogoItem[]; catalogoProdutos: CatalogoItem[];
  /** O valor da cobrança da proposta recorrente: o que ficou abaixo do total dos itens é desconto */
  combinado?: unknown;
}) {
  const cadastro = new Map([...p.catalogoServicos, ...p.catalogoProdutos].map((c) => [c.id, Number(c.valorPadrao ?? 0) || null]));
  const preco = (id?: string | null) => (id ? p.tabela?.itens[id]?.valorFinal ?? cadastro.get(id) ?? null : null);
  const linhas: LinhaDoDesconto[] = [
    ...p.servicos.filter((s) => s.descricao.trim()).map((s) => {
      const v = valorDaLinha(s, p.regra);
      return {
        quantidade: s.quantidade, valorUnitario: s.valorUnitario, valorTotal: v.valorTotal, tabela: preco(s.catalogoId),
        valorBase: v.valorBase, valorManual: v.valorManual, ajusteMateriais: v.ajuste,
        materiais: s.materiais?.map((m) => ({ ...m, tabela: preco(m.produtoId) })),
      };
    }),
    ...[...p.produtos.filter((x) => x.descricao.trim()), ...p.pecas].map((x) => ({
      quantidade: x.quantidade, valorUnitario: x.valorUnitario, valorTotal: valorDaLinha({ ...x, materiais: [] }, p.regra).valorTotal, tabela: preco(x.catalogoId),
    })),
  ];
  return contaDoDesconto(linhas, p.desconto, p.regra, p.combinado);
}

/** Embaixo do Desconto: o que vai acontecer ao salvar acima do limite do perfil */
export function AvisoLimiteDesconto({ conta, limite, vendaAprovada = false }: { conta: ReturnType<typeof contaDaTela>; limite: number | null | undefined; vendaAprovada?: boolean }) {
  if (!passaDoPercentual(conta, limite)) return null;
  return (
    <p className="text-sm text-atencao-texto" role="status" data-aviso-limite-desconto>
      Desconto de {pctBR(conta.percentual)}, acima do limite de {pctBR(limite)}.{" "}
      {vendaAprovada ? "A venda aprovada não salva com ele." : "Ao salvar, fica com desconto a aprovar."}
      {conta.abaixoTabela > 0 && <span className="block text-xs">Inclui {formatarMoeda(conta.abaixoTabela)} abaixo do preço de tabela.</span>}
      {conta.combinado > 0 && <span className="block text-xs">Inclui {formatarMoeda(conta.combinado)} do valor combinado, menor que o total dos itens.</span>}
    </p>
  );
}
