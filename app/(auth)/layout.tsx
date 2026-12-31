import { GuardarInstalacao } from "@/components/pwa/guardar-instalacao";

/** As telas de entrada (login, convite, senha): só guardam o pedido de instalação para a tela que vem depois */
export default function EntradaLayout({ children }: { children: React.ReactNode }) {
  return <><GuardarInstalacao />{children}</>;
}
