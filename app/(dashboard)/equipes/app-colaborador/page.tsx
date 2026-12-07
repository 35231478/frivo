import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { AppColaboradorClient } from "@/components/equipes/app-colaborador-client";
import { configuracaoDaConversa } from "@/lib/chat/identidade-servidor";
import { configuracaoDosSetores } from "@/lib/chat/setores-servidor";
import { paraEdicao } from "@/lib/chat/setores";
import { temModulo } from "@/lib/modulos/servidor";
import { configConversaOs } from "@/lib/chat/conversa-os-servidor";

export const metadata: Metadata = { title: "App do colaborador" };

/**
 * App do colaborador: as permissões/autorizações do app do técnico, por empresa (global, igual para
 * todos os colaboradores). Só quem configura (Configurações › gerenciar) edita — o técnico nunca vê
 * esta tela (o modo técnico o confina ao /tecnico). Multiempresa: tudo por empresaId.
 */
export default async function AppColaboradorPage() {
  const session = await auth();
  const u = session!.user!;
  if (!pode(u.permissoes, "configuracoes", "gerenciar", u.role)) redirect("/sem-permissao");
  const [config, conversa, setores, appLigado, mapaLigado, conversaOs] = await Promise.all([
    carregarConfigApp(u.empresaId), configuracaoDaConversa(u.empresaId), configuracaoDosSetores(u.empresaId),
    // Loja de Módulos: a tela fica (as Conversas são do núcleo e do WhatsApp); as opções do app dão lugar ao aviso
    temModulo(u.empresaId, "app-tecnico"), temModulo(u.empresaId, "mapa"),
    // A26: a conversa da OS entre as equipes (ligada e os dias até ficar só para leitura)
    configConversaOs(u.empresaId),
  ]);
  return <AppColaboradorClient inicial={config} conversaInicial={conversa} setoresIniciais={paraEdicao(setores)} appLigado={appLigado} mapaLigado={mapaLigado} conversaOsInicial={conversaOs} />;
}
