import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { PmocEditor } from "@/components/pmoc/pmoc-editor";
import { configPmoc } from "@/lib/pmoc-documento-server";
import { idsDaUrl, origemObraDaUrl } from "@/lib/projetos/sugestao";
import { prisma } from "@/lib/prisma";
import { dataISO, hojeISO } from "@/lib/pmoc";
import { vigenciaDoRascunho } from "@/lib/pmoc-do-contrato";

export const metadata: Metadata = { title: "Novo PMOC" };

type Busca = { clienteId?: string; unidadeId?: string; equipamentoIds?: string; origemObra?: string; contratoId?: string };

export default async function NovoPmocPage({ searchParams }: { searchParams?: Promise<Busca> }) {
  const session = await exigirModuloNaPagina("pmoc"); // Loja de Módulos: desligado, redireciona e explica
  if (!pode(session.user.permissoes, "pmoc", "criar", session.user.role)) redirect("/pmoc");
  // O plano novo nasce com o texto técnico padrão DESTA empresa (ou o do sistema, se ela não tiver o seu)
  const config = await configPmoc(session.user.empresaId);
  // Projetos O-5 (PR D): a sugestão da obra entregue abre o plano com o cliente, o local e os equipamentos
  const sp = (await searchParams) ?? {};
  // O "Novo plano de manutenção" do contrato (anotação do dono, 30/11) abre com o cliente, o contrato e o local (quando é um só).
  // O editor confere o contrato na lista dos contratos DO CLIENTE e o servidor, ao salvar, confere a empresa.
  const [clienteId] = idsDaUrl(sp.clienteId), [unidadeId] = idsDaUrl(sp.unidadeId), [contratoId] = idsDaUrl(sp.contratoId);
  // A vigência vem do contrato, com a mesma regra do "Criar planos para os locais" (anual, sem passar do fim do contrato)
  const contrato = clienteId && contratoId ? await prisma.contrato.findFirst({ where: { id: contratoId, empresaId: session.user.empresaId }, select: { dataInicio: true, dataFim: true } }) : null;
  const vigencia = contrato ? vigenciaDoRascunho({ dataInicio: dataISO(contrato.dataInicio)!, dataFim: dataISO(contrato.dataFim) }, hojeISO()) : null;
  const daObra = clienteId ? { clienteId, unidadeId: unidadeId ?? "", equipamentoIds: idsDaUrl(sp.equipamentoIds), numero: origemObraDaUrl(sp.origemObra), contratoId: contratoId ?? "", vigencia } : null;
  // Em tela cheia, como no Conta Azul: o título na barra; o X, o Cancelar e o Esc voltam para onde a pessoa estava
  return <TelaCheia titulo="Novo PMOC" lista="/pmoc"><ProtegerSaida><PmocEditor config={config} daObra={daObra} /></ProtegerSaida></TelaCheia>;
}
