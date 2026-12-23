"use client";

import type { ReactNode } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFiltrosFavoritos } from "@/components/listagem/gaveta-filtros";
import { SalvarPersonalizado } from "@/components/financeiro/relatorios-personalizados";

/** A chave dos favoritos dos relatórios (a mesma rota das preferências: "filtros:relatorios", uma lista de ids, por usuário) */
export const TELA_FAVORITOS_RELATORIOS = "relatorios";

/**
 * A estrela do relatório: marca ou tira o relatório da aba Favoritos de Relatórios. A mesma da lista (mesma chave e mesma
 * gravação), para favoritar de dentro do relatório aberto, sem voltar à lista.
 */
export function EstrelaRelatorio({ id, nome, favorito, alternar }: { id: string; nome: string; favorito: boolean; alternar: (id: string) => void }) {
  return (
    <button type="button" onClick={() => alternar(id)} aria-pressed={favorito} data-favoritar-relatorio={id}
      aria-label={favorito ? `Tirar ${nome} dos favoritos` : `Marcar ${nome} como favorito`}
      title={favorito ? "Tirar dos favoritos" : "Favorito: fica na aba Favoritos de Relatórios"}
      className="p-1.5 -m-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors shrink-0">
      <Star className={cn("w-4 h-4", favorito && "fill-atencao text-atencao")} aria-hidden />
    </button>
  );
}

/** O título do relatório aberto com a estrela e o Salvar filtros (aba Personalizados) ao lado */
export function TituloComEstrela({ id, nome, children }: { id: string; nome: string; children: ReactNode }) {
  const { favoritos, alternar } = useFiltrosFavoritos(TELA_FAVORITOS_RELATORIOS);
  return (
    // No celular o Salvar filtros vai para a linha de baixo: ao lado, ele quebrava em duas e espremia o título
    <div className="flex items-center gap-1.5 min-w-0 max-sm:flex-wrap" data-titulo-relatorio={id}>
      <div className="flex items-center gap-1.5 min-w-0 max-sm:basis-full">
        {children}
        <EstrelaRelatorio id={id} nome={nome} favorito={favoritos.includes(id)} alternar={alternar} />
      </div>
      <span className="ml-1.5 max-sm:ml-0 max-sm:my-1"><SalvarPersonalizado nome={nome} /></span>
    </div>
  );
}
