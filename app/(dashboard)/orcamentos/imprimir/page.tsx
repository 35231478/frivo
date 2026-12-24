import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { orcamentoCancelado } from "@/lib/publico/cancelado";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";
import { anexosDoDocumento, INCLUDE_DOCUMENTO_ORCAMENTO } from "@/lib/orcamentos/documento-server";
import { idsParaImprimir } from "@/lib/orcamentos/imprimir-lote";
import { rotuloEquipamentoCoberto } from "@/lib/equipamento-descricao";
import { OrcamentoDocumento } from "@/components/orcamento/orcamento-documento";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";
import { EstiloFolha } from "@/components/documento/estilo-documento";
import { AutoPrint } from "@/components/orcamento/auto-print";

export const metadata: Metadata = { title: { absolute: "Orçamentos e vendas" } };

/** Imprimir os marcados na lista: o mesmo documento do cliente, cada um começando na sua folha */
export default async function ImprimirOrcamentosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ids = idsParaImprimir((await searchParams).ids);
  const { user } = await exigirModuloNaPagina("orcamentos");
  const lidos = ids.length
    ? await prisma.orcamento.findMany({ where: comEscopo({ id: { in: ids }, empresaId: user.empresaId }, filtroOrcamentos(user)), include: INCLUDE_DOCUMENTO_ORCAMENTO })
    : [];
  const naOrdem = ids.flatMap((id) => lidos.filter((o) => o.id === id));
  const cancelados = naOrdem.filter((o) => orcamentoCancelado(o.status));
  const presos = naOrdem.filter((o) => !orcamentoCancelado(o.status) && travaDoDesconto(o));
  const documentos = naOrdem.filter((o) => !orcamentoCancelado(o.status) && !travaDoDesconto(o));
  const idsEquip = [...new Set(documentos.flatMap((o) => (o.tipo === "PROPOSTA_CONTRATO" ? o.equipamentosCobertos : [])))];
  const equipamentos = new Map((idsEquip.length
    ? await prisma.equipamento.findMany({
        where: { id: { in: idsEquip }, empresaId: user.empresaId },
        select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true } } },
      })
    : []).map((e) => [e.id, { id: e.id, rotulo: rotuloEquipamentoCoberto(e) }]));

  return (
    <div data-imprimir-orcamentos>
      <EstiloFolha />
      {!documentos.length && <p className="py-12 text-center text-sm text-ink">Nenhum documento para imprimir</p>}
      {cancelados.length > 0 && (
        <p className="mb-4 text-center text-sm text-atencao-texto print:hidden" data-fora-da-impressao>Fora da impressão, por estarem cancelados: {cancelados.map((o) => o.codigo).join(", ")}</p>
      )}
      {presos.length > 0 && (
        <p className="mb-4 text-center text-sm text-atencao-texto print:hidden" data-fora-pelo-desconto>Fora da impressão, pelo desconto sem aprovação: {presos.map((o) => o.codigo).join(", ")}</p>
      )}
      {documentos.map((o, i) => (
        <div key={o.id} data-documento={o.codigo} data-folhas
          /* largura-propria: impressão: a folha do documento (lib/layout/largura-conteudo.ts) */ className={`max-w-4xl mx-auto mb-6 bg-white p-6 md:p-10 rounded-2xl shadow-card print:mb-0 print:shadow-none print:rounded-none print:p-0 ${i ? "print:break-before-page" : ""}`}>
          {o.tipo === "PROPOSTA_CONTRATO" ? (
            <PropostaDocumento orcamento={o} empresa={o.empresa} cliente={o.cliente} responsavelTecnico={o.responsavelTecnico}
              equipamentos={o.equipamentosCobertos.flatMap((id) => equipamentos.get(id) ?? [])} />
          ) : (
            <OrcamentoDocumento orcamento={o} empresa={o.empresa} cliente={o.cliente} anexos={anexosDoDocumento(o.anexos, `/api/orcamentos/${o.id}/anexos`)} />
          )}
        </div>
      ))}
      {documentos.length > 0 && <AutoPrint />}
    </div>
  );
}
