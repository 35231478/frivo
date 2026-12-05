import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { ATENCAO, valorSimNao } from "@/lib/formularios/perguntas";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { ROTULO_SEM_HORARIO } from "@/lib/calendario/grid";
import { acento } from "@/lib/ui/tokens";
import { textoTecnicosAtividade } from "@/lib/atividade-equipe";
import { FotosRelatorio, PRESO_AO_SEGUINTE } from "@/components/relatorio/fotos-relatorio";

export interface AtividadeSecao {
  id: string;
  titulo: string;
  criadoEm: Date | string;
  dataAgendada?: Date | string | null;
  /** Visita "sem horário": o início sai só com o dia (nunca o meio-dia gravado) */
  semHorario?: boolean | null;
  duracaoMin?: number | null;
  observacao?: string | null;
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
function duracaoTxt(min?: number | null): string {
  if (!min) return "—";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}

/** Corpo de uma atividade: execução técnica + questionário + registro fotográfico. */
export function SecaoAtividade({ atividade, numero }: { atividade: AtividadeSecao; numero?: number }) {
  const fotos = atividade.respostas.filter(ehFotoAqui);
  const respostas = atividade.respostas.filter((r) => !ehFotoAqui(r) && r.campo.tipo !== "FOTO" && (r.resposta ?? "").trim());

  // Sem `break-inside: avoid` na atividade inteira (com fotos ela passa de uma página): as fotos vão em linhas que não
  // se partem, com o título "Registro fotográfico" preso à primeira (FotosRelatorio)
  return (
    <div>
      <div className="flex items-center gap-2 flex-wrap mb-2">
        {numero != null && <span className="w-6 h-6 rounded-full bg-acento text-white text-xs font-bold flex items-center justify-center shrink-0">{numero}</span>}
        <h3 className="font-bold text-ink">{atividade.titulo}</h3>
        {atividade.tipoOs && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full text-ink-muted bg-surface-page border border-surface-border"><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: atividade.tipoOs.cor ?? acento.DEFAULT }} aria-hidden />{atividade.tipoOs.nome}</span>
        )}
      </div>
      <p className="text-xs text-ink-muted mb-3">
        <span data-tecnicos-relatorio>{textoTecnicosAtividade(atividade, { especialidades: true }) ?? "Sem técnico"}</span> · Início {atividade.dataAgendada && atividade.semHorario ? `${formatarData(atividade.dataAgendada)}, ${ROTULO_SEM_HORARIO}` : formatarDataHora(atividade.dataAgendada ?? atividade.criadoEm)} · Duração {duracaoTxt(atividade.duracaoMin)}
      </p>

      {(atividade.observacao || atividade.resumo) && (
        <div className="mb-3">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-1">Descrição da atividade</p>
          <p className="text-sm text-ink whitespace-pre-wrap">{atividade.observacao || atividade.resumo}</p>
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
            fotos={fotos.map((r) => ({ url: r.arquivoUrl!, legenda: `${r.campo.label} · ${formatarDataHora(atividade.criadoEm)}`, ...(r.arquivoCheio && { urlCheia: r.arquivoCheio }) }))} />
        </div>
      )}
    </div>
  );
}
