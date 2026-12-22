"use client";

import { CadastroPadrao } from "@/components/cadastros/cadastro-padrao";
import { ExcluirSemUso } from "@/components/cadastros/excluir-sem-uso";
import { plural } from "@/lib/texto/plural";

/** Centros de custo no padrão: criar/editar/inativar/reativar, nome único na empresa, impacto antes de inativar. */
export function CentrosCustoTela() {
  return (
    <CadastroPadrao
      entidade="centros-custo"
      acoesLinha={(item, recarregar) => <ExcluirSemUso entidade="centros-custo" item={item} recarregar={recarregar} />}
      ajuda="Alocação das despesas (ex.: obra, frota, administrativo). Disponível em toda conta a pagar; na nota de compra, vem sugerido o último centro usado com o fornecedor."
      celula={(col, c) => {
        if (col === "uso") return c._count?.contasPagar ? plural(c._count.contasPagar, "conta", "contas") : "—";
        return undefined;
      }}
    />
  );
}
