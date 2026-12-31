import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { modulosDesligados, temModulo } from "@/lib/modulos/servidor";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { Avisos } from "@/components/ui/avisos";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { JaFeitaClient } from "@/components/os/ja-feita/ja-feita-client";

export const metadata: Metadata = { title: "Serviço já feito" };

/**
 * OS do que já foi feito, pelo app do técnico: a mesma tela do escritório, com as travas da Nova OS do app. Quem usa o app
 * e também o escritório registra pela tela do escritório.
 */
export default async function ServicoJaFeitoNoAppPage() {
  const session = await auth();
  if (!session) redirect("/sessao-encerrada");
  const u = session.user;
  if (!emModoTecnico(u)) redirect("/ordens/ja-feita");
  const [comApp, comIa, desligados, config, tecnico] = await Promise.all([
    temModulo(u.empresaId, "app-tecnico"), temModulo(u.empresaId, MODULO_IA), modulosDesligados(u.empresaId), carregarConfigApp(u.empresaId), tecnicoDaSessao(session),
  ]);
  if (!pode(u.permissoes, "ordens", "criar", u.role) || !comApp || !comIa || !tecnico || !config.exibirDadosCliente) redirect("/tecnico");
  return (
    <PermissoesProvider role={u.role} permissoes={u.permissoes} usuarioId={u.id} empresaId={u.empresaId}>
      <ModulosProvider desligados={[...desligados]}>
        <Avisos />
        <JaFeitaClient app />
      </ModulosProvider>
    </PermissoesProvider>
  );
}
