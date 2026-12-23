import { cookies } from "next/headers";
import { FaixaIbsCbs } from "@/components/fiscal/faixa-ibscbs";
import { COOKIE_AVISO_IBSCBS } from "@/lib/nfse/aviso-ibscbs-fechado";

/**
 * O aviso fino no topo (como o do Conta Azul): aparece enquanto faltar algum dado do IBS/CBS e a empresa
 * tiver NFS-e configurada. Some sozinho quando os dois dados são salvos em Configurações › Dados fiscais.
 * Quem fecha só vê de novo em 7 dias (cookie com validade); a pendência continua em Dados fiscais.
 */
export async function AvisoIbsCbs() {
  const jar = await cookies().catch(() => null);
  if (jar?.get(COOKIE_AVISO_IBSCBS)?.value) return null;
  return <FaixaIbsCbs />;
}
