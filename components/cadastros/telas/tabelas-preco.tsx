"use client";

import { Tags } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { EditorTabelaPreco } from "@/components/cadastros/editores/editor-tabela-preco";
import { plural } from "@/lib/texto/plural";

/**
 * Tabelas de preço no padrão: inativar/reativar, impacto (clientes que voltam aos preços do catálogo).
 * D4 (05/12): sem a coluna Tipo (não tinha efeito em regra nenhuma).
 */
export function TabelasPrecoTela() {
  return (
    <CadastroPadrao
      entidade="tabelas-preco"
      Editor={EditorTabelaPreco}
      ajuda="Preços por serviço e produto, vinculados a clientes. Cliente sem tabela usa o catálogo padrão; com tabela inativa, valem os preços do catálogo até a reativação."
      celula={(col, t) => {
        if (col === "nome") return (
          <span className="inline-flex flex-col">
            <span className="inline-flex items-center gap-2 flex-wrap font-medium">
              <Tags className="w-4 h-4 text-primary-600 shrink-0" /> {t.nome}
            </span>
            {t.descricao && <span className="text-xs text-ink-subtle font-normal mt-0.5">{t.descricao}</span>}
          </span>
        );
        if (col === "itens") return <span className="tabular-nums">{t._count?.itens ?? 0}</span>;
        if (col === "uso") return t._count?.clientes ? plural(t._count.clientes, "cliente", "clientes") : "—";
        return undefined;
      }}
    />
  );
}
