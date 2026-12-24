"use client";

import { nomeOuFabricante } from "@/lib/equipamento-descricao";
import { useState } from "react";
import { Pencil, Sparkles, Trash2 } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { ROTULO_COBRANCA, type StatusCobranca } from "@/lib/execucao/adicional";
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { numeroDigitado } from "@/lib/forms/erros";

export interface AdicionalOs {
  id: string; descricao: string; statusCobranca: StatusCobranca; valor?: number | string | null; criadoEm: string | Date;
  atividade: { titulo: string }; equipamento: { nome: string | null; marca: string; modelo: string; patrimonio: string | null } | null;
  criadoPor: { nome: string } | null; fotos: { id: string }[];
  /** Ficha da OS (parte 2): a visita e o equipamento do pedido (o adicional aparece no próprio equipamento) */
  atividadeId?: string | null; equipamentoId?: string | null;
}

const COR: Record<StatusCobranca, string> = {
  A_AVALIAR: "bg-atencao-claro text-atencao-texto border-atencao/20",
  COBRAR: "bg-success-100 text-success-700 border-success-200",
  NAO_COBRAR: "bg-surface-linha text-ink-muted border-surface-border",
};

/**
 * Serviços ADICIONAIS pedidos na visita (registrados pelo técnico no app), em destaque na OS para o
 * escritório decidir a cobrança. A cobrança em si (orçamento/fatura) é a Etapa 3.
 */
