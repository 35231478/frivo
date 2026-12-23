"use client";

import { useEffect, useState } from "react";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Modal } from "@/components/ui/modal";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { cn } from "@/lib/utils";
import { CATEGORIAS, CORPO_MAX, ROTULO_CATEGORIA, type CategoriaModelo, type ModeloTela } from "@/lib/whatsapp/modelos";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Rascunho { id: string | null; nome: string; idioma: string; categoria: CategoriaModelo; corpo: string; ativo: boolean }
const NOVO: Rascunho = { id: null, nome: "", idioma: "pt_BR", categoria: "UTILITY", corpo: "", ativo: true };

/**
 * Configurações › WhatsApp — os MODELOS de mensagem (PR 5). Só o CADASTRO: a empresa cria e aprova o modelo na Meta
 * (Gerenciador do WhatsApp) e copia aqui o nome, o idioma e o corpo exatamente como foram aprovados. Quem atende
 * envia pela conversa. Nenhum modelo vem pronto nesta fase. Sem número conectado, não aparece.
 */
export function WhatsappModelos() {
  const [modelos, setModelos] = useState<ModeloTela[] | null>(null);
  const [semConta, setSemConta] = useState(false);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  const [falhou, setFalhou] = useState(false);
  async function carregar() {
    setFalhou(false);
    try {
      const r = await fetch("/api/configuracoes/whatsapp/modelos");
      if (r.status === 404) { setSemConta(true); return; }
      if (!r.ok) { setFalhou(true); return; }
      setModelos((await r.json()).modelos);
    } catch { setFalhou(true); }
  }
  useEffect(() => { void carregar(); }, []);

  async function salvar() {
    if (!form) return;
    setSalvando(true); setErros({});
    try {
      const { id, ...corpo } = form;
      const r = await fetch(id ? `/api/configuracoes/whatsapp/modelos/${encodeURIComponent(id)}` : "/api/configuracoes/whatsapp/modelos", {
        method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros({ [j.campo ?? "geral"]: j.erro ?? "Não foi possível salvar. Tente de novo." }); return; }
      toast(id ? "Modelo salvo." : "Modelo cadastrado."); setForm(null); await carregar();
    } catch { setErros({ geral: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); }
  }

  async function excluir(m: ModeloTela) {
    const ok = await confirmar({ titulo: "Excluir modelo", mensagem: `Excluir o modelo ${m.nome} (${m.idioma})? As mensagens que já saíram com ele continuam nas conversas.`, confirmarTexto: "Excluir", perigo: true });
    if (!ok) return;
    const r = await fetch(`/api/configuracoes/whatsapp/modelos/${encodeURIComponent(m.id)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast("Modelo excluído."); await carregar();
  }

  if (falhou && modelos === null) return <ErroAoCarregar compacto oque="os modelos de mensagem" onTentar={() => void carregar()} />;
  if (semConta || modelos === null) return null;
  const campo = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <div className="space-y-3" data-whatsapp-modelos>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <FileText className="w-4 h-4 text-primary-600" aria-hidden /> Modelos de mensagem
            <Dica rotulo="Modelos de mensagem" texto="Crie e aprove o modelo na Meta (Gerenciador do WhatsApp) e cadastre aqui o nome, o idioma e o corpo exatamente como foram aprovados." />
          </h3>
          <p className="text-sm text-ink-muted mt-1">Fora da janela de 24 h, só modelo aprovado pode ser enviado.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => { setErros({}); setForm(NOVO); }} data-novo-modelo><Plus className="w-4 h-4" aria-hidden /> Novo</Button>
      </div>

      {modelos.length === 0 ? (
        <PrimeiraVez compacto frase="Nenhum modelo cadastrado." data-sem-modelos />
      ) : (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
          {modelos.map((m) => (
            <li key={m.id} className="flex items-start gap-2 px-3 py-2.5" data-modelo={m.nome}>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-ink break-all">
                  {m.nome} <span className="font-normal text-ink-muted">· {m.idioma} · {ROTULO_CATEGORIA[m.categoria as CategoriaModelo] ?? m.categoria}</span>
                  {!m.ativo && <span className="ml-2 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-ink-muted">Inativo</span>}
                </p>
                <p className={cn("text-sm text-ink-muted line-clamp-2 whitespace-pre-wrap break-words", !m.ativo && "opacity-60")}>{m.corpo}</p>
              </div>
              <button type="button" className="p-2 text-ink-muted hover:text-ink touch-target" aria-label={`Editar ${m.nome}`}
                onClick={() => { setErros({}); setForm({ id: m.id, nome: m.nome, idioma: m.idioma, categoria: m.categoria as CategoriaModelo, corpo: m.corpo, ativo: m.ativo }); }} data-editar-modelo>
                <Pencil className="w-4 h-4" />
              </button>
              <button type="button" className="p-2 text-ink-muted hover:text-atrasado touch-target" aria-label={`Excluir ${m.nome}`} onClick={() => excluir(m)} data-excluir-modelo>
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal aberto={!!form} onFechar={() => setForm(null)} titulo={form?.id ? "Editar modelo" : "Novo modelo"} folha>
        {form && (
          <div className="space-y-4" data-form-modelo>
            <FormGrid>
              <FormField label="Nome do modelo na Meta" error={erros.nome} hint="Minúsculas, números e _">
                <Input value={form.nome} onChange={(e) => campo("nome", e.target.value)} placeholder="retorno_atendimento" data-campo="nome" autoCapitalize="none" />
              </FormField>
              <FormField label="Idioma" error={erros.idioma}>
                <Input value={form.idioma} onChange={(e) => campo("idioma", e.target.value)} placeholder="pt_BR" data-campo="idioma" autoCapitalize="none" />
              </FormField>
            </FormGrid>
            <FormField label="Categoria" error={erros.categoria}>
              <Select value={form.categoria} onChange={(e) => campo("categoria", e.target.value as CategoriaModelo)} data-campo="categoria">
                {CATEGORIAS.map((c) => <option key={c} value={c}>{ROTULO_CATEGORIA[c]}</option>)}
              </Select>
            </FormField>
            <FormField label="Corpo" error={erros.corpo} hint={`Como foi aprovado, com {{1}}, {{2}}… nas variáveis. Até ${CORPO_MAX} caracteres.`}>
              <Textarea rows={4} maxLength={CORPO_MAX} value={form.corpo} onChange={(e) => campo("corpo", e.target.value)} data-campo="corpo"
                placeholder="Olá, {{1}}. O atendimento {{2}} foi registrado." />
            </FormField>
            <ToggleSwitch checked={form.ativo} onChange={(v) => campo("ativo", v)} label="Ativo" description="Inativo, não aparece para quem atende." />
            {erros.geral && <p className="text-sm text-atrasado" role="alert">{erros.geral}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setForm(null)}>Cancelar</Button>
              <Button onClick={salvar} loading={salvando} data-salvar-modelo>Salvar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
