"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SecaoRecolhivel } from "@/components/ui/secao-recolhivel";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import type { DetalheCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { carregarCatalogo, itensParaEdicao, ItensTabelaPreco, type CatalogoItem, type ItemEdit } from "@/components/cadastros/editores/itens-tabela-preco";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { diaIso, hojeBrasilia, LABEL_SITUACAO_TABELA, metodoDeAjuste, regraDaTabela, situacaoCurtaDaTabela, type TabelaParaVigencia } from "@/lib/precos/tabela-vigente";
import { LABEL_ARREDONDAMENTO } from "@/lib/produtos/reajuste";
import { plural } from "@/lib/texto/plural";

const dataBR = (v: unknown) => { const d = diaIso(v as string | null); return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : null; };
function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-ink-muted">{rotulo}</dt><dd className="text-sm text-ink mt-0.5 break-words">{children}</dd></div>;
}

/** Detalhes da tabela de preços: o clique na lista abre só leitura, com Voltar, Outras ações e Editar. */
export function DetalheTabelaPreco({ item, onFechar, onEditar, acoes }: DetalheCadastroProps) {
  const { pode } = usePermissoes();
  const veCusto = podeVerCustoDeCompra(pode);
  const [itens, setItens] = useState<ItemEdit[]>([]);
  const [catalogo, setCatalogo] = useState<CatalogoItem[]>([]);
  const [estado, setEstado] = useState<"carregando" | "ok" | "erro">("carregando");
  useEffect(() => {
    if (!item) return;
    let vivo = true;
    setEstado("carregando"); setItens([]); setCatalogo([]);
    void Promise.all([
      fetch(`/api/cadastros/tabelas-preco/${item.id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      carregarCatalogo(veCusto),
    ]).then(([d, c]) => { if (!vivo) return; setCatalogo(c.itens); if (d) setItens(itensParaEdicao(d.itens)); setEstado(d ? "ok" : "erro"); });
    return () => { vivo = false; };
  }, [item, veCusto]);

  const t = item as (NonNullable<typeof item> & TabelaParaVigencia & Parameters<typeof regraDaTabela>[0]) | null;
  const regra = t ? regraDaTabela(t) : null;
  const usos = t ? [t._count?.clientes ? plural(t._count.clientes, "cliente", "clientes") : null, t._count?.contratos ? plural(t._count.contratos, "contrato", "contratos") : null].filter(Boolean) : [];
  return (
    <Drawer
      aberto={!!item} onFechar={onFechar} telaCheia titulo="Detalhes da tabela de preços" alteracoesNaoSalvas={false}
      rodape={<>
        <Button type="button" variant="secondary" onClick={onFechar} className="mr-auto" data-voltar-lista>Voltar</Button>
        {acoes}
        {t && onEditar && <Button type="button" onClick={() => onEditar(t)} data-editar-detalhe><Pencil className="w-4 h-4" /> Editar</Button>}
      </>}
    >
      {t && (
        <div className="space-y-6" data-detalhe-tabela={t.id}>
          <SecaoRecolhivel titulo="Informações da tabela">
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
              <Dado rotulo="Nome">{t.nome}</Dado>
              <Dado rotulo="Situação">{LABEL_SITUACAO_TABELA[situacaoCurtaDaTabela(t, hojeBrasilia())]}</Dado>
              <Dado rotulo="Início da vigência">{dataBR(t.vigenciaInicio) ?? "Imediato"}</Dado>
              <Dado rotulo="Término da vigência">{dataBR(t.vigenciaFim) ?? "Indefinido"}</Dado>
              <Dado rotulo="Método de ajuste de preços">{metodoDeAjuste(regra)}</Dado>
              <Dado rotulo="Arredondamento">{LABEL_ARREDONDAMENTO[regra?.arredondar ?? "NENHUM"]}</Dado>
              <Dado rotulo="Usada por">{usos.length ? usos.join(" · ") : "—"}</Dado>
              {t.descricao && <Dado rotulo="Descrição">{String(t.descricao)}</Dado>}
            </dl>
          </SecaoRecolhivel>
          <SecaoRecolhivel titulo="Itens da tabela">
            {estado === "erro"
              ? <p className="text-sm text-atrasado-texto" role="alert">Não foi possível carregar os itens. Feche e abra a tabela de novo.</p>
              : <ItensTabelaPreco catalogo={catalogo} itens={itens} regra={regra} veCusto={veCusto} carregando={estado === "carregando"} />}
          </SecaoRecolhivel>
        </div>
      )}
    </Drawer>
  );
}
