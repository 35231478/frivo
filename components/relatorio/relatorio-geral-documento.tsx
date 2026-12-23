import { formatarData, nomeMes, TITULO_RELATORIO } from "@/lib/utils";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { AssinaturaRt, DadosClienteContrato, EquipamentosTabela, type EmpresaInfo, type ClienteInfo, type ContratoInfo, type EquipamentoInfo } from "./cabecalho-relatorio";
import { SecaoAtividade, type AtividadeSecao } from "./secao-atividade";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { BlocosEquipamentos, SecaoAdicionais, SecaoFotosServico } from "./relatorio-os-documento";
import type { AdicionalRelatorio, BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { nomesTecnicosAtividade, textoTecnicosDaOs } from "@/lib/atividade-equipe";
import { rtDoRelatorio, type PmocDaOs } from "@/lib/pmoc-rt-relatorio";
import { horasReais, minutosRegistrados, textoPeriodoExecucao } from "@/lib/relatorio-os/horas";

export interface RelatorioGeralDocumentoProps {
  relatorio: { numero: string; tipo: string; mesReferencia: number; anoReferencia: number; observacao?: string | null; criadoEm: Date | string; assinadoPor?: string | null; assinaturaUrl?: string | null; assinadoEm?: Date | string | null };
  empresa: EmpresaInfo;
  os: { numero: string; criadoEm: Date | string; dataConclusao?: Date | string | null; observacoes?: string | null; cliente: ClienteInfo; contrato?: ContratoInfo | null; pmoc?: PmocDaOs | null; unidade?: { nome: string } | null; atividades: AtividadeSecao[] };
  equipamentos: EquipamentoInfo[];
  /**
   * DOC-40: os blocos dos equipamentos ATENDIDOS (checklist, fotos de antes e depois, observação), como no relatório do
   * link; sem eles, a tabela simples. Os adicionais e as fotos do serviço vêm junto.
   */
  blocos?: BlocoEquipamento[] | null;
  adicionais?: AdicionalRelatorio[];
  fotosServico?: FotoRelatorio[];
}

export function RelatorioGeralDocumento({ relatorio, empresa, os, equipamentos, blocos, adicionais = [], fotosServico = [] }: RelatorioGeralDocumentoProps) {
  // Todos os técnicos das atividades (responsáveis e membros das equipes)
  const tecnicos = [...new Set(os.atividades.flatMap((a) => nomesTecnicosAtividade(a)))];
  // PJ4.2 (decisão 8): com as especialidades, quando a empresa mostra (o carregador já as tirou se não mostra)
  const textoTecnicos = textoTecnicosDaOs(os.atividades, true);
  const equipesUsadas = [...new Set(os.atividades.map((a) => a.equipe?.nome).filter(Boolean))] as string[];
  // DOC-41 (QA 07/12): o período e as horas são os da EXECUÇÃO (o que o app gravou), não a criação das
  // atividades nem a duração planejada. Sem hora registrada, o tile de horas não sai.
  const horasDe = os.atividades.map((a) => horasReais(a));
  const periodo = textoPeriodoExecucao(horasDe);
  const totalMin = minutosRegistrados(horasDe);
  const horas = totalMin === null ? null : Math.round((totalMin / 60) * 10) / 10;

  return (
    <div className="bg-white text-ink">
      {/* PÁGINA 1 — CAPA / RESUMO */}
      <CabecalhoDocumento empresa={empresa} rotulo="Ordem de serviço" numero={os.numero} titulo={TITULO_RELATORIO[relatorio.tipo] ?? "Relatório de manutenção"} emitidoEm={relatorio.criadoEm}>
        <p className="text-xs text-ink-muted">Ref.: {nomeMes(relatorio.mesReferencia)}/{relatorio.anoReferencia}</p>
      </CabecalhoDocumento>

      <DadosClienteContrato cliente={os.cliente} contrato={os.contrato} pmoc={os.pmoc} />

      <div className="py-4 border-b border-surface-border">
        <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Resumo executivo</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <div><span className="text-2xl font-bold text-primary-600">{equipamentos.length}</span><p className="text-xs text-ink-muted">equipamentos</p></div>
          <div><span className="text-2xl font-bold text-primary-600">{os.atividades.length}</span><p className="text-xs text-ink-muted">atividades</p></div>
          {horas !== null && <div data-horas-trabalho><span className="text-2xl font-bold text-primary-600">{horas.toLocaleString("pt-BR")}</span><p className="text-xs text-ink-muted">horas de trabalho</p></div>}
          <div><span className="text-2xl font-bold text-primary-600">{tecnicos.length}</span><p className="text-xs text-ink-muted">técnicos</p></div>
        </div>
        <div className="mt-3 text-sm space-y-1">
          {periodo && <p data-periodo-execucao><span className="text-ink-muted">Período de execução:</span> {periodo}</p>}
          {tecnicos.length > 0 && (
            <p data-equipe-relatorio>
              <span className="text-ink-muted">Equipe:</span> {equipesUsadas.length ? `${equipesUsadas.join(", ")} — ` : ""}<span data-tecnicos-medicao>{textoTecnicos}</span>
            </p>
          )}
          <p><span className="text-ink-muted">OS:</span> <span className="font-mono">{os.numero}</span></p>
        </div>
      </div>

      {blocos ? <BlocosEquipamentos blocos={blocos} /> : <EquipamentosTabela equipamentos={equipamentos} unidadeNome={os.unidade?.nome} />}
      <SecaoAdicionais adicionais={adicionais} fotos />
      <SecaoFotosServico fotos={fotosServico} />

      {/* UMA SEÇÃO POR ATIVIDADE — DOC-43: sem quebra de página forçada (uma folha por atividade gastava papel) */}
      {os.atividades.map((a, i) => (
        // Sem `break-inside: avoid` na atividade inteira: com fotos ela passa de uma página (as linhas de fotos é que não se partem)
        <div key={a.id} className="py-5 border-b border-surface-border" data-secao-atividade>
          <SecaoAtividade atividade={a} numero={i + 1} />
        </div>
      ))}

      {/* FECHAMENTO — DOC-43: sem quebra forçada, e "Observações gerais" só com texto */}
      <div className="py-5" data-fechamento>
        {(os.observacoes || relatorio.observacao) && (
          <div style={{ breakInside: "avoid" }} data-observacoes-gerais>
            <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Observações gerais</p>
            <p className="text-sm text-ink whitespace-pre-wrap">{os.observacoes || relatorio.observacao}</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 mt-16" style={{ breakInside: "avoid" }}>
          <div>
            {relatorio.assinaturaUrl ? (
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={relatorio.assinaturaUrl} alt="Assinatura" className="h-16 object-contain" />
                <div className="border-t border-ink/40 pt-1 text-sm"><p className="font-semibold">{relatorio.assinadoPor}</p></div>
              </div>
            ) : (
              <div className="border-t border-ink/40 pt-1 text-sm text-center">
                <AssinaturaRt rt={rtDoRelatorio(os)} classeRegistro="text-xs text-ink-subtle" />
              </div>
            )}
          </div>
          <div className="border-t border-ink/40 pt-1 text-sm text-center">
            <p className="text-ink-muted">{nomeExibido(os.cliente)}</p>
            <p className="text-xs text-ink-subtle">Cliente</p>
          </div>
        </div>
      </div>

      {/* DOC-09: o rodapé único */}
      <RodapeDocumento empresa={empresa}>
        Conclusão: {os.dataConclusao ? formatarData(os.dataConclusao, "dd/MM/yyyy 'às' HH:mm") : "—"} · Documento eletrônico
      </RodapeDocumento>
    </div>
  );
}
