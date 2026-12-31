"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { CampoNbs } from "@/components/fiscal/campo-nbs";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { ComboboxCodigo } from "@/components/ui/combobox-codigo";
import { Dica } from "@/components/ui/dica";
import { FormField } from "@/components/ui/form-field";
import { ErroAoCarregar, PrimeiraVez } from "@/components/ui/sem-dado";
import { LISTA_LC116 } from "@/lib/nfse/lc116";
import { ANCORA_NBS_ITENS, formatarNbs } from "@/lib/nfse/nbs";
import { rotuloLc116 } from "@/lib/nfse/servico";
import { formatarData } from "@/lib/utils";

interface ItemNbs {
  item: string; descricao: string | null; servicos: number; proprios: number;
  codigo: string | null; descricaoNbs: string | null; confirmadoPor: string | null; confirmadoEm: string | null;
}
type Rascunho = { item: string; codigo: string; novo: boolean };

const AJUDA = "A NBS que todo serviço do item usa quando não tem uma própria no cadastro. A lista mostra os itens da LC 116 em uso nos serviços ativos. As sugestões vêm da correlação oficial do portal da NFS-e (Anexo VIII), que é só referência e costuma trazer vários códigos por item. Nenhum código é preenchido sozinho: vale o que for escolhido e confirmado aqui.";

