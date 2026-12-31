import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode, rotaInternaSegura } from "@/lib/permissoes";
import { TelaCheia } from "@/components/ui/tela-cheia";
import { EquipamentoForm } from "@/components/forms/equipamento-form";

export const metadata: Metadata = { title: "Novo equipamento" };

export default async function NovoEquipamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ unidadeId?: string; clienteId?: string; de?: string; pmocId?: string }>;
}) {
  const { unidadeId, clienteId, de, pmocId } = await searchParams;
  const session = await exigirModuloNaPagina("equipamentos");
  // Sem permissão de criar: volta para a listagem (o botão "Novo" já fica oculto).
  if (!pode(session.user.permissoes, "equipamentos", "criar", session.user.role)) redirect("/equipamentos");
  // Em tela cheia, como no Conta Azul: o título na barra; o X, o Cancelar e o Esc voltam para onde a pessoa estava
  // (sem origem, para a tela de onde o cadastro foi pedido ou para a lista)
  return (
    <TelaCheia titulo="Novo equipamento" lista={rotaInternaSegura(de) ?? "/equipamentos"}>
      <ProtegerSaida><EquipamentoForm unidadeIdFixo={unidadeId} clienteIdInicial={clienteId} voltar={de} pmocId={pmocId} /></ProtegerSaida>
    </TelaCheia>
  );
}
