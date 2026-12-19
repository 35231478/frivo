import { METADATA_NEUTRA } from "@/lib/publico/previa";

/** G5: link público que vai para fora da empresa: nada do Frivo na aba nem na prévia (cada página põe a empresa) */
export const metadata = METADATA_NEUTRA;

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
