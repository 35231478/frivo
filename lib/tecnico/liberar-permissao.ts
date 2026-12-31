/**
 * Onde liberar a câmera, a localização ou as notificações DEPOIS de negar: o navegador não pergunta de novo, e a tela
 * diz o caminho certo do aparelho (Android ou iPhone, na aba do navegador ou no app instalado).
 */
import { appInstalado } from "@/lib/push";

export type PermissaoDoCelular = "camera" | "localizacao" | "notificacoes";
export interface OndeAbriu { iphone: boolean; instalado: boolean }

const NOME: Record<PermissaoDoCelular, string> = { camera: "Câmera", localizacao: "Localização", notificacoes: "Notificações" };

export function comoLiberar(tipo: PermissaoDoCelular, { iphone, instalado }: OndeAbriu): string {
  const nome = NOME[tipo];
  if (iphone) {
    if (tipo === "notificacoes") return "Nos Ajustes do iPhone: Notificações › Frivo › Permitir Notificações.";
    if (tipo === "localizacao") return "Nos Ajustes do iPhone: Privacidade e Segurança › Serviços de Localização › Sites do Safari › Ao Usar o App.";
    return instalado ? "Feche o Frivo, abra de novo pelo ícone e toque em Permitir." : "Ao lado do endereço, no Safari: Ajustes do Site › Câmera › Permitir.";
  }
  if (!instalado) return `Toque no ícone ao lado do endereço: Permissões › ${nome} › Permitir.`;
  return tipo === "notificacoes" ? "Nas configurações do celular: Apps › Frivo › Notificações › Permitir."
    : `Nas configurações do celular: Apps › Frivo › Permissões › ${nome} › Permitir.`;
}

/** Onde o app está aberto agora (só no navegador) */
export function ondeAbriu(): OndeAbriu {
  if (typeof navigator === "undefined") return { iphone: false, instalado: false };
  return { iphone: /iPhone|iPad|iPod/.test(navigator.userAgent), instalado: appInstalado() };
}
