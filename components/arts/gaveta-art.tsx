"use client";

import { aVista } from "@/components/ui/a-vista";
import { prepararArquivoArt } from "@/lib/arts/arquivo-cliente";
import { useCallback, useEffect, useState } from "react";
import { FileText, Loader2, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { FormArt, type OpcaoSimples, type RtOpcao } from "@/components/arts/form-art";
import { ROTULO_SITUACAO_ART, ROTULO_TIPO_ART, textoDias, type SituacaoArt, type TipoArt } from "@/lib/arts/art";
import type { ArtAtualDoContrato, ArtDetalhe, ItemArtTela, OpcoesDoItem } from "@/lib/arts/art-server";
import { Dica } from "@/components/ui/dica";
import { acaoNaArt, AvisoArtSemUso } from "@/components/arts/aviso-sem-uso";
import { nomeDoItem, ROTULO_SEM_USO } from "@/lib/arts/sem-uso";
import { registroCompletoRt } from "@/lib/rt/registro";
import { plural } from "@/lib/texto/plural";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { FUSO_OPERACAO } from "@/lib/fuso";

export const TOM_SITUACAO_ART: Record<SituacaoArt, TomStatus> = { VIGENTE: "ok", VENCENDO: "atencao", VENCIDA: "atrasado", ENCERRADA: "previsto", SEM_TERMINO: "previsto" };
export const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const ROTULO_ETAPA: Record<string, string> = {
  AVISO: "Aviso ao RT", LEMBRETE: "Lembrete ao RT", ESCRITORIO_CONTRATO: "Aviso ao escritório (contrato)", LINK: "Link de renovação",
  RENOVADA: "Renovada pelo link", RENOVADA_ESCRITORIO: "Aviso ao escritório (ART nova)",
};

type RascunhoItem = { id?: string; clienteId: string; contratoId: string; unidadeId: string; contratante: string; inicio: string; termino: string; arquivoNome?: string | null };
const ITEM_VAZIO: RascunhoItem = { clienteId: "", contratoId: "", unidadeId: "", contratante: "", inicio: "", termino: "" };

const DICA_PDF_DO_ITEM = "Vai no fim do PMOC e no portal deste cliente. Com mais de um cliente na ART, o arquivo geral não vai: ele traz os contratos dos outros.";

/**
 * Anotações 01/12 (D): a ART aberta numa gaveta — os dados e o arquivo, os itens (locais/contratos; na múltipla, com
 * cliente, vigência e PDF próprios), o "Enviar pelo WhatsApp" de cada vencimento, onde é usada e o histórico.
 */
/** O cliente inativo não é oferecido, mas o do item que se edita continua na lista */
function comOAtual(clientes: OpcaoSimples[], id: string, itens: ItemArtTela[]): OpcaoSimples[] {
  const atual = id && !clientes.some((c) => c.id === id) ? itens.find((i) => i.clienteId === id) : null;
  return atual ? [{ id, nome: atual.clienteNome }, ...clientes] : clientes;
}

export function GavetaArt({ artId, onFechar, onAlterada, clientes, rts, podeEditar, podeExcluir, clienteFixo }: {
  artId: string | null; onFechar: () => void; onAlterada: () => void; clientes: OpcaoSimples[]; rts: RtOpcao[]; podeEditar: boolean; podeExcluir: boolean;
  /** Aberta de dentro do contrato, do PMOC ou do orçamento: o cliente não se troca (a edição não mostra o campo) */
  clienteFixo?: boolean;
}) {
  const [art, setArt] = useState<ArtDetalhe | null>(null);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState(false);
  const [item, setItem] = useState<RascunhoItem | null>(null);
  const [arquivoItem, setArquivoItem] = useState<File | null>(null);
  const [errosItem, setErrosItem] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  /** Os contratos e locais do cliente escolhido no item (o da ART já vem com ela) */
  const [doCliente, setDoCliente] = useState<(OpcoesDoItem & { clienteId: string }) | null>(null);

  const carregar = useCallback(async () => {
    if (!artId) return;
    setErro("");
    const r = await fetch(`/api/arts/${artId}`).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { setErro(d?.erro ?? "Não foi possível abrir a ART. Tente de novo."); return; }
    setArt(d);
  }, [artId]);
  useEffect(() => { setArt(null); setEditando(false); setItem(null); if (artId) void carregar(); }, [artId, carregar]);

  const recarregar = async () => { await carregar(); onAlterada(); };
  const multipla = art?.tipo === "MULTIPLA";

  const clienteDoItem = item?.clienteId ?? "";
  useEffect(() => {
    if (!multipla || !clienteDoItem || clienteDoItem === art?.clienteId) return;
    let vale = true;
    void (async () => {
      const r = await fetch(`/api/arts?${new URLSearchParams({ opcoes: "1", clienteId: clienteDoItem })}`).catch(() => null);
      const d = r?.ok ? await r.json().catch(() => null) : null;
      if (!vale) return;
      if (!d) { setErrosItem({ geral: "Não foi possível carregar os contratos e locais. Tente de novo." }); return; }
      setDoCliente({ ...d, clienteId: clienteDoItem });
    })();
    return () => { vale = false; };
  }, [multipla, clienteDoItem, art?.clienteId]);
  const opcoes: OpcoesDoItem | null = !art ? null : !multipla || clienteDoItem === art.clienteId ? art.opcoes : doCliente?.clienteId === clienteDoItem ? doCliente : null;

  async function whatsapp(itemId: string | null) {
    const janela = window.open("about:blank", "_blank");
    const r = await fetch(`/api/arts/${artId}/whatsapp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) { janela?.close(); toast(d?.erro ?? "Não foi possível montar a mensagem. Tente de novo.", "erro"); return; }
    if (janela) janela.location.href = d.url; else window.location.href = d.url;
    if (!d.temTelefone) toast("O RT não tem WhatsApp cadastrado: escolha o contato na conversa.", "info");
    await carregar();
  }

  async function salvarItem(moverDe?: string) {
    if (!item) return;
    if (multipla && !item.clienteId) { setErrosItem({ clienteId: "Escolha o cliente." }); return; }
    setOcupado(true); setErrosItem({});
    const anexo = await prepararArquivoArt(arquivoItem);
    if (anexo.erro !== undefined) { setOcupado(false); setErrosItem({ geral: anexo.erro, arquivo: anexo.erro }); return; }
    const f = new FormData();
    for (const k of ["clienteId", "contratoId", "unidadeId", "contratante", "inicio", "termino"] as const) f.set(k, item[k]);
    if (anexo.arquivo) f.set("arquivo", anexo.arquivo);
    if (moverDe) f.set("moverDe", moverDe);
    const r = await fetch(item.id ? `/api/arts/${artId}/itens/${item.id}` : `/api/arts/${artId}/itens`, { method: item.id ? "PUT" : "POST", body: f }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado(false);
    if (r?.status === 409 && d?.artAtual) { await perguntarMover(d.artAtual); return; }
    if (!r?.ok) { setErrosItem({ geral: d?.erro ?? "Não foi possível salvar. Tente de novo.", ...(d?.campos ?? {}) }); return; }
    setItem(null); setArquivoItem(null);
    toast(moverDe ? `Contrato movido para a ART ${art!.numero}.` : item.id ? "Item salvo." : "Item incluído.");
    await recarregar();
  }

  /** O contrato tem uma ART por vez: estando em outra, quem edita escolhe. Mantendo, o que foi preenchido continua na tela */
  async function perguntarMover(atual: ArtAtualDoContrato) {
    const mover = await confirmar({
      titulo: "Contrato já ligado a outra ART",
      mensagem: `O contrato ${atual.contratoNumero} está na ART ${atual.numero}. Mover para a ART ${art!.numero}?`,
      confirmarTexto: "Mover", cancelarTexto: "Manter",
    });
    if (mover) await salvarItem(atual.id);
  }

  async function tirarItem(i: ItemArtTela) {
    if (!(await confirmar({ titulo: "Tirar este item da ART?", mensagem: "Ele fica no histórico como encerrado. O contrato deixa de apontar para esta ART.", confirmarTexto: "Tirar", perigo: true }))) return;
    const r = await fetch(`/api/arts/${artId}/itens/${i.id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível tirar. Tente de novo.", "erro"); return; }
    await recarregar();
  }

  async function reabrirItem(i: ItemArtTela) {
    if (await acaoNaArt("reabrir", { artId: art!.id, itemId: i.id, numero: art!.numero, item: nomeDoItem(i) })) await recarregar();
  }

  async function encerrar() {
    if (await acaoNaArt("encerrar", { artId: art!.id, itemId: null, numero: art!.numero, item: null })) await recarregar();
  }

  async function reabrir() {
    if (await acaoNaArt("reabrir", { artId: art!.id, itemId: null, numero: art!.numero, item: null })) await recarregar();
  }

  async function excluir() {
    if (!(await confirmar({ titulo: `Excluir a ART ${art!.numero}?`, mensagem: "A ART sai da lista e esta ação não pode ser desfeita. Só a ART sem uso pode ser excluída.", confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/arts/${artId}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast("ART excluída.");
    onAlterada(); onFechar();
  }

  const abertos = art?.itens.filter((i) => !i.encerrado) ?? [];
  const encerrados = art?.itens.filter((i) => i.encerrado) ?? [];

  return (
    <Drawer aberto={!!artId} onFechar={onFechar} titulo={art ? `ART ${art.numero}` : "ART"} largura="w-full sm:w-[640px]">
      <div className="space-y-5" data-gaveta-art>
        {erro && (art ? <p ref={aVista} role="alert" className="text-sm text-atrasado">{erro}</p> : <ErroAoCarregar oque="a ART" motivo={erro} onTentar={() => void carregar()} />)}
        {!art && !erro && <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p>}
        {art && editando && (
          <FormArt clientes={clientes} rts={rts} clienteFixo={clienteFixo}
            inicial={{ id: art.id, clienteId: art.clienteId, numero: art.numero, tipo: art.tipo as TipoArt, responsavelTecnicoId: art.responsavelTecnicoId ?? "", registroRt: art.registroRt ?? "",
              inicio: art.inicio ?? "", termino: art.termino ?? "", valor: art.valor != null ? String(art.valor).replace(".", ",") : "", observacao: art.observacao ?? "", arquivoNome: art.arquivoNome }}
            onSalvo={async () => { setEditando(false); toast("ART salva."); await recarregar(); }} onCancelar={() => setEditando(false)} />
        )}
        {art && !editando && (
          <>
            <AvisoArtSemUso key={`${art.id}:${art.encerrada}:${encerrados.length}`} avisos={art.avisosSemUso ?? []} podeEditar={podeEditar} aoMudar={() => void recarregar()} />
            <section className="space-y-2" data-dados-art>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tom={art.semUso ? "previsto" : TOM_SITUACAO_ART[art.situacao]} data-situacao-art={art.semUso ? "SEM_USO" : art.situacao}>{art.semUso ? ROTULO_SEM_USO : ROTULO_SITUACAO_ART[art.situacao]}</StatusPill>
                <span className="text-xs text-ink-muted">{ROTULO_TIPO_ART[art.tipo as TipoArt]} · {art.clientesResumo}</span>
                {podeEditar && !art.encerrada && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setEditando(true)} data-editar-art><Pencil className="h-3.5 w-3.5" /> Editar</Button>}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <dt className="text-ink-muted">Responsável técnico</dt><dd data-art-rt>{[art.rtNome ?? "O do contrato ou o da empresa", registroCompletoRt({ crea: art.registroRt, registroUf: art.rtRegistroUf, rnp: art.rtRnp })].filter(Boolean).join(" · ")}</dd>
                <dt className="text-ink-muted">Vigência</dt><dd>{dataBr(art.inicio)} a {dataBr(art.termino)}{!multipla && !art.semUso && (art.situacao === "VENCENDO" || art.situacao === "VENCIDA") ? ` (${textoDias(art.dias)})` : ""}</dd>
                {art.valor != null && (<><dt className="text-ink-muted">Valor</dt><dd>{art.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd></>)}
                <dt className="text-ink-muted">Arquivo</dt>
                <dd>{art.arquivoNome
                  ? <a href={`/api/arts/${art.id}/arquivo?inline=1`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-acento underline" data-arquivo-art><FileText className="h-3.5 w-3.5" />{art.arquivoNome}</a>
                  : "Sem arquivo"}</dd>
                {art.substituidaPor && (<><dt className="text-ink-muted">Renovada por</dt><dd>ART {art.substituidaPor.numero}</dd></>)}
                {art.observacao && (<><dt className="text-ink-muted">Observação</dt><dd>{art.observacao}</dd></>)}
              </dl>
              {podeEditar && !art.encerrada && !multipla && (
                <Button size="sm" variant="outline" onClick={() => whatsapp(null)} data-whatsapp-art><MessageCircle className="h-3.5 w-3.5" /> Enviar pelo WhatsApp</Button>
              )}
            </section>

            <section className="space-y-2" data-itens-art>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">{multipla ? "Itens da ART múltipla" : "Locais e contratos cobertos"}</h3>
                {podeEditar && !art.encerrada && !item && (
                  <Button size="sm" variant="secondary" className="ml-auto" onClick={() => { setErrosItem({}); setItem({ ...ITEM_VAZIO }); }} data-incluir-item-art><Plus className="h-3.5 w-3.5" /> Incluir</Button>
                )}
              </div>
              {!abertos.length && !item && <PrimeiraVez compacto frase="Nenhum local ou contrato ligado." />}
              <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
                {abertos.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm" data-item-art={i.id}>
                    <span className="min-w-0 flex-1">
                      {multipla && <span className="block font-medium" data-cliente-item>{i.clienteNome}</span>}
                      <span className={multipla ? "block" : "font-medium"}>{[i.contratoNumero ? `Contrato ${i.contratoNumero}` : null, i.unidadeNome, i.contratante].filter(Boolean).join(" · ")}</span>
                      {multipla && <span className="block text-xs text-ink-muted">{dataBr(i.inicio ?? art.inicio)} a {dataBr(i.termino ?? art.termino)}{i.semUso ? "" : ` · ${textoDias(i.dias)}`}{i.arquivoNome ? "" : " · sem PDF"}</span>}
                    </span>
                    {multipla && <StatusPill tom={i.semUso ? "previsto" : TOM_SITUACAO_ART[i.situacao]} tamanho="sm">{i.semUso ? ROTULO_SEM_USO : ROTULO_SITUACAO_ART[i.situacao]}</StatusPill>}
                    {multipla && i.arquivoNome && <a href={`/api/arts/${art.id}/arquivo?item=${i.id}&inline=1`} target="_blank" rel="noreferrer" aria-label={`PDF do item: ${i.arquivoNome}`} className="text-acento"><FileText className="h-4 w-4" /></a>}
                    {podeEditar && multipla && <button type="button" onClick={() => whatsapp(i.id)} aria-label="Enviar a renovação deste item pelo WhatsApp" className="rounded p-1 text-ink-muted hover:text-ink" data-whatsapp-item={i.id}><MessageCircle className="h-4 w-4" /></button>}
                    {podeEditar && <button type="button" onClick={() => { setErrosItem({}); setItem({ id: i.id, clienteId: i.clienteId, contratoId: i.contratoId ?? "", unidadeId: i.unidadeId ?? "", contratante: i.contratante ?? "", inicio: i.inicio ?? "", termino: i.termino ?? "", arquivoNome: i.arquivoNome }); }}
                      aria-label="Editar item" className="rounded p-1 text-ink-muted hover:text-ink"><Pencil className="h-4 w-4" /></button>}
                    {podeEditar && <button type="button" onClick={() => tirarItem(i)} aria-label="Tirar item" className="rounded p-1 text-ink-muted hover:text-atrasado-texto" data-tirar-item={i.id}><Trash2 className="h-4 w-4" /></button>}
                  </li>
                ))}
              </ul>
              {item && (
                <div className="space-y-2 rounded-lg border border-surface-border bg-surface-alt/50 p-3" data-form-item-art>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {multipla && (
                      <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Cliente
                        <Select value={item.clienteId} onChange={(e) => setItem({ ...item, clienteId: e.target.value, contratoId: "", unidadeId: "" })} placeholder="Escolha o cliente" data-campo-cliente-item>
                          {comOAtual(art.opcoes.clientes, item.clienteId, art.itens).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </Select>
                      </label>
                    )}
                    <label className="flex flex-col gap-1 text-sm font-medium">Contrato
                      <Select value={item.contratoId} disabled={!opcoes} onChange={(e) => setItem({ ...item, contratoId: e.target.value })} placeholder="Nenhum" data-campo-contrato-item>
                        {(opcoes?.contratos ?? []).map((c) => <option key={c.id} value={c.id}>{c.numero}</option>)}
                      </Select>
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-medium">Local
                      <Select value={item.unidadeId} disabled={!opcoes} onChange={(e) => setItem({ ...item, unidadeId: e.target.value })} placeholder="Nenhum" data-campo-local-item>
                        {(opcoes?.unidades ?? []).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                      </Select>
                    </label>
                    {multipla && (
                      <>
                        <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">Contratante
                          <Input value={item.contratante} onChange={(e) => setItem({ ...item, contratante: e.target.value })} maxLength={150} placeholder="Vazio = o cliente do item" data-campo-contratante-item />
                        </label>
                        <label className="flex flex-col gap-1 text-sm font-medium">Início
                          <InputData value={item.inicio} onChange={(x) => setItem({ ...item, inicio: x })} aria-label="Início do item" />
                        </label>
                        <label className="flex flex-col gap-1 text-sm font-medium">Término
                          <InputData value={item.termino} onChange={(x) => setItem({ ...item, termino: x })} aria-label="Término do item" />
                        </label>
                        <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
                          <span className="flex items-center gap-1">{item.arquivoNome ? `PDF do item (atual: ${item.arquivoNome})` : "PDF do item"}<Dica texto={DICA_PDF_DO_ITEM} rotulo="PDF do item" /></span>
                          <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setArquivoItem(e.target.files?.[0] ?? null)} className="text-sm" data-campo-arquivo-item />
                        </label>
                      </>
                    )}
                  </div>
                  {Object.entries(errosItem).length > 0 && <p role="alert" className="text-xs text-atrasado-texto" data-erro-item-art>{errosItem.geral ?? Object.values(errosItem)[0]}</p>}
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => { setItem(null); setArquivoItem(null); }} disabled={ocupado}>Cancelar</Button>
                    <Button size="sm" onClick={() => salvarItem()} loading={ocupado} data-salvar-item-art>{item.id ? "Salvar" : "Incluir"}</Button>
                  </div>
                </div>
              )}
              {encerrados.length > 0 && (
                <details className="text-xs text-ink-muted" data-itens-encerrados>
                  <summary className="cursor-pointer">{plural(encerrados.length, "item encerrado ou renovado", "itens encerrados ou renovados")}</summary>
                  <ul className="mt-1 space-y-1">
                    {encerrados.map((i) => (
                      <li key={i.id} className="flex flex-wrap items-center gap-2" data-item-encerrado={i.id}>
                        <span className="min-w-0 flex-1">{nomeDoItem(i)}{i.substituidoPorArtId ? " (renovado)" : ""}</span>
                        {podeEditar && !art.encerrada && !i.substituidoPorArtId && <Button size="sm" variant="ghost" onClick={() => void reabrirItem(i)} data-reabrir-item={i.id}>Reabrir</Button>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            {(art.pmocs.length > 0 || art.orcamentos.length > 0 || art.anteriores.length > 0) && (
              <section className="space-y-1 text-sm" data-uso-art>
                <h3 className="text-sm font-semibold text-ink">Onde é usada</h3>
                {art.pmocs.map((p) => <LinkSePode key={p.id} href={`/pmoc/${p.id}`} className="block text-acento underline">PMOC {p.nome}</LinkSePode>)}
                {art.orcamentos.map((o) => <LinkSePode key={o.id} href={`/orcamentos/${o.id}`} className="block text-acento underline">Orçamento {o.numero}</LinkSePode>)}
                {art.anteriores.map((a) => <p key={a.id} className="text-ink-muted">Renova a ART {a.numero} (término {dataBr(a.termino)})</p>)}
              </section>
            )}

            <section className="space-y-1" data-envios-art>
              <h3 className="text-sm font-semibold text-ink">Histórico de envios</h3>
              {!art.envios.length && <PrimeiraVez compacto frase="Nenhum envio feito." />}
              <ul className="space-y-1 text-xs">
                {art.envios.map((e) => (
                  <li key={e.id} data-envio-art={e.etapa} className={e.ok ? "text-ink" : "text-atrasado-texto"}>
                    {new Date(e.criadoEm).toLocaleString("pt-BR", { timeZone: FUSO_OPERACAO, dateStyle: "short", timeStyle: "short" })} · {ROTULO_ETAPA[e.etapa] ?? e.etapa} · {e.canal === "WHATSAPP" ? "WhatsApp" : e.canal === "LINK" ? "pelo link" : "e-mail"}
                    {e.para ? ` · ${e.para}` : ""}{e.cc ? ` (cc ${e.cc})` : ""}{!e.ok && e.erro ? ` — ${e.erro}` : ""}
                  </li>
                ))}
              </ul>
            </section>

            {(podeEditar || podeExcluir) && !art.substituidaPor && (
              <div className="flex justify-end gap-2 border-t border-surface-border pt-3">
                {podeExcluir && <Button size="sm" variant="ghost" onClick={excluir} data-excluir-art>Excluir</Button>}
                {podeEditar && !art.encerrada && <Button size="sm" variant="secondary" onClick={encerrar} data-encerrar-art>Encerrar ART</Button>}
                {podeEditar && art.encerrada && <Button size="sm" variant="secondary" onClick={reabrir} data-reabrir-art>Reabrir ART</Button>}
              </div>
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}
