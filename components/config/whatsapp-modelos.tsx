"use client";

import { useEffect, useState } from "react";
import { Eye, FileText, Lock, Plus, Trash2 } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { cn } from "@/lib/utils";
import { Contador } from "@/components/config/variaveis-mensagem";
import { CATEGORIAS, CORPO_MAX, ROTULO_CATEGORIA, preencher, variaveisDoCorpo, type CategoriaModelo, type ModeloTela } from "@/lib/whatsapp/modelos";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Rascunho { nome: string; idioma: string; categoria: CategoriaModelo; corpo: string; ativo: boolean }
const NOVO: Rascunho = { nome: "", idioma: "pt_BR", categoria: "UTILITY", corpo: "", ativo: true };

const TEXTO = {
  aprovado: "Texto aprovado pela Meta: só pode ser visto. Para trocar, aprove o novo no Gerenciador do WhatsApp e cadastre outro modelo.",
  variaveis: "Quem atende preenche cada variável na hora do envio, pela conversa.",
};
const COLUNAS = "sm:grid sm:grid-cols-[minmax(0,1fr)_7rem_7rem_4.5rem_4rem] sm:items-center sm:gap-3";
const diaDe = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
/** A prévia: cada variável com um exemplo que se lê como exemplo */
const exemplos = (corpo: string) => variaveisDoCorpo(corpo).map((n) => `[variável ${n}]`);

/**
 * Configurações › WhatsApp — os MODELOS de mensagem (PR 5). Só o CADASTRO: a empresa cria e aprova o modelo na Meta
 * (Gerenciador do WhatsApp) e copia aqui o nome, o idioma e o corpo exatamente como foram aprovados. Quem atende
 * envia pela conversa. Nenhum modelo vem pronto nesta fase. Sem número conectado, não aparece.
 *
 * 22/12/2026: a mesma lista dos modelos de e-mail (o modelo, o tipo, a última edição), com VER no lugar de Editar: o
 * texto aprovado pela Meta não muda por aqui (o servidor também recusa). Na janela: a situação e Excluir.
 */
