import { METADATA_NEUTRA } from "@/lib/publico/previa";
import { AreaSeguraDoCliente } from "@/components/public/area-segura";

/** G5: link público que vai para fora da empresa: nada do Frivo na aba nem na prévia (cada página põe a empresa) */
export const metadata = METADATA_NEUTRA;

/** G7: no iPhone, nada embaixo do relógio nem do indicador de início */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AreaSeguraDoCliente>{children}</AreaSeguraDoCliente>;
}
