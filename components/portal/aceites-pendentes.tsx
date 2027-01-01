import Link from "next/link";
import { ChevronDown, ClipboardCheck } from "lucide-react";
import { caminhoPublicoAceite, rotuloDaPendencia, tituloDasPendencias, type PendenciaAceite } from "@/lib/os/aceite";

/**
 * Portal do cliente: os serviços concluídos que ainda esperam a confirmação dele, em destaque, com
 * o botão de confirmar ao lado de cada um. `obrigatorio`: a empresa pede a confirmação antes de um
 * novo chamado (o texto avisa; a saída de emergência fica no formulário do chamado).
 */
/**
 * Mais de um serviço a confirmar e a confirmação não é obrigatória: uma linha, que abre no toque. Os cartões tomavam a
 * primeira tela do celular, e o formulário do chamado começava abaixo dela (quem tem vários locais junta vários).
 */
export function AceitesPendentesRecolhidos({ pendencias }: { pendencias: PendenciaAceite[] }) {
  if (pendencias.length < 2) return <AceitesPendentes pendencias={pendencias} />;
  return (
    <details className="group bg-atencao-claro border border-atencao/30 rounded-card" data-aceites-pendentes={pendencias.length}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-semibold text-atencao-texto [&::-webkit-details-marker]:hidden" data-abrir-aceites-pendentes>
        <ClipboardCheck className="w-5 h-5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{tituloDasPendencias(pendencias.length)}</span>
        <ChevronDown className="w-4 h-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4"><ListaDosAceites pendencias={pendencias} /></div>
    </details>
  );
}

export function AceitesPendentes({ pendencias, obrigatorio = false }: { pendencias: PendenciaAceite[]; obrigatorio?: boolean }) {
  if (!pendencias.length) return null;
  return (
    <section className="bg-atencao-claro border border-atencao/30 rounded-card p-4 sm:p-5 space-y-3" data-aceites-pendentes={pendencias.length} aria-label="Serviços aguardando confirmação">
      <div>
        <h2 className="text-base font-bold text-atencao-texto flex items-center gap-2"><ClipboardCheck className="w-5 h-5" aria-hidden /> {tituloDasPendencias(pendencias.length)}</h2>
        <p className="text-sm text-ink mt-0.5" data-aceites-texto>
          {obrigatorio ? "Confirme os serviços abaixo antes de abrir um novo chamado." : "Veja o relatório e confirme o recebimento."}
        </p>
      </div>
      <ListaDosAceites pendencias={pendencias} />
    </section>
  );
}

function ListaDosAceites({ pendencias }: { pendencias: PendenciaAceite[] }) {
  return (
    <ul className="space-y-2">
      {pendencias.map((p) => (
        <li key={p.osId} className="bg-white border border-surface-border rounded-lg px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap" data-aceite-pendente={p.osId}>
          <span className="text-sm font-medium text-ink min-w-0 break-words">{rotuloDaPendencia(p)}</span>
          <Link href={caminhoPublicoAceite(p.token)} data-confirmar-pendente
            className="inline-flex items-center gap-1.5 bg-primary-500 hover:bg-primary-600 text-white text-sm font-semibold px-3 py-2 max-md:min-h-[44px] rounded-lg shrink-0">
            Ver e confirmar
          </Link>
        </li>
      ))}
    </ul>
  );
}
