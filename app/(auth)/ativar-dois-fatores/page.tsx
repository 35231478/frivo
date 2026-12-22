import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { FrivoLogo } from "@/components/layout/frivo-logo";
import { AtivarDoisFatoresObrigatorio } from "@/components/auth/ativar-dois-fatores-obrigatorio";
import { ativacaoPendente } from "@/lib/acesso/dois-fatores-obrigatorio";
import { ROTA_INICIO } from "@/lib/inicio/rota";

export const metadata: Metadata = { title: "Verificação em duas etapas" };

/**
 * Verificação em duas etapas exigida pelo perfil de acesso (lib/acesso/dois-fatores-obrigatorio): o middleware e as
 * páginas trazem para cá quem tem um perfil que exige o 2FA e ainda não ligou. Sem a pendência, volta ao trabalho.
 */
export default async function AtivarDoisFatoresPage() {
  const session = await auth();
  if (!session) redirect("/login");
  const pendente = ativacaoPendente(session.user);
  // Já ligada (em outro aparelho) ou a exigência saiu do perfil, mas o cookie ainda tem a marca: voltar ao início agora
  // daria volta (o middleware lê o cookie e traz para cá). A tela regrava o cookie e então segue
  const cookieDesatualizado = session.user.acessoMudou === true;
  if (!pendente && !cookieDesatualizado) redirect(ROTA_INICIO);
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-surface-page">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-8"><FrivoLogo size="lg" variant="dark" /></div>
        <div className="bg-white rounded-card shadow-card p-6 sm:p-8 border border-surface-border">
          <AtivarDoisFatoresObrigatorio nome={session.user.name ?? ""} destino={ROTA_INICIO} cookieDesatualizado={cookieDesatualizado} pendente={pendente} />
        </div>
      </div>
    </div>
  );
}
