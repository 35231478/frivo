"use client";

import { useState } from "react";
import { Boxes, DollarSign, Eye, History, PackagePlus, Tag } from "lucide-react";
import { useBibliotecaClimatizacao } from "@/components/climatizacao/biblioteca";
import { CadastroPadrao, GrupoDuasColunas } from "@/components/cadastros/cadastro-padrao";
import { CategoriaDoProduto } from "@/components/estoque/categoria-produto";
import { abrirEtiquetas, HistoricoReajustes, ReajustePrecoDoLote } from "@/components/produtos/acoes-produtos";
import { ItensDoKitSecao, valoresDoKit, type KitGravado } from "@/components/produtos/itens-do-kit";
import { SituacaoKit } from "@/components/produtos/situacao-kit";
import { VariacoesDoProdutoSecao } from "@/components/produtos/variacoes-produto";
import { EstoqueDoProdutoSecao, QuantidadesDoProduto } from "@/components/produtos/estoque-produto";
import { FormatoDoProduto, formatoDoForm, InformacoesDoProdutoSecao } from "@/components/produtos/formato-produto";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ItemMenu, SeparadorMenu } from "@/components/ui/menu-acoes";
import { formatarQtd } from "@/lib/estoque/regras";
import { ROTA_ETIQUETAS } from "@/lib/produtos/etiqueta";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { PLANILHA } from "@/lib/planilha";
import { cn } from "@/lib/utils";
import { HistoricoPreco } from "@/components/historico/historico-preco";
import { ConversaoNaCompraSecao } from "@/components/produtos/conversao-compra";
import { FotosDoProduto, FotosDoProdutoSecao } from "@/components/produtos/fotos-produto";
import { DadosFiscaisDoProdutoSecao } from "@/components/produtos/regras-fiscais-produto";
import { GRUPO_CONVERSAO, GRUPO_FOTOS, GRUPO_ITENS_KIT, GRUPO_MEDIDAS, GRUPO_NFE, GRUPO_VARIACOES, SECAO_ESTOQUE, SECAO_PRODUTO } from "@/lib/cadastros/registro";

const GRUPOS = { [SECAO_PRODUTO]: InformacoesDoProdutoSecao, [SECAO_ESTOQUE]: EstoqueDoProdutoSecao, [GRUPO_VARIACOES]: VariacoesDoProdutoSecao, [GRUPO_ITENS_KIT]: ItensDoKitSecao,
  [GRUPO_CONVERSAO]: ConversaoNaCompraSecao, [GRUPO_MEDIDAS]: GrupoDuasColunas, [GRUPO_NFE]: DadosFiscaisDoProdutoSecao, [GRUPO_FOTOS]: FotosDoProdutoSecao };
const NOVO_KIT = [{ id: "kit", rotulo: "Novo kit de produtos", icone: Boxes, valores: { formato: "KIT" } }];
const SO_KITS = { formato: "KIT" };
const NOME_DO_KIT = { singular: "kit de produtos", plural: "kits de produtos" };

/** O que cada formato não tem: o kit não tem estoque, uso nem variação próprios; só o kit tem itens */
function esconder(parte: { secao?: string; campo?: string }, valores: Record<string, string>, item: Record<string, unknown> | null) {
  const formato = formatoDoForm(valores, item);
  if (formato === "KIT") return parte.secao === SECAO_ESTOQUE || parte.secao === GRUPO_VARIACOES || parte.secao === GRUPO_CONVERSAO || parte.campo === "uso" || parte.campo === "custoInformado";
  if (parte.secao === GRUPO_ITENS_KIT) return true;
  return parte.secao === GRUPO_VARIACOES && !item && formato !== "COM_VARIACAO";
}

/**
 * Produtos, no padrão do Conta Azul (`padraoContaAzul`): botão Ações na linha, Ações em lote sempre à vista e cadastro em
 * tela cheia com o Formato (Simples, Com variação ou Kit de produtos). Campos, colunas, validação e permissões ficam em
 * lib/cadastros/registro.ts; os kits moram na mesma lista (`soKits` = a entrada Kits de produtos das Configurações).
 */
