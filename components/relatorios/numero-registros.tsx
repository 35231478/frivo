import Link from "next/link";
import { cn } from "@/lib/utils";

/** Um número do relatório que abre os registros dele (lib/relatorios/registros.ts). Zero ou sem lista: só o texto */
export function NumeroRegistros({ href, valor, texto, className }: { href: string | null | undefined; valor: number | null | undefined; texto: string; className?: string }) {
  if (!href || !valor) return <>{texto}</>;
  return (
    <Link href={href} prefetch={false} title="Ver registros" aria-label={`${texto}. Ver registros`} data-ver-registros
      className={cn("tabular-nums [font:inherit] text-inherit hover:text-primary-700 hover:underline focus-visible:underline", className)}>
      {texto}
    </Link>
  );
}
