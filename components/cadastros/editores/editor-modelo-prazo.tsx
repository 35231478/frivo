"use client";

import { useEffect, useState } from "react";
import { corDado } from "@/lib/ui/tokens";
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputNumero } from "@/components/ui/input-numero";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Drawer } from "@/components/ui/drawer";
import { LABELS_RESPONSAVEL_PRAZO, LABELS_CANAL_NOTIFICACAO } from "@/lib/utils";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";

type UnidadePrazo = "minutos" | "horas" | "dias";
interface Etapa { _id: string; nome: string; valor: number; unidade: UnidadePrazo; responsavel: string; canal: string; mensagem: string }

const VARIAVEIS = ["{{os_numero}}", "{{cliente_nome}}", "{{prazo_etapa}}", "{{link}}"];

function uid() { return Math.random().toString(36).slice(2); }

function horasParaUnidade(h: number): { valor: number; unidade: UnidadePrazo } {
  if (h < 1) return { valor: Math.round(h * 60), unidade: "minutos" };
  if (h >= 24 && h % 24 === 0) return { valor: h / 24, unidade: "dias" };
  return { valor: h, unidade: "horas" };
}

function unidadeParaHoras(valor: number, unidade: UnidadePrazo): number {
  if (unidade === "minutos") return valor / 60;
  if (unidade === "dias") return valor * 24;
  return valor;
}

/** Editor de modelo de etapas com prazo (CadastroPadrao › modelos-prazo): nome, cor, descrição e as etapas. */
// Cor que um registro novo recebe (dado salvo no cadastro; o usuário troca no seletor)
const COR_PADRAO = corDado.azul;