export function TelaProdutos({ soKits = false }: { soKits?: boolean }) {
  const { pode } = usePermissoes();
  const temEstoque = useModulos().tem("estoque");
  const [reajuste, setReajuste] = useState<{ ids: string[]; limpar: () => void } | null>(null);
  const [kit, setKit] = useState<{ id: string; nome: string } | null>(null);
  const [reajustesAbertos, setReajustesAbertos] = useState(false);
  const [versao, setVersao] = useState(0);
  const recarregar = () => setVersao((v) => v + 1);
  const biblioteca = useBibliotecaClimatizacao("produtos", recarregar);
  const veCusto = podeVerCustoDeCompra(pode);
  const veSaldo = temEstoque && pode("estoque", "visualizar");
  return (
    <div data-tela-cadastro-lista>
      <CadastroPadrao
        entidade="produtos" titulo={soKits ? "Kits de produtos" : "Produtos"}
        ajuda={soKits ? "Produtos vendidos juntos. O material padrão dos serviços também usa estes kits." : "Peças, materiais e kits usados nos serviços e nas vendas."}
        chamar={soKits ? NOME_DO_KIT : undefined}
        maisOpcoes={pode("configuracoes", "gerenciar") ? [
          { id: "etiquetas", rotulo: "Etiquetas guardadas", icone: Tag, href: ROTA_ETIQUETAS, separar: true, dados: { "data-abrir-etiquetas": "" } },
          { id: "reajustes", rotulo: "Reajustes de preço", icone: History, onClick: () => setReajustesAbertos(true), dados: { "data-abrir-reajustes": "" } },
        ] : undefined}
        filtroFixo={soKits ? SO_KITS : undefined}
        grupos={GRUPOS} outrosNovos={NOVO_KIT} opcoesDoNovo={soKits ? undefined : () => [biblioteca.noNovo]} acaoNoVazio={biblioteca.noVazio}
        // O custo informado só aparece para quem pode ver custo (o servidor também não manda)
        esconder={(parte, valores, item) => (parte.campo === "custoInformado" && !veCusto) || esconder(parte, valores, item)} recarregarQuando={versao}
        valoresDoNovo={(p) => (p.kit ? valoresDoKit(p.kit as KitGravado) : { formato: "SIMPLES" })}
        celula={(col, p) => {
          if (col === "codigo") return <span className={cn(PLANILHA.codigo, "text-ink-muted")} data-codigo>{codigoDoProduto(p as { sku?: string | null; codigo?: number | null }) ?? "—"}</span>;
          if (col === "categoriaProduto") return <CategoriaDoProduto produto={{ categoriaProduto: p.categoriaProduto }} />;
          if (col === "formato") return <FormatoDoProduto produto={p} />;
          if (col === "saldo") {
            const n = Number(p.saldo);
            return p.controlaEstoque ? <span className={cn("tabular-nums", n < 0 && "text-atrasado font-medium")}>{formatarQtd(n)} {p.unidade}</span> : <span className="text-ink-subtle">—</span>;
          }
          return undefined;
        }}
        secaoRegistro={(p, modo) => (modo === "visualizar" ? <><QuantidadesDoProduto produtoId={p.id} /><FotosDoProduto produtoId={p.id} /><HistoricoPreco entidade="produtos" id={p.id} /></> : null)}
        menuLinha={(p, fechar) => {
          const comSaldo = veSaldo && !!p.controlaEstoque;
          const lanca = comSaldo && pode("estoque", "gerenciar") && p.ativo;
          return {
            antes: comSaldo ? (
              <>
                <ItemMenu id="ver-saldo" icone={Eye} href={`/estoque/${p.id}`}>Ver saldo</ItemMenu>
                {lanca && (
                  <ItemMenu id="lancar-entrada" icone={PackagePlus} href={`/estoque/movimentacoes/nova?tipo=ENTRADA&produto=${p.id}`} onClick={fechar}>Adicionar entrada</ItemMenu>
                )}
                <SeparadorMenu />
              </>
            ) : veSaldo && p.kit ? (
              <>
                <ItemMenu id="situacao-kit" icone={Eye} onClick={() => { fechar(); setKit({ id: p.id, nome: p.nome }); }}>Ver situação do estoque</ItemMenu>
                <SeparadorMenu />
              </>
            ) : null,
            depois: <ItemMenu id="etiqueta" icone={Tag} dados={{ "data-etiqueta-linha": p.id }} onClick={() => { fechar(); abrirEtiquetas([p.id]); }}>Gerar etiqueta</ItemMenu>,
          };
        }}
        itensLote={[
          { id: "etiqueta", rotulo: "Gerar etiquetas", icone: Tag, aoEscolher: (ids) => abrirEtiquetas(ids) },
          ...(pode("configuracoes", "gerenciar") ? [{ id: "atualizar-preco", rotulo: "Atualizar preço de venda", icone: DollarSign, aoEscolher: (ids: string[], limpar: () => void) => setReajuste({ ids, limpar }) }] : []),
        ]}
      />
      {!soKits && biblioteca.gaveta}
      <HistoricoReajustes aberto={reajustesAbertos} onFechar={() => setReajustesAbertos(false)} recarregar={recarregar} />
      {kit && <SituacaoKit produto={kit} onFechar={() => setKit(null)} />}
      {reajuste && <ReajustePrecoDoLote ids={reajuste.ids} limpar={reajuste.limpar} onFechar={() => setReajuste(null)} recarregar={recarregar} />}
    </div>
  );
}
