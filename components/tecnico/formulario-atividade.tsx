"use client";

/**
 * O formulário do TIPO DE OS no app: uma vez por atividade, sem equipamento (com e sem sinal, pela fila).
 *  - Na OS: um cartão por formulário, acima das abas, com o andamento e quando é obrigatório.
 *  - Aberto: as perguntas numa tela só; "Continuar" segue para a OS (ou para o primeiro equipamento, no início).
 * Regras: lib/tecnico/formularios-atividade.ts.
 */
import { ChevronRight, CircleCheck, ClipboardList } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARTAO } from "@/components/tecnico/grade";
import { BarraInterna } from "@/components/tecnico/barra-interna";
import { CabecalhoSecao } from "@/components/tecnico/abas-os";
import { CampoFormulario } from "@/components/os/execucao-equipamento";
import { faltasDosFormularios, type FaltaFormulario } from "@/lib/execucao/pendencias";
import { camposVisiveis, progressoDoFormulario } from "@/lib/formularios/perguntas";
import { TITULO_FORMULARIOS, textoObrigatorio, textoRespostasQueFaltam } from "@/lib/tecnico/formularios-atividade";
import type { ExecucaoTela, FormularioAtividadeTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

type Registrar = (ops: NovaOperacao[]) => Promise<void>;

/** Os cartões da OS; o toque abre o formulário (antes de chegar, quem chama só avisa) */
export function FormulariosDaOs({ x, onAbrir }: { x: Pick<ExecucaoTela, "formulariosAtividade">; onAbrir: (formularioId: string) => void }) {
  if (!x.formulariosAtividade?.length) return null;
  return (
    <section className="space-y-2" data-formularios-atividade>
      <CabecalhoSecao titulo={TITULO_FORMULARIOS} />
      {x.formulariosAtividade.map((f) => <CartaoFormulario key={f.id} f={f} onClick={() => onAbrir(f.id)} />)}
    </section>
  );
}

export function CartaoFormulario({ f, falta, onClick }: { f: FormularioAtividadeTela; /** Na folha do que falta: as perguntas sem resposta */ falta?: FaltaFormulario; onClick: () => void }) {
  const p = progressoDoFormulario(f);
  const pronto = p.total > 0 && p.feitas === p.total;
  const obrigatorio = textoObrigatorio(f);
  return (
    <button type="button" onClick={onClick} data-formulario-atividade={f.id} data-pronto={pronto || undefined}
      className={cn(CARTAO, "w-full min-h-[56px] px-3 py-2.5 text-left flex items-center gap-3 active:bg-surface-alt touch-target")}>
      {pronto ? <CircleCheck className="w-6 h-6 shrink-0 text-success-600" aria-hidden /> : <ClipboardList className="w-6 h-6 shrink-0 text-ink-muted" aria-hidden />}
      <span className="flex-1 min-w-0">
        <span className="block text-base font-semibold text-ink [overflow-wrap:anywhere]">{f.nome}</span>
        {falta ? falta.campos.map((c, i) => <span key={i} className="block text-sm font-semibold text-ink" data-falta-item>{c}</span>)
          : obrigatorio && <span className="block text-sm text-ink-muted">{obrigatorio}</span>}
      </span>
      <span className="shrink-0 text-sm font-semibold text-ink-muted tabular-nums" data-progresso-formulario>{p.feitas} de {p.total}</span>
      <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
    </button>
  );
}

export function TelaFormularioAtividade({ x, f, so, registrar, onVoltar, onContinuar }: {
  x: ExecucaoTela; f: FormularioAtividadeTela; so: boolean; registrar: Registrar; onVoltar: () => void; onContinuar: () => void;
}) {
  const p = progressoDoFormulario(f);
  const obrigatorio = textoObrigatorio(f);
  // Conta o que falta em qualquer dos momentos que o exigem
  const falta = obrigatorio ? faltasDosFormularios([{ ...f, obrigatorioConcluir: true }], "concluir")[0]?.campos.length ?? 0 : 0;
  return (
    <div className="space-y-4" data-vista="formulario-atividade" data-formulario={f.id}>
      <BarraInterna voltar={{ rotulo: "OS", onClick: onVoltar }} titulo={x.os.numero} tituloFixo />
      <section className={cn(CARTAO, "p-4 space-y-4")}>
        <div className="space-y-1">
          <h1 className="text-lg font-bold text-ink [overflow-wrap:anywhere]" data-nome-formulario>{f.nome}</h1>
          <p className="text-sm text-ink-muted"><span className="tabular-nums" data-progresso-formulario>{p.feitas} de {p.total}</span>{obrigatorio && ` · ${obrigatorio}`}</p>
        </div>
        <div className="space-y-4" data-form-atividade>
          {camposVisiveis(f.campos, f.respostas).map((c) => (
            <CampoFormulario key={c.id} campo={c} valor={f.respostas[c.id]} somenteLeitura={so}
              onSalvar={(v) => void registrar([{ tipo: "formularioAtividade", atividadeId: x.atividade.id, dados: { formularioId: f.id, campoId: c.id, ...v } }])} />
          ))}
        </div>
      </section>
      {falta > 0 && !so && <p className="text-sm font-semibold text-ink" role="status" data-faltam-respostas={falta}>{textoRespostasQueFaltam(falta)}</p>}
      <button type="button" onClick={onContinuar} data-continuar-formulario
        className="w-full rounded-card bg-primary-600 text-white py-4 text-base font-bold active:bg-primary-700 touch-target">{so ? "Voltar para a OS" : "Continuar"}</button>
    </div>
  );
}
