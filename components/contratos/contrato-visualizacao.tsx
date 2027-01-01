import { Dica } from "@/components/ui/dica";
import type { MudouSo } from "@/lib/contratos/valor-e-equipamentos";
import Link from "next/link";
import { rotuloDiaCurto } from "@/lib/orcamentos/recorrencia";
import { categoriaDoContrato, textoCategoriaDoContrato } from "@/lib/contratos/categoria";
import { vencimentoParaEditar } from "@/lib/contratos/vencimentos-tela";
import type { ReactNode } from "react";
import { CircleAlert, Landmark,
  BellRing, Building2, CalendarClock, CalendarDays, CalendarRange, ClipboardList, FileSignature, FileText, HardHat,
  MapPin, Paperclip, Receipt, Scale, StickyNote, Thermometer, Timer, TrendingUp, Users,
} from "lucide-react";
import { FormSection } from "@/components/ui/form-field";
import { numeroENome } from "@/lib/contratos/contrato-do-chamado";
import { SugestaoDoCliente } from "@/components/equipes/sugestao-de-equipe";
import { DICA_EQUIPE_PREVENTIVA, ROTULO_EQUIPE_PREVENTIVA, nomeDaEquipePreventiva, nomeDaEquipeReserva } from "@/lib/contratos/equipe-preventiva";
import { DICA_PRAZO_DAQUI_EM_DIANTE } from "@/components/contratos/prazos-atendimento";
import { AbrirArt } from "@/components/arts/abrir-art";
import { ArtSugeridaDoContrato, type Sugestao } from "@/components/arts/art-sugerida";
import { numeroArt } from "@/lib/arts/rotulo";
import { StatusPill } from "@/components/ui/status-pill";
import { NomeNaTrilha } from "@/components/layout/nome-na-trilha";
import { OutrasAcoesContrato } from "@/components/contratos/outras-acoes-contrato";
import { ContratoDocumentos } from "@/components/forms/contrato-documentos";
import { ContasReceberVinculadas } from "@/components/financeiro/contas-receber-vinculadas";
import { dataDaChave } from "@/lib/contratos/renovacao";
import { IrParaSecao } from "@/components/contratos/ir-para-secao";
import { BlocoRecolhido } from "@/components/orcamento/venda-campos";
import { RodapeTelaCheia, SairDaTela, TelaCheia } from "@/components/ui/tela-cheia";
import { MudarStatusContrato, type HistoricoStatusItem } from "@/components/contratos/status-contrato";
import { PainelCronograma, type PlanoDoCronograma } from "@/components/contratos/acompanhamento-contrato";
import { FiltrosDasOs, PainelAcompanhamento, PainelAgendamentos, PainelOcorrencias } from "@/components/contratos/os-do-contrato";
import { progressoDaVigencia, textoRestante } from "@/lib/contratos/termino";
import type { OsDoContrato } from "@/lib/contratos/acompanhamento-server";
import { HistoricoReajustes, HistoricoStatusContrato, ProximoReajuste, type ReajusteItem } from "@/components/contratos/historico-contrato";
import {
  LABELS_AJUSTE_FIM_SEMANA, LABELS_INDICE_REAJUSTE, LABELS_MES, LABELS_PRIORIDADE, LABELS_TIPO_CONTRATO,
  LABELS_FORMA_PAGAMENTO, LABELS_TIPO_VENCIMENTO, cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda,
} from "@/lib/utils";
import { AditivosDoContrato } from "@/components/contratos/aditivos-contrato";
import type { AditivoParaVer } from "@/lib/contratos/aditivos";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { EmpenhosDoContrato } from "@/components/contratos/empenhos-contrato";
import type { EmpenhoParaVer } from "@/lib/contratos/empenhos";
import type { Execucao } from "@/lib/contratos/execucao";
import { ExecucaoDoContrato } from "@/components/contratos/execucao-contrato";
import { ultimoReajuste, type ResumoAno } from "@/lib/contratos/parcela";
import { chaveDiaCivil, diasAteDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { passoCobranca, type Repeticao } from "@/lib/financeiro/contrato-previsao";
import { ROTULO_MODO, ROTULO_SEM_MODO, type ModoMateriaisCampo } from "@/lib/contratos/materiais-campo";
import { CONTRATO_OPCOES_ATIVAS } from "@/lib/contratos/opcoes-sem-rotina";
import { mesesDaVigencia } from "@/lib/contratos/renovacao";
import { contratoContaComoAtivo } from "@/lib/contratos/vigencia";
import { hrefAcaoDaFicha, type AcaoDaFicha } from "@/lib/contratos/acoes-linha";
import type { ProximaParcela } from "@/lib/contratos/valor-contrato";
import { EditarContrato } from "@/components/contratos/editar-contrato";
import type { Acrescimos } from "@/lib/contratos/acrescimos";
import { AvisoAcrescimo } from "@/components/contratos/aviso-acrescimo";
import { FaixaLocaisFora } from "@/components/contratos/locais-fora";
import { FaixaRenovacao, RenovarContrato, type DadosRenovacao } from "@/components/contratos/renovar-contrato";
import { PRIORIDADES, textoDaRegra, type RegraAtendimento } from "@/lib/atendimento/prazo";
import type { ContaResumo } from "@/lib/financeiro/conta-receber-server";
import type { TomStatus } from "@/components/ui/status-pill";
import { nomeComFormacao, registroCompletoRt } from "@/lib/rt/registro";
import { mesesDoContrato } from "@/lib/contratos/relatorio-mensal";
import { itensDaCobranca, subtotalDoItem, totaisDoContrato } from "@/lib/contratos/itens";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { ProximoVencimento } from "@/components/contratos/proximo-vencimento";
import { type VencimentosDoContrato } from "@/lib/contratos/proximo-vencimento";

type Data = Date | string;

export interface ContratoParaVer {
  id: string; numero: string; status: string; tipo: string; periodicidade: string; intervaloMeses: number | null;
  valorMensal: number | null; valorTotal: number | null;
  /** Contratos (itens, 15/12): os itens de serviço e o desconto (o valor da cobrança é derivado deles) */
  itens?: { id: string; descricao: string; quantidade: number; valorUnitario: number; servico: { nome: string; codigo: string | null } | null }[];
  descontoTipo?: "VALOR" | "PERCENTUAL" | null; desconto?: number | null;
  dataInicio: Data; dataFim: Data | null; criadoEm: Data; atualizadoEm?: Data;
  cliente: { id: string; nome: string; nomeFantasia: string | null; cpfCnpj: string | null };
  /** O orçamento de origem: o comum (Gerar contrato) ou a proposta de contrato (Converter em contrato) */
  origemOrcamento: { id: string; codigo: string; tipo: string } | null;
  descricaoServicos: string | null; replicarDescricaoOs?: boolean; nome?: string | null; observacoes: string | null;
  /** Equipe da preventiva: uma equipe OU um colaborador */
  equipePreventiva?: { nome: string } | null; tecnicoPreventiva?: { nome: string } | null;
  equipeReserva?: { nome: string } | null; tecnicoReserva?: { nome: string } | null;
  diaFaturamento: number | null; tipoVencimento: string | null; diasAposVencimento: number | null; diaFixoMes: number | null;
  ajusteFinsDeSemana: string | null; nfseReferencia: string; servico: { id: string; nome: string; codigo: string | null } | null;
  faturamentoAdicionais: string; materiaisCampo: string | null;
  // Contratos PR2 (faturamento como no CA): classificação e pagamento das cobranças (opcionais: dados antigos não têm)
  diaVencimento?: number | null;
  categoriaFinanceira?: { nome: string } | null; centroCusto?: { nome: string } | null; contaBancaria?: { nome: string } | null;
  formaPagamento?: string | null; primeiroVencimento?: Data | null; observacoesPagamento?: string | null; observacaoNota?: string | null;
  faturamentoAutomatico: boolean; aprovacaoAutomatica: boolean; emitirNfseAuto: boolean; emitirBoletoAuto: boolean; reembolsaDespesas: boolean;
  nfseSoQuandoPago?: boolean; emailDetalhesDia?: number | null;
  reajusteAtivo: boolean; reajusteIndice: string | null; reajustePercentual: number | null; reajusteMesAniversario: number | null; reajusteDataBase?: Date | string | null;
  reajusteAdiadoAte: Data | null; reajusteExigeAceite?: boolean; reajusteNotificar: boolean; reajusteNotificarDias: number | null;
  /** D5: a multa de rescisão (opcionais: dados antigos não têm) */
  multaRescisaoTipo?: string | null; multaRescisao?: number | null;
  responsavelTecnico: { id: string; nome: string; crea: string | null; formacao?: string | null; registroUf?: string | null; rnp?: string | null } | null; exibirRTPDF: boolean;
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
  id: string; nome: string; endereco: string; /** O endereço no mapa (null = local sem endereço) */ mapa: string | null; total: number;
  equipamentos: { id: string; rotulo: string; descricao: string; ambiente: string | null }[] | null;
}

export interface ContratoVisualizacaoProps {
  contrato: ContratoParaVer;
  /** D1: a categoria padrão de mensalidade de contrato da empresa (null = não definida): a linha diz qual vale */
  categoriaPadrao?: { nome: string } | null;
  /** A licitação de onde o contrato nasceu. null = nenhuma, ou a pessoa não vê licitações */
  licitacao?: { id: string; numero: string; ataNumero: string | null } | null;
  /** Contratos › editar: o botão "Editar" e o menu de status */
  podeEditar: boolean;
  /** Contratos › excluir: a opção "Cancelado" no menu de status */
  podeCancelar: boolean;
  /** Clientes › visualizar: o cliente e a ART viram links */
  veClientes: boolean;
  /** A ART atual do cadastro (lib/arts/do-contrato); a encerrada vem em `artAnterior`, e o número sem cadastro, em `artDigitada` */
  art: ArtDoContrato | null;
  artDigitada?: string | null;
  artAnterior?: { id: string; numero: string; em: Data; encerrada: boolean } | null;
  /** Sem ART atual: a do plano vigente, para a pessoa confirmar */
  artsSugeridas?: Sugestao[];
  locais: LocalDoContrato[];
  /** Os equipamentos dos locais passam de `limiteEquipamentos`: o "Ver todos" leva à lista filtrada */
  limiteEquipamentos: number;
  /** As cobranças (contas a receber) do contrato: null = a pessoa não vê o financeiro (os valores nem saem do servidor) */
  /** O próximo vencimento e as vencidas, pela regra da lista; null = não vê as cobranças */
  vencimentos?: VencimentosDoContrato | null;
  cobrancas: { proximas: ContaResumo[]; ultimas: ContaResumo[]; total: number; porAno?: ResumoAno[] } | null;
  /** Contrato com órgão público ou Sistema S: contratado, faturado, glosa, retenções e saldo. null/ausente = particular */
  execucao?: Execucao | null;
  /** Contrato com órgão público ou Sistema S: os empenhos com o saldo. null/ausente = particular */
  empenhos?: EmpenhoParaVer[] | null;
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
  /** Frente F, item 4: a ação da linha da lista que a ficha abre ao carregar (`?acao=`) */
  acaoInicial?: AcaoDaFicha | null;
  /** A próxima cobrança prevista (contrato Ativo): o Editar pergunta se muda só ela ou todas as próximas */
  proximaParcela?: ProximaParcela | null;
  /** Proposta 5.4: os dias de aviso do fim da vigência da empresa (a pílula fica em atenção dentro deles) */
  diasAviso: number;
  /** O Renovar (rodapé) e a faixa da vigência: null = a pessoa não edita contratos ou o contrato não se renova */
  renovacao: DadosRenovacao | null;
  /** Item 5: as OS do contrato (Acompanhamento e OS do contrato). null = a pessoa não vê OS */
  os: OsDoContrato | null;
  /** Item 5: os planos ligados, para o cronograma só leitura. null = sem PMOC para a pessoa ou a empresa */
  cronogramas: PlanoDoCronograma[] | null;
  /** O contrato segue em vigor e os planos já venceram (lib/contratos/locais) */
  visitasParadas?: { locais: number; desde: string } | null;
  /** Os locais com plano ativo que o contrato não cobre */
  locaisFora?: { id: string; nome: string }[];
  /** Item 5: o Duplicar (o Novo contrato preenchido com este). null = a pessoa não cria contratos */
  duplicarHref: string | null;
  /** Contrato com órgão público ou Sistema S: quanto o valor subiu por aditivo. null/ausente = particular */
  acrescimos?: Acrescimos | null;
  /** Contrato com órgão público ou Sistema S: o número e o processo no órgão, o fiscal e o gestor. null/ausente = particular */
  orgao?: { numero: string | null; processo: string | null; valorGlobal: number | null; limite: number | null; fiscal: string | null; gestor: string | null; dataBase: string | null; diasDoAteste: number | null } | null;
  /** CO-06: o reajuste que ainda se desfaz (Contratos › Editar, sem cobrança com o valor novo); null/ausente = nenhum */
  reajusteDesfazivel?: { id: string; ano: number | null } | null;
  /** Contrato com órgão público ou Sistema S: os termos aditivos e as apostilas. null/ausente = particular */
  aditivos?: AditivoParaVer[] | null;
  /** Os equipamentos nos planos do contrato, para conferir com o termo */
  noPlano?: string[] | null;
  /** O aditivo pela metade: só o valor mudou, ou só os equipamentos do plano (lib/contratos/valor-e-equipamentos) */
  mudouSo?: MudouSo | null;
}

/** As partes que só a climatização tem: juntas em Atendimento, recolhidas (o `?aba=` de cada uma abre) */
/** O contrato renovado sem renovar os planos continua cobrando e para de gerar visita: fica à vista, fora do Atendimento */
function FaixaVisitasParadas({ contratoId, locais, desde }: { contratoId: string; locais: number; desde: string }) {
  const parou = desde < chaveDiaCivil(hojeDiaCivil());
  return (
    <div className="rounded-card border border-atencao/20 bg-atencao-claro px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2" data-visitas-paradas={locais}>
      <CalendarClock className="w-5 h-5 shrink-0 text-atencao-texto" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-atencao-texto">{locais === 1 ? "1 local" : `${locais} locais`} sem visita programada {parou ? "desde" : "depois de"} {dataDaChave(desde)}.</p>
        <p className="text-xs text-ink-muted">{parou ? "O plano de manutenção venceu e não gera mais OS. Renove o plano." : "O plano de manutenção termina antes do contrato. Renove o plano."}</p>
      </div>
      <a href={`/contratos/${contratoId}?aba=planos`} className="btn-outline !px-3 !py-1.5">Ver planos</a>
    </div>
  );
}

/** O valor e os equipamentos do plano mudam em telas diferentes: por 30 dias, a ficha lembra da metade que não mudou */
function FaixaDoAditivo({ contratoId, valor, mudou: m, podeEditar }: { contratoId: string; valor: number | null; mudou: MudouSo; podeEditar: boolean }) {
  const soValor = m.mudou === "VALOR", em = formatarData(m.em);
  return (
    <div className="rounded-card border border-atencao/20 bg-atencao-claro px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2" data-aditivo-pela-metade={m.mudou}>
      <CircleAlert className="w-5 h-5 shrink-0 text-atencao-texto" aria-hidden />
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-atencao-texto">
          <span className="min-w-0">{soValor ? "O valor mudou e os equipamentos do plano, não." : "Os equipamentos do plano mudaram e o valor, não."}</span>
          <Dica rotulo="Valor e equipamentos" texto="O valor fica no contrato e os equipamentos ficam no plano de manutenção. Se só um dos dois mudou mesmo, nada a fazer: o aviso sai em 30 dias." />
        </p>
        <p className="text-xs text-ink-muted">{soValor ? `${em}: de ${formatarMoeda(m.antes)} para ${formatarMoeda(m.depois)} por cobrança.` : `${em}: o contrato continua em ${formatarMoeda(valor ?? 0)} por cobrança.`}</p>
      </div>
      {soValor ? <a href={`/contratos/${contratoId}?aba=planos`} className="btn-outline !px-3 !py-1.5">Ver planos</a>
        : podeEditar && <a href={hrefAcaoDaFicha(contratoId, "editar")} className="btn-outline !px-3 !py-1.5">Editar o valor</a>}
    </div>
  );
}

const NO_ATENDIMENTO = ["acompanhamento", "escopo", "planos", "cronograma", "os", "agendamentos", "ocorrencias", "rt"];

/**
 * A VISUALIZAÇÃO do contrato (/contratos/[id]), como no Conta Azul (23/12): abre em tela cheia sobre a lista, com o X,
 * numa página só, na ordem de lá: informações da venda, recorrência, itens e total, pagamento, cobranças e, no fim, o
 * histórico. O que só a climatização tem (acompanhamento, OS, locais, planos, cronograma, RT e ART) fica em Atendimento,
 * recolhido. No rodapé preso, Voltar à esquerda; Outras ações, Editar e Renovar contrato à direita. Editar pergunta antes
 * se muda só a próxima cobrança ou todas.
 */
export function ContratoVisualizacao(p: ContratoVisualizacaoProps) {
  const c = p.contrato;
  const nomeCliente = c.cliente.nomeFantasia || c.cliente.nome;
  const progresso = progressoDaVigencia(chaveDiaCivil(c.dataInicio), c.dataFim ? chaveDiaCivil(c.dataFim) : null, chaveDiaCivil(hojeDiaCivil()));
  const os = p.os;
  const nLocais = p.locais.length;
  const nOs = os ? os.previstas.total + os.ocorrencias.total : 0;
  const resumo = [
    nLocais ? `${nLocais} ${nLocais === 1 ? "local" : "locais"}` : null, nOs ? `${nOs} OS` : null,
    c.responsavelTecnico ? `RT ${c.responsavelTecnico.nome}` : null, p.art ? `ART ${p.art.numero}` : p.artDigitada ? `ART ${p.artDigitada}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <TelaCheia titulo={`Contrato ${numeroENome(c)}`} lista="/contratos" dados={{ "data-visualizacao-contrato": c.id }}>
      <NomeNaTrilha id={c.id} nome={c.numero} />
      <IrParaSecao secao={p.abaInicial ?? null} />
      <div className="space-y-4">
        {p.renovacao?.situacao && <FaixaRenovacao dados={p.renovacao} />}
        {p.mudouSo && <FaixaDoAditivo contratoId={c.id} valor={c.valorMensal} mudou={p.mudouSo} podeEditar={p.podeEditar} />}
        {p.visitasParadas && <FaixaVisitasParadas contratoId={c.id} {...p.visitasParadas} />}
        {!!p.locaisFora?.length && <FaixaLocaisFora contratoId={c.id} locais={p.locaisFora} />}

        <div className="card-padded space-y-8" data-secao="contrato">
          <InformacoesDaVenda {...p} />
          <Recorrencia {...p} />
          {p.orgao && <DadosNoOrgao contratoId={c.id} orgao={p.orgao} podeEditar={p.podeEditar} />}
          {p.execucao && <ExecucaoDoContrato e={p.execucao} />}
          {/* Como no Conta Azul: o que se vende vem logo depois da recorrência; reajuste e multa, embaixo */}
          <ItensDaVisualizacao c={c} />
          <ReajusteEMulta {...p} />
        </div>

        <div className="card-padded space-y-8" data-secao="faturamento">
          <PainelFaturamento {...p} />
        </div>

        {p.empenhos && <EmpenhosDoContrato contratoId={c.id} empenhos={p.empenhos} podeEditar={p.podeEditar} />}

        <BlocoRecolhido titulo="Atendimento" aberto={NO_ATENDIMENTO.includes(p.abaInicial ?? "")} dado="atendimento" resumo={resumo || "Locais, OS, responsável técnico, ART e PMOC"}>
          <FiltrosDasOs>
          {os && (
            <Parte id="acompanhamento">
              <PainelAcompanhamento progresso={progresso} numeros={os} temPlano={!!p.cronogramas?.length} prometePrazo={c.prazosAtendimento.length > 0} />
            </Parte>
          )}
          <Parte id="escopo"><PainelEscopo {...p} /></Parte>
          {p.planos && (
            <Parte id="planos">
              <FormSection title="Planos de manutenção" icon={<CalendarClock className="w-3.5 h-3.5" />} dica="A OS periódica é gerada pelo plano de manutenção (PMOC), com o cronograma por equipamento. O vínculo com este contrato é feito no plano.">
                {p.planos}
              </FormSection>
            </Parte>
          )}
          {p.cronogramas && (
            <Parte id="cronograma">
              <FormSection title="Cronograma" icon={<CalendarRange className="w-3.5 h-3.5" />}><PainelCronograma planos={p.cronogramas} /></FormSection>
            </Parte>
          )}
          {os && (
            <Parte id="os">
              <Parte id="agendamentos"><PainelAgendamentos oss={os.listas.previstas} cortada={os.cortada} /></Parte>
              <Parte id="ocorrencias"><PainelOcorrencias oss={os.listas.ocorrencias} cortada={os.cortada} /></Parte>
            </Parte>
          )}
          </FiltrosDasOs>
          <Parte id="rt"><PainelRt {...p} /></Parte>
        </BlocoRecolhido>

        {p.aditivos && (
          <AditivosDoContrato contrato={{ id: c.id, clienteId: c.cliente.id, dataFim: c.dataFim ? chaveDiaCivil(c.dataFim) : null, valorMensal: c.valorMensal }} aditivos={p.aditivos} noPlano={p.noPlano}
            podeEditar={p.podeEditar} podeRenovar={!!p.renovacao} />
        )}

        <div className="card-padded space-y-8" data-secao="historico">
          {c.observacoes?.trim() && (
            <FormSection title="Observações" icon={<StickyNote className="w-3.5 h-3.5" />}>
              <p className="text-sm text-ink whitespace-pre-wrap break-words" data-observacoes-contrato>{c.observacoes}</p>
            </FormSection>
          )}
          <FormSection title="Contrato assinado e anexos" icon={<Paperclip className="w-3.5 h-3.5" />}>
            <ContratoDocumentos contratoId={c.id} anexosIniciais={c.anexos} somenteLeitura />
          </FormSection>
          <PainelHistorico {...p} />
        </div>
      </div>

      <RodapeTelaCheia>
        <div className="flex items-center justify-between gap-2" data-acoes-contrato>
          {/* No celular o X do topo já volta: o espaço fica para as ações */}
          <span className="hidden sm:block"><SairDaTela rotulo="Voltar" /></span>
          <div className="ml-auto flex items-center justify-end gap-2">
            <OutrasAcoesContrato contrato={{ id: c.id, numero: c.numero, status: c.status, cliente: nomeCliente, clienteId: c.cliente.id }}
              podeEditar={p.podeEditar} ligarPublicoHref={p.orgao ? null : hrefLigarPublico(c.id)} podeCancelar={p.podeCancelar} duplicarHref={p.duplicarHref} abrir={p.acaoInicial === "encerrar" || p.acaoInicial === "atualizar" ? p.acaoInicial : null} fimParaRenovar={p.renovacao?.fimAtual ?? null}
              relatorio={{ meses: mesesDoContrato({ inicio: chaveDiaCivil(c.dataInicio), fim: c.dataFim ? chaveDiaCivil(c.dataFim) : null }, chaveDiaCivil(hojeDiaCivil())), locais: p.locais.map(({ id, nome }) => ({ id, nome })) }} />
            {p.podeEditar && (
              <EditarContrato contratoId={c.id} proxima={p.proximaParcela ?? null} repeticao={c} referencia={c.nfseReferencia} abrirAoCarregar={p.acaoInicial === "editar"} />
            )}
            {p.renovacao && <RenovarContrato dados={p.renovacao} abrirAoCarregar={p.acaoInicial === "renovar"} />}
          </div>
        </div>
      </RodapeTelaCheia>
    </TelaCheia>
  );
}

/* ───────── Partes ───────── */

/** Uma parte do Atendimento, no endereço do `?aba=` */
function Parte({ id, children }: { id: string; children: ReactNode }) {
  return <div className="space-y-8" data-secao={id}>{children}</div>;
}

function InformacoesDaVenda({ contrato: c, licitacao, veClientes, diasAviso, podeEditar, podeCancelar, vendedor, vencimentos }: ContratoVisualizacaoProps) {
  const vig = vigencia(c, diasAviso);
  const nomeCliente = c.cliente.nomeFantasia || c.cliente.nome;
  const cliente = veClientes ? <Link href={`/clientes/${c.cliente.id}`} className="text-acento hover:underline" data-link-cliente>{nomeCliente}</Link> : nomeCliente;
  return (
    <Secao id="dados" titulo="Informações da venda" icone={<FileSignature className="w-3.5 h-3.5" />} colunas={4} linhas={[
      ["Cliente", cliente],
      ["Data de início", formatarData(c.dataInicio)],
      ["Dia da geração das vendas", rotuloDiaCurto(c.diaFaturamento) ?? "O dia de faturamento do cliente"],
      ["Próximo vencimento", vencimentos ? <ProximoVencimento key="prox" v={vencimentos} /> : null],
      ["Situação do contrato", (
        <span key="sit" className="flex flex-wrap items-center gap-1.5 pt-0.5" data-sinais-contrato>
          <MudarStatusContrato key={c.status} contratoId={c.id} status={c.status} podeMudar={podeEditar} podeCancelar={podeCancelar} atalhoPausar />
          <StatusPill tom={vig.tom} data-vigencia-contrato="">{vig.texto}</StatusPill>
        </span>
      )],
      ["Vendedor responsável", vendedor],
      ["CPF/CNPJ do cliente", c.cliente.cpfCnpj ? formatarCpfCnpj(c.cliente.cpfCnpj) : null],
      ["Tipo", LABELS_TIPO_CONTRATO[c.tipo] ?? c.tipo],
      ["Origem", c.origemOrcamento ? <LinkSePode key="ori" href={`/orcamentos/${c.origemOrcamento.id}`} className="text-acento hover:underline" data-origem-orcamento>{c.origemOrcamento.tipo === "PROPOSTA_CONTRATO" ? "Proposta" : "Orçamento"} {c.origemOrcamento.codigo}</LinkSePode>
        : licitacao ? <LinkSePode key="lic" href={`/licitacoes/${licitacao.id}?aba=execucao`} className="text-acento hover:underline" data-origem-licitacao>Licitação {licitacao.numero}</LinkSePode> : null],
      ["Ata de registro de preços", licitacao?.ataNumero ?? null],
      ["Cadastrado em", formatarData(c.criadoEm)],
      ["Atualizado em", c.atualizadoEm ? <span key="atu" data-contrato-atualizado>{formatarDataHora(c.atualizadoEm)}</span> : null],
    ]} />
  );
}

/** O Editar do contrato (não de uma cobrança só), com o bloco Contrato público aberto e ligado */
const hrefLigarPublico = (id: string) => `/contratos/${id}/editar?aplicar=TODAS&publico=1`;

/** O que o contrato é no órgão. Só no contrato público; o que não foi preenchido não aparece */
function DadosNoOrgao({ contratoId, orgao: o, podeEditar }: { contratoId: string; orgao: NonNullable<ContratoVisualizacaoProps["orgao"]>; podeEditar: boolean }) {
  const href = hrefLigarPublico(contratoId);
  if (!o.numero && !o.processo && !o.fiscal && !o.gestor && o.valorGlobal == null && o.limite == null && !o.dataBase && o.diasDoAteste == null) {
    return (
      <FormSection title="Contrato público" icon={<Landmark className="w-3.5 h-3.5" />}>
        <p className="text-sm text-ink-muted" data-orgao-vazio>
          Sem número, processo, fiscal e gestor do órgão.{" "}
          {podeEditar && <Link href={href} className="font-medium text-acento hover:underline" data-preencher-publico>Preencher</Link>}
        </p>
      </FormSection>
    );
  }
  return (
    <Secao id="orgao" titulo="Contrato público" icone={<Landmark className="w-3.5 h-3.5" />} colunas={4} linhas={[
      ["Nº do contrato no órgão", o.numero], ["Processo", o.processo],
      ["Limite de acréscimo", o.limite != null ? `${o.limite.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : null],
      ["Fiscal do contrato", o.fiscal], ["Gestor do contrato", o.gestor],
      ["Data-base do reajuste", o.dataBase ? formatarData(o.dataBase) : null], ["Prazo de pagamento", o.diasDoAteste != null ? `${o.diasDoAteste} dias depois do ateste` : null],
    ]} />
  );
}

