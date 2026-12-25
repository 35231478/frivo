import type { Metadata } from "next";
import { Suspense } from "react";
import { FrivoLogo } from "@/components/layout/frivo-logo";
import { ConfirmarEmailForm } from "@/components/auth/confirmar-email-form";

export const metadata: Metadata = { title: "Confirmar e-mail" };

/** Novo e-mail de login (Configurações › Usuários): a pessoa confirma pelo link mandado a ele (72 horas, uso único). */
export default function ConfirmarEmailPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-surface-page">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-8"><FrivoLogo size="lg" variant="dark" /></div>
        <div className="bg-white rounded-card shadow-card p-8 border border-surface-border">
          <Suspense fallback={<div className="text-sm text-ink-muted">Carregando…</div>}>
            <ConfirmarEmailForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