export function EditorModeloPrazo({ item, copiaDe, aberto, onFechar, onSalvo }: EditorCadastroProps) {
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [cor, setCor] = useState<string>(COR_PADRAO);
  const [etapas, setEtapas] = useState<Etapa[]>([]);
  const erros = useErrosDoFormulario();
  const { limparTudo } = erros;
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    limparTudo();
    const base = item ?? copiaDe;
    setNome(item?.nome ?? (copiaDe ? `${copiaDe.nome} (cópia)` : "")); setDescricao((base?.descricao as string | null) ?? ""); setCor(base?.cor ?? COR_PADRAO);
    setEtapas((Array.isArray(base?.etapas) ? base.etapas : []).map((e: any) => {
      const u = horasParaUnidade(Number(e.prazoHoras));
      return { _id: uid(), nome: e.nome, valor: u.valor, unidade: u.unidade, responsavel: e.responsavel, canal: e.canal, mensagem: e.mensagem ?? "" };
    }));
  }, [aberto, item, copiaDe, limparTudo]);

  function addEtapa() {
    setEtapas((p) => [...p, { _id: uid(), nome: "", valor: 24, unidade: "horas", responsavel: "COMPRADOR", canal: "WHATSAPP", mensagem: "" }]);
  }
  const patchEtapa = (id: string, patch: Partial<Etapa>) => setEtapas((p) => p.map((e) => (e._id === id ? { ...e, ...patch } : e)));
  const removerEtapa = (id: string) => setEtapas((p) => p.filter((e) => e._id !== id));
  function mover(id: string, dir: -1 | 1) {
    setEtapas((p) => {
      const idx = p.findIndex((e) => e._id === id);
      const novo = idx + dir;
      if (novo < 0 || novo >= p.length) return p;
      const arr = [...p];
      [arr[idx], arr[novo]] = [arr[novo], arr[idx]];
      return arr;
    });
  }

  async function salvar() {
    // Tudo o que falta de uma vez, cada erro no seu campo
    if (!erros.validar({
      ...(!nome.trim() && { nome: "Informe o nome do modelo." }),
      ...(!etapas.length && { etapas: "Adicione ao menos uma etapa." }),
      ...Object.fromEntries(etapas.flatMap((e) => [
        ...(!e.nome.trim() ? [[`nome-${e._id}`, "Informe o nome da etapa."]] : []),
        ...(!(e.valor > 0) ? [[`prazo-${e._id}`, "O prazo deve ser maior que zero."]] : []),
      ])),
    })) return;
    setSalvando(true);
    const r = await salvarCadastro("modelos-prazo", item?.id ?? null, {
      nome: nome.trim(), descricao: descricao.trim() || null, cor,
      etapas: etapas.map((e) => ({
        nome: e.nome.trim(), prazoHoras: unidadeParaHoras(e.valor, e.unidade), responsavel: e.responsavel, canal: e.canal, mensagem: e.mensagem.trim() || null,
      })),
    }, item);
    setSalvando(false);
    if (!r.ok) { erros.erroDaApi(r); return; }
    onSalvo(r.item);
  }

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar}
      titulo={item ? `Editar ${item.nome}` : "Novo modelo de etapas"}
      largura="w-full sm:w-[60vw] sm:min-w-[520px] sm:max-w-[900px]"
      rodape={<>
        <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
        <Button type="button" loading={salvando} onClick={salvar}><Check className="w-4 h-4" /> Salvar</Button>
      </>}
    >
      <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-4">
        <ResumoDeErros />
        {item && item.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Modelo inativo: não aparece em “Adicionar etapas” nas OS até ser reativado. Prazos já abertos continuam.</p>}

        <FormGrid cols={2}>
          <FormField label="Nome do modelo" name="nome" required>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Compra de Material" />
          </FormField>
          <FormField label="Cor de identificação">
            <div className="flex items-center gap-2">
              <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} className="w-10 h-10 rounded border border-surface-border cursor-pointer" aria-label="Cor" />
              <Input value={cor} onChange={(e) => setCor(e.target.value)} className="flex-1 font-mono text-xs" />
            </div>
          </FormField>
        </FormGrid>
        <FormField label="Descrição">
          <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} />
        </FormField>

        <div>
          <div className="flex items-center justify-between mb-2">
            <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider">Etapas do prazo</h5>
          </div>
          <div className="bg-white border border-surface-border rounded-lg p-2 mb-2 text-[11px] text-ink-muted">
            Variáveis disponíveis na mensagem:{" "}
            {VARIAVEIS.map((v) => <code key={v} className="bg-surface-alt rounded px-1 mx-0.5">{v}</code>)}
          </div>

          <div className="space-y-3">
            {etapas.map((e, idx) => (
              <div key={e._id} className="border border-surface-border rounded-lg p-3 bg-white space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-primary-50 text-primary-700 text-xs font-bold flex items-center justify-center shrink-0">{idx + 1}</span>
                  <FormField label={`Nome da etapa ${idx + 1}`} name={`nome-${e._id}`} rotuloOculto className="flex-1 min-w-0">
                    <Input value={e.nome} onChange={(ev) => patchEtapa(e._id, { nome: ev.target.value })} placeholder="Nome da etapa" />
                  </FormField>
                  <button type="button" onClick={() => mover(e._id, -1)} disabled={idx === 0} className="p-1.5 text-ink-muted hover:text-primary-600 disabled:opacity-30" aria-label="Subir etapa"><ArrowUp className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => mover(e._id, 1)} disabled={idx === etapas.length - 1} className="p-1.5 text-ink-muted hover:text-primary-600 disabled:opacity-30" aria-label="Descer etapa"><ArrowDown className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => { erros.limpar(`nome-${e._id}`); erros.limpar(`prazo-${e._id}`); removerEtapa(e._id); }} className="p-1.5 text-ink-muted hover:text-atrasado" aria-label="Excluir etapa"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
                <FormGrid cols={3}>
                  <FormField label="Prazo" name={`prazo-${e._id}`} valor={e.valor}>
                    <div className="flex gap-1">
                      <InputNumero valor={e.valor} onChange={(v) => patchEtapa(e._id, { valor: v ?? 0 })} aria-label="Prazo da etapa" className="flex-1" />
                      <Select value={e.unidade} onChange={(ev) => patchEtapa(e._id, { unidade: ev.target.value as UnidadePrazo })} className="w-28">
                        <option value="minutos">minutos</option>
                        <option value="horas">horas</option>
                        <option value="dias">dias</option>
                      </Select>
                    </div>
                  </FormField>
                  <FormField label="Responsável" dica="Comprador e Gestor: o aviso vai para o primeiro gerente ou administrador com contato no cadastro.">
                    <Select value={e.responsavel} onChange={(ev) => patchEtapa(e._id, { responsavel: ev.target.value })}>
                      {Object.entries(LABELS_RESPONSAVEL_PRAZO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </Select>
                  </FormField>
                  <FormField label="Aviso por" dica="Sai ao avançar para a etapa; a primeira não avisa. WhatsApp abre a conversa com a mensagem pronta; E-mail sai na hora.">
                    <Select value={e.canal} onChange={(ev) => patchEtapa(e._id, { canal: ev.target.value })}>
                      {Object.entries(LABELS_CANAL_NOTIFICACAO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </Select>
                  </FormField>
                </FormGrid>
                <FormField label="Mensagem de notificação">
                  <Textarea value={e.mensagem} onChange={(ev) => patchEtapa(e._id, { mensagem: ev.target.value })} rows={2} placeholder="Ex.: OS {{os_numero}} — etapa {{prazo_etapa}}. {{link}}" />
                </FormField>
              </div>
            ))}
          </div>

          <FormField label="Etapas do prazo" name="etapas" valor={etapas.length} rotuloOculto className="mt-2">
            <Button type="button" variant="secondary" onClick={addEtapa} className="w-full justify-center border-dashed">
              <Plus className="w-4 h-4" /> Adicionar etapa
            </Button>
          </FormField>
        </div>
      </div>
      </ErrosDoFormulario>
    </Drawer>
  );
}