/** "1 mês", "3 meses", "1 ano": de quanto em quanto tempo a venda se repete */
function textoRepetir(repeticao: Repeticao): string {
  const passo = passoCobranca(repeticao);
  if (passo % 12 === 0) return passo === 12 ? "1 ano" : `${passo / 12} anos`;
  return passo === 1 ? "1 mês" : `${passo} meses`;
}

function Recorrencia({ contrato: c, execucao }: ContratoVisualizacaoProps) {
  const meses = mesesDaVigencia(chaveDiaCivil(c.dataInicio), c.dataFim ? chaveDiaCivil(c.dataFim) : null);
  const restante = contratoContaComoAtivo(c.status) && c.dataFim ? textoRestante(chaveDiaCivil(c.dataFim), chaveDiaCivil(hojeDiaCivil())) : null;
  return (
      <Secao id="vigencia" titulo="Configurações de recorrência" icone={<CalendarDays className="w-3.5 h-3.5" />} colunas={4} linhas={[
        ["Repetir venda a cada", textoRepetir(c)],
        ["Vigência total", meses != null ? `${meses} ${meses === 1 ? "mês" : "meses"}` : "Indeterminada"],
        ["Vigência restante", restante],
        ["Data de término", c.dataFim ? formatarData(c.dataFim) : "Indeterminado"],
        // No contrato público o valor contratado está na Execução, parcela a parcela: dois totais diferentes confundiam
        ["Valor total da vigência", !execucao && c.valorTotal != null ? formatarMoeda(c.valorTotal) : null],
      ]} />
  );
}

