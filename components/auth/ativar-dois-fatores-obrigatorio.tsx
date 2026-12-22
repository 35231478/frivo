"use client";

import { useEffect } from "react";
import { signOut } from "next-auth/react";
import { ShieldCheck } from "lucide-react";
import { DoisFatores } from "@/components/perfil/dois-fatores";
import { SincronizarAcesso } from "@/components/acesso/sincronizar-acesso";
import { Avisos } from "@/components/ui/avisos";

/**
 * A ativação obrigatória do 2FA (o perfil de acesso exige): o MESMO passo a passo de Meu perfil › Segurança (senha,
 * QR code, 1º código, códigos de recuperação). Guardados os códigos, segue para o trabalho (`destino`), com a página
 * recarregada: o cookie já sai da rota sem a marca, e o portão do middleware deixa passar.
 *
 * `cookieDesatualizado`: a exigência foi ligada depois do login; o cookie é regravado aqui (SincronizarAcesso), e a
 * partir dele as APIs do sistema também respondem "ligue a verificação" até ligar.
 *
 * `pendente` falso (ligou em outro aparelho, ou a exigência saiu do perfil) com o cookie ainda marcado: regrava o
 * cookie (lendo a sessão) e segue para o trabalho, sem o vaivém com o middleware.
 */
export function AtivarDoisFatoresObrigatorio({ nome, destino, cookieDesatualizado, pendente = true }: {
  nome: string; destino: string; cookieDesatualizado: boolean; pendente?: boolean;
}) {
  useEffect(() => {
    if (pendente) return;
    void fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" }).finally(() => window.location.assign(destino));
  }, [pendente, destino]);
  if (!pendente) return <p className="text-sm text-ink-muted text-center" data-2fa-seguindo>Verificação em duas etapas em dia. Abrindo o Frivo…</p>;
  return (
    <div className="space-y-5" data-ativar-2fa-obrigatoria>
      <Avisos />
      <SincronizarAcesso mudou={cookieDesatualizado} />
      <div className="flex items-start gap-3">
        <ShieldCheck className="w-6 h-6 text-primary-600 shrink-0" aria-hidden />
        <div>
          <h1 className="text-lg font-semibold text-ink">Ligue a verificação em duas etapas</h1>
          <p className="text-sm text-ink-muted mt-1">
            {nome ? `${nome.split(" ")[0]}, o` : "O"} seu perfil de acesso exige o código do celular, além da senha, para entrar no Frivo.
          </p>
        </div>
      </div>
      <DoisFatores aoConcluir={() => window.location.assign(destino)} />
      <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} className="w-full min-h-[44px] text-sm font-semibold text-ink-muted hover:text-ink" data-sair>
        Sair
      </button>
    </div>
  );
}
