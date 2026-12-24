"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, ClipboardPlus, FileSignature, FileText, Link2, Loader2, MessageSquareWarning, Paperclip, Unlink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarData, LABELS_PRIORIDADE, LABELS_STATUS_ORCAMENTO, LABELS_STATUS_OS } from "@/lib/utils";
import { MAX_MIDIAS_NA_OS, dataDaOsNaConversa, faltaNoFormulario } from "@/lib/whatsapp/os";
import type { MidiaTela, OpcoesOs, PainelOs, VinculoTela } from "@/lib/whatsapp/os-server";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { hrefAceitarSolicitacao } from "@/lib/solicitacoes";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const Titulo = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">{children}</h3>
);

const COMO: Record<string, string> = { ABRIU: "Aberta daqui", VINCULOU: "Vinculada", CRIOU: "Criado daqui" };
const PRIORIDADES = ["BAIXA", "NORMAL", "ALTA", "URGENTE", "CRITICO"] as const;

type Formulario = { tipo: "abrir" } | { tipo: "vincular" } | { tipo: "anexar"; vinculo: VinculoTela } | { tipo: "reclamacao" };

/**
 * ATENDIMENTO WHATSAPP — da conversa para a OS, no painel direito (abaixo do cliente):
 *  - as OS e os orçamentos ligados à conversa, com o atalho para cada um;
 *  - "Abrir OS": a Solicitação do cliente, como o portal e o QR Code, com a descrição já preenchida e as
 *    fotos e documentos escolhidos da conversa; ainda pendente, "Aceitar e agendar" abre o aceite dela;
 *  - "Vincular a uma OS" do cliente, "Anexar arquivos" numa OS ligada, "Desvincular";
 *  - "Criar orçamento": o construtor de orçamento com o cliente da conversa (ao salvar, fica ligado).
 * O que aparece segue as permissões (lib/whatsapp/os.ts).
 */
