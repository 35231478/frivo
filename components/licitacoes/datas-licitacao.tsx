"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { Select } from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { Campo, type Pessoa } from "@/components/licitacoes/form-licitacao";
import {
  DIAS_UTEIS_RECURSO, ROTULO_TIPO_DATA, TIPOS_DATA, camposDoQuando, nomeDaData, situacaoData, somarDiasUteis,
} from "@/lib/licitacoes/datas";
import type { DataLinha, DocumentoAntes, ItemData } from "@/lib/licitacoes/datas-servidor";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

export interface Cartao { id: string; numero: string; orgao: string }
interface ValoresData { tipo: string; descricao: string; dia: string; hora: string; responsavelId: string }
const dataVazia = (): ValoresData => ({ tipo: "", descricao: "", dia: "", hora: "", responsavelId: "" });
const ddmm = (chave: string) => chave.split("-").reverse().join("/");

async function enviar(url: string, method: string, corpo?: unknown): Promise<{ ok: true } | { ok: false; erro: string; campos: Record<string, string> }> {
  const r = await fetch(url, { method, ...(corpo ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) }).catch(() => null);
  const d = await r?.json().catch(() => null);
  if (!r) return { ok: false, erro: "Sem conexão: nada foi salvo. Tente de novo.", campos: {} };
  if (!r.ok) return { ok: false, erro: d?.erro ?? "Não foi possível salvar. Tente de novo.", campos: d?.campos ?? {} };
  return { ok: true };
}

/** Marca como concluída (ou desfaz) e avisa */
export async function marcarConcluida(licitacaoId: string, dataId: string, concluida: boolean): Promise<boolean> {
  const r = await enviar(`/api/licitacoes/${licitacaoId}/datas/${dataId}`, "PATCH", { concluida });
  if (!r.ok) { toast(r.erro, "erro"); return false; }
  toast(concluida ? "Data concluída." : "Data reaberta."); return true;
}

/**
 * Cadastrar e alterar uma data crítica. Sem hora, vale o dia todo. Em Recurso e Contrarrazões, "Contar" calcula o
 * fim do prazo em dias úteis (sem os feriados estaduais e municipais: conferir com o edital).
 */
