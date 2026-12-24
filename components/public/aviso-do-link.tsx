import { Mail, Phone } from "lucide-react";
import type { EmpresaDoLink } from "@/lib/publico/empresa-do-link";
import { linkTelefone } from "@/lib/tecnico/topo-os";
import { formatarTelefone } from "@/lib/utils";

const CONTATO = "inline-flex min-h-[44px] max-w-full items-center justify-center gap-2 rounded-lg border border-surface-border bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-alt";

/**
 * A página de um link público que não abre o documento (vencido, cancelado, indisponível): o que houve e o que fazer.
 * Com a empresa (token que existe), mostra também de quem é o link e o contato. Nunca o documento nem o cliente.
 */
export function AvisoDoLink({ icone, titulo, texto, empresa, ...marcas }: {
  icone: React.ReactNode; titulo: string; texto: string; empresa?: EmpresaDoLink | null;
} & { [marca: `data-${string}`]: boolean }) {
  const tel = linkTelefone(empresa?.telefone);
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center" {...marcas}>
      {empresa && (
        <div className="mb-8 flex flex-col items-center gap-2" data-link-empresa>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {empresa.logo && <img src={empresa.logo} alt="" className="h-14 w-auto max-w-[200px] object-contain" />}
          <p className="font-display font-semibold text-ink">{empresa.nome}</p>
        </div>
      )}
      {icone}
      <h1 className="text-xl font-bold text-ink">{titulo}</h1>
      <p className="text-sm text-ink-muted mt-2 max-w-sm">{texto}</p>
      {empresa && (tel || empresa.email) && (
        <div className="mt-5 flex max-w-full flex-wrap justify-center gap-2" data-link-contato>
          {tel && <a href={tel} className={CONTATO}><Phone className="h-4 w-4 shrink-0" aria-hidden /> {formatarTelefone(empresa.telefone!)}</a>}
          {empresa.email && <a href={`mailto:${empresa.email}`} className={CONTATO}><Mail className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{empresa.email}</span></a>}
        </div>
      )}
    </main>
  );
}
