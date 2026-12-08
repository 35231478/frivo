import { RelatorioGeralDocumento } from "@/components/relatorio/relatorio-geral-documento";
import { RelatorioMensalContratoResumo } from "@/components/medicao/relatorio-mensal-contrato";
import type { RelatorioDaMedicao, RelatoriosDaMedicao } from "@/lib/medicao-relatorios-server";

/** Um relatório da medição, com os blocos dos equipamentos (DOC-40) */
function Relatorio({ r }: { r: RelatorioDaMedicao }) {
  return (
    <RelatorioGeralDocumento relatorio={r.relatorio} empresa={r.empresa} os={r.os} equipamentos={r.equipamentos}
      blocos={r.blocos} adicionais={r.adicionais} fotosServico={r.fotosServico} />
  );
}

/**
 * DOC-42: as seções que vêm depois da medição, as MESMAS na página do link e na impressão (antes o PDF não tinha o
 * resumo mensal nem os relatórios do mês). `classeCartao`: a moldura de cada seção na rota; na impressão cada seção
 * começa numa folha nova.
 */
export function RelatoriosDaMedicaoSecoes({ dados, classeCartao, impressao = false }: { dados: RelatoriosDaMedicao; classeCartao: string; impressao?: boolean }) {
  const quebra = impressao ? { breakBefore: "page" as const } : undefined;
  const rotulo = (texto: string) => (
    <p className="text-xs uppercase tracking-wider text-ink-muted mb-4 pb-2 border-b border-surface-border">{texto}</p>
  );
  return (
    <>
      {dados.consolidado && (
        <div className={classeCartao} style={quebra} data-relatorio-medicao="consolidado">
          {rotulo("Relatório técnico completo")}
          <Relatorio r={dados.consolidado} />
        </div>
      )}
      {dados.mensal && (
        <div className={classeCartao} style={quebra} data-relatorio-medicao="mensal">
          <RelatorioMensalContratoResumo dados={dados.mensal} />
        </div>
      )}
      {dados.relatoriosDoMes.map((r) => (
        <div key={r.relatorio.tokenPublico} className={classeCartao} style={quebra} data-relatorio-medicao="do-mes">
          {rotulo("Relatório técnico do período")}
          <Relatorio r={r} />
        </div>
      ))}
    </>
  );
}
