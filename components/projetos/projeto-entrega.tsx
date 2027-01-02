"use client";

import { paraEscolher } from "@/lib/cadastros/manter";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, ClipboardList, Copy, ExternalLink, FileSignature, Link2, Mail, MessageCircle, Pencil, Plus, QrCode, Repeat, RotateCcw, ShieldCheck, Trash2, Unlink, Upload, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EscolherArquivo } from "@/components/ui/escolher-arquivo";
import { FormField } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario, type ErrosFormulario } from "@/components/ui/formulario-erros";
import { confirmar, toast } from "@/components/ui/avisos";
import { CaixaOsFuturas, textoCancelarFuturas, useContagemFuturas } from "@/components/ui/caixa-os-futuras";
import { cancelarFuturasDaObra, urlFuturasDaObra } from "@/components/projetos/futuras-da-obra";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { Dica } from "@/components/ui/dica";
import { cn, LABELS_STATUS_OS } from "@/lib/utils";
import { colarNaGrade, podeSeguirTag, seguirTag, type CampoColavel } from "@/lib/projetos/lote-equipamentos";
import { dataBR, type Situacao } from "@/lib/projetos/regras";
import {
  expandirLinhaContrato, GARANTIA_MAX_MESES, labelSituacaoPendencia, linhaVazia, MSG_DESCRICAO_PENDENCIA, MSG_EQUIPAMENTOS_STARTUP, MSG_GARANTIA,
  MSG_JUSTIFICATIVA, MSG_NOME_SIGNATARIO, MSG_TIPO_OS_STARTUP, repetirAbaixo, textoCadastroLote, textoGarantiaMeses, textoSituacaoTermo, type CanalTermo, type LinhaEquipamento,
} from "@/lib/projetos/entrega";
import type { EntregaTela, FormulariosDoStartup } from "@/lib/projetos/entrega-server";
import { FormulariosPorTipo, escolhasDosTipos } from "@/components/projetos/formularios-por-tipo";
import type { OpcoesProjeto, ProjetoTela } from "@/lib/projetos/servidor";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

type Pendencia = EntregaTela["pendencias"][number];
const TOM_PENDENCIA: Record<string, "atencao" | "ok" | "previsto"> = { ABERTA: "atencao", RESOLVIDA: "ok", JUSTIFICADA: "previsto" };
const TOM_STARTUP: Record<string, "previsto" | "acento" | "ok"> = { SEM: "previsto", ANDAMENTO: "acento", CONCLUIDO: "ok" };
const json = (corpo: unknown) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });

/** O texto dos meses no campo vira número (vazio = sem garantia; inválido = undefined) */
function lerMeses(texto: string): number | null | undefined {
  const t = texto.trim();
  if (!t) return null;
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return n >= 1 && n <= GARANTIA_MAX_MESES ? n : undefined;
}

/**
 * A ABA ENTREGA da obra (O-5, PR C): os equipamentos da obra (o cadastro em lote na ficha do cliente, sem redigitar), o
 * start-up de cada um (com a OS de start-up), as pendências da obra (punch list) e o termo de entrega com a garantia.
 */
