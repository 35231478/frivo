import type { Metadata } from "next";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { notFound, redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { EquipamentoForm } from "@/components/forms/equipamento-form";
import { whereOsDoEquipamento } from "@/lib/equipamento-os";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { urlQrDoEquipamento } from "@/lib/equipamento/qr";

export const metadata: Metadata = { title: "Editar equipamento" };

export default async function EditarEquipamentoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string; de?: string }> }) {
  const { id } = await params;
  const { aba, de } = await searchParams;
  const session = await exigirModuloNaPagina("equipamentos");
  const empresaId = session!.user!.empresaId;
  // EQP-01: a aba QR Code saiu da edição; o link antigo abre a ficha com o "QR Code" já aberto
  if (aba === "qrcode") redirect(urlQrDoEquipamento(id));
  // Sem permissão de editar: abre o perfil (ficha técnica + histórico), que é somente leitura.
  if (!pode(session!.user!.permissoes, "equipamentos", "editar", session!.user!.role)) redirect(`/equipamentos/${id}`);

  const equipamento = await prisma.equipamento.findFirst({
    where: { id, empresaId },
    include: {
      unidade: {
        include: { cliente: { select: { id: true, nome: true, nomeFantasia: true } } },
      },
      qrcode: { select: { id: true, codigo: true } },
      tipoEquipamento: { select: { id: true, nome: true, chaveEnum: true } },
      // T3 (17): a condensadora a que ele está ligado (o "Ligada a" mostra mesmo se ela estiver em outro endereço)
      ligadaA: { select: { id: true, nome: true, marca: true, modelo: true, localizacao: true, tipo: true, tipoEquipamento: { select: { nome: true } } } },
    },
  });
  if (!equipamento) notFound();

  // "Última manutenção" (só leitura): a conclusão mais recente entre as OS do equipamento, pelo mesmo critério da ficha
  // (ligação direta, lista da atividade e serviço adicional). A lista de OS fica na ficha, aba Atendimento (EQ M6).
  const ultima = await prisma.ordemServico.findFirst({
    where: { AND: [whereOsDoEquipamento(empresaId, id, filtroOrdens(session!.user)), { status: "CONCLUIDA", dataConclusao: { not: null } }] },
    orderBy: { dataConclusao: "desc" },
    select: { dataConclusao: true },
  });

  return (
    <div className="max-w-4xl mx-auto">
      <ProtegerSaida><EquipamentoForm initialData={{ ...equipamento, ultimaManutencao: ultima?.dataConclusao ?? null }} abaInicial={aba} voltar={de} /></ProtegerSaida>
    </div>
  );
}