const qtd = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** NBS por item da lista de serviços, dentro dos Dados fiscais: uma linha por item da LC 116 e um formulário para escolher */
export function NbsPorItem() {
  const [dados, setDados] = useState<{ envioLigado: boolean; itens: ItemNbs[] } | null>(null);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const secao = useRef<HTMLElement>(null);

  const carregar = useCallback(async () => {
    const r = await fetch("/api/fiscal/nbs/itens").catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (Array.isArray(j?.itens)) { setFalhou(false); setDados(j); } else setFalhou(true);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  // Atalho do cadastro de serviço e da emissão: a tela abre já nesta seção
  const pronto = !!dados;
  useEffect(() => { if (pronto && window.location.hash === `#${ANCORA_NBS_ITENS}`) secao.current?.scrollIntoView?.({ block: "start" }); }, [pronto]);

  async function salvar() {
    if (!form) return;
    setOcupado(true); setErro("");
    const r = await fetch("/api/fiscal/nbs/itens", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item: form.item, codigo: form.codigo }),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setErro((await r?.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    setForm(null);
    toast("NBS do item salva.");
    await carregar();
  }

  async function tirar(i: ItemNbs) {
    const ok = await confirmar({
      titulo: `Excluir a NBS do item ${i.item}?`,
      mensagem: "Os serviços do item sem NBS própria ficam sem o código. Notas já emitidas não mudam.",
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    setErro("");
    const r = await fetch(`/api/fiscal/nbs/itens?item=${encodeURIComponent(i.item)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { setErro((await r?.json().catch(() => null))?.erro ?? "Não foi possível excluir. Tente de novo."); return; }
    toast(`NBS do item ${i.item} excluída.`);
    await carregar();
  }

  const abrir = (f: Rascunho) => { setErro(""); setForm(f); };
  const faltam = dados?.itens.filter((i) => !i.codigo && i.servicos > i.proprios).length ?? 0;
  const formulario = form && (
    <div data-form-nbs data-cartao-janela className="space-y-3 rounded-lg border border-surface-border bg-surface-alt/50 p-3">
      {form.novo ? (
        <FormField label="Item da lista de serviços (LC 116)" hint={form.item && rotuloLc116(form.item) !== form.item ? rotuloLc116(form.item) : undefined}>
          <ComboboxCodigo value={form.item} onChange={(item) => setForm({ ...form, item })} opcoes={LISTA_LC116} placeholder="Busque pelo código ou pela descrição" />
        </FormField>
      ) : <p className="text-sm font-medium text-ink line-clamp-3">Item {rotuloLc116(form.item)}</p>}
      <CampoNbs item={form.item} valor={form.codigo} onChange={(codigo) => { setErro(""); setForm({ ...form, codigo }); }} />
      {erro && <p role="alert" data-erro-nbs className="text-xs text-atrasado-texto">{erro}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => { setForm(null); setErro(""); }} disabled={ocupado}>Cancelar</Button>
        <Button size="sm" onClick={salvar} loading={ocupado} disabled={!form.item.trim() || !form.codigo.trim()} data-salvar-nbs>Confirmar NBS</Button>
      </div>
    </div>
  );

  return (
    <section ref={secao} id={ANCORA_NBS_ITENS} data-nbs-itens aria-labelledby="nbs-itens-titulo" className="space-y-3 scroll-mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="nbs-itens-titulo" className="text-sm font-semibold text-ink flex items-center gap-1.5">
          <Tag className="h-4 w-4 text-ink-muted" /> NBS por item da lista de serviços
          <Dica rotulo="NBS por item da lista de serviços" texto={AJUDA} />
        </h3>
        {dados && !form && (
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => abrir({ item: "", codigo: "", novo: true })} data-incluir-nbs>
            <Plus className="h-3.5 w-3.5" /> Incluir item
          </Button>
        )}
      </div>
      {dados && (
        <p className={dados.envioLigado && faltam ? "text-xs text-atencao-texto" : "text-xs text-ink-muted"} data-nbs-situacao>
          {dados.envioLigado ? "A NBS vai na nota com IBS e CBS do Padrão Nacional." : "Envio na nota desligado: o código fica só no cadastro."}
          {faltam > 0 && ` ${qtd(faltam, "item sem NBS", "itens sem NBS")}.`}
        </p>
      )}
      {falhou && !dados && <ErroAoCarregar compacto oque="os itens" onTentar={() => void carregar()} />}
      {form?.novo && formulario}
      {dados && !dados.itens.length && !form && <PrimeiraVez compacto frase="Nenhum serviço com código da LC 116." data-sem-itens-nbs />}
      {dados && dados.itens.length > 0 && (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border" data-lista-nbs>
          {dados.itens.map((i) => form && !form.novo && form.item === i.item ? <li key={i.item} className="p-2">{formulario}</li> : (
            <li key={i.item} data-item-nbs={i.item} className="flex items-start gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="text-ink line-clamp-2" title={i.descricao ?? undefined}><span className="font-mono font-semibold">{i.item}</span>{i.descricao ? ` ${i.descricao}` : ""}</span>
                {i.codigo
                  ? <span className="block text-ink-muted" data-nbs-do-item><span className="font-mono font-semibold text-ink">{formatarNbs(i.codigo)}</span>{i.descricaoNbs ? ` ${i.descricaoNbs}` : ""}</span>
                  : <span className="block text-atencao-texto" data-nbs-falta>NBS não definida</span>}
                <span className="block text-xs text-ink-muted">
                  {[qtd(i.servicos, "serviço ativo", "serviços ativos"), i.proprios > 0 && `${i.proprios} com NBS própria`,
                    i.codigo && i.confirmadoEm && `Confirmada${i.confirmadoPor ? ` por ${i.confirmadoPor}` : ""} em ${formatarData(i.confirmadoEm)}`].filter(Boolean).join(" · ")}
                </span>
              </span>
              {i.codigo ? <>
                <button type="button" className="rounded p-1.5 text-ink-muted hover:bg-surface-page hover:text-ink focus-visible:ring-2 focus-visible:ring-acento"
                  aria-label={`Editar a NBS do item ${i.item}`} onClick={() => abrir({ item: i.item, codigo: formatarNbs(i.codigo), novo: false })} data-editar-nbs>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" className="rounded p-1.5 text-ink-muted hover:bg-atrasado-claro hover:text-atrasado-texto focus-visible:ring-2 focus-visible:ring-acento"
                  aria-label={`Excluir a NBS do item ${i.item}`} onClick={() => void tirar(i)} data-excluir-nbs>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </> : <Button size="sm" variant="secondary" className="shrink-0" aria-label={`Definir NBS do item ${i.item}`} onClick={() => abrir({ item: i.item, codigo: "", novo: false })} data-definir-nbs>Definir NBS</Button>}
            </li>
          ))}
        </ul>
      )}
      {!form && erro && <p role="alert" data-erro-nbs className="text-xs text-atrasado-texto">{erro}</p>}
    </section>
  );
}
