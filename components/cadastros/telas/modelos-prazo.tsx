"use client";

import { Clock } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { EditorModeloPrazo } from "@/components/cadastros/editores/editor-modelo-prazo";
import { plural } from "@/lib/texto/plural";

/** Modelos de etapas com prazo no padrão: inativar/reativar, impacto (etapas em andamento nas OS). */
export function ModelosPrazoTela({ titulo, voltar }: { titulo?: string; voltar?: string }) {
  return (
    <CadastroPadrao
      entidade="modelos-prazo" titulo={titulo} voltar={voltar}
      Editor={EditorModeloPrazo}
      ajuda="Etapas com responsável e prazo (ex.: cotar a peça, comprar, receber), usadas em “Adicionar etapas” na OS. Inativar retira o modelo das novas seleções; as etapas em andamento continuam."
      celula={(col, m) => {
        if (col === "etapas") {
          const n = Array.isArray(m.etapas) ? m.etapas.length : 0;
          return <span className="inline-flex items-center gap-1 text-ink-muted"><Clock className="w-3.5 h-3.5" /> {n} etapa{n === 1 ? "" : "s"}</span>;
        }
        if (col === "uso") return m._count?.osPrazos ? `${plural(m._count.osPrazos, "prazo", "prazos")} em OS` : "—";
        return undefined;
      }}
    />
  );
}
