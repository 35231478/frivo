import { temModulo } from "@/lib/modulos/servidor";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { rotuloEquipamentoCoberto } from "@/lib/equipamento-descricao";
import { precosDaTabelaDoCliente } from "@/lib/precos/trava-tabela-server";
import { noEscopo } from "@/lib/escopo/proprios-server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { prisma } from "@/lib/prisma";
import { OrcamentoDocumento } from "@/components/orcamento/orcamento-documento";
import { anexosDoDocumento, INCLUDE_DOCUMENTO_ORCAMENTO, SELECT_RELATORIO_CLIENTE_OS } from "@/lib/orcamentos/documento-server";
import { PropostaDocumento } from "@/components/orcamento/proposta-documento";
import { AcoesEnvio } from "@/components/orcamento/acoes-envio";
import { OpcoesDocumento } from "@/components/orcamento/opcoes-documento";
import { motivoOpcoesTravadas } from "@/lib/orcamentos/documento-opcoes";
import { ConverterContrato } from "@/components/orcamento/converter-contrato";
import { GerarContrato } from "@/components/orcamento/gerar-contrato";
import { GerarObra } from "@/components/orcamento/gerar-obra";
import { obraDoOrcamentoNaTela } from "@/lib/projetos/obra-do-orcamento-server";
import { ComprasSecao } from "@/components/compras/compras-secao";
import { AnexosProposta } from "@/components/orcamento/anexos-proposta";
import { CicloOrcamento } from "@/components/orcamento/ciclo-orcamento";
import { GerarOs, type OsDoOrcamento } from "@/components/orcamento/gerar-os";
import { BotaoFaturar } from "@/components/faturamento/botao-faturar";
import { faturamentoDoOrcamento } from "@/lib/faturamento/faturar-server";
import { faturaDoOrcamento } from "@/lib/faturamento/fatura";
import { ContasReceberVinculadas } from "@/components/financeiro/contas-receber-vinculadas";
import { contasVinculadas } from "@/lib/financeiro/conta-receber-server";
import { etapaCiclo } from "@/lib/orcamentos/ciclo";
import { marcarRespostaVista } from "@/lib/orcamentos/ciclo-server";
import { pode } from "@/lib/permissoes";
import { VendedorDoOrcamento } from "@/components/orcamento/vendedor-orcamento";
import { PageHeader } from "@/components/ui/page-header";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { LABELS_STATUS_OS, formatarData, cn } from "@/lib/utils";
import { pedidoDosOrcamentos } from "@/lib/pedido-cliente/server";
import { EtiquetaPedido } from "@/components/pedido-cliente/etiqueta-pedido";
import { ClipboardList, ExternalLink, CheckCircle2, FileSignature } from "lucide-react";

export const metadata: Metadata = { title: "Orçamento" };

