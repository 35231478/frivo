import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { ATENCAO, valorSimNao } from "@/lib/formularios/perguntas";
import { formatarData, formatarInstante } from "@/lib/utils";
import { ROTULO_SEM_HORARIO } from "@/lib/calendario/grid";
import { acento } from "@/lib/ui/tokens";
import { textoTecnicosAtividade } from "@/lib/atividade-equipe";
import { FotosRelatorio, PRESO_AO_SEGUINTE } from "@/components/relatorio/fotos-relatorio";
import { ROTULO_TEMPO_EM_SERVICO, horasReais, textoHora, textoTempoEmServico, type HorasReais } from "@/lib/relatorio-os/horas";
import { textoDoTecnico } from "@/lib/relatorio-os/texto-atividade";
import type { Intervalo } from "@/lib/pausas/regras";

export interface AtividadeSecao {
  id: string;
  titulo: string;
  criadoEm: Date | string;
  dataAgendada?: Date | string | null;
  /** Visita "sem horário": o início sai só com o dia (nunca o meio-dia gravado) */
  semHorario?: boolean | null;
  duracaoMin?: number | null;
  /** R4: as horas reais que o app gravou (lib/relatorio-os/horas); ausentes, só o agendado */
  iniciadaEm?: Date | string | null;
  concluidaEm?: Date | string | null;
  avisosCliente?: { evento: string; registradoEm: Date | string }[];
  pausas?: Intervalo[];
  observacao?: string | null;
  /** R4: o texto do técnico corrigido pelo escritório (vale no lugar da observação) */
  relatorioTexto?: string | null;
  resumo?: string | null;
  tipoOs?: { nome: string; cor?: string | null } | null;
  // PJ4.2 (decisão 8): as especialidades já chegam conforme a empresa (desligada: vazias) — o carregador decide
  tecnico?: { nome: string; especialidades?: string[] | null } | null;
  tecnicosEquipe?: { tecnico: { nome: string; especialidades?: string[] | null } }[];
  equipe?: { nome: string } | null;
  /** `arquivoCheio`: a foto já apontada para a rota do link (lib/relatorio-os/foto-link › linkarRespostas) */
  respostas: { id?: string; resposta: string | null; arquivoUrl: string | null; arquivoCheio?: string | null; campo: { label: string; tipo: string } }[];
}