function ReajusteEMulta({ contrato: c, podeEditar }: ContratoVisualizacaoProps) {
  return (
    <>
      <FormSection title="Reajuste anual" icon={<TrendingUp className="w-3.5 h-3.5" />}>
        {!c.reajusteAtivo ? (
          <p className="text-sm text-ink-muted" data-reajuste-desligado>Sem reajuste anual.</p>
        ) : (
          <div className="space-y-3" data-reajuste-contrato>
            <Linhas colunas={4} linhas={[
              ["Índice", c.reajusteIndice ? LABELS_INDICE_REAJUSTE[c.reajusteIndice] ?? c.reajusteIndice : null],
              ["Percentual ao ano", c.reajusteIndice === "PERCENTUAL_FIXO" && c.reajustePercentual != null ? `${c.reajustePercentual.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}%` : null],
              ["Mês de aniversário", c.reajusteDataBase ? "O mês da data-base" : c.reajusteMesAniversario ? LABELS_MES[c.reajusteMesAniversario] : "O mês do início"],
              ...(c.reajusteExigeAceite ? [["Pede o aceite do cliente", "Sim"] as [string, string]] : []),
              ["Avisar antes do aniversário", c.reajusteNotificar ? `Sim${c.reajusteNotificarDias != null ? `, ${c.reajusteNotificarDias} dias antes` : ""}` : "Não"],
              ["Último reajuste", textoUltimoReajuste(c.reajustes) ?? "Nenhum aplicado ainda"],
            ]} />
            <ProximoReajuste
              c={{ ...c, itens: c.itens?.map((i) => ({ ...i, servicoId: null })), desconto: { tipo: c.descontoTipo ?? null, valor: c.desconto ?? null } }} podeDecidir={podeEditar}
              decididos={c.reajustes.map((r) => r.anoReferencia).filter((a): a is number => typeof a === "number")}
            />
          </div>
        )}
      </FormSection>
      <FormSection title="Multa de rescisão" icon={<Scale className="w-3.5 h-3.5" />}>
        <p className="text-sm text-ink" data-multa-rescisao-contrato>{textoMultaRescisao(c.multaRescisaoTipo, c.multaRescisao)}</p>
      </FormSection>
    </>
  );
}

