import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { rotaInicialDoUsuario } from "@/lib/inicio/servidor";

export const dynamic = "force-dynamic";

/**
 * "Início": não tem tela — decide a tela inicial da pessoa (lib/inicio) e vai para lá. É para cá que apontam o
 * login, a troca de senha, o "/" de quem já entrou, o "Início" da trilha e do rodapé do celular e o app instalado.
 * Fica fora do layout do painel (nada para desenhar) e o middleware já trouxe quem não tem sessão ao login.
 */
export default async function InicioPage() {
  const session = await auth();
  if (!session) redirect("/sessao-encerrada");
  redirect(await rotaInicialDoUsuario(session.user));
}
