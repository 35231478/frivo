import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * O endereço dos documentos de um local, sem busca na URL: o login do portal devolve a pessoa só ao caminho
 * (lib/portal/senha-provisoria). Vem da etiqueta do equipamento. O local que não é do contato é ignorado pela tela.
 */
export default async function DocumentosDoLocal({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/portal/documentos?local=${encodeURIComponent((await params).id)}`);
}
