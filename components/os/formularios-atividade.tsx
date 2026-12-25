"use client";

/**
 * O formulário vinculado ao TIPO DE OS na execução do escritório: uma vez por atividade, acima dos equipamentos.
 * Cada resposta grava na hora, só aquela pergunta. O app tem a tela dele (components/tecnico/formulario-atividade).
 */
import { CircleCheck } from "lucide-react";
import { CampoFormulario, type CampoTela } from "@/components/os/execucao-equipamento";
import { camposVisiveis, progressoDoFormulario, type CondicaoPergunta } from "@/lib/formularios/perguntas";
import { textoObrigatorio } from "@/lib/tecnico/formularios-atividade";
import type { FormularioDaAtividade } from "@/lib/execucao/pendencias";

export type FormularioAtividadeNaTela = FormularioDaAtividade & { campos: (CampoTela & { condicao?: CondicaoPergunta | null })[] };

export function FormulariosDaAtividade({ formularios, somenteLeitura, onSalvar }: {
  formularios: readonly FormularioAtividadeNaTela[] | undefined; somenteLeitura: boolean;
  onSalvar: (formularioId: string, campoId: string, v: { resposta?: string | null; arquivoUrl?: string | null }) => void;
}) {
  if (!formularios?.length) return null;
  return (
    <div className="space-y-3 mb-3" data-formularios-atividade>
      {formularios.map((f) => {
        const p = progressoDoFormulario(f);
        const obrigatorio = textoObrigatorio(f);
        return (
          <section key={f.id} aria-label={f.nome} className="bg-white rounded-card border border-surface-border px-4 py-3 space-y-3" data-formulario-atividade={f.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink [overflow-wrap:anywhere]">{f.nome}</h2>
                <p className="text-xs text-ink-muted"><span className="tabular-nums" data-progresso-formulario>{p.feitas} de {p.total}</span>{obrigatorio && ` · ${obrigatorio}`}</p>
              </div>
              {p.total > 0 && p.feitas === p.total && <CircleCheck className="w-5 h-5 shrink-0 text-success-600" aria-label="Respondido" />}
            </div>
            {camposVisiveis(f.campos, f.respostas).map((c) => (
              <CampoFormulario key={c.id} campo={c} valor={f.respostas[c.id]} somenteLeitura={somenteLeitura} onSalvar={(v) => onSalvar(f.id, c.id, v)} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
