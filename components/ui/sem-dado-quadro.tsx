import { Lock } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** O desenho dos quatro casos de components/ui/sem-dado.tsx. As telas usam os componentes de lá, nunca este */
export type Marcas = { [marca: `data-${string}`]: string | number | boolean | undefined };
export function Quadro({ caso, icone: Icone, titulo, texto, acao, compacto, alerta, zero, marcas }: {
  caso: "primeira-vez" | "sem-resultado" | "sem-permissao" | "erro"; icone: ComponentType<{ className?: string }>;
  titulo: ReactNode; texto?: ReactNode; acao?: ReactNode; compacto?: boolean; alerta?: boolean; zero?: boolean; marcas?: Marcas;
}) {
  const vazia = caso === "primeira-vez" || caso === "sem-resultado";
  return (
    <div
      className={cn("flex flex-col items-center text-center", compacto ? "gap-1 py-3 px-3" : "gap-1.5 py-10 px-6")}
      role={alerta ? "alert" : undefined} data-sem-dado={caso} data-lista-vazia={vazia || undefined} {...marcas}
    >
      {zero && <span className="w-12 h-12 mb-1 rounded-full bg-surface-page border border-surface-border flex items-center justify-center text-lg font-semibold text-ink-muted">0</span>}
      {!compacto && !zero && <Icone className={cn("w-8 h-8 mb-1", alerta ? "text-atrasado" : "text-ink-subtle")} aria-hidden />}
      <p className={cn("text-sm", compacto ? "text-ink-muted" : "font-medium text-ink")}>{titulo}</p>
      {texto && <p className="text-xs text-ink-muted max-w-sm">{texto}</p>}
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  );
}

export const BOTAO = "btn-secondary inline-flex items-center gap-1.5";

/** Quem libera o acesso, em cada lugar */
export const QUEM_LIBERA = {
  sistema: "O administrador da empresa libera o acesso em Configurações.",
  portal: "O responsável pelo portal na empresa libera o acesso.",
  app: "O escritório libera o acesso.",
};
/** 3. Sem permissão: o que a pessoa não pode ver ("os contratos") e quem libera. `frase`: quando a recusa é de outra ação */
export function SemPermissao({ oque, frase, onde = "sistema", compacto, ...marcas }: { oque: string; frase?: string; onde?: keyof typeof QUEM_LIBERA; compacto?: boolean } & Marcas) {
  return <Quadro caso="sem-permissao" icone={Lock} titulo={frase ?? `Sem permissão para ver ${oque}.`} texto={QUEM_LIBERA[onde]} compacto={compacto} marcas={marcas} />;
}
