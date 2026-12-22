"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { PageHeader } from "@/components/ui/page-header";
import { CategoriaDoProduto } from "@/components/estoque/categoria-produto";
import { EtiquetaDaLinha, EtiquetaDoLote, HistoricoReajustes, ReajustePrecoDoLote } from "@/components/produtos/acoes-produtos";
import { VariacoesDoProdutoSecao } from "@/components/produtos/variacoes-produto";
import { FormatoDoProduto } from "@/components/produtos/formato-produto";
import { HistoricoPreco } from "@/components/historico/historico-preco";
import { GRUPO_VARIACOES } from "@/lib/cadastros/registro";

const GRUPOS = { [GRUPO_VARIACOES]: VariacoesDoProdutoSecao };

/**
 * Cadastro padronizado: campos, colunas, validação e permissões em lib/cadastros/registro.ts.
 * Frente F (item 4): Clonar e "Salvar e criar outro" (registro), Etiqueta na linha e no lote, Atualizar preço de venda
 * no lote e o histórico dos reajustes (components/produtos/acoes-produtos).
 * Frente F (item 6): a seção Variações (grupo do registro) e a coluna Formato.
 */
export function TelaProdutos() {
  return (
    <div>
      <PageHeader title="Produtos" description="Peças e materiais usados nos serviços" backHref="/configuracoes" />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        {/* Categoria (E3.1): só o nome; Material × Peça é a coluna Uso ("Orçamento E") */}
        <CadastroPadrao
          entidade="produtos"
          grupos={GRUPOS}
          secaoRegistro={(p) => <HistoricoPreco entidade="produtos" id={p.id} />}
          celula={(col, p) => (col === "categoriaProduto" ? <CategoriaDoProduto produto={{ categoriaProduto: p.categoriaProduto }} /> : col === "formato" ? <FormatoDoProduto produto={p} /> : undefined)}
          acoesLinha={(p) => <EtiquetaDaLinha id={p.id} nome={p.nome} />}
          aviso={(recarregar) => <HistoricoReajustes recarregar={recarregar} />}
          extraMassa={(recarregar) => <><EtiquetaDoLote /><ReajustePrecoDoLote recarregar={recarregar} /></>}
        />
      </div>
    </div>
  );
}
