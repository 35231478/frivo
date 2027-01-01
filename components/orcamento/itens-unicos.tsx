"use client";

import { useCallback, useMemo, type ComponentProps } from "react";
import { PavimentosProvider, usePavimentos } from "@/components/orcamento/pavimentos";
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
  tabela, tabelaDoClienteId, podeAlterarPrecoTabela, regraMateriais, onServicoDoCatalogo, extraServico, infoProduto, infoLinha, dependenciasDaLinha }: {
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
  /** Sob qualquer linha, serviço ou produto */
  infoLinha?: (it: ItemTabela) => React.ReactNode;
  /** O que `extraServico`, `infoProduto` e `infoLinha` usam além do item */
  dependenciasDaLinha?: readonly unknown[];
}) {
  const catalogo = useMemo<CatalogoItem[]>(() => [
    ...catalogoServicos.map((c) => ({ ...c, grupo: "SERVICO" as const })), ...catalogoProdutos.map((c) => ({ ...c, grupo: "PRODUTO" as const })),
  ], [catalogoServicos, catalogoProdutos]);
  // A linha que já tem o tipo passa como está: só a que mudou é redesenhada (ItensTabela › dependenciasDaLinha)
  const itens = useMemo<ItemTabela[]>(() => {
    const com = (grupo: "SERVICO" | "PRODUTO") => (x: ItemTabela): ItemTabela => (x.grupo === grupo ? x : { ...x, grupo });
    return [...servicos.map(com("SERVICO")), ...[...produtos, ...pecasDerivadas].map(com("PRODUTO"))];
  }, [servicos, produtos, pecasDerivadas]);
  return (
    <ItensAgrupados onServicos={onServicos} onProdutos={onProdutos}
      titulo={titulo} dica={dica} nome="servicos" comGrupo
      rotuloBusca="Selecione ou crie um item"
      labelAdicionar="Pesquisar serviço ou produto por nome ou código..."
      catalogo={catalogo} itens={itens} cadastros={cadastros}
      tabela={tabela} tabelaDoClienteId={tabelaDoClienteId} podeAlterarPrecoTabela={podeAlterarPrecoTabela}
      totalEditavel regraMateriais={regraMateriais} dependenciasDaLinha={dependenciasDaLinha}
      onAdicionadoDoCatalogo={(it, c) => { if (c.grupo === "SERVICO") onServicoDoCatalogo?.(it, c); }}
      extraLinha={extraServico && ((it) => (it.grupo === "SERVICO" ? extraServico(it) : null))}
      infoLinha={(infoProduto || infoLinha) && ((it, total) => <>{it.grupo === "PRODUTO" && infoProduto?.(it, total)}{infoLinha?.(it)}</>)}
    />
  );
}

/** A tabela na ordem dos pavimentos (components/orcamento/pavimentos); sem pavimento, serviços e depois produtos */
function ItensAgrupados({ itens, onServicos, onProdutos, regraMateriais, ...tabela }: Omit<ComponentProps<typeof ItensTabela>, "onChange" | "chaveDaLinha"> & {
  onServicos: (l: ItemTabela[]) => void; onProdutos: (l: ItemTabela[]) => void;
}) {
  const valor = useCallback((it: ItemTabela) => (it.materiais?.length ? valorDaLinha(it, regraMateriais).valorTotal : totalDoItem(it)), [regraMateriais]);
  const [doServico, dosProdutos] = useMemo(() => [itens.filter((x) => !deProduto(x)), itens.filter(deProduto)], [itens]);
  const { linhas, aoMudar, ctx } = usePavimentos(doServico, dosProdutos, valor, (l) => {
    onServicos(l.filter((x) => !deProduto(x)));
    onProdutos(l.filter((x) => deProduto(x) && !x.derivada));
  });
  // O erro do servidor fala da posição em cada lista, não na tela
  const doServidor = new Map([...doServico.map((s, i) => [s.id, `servicos.${i}`] as const), ...dosProdutos.map((p, i) => [p.id, `produtos.${i}`] as const)]);
  return (
    <PavimentosProvider value={ctx}>
      <ItensTabela {...tabela} regraMateriais={regraMateriais} itens={linhas} onChange={aoMudar} chaveDaLinha={(i) => doServidor.get(linhas[i]?.id) ?? `servicos.${i}`} />
    </PavimentosProvider>
  );
}