export function WhatsappModelos() {
  const [modelos, setModelos] = useState<ModeloTela[] | null>(null);
  const [semConta, setSemConta] = useState(false);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [vendo, setVendo] = useState<ModeloTela | null>(null);
  const [mudando, setMudando] = useState(false);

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
      const r = await fetch("/api/configuracoes/whatsapp/modelos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErros({ [j.campo ?? "geral"]: j.erro ?? "Não foi possível salvar. Tente de novo." }); return; }
      toast("Modelo cadastrado."); setForm(null); await carregar();
    } catch { setErros({ geral: "Sem conexão. Tente de novo." }); } finally { setSalvando(false); }
  }

  async function mudarSituacao(m: ModeloTela, ativo: boolean) {
    if (mudando) return;
    setMudando(true);
    try {
      const r = await fetch(`/api/configuracoes/whatsapp/modelos/${encodeURIComponent(m.id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      setVendo(j.modelo); setModelos((l) => l && l.map((x) => (x.id === m.id ? j.modelo : x)));
      toast(ativo ? "Modelo ativo." : "Modelo inativo.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setMudando(false); }
  }

  async function excluir(m: ModeloTela) {
    const ok = await confirmar({ titulo: "Excluir modelo", mensagem: `Excluir o modelo ${m.nome} (${m.idioma})? As mensagens que já saíram com ele continuam nas conversas.`, confirmarTexto: "Excluir", perigo: true });
    if (!ok) return;
    const r = await fetch(`/api/configuracoes/whatsapp/modelos/${encodeURIComponent(m.id)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível excluir. Tente de novo.", "erro"); return; }
    setVendo(null); toast("Modelo excluído."); await carregar();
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
        <div className="rounded-lg border border-surface-border overflow-hidden">
          <div className={cn("hidden px-4 py-2 bg-surface-alt text-xs font-medium text-ink-muted", COLUNAS)} aria-hidden>
            <span>Modelo</span><span>Tipo</span><span>Última edição</span><span>Situação</span><span />
          </div>
          <ul className="divide-y divide-surface-border">
            {modelos.map((m) => (
              <li key={m.id} data-modelo={m.nome}>
                <button type="button" onClick={() => setVendo(m)} data-ver-modelo className={cn("w-full text-left px-4 py-3 hover:bg-surface-alt/60 transition-colors", COLUNAS)}>
                  <span className="block min-w-0">
                    <span className="block text-sm font-semibold text-ink break-all">{m.nome} <span className="font-normal text-ink-muted">· {m.idioma}</span></span>
                    <span className="block text-xs text-ink-muted truncate">{m.corpo}</span>
                  </span>
                  <span className="mt-1 mr-3 inline-block sm:mt-0 sm:mr-0 sm:block text-xs sm:text-sm text-ink">{ROTULO_CATEGORIA[m.categoria as CategoriaModelo] ?? m.categoria}</span>
                  <span className="mr-3 inline-block sm:mr-0 sm:block text-xs sm:text-sm text-ink-muted tabular-nums">{diaDe(m.atualizadoEm)}</span>
                  <span className="mr-3 sm:mr-0"><span className={cn("inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full", m.ativo ? "bg-success-50 text-success-700" : "bg-surface-alt text-ink-muted")}>{m.ativo ? "Ativo" : "Inativo"}</span></span>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-acento sm:justify-end"><Eye className="w-3.5 h-3.5" aria-hidden /> Ver</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Modal aberto={!!form} onFechar={() => setForm(null)} titulo="Novo modelo" folha>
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
            <div>
              <FormField label="Corpo" error={erros.corpo} hint="Como foi aprovado, com {{1}}, {{2}}… nas variáveis.">
                <Textarea rows={4} maxLength={CORPO_MAX} value={form.corpo} onChange={(e) => campo("corpo", e.target.value)} data-campo="corpo"
                  placeholder="Olá, {{1}}. O atendimento {{2}} foi registrado." />
              </FormField>
              <div className="mt-1 text-right"><Contador tamanho={form.corpo.length} limite={CORPO_MAX} /></div>
            </div>
            <ToggleSwitch checked={form.ativo} onChange={(v) => campo("ativo", v)} label="Ativo" description="Inativo, não aparece para quem atende." />
            {erros.geral && <p className="text-sm text-atrasado" role="alert">{erros.geral}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setForm(null)}>Cancelar</Button>
              <Button onClick={salvar} loading={salvando} data-salvar-modelo>Salvar</Button>
            </div>
          </div>
        )}
      </Modal>

      {vendo && (
        <Drawer aberto onFechar={() => setVendo(null)} titulo={vendo.nome} tamanho="media" alteracoesNaoSalvas={false}
          rodape={
            <>
              <Button type="button" variant="secondary" onClick={() => void excluir(vendo)} data-excluir-modelo><Trash2 className="w-4 h-4" aria-hidden /> Excluir</Button>
              <Button type="button" variant="secondary" onClick={() => setVendo(null)}>Fechar</Button>
            </>
          }>
          <div className="space-y-5" data-modelo-aprovado>
            <p className="flex items-start gap-2 rounded-lg border border-atencao bg-atencao-claro px-3 py-2.5 text-sm text-atencao-texto"><Lock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {TEXTO.aprovado}</p>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-ink-muted">Tipo</dt><dd className="text-ink">{ROTULO_CATEGORIA[vendo.categoria as CategoriaModelo] ?? vendo.categoria}</dd></div>
              <div><dt className="text-xs text-ink-muted">Idioma</dt><dd className="text-ink">{vendo.idioma}</dd></div>
            </dl>
            <div>
              <p className="text-xs text-ink-muted mb-1">Texto aprovado</p>
              <p className="text-sm text-ink whitespace-pre-wrap break-words" data-texto-aprovado>{vendo.corpo}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted mb-1">Pré-visualização</p>
              <div className="rounded-lg bg-surface-page border border-surface-border p-3"><p className="rounded-lg bg-white border border-surface-border px-3 py-2 text-sm text-ink whitespace-pre-wrap break-words w-fit max-w-full" data-previa-aprovado>{preencher(vendo.corpo, exemplos(vendo.corpo))}</p></div>
              {vendo.variaveis > 0 && <p className="mt-1 text-xs text-ink-muted">{TEXTO.variaveis}</p>}
            </div>
            <ToggleSwitch checked={vendo.ativo} onChange={(v) => void mudarSituacao(vendo, v)} label="Ativo" description="Inativo, não aparece para quem atende." />
          </div>
        </Drawer>
      )}
    </div>
  );
}