function ehImagem(url: string | null): boolean { return !!url && /^data:image\//.test(url); }
type RespostaSecao = AtividadeSecao["respostas"][number];
const ehFotoAqui = (r: RespostaSecao) => !!r.arquivoCheio || ehImagem(r.arquivoUrl) || (r.campo.tipo === "FOTO" && !!r.arquivoUrl);

/**
 * R4: as horas da visita em texto: as REAIS (chegada, início, fim, tempo em serviço com as pausas), só as que existem. Sem nenhuma, o agendado
 * com o rótulo de agendado (nunca como "Início"); visita sem horário, só o dia.
 */
export function textoHoras(h: HorasReais, agendada: { dataAgendada?: Date | string | null; semHorario?: boolean | null; criadoEm?: Date | string }): string {
  const partes = [
    h.chegada && `Chegada ${textoHora(h.chegada, h.dia)}`,
    h.inicio && `Início ${textoHora(h.inicio, h.dia)}`,
    h.fim && `Fim ${textoHora(h.fim, h.dia)}`,
    textoTempoEmServico(h) && `${ROTULO_TEMPO_EM_SERVICO} ${textoTempoEmServico(h)}`,
  ].filter(Boolean);
  if (partes.length) return [h.dia && formatarData(h.dia), ...partes].filter(Boolean).join(" · ");
  const quando = agendada.dataAgendada ?? null;
  if (!quando) return "";
  return `Agendada para ${agendada.semHorario ? `${formatarData(quando)}, ${ROTULO_SEM_HORARIO}` : formatarInstante(quando, "dd/MM/yyyy 'às' HH:mm")}`;
}

/**
 * Corpo de uma atividade: execução técnica + questionário + registro fotográfico. `semHorasERelato` (R4, relatório
 * da atividade): as horas e o texto do técnico já saem no topo do documento. `semCabecalho` (revisão do relatório ao
 * cliente): o título, o tipo e os técnicos já saem na "Execução técnica" (serviço e equipe), sem repetir.
 */
export function SecaoAtividade({ atividade, numero, semHorasERelato = false, semCabecalho = false }: { atividade: AtividadeSecao; numero?: number; semHorasERelato?: boolean; semCabecalho?: boolean }) {
  const fotos = atividade.respostas.filter(ehFotoAqui);
  const respostas = atividade.respostas.filter((r) => !ehFotoAqui(r) && r.campo.tipo !== "FOTO" && (r.resposta ?? "").trim());
  const horas = semHorasERelato ? "" : textoHoras(horasReais(atividade), atividade);
  const relato = semHorasERelato ? null : textoDoTecnico(atividade);

  // Sem `break-inside: avoid` na atividade inteira (com fotos ela passa de uma página): as fotos vão em linhas que não
  // se partem, com o título "Registro fotográfico" preso à primeira (FotosRelatorio)
  if (semCabecalho && !respostas.length && !fotos.length) return null;
  return (
    <div>
      {!semCabecalho && <>
      <div className="flex items-center gap-2 flex-wrap mb-2">
        {numero != null && <span className="w-6 h-6 rounded-full bg-acento text-white text-xs font-bold flex items-center justify-center shrink-0">{numero}</span>}
        <h3 className="font-bold text-ink">{atividade.titulo}</h3>
        {atividade.tipoOs && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full text-ink-muted bg-surface-page border border-surface-border"><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: atividade.tipoOs.cor ?? acento.DEFAULT }} aria-hidden />{atividade.tipoOs.nome}</span>
        )}
      </div>
      <p className="text-xs text-ink-muted mb-3">
        <span data-tecnicos-relatorio>{textoTecnicosAtividade(atividade, { especialidades: true }) ?? "Sem técnico"}</span>
        {horas && <span data-horas-relatorio> · {horas}</span>}
      </p>
      </>}

      {/* R4: o texto que o técnico escreveu (nunca o resumo montado pela máquina com as respostas do formulário) */}
      {relato && (
        <div className="mb-3">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-1">Relato do técnico</p>
          <p className="text-sm text-ink whitespace-pre-wrap" data-relato-tecnico>{relato}</p>
        </div>
      )}

      {respostas.length > 0 && (
        <div className="mb-3">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-1">Questionário</p>
          <div className="space-y-2">
            {respostas.map((r, i) => (
              <div key={i}>
                <p className="text-sm font-semibold text-ink">{r.campo.label}</p>
                {r.campo.tipo === "SIM_NAO" ? (
                  <p className="text-sm inline-flex items-center gap-1.5">{valorSimNao(r.resposta) === "Sim"
                    ? <><CheckCircle2 className="w-4 h-4 text-ok-texto" aria-hidden /> Sim</>
                    : valorSimNao(r.resposta) === ATENCAO
                      ? <><AlertTriangle className="w-4 h-4 text-atencao-texto" aria-hidden /> {ATENCAO}</>
                      : <><XCircle className="w-4 h-4 text-atrasado-texto" aria-hidden /> Não</>}</p>
                ) : (
                  <p className="text-sm text-ink-muted whitespace-pre-wrap">{r.resposta}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {fotos.length > 0 && (
        <div className="mb-3">
          <FotosRelatorio tituloUnico={false}
            cabeca={<p className="text-xs uppercase tracking-wider text-ink-muted mb-1" style={PRESO_AO_SEGUINTE}>Registro fotográfico</p>}
            // R4: as fotos de cada pergunta juntas, sob o nome dela (uma vez só, sem repetir embaixo de cada foto)
            fotos={fotos.map((r) => ({ url: r.arquivoUrl!, legenda: "", item: r.campo.label, ...(r.arquivoCheio && { urlCheia: r.arquivoCheio }) }))} />
        </div>
      )}
    </div>
  );
}
