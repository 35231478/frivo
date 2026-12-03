import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalEntrada } from "@/components/portal/portal-entrada";
import { PortalDefinirSenhaForm } from "@/components/portal/portal-definir-senha-form";

export const metadata: Metadata = { title: "Portal do cliente — Criar nova senha" };
export const dynamic = "force-dynamic";

/** UX-5 (Y13): destino do link do e-mail de "Esqueci minha senha" do portal. */
export default function PortalDefinirSenhaPage() {
  return (
    <PortalEntrada>
      <Suspense fallback={<div className="text-sm text-ink-muted">Carregando…</div>}>
        <PortalDefinirSenhaForm />
      </Suspense>
    </PortalEntrada>
  );
}
