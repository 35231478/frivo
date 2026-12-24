"use client";

import { useState } from "react";
import { ListChecks } from "lucide-react";
import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { EditorTipoEquipamento } from "@/components/cadastros/editores/editor-tipo-equipamento";
import { ListasProntasEmTodos } from "@/components/cadastros/editores/listas-prontas-em-todos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { IconeEquipamento } from "@/components/equipamento/icone-equipamento";
import { iconeDoTipo } from "@/lib/equipamento/icones";

const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Tipos de equipamento no padrão: inativar/reativar de verdade (antes “Excluir” não sumia), impacto antes de inativar. */
export function TiposEquipamentoTela({ titulo }: { titulo?: string } = {}) {
  const { pode } = usePermissoes();
  const [listas, setListas] = useState(false);
  const [versao, setVersao] = useState(0);
  return (
    <>
    {listas && <ListasProntasEmTodos onFechar={() => setListas(false)} onAplicado={() => { setListas(false); setVersao((v) => v + 1); }} />}
    <CadastroPadrao
      entidade="tipos-equipamento" titulo={titulo} recarregarQuando={versao}
      maisOpcoes={pode("configuracoes", "gerenciar") ? [{ id: "listas-prontas", rotulo: "Aplicar listas prontas", icone: ListChecks, onClick: () => setListas(true), dados: { "data-abrir-listas-prontas": "" } }] : undefined}
      Editor={EditorTipoEquipamento}
      ajuda="Tipos de equipamento, o checklist respondido por equipamento na OS e os formulários por tipo de OS. Inativar um tipo o retira das novas seleções; os equipamentos já vinculados permanecem inalterados."
      celula={(col, t) => {
        if (col === "nome") return (
          <span className="inline-flex items-center gap-2 font-medium">
            <IconeEquipamento icone={iconeDoTipo(t as { icone?: string | null; chaveEnum?: string | null })} className="w-5 h-5 shrink-0 text-acento" />
            <span>{t.nome}{t.chaveEnum && <span className="ml-2 text-[10px] font-semibold bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded">padrão</span>}</span>
          </span>
        );
        if (col === "descricao") return t.descricao || "—";
        if (col === "uso") {
          const partes = [t._count?.equipamentos && pl(t._count.equipamentos, "equipamento", "equipamentos"), t._count?.formTypeMappings && pl(t._count.formTypeMappings, "formulário", "formulários"), t._count?.checklistItens && pl(t._count.checklistItens, "item no checklist", "itens no checklist")].filter(Boolean);
          return partes.length ? partes.join(" · ") : "—";
        }
        return undefined;
      }}
    />
    </>
  );
}
