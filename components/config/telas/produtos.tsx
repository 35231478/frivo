"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { PageHeader } from "@/components/ui/page-header";
import { CategoriaDoProduto } from "@/components/estoque/categoria-produto";
import { EtiquetaDaLinha, EtiquetaDoLote, HistoricoReajustes, ReajustePrecoDoLote } from "@/components/produtos/acoes-produtos";

/**
 * Cadastro padronizado: campos, colunas, validação e permissões em lib/cadastros/registro.ts.
 * Frente F (item 4): Clonar e "Salvar e criar outro" (registro), Etiqueta na linha e no lote, Atualizar preço de venda
 * no lote e o histórico dos reajustes (components/produtos/acoes-produtos).
 */
export function TelaProdutos() {
  return (
    <div>
      <PageHeader title="Produtos" description="Peças e materiais usados nos serviços" backHref="/configuracoes" />
      <div className="bg-white rounded-card border border-surface-border p-4 sm:p-6">
        {/* Categoria (E3.1): só o nome; Material × Peça é a coluna Uso ("Orçamento E") */}
        <CadastroPadrao
          entidade="produtos"
          celula={(col, p) => (col === "categoriaProduto" ? <CategoriaDoProduto produto={{ categoriaProduto: p.categoriaProduto }} /> : undefined)}
          acoesLinha={(p) => <EtiquetaDaLinha id={p.id} nome={p.nome} />}
          aviso={(recarregar) => <HistoricoReajustes recarregar={recarregar} />}
          extraMassa={(recarregar) => <><EtiquetaDoLote /><ReajustePrecoDoLote recarregar={recarregar} /></>}
        />
      </div>
    </div>
  );
}
