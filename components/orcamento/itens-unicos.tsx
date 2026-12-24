"use client";

import { useMemo } from "react";
import { ItensTabela, type CadastroCatalogo, type CatalogoItem, type ItemTabela, type TabelaPrecoCliente } from "@/components/orcamento/itens-tabela";
import type { CobrancaMateriais } from "@/lib/orcamentos/materiais";

/**
 * Uma tabela só, com serviços e produtos na mesma lista (como no Conta Azul). Por trás continuam as duas listas, porque
 * o ISS, o estoque, a NFS-e e a NF-e dependem do tipo de cada item: aqui elas se juntam (serviços, produtos e as peças dos
 * materiais, só de leitura) e, a cada mudança, se separam de novo. O erro do servidor em "produtos.0" cai na linha certa.
 */
export function ItensUnicos({ titulo, dica, servicos, produtos, pecasDerivadas, onServicos, onProdutos, catalogoServicos, catalogoProdutos, cadastros,
  tabela, tabelaDoClienteId, podeAlterarPrecoTabela, regraMateriais, onServicoDoCatalogo, extraServico, infoProduto, dependenciasDaLinha }: {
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
  /** O que `extraServico` e `infoProduto` usam além do item */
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
    <ItensTabela
      titulo={titulo} dica={dica} nome="servicos" comGrupo
      rotuloBusca="Selecione ou crie um item"
      labelAdicionar="Pesquisar serviço ou produto por nome ou código..."
      chaveDaLinha={(i) => (i < servicos.length ? `servicos.${i}` : `produtos.${i - servicos.length}`)}
      catalogo={catalogo} itens={itens} cadastros={cadastros}
      onChange={(l) => {
        onServicos(l.filter((x) => x.grupo !== "PRODUTO"));
        onProdutos(l.filter((x) => x.grupo === "PRODUTO" && !x.derivada));
      }}
      tabela={tabela} tabelaDoClienteId={tabelaDoClienteId} podeAlterarPrecoTabela={podeAlterarPrecoTabela}
      totalEditavel regraMateriais={regraMateriais} dependenciasDaLinha={dependenciasDaLinha}
      onAdicionadoDoCatalogo={(it, c) => { if (c.grupo === "SERVICO") onServicoDoCatalogo?.(it, c); }}
      extraLinha={extraServico && ((it) => (it.grupo === "SERVICO" ? extraServico(it) : null))}
      infoLinha={infoProduto && ((it, total) => (it.grupo === "PRODUTO" ? infoProduto(it, total) : null))}
    />
  );
}