export default async function OrcamentoDetalhePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await exigirModuloNaPagina("orcamentos"); // Loja de Módulos: desligado, redireciona e explica
  // COM-1: "Ver só os próprios" — o registro de outro vendedor não existe para esta pessoa
  if (session?.user && !(await noEscopo(session.user, "orcamento", id))) notFound();
  const empresaId = session!.user!.empresaId;

  const [orcamento, empresa] = await Promise.all([
    prisma.orcamento.findFirst({
      where: { id, empresaId },
      include: {
        ...INCLUDE_DOCUMENTO_ORCAMENTO,
        criadoPor: { select: { id: true, nome: true } },
        vendedor: { select: { id: true, nome: true } },
        contratoGerado: { select: { id: true, numero: true } },
        osGerada: { select: { id: true, numero: true } },
        // R5: a OS de onde o orçamento nasceu (a vistoria)
        osOrigem: { select: { id: true, numero: true, status: true } },
        ordensServico: {
          include: {
            ordemServico: { select: { id: true, numero: true, status: true, descricao: true, criadoEm: true, empresaId: true, relatorios: SELECT_RELATORIO_CLIENTE_OS } },
          },
        },
      },
    }),
    prisma.empresa.findUnique({ where: { id: empresaId } }),
  ]);

  if (!orcamento || !empresa) notFound();

  // Abrir o orçamento respondido pelo cliente = resposta vista (sai do sino)
  await marcarRespostaVista(orcamento, empresaId);
  const eventos = await prisma.orcamentoEvento.findMany({
    where: { orcamentoId: id, empresaId },
    orderBy: { criadoEm: "desc" },
    take: 50,
    select: { id: true, tipo: true, detalhe: true, ip: true, criadoEm: true, usuario: { select: { nome: true } } },
  });
  // QA-18: "Reenviar por e-mail" só depois de um envio por e-mail (copiar o link ou o WhatsApp não contam)
  const jaEnviadoPorEmail = (await prisma.orcamentoEvento.count({ where: { orcamentoId: id, empresaId, tipo: "ENVIADO_EMAIL" } })) > 0;

  // auditoria 05/12, O3: editar (e o "Editar" das ações) só com "Orçamentos › Editar", a mesma exigência da API
  const podeEditar = orcamento.status === "RASCUNHO" && pode(session!.user!.permissoes, "orcamentos", "editar", session!.user!.role);
  const [pedidos, precosTabela] = await Promise.all([
    pedidoDosOrcamentos(empresaId, [orcamento.id]),
    // O lápis da linha: sem "Alterar preço de tabela", o item da tabela do cliente não mostra o campo de preço
    precosDaTabelaDoCliente(empresaId, orcamento.clienteId),
  ]);
  const u = session!.user!;
  // Conta a receber do orçamento aprovado (o outro lado do vínculo): só para quem vê o financeiro
  const contasReceber = pode(u.permissoes, "financeiro", "visualizar", u.role) ? await contasVinculadas(empresaId, { orcamentoId: orcamento.id }) : [];
  // A OS do orçamento: a que ele gerou ou, se não gerou, a 1ª vinculada (o "Gerar OS" nunca cria outra)
  const primeiraVinculada = [...orcamento.ordensServico].sort((a, b) => a.ordemServico.criadoEm.getTime() - b.ordemServico.criadoEm.getTime())[0]?.ordemServico;
  const osDoOrcamento: OsDoOrcamento | null = orcamento.osGerada
    ? { ...orcamento.osGerada, gerada: true }
    : primeiraVinculada ? { id: primeiraVinculada.id, numero: primeiraVinculada.numero, gerada: false } : null;
  const ehProposta = orcamento.tipo === "PROPOSTA_CONTRATO";
  // Faturar: quem fatura medições; já faturado (direto ou pela OS gerada) → mostra a fatura
  // Faturar gera medição e conta: só com o módulo Financeiro ligado (desligado, o histórico de faturas continua)
  const podeFaturar = pode(u.permissoes, "financeiro", "medicoes", u.role) && (await temModulo(empresaId, "financeiro"));
  const podeTrocarVendedor = pode(u.permissoes, "orcamentos", "trocarVendedor", u.role);
  // OR-07: Gerar contrato no orçamento comum aprovado, sem contrato, com Contratos › Criar e o módulo ligado
  const podeGerarContrato = orcamento.tipo === "COMUM" && orcamento.status === "APROVADO" && !orcamento.contratoGerado
    && pode(u.permissoes, "contratos", "criar", u.role) && (await temModulo(empresaId, "contratos"));
  // P5: total, faturado, saldo e as faturas (parciais ou não) do orçamento — para quem fatura ou vê o financeiro
  const faturamento = orcamento.tipo === "COMUM" && (podeFaturar || pode(u.permissoes, "financeiro", "visualizar", u.role))
    ? await faturamentoDoOrcamento(orcamento.id, empresaId) : null;
  const temFaturas = !!faturamento && (faturamento.faturas.length > 0 || !!faturamento.outra);
  const faturaExistente = faturamento?.outra ?? null;
  const obraDoOrcamento = await obraDoOrcamentoNaTela(empresaId, orcamento, u);
  const equipamentos = ehProposta && orcamento.equipamentosCobertos.length
    ? (await prisma.equipamento.findMany({
        where: { id: { in: orcamento.equipamentosCobertos }, empresaId },
        select: { id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, numeroSerie: true, tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true } } },
      })).map((e) => ({ id: e.id, rotulo: rotuloEquipamentoCoberto(e) }))
    : [];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <NomeNaTrilha id={orcamento.id} nome={orcamento.codigo} />
      <PageHeader
        title={`Orçamento ${orcamento.codigo}`}
        description={orcamento.nome}
        backHref="/orcamentos"
        actions={
          <>
          {/* Pedido do cliente: "Aguardando pedido" abre a gaveta com 1 clique (lib/pedido-cliente) */}
          <EtiquetaPedido situacao={pedidos.get(orcamento.id)} alvo={{ orcamentoIds: [orcamento.id] }} tamanho="md" />
          <InativarRegistro
            url={`/api/orcamentos/${orcamento.id}`} modulo="orcamentos" acaoReativar="editar" variante="botao"
            ativo={orcamento.status !== "CANCELADO"} nome={orcamento.codigo} entidade="orçamento"
            rotuloInativar="Cancelar" rotuloReativar="Reabrir" comMotivo={false}
            textoInativar="Tem certeza? O orçamento passa para Cancelado e sai da lista padrão. Nada é apagado: itens, vínculos e o link público ficam preservados, e ele pode ser reaberto (volta para Rascunho)."
            textoReativar="O orçamento volta para Rascunho (editável) e reaparece na lista."
          />
          </>
        }
      />
      {orcamento.status === "CANCELADO" && (
        <div data-aviso-inativo className="bg-surface-page border border-surface-border text-ink rounded-card px-4 py-3 text-sm">
          Este orçamento está <strong>cancelado</strong> (inativado) e não aparece na lista padrão. Use “Reabrir” para voltar a editá-lo.
        </div>
      )}

      <div className="card-padded">
        {/* COM-1: o vendedor (travado; "Trocar" só com a permissão) */}
        <div className="mb-3 pb-3 border-b border-surface-border">
          <VendedorDoOrcamento
            orcamentoId={orcamento.id} vendedor={orcamento.vendedor} podeTrocar={podeTrocarVendedor}
            opcoes={podeTrocarVendedor ? await prisma.usuario.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }) : []}
          />
        </div>
        <AcoesEnvio
          orcamentoId={orcamento.id}
          codigo={orcamento.codigo}
          tokenPublico={orcamento.tokenPublico}
          status={orcamento.status}
          podeEditar={podeEditar}
          etapa={etapaCiclo(orcamento)}
          jaEnviadoPorEmail={jaEnviadoPorEmail}
        />
        {/* Leva D: o que o cliente vê no link, na impressão e no PDF (materiais dentro do serviço, com/sem valores) */}
        {/* "Orçamento E2": com "Cobrado à parte" os materiais já são linhas com valor — a lista não se aplica */}
        {!ehProposta && orcamento.cobrancaMateriais !== "A_PARTE" && (
          <div className="mt-4">
            <OpcoesDocumento
              orcamentoId={orcamento.id}
              inicial={{ mostrarMateriais: orcamento.mostrarMateriais }}
              podeEditar={pode(u.permissoes, "orcamentos", "editar", u.role)}
              travado={motivoOpcoesTravadas(orcamento.status)}
            />
          </div>
        )}
      </div>

      {/* R5: o rastro de volta: a OS (a vistoria) de onde este orçamento nasceu */}
      {orcamento.osOrigem && (
        <div className="card-padded flex flex-wrap items-center gap-2 text-sm" data-os-origem={orcamento.osOrigem.id}>
          <ClipboardList className="w-4 h-4 text-primary-600 shrink-0" aria-hidden />
          <span className="text-ink-muted">Nasceu da OS</span>
          {pode(u.permissoes, "ordens", "visualizar", u.role) ? (
            <Link href={`/ordens/${orcamento.osOrigem.id}`} className="font-mono font-semibold text-primary-600 hover:underline inline-flex items-center gap-1">
              {orcamento.osOrigem.numero} <ExternalLink className="w-3.5 h-3.5" aria-hidden />
            </Link>
          ) : (
            <span className="font-mono font-semibold text-ink">{orcamento.osOrigem.numero}</span>
          )}
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface-alt text-ink-muted">
            {LABELS_STATUS_OS[orcamento.osOrigem.status] ?? orcamento.osOrigem.status}
          </span>
        </div>
      )}

      {/* Faturamento avulso, caminho inverso: orçamento aprovado → OS */}
      {orcamento.tipo === "COMUM" && (orcamento.status === "APROVADO" || osDoOrcamento) && (
        <div className="card-padded" data-secao-gerar-os>
          <GerarOs
            orcamentoId={orcamento.id} codigo={orcamento.codigo} clienteId={orcamento.clienteId} os={osDoOrcamento}
            itens={orcamento.servicos.length + orcamento.produtos.length}
            podeCriar={pode(u.permissoes, "ordens", "criar", u.role)} podeVer={pode(u.permissoes, "ordens", "visualizar", u.role)}
          />
        </div>
      )}

      {/* PRJ-09: orçamento aprovado → obra, já preenchida (só com o módulo Projetos) */}
      {obraDoOrcamento.mostrar && (
        <div className="card-padded" data-secao-gerar-obra>
          <GerarObra
            obra={obraDoOrcamento.obra} usuarios={obraDoOrcamento.usuarios}
            podeCriar={obraDoOrcamento.podeCriar} podeVer={pode(u.permissoes, "projetos", "visualizar", u.role)}
            inicial={{
              titulo: orcamento.nome ?? "", descricao: null, clienteId: orcamento.clienteId,
              clienteNome: orcamento.cliente.nomeFantasia || orcamento.cliente.nome, unidadeId: orcamento.unidadeId,
              responsavelId: null, dataInicio: null, dataFim: null, valorFechado: Number(orcamento.totalGeral), orcamentoId: orcamento.id,
            }}
          />
        </div>
      )}

      {/* Faturar (avulso): o orçamento aprovado vira a fatura, com ou sem OS */}
      {orcamento.tipo === "COMUM" && faturamento && (orcamento.status === "APROVADO" || temFaturas) && (podeFaturar || temFaturas) && (
        <div className="card-padded" data-secao-faturar-orcamento>
          <BotaoFaturar
            url={`/api/orcamentos/${orcamento.id}/faturar`} origem="orçamento" fatura={faturaExistente}
            faturamento={faturaExistente ? null : faturamento}
            valor={faturaDoOrcamento(orcamento).valorLiquido} itens={orcamento.servicos.length + orcamento.produtos.length}
            podeFaturar={podeFaturar} podeVer={pode(u.permissoes, "financeiro", "visualizar", u.role)}
          />
        </div>
      )}

      {contasReceber.length > 0 && (
        <div className="card-padded" data-secao-conta-receber>
          <ContasReceberVinculadas contas={contasReceber} podeAbrir={pode(u.permissoes, "financeiro", "contasReceber", u.role)} />
        </div>
      )}

      <div className="card-padded">
        <CicloOrcamento orcamento={orcamento} eventos={eventos} />
      </div>

      {/* Indicadores e conversão da proposta de contrato */}
      {ehProposta && orcamento.status === "APROVADO" && (
        <>
          {orcamento.assinadoEm && (
            <div className="bg-success-50 border-2 border-success-500 text-success-700 rounded-card px-5 py-3 flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="w-5 h-5 shrink-0" /> Aprovada pelo cliente em {formatarData(orcamento.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}
            </div>
          )}
          {!orcamento.contratoGerado && <ConverterContrato orcamentoId={orcamento.id} />}
        </>
      )}
      {/* OR-07: o orçamento comum aprovado vira contrato, já preenchido (o vínculo aparece abaixo, como o da proposta) */}
      {podeGerarContrato && (
        <div className="card-padded" data-secao-gerar-contrato>
          <GerarContrato orcamentoId={orcamento.id} />
        </div>
      )}
      {orcamento.contratoGerado && (
        <Link href={`/contratos/${orcamento.contratoGerado.id}`} data-contrato-do-orcamento={orcamento.contratoGerado.id}
          className="bg-primary-50 border-2 border-primary-300 text-primary-700 rounded-card px-5 py-3 flex items-center gap-2 text-sm font-semibold hover:bg-primary-100 transition-colors">
          <FileSignature className="w-5 h-5 shrink-0" /> {ehProposta ? "Convertida em contrato" : "Contrato gerado a partir deste orçamento:"} {orcamento.contratoGerado.numero}
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      )}

      <div className="card-padded">
        {ehProposta ? (
          <PropostaDocumento
            orcamento={orcamento}
            empresa={empresa}
            cliente={orcamento.cliente}
            responsavelTecnico={orcamento.responsavelTecnico}
            equipamentos={equipamentos}
          />
        ) : (
          <OrcamentoDocumento orcamento={orcamento} empresa={empresa} cliente={orcamento.cliente} versao="interna" edicaoLinhas={{ orcamentoId: orcamento.id, faturado: temFaturas, naTabela: [...precosTabela.keys()] }} anexos={anexosDoDocumento(orcamento.anexos, `/api/orcamentos/${orcamento.id}/anexos`)} />
        )}
      </div>

      {!ehProposta && (
        <div className="card-padded">
          <AnexosProposta
            orcamentoId={orcamento.id}
            editavel={podeEditar}
            temOs={orcamento.ordensServico.length > 0 || !!orcamento.osOrigem}
            podeVerOs={pode(session!.user!.permissoes, "ordens", "visualizar", session!.user!.role)}
          />
        </div>
      )}

      <div className="card-padded">
        <ComprasSecao orcamentoId={orcamento.id} />
      </div>

      {orcamento.ordensServico.length > 0 && (
        <div className="card-padded">
          <h2 className="card-title mb-3">Ordens de serviço vinculadas</h2>
          <div className="divide-y divide-surface-border">
            {orcamento.ordensServico.map((vinc) => (
              <Link
                key={vinc.id}
                href={`/ordens/${vinc.ordemServico.id}`}
                className="flex items-center justify-between py-3 hover:bg-surface-alt transition-colors px-2 -mx-2 rounded-lg"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ClipboardList className="w-4 h-4 text-primary-600 shrink-0" />
                  <span className="font-mono font-semibold text-primary-600 shrink-0">
                    {vinc.ordemServico.numero}
                  </span>
                  <span className="text-sm text-ink truncate">{vinc.ordemServico.descricao}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {vinc.ordemServico.id === orcamento.osGerada?.id && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-acento-claro text-acento" data-os-gerada>Gerada deste orçamento</span>
                  )}
                  <span className={cn(
                    "text-xs font-semibold px-2 py-0.5 rounded-full",
                    "bg-surface-alt text-ink-muted"
                  )}>
                    {LABELS_STATUS_OS[vinc.ordemServico.status] ?? vinc.ordemServico.status}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-ink-muted" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
