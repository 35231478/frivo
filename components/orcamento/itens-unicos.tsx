"use client";

import { useCallback, useMemo } from "react";
import { PavimentosProvider, usePavimentos, type DescontosDosPavimentos } from "@/components/orcamento/pavimentos";
import { totalDoItem } from "@/lib/orcamentos/calculo";
import { ItensTabela, type CadastroCatalogo, type CatalogoItem, type ItemTabela, type TabelaPrecoCliente } from "@/components/orcamento/itens-tabela";
import { valorDaLinha, type CobrancaMateriais } from "@/lib/orcamentos/materiais";

const deProduto = (x: ItemTabela) => x.grupo === "PRODUTO";

/**
 * Uma tabela só, com serviços e produtos na mesma lista (como no Conta Azul). Por trás continuam as duas listas, porque
 * o ISS, o estoque, a NFS-e e a NF-e dependem do tipo de cada item: aqui elas se juntam (serviços, produtos e as peças dos
 * materiais, só de leitura) e, a cada mudança, se separam de novo. O erro do servidor em "produtos.0" cai na linha certa.
 */
export function ItensUnicos({ titulo, dica, servicos, produtos, pecasDerivadas, onServicos, onProdutos, catalogoServicos, catalogoProdutos, cadastros,
  tabela, tabelaDoClienteId, podeAlterarPrecoTabela, regraMateriais, onServicoDoCatalogo, extraServico, infoProduto, descontos }: {
  descontos?: DescontosDosPavimentos;
  titulo: string; dica?: string;
  servicos: ItemTabela[]; produtos: ItemTabela[]; pecasDerivadas: ItemTabela[];
  onServicos: (l: ItemTabela[]) => void; onProdutos: (l: ItemTabela[]) => void;
  catalogoServicos: CatalogoItem[]; catalogoProdutos: CatalogoItem[]; cadastros: CadastroCatalogo[];
  tabela?: TabelaPrecoCliente | null; tabelaDoClienteId?: string | null; podeAlterarPrecoTabela?: boolean;
  regraMateriais?: CobrancaMateriais | null;
  /** O serviço escolhido na busca (para trazer os materiais dele) */
  onServicoDoCatalogo?: (it: ItemTabela, c: CatalogoItem) => void;
  extraServico?: (it: ItemTabela) => React.ReactNode;
  infoProduto?: (it: ItemTabela, total: number) => React.ReactNode;
}) {
  const catalogo = useMemo<CatalogoItem[]>(() => [
    ...catalogoServicos.map((c) => ({ ...c, grupo: "SERVICO" as const })), ...catalogoProdutos.map((c) => ({ ...c, grupo: "PRODUTO" as const })),
  ], [catalogoServicos, catalogoProdutos]);
  const itens = useMemo<ItemTabela[]>(() => [
    ...servicos.map((s) => ({ ...s, grupo: "SERVICO" as const })), ...[...produtos, ...pecasDerivadas].map((p) => ({ ...p, grupo: "PRODUTO" as const })),
  ], [servicos, produtos, pecasDerivadas]);
  const valor = useCallback((it: ItemTabela) => (it.materiais?.length ? valorDaLinha(it, regraMateriais).valorTotal : totalDoItem(it)), [regraMateriais]);
  const [doServico, dosProdutos] = useMemo(() => [itens.filter((x) => !deProduto(x)), itens.filter(deProduto)], [itens]);
  const { linhas, aoMudar, ctx } = usePavimentos(doServico, dosProdutos, valor, (l) => {
    onServicos(l.filter((x) => !deProduto(x)));
    onProdutos(l.filter((x) => deProduto(x) && !x.derivada));
  }, descontos);
  const doServidor = new Map([...servicos.map((s, i) => [s.id, `servicos.${i}`] as const), ...[...produtos, ...pecasDerivadas].map((p, i) => [p.id, `produtos.${i}`] as const)]);
  return (
    <PavimentosProvider value={ctx}>
    <ItensTabela
      titulo={titulo} dica={dica} nome="servicos" comGrupo
      rotuloBusca="Selecione ou crie um item"
      labelAdicionar="Pesquisar serviço ou produto por nome ou código..."
      chaveDaLinha={(i) => doServidor.get(linhas[i]?.id) ?? `servicos.${i}`}
      catalogo={catalogo} itens={linhas} cadastros={cadastros}
      onChange={aoMudar}
      tabela={tabela} tabelaDoClienteId={tabelaDoClienteId} podeAlterarPrecoTabela={podeAlterarPrecoTabela}
      totalEditavel regraMateriais={regraMateriais}
      onAdicionadoDoCatalogo={(it, c) => { if (c.grupo === "SERVICO") onServicoDoCatalogo?.(it, c); }}
      extraLinha={extraServico && ((it) => (it.grupo === "SERVICO" ? extraServico(it) : null))}
      infoLinha={infoProduto && ((it, total) => (it.grupo === "PRODUTO" ? infoProduto(it, total) : null))}
    />
    </PavimentosProvider>
  );
}
