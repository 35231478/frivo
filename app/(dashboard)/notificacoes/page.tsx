import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { listarNotificacoes } from "@/lib/notificacoes/servidor";
import { CentralNotificacoes } from "@/components/notificacoes/central-notificacoes";

export const metadata: Metadata = { title: "Notificações" };

/** A Central de notificações (padrão Field): todas as notificações da própria pessoa, sem permissão de módulo. */
export default async function NotificacoesPage() {
  const { user } = await exigirSessao();
  return <CentralNotificacoes inicial={await listarNotificacoes({ empresaId: user.empresaId, usuarioId: user.id! })} />;
}
