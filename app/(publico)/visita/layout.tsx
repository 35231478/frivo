import { METADATA_NEUTRA } from "@/lib/publico/previa";
import { AreaSeguraDoCliente } from "@/components/public/area-segura";

export const metadata = METADATA_NEUTRA;

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AreaSeguraDoCliente>{children}</AreaSeguraDoCliente>;
}