function PainelEscopo({ contrato: c, locais, limiteEquipamentos, horarioComercial }: ContratoVisualizacaoProps) {
  const equipe = nomeDaEquipePreventiva(c), reserva = nomeDaEquipeReserva(c);
  return (
    <>
      <FormSection title="Escopo dos serviços" icon={<ClipboardList className="w-3.5 h-3.5" />}>
        {c.descricaoServicos?.trim()
          ? <p className="text-sm text-ink whitespace-pre-wrap break-words" data-escopo-contrato>{c.descricaoServicos}</p>
          : <p className="text-sm text-ink-muted">Sem descrição dos serviços.</p>}
        {c.replicarDescricaoOs && <p className="text-xs text-ink-muted" data-replica-descricao>Vai junto na descrição das OS do plano.</p>}
      </FormSection>
      <FormSection title={ROTULO_EQUIPE_PREVENTIVA} icon={<Users className="w-3.5 h-3.5" />} dica={DICA_EQUIPE_PREVENTIVA}>
        <p className={cn("text-sm", equipe ? "text-ink" : "text-ink-muted")} data-equipe-preventiva>{equipe ?? "Sem equipe"}</p>
        {!equipe && c.status === "ATIVO" && <SugestaoDoCliente clienteId={c.cliente.id} contratoId={c.id} />}
        {reserva && <p className="mt-0.5 text-xs text-ink-muted" data-equipe-reserva>Reserva: {reserva}</p>}
      </FormSection>
      <FormSection title="Prazo de atendimento" icon={<Timer className="w-3.5 h-3.5" />} dica={DICA_PRAZO_DAQUI_EM_DIANTE}>
        <PrazosDoContrato regras={c.prazosAtendimento} horarioComercial={horarioComercial} />
      </FormSection>
      <FormSection title="Locais cobertos e equipamentos" icon={<MapPin className="w-3.5 h-3.5" />}>
        {locais.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum local neste contrato." data-sem-locais />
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
                  {l.mapa && (
                    <a href={l.mapa} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${l.nome} no mapa`} title="Abrir no mapa" data-mapa-local={l.id}
                      className="-my-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-acento hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento/60">
                      <MapPin className="w-4 h-4" aria-hidden />
                    </a>
                  )}
                  <span className="text-xs text-ink-muted shrink-0 tabular-nums" data-total-equipamentos={l.total}>
                    {l.total} {l.total === 1 ? "equipamento" : "equipamentos"}
                  </span>
                </div>
                {l.equipamentos && l.equipamentos.length > 0 && (
                  <ul className="mt-2 ml-7 divide-y divide-surface-linha border-t border-surface-linha" data-equipamentos-local={l.id}>
                    {l.equipamentos.map((e) => (
                      <li key={e.id} className="py-1.5 flex flex-wrap items-baseline gap-x-2 text-sm">
                        <Thermometer className="w-3.5 h-3.5 text-ink-subtle self-center" aria-hidden />
                        <LinkSePode href={`/equipamentos/${e.id}`} className="min-w-0 font-medium text-acento hover:underline" data-equipamento-contrato={e.id}>{e.rotulo}</LinkSePode>
                        <span className="min-w-0 text-xs text-ink-muted">{e.descricao}{e.ambiente ? ` · ${e.ambiente}` : ""}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {l.equipamentos && l.total > l.equipamentos.length && (
                  <LinkSePode semAcesso={null} href={`/equipamentos?cliente=${encodeURIComponent(c.cliente.id)}&unidade=${encodeURIComponent(l.id)}`} className="mt-2 ml-7 inline-block text-xs font-medium text-acento hover:underline" data-ver-todos-equipamentos={l.id}>
                    Ver os {l.total} equipamentos deste local
                  </LinkSePode>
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

/** D5: a multa de rescisão como a visualização mostra */
function textoMultaRescisao(tipo: string | null | undefined, valor: number | null | undefined): string {
  if (!tipo || valor == null || !(valor > 0)) return "Sem multa. Ao encerrar, o Frivo sugere só o proporcional do mês.";
  if (tipo === "PERCENTUAL") return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% do que falta da vigência, sugerida ao encerrar.`;
  return `${formatarMoeda(valor)}, sugerida ao encerrar.`;
}

/** Contratos PR3: "dd/mm/aaaa: +x% (R$ a para R$ b)" do último reajuste aplicado; null = nenhum */
function textoUltimoReajuste(reajustes: ReajusteItem[]): string | null {
  const r = ultimoReajuste(reajustes);
  if (!r) return null;
  const pct = Number(r.percentual).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const dePara = `${formatarMoeda(Number(r.valorAnterior))} para ${formatarMoeda(Number(r.valorNovo))}`;
  return `${formatarData(r.data)}: ${pct}% (${dePara})`;
}

function PainelFaturamento({ contrato: c, cobrancas, podeAbrirConta, veFaturamento, categoriaPadrao }: ContratoVisualizacaoProps) {
  const v = vencimentoParaEditar(c);
  const vencimento = v.tipoVencimento === "DIA_FIXO_MES"
    ? `${LABELS_TIPO_VENCIMENTO.DIA_FIXO_MES}${v.diaFixoMes ? `: dia ${v.diaFixoMes}` : ""}`
    : c.tipoVencimento === "DIAS_APOS_FATURAMENTO"
      ? c.diasAposVencimento === 0 ? "Dia da geração" : `${LABELS_TIPO_VENCIMENTO.DIAS_APOS_FATURAMENTO}${c.diasAposVencimento != null ? `: ${c.diasAposVencimento} dias` : ""}`
      : null;
  const etapas = [c.faturamentoAutomatico && "fatura", c.aprovacaoAutomatica && "aprovação", c.emitirNfseAuto && (c.nfseSoQuandoPago ? "NFS-e quando paga" : "NFS-e"), c.emitirBoletoAuto && "boleto"].filter(Boolean) as string[];
  return (
    <>
      <Secao id="pagamento" titulo="Pagamento" icone={<Receipt className="w-3.5 h-3.5" />} colunas={4} linhas={[
        ["Forma de pagamento", c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : null],
        ["Conta de recebimento", c.contaBancaria?.nome ?? null],
        ["Vencimento", vencimento],
        ["Vencimento em dia não útil", c.ajusteFinsDeSemana ? LABELS_AJUSTE_FIM_SEMANA[c.ajusteFinsDeSemana] ?? c.ajusteFinsDeSemana : null],
        ["1º vencimento", c.primeiroVencimento ? formatarData(c.primeiroVencimento) : null],
        ["Categoria financeira", <CategoriaDoContratoNaFicha key="cat" cat={categoriaDoContrato(c.categoriaFinanceira, categoriaPadrao)} />],
        ["Centro de custo", c.centroCusto?.nome ?? null],
        ["Observações de pagamento", c.observacoesPagamento ?? null],
      ]} />
      <Secao id="regra-faturamento" titulo="Nota fiscal e envio" icone={<FileText className="w-3.5 h-3.5" />} colunas={4} linhas={[
        ["Serviço da nota", c.servico ? `${c.servico.codigo ? `${c.servico.codigo} · ` : ""}${c.servico.nome}${(c.itens?.length ?? 0) > 1 ? " (e os dos outros itens)" : ""}` : "Sem serviço do catálogo nos itens"],
        ["Período na nota", c.nfseReferencia === "ANTERIOR" ? "Período anterior" : "Período corrente"],
        ["Observação da nota", c.observacaoNota ?? null],
        ["Faturamento automático", c.faturamentoAutomatico ? `Ligado (${etapas.join(", ")})` : "Desligado"],
        ["E-mail com os detalhes da cobrança", c.emailDetalhesDia ? `Todo dia ${c.emailDetalhesDia}` : null],
        ["Serviços avulsos das OS", c.faturamentoAdicionais === "CONSOLIDADO" ? "Consolidados na fatura do mês" : "Faturas separadas"],
        ["Materiais usados nas OS", c.materiaisCampo ? ROTULO_MODO[c.materiaisCampo as ModoMateriaisCampo] ?? c.materiaisCampo : ROTULO_SEM_MODO],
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
            {cobrancas.total === 0 && <PrimeiraVez compacto frase="Nenhuma cobrança gerada." data-sem-cobrancas />}
            {cobrancas.proximas.length > 0 && (
              <div data-cobrancas-proximas>
                <p className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">Próximas</p>
                <ContasReceberVinculadas variante="lista" contas={cobrancas.proximas} podeAbrir={podeAbrirConta} />
              </div>
            )}
            {cobrancas.ultimas.length > 0 && (
              <div data-cobrancas-ultimas>
                <p className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">Últimas</p>
                <ContasReceberVinculadas variante="lista" contas={cobrancas.ultimas} podeAbrir={podeAbrirConta} />
              </div>
            )}
            {/* Contratos PR3: o histórico das cobranças por ano (o ano da competência), do mais recente */}
            {(cobrancas.porAno?.length ?? 0) > 0 && (
              <div data-cobrancas-por-ano>
                <p className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">Histórico por ano</p>
                <table className={PLANILHA.tabela}>
                  <thead className="max-md:hidden">
                    <tr className={PLANILHA.cabecalho}>
                      <th className={cn(PLANILHA.th, "text-left")}>Ano</th>
                      <th className={cn(PLANILHA.th, "text-right")}>Cobranças</th>
                      <th className={cn(PLANILHA.th, "text-right")}>Total (R$)</th>
                      <th className={cn(PLANILHA.th, "text-right")}>Recebido (R$)</th>
                      <th className={cn(PLANILHA.th, "text-right")}>A receber (R$)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cobrancas.porAno!.map((a) => (
                      <tr key={a.ano} className={cn(PLANILHA.linha, "max-md:grid max-md:grid-cols-3 max-md:py-2")} data-ano-cobrancas={a.ano}>
                        <td className={cn(PLANILHA.td, "max-md:font-medium")}>{a.ano}</td>
                        <td className={cn(PLANILHA.td, PLANILHA.numero, "max-md:col-span-2", a.cobrancas === 1 ? "max-md:after:content-['_cobrança']" : "max-md:after:content-['_cobranças']")}>{a.cobrancas}</td>
                        <td className={cn(PLANILHA.td, PLANILHA.numero, ROTULO_CEL, "max-md:text-left max-md:before:content-['Total']")}>{valorSemMoeda(a.valor)}</td>
                        <td className={cn(PLANILHA.td, PLANILHA.numero, ROTULO_CEL, "max-md:before:content-['Recebido']")}>{valorSemMoeda(a.recebido)}</td>
                        <td className={cn(PLANILHA.td, PLANILHA.numero, ROTULO_CEL, "max-md:before:content-['A_receber']", a.aReceber > 0 ? "font-medium text-ink" : "text-ink-muted")}>{valorSemMoeda(a.aReceber)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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

function PainelRt({ contrato: c, art, artDigitada, artAnterior, artsSugeridas, veClientes, podeEditar }: ContratoVisualizacaoProps) {
  // Anotação do Edione (varredura operacional, PR 4): a ART se escolhe ou se cadastra na edição do contrato (aba RT)
  const escolher = podeEditar && (
    <Link href={`/contratos/${c.id}/editar?aba=rt`} className="text-sm font-medium text-acento hover:underline" data-escolher-art>
      {art ? "Trocar a ART" : "Escolher ou cadastrar a ART"}
    </Link>
  );
  return (
    <>
      <Secao id="rt" titulo="Responsável técnico" icone={<HardHat className="w-3.5 h-3.5" />} linhas={[
        ["Responsável técnico", c.responsavelTecnico ? [nomeComFormacao(c.responsavelTecnico), registroCompletoRt(c.responsavelTecnico)].filter(Boolean).join(" · ") : "Não definido"],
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
        ) : artDigitada ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm text-ink" data-art-legado>
              ART {artDigitada} <span className="text-ink-muted">(digitado, sem cadastro{c.artVencimento ? ` · vence ${formatarData(c.artVencimento)}` : ""})</span>
            </p>
            {escolher}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <PrimeiraVez compacto frase={artAnterior ? "Nenhuma ART atual neste contrato." : "Nenhuma ART ligada a este contrato."} data-sem-art />
            {artAnterior && (
              <span className="text-sm text-ink-muted" data-art-anterior={artAnterior.id}>
                Anterior: {veClientes
                  ? <AbrirArt artId={artAnterior.id} className="font-medium text-acento hover:underline tabular-nums">ART {numeroArt(artAnterior.numero)}</AbrirArt>
                  : <span className="tabular-nums">ART {numeroArt(artAnterior.numero)}</span>}, {artAnterior.encerrada ? "encerrada" : "retirada"} em {formatarData(artAnterior.em)}
              </span>
            )}
            {escolher}
          </div>
        )}
        <ArtSugeridaDoContrato contratoId={c.id} sugestoes={artsSugeridas ?? []} podeEditar={podeEditar} veClientes={veClientes} />
      </FormSection>
    </>
  );
}

function PainelHistorico({ contrato: c, podeEditar, reajusteDesfazivel, acrescimos, aditivos }: ContratoVisualizacaoProps) {
  return (
    <>
      <FormSection
        title="Aditivos e reajustes" icon={<TrendingUp className="w-3.5 h-3.5" />}
        dica={aditivos ? "O que mudou no valor do contrato. O termo assinado fica em Termos aditivos e apostilas."
          : "O termo assinado fica nos anexos. As mudanças de situação ficam no histórico de situação."}
      >
        <div className="space-y-3">
          {acrescimos && <AvisoAcrescimo a={acrescimos} />}
          {c.reajustes.length > 0
            ? <HistoricoReajustes reajustes={c.reajustes} desfazer={podeEditar && reajusteDesfazivel ? { contratoId: c.id, ...reajusteDesfazivel } : null} dispensaDe={podeEditar ? c.id : null} />
            : <PrimeiraVez compacto frase="Nenhum reajuste decidido." data-sem-reajustes />}
          {/* No contrato particular não há registro de aditivo: o termo assinado vai nos anexos; valor e situação ficam aqui */}
          {!aditivos && <p className="text-xs text-ink-muted" data-nota-aditivos>O termo aditivo assinado fica em “Contrato assinado e anexos”.</p>}
        </div>
      </FormSection>
      <FormSection title="Histórico de situação" icon={<BellRing className="w-3.5 h-3.5" />}>
        <HistoricoStatusContrato historico={c.historicoStatus} />
      </FormSection>
    </>
  );
}

/* ───────── Peças ───────── */

type Linha = [string, ReactNode | null | undefined];

function Linhas({ linhas, colunas = 2 }: { linhas: Linha[]; colunas?: 2 | 4 }) {
  return (
    <dl className={cn("grid gap-x-8 gap-y-3", colunas === 4 ? "grid-cols-2 gap-x-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-8" : "sm:grid-cols-2")}>
      {linhas.filter(([, v]) => v != null && v !== "").map(([rotulo, valor]) => (
        <div key={rotulo} className="min-w-0">
          <dt className="text-xs text-ink-muted">{rotulo}</dt>
          <dd className="text-sm text-ink break-words">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** O valor sem "R$", para a coluna cujo título já diz (R$) */
const valorBR = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** No celular a linha da tabela vira bloco: o nome da coluna fica em cima do número */
const ROTULO_CEL = "max-md:before:block max-md:before:text-[11px] max-md:before:font-normal max-md:before:text-ink-muted";

/** Os itens de serviço do contrato (como na venda recorrente): serviço, detalhe, quantidade, valor unitário e subtotal */
export function ItensDaVisualizacao({ c }: { c: ContratoParaVer }) {
  const gravados = c.itens ?? [];
  const linhas = itensDaCobranca({ ...c, servicoId: null, itens: gravados.map((i) => ({ ...i, servicoId: null })) });
  const totais = totaisDoContrato(linhas, { tipo: c.descontoTipo ?? null, valor: c.desconto ?? null });
  return (
    <FormSection title="Itens da venda" icon={<ClipboardList className="w-3.5 h-3.5" />} dica="Itens e valores da próxima venda prevista.">
      {linhas.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum item neste contrato." texto="Sem itens, o contrato não gera cobrança." data-sem-itens />
      ) : (
        <div className="space-y-3" data-itens-visualizacao>
          <div className="md:overflow-x-auto">
            <table className="w-full text-sm max-md:block">
              <thead className="max-md:hidden">
                <tr className="text-left text-xs text-ink-muted border-b border-surface-border">
                  <th className="py-2 pr-3 font-medium">Serviço</th>
                  <th className="py-2 pr-3 font-medium">Detalhes</th>
                  <th className="py-2 pr-3 font-medium text-right">Quantidade</th>
                  <th className="py-2 pr-3 font-medium text-right">Valor unitário (R$)</th>
                  <th className="py-2 font-medium text-right">Subtotal (R$)</th>
                </tr>
              </thead>
              <tbody className="max-md:block">
                {linhas.map((it, i) => {
                  const sv = gravados[i]?.servico;
                  // O detalhe igual ao nome do serviço não se repete: no computador fica "—"; no celular, só ele
                  const repetido = !!sv && it.descricao.trim() === sv.nome.trim();
                  return (
                    <tr key={gravados[i]?.id ?? i} className="border-b border-surface-linha last:border-0 max-md:grid max-md:grid-cols-[1fr_auto] max-md:py-2" data-item-contrato>
                      <td className={cn("md:py-2 pr-3 text-ink max-md:order-3 max-md:text-xs", repetido && "max-md:invisible")}>{sv ? `${sv.codigo ? `${sv.codigo} · ` : ""}${sv.nome}` : <span className="text-ink-muted">Sem serviço do catálogo</span>}</td>
                      <td className="md:py-2 pr-3 text-ink break-words max-md:order-1">{repetido ? <><span className="md:hidden">{it.descricao}</span><span className="text-ink-muted max-md:hidden">—</span></> : it.descricao}</td>
                      <td className="md:py-2 md:pr-3 text-right tabular-nums max-md:order-4 max-md:text-xs max-md:text-ink-muted">
                        {it.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}<span className="md:hidden"> × {formatarMoeda(it.valorUnitario)}</span>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums max-md:hidden">{valorBR(it.valorUnitario)}</td>
                      <td className="md:py-2 text-right tabular-nums max-md:order-2"><span className="md:hidden">R$ </span>{valorBR(subtotalDoItem(it))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end justify-end gap-3 text-right tabular-nums" data-total-itens-visualizacao>
            <div><p className="text-[11px] text-ink-muted">Itens (R$)</p><p className="text-sm font-semibold">{formatarMoeda(totais.itens)}</p></div>
            <span className="pb-0.5 text-ink-muted">−</span>
            <div><p className="text-[11px] text-ink-muted">Desconto{c.descontoTipo === "PERCENTUAL" && c.desconto ? ` (${c.desconto.toLocaleString("pt-BR")}%)` : ""} (R$)</p><p className="text-sm font-semibold text-atrasado-texto">{formatarMoeda(totais.desconto)}</p></div>
            <span className="pb-0.5 text-ink-muted">=</span>
            <div><p className="text-[11px] text-ink-muted">Total líquido (R$)</p><p className="text-base font-bold">{formatarMoeda(totais.liquido)}</p></div>
          </div>
        </div>
      )}
    </FormSection>
  );
}

/** D1: a categoria das cobranças; sem a do contrato e sem padrão na empresa, em destaque (as contas nascem sem categoria) */
function CategoriaDoContratoNaFicha({ cat }: { cat: ReturnType<typeof categoriaDoContrato> }) {
  return (
    <span className={cat.origem === "NENHUMA" ? "text-atencao-texto font-medium" : undefined} data-categoria-contrato={cat.origem.toLowerCase()}>
      {textoCategoriaDoContrato(cat)}
    </span>
  );
}

function Secao({ id, titulo, icone, linhas, colunas }: { id: string; titulo: string; icone: ReactNode; linhas: Linha[]; colunas?: 2 | 4 }) {
  return (
    <FormSection title={titulo} icon={icone}>
      <div data-secao-contrato={id}><Linhas linhas={linhas} colunas={colunas} /></div>
    </FormSection>
  );
}

/** O prazo prometido por prioridade do chamado, como texto ("Normal: comparecer em 24 h · resolver em 72 h") */
function PrazosDoContrato({ regras, horarioComercial }: { regras: RegraAtendimento[]; horarioComercial: string }) {
  const ordenadas = [...regras].sort((a, b) => (PRIORIDADES as readonly string[]).indexOf(a.prioridade) - (PRIORIDADES as readonly string[]).indexOf(b.prioridade));
  if (!ordenadas.length) return <PrimeiraVez compacto frase="Nenhum prazo de atendimento definido." data-sem-prazos />;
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

const textoDias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/**
 * A pílula da vigência (pelo dia de Brasília). Contrato ativo: "Vence em 12 dias" (em atenção dentro dos dias de aviso
 * da empresa), "Vence hoje", "Vencido há 3 dias". CT-01: o que não está ativo (encerrado, cancelado, suspenso,
 * aguardando assinatura) não "vence": mostra só até quando vai a vigência.
 */
function vigencia(c: { status: string; dataFim: Data | null }, diasAviso: number): { texto: string; tom: TomStatus } {
  const dias = c.dataFim ? diasAteDiaCivil(c.dataFim) : null;
  if (dias == null) return { texto: "Vigência indeterminada", tom: "previsto" };
  if (!contratoContaComoAtivo(c.status)) {
    return { texto: `${dias < 0 ? "Vigência terminou em" : "Vigência até"} ${formatarData(c.dataFim!)}`, tom: "previsto" };
  }
  if (dias < 0) return { texto: `Vencido há ${textoDias(-dias)}`, tom: "atrasado" };
  if (dias === 0) return { texto: "Vence hoje", tom: "atencao" };
  return { texto: `Vence em ${textoDias(dias)}`, tom: dias <= diasAviso ? "atencao" : "ok" };
}
