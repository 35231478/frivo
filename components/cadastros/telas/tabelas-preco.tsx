"use client";

import { Tags } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { EditorTabelaPreco } from "@/components/cadastros/editores/editor-tabela-preco";
import { plural } from "@/lib/texto/plural";
import { cn } from "@/lib/utils";
import { hojeBrasilia, regraDaTabela, situacaoDaTabela, textoDaRegra } from "@/lib/precos/tabela-vigente";

/**
 * Tabelas de preço no padrão: inativar/reativar, impacto (clientes que voltam aos preços do catálogo).
 * D4 (05/12): sem a coluna Tipo (não tinha efeito em regra nenhuma).
 * Frente F (item 1): a situação (rascunho, vigência) e a regra automática ao lado do nome; o uso conta os contratos.
 */
export function TabelasPrecoTela() {
  return (
    <CadastroPadrao
      entidade="tabelas-preco"
      Editor={EditorTabelaPreco}
      ajuda="Preços por serviço e produto, ou uma regra sobre o catálogo, para clientes e contratos. Sem tabela valendo (sem tabela, inativa, em rascunho ou fora da vigência), valem os preços do catálogo."
      celula={(col, t) => {
        if (col === "nome") {
          const situacao = t.ativo === false ? null : situacaoDaTabela({ ativo: true, rascunho: t.rascunho === true, vigenciaInicio: t.vigenciaInicio as string | null, vigenciaFim: t.vigenciaFim as string | null }, hojeBrasilia());
          const regra = regraDaTabela({ regraPercentual: t.regraPercentual, regraAplicaEm: t.regraAplicaEm as string | null });
          return (
            <span className="inline-flex flex-col">
              <span className="inline-flex items-center gap-2 flex-wrap font-medium">
                <Tags className="w-4 h-4 text-primary-600 shrink-0" /> {t.nome}
                {situacao && situacao.rotulo !== "Vigente" && (
                  <span className={cn("text-[11px] font-semibold px-1.5 py-0.5 rounded", situacao.tom === "ok" ? "bg-success-50 text-success-700" : situacao.tom === "atencao" ? "bg-atencao-claro text-atencao-texto" : "bg-surface-alt text-ink-muted")} data-situacao-tabela>
                    {situacao.rotulo}
                  </span>
                )}
              </span>
              {regra && <span className="text-xs text-ink-muted font-normal mt-0.5" data-regra-tabela>{textoDaRegra(regra)}</span>}
              {t.descricao && <span className="text-xs text-ink-subtle font-normal mt-0.5">{t.descricao}</span>}
            </span>
          );
        }
        if (col === "itens") return <span className="tabular-nums">{t._count?.itens ?? 0}</span>;
        if (col === "uso") {
          const partes = [t._count?.clientes ? plural(t._count.clientes, "cliente", "clientes") : null, t._count?.contratos ? plural(t._count.contratos, "contrato", "contratos") : null].filter(Boolean);
          return partes.length ? partes.join(" · ") : "—";
        }
        return undefined;
      }}
    />
  );
}
