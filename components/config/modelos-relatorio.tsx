"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LayoutTemplate, Pencil, Plus, Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { EXIGE_RT, ITENS_MODELO, MODELO_NOVO, NOME_MODELO_MAX, textoDosItens, textoDoUso, type ModeloEmpresaInput, type ModeloNaLista } from "@/lib/relatorio-os/modelo-empresa";

type Rascunho = ModeloEmpresaInput & { id: string | null };

/** Os modelos de relatório da empresa: nome livre e o que aparece. O cliente ou o tipo de OS escolhe um deles */
export function ModelosRelatorio({ modelos, podeEditar }: { modelos: ModeloNaLista[]; podeEditar: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState<{ campo?: string; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const abrir = (m: ModeloNaLista | null) => {
    const { id = null, nome = "", ...itens } = m ?? {};
    setErro(null);
    setForm({ ...MODELO_NOVO, id, nome, exigeRt: !!m?.exigeRt, ...Object.fromEntries(ITENS_MODELO.filter((i) => m).map((i) => [i.id, (itens as ModeloNaLista)[i.id]])) });
  };

  async function salvar() {
    if (!form || salvando) return;
    const { id, ...corpo } = form;
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(`/api/configuracoes/modelos-relatorio${id ? `/${encodeURIComponent(id)}` : ""}`, {
        method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro({ campo: j.campo, texto: j.erro ?? "Não foi possível salvar. Tente de novo." }); return; }
      toast(id ? "Modelo salvo. Vale para os próximos relatórios." : "Modelo criado.");
      setForm(null); router.refresh();
    } catch { setErro({ texto: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); }
  }

  async function excluir(m: ModeloNaLista) {
    const uso = textoDoUso(m.uso);
    const ok = await confirmar({
      titulo: "Excluir modelo", confirmarTexto: "Excluir", perigo: true,
      mensagem: `Excluir o modelo ${m.nome}?${uso ? ` Em uso por ${uso}, que ficam sem modelo escolhido.` : ""} O relatório já emitido não muda.`,
    });
    if (!ok) return;
    const r = await fetch(`/api/configuracoes/modelos-relatorio/${encodeURIComponent(m.id)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast("Modelo excluído."); router.refresh();
  }

  return (
    <div className="card overflow-hidden" data-modelos-relatorio>
      <div className="px-4 py-2 min-h-[44px] border-b border-surface-border bg-surface-alt/40 flex items-center gap-2 text-sm">
        <LayoutTemplate className="w-4 h-4 text-ink-muted" aria-hidden />
        <span className="font-semibold text-ink">Modelos de relatório</span>
        <Dica texto="Cada modelo define o que aparece no relatório. Vale primeiro o modelo do cliente, depois o do tipo de OS. Sem modelo, vale o padrão da empresa: as seções acima." rotulo="Modelos de relatório" lado="direita" />
        {podeEditar && <Button type="button" size="sm" variant="outline" className="ml-auto shrink-0 whitespace-nowrap" onClick={() => abrir(null)} data-novo-modelo-relatorio><Plus className="w-4 h-4 max-sm:hidden" aria-hidden /> Novo modelo</Button>}
      </div>
      {modelos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum modelo cadastrado. Vale o padrão da empresa." />
      ) : (
        <ul className="divide-y divide-surface-border">
          {modelos.map((m) => (
            <li key={m.id} className="px-4 py-3 flex items-center gap-3" data-modelo-relatorio={m.nome}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink break-words">{m.nome}</p>
                <p className="text-xs text-ink-muted" data-itens>{textoDosItens(m)}{m.exigeRt && ` · ${EXIGE_RT}`}</p>
                <p className="text-xs text-ink-muted" data-uso>{textoDoUso(m.uso) ?? "Sem uso"}</p>
              </div>
              {podeEditar && (
                <div className="flex shrink-0 gap-1">
                  <Button type="button" size="sm" variant="ghost" onClick={() => abrir(m)} aria-label={`Editar o modelo ${m.nome}`}><Pencil className="w-4 h-4" aria-hidden /></Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => void excluir(m)} aria-label={`Excluir o modelo ${m.nome}`}><Trash2 className="w-4 h-4" aria-hidden /></Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal aberto={!!form} onFechar={() => setForm(null)} titulo={form?.id ? "Editar modelo" : "Novo modelo"} folha>
        {form && (
          <form onSubmit={(e) => { e.preventDefault(); void salvar(); }} data-form-modelo-relatorio>
            <FormField label="Nome" required error={erro?.campo === "nome" ? erro.texto : undefined}>
              <Input value={form.nome} maxLength={NOME_MODELO_MAX} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </FormField>
            <p className="mt-4 text-xs font-semibold text-ink-muted">Aparece no relatório</p>
            <div className="divide-y divide-surface-border">
              {ITENS_MODELO.map((i) => (
                <div key={i.id} data-item-modelo={i.id}>
                  <ToggleSwitch label={i.rotulo} checked={form[i.id]} onChange={(v) => setForm({ ...form, [i.id]: v })} />
                </div>
              ))}
              <div data-exige-rt>
                <ToggleSwitch label={EXIGE_RT} checked={form.exigeRt} onChange={(v) => setForm({ ...form, exigeRt: v })}
                  description="O relatório só sai para o cliente revisado e assinado por ele." />
              </div>
            </div>
            {erro && erro.campo !== "nome" && <p className="mt-2 text-sm font-medium text-atrasado" role="alert">{erro.texto}</p>}
            <RodapeJanela className="mt-5">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>Cancelar</Button>
              <Button type="submit" loading={salvando}>Salvar</Button>
            </RodapeJanela>
          </form>
        )}
      </Modal>
    </div>
  );
}