export function OsAdicionais({ osId, adicionais, embutido }: {
  osId: string; adicionais: AdicionalOs[];
  /** Ficha da OS (parte 2): dentro do equipamento da visita, sem o título do bloco (mesmas ações e permissões) */
  embutido?: boolean;
}) {
  const { pode, role, permissoes } = usePermissoes();
  const decide = pode("ordens", "editar") && !ehTecnicoPuro(role, permissoes);
  const [lista, setLista] = useState(adicionais);
  const [erro, setErro] = useState<string | null>(null);
  // Marcar COBRAR exige o preço (modal da casa, não window.prompt): vira item da medição da OS
  const [cobrando, setCobrando] = useState<AdicionalOs | null>(null);
  const [preco, setPreco] = useState("");
  const [erroPreco, setErroPreco] = useState("");
  // CE-14: corrigir a descrição e excluir o que foi registrado por engano
  const [corrigindo, setCorrigindo] = useState<AdicionalOs | null>(null);
  const [novaDescricao, setNovaDescricao] = useState("");
  const [salvandoTexto, setSalvandoTexto] = useState(false);
  if (!lista.length) return null;
  const aAvaliar = lista.filter((a) => a.statusCobranca === "A_AVALIAR").length;

  function clicar(a: AdicionalOs, statusCobranca: StatusCobranca) {
    if (statusCobranca === "COBRAR") {
      setPreco(a.valor ? String(Number(a.valor)).replace(".", ",") : "");
      setErroPreco("");
      setCobrando(a);
      return;
    }
    void mudar(a, statusCobranca);
  }

  function confirmarCobranca() {
    if (!cobrando) return;
    const valor = numeroDigitado(preco) ?? NaN;
    if (!Number.isFinite(valor) || valor <= 0) { setErroPreco("Informe um preço válido (maior que zero)."); return; }
    const a = cobrando;
    setCobrando(null);
    void mudar(a, "COBRAR", valor);
  }

  /** Já avaliado: diz o que fazer antes. true = pode seguir */
  async function livre(a: AdicionalOs) {
    if (a.statusCobranca === "A_AVALIAR") return true;
    await confirmar({ titulo: "Cobrança já decidida", mensagem: "Volte a cobrança para A avaliar antes de corrigir ou excluir.", confirmarTexto: "Fechar", soAviso: true });
    return false;
  }
  async function chamar(a: AdicionalOs, method: "PATCH" | "DELETE", corpo?: object) {
    const r = await fetch(`/api/ordens/${osId}/servicos-adicionais/${a.id}`, { method, ...(corpo && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) }).catch(() => null);
    if (r?.ok) return true;
    toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo.", "erro");
    return false;
  }
  async function salvarTexto() {
    const texto = novaDescricao.trim();
    if (!corrigindo || !texto) return;
    setSalvandoTexto(true);
    const ok = await chamar(corrigindo, "PATCH", { descricao: texto });
    setSalvandoTexto(false);
    if (!ok) return;
    setLista((l) => l.map((x) => (x.id === corrigindo.id ? { ...x, descricao: texto } : x)));
    setCorrigindo(null); toast("Serviço adicional corrigido.");
  }
  async function excluir(a: AdicionalOs) {
    if (!(await livre(a))) return;
    if (!(await confirmar({ titulo: "Excluir o serviço adicional?", mensagem: "A descrição e as fotos dele são apagadas.", confirmarTexto: "Excluir", perigo: true }))) return;
    if (!(await chamar(a, "DELETE"))) return;
    setLista((l) => l.filter((x) => x.id !== a.id)); toast("Serviço adicional excluído.");
  }

  async function mudar(a: AdicionalOs, statusCobranca: StatusCobranca, valor?: number) {
    setErro(null);
    const antes = { statusCobranca: a.statusCobranca, valor: a.valor };
    setLista((l) => l.map((x) => (x.id === a.id ? { ...x, statusCobranca, valor: valor ?? x.valor } : x)));
    const r = await fetch(`/api/ordens/${osId}/servicos-adicionais/${a.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ statusCobranca, ...(valor !== undefined ? { valor } : {}) }) }).catch(() => null);
    if (!r?.ok) {
      setLista((l) => l.map((x) => (x.id === a.id ? { ...x, ...antes } : x)));
      setErro((await r?.json().catch(() => null))?.erro ?? "Não foi possível gravar a cobrança. Tente de novo.");
    }
  }

  return (
    <section className={embutido ? "rounded-lg border border-acento/30 bg-acento-claro/60 p-3 space-y-2" : "rounded-card border border-acento/30 bg-acento-claro/60 p-5 space-y-3"} data-os-adicionais={embutido ? "equipamento" : ""}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={embutido ? "text-xs font-semibold text-acento-hover inline-flex items-center gap-1.5" : "font-display text-sm font-semibold text-acento-hover inline-flex items-center gap-1.5"}>
          <Sparkles className="w-4 h-4" /> {embutido ? `Adiciona${lista.length > 1 ? "is" : "l"} pedido${lista.length > 1 ? "s" : ""} aqui (${lista.length})` : `Serviços adicionais pedidos na visita (${lista.length})`}
        </h2>
        {aAvaliar > 0 && <span className="text-xs font-semibold rounded-full bg-atencao-claro text-atencao-texto px-2 py-0.5" data-a-avaliar>{aAvaliar} a avaliar para cobrança</span>}
      </div>
      {erro && <p className="text-xs text-atrasado">{erro}</p>}
      <ul className="space-y-2">
        {lista.map((a) => {
          const eq = a.equipamento ? [nomeOuFabricante(a.equipamento), a.equipamento.patrimonio && `TAG ${a.equipamento.patrimonio}`].filter(Boolean).join(" · ") : null;
          return (
            <li key={a.id} className="rounded-lg bg-white border border-surface-border p-3 flex flex-col sm:flex-row sm:items-start gap-3" data-adicional-os={a.id}>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm text-ink whitespace-pre-wrap">{a.descricao}</p>
                <p className="text-xs text-ink-muted">{[a.atividade.titulo, eq, a.criadoPor && `por ${a.criadoPor.nome}`, formatarData(a.criadoEm)].filter(Boolean).join(" · ")}</p>
                {a.statusCobranca === "COBRAR" && a.valor != null && (
                  <p className="text-xs font-semibold text-ok-texto" data-valor-adicional>Preço a cobrar: {Number(a.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
                )}
                {a.fotos.length > 0 && (
                  <div className="flex gap-1.5 overflow-x-auto pt-1">
                    {a.fotos.map((f) => (
                      <a key={f.id} href={`/api/servicos-adicionais/fotos/${f.id}`} target="_blank" rel="noreferrer" className="shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/servicos-adicionais/fotos/${f.id}`} alt="Foto do serviço adicional" loading="lazy" className="w-14 h-14 rounded object-cover border border-surface-border" />
                      </a>
                    ))}
                  </div>
                )}
                {decide && (
                  <div className="flex gap-1 -ml-2">
                    <Button type="button" size="sm" variant="ghost" data-corrigir-adicional={a.id} onClick={async () => { if (await livre(a)) { setNovaDescricao(a.descricao); setCorrigindo(a); } }}><Pencil className="w-3.5 h-3.5" aria-hidden /> Editar</Button>
                    <Button type="button" size="sm" variant="ghost" data-excluir-adicional={a.id} onClick={() => excluir(a)}><Trash2 className="w-3.5 h-3.5" aria-hidden /> Excluir</Button>
                  </div>
                )}
              </div>
              {decide ? (
                <div className="flex sm:flex-col gap-1 shrink-0" role="group" aria-label="Cobrança">
                  {(Object.keys(ROTULO_COBRANCA) as StatusCobranca[]).map((s) => (
                    <button key={s} type="button" aria-pressed={a.statusCobranca === s} data-cobranca={s} onClick={() => a.statusCobranca !== s && clicar(a, s)}
                      className={cn("text-xs font-semibold rounded-lg border px-2.5 py-1.5", a.statusCobranca === s ? COR[s] : "bg-white border-surface-border text-ink-muted hover:border-surface-border")}>
                      {ROTULO_COBRANCA[s]}
                    </button>
                  ))}
                </div>
              ) : (
                <span className={cn("text-xs font-semibold rounded-lg border px-2.5 py-1 shrink-0", COR[a.statusCobranca])}>{ROTULO_COBRANCA[a.statusCobranca]}</span>
              )}
            </li>
          );
        })}
      </ul>

      <Modal aberto={!!corrigindo} onFechar={() => setCorrigindo(null)} titulo="Editar serviço adicional" tamanho="sm">
        <div className="space-y-4" data-modal-corrigir-adicional>
          <Textarea value={novaDescricao} onChange={(e) => setNovaDescricao(e.target.value)} rows={4} maxLength={2000} aria-label="Descrição" />
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="secondary" onClick={() => setCorrigindo(null)}>Cancelar</Button>
            <Button type="button" onClick={salvarTexto} loading={salvandoTexto} disabled={!novaDescricao.trim()} data-salvar-adicional>Salvar</Button>
          </div>
        </div>
      </Modal>

      <Modal aberto={!!cobrando} onFechar={() => setCobrando(null)} titulo="Preço do serviço adicional" tamanho="sm">
        <div className="space-y-4" data-modal-preco-adicional>
          {cobrando && <p className="text-sm text-ink-muted whitespace-pre-wrap">{cobrando.descricao}</p>}
          <label className="block">
            <span className="block text-xs font-medium text-ink mb-1">Preço a cobrar (R$) <span className="text-atrasado">*</span></span>
            <input
              autoFocus inputMode="decimal" value={preco} placeholder="0,00" data-preco-adicional
              onChange={(e) => setPreco(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); confirmarCobranca(); } }}
              className="w-full bg-white border border-surface-border rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10"
            />
          </label>
          <p className="text-xs text-ink-muted">O serviço entra na medição da OS com este preço.</p>
          {erroPreco && <p className="text-sm text-atrasado bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-preco>{erroPreco}</p>}
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="secondary" onClick={() => setCobrando(null)}>Cancelar</Button>
            <Button type="button" onClick={confirmarCobranca} data-confirmar-preco>Cobrar este serviço</Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
