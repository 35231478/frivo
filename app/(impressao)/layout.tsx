import { AreaSeguraDoCliente } from "@/components/public/area-segura";

/**
 * As telas de impressão da equipe (relatório da OS, recibo, proposta) ficam fora do painel e não têm o cabeçalho dele.
 * No iPhone com o app instalado, a barra de "Voltar" e "Imprimir" ficava embaixo do relógio e não dava para tocar: o
 * conteúdo começa depois da área segura, como nas páginas do cliente. No computador e no papel nada muda.
 */
export default function LayoutImpressao({ children }: { children: React.ReactNode }) {
  return <AreaSeguraDoCliente>{children}</AreaSeguraDoCliente>;
}
