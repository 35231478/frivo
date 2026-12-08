import { auth } from "@/lib/auth";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { AppColaboradorClient } from "@/components/equipes/app-colaborador-client";
import { configuracaoDaConversa } from "@/lib/chat/identidade-servidor";
import { configuracaoDosSetores } from "@/lib/chat/setores-servidor";
import { paraEdicao } from "@/lib/chat/setores";
import { temModulo } from "@/lib/modulos/servidor";
import { configConversaOs } from "@/lib/chat/conversa-os-servidor";

/**
 * Configurações › Pessoas e acesso › App do colaborador (D12: saiu de Equipes). As permissões e autorizações do
 * app do técnico, por empresa. A página de Configurações já conferiu "Configurações › Gerenciar" antes de montar.
 */
export async function TelaAppColaborador() {
  const session = await auth();
  const empresaId = session!.user!.empresaId;
  const [config, conversa, setores, appLigado, mapaLigado, conversaOs] = await Promise.all([
    carregarConfigApp(empresaId), configuracaoDaConversa(empresaId), configuracaoDosSetores(empresaId),
    // Loja de Módulos: a tela fica (as Conversas são do núcleo e do WhatsApp); as opções do app dão lugar ao aviso
    temModulo(empresaId, "app-tecnico"), temModulo(empresaId, "mapa"),
    // A26: a conversa da OS entre as equipes (ligada e os dias até ficar só para leitura)
    configConversaOs(empresaId),
  ]);
  return <AppColaboradorClient inicial={config} conversaInicial={conversa} setoresIniciais={paraEdicao(setores)} appLigado={appLigado} mapaLigado={mapaLigado} conversaOsInicial={conversaOs} />;
}
