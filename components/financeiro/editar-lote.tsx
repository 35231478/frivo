"use client";

import { useRef, useState } from "react";
import { CheckCircle2, Loader2, Paperclip, X, XCircle } from "lucide-react";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { Button } from "@/components/ui/button";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { Dica } from "@/components/ui/dica";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Textarea } from "@/components/ui/textarea";
import { ACCEPT_ANEXO_RECEBER, erroDoArquivo, motivoAnexoRecusado } from "@/lib/financeiro/anexos-receber";
import { camposDoEditarLote, editarContas, type CamposEditarLote, type ResultadoEditarLote } from "@/lib/financeiro/editar-lote";
import type { TipoLista } from "@/lib/financeiro/acoes-lote";
import { cn } from "@/lib/utils";

const VAZIO: CamposEditarLote = { pessoaId: "", competencia: "", categoriaId: "", centroCustoId: "", observacao: "" };

/**
 * "Editar" com mais de uma conta marcada (Ações em lote), como no Conta Azul: só o que for preenchido muda; o vazio
 * fica como está em cada conta. Cada conta passa pela mesma gravação do Editar dela (lib/financeiro/editar-lote), com
 * as mesmas travas: a que não aceita fica como estava e aparece com o motivo.
 */
export function EditarEmLote({ tipo, contas, onFechar }: {
  tipo: TipoLista; contas: { id: string; numero: string }[]; onFechar: (mudou: boolean) => void;
}) {
  const [f, setF] = useState<CamposEditarLote>(VAZIO);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erroArquivo, setErroArquivo] = useState("");
  const [feitas, setFeitas] = useState<number | null>(null);
  const [resultado, setResultado] = useState<ResultadoEditarLote | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const upd = <K extends keyof CamposEditarLote>(k: K, v: CamposEditarLote[K]) => setF((x) => ({ ...x, [k]: v }));
  const enviando = feitas !== null;
  const nada = !Object.keys(camposDoEditarLote(tipo, f)).length && !arquivos.length;

  function escolher(lista: FileList | null) {
    const novos = [...(lista ?? [])];
    if (seletor.current) seletor.current.value = "";
    const recusado = novos.map((a) => ({ a, motivo: motivoAnexoRecusado(a) })).find((x) => x.motivo);
    setErroArquivo(recusado ? erroDoArquivo(recusado.a.name, recusado.motivo!) : "");
    setArquivos((xs) => [...xs, ...novos.filter((a) => !motivoAnexoRecusado(a))]);
  }
  async function salvar() {
    setFeitas(0);
    const r = await editarContas(tipo, contas, f, arquivos, setFeitas);
    setFeitas(null); setResultado(r);
  }

  if (resultado) {
    const n = resultado.feitas.length, i = resultado.ignoradas.length;
    return (
      <div className="space-y-4" data-resultado-lote>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5 font-semibold text-success-700" data-feitas><CheckCircle2 className="w-4 h-4" /> {n} {n === 1 ? "editada" : "editadas"}</span>
          <span className={cn("flex items-center gap-1.5 font-semibold", i ? "text-atencao-texto" : "text-ink-muted")} data-ignoradas-n><XCircle className="w-4 h-4" /> {i} com aviso</span>
        </div>
        {i > 0 && (
          <ul className="rounded-lg border border-surface-border divide-y divide-surface-border max-h-56 overflow-y-auto" data-ignoradas>
            {resultado.ignoradas.map((x) => (
              <li key={x.id} className="px-3 py-1.5 text-sm flex flex-wrap gap-x-2" data-ignorada={x.id}>
                <span className="font-mono text-xs text-ink-muted pt-0.5">{x.numero}</span> <span className="text-ink flex-1 min-w-0">{x.motivo}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end"><Button onClick={() => onFechar(resultado.mudou)} data-fechar-lote>Fechar</Button></div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-form-lote="editar">
      <p className="text-sm text-ink-muted">
        Só o que for preenchido muda.{" "}
        <Dica rotulo="Editar em lote" texto="O campo vazio fica como está em cada conta. Valem as travas do Editar: a conta que não aceita a mudança fica como estava e aparece com o motivo." />
      </p>
      <FormGrid>
        <FormField label={tipo === "receber" ? "Cliente" : "Fornecedor"}>
          {tipo === "receber"
            ? <ClienteCombobox value={f.pessoaId} onChange={(v) => upd("pessoaId", v)} />
            : <SeletorCadastro entidade="fornecedores" valor={f.pessoaId} vazio="Não alterar" onChange={(v) => upd("pessoaId", v)} semCriar />}
        </FormField>
        <FormField label="Data de competência"><InputData value={f.competencia} onChange={(v) => upd("competencia", v)} aria-label="Data de competência" /></FormField>
        <FormField label="Categoria"><SeletorCategoria tipo={tipo === "receber" ? "RECEITA" : "DESPESA"} valor={f.categoriaId} vazio="Não alterar" onChange={(v) => upd("categoriaId", v)} /></FormField>
        <FormField label="Centro de custo"><SeletorCadastro entidade="centros-custo" valor={f.centroCustoId} vazio="Não alterar" onChange={(v) => upd("centroCustoId", v)} semCriar /></FormField>
      </FormGrid>
      <FormField label="Observações" dica="Substitui a observação de cada conta marcada.">
        <Textarea value={f.observacao} onChange={(e) => upd("observacao", e.target.value)} rows={3} maxLength={2000} aria-label="Observações" data-observacao-lote />
      </FormField>
      <FormField label="Anexo" error={erroArquivo || undefined} dica="PDF ou imagem de até 5 MB. O arquivo entra em cada conta marcada.">
        <div className="space-y-2">
          <input ref={seletor} type="file" multiple accept={ACCEPT_ANEXO_RECEBER} className="hidden" aria-label="Arquivos" onChange={(e) => escolher(e.target.files)} data-arquivo-lote />
          <Button type="button" variant="secondary" size="sm" onClick={() => seletor.current?.click()}><Paperclip className="w-4 h-4" /> Escolher arquivo</Button>
          {arquivos.map((a, i) => (
            <p key={`${a.name}-${i}`} className="flex items-center gap-2 text-sm text-ink" data-arquivo-escolhido>
              <span className="truncate">{a.name}</span>
              <button type="button" onClick={() => setArquivos((xs) => xs.filter((_, j) => j !== i))} aria-label={`Tirar ${a.name}`} className="p-1 rounded text-ink-muted hover:text-ink"><X className="w-3.5 h-3.5" /></button>
            </p>
          ))}
        </div>
      </FormField>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={() => onFechar(false)} disabled={enviando}>Cancelar</Button>
        <Button onClick={() => void salvar()} disabled={nada || enviando} data-confirmar-lote>
          {enviando ? <><Loader2 className="w-4 h-4 animate-spin" /> {feitas} de {contas.length}</> : `Salvar (${contas.length})`}
        </Button>
      </div>
    </div>
  );
}
