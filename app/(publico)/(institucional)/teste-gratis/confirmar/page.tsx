import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ConfirmarCadastro } from "@/components/cadastro-publico/confirmar-cadastro";
import { cadastroPublicoLigado } from "@/lib/cadastro-publico/servidor";

export const metadata: Metadata = { title: "Confirmar cadastro", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** O link do e-mail de confirmação do cadastro público: cria a senha e entra (lib/cadastro-publico/servidor). */
export default function ConfirmarCadastroPage() {
  if (!cadastroPublicoLigado()) notFound();
  return (
    <div className="mx-auto max-w-md px-5 py-10 sm:py-14">
      <div className="rounded-card border border-surface-border bg-white p-6 shadow-card sm:p-8">
        <Suspense fallback={<div className="text-sm text-ink-muted">Carregando…</div>}>
          <ConfirmarCadastro />
        </Suspense>
      </div>
    </div>
  );
}
