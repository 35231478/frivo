import Link from "next/link";
import type { ReactNode } from "react";
import {
  BellRing, Building2, CalendarClock, CalendarDays, ChevronLeft, ClipboardList, DollarSign, FileSignature, FileText, HardHat,
  History, MapPin, Paperclip, Pencil, Receipt, Repeat, StickyNote, Thermometer, Timer, TrendingUp,
} from "lucide-react";
import { FormSection } from "@/components/ui/form-field";
import { AbrirArt } from "@/components/arts/abrir-art";
import { StatusPill } from "@/components/ui/status-pill";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { AtalhoDocumentacao } from "@/components/documentacao/atalho-documentacao";
import { ContratoDocumentos } from "@/components/forms/contrato-documentos";
import { ContasReceberVinculadas } from "@/components/financeiro/contas-receber-vinculadas";
import { AbasVisualizacao, type AbaVisualizacao } from "@/components/contratos/abas-visualizacao";
import { MudarStatusContrato, type HistoricoStatusItem } from "@/components/contratos/status-contrato";
import { HistoricoReajustes, HistoricoStatusContrato, ProximoReajuste, type ReajusteItem } from "@/components/contratos/historico-contrato";
import {
  LABELS_AJUSTE_FIM_SEMANA, LABELS_INDICE_REAJUSTE, LABELS_MES, LABELS_PERIODICIDADE, LABELS_PRIORIDADE, LABELS_TIPO_CONTRATO,
  LABELS_TIPO_VENCIMENTO, formatarCpfCnpj, formatarData, formatarMoeda,
} from "@/lib/utils";
import { chaveDiaCivil, diasAteDiaCivil } from "@/lib/fuso";
import { passoCobranca, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import { ROTULO_MODO, ROTULO_SEM_MODO, type ModoMateriaisCampo } from "@/lib/contratos/materiais-campo";
import { CONTRATO_OPCOES_ATIVAS } from "@/lib/contratos/opcoes-sem-rotina";
import { PRIORIDADES, textoDaRegra, type RegraAtendimento } from "@/lib/atendimento/prazo";
import type { ContaResumo } from "@/lib/financeiro/conta-receber-server";
import type { TomStatus } from "@/components/ui/status-pill";
import { nomeComFormacao, registroRt } from "@/lib/rt/registro";

type Data = Date | string;

export interface ContratoParaVer {
  id: string; numero: string; status: string; tipo: string; periodicidade: string;
  valorMensal: number | null; valorTotal: number | null;
  dataInicio: Data; dataFim: Data | null; criadoEm: Data;
  cliente: { id: string; nome: string; nomeFantasia: string | null; cpfCnpj: string | null };
  origemOrcamento: { id: string; codigo: string } | null;
  descricaoServicos: string | null; observacoes: string | null;
  diaFaturamento: number | null; tipoVencimento: string | null; diasAposVencimento: number | null; diaFixoMes: number | null;
  ajusteFinsDeSemana: string | null; nfseReferencia: string; servico: { id: string; nome: string; codigo: string | null } | null;
  faturamentoAdicionais: string; materiaisCampo: string | null;
  faturamentoAutomatico: boolean; aprovacaoAutomatica: boolean; emitirNfseAuto: boolean; emitirBoletoAuto: boolean; reembolsaDespesas: boolean;
  reajusteAtivo: boolean; reajusteIndice: string | null; reajustePercentual: number | null; reajusteMesAniversario: number | null;
  reajusteAdiadoAte: Data | null; reajusteNotificar: boolean; reajusteNotificarDias: number | null;
  alertaDias: number | null; alertaEmailCliente: boolean;
  renovacaoAutomatica: boolean; renovacaoMeses: number | null; notificarClienteRenovacao: boolean; notificarClienteDias: number | null;
  responsavelTecnico: { id: string; nome: string; crea: string | null; formacao?: string | null } | null; exibirRTPDF: boolean;
  artNumero: string | null; artVencimento: Data | null;
  prazosAtendimento: RegraAtendimento[];
  anexos: { id: string; nome: string; tipo: string; tamanho: number; categoria?: string | null; criadoEm: Data }[];
  reajustes: ReajusteItem[];
  historicoStatus: HistoricoStatusItem[];
}

/** A ART do cadastro (o item aberto que aponta para o contrato) */
export interface ArtDoContrato { id: string; numero: string; tipo: string; situacao: string; tom: TomStatus; detalhe: string }

/** Um local coberto e os equipamentos dele (`equipamentos` null = a pessoa não vê equipamentos: só a contagem) */
export interface LocalDoContrato {
  id: string; nome: string; endereco: string; total: number;
  equipamentos: { id: string; rotulo: string; descricao: string; ambiente: string | null }[] | null;
}

export interface ContratoVisualizacaoProps {
  contrato: ContratoParaVer;
  /** Contratos › editar: o botão "Editar" e o menu de status */
  podeEditar: boolean;
  /** Contratos › excluir: a opção "Cancelado" no menu de status */
  podeCancelar: boolean;
  /** Clientes › visualizar: o cliente e a ART viram links */
  veClientes: boolean;
  art: ArtDoContrato | null;
  locais: LocalDoContrato[];
  /** Os equipamentos dos locais passam de `limiteEquipamentos`: o "Ver todos" leva à lista filtrada */
  limiteEquipamentos: number;
  /** As cobranças (contas a receber) do contrato: null = a pessoa não vê o financeiro (os valores nem saem do servidor) */
  cobrancas: { proximas: ContaResumo[]; ultimas: ContaResumo[]; total: number } | null;
  /** Financeiro › Contas a receber: o "Abrir" de cada cobrança */
  podeAbrirConta: boolean;
  /** Financeiro › Medições: o atalho para o Faturamento de contratos */
  veFaturamento: boolean;
  /** A seção dos planos de manutenção (null = sem PMOC para a pessoa ou a empresa) */
  planos: ReactNode | null;
  /** O vendedor (travado, com o "Trocar" para quem pode) */
  vendedor: ReactNode | null;
  horarioComercial: string;
  abaInicial?: string | null;
}

/**
 * Anotações 02/12 — a VISUALIZAÇÃO do contrato (/contratos/[id]): clicar num contrato (lista, busca, cliente,
 * orçamento, financeiro) abre esta tela; a edição é só pelo botão "Editar" (Contratos › editar). Mostra tudo o que o
 * contrato tem — dados, vigência e reajuste, escopo, locais e equipamentos, faturamento e cobranças, planos de
 * manutenção, responsável técnico, ART e documentos, histórico — reaproveitando os componentes da edição e do
 * financeiro. A troca de status é ação do cabeçalho (como o inativar da ficha do cliente).
 */
export function ContratoVisualizacao(p: ContratoVisualizacaoProps) {
  const c = p.contrato;
  const nomeCliente = c.cliente.nomeFantasia || c.cliente.nome;
  const passo = passoCobranca(c.periodicidade);
  const vig = vigencia(c.dataFim);

  const abas: AbaVisualizacao[] = [
    { id: "contrato", label: "Contrato", icone: <FileText className="w-4 h-4" aria-hidden />, conteudo: <PainelContrato {...p} /> },
    { id: "escopo", label: "Escopo e locais", icone: <ClipboardList className="w-4 h-4" aria-hidden />, badge: p.locais.length, conteudo: <PainelEscopo {...p} /> },
    { id: "faturamento", label: "Faturamento", icone: <DollarSign className="w-4 h-4" aria-hidden />, conteudo: <PainelFaturamento {...p} /> },
    ...(p.planos ? [{ id: "planos", label: "Planos de manutenção", icone: <CalendarClock className="w-4 h-4" aria-hidden />, conteudo: (
      <FormSection title="Planos de manutenção" icon={<CalendarClock className="w-3.5 h-3.5" />} dica="A OS periódica é gerada pelo plano de manutenção (PMOC), com o cronograma por equipamento. O vínculo com este contrato é feito no plano.">
        {p.planos}
      </FormSection>
    ) }] : []),
    { id: "rt", label: "RT, ART e documentos", icone: <HardHat className="w-4 h-4" aria-hidden />, badge: c.anexos.length, conteudo: <PainelRt {...p} /> },
    { id: "historico", label: "Histórico", icone: <History className="w-4 h-4" aria-hidden />, conteudo: <PainelHistorico {...p} /> },
  ];

  return (
    <div className="min-h-full -m-6 bg-surface-page p-4 sm:p-6" data-visualizacao-contrato={c.id}>
      <NomeNaTrilha id={c.id} nome={c.numero} />
      <div className="max-w-7xl mx-auto space-y-5">
        <header data-cabecalho-contrato className="md:sticky md:-top-6 z-30 -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 px-4 sm:px-6 pt-5 pb-4 bg-surface-page border-b border-surface-border">
          <div className="max-w-7xl mx-auto flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-2 min-w-0 w-full sm:w-auto sm:flex-1">
              <Link href="/contratos" aria-label="Voltar para a lista de contratos" title="Voltar para a lista de contratos" data-voltar-contratos
                className="mt-0.5 p-2.5 -m-1 rounded-lg text-ink-muted hover:text-ink hover:bg-white shrink-0">
                <ChevronLeft className="w-5 h-5" />
              </Link>
              <div className="min-w-0">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-ink tracking-tight break-words" data-titulo-contrato>Contrato {c.numero}</h1>
                <p className="text-sm text-ink-muted mt-0.5 break-words" data-subtitulo-contrato>
                  {p.veClientes ? <Link href={`/clientes/${c.cliente.id}`} className="font-medium text-acento hover:underline" data-link-cliente>{nomeCliente}</Link> : nomeCliente}
                  {c.valorMensal != null && <> · <span className="tabular-nums" data-valor-contrato>{formatarMoeda(c.valorMensal)}</span>{passo > 1 ? ` ${textoFrequencia(passo)}` : "/mês"}</>}
                </p>
                <div className="flex items-center gap-1.5 flex-wrap mt-2" data-sinais-contrato>
                  <MudarStatusContrato contratoId={c.id} status={c.status} podeMudar={p.podeEditar} podeCancelar={p.podeCancelar} />
                  <StatusPill tom={vig.tom} data-vigencia-contrato="">{vig.texto}</StatusPill>
                  {p.vendedor}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto sm:justify-end" data-acoes-contrato>
              {/* O contrato vai junto do envio só quando está ativo: é dos ativos que a tela de envio tira "quem atende" */}
              <AtalhoDocumentacao clienteId={c.cliente.id} contratoId={c.status === "ATIVO" ? c.id : null} />
              {p.podeEditar && (
                <Link href={`/contratos/${c.id}/editar`} data-editar-contrato className="btn-secondary min-h-[44px]">
                  <Pencil className="w-4 h-4" aria-hidden /> Editar
                </Link>
              )}
            </div>
          </div>
        </header>

        <AbasVisualizacao abas={abas} inicial={p.abaInicial} />
      </div>
    </div>
  );
}

/* ───────── Painéis ───────── */

function PainelContrato({ contrato: c, veClientes }: ContratoVisualizacaoProps) {
  const meses = mesesDeVigencia(c.dataInicio, c.dataFim);
  return (
    <>
      <Secao id="dados" titulo="Dados do contrato" icone={<FileSignature className="w-3.5 h-3.5" />} linhas={[
        ["Cliente", veClientes ? <Link href={`/clientes/${c.cliente.id}`} className="text-acento hover:underline">{c.cliente.nomeFantasia || c.cliente.nome}</Link> : (c.cliente.nomeFantasia || c.cliente.nome)],
        ["CPF/CNPJ do cliente", c.cliente.cpfCnpj ? formatarCpfCnpj(c.cliente.cpfCnpj) : null],
        ["Número", c.numero],
        ["Tipo", LABELS_TIPO_CONTRATO[c.tipo] ?? c.tipo],
        ["Origem", c.origemOrcamento ? <Link href={`/orcamentos/${c.origemOrcamento.id}`} className="text-acento hover:underline" data-origem-orcamento>Proposta {c.origemOrcamento.codigo}</Link> : null],
        ["Cadastrado em", formatarData(c.criadoEm)],
      ]} />
      <Secao id="valores" titulo="Valores" icone={<DollarSign className="w-3.5 h-3.5" />} linhas={[
        ["Cobrança", LABELS_PERIODICIDADE[c.periodicidade] ?? c.periodicidade],
        [passoCobranca(c.periodicidade) > 1 ? "Valor da cobrança" : "Valor mensal", c.valorMensal != null ? formatarMoeda(c.valorMensal) : null],
        ["Valor total da vigência", c.valorTotal != null ? formatarMoeda(c.valorTotal) : null],
      ]} />
      <Secao id="vigencia" titulo="Vigência" icone={<CalendarDays className="w-3.5 h-3.5" />} linhas={[
        ["Início", formatarData(c.dataInicio)],
        ["Fim", c.dataFim ? formatarData(c.dataFim) : "Indeterminado"],
        ["Duração", meses != null ? `${meses} ${meses === 1 ? "mês" : "meses"}` : "Indeterminada"],
        ["Situação", vigencia(c.dataFim).texto],
      ]} />
      {/* D15: renovação e alertas ainda sem rotina; fora da ficha até existirem (lib/contratos/opcoes-sem-rotina) */}
      {(CONTRATO_OPCOES_ATIVAS.renovacao || CONTRATO_OPCOES_ATIVAS.alertas) && (
        <Secao id="renovacao" titulo="Renovação e alertas" icone={<Repeat className="w-3.5 h-3.5" />} linhas={[
          ...(CONTRATO_OPCOES_ATIVAS.renovacao ? [
            ["Renovação automática", c.renovacaoAutomatica ? `Sim${c.renovacaoMeses ? `, por ${c.renovacaoMeses} ${c.renovacaoMeses === 1 ? "mês" : "meses"}` : ""}` : "Não"],
            ["Avisar o cliente da renovação", c.renovacaoAutomatica && c.notificarClienteRenovacao ? `Sim${c.notificarClienteDias != null ? `, ${c.notificarClienteDias} dias antes` : ""}` : null],
          ] satisfies Linha[] : []),
          ...(CONTRATO_OPCOES_ATIVAS.alertas ? [
            ["Alerta de vencimento", c.alertaDias != null ? `${c.alertaDias} dias antes` : null],
            ["Alerta de vencimento por e-mail ao cliente", c.alertaEmailCliente ? "Sim" : "Não"],
          ] satisfies Linha[] : []),
        ]} />
      )}
      <FormSection title="Reajuste anual" icon={<TrendingUp className="w-3.5 h-3.5" />}>
        {!c.reajusteAtivo ? (
          <p className="text-sm text-ink-muted" data-reajuste-desligado>Sem reajuste anual.</p>
        ) : (
          <div className="space-y-3" data-reajuste-contrato>
            <Linhas linhas={[
              ["Índice", c.reajusteIndice ? LABELS_INDICE_REAJUSTE[c.reajusteIndice] ?? c.reajusteIndice : null],
              ["Percentual ao ano", c.reajusteIndice === "PERCENTUAL_FIXO" && c.reajustePercentual != null ? `${c.reajustePercentual.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}%` : null],
              ["Mês de aniversário", c.reajusteMesAniversario ? LABELS_MES[c.reajusteMesAniversario] : "O mês do início"],
              ["Avisar antes do aniversário", c.reajusteNotificar ? `Sim${c.reajusteNotificarDias != null ? `, ${c.reajusteNotificarDias} dias antes` : ""}` : "Não"],
            ]} />
            <ProximoReajuste
              c={c} comSugestao
              decididos={c.reajustes.map((r) => r.anoReferencia).filter((a): a is number => typeof a === "number")}
            />
          </div>
        )}
      </FormSection>
      {c.observacoes?.trim() && (
        <FormSection title="Observações" icon={<StickyNote className="w-3.5 h-3.5" />}>
          <p className="text-sm text-ink whitespace-pre-wrap break-words" data-observacoes-contrato>{c.observacoes}</p>
        </FormSection>
      )}
    </>
  );
}

function PainelEscopo({ contrato: c, locais, limiteEquipamentos, horarioComercial }: ContratoVisualizacaoProps) {
  return (
    <>
      <FormSection title="Escopo dos serviços" icon={<ClipboardList className="w-3.5 h-3.5" />}>
        {c.descricaoServicos?.trim()
          ? <p className="text-sm text-ink whitespace-pre-wrap break-words" data-escopo-contrato>{c.descricaoServicos}</p>
          : <p className="text-sm text-ink-muted">Sem descrição dos serviços.</p>}
      </FormSection>
      <FormSection title="Prazo de atendimento" icon={<Timer className="w-3.5 h-3.5" />}>
        <PrazosDoContrato regras={c.prazosAtendimento} horarioComercial={horarioComercial} />
      </FormSection>
      <FormSection title="Locais cobertos e equipamentos" icon={<MapPin className="w-3.5 h-3.5" />}>
        {locais.length === 0 ? (
          <p className="text-sm text-ink-muted" data-sem-locais>Nenhum local cadastrado neste contrato.</p>
        ) : (
          <ul className="space-y-3" data-locais-contrato>
            {locais.map((l) => (
              <li key={l.id} className="rounded-lg border border-surface-border p-3" data-local-contrato={l.id}>
                <div className="flex items-start gap-3">
                  <Building2 className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{l.nome}</p>
                    <p className="text-xs text-ink-subtle">{l.endereco || "Sem endereço"}</p>
                  </div>
                  <span className="text-xs text-ink-muted shrink-0 tabular-nums" data-total-equipamentos={l.total}>
                    {l.total} {l.total === 1 ? "equipamento" : "equipamentos"}
                  </span>
                </div>
                {l.equipamentos && l.equipamentos.length > 0 && (
                  <ul className="mt-2 ml-7 divide-y divide-surface-linha border-t border-surface-linha" data-equipamentos-local={l.id}>
                    {l.equipamentos.map((e) => (
                      <li key={e.id} className="py-1.5 flex flex-wrap items-baseline gap-x-2 text-sm">
                        <Thermometer className="w-3.5 h-3.5 text-ink-subtle self-center" aria-hidden />
                        <Link href={`/equipamentos/${e.id}`} className="font-medium text-acento hover:underline" data-equipamento-contrato={e.id}>{e.rotulo}</Link>
                        <span className="text-xs text-ink-muted">{e.descricao}{e.ambiente ? ` · ${e.ambiente}` : ""}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {l.equipamentos && l.total > l.equipamentos.length && (
                  <Link href={`/equipamentos?cliente=${encodeURIComponent(c.cliente.id)}&unidade=${encodeURIComponent(l.id)}`} className="mt-2 ml-7 inline-block text-xs font-medium text-acento hover:underline" data-ver-todos-equipamentos={l.id}>
                    Ver os {l.total} equipamentos deste local
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        {locais.some((l) => l.equipamentos && l.total > l.equipamentos.length) && (
          <p className="text-xs text-ink-muted mt-2">Mostrando até {limiteEquipamentos} equipamentos por local.</p>
        )}
      </FormSection>
    </>
  );
}

function PainelFaturamento({ contrato: c, cobrancas, podeAbrirConta, veFaturamento }: ContratoVisualizacaoProps) {
  const passo = passoCobranca(c.periodicidade);
  const vencimento = c.tipoVencimento === "DIA_FIXO_MES"
    ? `${LABELS_TIPO_VENCIMENTO.DIA_FIXO_MES}${c.diaFixoMes ? `: dia ${c.diaFixoMes}` : ""}`
    : c.tipoVencimento === "DIAS_APOS_FATURAMENTO"
      ? `${LABELS_TIPO_VENCIMENTO.DIAS_APOS_FATURAMENTO}${c.diasAposVencimento != null ? `: ${c.diasAposVencimento} dias` : ""}`
      : null;
  const etapas = [c.faturamentoAutomatico && "medição", c.aprovacaoAutomatica && "aprovação", c.emitirNfseAuto && "NFS-e", c.emitirBoletoAuto && "boleto"].filter(Boolean) as string[];
  return (
    <>
      <Secao id="regra-faturamento" titulo="Regra de faturamento" icone={<Receipt className="w-3.5 h-3.5" />} linhas={[
        ["Cobrança", `${LABELS_PERIODICIDADE[c.periodicidade] ?? c.periodicidade}${passo > 1 ? ` (${textoFrequencia(passo)})` : ""}`],
        ["Dia de faturamento", c.diaFaturamento ? `Dia ${c.diaFaturamento}` : "O dia de faturamento do cliente"],
        ["Vencimento", vencimento],
        ["Vencimento em dia não útil", c.ajusteFinsDeSemana ? LABELS_AJUSTE_FIM_SEMANA[c.ajusteFinsDeSemana] ?? c.ajusteFinsDeSemana : null],
        ["Serviço da nota", c.servico ? `${c.servico.codigo ? `${c.servico.codigo} · ` : ""}${c.servico.nome}` : "Sem serviço padrão"],
        ["Período na nota", c.nfseReferencia === "ANTERIOR" ? "Período anterior" : "Período corrente"],
        ["Serviços avulsos das OS", c.faturamentoAdicionais === "CONSOLIDADO" ? "Consolidados na fatura do mês" : "Faturas separadas"],
        ["Materiais usados nas OS", c.materiaisCampo ? ROTULO_MODO[c.materiaisCampo as ModoMateriaisCampo] ?? c.materiaisCampo : ROTULO_SEM_MODO],
        ["Faturamento automático", c.faturamentoAutomatico ? `Ligado (${etapas.join(", ")})` : "Desligado"],
        ["Cliente reembolsa despesas de campo", c.reembolsaDespesas ? "Sim" : "Não"],
      ]} />
      {veFaturamento && (
        <p className="text-sm -mt-4">
          <Link href="/financeiro/faturamento-contratos" className="font-medium text-acento hover:underline" data-link-faturamento-contratos>Acompanhar em Financeiro › Faturamento de contratos</Link>
        </p>
      )}
      {cobrancas && (
        <FormSection title="Cobranças do contrato" icon={<Receipt className="w-3.5 h-3.5" />}>
          <div className="space-y-4" data-cobrancas-contrato>
            {cobrancas.total === 0 && <p className="text-sm text-ink-muted" data-sem-cobrancas>Nenhuma cobrança gerada para este contrato ainda.</p>}
            {cobrancas.proximas.length > 0 && (
              <div data-cobrancas-proximas>
                <p className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">Próximas</p>
                <ContasReceberVinculadas contas={cobrancas.proximas} podeAbrir={podeAbrirConta} />
              </div>
            )}
            {cobrancas.ultimas.length > 0 && (
              <div data-cobrancas-ultimas>
                <p className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">Últimas</p>
                <ContasReceberVinculadas contas={cobrancas.ultimas} podeAbrir={podeAbrirConta} />
              </div>
            )}
            {podeAbrirConta && cobrancas.total > 0 && (
              <Link href={`/financeiro/contas-receber?clienteId=${encodeURIComponent(c.cliente.id)}&periodo=todos`} className="inline-block text-sm font-medium text-acento hover:underline" data-ver-contas-cliente>
                Ver todas as contas do cliente
              </Link>
            )}
          </div>
        </FormSection>
      )}
    </>
  );
}

function PainelRt({ contrato: c, art, veClientes, podeEditar }: ContratoVisualizacaoProps) {
  // Anotação do Edione (varredura operacional, PR 4): a ART se escolhe ou se cadastra na edição do contrato (aba RT)
  const escolher = podeEditar && (
    <Link href={`/contratos/${c.id}/editar?aba=rt`} className="text-sm font-medium text-acento hover:underline" data-escolher-art>
      {art ? "Trocar a ART" : "Escolher ou cadastrar a ART"}
    </Link>
  );
  return (
    <>
      <Secao id="rt" titulo="Responsável técnico" icone={<HardHat className="w-3.5 h-3.5" />} linhas={[
        ["Responsável técnico", c.responsavelTecnico ? [nomeComFormacao(c.responsavelTecnico), registroRt(c.responsavelTecnico.crea)].filter(Boolean).join(" · ") : "Não definido"],
        // D15: sem efeito no PDF ainda (lib/contratos/opcoes-sem-rotina)
        ["RT e ART no PDF da OS", CONTRATO_OPCOES_ATIVAS.rtArtNoPdf ? (c.exibirRTPDF ? "Sim" : "Não") : null],
      ]} />
      <FormSection title="ART" icon={<FileSignature className="w-3.5 h-3.5" />}>
        {art ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-art-contrato={art.id}>
            {/* A ART abre na gaveta, sem sair do contrato (a mesma da tela de ARTs) */}
            {veClientes
              ? <AbrirArt artId={art.id} className="font-semibold text-acento hover:underline tabular-nums" data-link-art>ART {art.numero}</AbrirArt>
              : <span className="font-semibold text-ink tabular-nums">ART {art.numero}</span>}
            <StatusPill tom={art.tom} tamanho="sm">{art.situacao}</StatusPill>
            <span className="text-ink-muted">{art.detalhe}</span>
            {escolher}
          </div>
        ) : c.artNumero ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm text-ink" data-art-legado>
              ART {c.artNumero} <span className="text-ink-muted">(digitado, sem cadastro{c.artVencimento ? ` · vence ${formatarData(c.artVencimento)}` : ""})</span>
            </p>
            {escolher}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm text-ink-muted" data-sem-art>Nenhuma ART ligada a este contrato.</p>
            {escolher}
          </div>
        )}
      </FormSection>
      <FormSection title="Contrato assinado e anexos" icon={<Paperclip className="w-3.5 h-3.5" />}>
        <ContratoDocumentos contratoId={c.id} anexosIniciais={c.anexos} somenteLeitura />
      </FormSection>
    </>
  );
}

function PainelHistorico({ contrato: c }: ContratoVisualizacaoProps) {
  return (
    <>
      <FormSection
        title="Aditivos e reajustes" icon={<TrendingUp className="w-3.5 h-3.5" />}
        dica="Aditivo não é um registro à parte: o termo assinado fica nos anexos (RT, ART e documentos), as mudanças de valor nos reajustes e as de situação no histórico de status."
      >
        <div className="space-y-3">
          {c.reajustes.length > 0
            ? <HistoricoReajustes reajustes={c.reajustes} />
            : <p className="text-sm text-ink-muted" data-sem-reajustes>Nenhum reajuste decidido.</p>}
          {/* Não existe "aditivo de contrato" como registro: o termo assinado vai nos anexos; valor e situação ficam aqui */}
          <p className="text-xs text-ink-muted" data-nota-aditivos>O termo aditivo assinado fica nos anexos, em “RT, ART e documentos”.</p>
        </div>
      </FormSection>
      <FormSection title="Histórico de status" icon={<BellRing className="w-3.5 h-3.5" />}>
        <HistoricoStatusContrato historico={c.historicoStatus} />
      </FormSection>
    </>
  );
}

/* ───────── Peças ───────── */

type Linha = [string, ReactNode | null | undefined];

function Linhas({ linhas }: { linhas: Linha[] }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {linhas.filter(([, v]) => v != null && v !== "").map(([rotulo, valor]) => (
        <div key={rotulo} className="min-w-0">
          <dt className="text-xs text-ink-muted">{rotulo}</dt>
          <dd className="text-sm text-ink break-words">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Secao({ id, titulo, icone, linhas }: { id: string; titulo: string; icone: ReactNode; linhas: Linha[] }) {
  return (
    <FormSection title={titulo} icon={icone}>
      <div data-secao-contrato={id}><Linhas linhas={linhas} /></div>
    </FormSection>
  );
}

/** O prazo prometido por prioridade do chamado, como texto ("Normal: comparecer em 24 h · resolver em 72 h") */
function PrazosDoContrato({ regras, horarioComercial }: { regras: RegraAtendimento[]; horarioComercial: string }) {
  const ordenadas = [...regras].sort((a, b) => (PRIORIDADES as readonly string[]).indexOf(a.prioridade) - (PRIORIDADES as readonly string[]).indexOf(b.prioridade));
  if (!ordenadas.length) return <p className="text-sm text-ink-muted" data-sem-prazos>Sem prazo de atendimento definido.</p>;
  return (
    <ul className="space-y-1 text-sm" data-prazos-contrato>
      {ordenadas.map((r) => (
        <li key={r.prioridade}>
          <span className="font-medium text-ink">{LABELS_PRIORIDADE[r.prioridade] ?? r.prioridade}:</span>{" "}
          <span className="text-ink-muted">{textoDaRegra(r, horarioComercial)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Meses cobrados na vigência (CO4, a mesma conta do formulário): fim no aniversário do início conta até o mês anterior */
function mesesDeVigencia(inicio: Data, fim: Data | null): number | null {
  if (!fim) return null;
  const [a, b] = [chaveDiaCivil(inicio), chaveDiaCivil(fim)].map((k) => k.split("-").map(Number));
  if (b[0] * 10000 + b[1] * 100 + b[2] < a[0] * 10000 + a[1] * 100 + a[2]) return null;
  const diff = (b[0] - a[0]) * 12 + (b[1] - a[1]);
  return b[2] < a[2] ? diff : b[2] === a[2] ? Math.max(diff, 1) : diff + 1;
}

/** "Vence em 12 dias" / "Vencido há 3 dias" / "Vigência indeterminada" (pelo dia de Brasília) */
function vigencia(fim: Data | null): { texto: string; tom: TomStatus } {
  const dias = fim ? diasAteDiaCivil(fim) : null;
  if (dias == null) return { texto: "Vigência indeterminada", tom: "previsto" };
  if (dias < 0) return { texto: `Vencido há ${Math.abs(dias)} dias`, tom: "atrasado" };
  return { texto: `Vence em ${dias} dias`, tom: dias <= 30 ? "atencao" : "ok" };
}