export function PainelOsDaConversa({ conversaId, clienteId, aoMudar }: {
  conversaId: string;
  /** O cliente da conversa (vincular ou trocar recarrega o que dá para fazer) */
  clienteId: string | null;
  aoMudar: () => void | Promise<void>;
}) {
  const { pode } = usePermissoes();
  const [painel, setPainel] = useState<PainelOs | null>(null);
  const [erro, setErro] = useState(false);
  const [form, setForm] = useState<Formulario | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);

  const url = `/api/atendimento/conversas/${conversaId}/os`;
  const carregar = useCallback(async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setPainel(await r.json()); setErro(false);
    } catch { setErro(true); }
  }, [url]);

  useEffect(() => { setPainel(null); setForm(null); }, [conversaId]);
  useEffect(() => { void carregar(); }, [carregar, clienteId]);

  async function enviar(chave: string, pedido: Record<string, unknown>, aviso: (j: { os: { numero: string; chamado: string | null } | null }) => string) {
    setEnviando(chave);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pedido) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return false; }
      setPainel(j.painel); setForm(null); toast(aviso(j));
      await aoMudar();
      return true;
    } finally { setEnviando(null); }
  }

  if (!painel) {
    return (
      <section className="space-y-1.5" data-secao-os-conversa>
        <Titulo>OS e orçamentos</Titulo>
        {erro
          ? <ErroAoCarregar compacto oque="as OS e os orçamentos" onTentar={() => void carregar()} />
          : <p className="text-sm text-ink-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Carregando</p>}
      </section>
    );
  }

  const { acoes, vinculos, motivo } = painel;
  const algumaAcao = acoes.abrir || acoes.vincular || acoes.criarOrcamento || painel.reclamacao;
  // Quem não vê OS nem orçamentos não tem o que fazer aqui
  if (!acoes.verOs && !acoes.verOrcamentos && !algumaAcao) return null;

  return (
    <section className="space-y-2" data-secao-os-conversa>
      <Titulo>OS e orçamentos</Titulo>
      {vinculos.length === 0 && <PrimeiraVez compacto frase="Nada ligado a esta conversa." />}
      {vinculos.length > 0 && (
        <ul className="space-y-1.5">
          {vinculos.map((v) => (
            <li key={v.id} className="rounded-lg border border-surface-border px-2.5 py-2" data-vinculo={v.tipo} data-vinculo-numero={v.numero}>
              <Link href={v.tipo === "os" ? `/ordens/${v.alvoId}` : `/orcamentos/${v.alvoId}`} className="block hover:underline">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink">{v.tipo === "os" ? (v.chamado ?? rotuloDaOs(v.numero)) : `Orçamento ${v.numero}`}</span>
                  {v.tipo === "os"
                    ? <StatusPill tom={TOM_ESTAGIO_OS[v.status] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[v.status] ?? v.status}</StatusPill>
                    : <StatusPill tom="previsto" tamanho="sm">{LABELS_STATUS_ORCAMENTO[v.status] ?? v.status}</StatusPill>}
                </span>
                <span className="block text-xs text-ink-muted truncate">{v.descricao}</span>
              </Link>
              {v.tipo === "os" && v.status === "AGUARDANDO_ATENDIMENTO" && pode("ordens", "editar") && (
                <Link href={hrefAceitarSolicitacao(v.alvoId)} className="btn-primary mt-2 w-full justify-center" data-aceitar-da-conversa={v.alvoId}><Check className="w-4 h-4" aria-hidden /> Aceitar e agendar</Link>
              )}
              <span className="mt-1 flex items-center justify-between gap-2">
                {/* QA-54: na OS, a data prevista (a agenda); no orçamento, o dia em que foi criado daqui */}
                <span className="text-[11px] text-ink-subtle" title={`Ligada à conversa em ${formatarData(v.criadoEm, "dd/MM/yyyy")}`} data-data-vinculo>
                  {COMO[v.como] ?? v.como} · {v.tipo === "os" ? dataDaOsNaConversa(v.prevista) : formatarData(v.criadoEm, "dd/MM/yyyy")}
                </span>
                <span className="flex items-center gap-1">
                  {v.tipo === "os" && acoes.anexar && (
                    <button type="button" className="p-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt" title="Anexar arquivos da conversa" aria-label="Anexar arquivos da conversa"
                      onClick={() => setForm({ tipo: "anexar", vinculo: v })} data-anexar-vinculo={v.id}>
                      <Paperclip className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  )}
                  {(v.tipo === "os" ? acoes.desvincularOs : acoes.desvincularOrcamento) && (
                    <button type="button" className="p-1 rounded text-ink-muted hover:text-ink hover:bg-surface-alt" title="Desvincular" aria-label="Desvincular"
                      disabled={enviando === v.id} data-desvincular-vinculo={v.id}
                      onClick={async () => {
                        const nome = v.tipo === "os" ? (v.chamado ?? rotuloDaOs(v.numero)) : `o orçamento ${v.numero}`;
                        const ok = await confirmar({ titulo: "Desvincular", mensagem: `A conversa deixa de ficar ligada a ${nome}. Nada é apagado.`, confirmarTexto: "Desvincular" });
                        if (ok) await enviar(v.id, { acao: "desvincular", vinculoId: v.id }, () => "Desvinculado.");
                      }}>
                      {enviando === v.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden /> : <Unlink className="w-3.5 h-3.5" aria-hidden />}
                    </button>
                  )}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {motivo && (acoes.verOs || acoes.verOrcamentos) && <p className="text-xs text-ink-muted" data-motivo-os>{motivo}</p>}
      {algumaAcao && (
        <div className="flex flex-wrap gap-2">
          {acoes.abrir && (
            <Button size="sm" onClick={() => setForm({ tipo: "abrir" })} data-abrir-os>
              <ClipboardPlus className="w-4 h-4" aria-hidden />Abrir OS
            </Button>
          )}
          {acoes.vincular && (
            <Button size="sm" variant="secondary" onClick={() => setForm({ tipo: "vincular" })} data-vincular-os>
              <Link2 className="w-4 h-4" aria-hidden />Vincular a uma OS
            </Button>
          )}
          {acoes.criarOrcamento && (
            <Link href={`/orcamentos/novo?conversa=${encodeURIComponent(conversaId)}`} data-criar-orcamento
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-white px-3 py-1.5 text-sm font-medium text-ink hover:bg-surface-alt">
              <FileSignature className="w-4 h-4" aria-hidden />Criar orçamento
            </Link>
          )}
          {painel.reclamacao && (
            <Button size="sm" variant="secondary" onClick={() => setForm({ tipo: "reclamacao" })} data-registrar-reclamacao>
              <MessageSquareWarning className="w-4 h-4" aria-hidden />Registrar como reclamação
            </Button>
          )}
        </div>
      )}

      <FormularioOs conversaId={conversaId} form={form} enviando={enviando === "form"} aoFechar={() => setForm(null)}
        aoEnviar={(pedido, aviso) => enviar("form", pedido, aviso)} />
    </section>
  );
}

/** Os três formulários (abrir, vincular, anexar): todos usam as opções da conversa (GET ?opcoes=1) */
function FormularioOs({ conversaId, form, enviando, aoFechar, aoEnviar }: {
  conversaId: string;
  form: Formulario | null;
  enviando: boolean;
  aoFechar: () => void;
  aoEnviar: (pedido: Record<string, unknown>, aviso: (j: { os: { numero: string; chamado: string | null } | null }) => string) => Promise<boolean>;
}) {
  const [opcoes, setOpcoes] = useState<OpcoesOs | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [descricao, setDescricao] = useState("");
  const [unidadeId, setUnidadeId] = useState("");
  const [equipamentoId, setEquipamentoId] = useState("");
  const [prioridade, setPrioridade] = useState<string>("NORMAL");
  const [osId, setOsId] = useState("");
  const [midias, setMidias] = useState<string[]>([]);
  const tipo = form?.tipo ?? null;

  useEffect(() => {
    if (!tipo) return;
    setOpcoes(null); setFalhou(false); setMidias([]); setOsId(""); setPrioridade("NORMAL"); setEquipamentoId("");
    fetch(`/api/atendimento/conversas/${conversaId}/os?opcoes=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((o: OpcoesOs) => { setOpcoes(o); setDescricao(o.descricao); setUnidadeId(o.unidades.length === 1 ? o.unidades[0].id : ""); })
      .catch(() => setFalhou(true));
  }, [tipo, conversaId, tentativa]);

  const equipamentos = useMemo(() => (opcoes?.equipamentos ?? []).filter((e) => !unidadeId || e.unidadeId === unidadeId), [opcoes, unidadeId]);
  const titulo = tipo === "abrir" ? "Abrir OS" : tipo === "vincular" ? "Vincular a uma OS" : tipo === "reclamacao" ? "Registrar como reclamação" : "Anexar arquivos da conversa";
  // Abrir OS e reclamação: endereço, equipamento e descrição
  const comLocal = tipo === "abrir" || tipo === "reclamacao";
  const alvo = form?.tipo === "anexar" ? (form.vinculo.chamado ?? rotuloDaOs(form.vinculo.numero)) : null;
  // QA-55: o botão bloqueado diz o que falta (uma frase só, ao lado do botão)
  const falta = tipo && opcoes ? faltaNoFormulario(tipo, { descricao, osId, midias: midias.length }) : null;

  async function confirmar() {
    if (!form) return;
    if (form.tipo === "abrir") {
      await aoEnviar({ acao: "abrir", descricao: descricao.trim(), unidadeId: unidadeId || null, equipamentoId: equipamentoId || null, prioridade, midias },
        (j) => `Solicitação ${j.os?.chamado ?? j.os?.numero ?? ""} aberta. Aceite para agendar.`);
    } else if (form.tipo === "reclamacao") {
      await aoEnviar({ acao: "reclamacao", descricao: descricao.trim(), unidadeId: unidadeId || null, equipamentoId: equipamentoId || null },
        () => "Reclamação registrada em Pendências técnicas.");
    } else if (form.tipo === "vincular") {
      await aoEnviar({ acao: "vincular", ordemServicoId: osId, midias }, () => "Conversa vinculada à OS.");
    } else {
      await aoEnviar({ acao: "anexar", vinculoId: form.vinculo.id, midias }, () => (midias.length === 1 ? "1 arquivo anexado à OS." : `${midias.length} arquivos anexados à OS.`));
    }
  }

  return (
    <Modal aberto={!!form} onFechar={aoFechar} titulo={titulo} tamanho="lg">
      <div className="space-y-4" data-modal-os={tipo ?? undefined}>
        {falhou && <ErroAoCarregar compacto oque="os dados da conversa" onTentar={() => setTentativa((n) => n + 1)} />}
        {!opcoes && !falhou && <p className="text-sm text-ink-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Carregando</p>}
        {opcoes && (<>
          {comLocal && (<>
            <p className="text-sm text-ink-muted">
              {tipo === "abrir"
                ? <>Entra na caixa de Solicitações de {opcoes.cliente?.nome ?? "cliente"}, como os chamados do portal. O Aceitar agenda.</>
                : <>Entra em Pendências técnicas como reclamação de {opcoes.cliente?.nome ?? "cliente"}, para quem trata reclamações.</>}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Endereço">
                <Select value={unidadeId} onChange={(e) => { setUnidadeId(e.target.value); setEquipamentoId(""); }} data-campo="unidade">
                  <option value="">{opcoes.unidades.length ? "Sem endereço definido" : "Cliente sem endereço"}</option>
                  {opcoes.unidades.map((u) => <option key={u.id} value={u.id}>{[u.nome, u.endereco].filter(Boolean).join(" · ")}</option>)}
                </Select>
              </FormField>
              <FormField label="Equipamento">
                <Select value={equipamentoId} onChange={(e) => setEquipamentoId(e.target.value)} data-campo="equipamento" disabled={!equipamentos.length}>
                  <option value="">{equipamentos.length ? "Nenhum em especial" : "Nenhum cadastrado"}</option>
                  {equipamentos.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </Select>
              </FormField>
              {tipo === "abrir" && (
                <FormField label="Prioridade">
                  <Select value={prioridade} onChange={(e) => setPrioridade(e.target.value)} data-campo="prioridade">
                    {PRIORIDADES.map((p) => <option key={p} value={p}>{LABELS_PRIORIDADE[p]}</option>)}
                  </Select>
                </FormField>
              )}
            </div>
            <FormField label="Descrição" hint={opcoes.descricao
              ? "Veio do que o cliente escreveu neste atendimento. Ajuste se precisar."
              : "O cliente não escreveu texto neste atendimento."}>
              <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value.slice(0, 2000))} rows={5} data-campo="descricao" />
            </FormField>
          </>)}

          {tipo === "vincular" && (
            <FormField label="OS do cliente">
              <Select value={osId} onChange={(e) => setOsId(e.target.value)} data-campo="os">
                <option value="">{opcoes.osDoCliente.length ? "Escolha a OS" : "Nenhuma OS do cliente para vincular"}</option>
                {opcoes.osDoCliente.map((o) => (
                  <option key={o.id} value={o.id}>
                    {`${o.chamado ?? rotuloDaOs(o.numero)} ·${LABELS_STATUS_OS[o.status] ?? o.status} · ${dataDaOsNaConversa(o.prevista)} · ${o.descricao.slice(0, 60)}`}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          {tipo === "anexar" && <p className="text-sm text-ink-muted">Os arquivos escolhidos entram nos anexos de {alvo}.</p>}

          {tipo !== "reclamacao" && <EscolherMidias midias={opcoes.midias} escolhidas={midias} aoMudar={setMidias} />}
        </>)}

        <div className="flex flex-wrap items-center justify-end gap-2">
          {falta && <p className="mr-auto text-xs text-ink-muted" data-falta-os>{falta}</p>}
          <Button variant="secondary" onClick={aoFechar}>Cancelar</Button>
          <Button disabled={!opcoes || !!falta} loading={enviando} onClick={() => void confirmar()} data-confirmar-os>
            {tipo === "abrir" ? "Abrir OS" : tipo === "vincular" ? "Vincular" : tipo === "reclamacao" ? "Registrar" : "Anexar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** As fotos e os documentos da conversa que podem ir para a OS (até MAX_MIDIAS_NA_OS de uma vez) */
function EscolherMidias({ midias, escolhidas, aoMudar }: { midias: MidiaTela[]; escolhidas: string[]; aoMudar: (ids: string[]) => void }) {
  if (!midias.length) return <PrimeiraVez compacto frase="Nenhuma foto ou documento na conversa para anexar." data-sem-midias />;
  const cheio = escolhidas.length >= MAX_MIDIAS_NA_OS;
  const alternar = (id: string) => aoMudar(escolhidas.includes(id) ? escolhidas.filter((x) => x !== id) : cheio ? escolhidas : [...escolhidas, id]);
  return (
    <fieldset className="space-y-2" data-midias-os>
      <legend className="text-sm font-medium text-ink">
        Arquivos da conversa <span className="font-normal text-ink-muted">({escolhidas.length} de até {MAX_MIDIAS_NA_OS})</span>
      </legend>
      <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {midias.map((m) => {
          const marcada = escolhidas.includes(m.id);
          return (
            <li key={m.id}>
              <label className={`block cursor-pointer rounded-lg border p-1 ${marcada ? "border-primary-500 ring-2 ring-primary-200" : "border-surface-border"} ${!marcada && cheio ? "opacity-50" : ""}`}
                title={m.nome} data-midia-os={m.id}>
                <input type="checkbox" className="sr-only" checked={marcada} onChange={() => alternar(m.id)} disabled={!marcada && cheio} />
                {m.tipo === "imagem"
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={m.url} alt={m.nome} className="h-16 w-full rounded object-cover bg-surface-alt" loading="lazy" />
                  : <span className="flex h-16 w-full items-center justify-center rounded bg-surface-alt"><FileText className="w-6 h-6 text-ink-muted" aria-hidden /></span>}
                <span className="mt-1 block truncate text-[11px] text-ink-muted">{formatarData(m.enviadaEm, "dd/MM HH:mm")}{m.direcao === "SAIDA" ? " · enviado" : ""}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
