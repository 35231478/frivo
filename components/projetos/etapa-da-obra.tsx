import { textoObraCompleto, textoObraEtapa, type ObraDaVisita } from "@/lib/projetos/obra-da-visita";

/** D-58: a linha pequena com a etapa, nas listas. `soEtapa`: a lista já mostra o número da obra ao lado do da OS */
export function EtapaDaObra({ obra, soEtapa = false }: { obra: ObraDaVisita; soEtapa?: boolean }) {
  return (
    <span className="block truncate text-[11px] leading-4 text-ink-muted" title={textoObraCompleto(obra)} data-etapa-da-obra>
      {soEtapa ? obra.etapa : textoObraEtapa(obra)}
    </span>
  );
}
