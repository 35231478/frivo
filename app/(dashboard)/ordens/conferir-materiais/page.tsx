import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { URL_MATERIAIS_A_CONFERIR } from "@/lib/materiais/regras";

export const metadata: Metadata = { title: "Conferir materiais" };
export const dynamic = "force-dynamic";

/**
 * OP M2 (18/12, decisão do Edione, padrão do Field): a conferência dos materiais é feita dentro da OS (painel Conferir e
 * aba Movimentações). A fila à parte saiu do menu; o endereço antigo (favoritos, links salvos) abre a lista de OS
 * filtrada "OS a conferir", a mesma fila. A lista confere a permissão e o escopo de quem abre.
 */
export default function ConferirMateriaisPage(): never {
  redirect(URL_MATERIAIS_A_CONFERIR);
}