export function FormDataCritica({ licitacaoId, cartoes, inicial, pessoas, onSalvo, onCancelar }: {
  licitacaoId?: string; cartoes?: Cartao[]; inicial?: DataLinha; pessoas: Pessoa[]; onSalvo: () => void; onCancelar: () => void;
}) {
  const [cartao, setCartao] = useState(licitacaoId ?? "");
  const [v, setV] = useState<ValoresData>(() => inicial
    ? { tipo: inicial.tipo, descricao: inicial.descricao ?? "", ...camposDoQuando(inicial.quando, inicial.temHora), responsavelId: inicial.responsavelId ?? "" }
    : dataVazia());
  const [textoHora, setTextoHora] = useState(v.hora);
  const [inicio, setInicio] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const mudar = <K extends keyof ValoresData>(k: K, x: ValoresData[K]) => setV((a) => ({ ...a, [k]: x }));
  const prazoUtil = v.tipo === "RECURSO" || v.tipo === "CONTRARRAZOES";

  function contar() {
    const fim = inicio ? somarDiasUteis(inicio, DIAS_UTEIS_RECURSO) : null;
    if (!fim) { setErros({ inicio: "Informe o dia." }); return; }
    setErros({}); mudar("dia", fim); mudar("hora", ""); setTextoHora("");
  }

  async function salvar() {
    const faltando: Record<string, string> = {};
    if (!cartao) faltando.licitacaoId = "Escolha a licitação.";
    if (textoHora && !v.hora) faltando.hora = "Hora inválida. Use o formato 00:00.";
    if (Object.keys(faltando).length) { setErros(faltando); return; }
    setOcupado(true); setErros({});
    const url = inicial ? `/api/licitacoes/${cartao}/datas/${inicial.id}` : `/api/licitacoes/${cartao}/datas`;
    const r = await enviar(url, inicial ? "PUT" : "POST", v);
    setOcupado(false);
    if (!r.ok) { setErros({ geral: r.erro, ...r.campos }); return; }
    onSalvo();
  }

  return (
    <div className="space-y-3" data-form-data>
      <div className="grid gap-3 sm:grid-cols-2">
        {cartoes && !inicial && (
          <Campo rotulo="Licitação" erro={erros.licitacaoId} className="sm:col-span-2">
            <Select value={cartao} onChange={(e) => setCartao(e.target.value)} placeholder="Escolha" data-campo-cartao>
              {cartoes.map((c) => <option key={c.id} value={c.id}>{c.numero} · {c.orgao}</option>)}
            </Select>
          </Campo>
        )}
        <Campo rotulo="Tipo" erro={erros.tipo}>
          <Select value={v.tipo} onChange={(e) => mudar("tipo", e.target.value)} placeholder="Escolha" data-campo-tipo-data>
            {TIPOS_DATA.map((t) => <option key={t} value={t}>{ROTULO_TIPO_DATA[t]}</option>)}
          </Select>
        </Campo>
        <Campo rotulo="Responsável" erro={erros.responsavelId}>
          <Select value={v.responsavelId} onChange={(e) => mudar("responsavelId", e.target.value)} placeholder="Ninguém" data-campo-responsavel-data>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </Select>
        </Campo>
        {v.tipo === "OUTRA" && (
          <Campo rotulo="O que é" erro={erros.descricao} className="sm:col-span-2">
            <Input value={v.descricao} onChange={(e) => mudar("descricao", e.target.value)} maxLength={200} data-campo-descricao-data />
          </Campo>
        )}
        {prazoUtil && (
          <div className="rounded-md bg-surface-alt p-2.5 sm:col-span-2" data-contar-dias-uteis>
            <div className="flex flex-wrap items-end gap-2">
              <Campo rotulo={`${DIAS_UTEIS_RECURSO} dias úteis a partir de`} erro={erros.inicio}>
                <InputData value={inicio} onChange={setInicio} aria-label="Contar a partir de" />
              </Campo>
              <Button variant="outline" size="sm" onClick={contar} data-contar>Contar</Button>
            </div>
            <p className="mt-1 text-xs text-ink-muted">Sem feriados estaduais e municipais. Confira com o edital.</p>
          </div>
        )}
        <Campo rotulo="Data" erro={erros.dia}>
          <InputData value={v.dia} onChange={(x) => mudar("dia", x)} aria-label="Data" />
        </Campo>
        <Campo rotulo="Hora" erro={erros.hora}>
          <InputHora value={v.hora} onChange={(x) => mudar("hora", x)} onTexto={setTextoHora} placeholder="Dia todo" aria-label="Hora" invalido={!!erros.hora} />
        </Campo>
      </div>
      {erros.geral && <p role="alert" className="text-sm text-atrasado-texto" data-erro-data>{erros.geral}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
        <Button size="sm" loading={ocupado} onClick={() => void salvar()} data-salvar-data>Salvar</Button>
      </div>
    </div>
  );
}

/** As datas de um cartão: a sessão, as datas (abertas e concluídas) e os documentos que vencem antes da sessão */
export function DatasDoCartao({ licitacaoId, podeEditar, onMudou }: { licitacaoId: string; podeEditar: boolean; onMudou: () => void }) {
  const [dados, setDados] = useState<{ licitacao: { sessaoEm: string | null; etapa: string }; datas: DataLinha[]; documentos: DocumentoAntes[]; pessoas: Pessoa[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [form, setForm] = useState<{ inicial?: DataLinha } | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    const r = await fetch(`/api/licitacoes/${licitacaoId}/datas`).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !Array.isArray(d?.datas)) { setErro(d?.erro ?? "Não foi possível carregar as datas. Tente de novo."); return; }
    setDados(d);
  }, [licitacaoId]);
  useEffect(() => { void carregar(); }, [carregar]);
  const mudou = async () => { await carregar(); onMudou(); };

  async function excluir(d: DataLinha) {
    const ok = await confirmar({ titulo: `Excluir "${nomeDaData(d.tipo, d.descricao)}"?`, mensagem: "A data sai da licitação. Esta ação não pode ser desfeita.", confirmarTexto: "Excluir", perigo: true });
    if (!ok) return;
    const r = await enviar(`/api/licitacoes/${licitacaoId}/datas/${d.id}`, "DELETE");
    if (!r.ok) { toast(r.erro, "erro"); return; }
    toast("Data excluída."); await mudou();
  }

  if (erro) return <ErroAoCarregar oque="as datas" motivo={erro} onTentar={() => void carregar()} />;
  if (!dados) return <p className="text-sm text-ink-muted">Carregando…</p>;
  if (form) {
    return <FormDataCritica licitacaoId={licitacaoId} inicial={form.inicial} pessoas={dados.pessoas}
      onSalvo={async () => { toast(form.inicial ? "Data salva." : "Data cadastrada."); setForm(null); await mudou(); }} onCancelar={() => setForm(null)} />;
  }
  const sessao = dados.licitacao.sessaoEm ? situacaoData(dados.licitacao.sessaoEm, true) : null;
  return (
    <div className="space-y-3" data-datas-cartao>
      <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
        {sessao && (
          <li className="flex items-center gap-2 px-3 py-2 text-sm" data-linha-sessao>
            <StatusPill tom={sessao.tom} tamanho="sm" className="shrink-0">{sessao.texto}</StatusPill>
            <span className="font-medium text-ink">Sessão</span>
          </li>
        )}
        {dados.datas.map((d) => {
          const s = situacaoData(d.quando, d.temHora, { concluida: !!d.concluidaEm });
          return (
            <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm" data-data={d.id} data-concluida={d.concluidaEm ? "1" : undefined}>
              <StatusPill tom={s.tom} tamanho="sm" className="shrink-0">{s.texto}</StatusPill>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${d.concluidaEm ? "text-ink-muted line-through" : "font-medium text-ink"}`}>{nomeDaData(d.tipo, d.descricao)}</span>
                {d.responsavelNome && <span className="block truncate text-xs text-ink-muted">{d.responsavelNome}</span>}
              </span>
              {podeEditar && (
                <span className="flex shrink-0 items-center gap-0.5">
                  <Button variant="ghost" size="sm" onClick={async () => { if (await marcarConcluida(licitacaoId, d.id, !d.concluidaEm)) await mudou(); }}
                    aria-label={d.concluidaEm ? "Reabrir" : "Concluir"} title={d.concluidaEm ? "Reabrir" : "Concluir"} data-concluir>
                    {d.concluidaEm ? <RotateCcw className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                  </Button>
                  <MenuAcoes rotulo={`Ações de ${nomeDaData(d.tipo, d.descricao)}`}>
                    {(fechar) => (
                      <>
                        <ItemMenu id="editar-data" icone={Pencil} onClick={() => { fechar(); setForm({ inicial: d }); }}>Editar</ItemMenu>
                        <SeparadorMenu />
                        <ItemMenu id="excluir-data" icone={Trash2} perigo onClick={() => { fechar(); void excluir(d); }}>Excluir</ItemMenu>
                      </>
                    )}
                  </MenuAcoes>
                </span>
              )}
            </li>
          );
        })}
        {!sessao && !dados.datas.length && <li><PrimeiraVez compacto frase="Nenhuma data cadastrada." /></li>}
      </ul>
      {dados.documentos.length > 0 && (
        <div data-documentos-antes>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Vencem antes da sessão</p>
          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
            {dados.documentos.map((d) => (
              <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <StatusPill tom="atencao" tamanho="sm">{ddmm(d.validoAte)}</StatusPill>
                <a href="/documentos-empresa" className="min-w-0 flex-1 text-ink hover:underline">{d.nome}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {podeEditar && <Button variant="outline" size="sm" onClick={() => setForm({})} data-nova-data><Plus className="h-4 w-4" /> Nova data</Button>}
    </div>
  );
}

/** As datas da empresa numa lista (as próximas no quadro e a aba Datas): o toque abre as datas do cartão */
export function ListaDeDatas({ itens, onAbrir, podeEditar, onMudou, compacta = false }: {
  itens: ItemData[]; onAbrir: (licitacaoId: string) => void; podeEditar: boolean; onMudou: () => void; compacta?: boolean;
}) {
  return (
    <ul className="divide-y divide-surface-border rounded-lg border border-surface-border bg-surface-card" data-lista-datas={compacta ? "proximas" : "todas"}>
      {itens.map((i) => {
        const s = situacaoData(i.quando, i.temHora);
        const tom = i.origem === "DOCUMENTO" && s.tom !== "atrasado" ? "atencao" : s.tom;
        return (
          <li key={i.chave} className="flex items-center gap-2 px-3 py-2 text-sm" data-item-data={i.chave}>
            <StatusPill tom={tom} tamanho="sm" className="shrink-0">{s.texto}</StatusPill>
            <button type="button" onClick={() => onAbrir(i.licitacaoId)} className="min-w-0 flex-1 rounded text-left focus-visible:ring-2 focus-visible:ring-acento">
              <span className="block truncate text-ink"><span className="font-medium">{i.numero}</span> · {i.nome}</span>
              <span className="block truncate text-xs text-ink-muted">{[i.orgao, i.responsavelNome].filter(Boolean).join(" · ")}</span>
            </button>
            {podeEditar && i.dataId && !compacta && (
              <Button variant="ghost" size="sm" aria-label="Concluir" title="Concluir" data-concluir-item
                onClick={async () => { if (await marcarConcluida(i.licitacaoId, i.dataId!, true)) onMudou(); }}>
                <Check className="h-4 w-4" />
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
