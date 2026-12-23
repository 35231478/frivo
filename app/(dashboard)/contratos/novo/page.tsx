import type { Metadata } from "next";
import { categoriaPadraoDoContrato } from "@/lib/financeiro/plano-categorias-server";
import { ProtegerSaida } from "@/components/ui/proteger-saida";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { ContratoForm } from "@/components/forms/contrato-form";
import { catalogoServicosDoContrato } from "@/lib/contratos/itens-server";
import { prisma } from "@/lib/prisma";
import { rotuloDaJornada } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { contratoDoOrcamentoNaTela } from "@/lib/contratos/do-orcamento-server";
import { modeloParaDuplicar } from "@/lib/contratos/duplicar-server";

export const metadata: Metadata = { title: "Novo contrato" };

/**
 * Quem abre o formulário é quem pode criar contrato ("Contratos › criar") — a mesma permissão que
 * o POST /api/contratos exige. Sem ela, a pessoa preenchia as cinco abas e só descobria no 403.
 * OR-07: com ?orcamentoId=, o contrato abre preenchido com o orçamento aprovado (o que não serve abre vazio).
 * Item 5: com ?duplicar=, abre preenchido com outro contrato da empresa (o Duplicar da visualização).
 */
export default async function NovoContratoPage({ searchParams }: { searchParams: Promise<{ orcamentoId?: string; duplicar?: string }> }) {
  const session = await exigirModuloNaPagina("contratos"); // Loja de Módulos: desligado, redireciona e explica
  if (!pode(session.user.permissoes, "contratos", "criar", session.user.role)) redirect("/sem-permissao");
  const empresaId = session.user.empresaId;
  const { orcamentoId, duplicar } = await searchParams;
  const [horarioComercial, cfg, doOrcamento, catalogoServicos, modelo, categoriaPadrao] = await Promise.all([
    jornadaDaEmpresa(prisma, empresaId).then(rotuloDaJornada),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { orcamentoCobrancaMateriais: true } }),
    contratoDoOrcamentoNaTela(empresaId, orcamentoId, session.user),
    catalogoServicosDoContrato(empresaId),
    orcamentoId ? Promise.resolve(null) : modeloParaDuplicar(empresaId, duplicar),
    categoriaPadraoDoContrato(empresaId),
  ]);
  return (
    <Suspense>
      <ProtegerSaida texto={TEXTO_DESCARTAR_EDICOES}>
        <ContratoForm catalogoServicos={catalogoServicos} horarioComercial={horarioComercial} regraMateriaisEmpresa={cfg?.orcamentoCobrancaMateriais ?? "INCLUSO"} doOrcamento={doOrcamento} modelo={modelo} categoriaPadrao={categoriaPadrao} />
      </ProtegerSaida>
    </Suspense>
  );
}