export function ProjetoEntrega({ projeto, opcoes, podeEditar }: { projeto: ProjetoTela; opcoes: OpcoesProjeto; podeEditar: boolean }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [dados, setDados] = useState<EntregaTela | null>(null);
  const [erro, setErro] = useState("");
  const [cadastrando, setCadastrando] = useState(false);
  const [startup, setStartup] = useState(false);
  const [editandoPendencia, setEditandoPendencia] = useState<Pendencia | "nova" | null>(null);
  const [justificando, setJustificando] = useState<Pendencia | null>(null);
  const [termo, setTermo] = useState<"enviar" | "anexar" | null>(null);
  const base = `/api/projetos/${projeto.id}/entrega`;

  const carregar = useCallback(async () => {
    setErro("");
    const r = await fetch(base, { cache: "no-store" }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !d) { setErro(d?.erro ?? "Não foi possível carregar a entrega. Tente de novo."); return; }
    setDados(d);
  }, [base]);
  // "Marcar como entregue" fica no cabeçalho: a situação muda por fora e a aba acompanha (entrega, garantia, termo)
  useEffect(() => { void carregar(); }, [carregar, projeto.situacao]);
  const atualizar = () => { void carregar(); router.refresh(); };

  async function acao(p: Pendencia, a: "RESOLVER" | "REABRIR") {
    const r = await fetch(`${base}/pendencias/${p.id}`, { method: "POST", ...json({ acao: a }) }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r?.ok) { toast(d?.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
    toast(a === "RESOLVER" ? "Pendência resolvida." : "Pendência reaberta.");
    atualizar();
  }
  async function excluir(p: Pendencia) {
    if (!(await confirmar({ titulo: "Excluir a pendência?", mensagem: `“${p.descricao}” sai da lista de entrega. Esta ação não pode ser desfeita.`, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`${base}/pendencias/${p.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast("Não foi possível excluir. Tente de novo.", "erro"); return; }
    atualizar();
  }

  if (!dados) {
    return erro
      ? <ErroAoCarregar oque="a entrega" motivo={erro} onTentar={() => void carregar()} data-erro-entrega />
      : <p className="text-sm text-ink-muted">Carregando…</p>;
  }
  const podeCadastrar = podeEditar && pode("equipamentos", "criar");
  const podeGerarOs = podeEditar && pode("ordens", "criar");
  const entregue = dados.projeto.situacao === "ENTREGUE" || dados.projeto.situacao === "ENCERRADO";
  // CE-08 e CE-09: o equipamento ligado à obra errada e o termo anexado errado se removem
  async function remover(url: string, titulo: string, mensagem: string, feito: string) {
    if (!(await confirmar({ titulo, mensagem, confirmarTexto: "Remover", perigo: true }))) return;
    const r = await fetch(url, { method: "DELETE" }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { toast(d?.erro ?? "Não foi possível remover. Tente de novo.", "erro"); return; }
    toast(feito); atualizar();
  }
  const removerEquipamento = (e: EntregaTela["equipamentos"][number]) => void remover(`${base}/equipamentos?equipamentoId=${e.id}`, "Remover o equipamento da obra?",
    `${e.nome} continua na ficha do cliente. A garantia dada pela obra sai.`, "Equipamento removido da obra.");
  const removerTermo = () => void remover(`${base}/termo/anexar`, "Remover o termo anexado?", "O termo volta a pendente e a situação da obra não muda.", "Termo removido.");
  const assinado = dados.termo?.situacao === "ASSINADO";
  const entregavel = entregue || dados.projeto.situacao === "EM_EXECUCAO";
  const abertas = dados.pendencias.filter((p) => p.situacao === "ABERTA").length;

  return (
    <div className="space-y-4" data-entrega>
      {/* ───── os equipamentos da obra ───── */}
      <section className="card p-4 space-y-3" data-bloco-equipamentos-obra>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Equipamentos da obra</h2>
          <div className="flex flex-wrap gap-2 empty:hidden">
            {dados.equipamentos.length > 0 && pode("qrcodes") && (
              <Link href={`/qrcodes/imprimir?obra=${projeto.id}&de=${encodeURIComponent(`/projetos/${projeto.id}?aba=entrega`)}`} className="btn-secondary px-3 py-1.5 text-xs" data-imprimir-etiquetas-obra><QrCode className="w-4 h-4" aria-hidden /> Imprimir etiquetas</Link>
            )}
            {podeCadastrar && !cadastrando && (
              <Button size="sm" variant="secondary" onClick={() => setCadastrando(true)} data-cadastrar-equipamentos><Plus className="w-4 h-4" aria-hidden /> Cadastrar equipamentos</Button>
            )}
          </div>
        </div>
        {dados.equipamentos.length ? <ListaEquipamentos equipamentos={dados.equipamentos} aoRemover={podeEditar ? removerEquipamento : null} /> : !cadastrando && (
          <PrimeiraVez compacto frase="Nenhum equipamento na obra." texto={dados.doCampo.length ? `${dados.doCampo.length} ${dados.doCampo.length === 1 ? "cadastrado" : "cadastrados"} em campo nas OS da obra.` : undefined} data-sem-equipamentos />
        )}
        {cadastrando && <CadastroLote projetoId={projeto.id} dados={dados} onFechar={() => setCadastrando(false)} onSalvo={() => { setCadastrando(false); atualizar(); }} />}
      </section>

      {/* ───── o start-up ───── */}
      <section className="card p-4 space-y-3" data-bloco-startup>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Start-up</h2>
          {podeGerarOs && dados.equipamentos.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => setStartup(true)} data-gerar-startup><Wrench className="w-4 h-4" aria-hidden /> Gerar OS de start-up</Button>
          )}
        </div>
        {dados.equipamentos.length ? (
          <ul className="divide-y divide-surface-border">
            {dados.equipamentos.map((e) => (
              <li key={e.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm" data-startup-equipamento={e.id}>
                <span className="min-w-0 break-words text-ink">{[e.nome, e.fabricante, e.patrimonio && `TAG ${e.patrimonio}`, e.localizacao].filter(Boolean).join(" · ")}</span>
                <StatusPill tom={TOM_STARTUP[e.startup.estado]} data-startup={e.startup.estado}>{e.startup.texto}</StatusPill>
              </li>
            ))}
          </ul>
        ) : <PrimeiraVez compacto frase="Nenhum equipamento para o start-up." />}
      </section>

      {/* ───── as pendências (punch list) ───── */}
      <section className="card p-4 space-y-3" data-bloco-pendencias-obra>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Pendências da obra{abertas ? <span className="ml-2 text-xs font-medium text-atencao-texto" data-pendencias-abertas={abertas}>{abertas} {abertas === 1 ? "aberta" : "abertas"}</span> : null}</h2>
          {podeEditar && <Button size="sm" variant="secondary" onClick={() => setEditandoPendencia("nova")} data-nova-pendencia><Plus className="w-4 h-4" aria-hidden /> Nova pendência</Button>}
        </div>
        {dados.pendencias.length ? (
          <ul className="divide-y divide-surface-border">
            {dados.pendencias.map((p) => (
              <li key={p.id} className={cn("py-2.5 space-y-1", p.vencida && "border-l-2 border-atrasado pl-2")} data-pendencia={p.id} data-situacao={p.situacao} data-vencida={p.vencida || undefined}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm text-ink break-words min-w-0 flex-1">{p.descricao}</p>
                  <StatusPill tom={p.vencida ? "atrasado" : TOM_PENDENCIA[p.situacao] ?? "previsto"}>{p.vencida ? "Vencida" : labelSituacaoPendencia(p.situacao)}</StatusPill>
                </div>
                <p className="text-xs text-ink-muted">
                  {[p.responsavelNome, p.prazo && `prazo ${dataBR(p.prazo)}`, p.resolvidaPorNome && p.situacao !== "ABERTA" && `${labelSituacaoPendencia(p.situacao).toLowerCase()} por ${p.resolvidaPorNome}`].filter(Boolean).join(" · ") || `Aberta por ${p.criadoPorNome}`}
                </p>
                {p.situacao === "JUSTIFICADA" && p.justificativa && <p className="text-xs text-ink break-words" data-justificativa>Justificativa: {p.justificativa}</p>}
                {podeEditar && (
                  <div className="flex flex-wrap gap-1">
                    {p.situacao === "ABERTA" ? (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => acao(p, "RESOLVER")} data-resolver={p.id}><Check className="w-3.5 h-3.5" aria-hidden /> Resolver</Button>
                        <Button size="sm" variant="ghost" onClick={() => setJustificando(p)} data-justificar={p.id}>Justificar</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditandoPendencia(p)} data-editar-pendencia={p.id}><Pencil className="w-3.5 h-3.5" aria-hidden /> Editar</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => acao(p, "REABRIR")} data-reabrir={p.id}><RotateCcw className="w-3.5 h-3.5" aria-hidden /> Reabrir</Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => excluir(p)} aria-label="Excluir pendência" data-excluir-pendencia={p.id}><Trash2 className="w-3.5 h-3.5" aria-hidden /></Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : <PrimeiraVez compacto frase="Nenhuma pendência." data-sem-pendencias-obra />}
      </section>

      {/* ───── o termo de entrega e a garantia ───── */}
      <section className="card p-4 space-y-3" data-bloco-termo>
        <h2 className="text-sm font-semibold text-ink">Termo de entrega e garantia</h2>
        <GarantiaObra projetoId={projeto.id} meses={dados.projeto.garantiaMeses} ate={dados.projeto.garantiaAte} podeEditar={podeEditar} onSalvo={atualizar} />
        <p className="text-sm text-ink" data-situacao-termo={dados.termo?.situacao ?? "SEM"}>
          {textoSituacaoTermo(dados.termo)}
        </p>
        <div className="flex flex-wrap gap-2">
          <a href={`${base}/termo/pdf`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-acento hover:underline font-medium" data-ver-termo>
            Ver o termo <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
          {podeEditar && assinado && dados.termo?.documentoId && (
            <button type="button" onClick={removerTermo} className="inline-flex items-center gap-1 text-sm text-atrasado-texto hover:underline font-medium min-h-[44px] sm:min-h-0" data-remover-termo>
              <Trash2 className="w-3.5 h-3.5" aria-hidden /> Remover termo anexado
            </button>
          )}
        </div>
        {podeEditar && !assinado && entregavel && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setTermo("enviar")} data-enviar-termo><FileSignature className="w-4 h-4" aria-hidden /> Enviar para assinatura</Button>
            <Button size="sm" variant="secondary" onClick={() => setTermo("anexar")} data-anexar-termo><Upload className="w-4 h-4" aria-hidden /> Anexar termo assinado</Button>
          </div>
        )}
      </section>

      {startup && <StartupModal projetoId={projeto.id} opcoes={opcoes} equipamentos={dados.equipamentos} onFechar={() => setStartup(false)} onGerada={() => { setStartup(false); atualizar(); }} />}
      {editandoPendencia && <PendenciaModal projetoId={projeto.id} opcoes={opcoes} pendencia={editandoPendencia === "nova" ? null : editandoPendencia} onFechar={() => setEditandoPendencia(null)} onSalva={() => { setEditandoPendencia(null); atualizar(); }} />}
      {justificando && <JustificarModal projetoId={projeto.id} pendencia={justificando} onFechar={() => setJustificando(null)} onSalva={() => { setJustificando(null); atualizar(); }} />}
      {termo && (
        <Modal aberto onFechar={() => setTermo(null)} titulo={termo === "enviar" ? "Enviar o termo para assinatura" : "Anexar o termo assinado"} tamanho="sm">
          <TermoAcoes projetoId={projeto.id} modo={termo} temLink={!!dados.termo} onFeito={() => { setTermo(null); atualizar(); }} onFechar={() => setTermo(null)} />
        </Modal>
      )}
    </div>
  );
}

/* ───────── a lista dos equipamentos da obra (tabela no computador, cartões no celular) ───────── */

function ListaEquipamentos({ equipamentos, aoRemover }: { equipamentos: EntregaTela["equipamentos"]; aoRemover: ((e: EntregaTela["equipamentos"][number]) => void) | null }) {
  const botaoRemover = (e: EntregaTela["equipamentos"][number]) => aoRemover && (
    <button type="button" onClick={() => aoRemover(e)} aria-label={`Remover ${e.nome} da obra`} title="Remover da obra" data-remover-equipamento={e.id}
      className="p-2.5 sm:p-1.5 rounded-md text-ink-muted hover:text-atrasado hover:bg-surface-alt shrink-0"><Unlink className="w-4 h-4" aria-hidden /></button>
  );
  const v = (s: string | null) => s || "—";
  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm" data-tabela-equipamentos-obra>
          <thead>
            <tr className="text-left text-xs text-ink-muted border-b border-surface-border">
              <th className="py-1.5 pr-2 font-medium">Equipamento</th><th className="py-1.5 pr-2 font-medium">Marca e modelo</th><th className="py-1.5 pr-2 font-medium">Capacidade</th>
              <th className="py-1.5 pr-2 font-medium">Nº de série</th><th className="py-1.5 pr-2 font-medium">TAG</th><th className="py-1.5 pr-2 font-medium">Setor</th>
              <th className="py-1.5 pr-2 font-medium">Ambiente</th><th className="py-1.5 font-medium">Garantia até</th>{aoRemover && <th><span className="sr-only">Ações</span></th>}
            </tr>
          </thead>
          <tbody>
            {equipamentos.map((e) => (
              <tr key={e.id} className="border-b border-surface-border/60 last:border-0" data-equipamento-obra={e.id}>
                <td className="py-1.5 pr-2"><LinkSePode href={`/equipamentos/${e.id}`} className="text-acento hover:underline">{e.nome}</LinkSePode></td><td className="py-1.5 pr-2">{v(e.fabricante)}</td>
                <td className="py-1.5 pr-2">{v(e.capacidade)}</td><td className="py-1.5 pr-2">{v(e.numeroSerie)}</td><td className="py-1.5 pr-2">{v(e.patrimonio)}</td>
                <td className="py-1.5 pr-2">{v(e.setor)}</td><td className="py-1.5 pr-2">{v(e.localizacao)}</td><td className="py-1.5 tabular-nums">{dataBR(e.garantiaAte)}</td>{aoRemover && <td className="text-right">{botaoRemover(e)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="md:hidden space-y-2" data-cartoes-equipamentos-obra>
        {equipamentos.map((e) => (
          <li key={e.id} className="rounded-lg border border-surface-border px-3 py-2 text-sm space-y-0.5">
            <div className="flex items-center justify-between gap-2"><Link href={`/equipamentos/${e.id}`} className="font-medium text-acento hover:underline min-w-0 break-words">{e.nome}</Link>{botaoRemover(e)}</div>
            <p className="text-xs text-ink-muted break-words">{[e.fabricante, e.capacidade, e.numeroSerie && `série ${e.numeroSerie}`, e.patrimonio && `TAG ${e.patrimonio}`, e.setor, e.localizacao].filter(Boolean).join(" · ")}</p>
            {e.garantiaAte && <p className="text-xs text-ink-muted">Garantia até {dataBR(e.garantiaAte)}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

/* ───────── o cadastro em lote ───────── */

const CAMPOS_LINHA: { chave: CampoColavel; rotulo: string; max: number }[] = [
  { chave: "marca", rotulo: "Marca", max: 120 }, { chave: "modelo", rotulo: "Modelo", max: 120 }, { chave: "capacidade", rotulo: "Capacidade", max: 60 },
  { chave: "numeroSerie", rotulo: "Nº de série", max: 80 }, { chave: "patrimonio", rotulo: "TAG", max: 80 }, { chave: "setor", rotulo: "Setor", max: 120 },
  { chave: "localizacao", rotulo: "Ambiente", max: 120 },
];
const GRADE = "md:grid-cols-[minmax(7rem,1.1fr)_repeat(7,minmax(5.5rem,1fr))_4.5rem]";

export function CadastroLote({ projetoId, dados, onFechar, onSalvo }: { projetoId: string; dados: EntregaTela; onFechar: () => void; onSalvo: () => void }) {
  const [vincular, setVincular] = useState<Set<string>>(() => new Set(dados.doCampo.map((e) => e.id)));
  const [linhas, setLinhas] = useState<LinhaEquipamento[]>([]);
  const [itemId, setItemId] = useState("");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();

  const mexer = (i: number, chave: keyof LinhaEquipamento, valor: string) => {
    setLinhas((l) => l.map((x, j) => (j === i ? { ...x, [chave]: valor } : x)));
    erros.limpar(`linha:${i}.${chave}`);
  };
  // D-66: a coluna copiada da planilha desce pelas linhas a partir do campo onde foi colada
  const colar = (i: number, chave: CampoColavel, e: React.ClipboardEvent) => {
    const r = colarNaGrade(linhas, i, chave, e.clipboardData.getData("text/plain"), CAMPOS_LINHA);
    if (!r) return;
    e.preventDefault();
    setLinhas(r.linhas); erros.limparTudo();
    const novas = r.novas ? `, ${r.novas} ${r.novas === 1 ? "nova" : "novas"}` : "";
    toast(`${r.preenchidas} ${r.preenchidas === 1 ? "linha preenchida" : "linhas preenchidas"}${novas}.${r.fora ? ` ${r.fora} fora do limite do lote.` : ""}`, r.fora ? "info" : "sucesso");
  };
  const adicionarItem = () => {
    const item = dados.linhasContrato.find((x) => x.id === itemId);
    if (!item) return;
    setLinhas((l) => [...l, ...expandirLinhaContrato(item, l.length)]);
    setItemId("");
  };
  const tirar = (i: number) => { setLinhas((l) => l.filter((_, j) => j !== i)); erros.limparTudo(); };

  async function salvar() {
    const corpo = {
      vincular: [...vincular],
      linhas: linhas.map((l) => ({ itemId: l.itemId, tipoEquipamentoId: l.tipoEquipamentoId, marca: l.marca, modelo: l.modelo, capacidade: l.capacidade, numeroSerie: l.numeroSerie, patrimonio: l.patrimonio, setor: l.setor, localizacao: l.localizacao })),
    };
    if (!corpo.vincular.length && !corpo.linhas.length) { erros.definirGeral("Nada para cadastrar."); erros.focar(); return; }
    setSalvando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/entrega/equipamentos`, { method: "POST", ...json(corpo) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível cadastrar. Tente de novo."); return; }
      toast(d.avisoQr ?? textoCadastroLote(d.criados + d.vinculados), d.avisoQr ? "info" : "sucesso");
      onSalvo();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-3 border-t border-surface-border pt-3" data-cadastro-lote>
        {erros.temErros && <ResumoDeErros />}
        <FormField label="Local" name="unidadeId">
          <Input value={dados.projeto.unidadeNome ?? "Sem local"} readOnly className="max-w-sm" data-local-obra />
        </FormField>
        {dados.doCampo.length > 0 && (
          <fieldset className="space-y-1" data-do-campo>
            <legend className="text-xs font-semibold text-ink-muted uppercase">Já cadastrados em campo</legend>
            {dados.doCampo.map((e) => (
              <label key={e.id} className="flex items-start gap-2 text-sm min-h-[44px] md:min-h-0 py-1">
                <input type="checkbox" className="mt-1" checked={vincular.has(e.id)} data-vincular={e.id}
                  onChange={(ev) => setVincular((s) => { const n = new Set(s); if (ev.target.checked) n.add(e.id); else n.delete(e.id); return n; })} />
                <span className="min-w-0 break-words">{[e.nome, e.fabricante, e.numeroSerie && `série ${e.numeroSerie}`, e.localizacao].filter(Boolean).join(" · ")} <span className="text-xs text-ink-muted">({e.osNumero}, já cadastrado)</span></span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex flex-wrap items-end gap-2">
          {dados.linhasContrato.length > 0 && (
            <>
              <FormField label="Linha do contrato" name="itemId" className="flex-1 min-w-[14rem]">
                <Select value={itemId} onChange={(e) => setItemId(e.target.value)} placeholder="Escolha a linha" data-linha-contrato>
                  {dados.linhasContrato.map((i) => <option key={i.id} value={i.id}>{i.descricao} ({String(i.quantidade).replace(".", ",")}{i.unidade ? ` ${i.unidade}` : ""})</option>)}
                </Select>
              </FormField>
              <Button variant="secondary" onClick={adicionarItem} disabled={!itemId} data-adicionar-linha-contrato>Usar a linha</Button>
            </>
          )}
          <Button variant="ghost" onClick={() => setLinhas((l) => [...l, linhaVazia()])} data-adicionar-linha><Plus className="w-4 h-4" aria-hidden /> Adicionar linha</Button>
        </div>
        {linhas.length > 0 && (
          <div className="space-y-2" data-grade-lote>
            <div className={cn("hidden md:grid gap-2 text-xs text-ink-muted font-medium", GRADE)}>
              <span>Tipo</span>{CAMPOS_LINHA.map((c) => <span key={c.chave}>{c.rotulo}</span>)}
              <span className="justify-self-end"><Dica rotulo="Colar da planilha" texto="Uma coluna copiada da planilha e colada num campo preenche as linhas abaixo." /></span>
            </div>
            {linhas.map((l, i) => (
              <div key={i} className="rounded-lg border border-surface-border md:border-0 p-2 md:p-0 space-y-1" data-linha-lote={i}>
                {l.descricaoItem && <p className="text-xs text-ink-muted break-words" data-descricao-item>{l.descricaoItem}</p>}
                <div className={cn("grid grid-cols-2 gap-2 items-start", GRADE)}>
                  <div className="col-span-2 md:col-span-1">
                    <span className="md:hidden text-xs text-ink-muted">Tipo</span>
                    <FormField label="Tipo" rotuloOculto name={`linha:${i}.tipoEquipamentoId`}>
                      <Select value={l.tipoEquipamentoId} onChange={(e) => mexer(i, "tipoEquipamentoId", e.target.value)} placeholder="Tipo" data-campo-linha="tipoEquipamentoId">
                        {dados.tiposEquipamento.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                      </Select>
                    </FormField>
                  </div>
                  {CAMPOS_LINHA.map((c) => (
                    <div key={c.chave}>
                      <span className="md:hidden text-xs text-ink-muted">{c.rotulo}</span>
                      <FormField label={c.rotulo} rotuloOculto name={`linha:${i}.${c.chave}`}>
                        <Input value={String(l[c.chave] ?? "")} maxLength={c.max} onChange={(e) => mexer(i, c.chave, e.target.value)} onPaste={(e) => colar(i, c.chave, e)} data-campo-linha={c.chave} />
                      </FormField>
                      {c.chave === "patrimonio" && podeSeguirTag(linhas, i) && (
                        <button type="button" onClick={() => setLinhas((x) => seguirTag(x, i))} className="mt-1 text-xs text-acento hover:underline min-h-[32px] md:min-h-0" data-seguir-tag={i}>Seguir abaixo</button>
                      )}
                    </div>
                  ))}
                  <div className="col-span-2 md:col-span-1 flex items-center gap-1 justify-end md:pt-1">
                    {linhas.some((x, j) => j > i && x.descricaoItem === l.descricaoItem) && (
                      <Button size="sm" variant="ghost" onClick={() => setLinhas((x) => repetirAbaixo(x, i))} aria-label="Repetir para as linhas abaixo" title="Repetir para as linhas abaixo" data-repetir={i}>
                        <Repeat className="w-4 h-4" aria-hidden /><span className="md:hidden">Repetir para as linhas abaixo</span>
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => tirar(i)} aria-label="Tirar a linha" data-tirar-linha={i}><Trash2 className="w-4 h-4" aria-hidden /></Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} loading={salvando} data-salvar-lote>Salvar na ficha do cliente</Button>
        </div>
      </div>
    </ErrosDoFormulario>
  );
}

/* ───────── a OS de start-up ───────── */

function StartupModal({ projetoId, opcoes, equipamentos, onFechar, onGerada }: { projetoId: string; opcoes: OpcoesProjeto; equipamentos: EntregaTela["equipamentos"]; onFechar: () => void; onGerada: () => void }) {
  const [tipoOsId, setTipoOsId] = useState("");
  const [tecnicoId, setTecnicoId] = useState("");
  const [dia, setDia] = useState("");
  const [ids, setIds] = useState<Set<string>>(() => new Set(equipamentos.filter((e) => e.startup.estado !== "CONCLUIDO").map((e) => e.id)));
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  // D-63: o formulário de cada tipo escolhido; sem a lista, a OS não sai com o formulário errado
  const [formularios, setFormularios] = useState<FormulariosDoStartup | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [falhou, setFalhou] = useState("");
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let vivo = true;
    setFalhou("");
    void fetch(`/api/projetos/${projetoId}/entrega/startup`, { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => null);
      if (vivo) { if (r.ok && d) setFormularios(d); else setFalhou(d?.erro ?? "Não foi possível abrir os formulários. Tente de novo."); }
    }).catch(() => vivo && setFalhou("Sem conexão. Tente de novo."));
    return () => { vivo = false; };
  }, [projetoId, tentativa]);
  const tipos = new Set([...ids].map((id) => formularios?.tipoDe[id]).filter((x): x is string => !!x));
  async function gerar() {
    const e: Record<string, string> = {};
    if (!tipoOsId) e.tipoOsId = MSG_TIPO_OS_STARTUP;
    if (!ids.size) e.equipamentoIds = MSG_EQUIPAMENTOS_STARTUP;
    if (!erros.validar(e)) return;
    setSalvando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/entrega/startup`, { method: "POST", ...json({ tipoOsId, tecnicoId: tecnicoId || null, dataAgendada: dia || null, equipamentoIds: [...ids], formularios: escolhasDosTipos(formularios, tipos, valores) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível gerar a OS. Tente de novo."); return; }
      toast(`${d.numero} gerada.`);
      onGerada();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Gerar OS de start-up" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-modal-startup>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Tipo de OS" required name="tipoOsId">
            <Select value={tipoOsId} onChange={(e) => { setTipoOsId(e.target.value); erros.limpar("tipoOsId"); }} placeholder="Escolha" data-tipo-os-startup>
              {paraEscolher(opcoes.tiposOs, null).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Técnico" required name="tecnicoId">
            <Select value={tecnicoId} onChange={(e) => { setTecnicoId(e.target.value); erros.limpar("tecnicoId"); }} placeholder="Escolha" data-tecnico-startup>
              {paraEscolher(opcoes.tecnicos, null).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Select>
          </FormField>
          <FormField label="Data" name="dataAgendada" valor={dia}><InputData value={dia} onChange={setDia} aria-label="Data da OS" /></FormField>
          <FormField label="Equipamentos" required name="equipamentoIds">
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {equipamentos.map((e) => (
                <label key={e.id} className="flex items-start gap-2 text-sm min-h-[44px] md:min-h-0 py-1">
                  <input type="checkbox" className="mt-1" checked={ids.has(e.id)} data-equipamento-startup={e.id}
                    onChange={(ev) => { erros.limpar("equipamentoIds"); setIds((s) => { const n = new Set(s); if (ev.target.checked) n.add(e.id); else n.delete(e.id); return n; }); }} />
                  <span className="min-w-0 break-words">{[e.nome, e.fabricante, e.patrimonio && `TAG ${e.patrimonio}`].filter(Boolean).join(" · ")} <span className="text-xs text-ink-muted">{e.startup.texto}</span></span>
                </label>
              ))}
            </div>
          </FormField>
          {falhou ? <ErroAoCarregar compacto oque="os formulários" motivo={falhou} onTentar={() => setTentativa((n) => n + 1)} />
            : formularios && <FormulariosPorTipo dados={formularios} tipoIds={tipos} valores={valores} onMudar={(t, v) => setValores((f) => ({ ...f, [t]: v }))} />}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={gerar} loading={salvando} disabled={!formularios} data-confirmar-startup><ClipboardList className="w-4 h-4" aria-hidden /> Gerar OS</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── as pendências ───────── */

function PendenciaModal({ projetoId, opcoes, pendencia, onFechar, onSalva }: { projetoId: string; opcoes: OpcoesProjeto; pendencia: Pendencia | null; onFechar: () => void; onSalva: () => void }) {
  const [descricao, setDescricao] = useState(pendencia?.descricao ?? "");
  const [responsavelId, setResponsavelId] = useState(pendencia?.responsavelId ?? "");
  const [prazo, setPrazo] = useState(pendencia?.prazo ?? "");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  async function salvar() {
    if (!erros.validar(descricao.trim() ? {} : { descricao: MSG_DESCRICAO_PENDENCIA })) return;
    setSalvando(true);
    try {
      const url = `/api/projetos/${projetoId}/entrega/pendencias${pendencia ? `/${pendencia.id}` : ""}`;
      const r = await fetch(url, { method: pendencia ? "PUT" : "POST", ...json({ descricao: descricao.trim(), responsavelId: responsavelId || null, prazo: prazo || null }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar. Tente de novo."); return; }
      toast(pendencia ? "Pendência salva." : "Pendência aberta.");
      onSalva();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo={pendencia ? "Editar pendência" : "Nova pendência"} tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-modal-pendencia>
          {erros.temErros && <ResumoDeErros />}
          <FormField label="Descrição" required name="descricao">
            <Textarea value={descricao} onChange={(e) => { setDescricao(e.target.value); erros.limpar("descricao"); }} rows={3} maxLength={1000} data-campo-descricao-pendencia />
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Responsável" name="responsavelId">
              <Select value={responsavelId} onChange={(e) => setResponsavelId(e.target.value)} placeholder="Ninguém" data-campo-responsavel-pendencia>
                {paraEscolher(opcoes.usuarios, null).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
              </Select>
            </FormField>
            <FormField label="Prazo" name="prazo" valor={prazo}><InputData value={prazo} onChange={(v) => { setPrazo(v); erros.limpar("prazo"); }} aria-label="Prazo" /></FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} data-salvar-pendencia>Salvar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

function JustificarModal({ projetoId, pendencia, onFechar, onSalva }: { projetoId: string; pendencia: Pendencia; onFechar: () => void; onSalva: () => void }) {
  const [texto, setTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  async function salvar() {
    if (!erros.validar(texto.trim() ? {} : { justificativa: MSG_JUSTIFICATIVA })) return;
    setSalvando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/entrega/pendencias/${pendencia.id}`, { method: "POST", ...json({ acao: "JUSTIFICAR", justificativa: texto.trim() }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar. Tente de novo."); return; }
      toast("Pendência justificada.");
      onSalva();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Justificar pendência" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-3" data-modal-justificar>
          {erros.temErros && <ResumoDeErros />}
          <p className="text-sm text-ink break-words">{pendencia.descricao}</p>
          <FormField label="Justificativa" required name="justificativa">
            <Textarea value={texto} onChange={(e) => { setTexto(e.target.value); erros.limpar("justificativa"); }} rows={3} maxLength={1000} data-campo-justificativa />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button onClick={salvar} loading={salvando} data-salvar-justificativa>Justificar</Button>
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}

/* ───────── a garantia da obra ───────── */

function GarantiaObra({ projetoId, meses, ate, podeEditar, onSalvo }: { projetoId: string; meses: number | null; ate: string | null; podeEditar: boolean; onSalvo: () => void }) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(meses ? String(meses) : "");
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  async function salvar() {
    const n = lerMeses(texto);
    if (!erros.validar(n === undefined ? { garantiaMeses: MSG_GARANTIA } : {})) return;
    setSalvando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/entrega`, { method: "PUT", ...json({ garantiaMeses: n }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível salvar. Tente de novo."); return; }
      setEditando(false);
      onSalvo();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }
  if (!editando) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm" data-garantia-obra={meses ?? ""}>
        <ShieldCheck className="w-4 h-4 text-ink-muted" aria-hidden />
        <span className="text-ink">{meses ? `Garantia da obra: ${textoGarantiaMeses(meses)}${ate ? `, até ${dataBR(ate)}` : " a partir da entrega"}` : "Sem garantia da obra"}</span>
        {podeEditar && <Button size="sm" variant="ghost" onClick={() => setEditando(true)} data-editar-garantia><Pencil className="w-3.5 h-3.5" aria-hidden /> Alterar</Button>}
      </div>
    );
  }
  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="flex flex-wrap items-end gap-2" data-form-garantia>
        <FormField label="Garantia da obra (meses)" name="garantiaMeses">
          <Input inputMode="numeric" value={texto} onChange={(e) => { setTexto(e.target.value.replace(/\D/g, "")); erros.limpar("garantiaMeses"); }} className="max-w-[8rem]" data-campo-garantia />
        </FormField>
        <Button variant="secondary" onClick={() => setEditando(false)}>Cancelar</Button>
        <Button onClick={salvar} loading={salvando} data-salvar-garantia>Salvar</Button>
      </div>
    </ErrosDoFormulario>
  );
}

/* ───────── o termo: enviar para assinatura ou anexar o assinado ───────── */

interface RespostaEnvio { publicUrl?: string; whatsappUrl?: string; mailtoUrl?: string; emailEnviado?: boolean; erroEmail?: string | null; para?: string | null }

/**
 * Os botões do termo (a aba Entrega e o modal da entrega): enviar para assinatura (WhatsApp, e-mail, link) ou anexar o
 * assinado (quem assinou e o arquivo). `garantia` lê os meses do modal (inválido = recusa no campo).
 */
function TermoAcoes({ projetoId, modo, temLink, onFeito, onFechar, garantia, errosExternos }: {
  projetoId: string; modo: "enviar" | "anexar"; temLink?: boolean; onFeito: () => void; onFechar?: () => void;
  garantia?: () => { ok: boolean; meses?: number | null }; errosExternos?: ErrosFormulario;
}) {
  const base = `/api/projetos/${projetoId}/entrega/termo`;
  const errosProprios = useErrosDoFormulario();
  const erros = errosExternos ?? errosProprios;
  const [enviando, setEnviando] = useState<CanalTermo | "anexar" | "link" | null>(null);
  const [nome, setNome] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const extra = () => { const g = garantia?.(); return g ? (g.ok ? { garantiaMeses: g.meses } : null) : {}; };

  async function enviar(canal: CanalTermo): Promise<RespostaEnvio | null> {
    const ex = extra();
    if (!ex) return null;
    setEnviando(canal);
    try {
      const r = await fetch(`${base}/enviar`, { method: "POST", ...json({ canal, ...ex }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { erros.erroDaApi(d, "Não foi possível enviar. Tente de novo."); return null; }
      return d;
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); return null; } finally { setEnviando(null); }
  }
  async function whatsapp() {
    const aba = abaPendente();
    const d = await enviar("WHATSAPP");
    if (!d?.whatsappUrl) { aba.fechar(); return; }
    aba.ir(d.whatsappUrl);
    toast(d.para ? `Conversa aberta com ${d.para}.` : "WhatsApp aberto: escolha o contato do cliente.", d.para ? "sucesso" : "info");
    onFeito();
  }
  async function email() {
    const d = await enviar("EMAIL");
    if (!d) return;
    if (d.emailEnviado) { toast(`E-mail enviado para ${d.para}.`); onFeito(); return; }
    if (d.erroEmail) { erros.definirGeral(d.erroEmail); erros.focar(); return; }
    if (d.mailtoUrl) window.location.href = d.mailtoUrl;
    onFeito();
  }
  async function link() {
    const d = await enviar("LINK");
    if (!d?.publicUrl) return;
    try { await navigator.clipboard.writeText(d.publicUrl); toast("Link copiado."); onFeito(); }
    catch { erros.definirGeral(`Copie o link: ${d.publicUrl}`); }
  }
  async function novoLink() {
    if (!(await confirmar({ titulo: "Gerar novo link", mensagem: "O link enviado antes deixa de abrir.", confirmarTexto: "Gerar novo link", perigo: true }))) return;
    setEnviando("link");
    try {
      const r = await fetch(base, { method: "PUT", ...json({ novoLink: true }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível gerar o link. Tente de novo."); return; }
      toast("Novo link gerado.");
    } finally { setEnviando(null); }
  }
  async function anexar() {
    const e: Record<string, string> = {};
    if (nome.trim().length < 3) e.nome = MSG_NOME_SIGNATARIO;
    if (!arquivo) e.arquivo = "Anexe o arquivo.";
    const ex = extra();
    if (!ex) return;
    if (!erros.validar(e)) return;
    const f = new FormData();
    f.set("nome", nome.trim()); f.set("arquivo", arquivo!);
    if ("garantiaMeses" in ex) f.set("garantiaMeses", ex.garantiaMeses === null || ex.garantiaMeses === undefined ? "" : String(ex.garantiaMeses));
    setEnviando("anexar");
    try {
      const r = await fetch(`${base}/anexar`, { method: "POST", body: f });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível anexar. Tente de novo."); return; }
      toast("Termo anexado. Obra entregue.");
      onFeito();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setEnviando(null); }
  }

  const corpo = modo === "enviar" ? (
    <div className="space-y-3" data-termo-enviar>
      <div className="grid gap-2">
        <Button variant="secondary" loading={enviando === "WHATSAPP"} disabled={!!enviando} onClick={whatsapp} data-canal-termo="WHATSAPP"><MessageCircle className="w-4 h-4" aria-hidden /> Enviar por WhatsApp</Button>
        <Button variant="secondary" loading={enviando === "EMAIL"} disabled={!!enviando} onClick={email} data-canal-termo="EMAIL"><Mail className="w-4 h-4" aria-hidden /> Enviar por e-mail</Button>
        <Button variant="secondary" loading={enviando === "LINK"} disabled={!!enviando} onClick={link} data-canal-termo="LINK"><Copy className="w-4 h-4" aria-hidden /> Copiar link</Button>
      </div>
      {temLink && <Button variant="ghost" size="sm" loading={enviando === "link"} disabled={!!enviando} onClick={novoLink} data-novo-link-termo><Link2 className="w-4 h-4" aria-hidden /> Gerar novo link</Button>}
    </div>
  ) : (
    <div className="space-y-3" data-termo-anexar>
      <FormField label="Assinado por" required name="nome">
        <Input value={nome} onChange={(e) => { setNome(e.target.value); erros.limpar("nome"); }} maxLength={120} data-campo-signatario />
      </FormField>
      <FormField label="Termo assinado" required name="arquivo" valor={arquivo?.name}>
        <EscolherArquivo arquivo={arquivo} onChange={(f) => { setArquivo(f); erros.limpar("arquivo"); }} aceita="application/pdf,image/*,.doc,.docx" data-arquivo="termo" />
      </FormField>
      <div className="flex justify-end"><Button variant="success" onClick={anexar} loading={enviando === "anexar"} data-confirmar-anexar>Anexar e entregar</Button></div>
    </div>
  );
  if (errosExternos) return corpo;
  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-3">
        {erros.temErros && <ResumoDeErros />}
        {corpo}
        {onFechar && <div className="flex justify-end pt-2 border-t border-surface-border"><Button variant="secondary" onClick={onFechar}>Fechar</Button></div>}
      </div>
    </ErrosDoFormulario>
  );
}

/* ───────── o modal da entrega (o botão "Marcar como entregue" do cabeçalho) ───────── */

/** Quantas OS abertas a entrega mostra uma a uma (o resto fica na aba OS) */
const MAX_OS_NA_ENTREGA = 5;

/** A entrega com OS ainda aberta: avisa e mostra quais (a entrega segue liberada) */
function AvisoOsAbertas({ os }: { os: EntregaTela["osAbertas"] }) {
  const mostra = os.lista.slice(0, MAX_OS_NA_ENTREGA);
  const resto = os.total - mostra.length;
  return (
    <div className="rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto space-y-1" role="status" data-aviso-os-abertas={os.total}>
      <p className="font-medium">{os.total === 1 ? "1 OS da obra em aberto." : `${os.total} OS da obra em aberto.`}</p>
      <ul className="space-y-0.5">
        {mostra.map((o) => (
          <li key={o.id} data-os-aberta={o.numero}>
            <Link href={`/ordens/${o.id}`} target="_blank" className="font-semibold underline underline-offset-2 tabular-nums">{o.numero}</Link>
            {` · ${LABELS_STATUS_OS[o.status] ?? o.status}${o.dia ? ` · ${dataBR(o.dia)}` : ""}`}
          </li>
        ))}
        {resto > 0 && <li>{mostra.length ? `E mais ${resto}.` : "Sem permissão para ver quais. Fale com o administrador."}</li>}
      </ul>
    </div>
  );
}

const OPCOES_ENTREGA = [
  { id: "ENVIAR", rotulo: "Enviar o termo para assinatura" },
  { id: "ANEXAR", rotulo: "Anexar o termo assinado" },
  { id: "SEM_TERMO", rotulo: "Entregar sem termo" },
] as const;

/**
 * "Marcar como entregue" (o caminho curto): a garantia da obra em meses e três jeitos — enviar o termo para o cliente
 * assinar, anexar o termo assinado ou entregar sem termo (como sempre). Toda entrega é travada pelas pendências abertas.
 */
export function EntregaModal({ projetoId, situacao, onFechar }: { projetoId: string; situacao: Situacao; onFechar: () => void }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [meses, setMeses] = useState("");
  const [opcao, setOpcao] = useState<(typeof OPCOES_ENTREGA)[number]["id"] | null>(null);
  const [temLink, setTemLink] = useState(false);
  // Os aparelhos cadastrados em campo que ainda não são da obra: fora dela, ficam sem a garantia e fora do termo
  const [doCampo, setDoCampo] = useState<string[]>([]);
  const [ligando, setLigando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const erros = useErrosDoFormulario();
  const carregou = useRef(false);
  const [osAbertas, setOsAbertas] = useState<EntregaTela["osAbertas"] | null>(null);
  useEffect(() => {
    if (carregou.current) return;
    carregou.current = true;
    void fetch(`/api/projetos/${projetoId}/entrega`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: EntregaTela | null) => {
      if (!d) return;
      setOsAbertas(d.osAbertas ?? null);
      if (d.projeto.garantiaMeses) setMeses(String(d.projeto.garantiaMeses));
      setTemLink(!!d.termo);
      setDoCampo(d.doCampo.map((e) => e.id));
    }).catch(() => {});
  }, [projetoId]);
  const garantia = () => {
    const n = lerMeses(meses);
    if (n === undefined) { erros.validar({ garantiaMeses: MSG_GARANTIA }); return { ok: false }; }
    return { ok: true, meses: n };
  };
  const feito = () => { onFechar(); router.refresh(); };
  async function ligar() {
    setLigando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/entrega/equipamentos`, { method: "POST", ...json({ vincular: doCampo, linhas: [] }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível ligar. Tente de novo.", "erro"); return; }
      toast(doCampo.length === 1 ? "1 equipamento ligado à obra." : `${doCampo.length} equipamentos ligados à obra.`);
      setDoCampo([]);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setLigando(false); }
  }
  // D-22: entregar pergunta, com a caixa marcada, se as OS futuras não iniciadas saem da agenda (não vale para
  // "Enviar o termo": a obra só fica entregue quando o cliente assina)
  const nFuturas = useContagemFuturas(urlFuturasDaObra(projetoId));
  const [cancelarOs, setCancelarOs] = useState(true);
  const cancelaAoEntregar = !!nFuturas && cancelarOs && opcao !== "ENVIAR";
  const motivoEntrega = "Obra entregue.";
  const feitoEntregue = async () => {
    if (cancelaAoEntregar) { const c = await cancelarFuturasDaObra(projetoId, motivoEntrega); toast(c.texto, c.ok ? "sucesso" : "erro"); }
    feito();
  };

  async function entregar() {
    const g = garantia();
    if (!g.ok || !erros.validar({})) return;
    setSalvando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/entrega/entregar`, { method: "POST", ...json({ garantiaMeses: g.meses }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível entregar. Tente de novo."); return; }
      if (cancelaAoEntregar) {
        const c = await cancelarFuturasDaObra(projetoId, motivoEntrega);
        toast(`Obra entregue. ${c.texto}`, c.ok ? "sucesso" : "erro");
      } else toast("Obra entregue.");
      feito();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setSalvando(false); }
  }

  return (
    <Modal aberto onFechar={onFechar} titulo="Marcar como entregue" tamanho="sm">
      <ErrosDoFormulario valor={erros}>
        <div ref={erros.ref} className="space-y-4" data-modal-entrega={situacao}>
          {!!osAbertas?.total && <AvisoOsAbertas os={osAbertas} />}
          {erros.temErros && <ResumoDeErros />}
          {doCampo.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="status" data-aviso-do-campo={doCampo.length}>
              <p className="min-w-0">{doCampo.length === 1 ? "1 equipamento cadastrado em campo fora da obra: fica sem a garantia." : `${doCampo.length} equipamentos cadastrados em campo fora da obra: ficam sem a garantia.`}</p>
              {pode("equipamentos", "criar") && <Button size="sm" variant="secondary" onClick={ligar} loading={ligando} data-ligar-do-campo>Ligar à obra</Button>}
            </div>
          )}
          <FormField label="Garantia da obra (meses)" name="garantiaMeses">
            <Input inputMode="numeric" value={meses} onChange={(e) => { setMeses(e.target.value.replace(/\D/g, "")); erros.limpar("garantiaMeses"); }} className="max-w-[8rem]" data-campo-garantia-entrega />
          </FormField>
          <div className="grid gap-2" role="radiogroup" aria-label="Como entregar">
            {OPCOES_ENTREGA.map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={opcao === o.id} onClick={() => { setOpcao(o.id); erros.limparTudo(); }} data-opcao-entrega={o.id}
                className={cn("text-left text-sm rounded-lg border px-3 py-2.5 min-h-[44px]", opcao === o.id ? "border-acento bg-acento-claro text-ink font-medium" : "border-surface-border bg-white text-ink hover:bg-surface-alt")}>
                {o.rotulo}
              </button>
            ))}
          </div>
          {opcao && opcao !== "ENVIAR" && (
            <CaixaOsFuturas id="entregar-obra" n={nFuturas} marcado={cancelarOs} onChange={setCancelarOs} texto={textoCancelarFuturas} detalhe="Saem da Agenda, do app e do portal." />
          )}
          {opcao === "ENVIAR" && <TermoAcoes projetoId={projetoId} modo="enviar" temLink={temLink} garantia={garantia} errosExternos={erros} onFeito={feito} />}
          {opcao === "ANEXAR" && <TermoAcoes projetoId={projetoId} modo="anexar" garantia={garantia} errosExternos={erros} onFeito={() => void feitoEntregue()} />}
          <div className="flex justify-end gap-2 pt-2 border-t border-surface-border">
            <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
            {opcao === "SEM_TERMO" && <Button onClick={entregar} loading={salvando} data-confirmar-entrega>Entregar</Button>}
          </div>
        </div>
      </ErrosDoFormulario>
    </Modal>
  );
}
