"use client";

import { useRef, useState } from "react";
import { Loader2, Paperclip, X } from "lucide-react";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { Dica } from "@/components/ui/dica";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { Textarea } from "@/components/ui/textarea";
import { ACCEPT_ANEXO_RECEBER, erroDoArquivo, motivoAnexoRecusado } from "@/lib/financeiro/anexos-receber";
import { avisoDoEditarLote, editarPartes, partesComMudanca, type CamposEditarLote, type ParteEditarLote } from "@/lib/financeiro/editar-lote";
import type { TipoLista } from "@/lib/financeiro/acoes-lote";

const COMUNS = { competencia: "", centroCustoId: "", observacao: "" };
const DO_LADO = { pessoaId: "", categoriaId: "" };

/**
 * "Editar" com mais de uma conta marcada (Ações em lote), como no Conta Azul: só o que for preenchido muda; o vazio
 * fica como está em cada conta. Cada conta passa pela mesma gravação do Editar dela (lib/financeiro/editar-lote), com
 * as mesmas travas: a que não aceita fica como estava, e o aviso do canto diz quantas e o motivo.
 * A Competência marca receitas e despesas juntas: a data, o centro, a observação e o anexo valem para as duas; a pessoa e
 * a categoria são de cada lado.
 */
export function EditarEmLote({ partes, onFechar }: {
  partes: readonly ParteEditarLote[]; onFechar: (mudou: boolean) => void;
}) {
  const [f, setF] = useState(COMUNS);
  const [lados, setLados] = useState<Record<TipoLista, typeof DO_LADO>>({ receber: DO_LADO, pagar: DO_LADO });
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [erroArquivo, setErroArquivo] = useState("");
  const [feitas, setFeitas] = useState<number | null>(null);
  const seletor = useRef<HTMLInputElement>(null);
  const upd = (k: keyof typeof COMUNS, v: string) => setF((x) => ({ ...x, [k]: v }));
  const updLado = (tipo: TipoLista, k: keyof typeof DO_LADO, v: string) => setLados((x) => ({ ...x, [tipo]: { ...x[tipo], [k]: v } }));
  const campos: Record<TipoLista, CamposEditarLote> = { receber: { ...f, ...lados.receber }, pagar: { ...f, ...lados.pagar } };
  const total = partes.reduce((s, p) => s + p.contas.length, 0);
  // Quantas contas a gravação alcança: a do lado em que nada foi preenchido fica fora
  const alcancadas = partesComMudanca(partes, campos, arquivos.length).reduce((s, p) => s + p.contas.length, 0);
  const osDois = partes.length > 1;
  const enviando = feitas !== null;

  function escolher(lista: FileList | null) {
    const novos = [...(lista ?? [])];
    if (seletor.current) seletor.current.value = "";
    const recusado = novos.map((a) => ({ a, motivo: motivoAnexoRecusado(a) })).find((x) => x.motivo);
    setErroArquivo(recusado ? erroDoArquivo(recusado.a.name, recusado.motivo!) : "");
    setArquivos((xs) => [...xs, ...novos.filter((a) => !motivoAnexoRecusado(a))]);
  }
  async function salvar() {
    setFeitas(0);
    const r = await editarPartes(partes, campos, arquivos, setFeitas);
    setFeitas(null);
    const a = avisoDoEditarLote(r);
    toast(a.texto, a.tipo, undefined, a.temIgnoradas ? 9000 : undefined);
    onFechar(r.mudou);
  }

  const data = <FormField label="Data de competência"><InputData value={f.competencia} onChange={(v) => upd("competencia", v)} aria-label="Data de competência" /></FormField>;

  return (
    <div className="space-y-4" data-form-lote="editar">
      <p className="text-sm text-ink-muted">
        Só o que for preenchido muda.{" "}
        <Dica rotulo="Editar em lote" texto="O campo vazio fica como está em cada conta. Valem as travas do Editar: a conta que não aceita a mudança fica como estava, com o motivo no aviso." />
      </p>
      <FormGrid>
        {partes.map(({ tipo }) => (
          <FormField key={tipo} label={tipo === "receber" ? "Cliente" : "Fornecedor"}>
            {tipo === "receber"
              ? <ClienteCombobox value={lados.receber.pessoaId} onChange={(v) => updLado("receber", "pessoaId", v)} />
              : <SeletorCadastro entidade="fornecedores" valor={lados.pagar.pessoaId} vazio="Não alterar" onChange={(v) => updLado("pagar", "pessoaId", v)} semCriar />}
          </FormField>
        ))}
        {!osDois && data}
        {partes.map(({ tipo }) => (
          <FormField key={tipo} label={!osDois ? "Categoria" : tipo === "receber" ? "Categoria das receitas" : "Categoria das despesas"}>
            <SeletorCategoria tipo={tipo === "receber" ? "RECEITA" : "DESPESA"} valor={lados[tipo].categoriaId} vazio="Não alterar" onChange={(v) => updLado(tipo, "categoriaId", v)} />
          </FormField>
        ))}
        {osDois && data}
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
        <Button onClick={() => void salvar()} disabled={!alcancadas || enviando} data-confirmar-lote>
          {enviando ? <><Loader2 className="w-4 h-4 animate-spin" /> {feitas} de {alcancadas}</> : `Salvar (${alcancadas || total})`}
        </Button>
      </div>
    </div>
  );
}
