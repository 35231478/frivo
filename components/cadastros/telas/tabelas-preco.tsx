"use client";

import { Tags } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { EditorTabelaPreco } from "@/components/cadastros/editores/editor-tabela-preco";
import { DetalheTabelaPreco } from "@/components/cadastros/telas/detalhe-tabela-preco";
import { LABEL_ARREDONDAMENTO } from "@/lib/produtos/reajuste";
import { plural } from "@/lib/texto/plural";
import { cn } from "@/lib/utils";
import {
  diaIso, hojeBrasilia, LABEL_SITUACAO_TABELA, metodoDeAjuste, regraDaTabela, situacaoCurtaDaTabela, type SituacaoTabela,
} from "@/lib/precos/tabela-vigente";

const TOM: Record<SituacaoTabela, string> = {
  VIGENTE: "bg-success-50 text-success-700", AGENDADA: "bg-primary-50 text-primary-700", RASCUNHO: "bg-atencao-claro text-atencao-texto",
  VENCIDA: "bg-surface-alt text-ink-muted", INATIVA: "bg-surface-alt text-ink-muted",
};
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Tabelas de preço no padrão: inativar/reativar, impacto (clientes que voltam aos preços do catálogo).
 * D4 (05/12): sem a coluna Tipo (não tinha efeito em regra nenhuma).
 * Como no Conta Azul: faixas Todas, Ativas, Agendadas, Rascunhos, Vencidas e Inativas, filtro Tipo, Ações na linha e em
 * lote, e o clique abre os detalhes. Colunas Término, Método de ajuste (com o arredondamento) e Situação.
 */
export function TabelasPrecoTela() {
  return (
    <CadastroPadrao
      entidade="tabelas-preco"
      titulo="Tabelas de preços"
      Editor={EditorTabelaPreco} Detalhe={DetalheTabelaPreco}
      ajuda="Preços por serviço e produto, ou uma regra sobre o catálogo, para clientes e contratos. Sem tabela valendo (sem tabela, inativa, em rascunho ou fora da vigência), valem os preços do catálogo."
      celula={(col, t) => {
        const vig = { ativo: t.ativo !== false, rascunho: t.rascunho === true, vigenciaInicio: t.vigenciaInicio as string | null, vigenciaFim: t.vigenciaFim as string | null };
        if (col === "nome") {
          return (
            <span className="inline-flex flex-col">
              <span className="inline-flex items-center gap-2 font-medium"><Tags className="w-4 h-4 text-primary-600 shrink-0" /> {t.nome}</span>
              {t.descricao && <span className="text-xs text-ink-subtle font-normal mt-0.5">{t.descricao}</span>}
            </span>
          );
        }
        if (col === "vigenciaFim") {
          const fim = diaIso(vig.vigenciaFim);
          return fim ? <span className="tabular-nums">{dataBR(fim)}</span> : <span className="text-ink-muted">Indefinida</span>;
        }
        if (col === "regraPercentual") {
          const regra = regraDaTabela({ regraPercentual: t.regraPercentual, regraValor: t.regraValor, regraAplicaEm: t.regraAplicaEm as string | null, regraArredondamento: t.regraArredondamento as string | null });
          if (!regra) return <span className="text-ink-muted" data-regra-tabela>Manual</span>;
          const [pct, onde] = metodoDeAjuste(regra).split(" em ");
          return <span className="inline-flex flex-col" data-regra-tabela title={metodoDeAjuste(regra)}><span className="tabular-nums">{pct}</span><span className="text-xs text-ink-subtle truncate">{onde}</span>
            {regra?.arredondar && <span className="self-start mt-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted whitespace-nowrap" data-selo-arredondamento>{LABEL_ARREDONDAMENTO[regra.arredondar]}</span>}
          </span>;
        }
        if (col === "situacaoTabela") {
          const s = situacaoCurtaDaTabela(vig, hojeBrasilia());
          const ini = diaIso(vig.vigenciaInicio);
          return (
            <span title={s === "AGENDADA" && ini ? `A partir de ${dataBR(ini)}` : undefined}
              className={cn("text-[11px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap", TOM[s])} data-situacao-tabela={s}>
              {LABEL_SITUACAO_TABELA[s]}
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
