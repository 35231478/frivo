"use client";

import { CadastroPadrao, GrupoDuasColunas } from "@/components/cadastros/cadastro-padrao";
import { CategoriaDoProduto } from "@/components/estoque/categoria-produto";
import { EtiquetaDaLinha, EtiquetaDoLote, HistoricoReajustes, ReajustePrecoDoLote } from "@/components/produtos/acoes-produtos";
import { VariacoesDoProdutoSecao } from "@/components/produtos/variacoes-produto";
import { EstoqueDoProdutoSecao, QuantidadesDoProduto } from "@/components/produtos/estoque-produto";
import { formatarQtd } from "@/lib/estoque/regras";
import { FormatoDoProduto } from "@/components/produtos/formato-produto";
import { HistoricoPreco } from "@/components/historico/historico-preco";
import { GRUPO_VARIACOES, SECAO_ESTOQUE, SECAO_PRODUTO } from "@/lib/cadastros/registro";

const GRUPOS = { [SECAO_PRODUTO]: GrupoDuasColunas, [SECAO_ESTOQUE]: EstoqueDoProdutoSecao, [GRUPO_VARIACOES]: VariacoesDoProdutoSecao };

/**
 * Cadastro padronizado: campos, colunas, validação e permissões em lib/cadastros/registro.ts.
 * Frente F (item 4): Clonar e "Salvar e criar outro" (registro), Etiqueta na linha e no lote, Atualizar preço de venda
 * no lote e o histórico dos reajustes (components/produtos/acoes-produtos).
 * Frente F (item 6): a seção Variações (grupo do registro) e a coluna Formato.
 */
export function TelaProdutos() {
  return (
    // Cabeçalho de lista numa linha (título, busca, Filtros, Mais ações, Novo), como as listas do operacional
    <div data-tela-cadastro-lista>
      {/* Categoria (E3.1): só o nome; Material × Peça é a coluna Uso ("Orçamento E"). Formato, Etiqueta e reajuste em lote: #1344 */}
      <CadastroPadrao
        entidade="produtos" titulo="Produtos" ajuda="Peças e materiais usados nos serviços."
        grupos={GRUPOS}
        celula={(col, p) => (col === "categoriaProduto" ? <CategoriaDoProduto produto={{ categoriaProduto: p.categoriaProduto }} /> : col === "formato" ? <FormatoDoProduto produto={p} />
          : col === "saldo" ? (p.controlaEstoque ? <span className="tabular-nums">{formatarQtd(Number(p.saldo))} {p.unidade}</span> : <span className="text-ink-subtle">—</span>) : undefined)}
        secaoRegistro={(p, modo) => (modo === "visualizar" ? <><QuantidadesDoProduto produtoId={p.id} /><HistoricoPreco entidade="produtos" id={p.id} /></> : null)}
        acoesLinha={(p) => <EtiquetaDaLinha id={p.id} nome={p.nome} />}
        aviso={(recarregar) => <HistoricoReajustes recarregar={recarregar} />}
        extraMassa={(recarregar) => <><EtiquetaDoLote /><ReajustePrecoDoLote recarregar={recarregar} /></>}
      />
    </div>
  );
}
