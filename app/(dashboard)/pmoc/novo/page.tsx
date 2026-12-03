import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { PmocEditor } from "@/components/pmoc/pmoc-editor";
import { configPmoc } from "@/lib/pmoc-documento-server";
import { idsDaUrl, origemObraDaUrl } from "@/lib/projetos/sugestao";

export const metadata: Metadata = { title: "Novo PMOC" };

type Busca = { clienteId?: string; unidadeId?: string; equipamentoIds?: string; origemObra?: string; contratoId?: string };

export default async function NovoPmocPage({ searchParams }: { searchParams?: Promise<Busca> }) {
  const session = await exigirModuloNaPagina("pmoc"); // Loja de Módulos: desligado, redireciona e explica
  if (!pode(session?.user?.permissoes, "pmoc", "criar", session?.user?.role)) redirect("/pmoc");
  // O plano novo nasce com o texto técnico padrão DESTA empresa (ou o do sistema, se ela não tiver o seu)
  const config = await configPmoc(session!.user!.empresaId);
  // Projetos O-5 (PR D): a sugestão da obra entregue abre o plano com o cliente, o local e os equipamentos
  const sp = (await searchParams) ?? {};
  // O "Novo plano de manutenção" do contrato (anotação do dono, 30/11) abre com o cliente, o contrato e o local (quando é um só).
  // O editor confere o contrato na lista dos contratos DO CLIENTE e o servidor, ao salvar, confere a empresa.
  const [clienteId] = idsDaUrl(sp.clienteId), [unidadeId] = idsDaUrl(sp.unidadeId), [contratoId] = idsDaUrl(sp.contratoId);
  const daObra = clienteId ? { clienteId, unidadeId: unidadeId ?? "", equipamentoIds: idsDaUrl(sp.equipamentoIds), numero: origemObraDaUrl(sp.origemObra), contratoId: contratoId ?? "" } : null;
  return <div className="max-w-5xl mx-auto"><ProtegerSaida><PmocEditor config={config} daObra={daObra} /></ProtegerSaida></div>;
}
