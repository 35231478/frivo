"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { ModelosTiposOs } from "@/components/cadastros/modelos-tipos-os";
import { pedeOrcamento, textoPedeOrcamento } from "@/lib/orcamentos/pendencia";

const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Tipos de OS no padrão: abas Ativos / Inativos / Todos, busca, Novo / Editar / Inativar conforme a
 * permissão, impacto antes de inativar e cartões no celular (antes era uma tabela própria, sem nada disso).
 */
export function TiposOsTela() {
  return (
    <CadastroPadrao
      entidade="tipos-os"
      aviso={(recarregar) => <ModelosTiposOs onCriados={recarregar} />}
      ajuda="Os tipos de serviço que a empresa executa. Cada atividade de uma OS tem um tipo: ele define a cor na agenda, os formulários, se a conclusão exige equipamento, se pede orçamento ao concluir e o prazo padrão da OS (opcional). Inativar um tipo o retira das novas escolhas; as OS já lançadas não mudam."
      celula={(col, t) => {
        if (col === "descricao") return t.descricao || "—";
        if (col === "exigeEquipamento") return t.exigeEquipamento === false
          ? <span data-exige-equipamento="nao" className="text-xs font-semibold text-atencao-texto bg-atencao-claro border border-atencao/20 px-2 py-0.5 rounded-full whitespace-nowrap">Não exige</span>
          : <span data-exige-equipamento="sim" className="text-xs font-medium text-ink-muted whitespace-nowrap">Exige para concluir</span>;
        // R5: "Ao concluir, pedir orçamento" (a escolha ou o padrão, que segue o "Exige equipamento")
        if (col === "pedirOrcamento") {
          const tipo = { pedirOrcamento: t.pedirOrcamento as boolean | null, exigeEquipamento: t.exigeEquipamento as boolean | null };
          const pede = pedeOrcamento(tipo);
          return (
            <span data-pede-orcamento={pede ? "sim" : "nao"} className={pede ? "text-xs font-semibold text-acento whitespace-nowrap" : "text-xs text-ink-muted whitespace-nowrap"}>
              {textoPedeOrcamento(tipo)}
            </span>
          );
        }
        if (col === "prazoExecucaoDias") return t.prazoExecucaoDias == null
          ? "—"
          : <span data-prazo-padrao={t.prazoExecucaoDias} className="whitespace-nowrap tabular-nums">{t.prazoExecucaoDias === 0 ? "No dia agendado" : pl(t.prazoExecucaoDias, "dia", "dias")}</span>;
        if (col === "uso") return t._count?.atividades ? pl(t._count.atividades, "atividade", "atividades") : "—";
        return undefined;
      }}
    />
  );
}
