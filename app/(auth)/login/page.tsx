import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { FrivoLogo } from "@/components/layout/frivo-logo";
import { anoBR } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import { FundoDoLogin } from "@/components/auth/fundo-do-login";
import { FAIXA } from "@/lib/login/fundo-do-dia";
import { LimparCachesDaSessao } from "@/components/pwa/limpar-caches-da-sessao";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    // O fundo do dia (public/login/): o formulário vem primeiro, a foto entra depois com fade; sem ela, o fundo limpo
    <FundoDoLogin>
        <LimparCachesDaSessao app />
        <div className={cn("flex flex-col items-center mb-8", FAIXA)} data-faixa-login>
          <FrivoLogo size="lg" variant="dark" />
          <p className="text-ink-muted text-sm text-center mt-4">
            Gestão para empresas de climatização e refrigeração
          </p>
        </div>

        <div className="bg-white rounded-card shadow-card group-data-[com-foto]:shadow-elevated p-8 border border-surface-border">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-ink">Entrar na sua conta</h2>
            <p className="text-sm text-ink-muted mt-1">Painel de gestão e app do colaborador</p>
          </div>
          <Suspense fallback={<div className="text-sm text-ink-muted">Carregando…</div>}>
            <LoginForm />
          </Suspense>
        </div>

        <p className={cn("text-center text-xs text-ink-muted mt-6 mx-auto w-fit", FAIXA)} data-faixa-login>
          © {anoBR()} Frivo · by Termofrio
        </p>
    </FundoDoLogin>
  );
}
