"use client";

/**
 * "Cancelar nota fiscal" da central de notas (lib/nfse/cancelamento*), como no Conta Azul: motivo obrigatório, a regra
 * da prefeitura (prazo, cidade, substituição), a pergunta "só a nota" ou "a nota e a venda", com o que sai e o que
 * continua, e a confirmação antes de enviar. Venda paga, conciliada ou com boleto não entra na escolha, com o motivo. Fora do prazo, ou na cidade sem cancelamento pelo emissor, explica e aponta a
 * prefeitura; feito lá, registra aqui. Pedido em andamento: mostra a situação e consulta de novo.
 *
 * Abre por evento (abrirCancelamentoNfse) para a lista e a gaveta usarem a mesma janela sem passar props.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/ui/form-field";
import { toast } from "@/components/ui/avisos";
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import {
  MOTIVO_MAX, MOTIVO_MIN, MSG_CANCELAR, ROTULO_CANCELAMENTO, rotuloMotivo, textoMotivo,
  type EfeitoCancelamento, type StatusCancelamento,
} from "@/lib/nfse/cancelamento";
import type { ContextoCancelamento } from "@/lib/nfse/cancelamento-server";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

const EVENTO = "frivo:cancelar-nfse";
export const abrirCancelamentoNfse = (id: string) => window.dispatchEvent(new CustomEvent(EVENTO, { detail: id }));

type Modo = "cancelar" | "substituir" | "prefeitura";
const CAIXA_ERRO = "bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2";
const CAIXA_AVISO = "bg-atencao-claro text-atencao-texto text-sm rounded-lg px-3 py-2";

async function postar(id: string, corpo: Record<string, unknown>) {
  try {
    const r = await fetch(`/api/fiscal/notas/${id}/cancelamento`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true as const, d } : { ok: false as const, erro: (d?.erro as string) ?? "Não foi possível enviar. Tente de novo." };
  } catch { return { ok: false as const, erro: "Sem conexão. Tente de novo." }; }
}

export function CancelarNfse({ onMudou }: { onMudou?: () => void }) {
  const router = useRouter();
  const [id, setId] = useState<string | null>(null);
  const [ctx, setCtx] = useState<ContextoCancelamento | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [modo, setModo] = useState<Modo>("cancelar");
  const [codigo, setCodigo] = useState("");
  const [motivo, setMotivo] = useState("");
  const [protocolo, setProtocolo] = useState("");
  const [efeitos, setEfeitos] = useState<EfeitoCancelamento[]>([]);
  const [comVenda, setComVenda] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async (nota: string) => {
    setCtx(null); setErroCarga("");
    try {
      const r = await fetch(`/api/fiscal/notas/${nota}/cancelamento`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErroCarga(d?.erro ?? "Não foi possível abrir o cancelamento. Tente de novo."); return; }
      setCtx(d);
      setModo(d.situacao?.via === "PREFEITURA" ? "prefeitura" : "cancelar");
    } catch { setErroCarga("Sem conexão. Tente de novo."); }
  }, []);

  useEffect(() => {
    const abrir = (e: Event) => {
      const nota = (e as CustomEvent<string>).detail;
      setId(nota); setCodigo(""); setMotivo(""); setProtocolo(""); setEfeitos([]); setComVenda(false); setConfirmando(false); setErro("");
      void carregar(nota);
    };
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, [carregar]);

  const fechar = () => { setId(null); setCtx(null); };
  const mudou = () => { onMudou?.(); router.refresh(); };

  const tamanho = textoMotivo(motivo).length;
  const valido = !!codigo && tamanho >= MOTIVO_MIN && tamanho <= MOTIVO_MAX;
  const s = ctx?.situacao;
  const c = ctx?.nota.cancelamento;
  const emAndamento = c?.status === "PENDENTE" || c?.status === "EM_ANALISE";

  function marcar(e: EfeitoCancelamento, sim: boolean) {
    setEfeitos((atual) => (sim ? [...new Set([...atual, e])] : atual.filter((x) => x !== e)));
  }

  const levaVenda = comVenda && modo !== "substituir" && !!ctx?.venda && !ctx.venda.bloqueio;

  async function enviar() {
    if (!id || !ctx) return;
    setEnviando(true); setErro("");
    const acao = modo === "prefeitura" ? "prefeitura" : modo === "substituir" ? "substituir" : "cancelar";
    const r = await postar(id, { acao, codigo, motivo, efeitos: modo === "substituir" || levaVenda ? [] : efeitos, ...(levaVenda ? { venda: true } : {}), protocolo });
    setEnviando(false);
    if (!r.ok) { setErro(r.erro); setConfirmando(false); return; }
    const st = r.d?.status as string | null;
    mudou();
    if (st === "REJEITADO") { setErro(`${MSG_CANCELAR.recusado} ${r.d?.resposta ?? ""}`.trim()); setConfirmando(false); void carregar(id); return; }
    const venda = r.d?.venda as { status: string | null; mensagem: string | null } | undefined;
    if (st === "CONCLUIDO" && venda) {
      if (venda.status === "MANTIDA") toast(venda.mensagem ?? MSG_CANCELAR.vendaMantida, "erro"); else toast(MSG_CANCELAR.notaEVendaCanceladas);
      fechar(); return;
    }
    if (st === "SUBSTITUINDO" && r.d?.href) { toast(MSG_CANCELAR.substituindo); fechar(); router.push(r.d.href); return; }
    toast(st === "CONCLUIDO" ? (modo === "prefeitura" ? MSG_CANCELAR.registrado : MSG_CANCELAR.cancelada) : st === "EM_ANALISE" ? MSG_CANCELAR.emAnalise : MSG_CANCELAR.pedido);
    fechar();
  }

  async function acaoSimples(acao: "consultar" | "desistir") {
    if (!id) return;
    setEnviando(true); setErro("");
    const r = await postar(id, { acao });
    setEnviando(false);
    if (!r.ok) { setErro(r.erro); return; }
    mudou();
    if (acao === "desistir") { toast(MSG_CANCELAR.desistiu); fechar(); return; }
    const st = r.d?.status as string | null;
    if (st === "CONCLUIDO") { toast(MSG_CANCELAR.cancelada); fechar(); return; }
    void carregar(id);
  }

  const n = ctx?.nota;
  const venda = ctx?.venda ?? null;
  const titulo = n ? `${MSG_CANCELAR.titulo}${n.numero ? ` · NFS-e ${n.numero}` : ""}` : MSG_CANCELAR.titulo;
  // A conta a receber só sai com a venda; na escolha "só a nota" fica o efeito da fatura
  const efeitosDaNota = ctx?.efeitos.filter((e) => e.id !== "CONTA_RECEBER" && (e.disponivel || !ctx.venda)) ?? [];
  const efeitosMarcados = efeitosDaNota.filter((e) => efeitos.includes(e.id));

  return (
    <Modal aberto={!!id} onFechar={fechar} titulo={titulo} tamanho="md">
      {erroCarga ? <ErroAoCarregar compacto oque="o cancelamento" motivo={erroCarga} onTentar={() => { if (id) void carregar(id); }} data-cancelar-erro-carga />
        : !ctx || !n || !s ? <div className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</div>
        : (
          <div className="space-y-4 text-sm" data-cancelar-nfse={n.id} data-via={s.via}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-ink"><span className="font-semibold">{n.tomadorNome}</span> · {formatarMoeda(n.valor)}{n.autorizadaEm ? ` · ${formatarData(n.autorizadaEm)}` : ""}</p>
              {n.ambiente === "HOMOLOGACAO" && <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1">Homologação</span>}
            </div>

            {emAndamento && (
              <div className="space-y-2" data-cancelamento-andamento={c!.status}>
                <p className="flex items-center gap-2 text-ink"><Loader2 className="w-4 h-4 animate-spin" />{ROTULO_CANCELAMENTO[c!.status as StatusCancelamento]}{c!.pedidoEm ? `${c!.status === "EM_ANALISE" ? ", pedido" : ""} em ${formatarDataHora(c!.pedidoEm)}` : ""}.</p>
                {c!.status === "EM_ANALISE" && <p className="text-ink-muted">{MSG_CANCELAR.emAnalise}</p>}
                <p className="text-ink-muted">{rotuloMotivo(c!.codigo)}: {c!.motivo}</p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={fechar}>Fechar</Button>
                  <Button variant="secondary" onClick={() => acaoSimples("consultar")} loading={enviando} data-acao="consultar-cancelamento">Consultar agora</Button>
                </div>
              </div>
            )}

            {c?.status === "SUBSTITUINDO" && (
              <div className="space-y-2" data-cancelamento-andamento="SUBSTITUINDO">
                <p className="text-ink">{MSG_CANCELAR.substituindo}</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" onClick={() => acaoSimples("desistir")} loading={enviando} data-acao="desistir-substituicao">{MSG_CANCELAR.desistir}</Button>
                </div>
              </div>
            )}

            {!emAndamento && c?.status !== "SUBSTITUINDO" && !s.pode && <div role="alert" className={CAIXA_AVISO} data-cancelar-bloqueado>{s.motivo}</div>}

            {s.pode && !confirmando && (
              <>
                <div className="rounded-lg border border-surface-border px-3 py-2 space-y-1" data-regra-prefeitura>
                  <p className="text-xs text-ink-muted">{MSG_CANCELAR.regra}{s.cidade ? ` · ${s.cidade}` : ""}</p>
                  <p className="text-ink" data-prazo>{s.regra}{s.prazoAte ? ` Prazo: ${formatarDataHora(s.prazoAte)}.` : ""}</p>
                </div>
                {c?.status === "REJEITADO" && c.resposta && <div role="alert" className={CAIXA_ERRO} data-cancelamento-recusado>{MSG_CANCELAR.historicoRecusado}: {c.resposta}</div>}
                {s.via === "PREFEITURA" && <div role="alert" className={CAIXA_AVISO} data-pela-prefeitura>{s.motivo}</div>}

                {s.via === "EMISSOR" && s.substituir && (
                  <div className="flex flex-col gap-2 sm:flex-row" role="radiogroup" data-modo>
                    {(["cancelar", "substituir"] as const).map((m) => (
                      <label key={m} className="flex items-center gap-2 rounded-lg border border-surface-border px-3 py-2 cursor-pointer flex-1">
                        <input type="radio" name="modo-cancelamento" checked={modo === m} onChange={() => setModo(m)} data-modo-opcao={m} />
                        {m === "cancelar" ? MSG_CANCELAR.cancelar : MSG_CANCELAR.substituir}
                      </label>
                    ))}
                  </div>
                )}
                {modo === "substituir" && <p className="text-ink-muted" data-texto-substituir>{MSG_CANCELAR.textoSubstituir}</p>}
                {modo === "substituir" && venda && <p className="text-xs text-ink-muted" data-mudar-valor>{MSG_CANCELAR.mudarValor}</p>}

                <FormField label={MSG_CANCELAR.motivo} required>
                  <Select value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Selecione" data-campo="codigo-cancelamento">
                    {ctx.motivos.map((m) => <option key={m.codigo} value={m.codigo}>{m.rotulo}</option>)}
                  </Select>
                </FormField>
                <FormField label={MSG_CANCELAR.descricao} required>
                  <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={MOTIVO_MAX} rows={3} placeholder="Ex.: nota emitida com o valor errado" data-campo="motivo-cancelamento" />
                </FormField>
                <p className={`text-xs ${tamanho && tamanho < MOTIVO_MIN ? "text-atencao-texto" : "text-ink-muted"}`} data-contador>{tamanho} caracteres (de {MOTIVO_MIN} a {MOTIVO_MAX})</p>

                {modo === "prefeitura" && (
                  <FormField label={MSG_CANCELAR.protocoloPrefeitura}>
                    <Input value={protocolo} onChange={(e) => setProtocolo(e.target.value)} maxLength={60} data-campo="protocolo-prefeitura" />
                  </FormField>
                )}

                {modo !== "substituir" && (
                  <fieldset className="space-y-2" data-escolha-venda>
                    <legend className="text-sm font-medium text-ink mb-1">{MSG_CANCELAR.oQueCancelar}</legend>
                    <label className="flex items-start gap-2 text-ink cursor-pointer">
                      <input type="radio" name="o-que-cancelar" className="mt-0.5" checked={!levaVenda} onChange={() => setComVenda(false)} data-opcao="nota" />{MSG_CANCELAR.soNota}
                    </label>
                    {!levaVenda && (
                      <div className="ml-6 space-y-2" data-efeitos>
                        {efeitosDaNota.map((e) => (
                          <label key={e.id} className={`flex items-start gap-2 ${e.disponivel ? "cursor-pointer" : "text-ink-subtle"}`}>
                            <input type="checkbox" className="mt-0.5" disabled={!e.disponivel} checked={efeitos.includes(e.id)} onChange={(ev) => marcar(e.id, ev.target.checked)} data-efeito={e.id} />
                            <span>{e.rotulo}<span className="block text-xs text-ink-muted">{e.disponivel ? e.texto : e.motivo}</span></span>
                          </label>
                        ))}
                        {!efeitos.length && <p className="text-xs text-ink-muted" data-sem-efeitos>{MSG_CANCELAR.semEfeitos}</p>}
                        {venda && <p className="text-xs text-ink-muted" data-mudar-valor>{MSG_CANCELAR.mudarValor}</p>}
                      </div>
                    )}
                    {venda && (
                      <label className={`flex items-start gap-2 ${venda.bloqueio ? "text-ink-subtle" : "text-ink cursor-pointer"}`}>
                        <input type="radio" name="o-que-cancelar" className="mt-0.5" checked={levaVenda} disabled={!!venda.bloqueio} onChange={() => setComVenda(true)} data-opcao="venda" />
                        <span>{MSG_CANCELAR.notaEVenda}{venda.bloqueio && <span className="block text-xs text-atencao-texto" data-venda-bloqueada>{venda.bloqueio}</span>}</span>
                      </label>
                    )}
                    {levaVenda && <OQueSai venda={venda!} />}
                  </fieldset>
                )}

                {ctx.producaoFechada && <div role="alert" className={CAIXA_AVISO} data-producao-fechada>O cancelamento em Produção ainda não está liberado.</div>}
                {erro && <div role="alert" className={CAIXA_ERRO} data-erro-cancelamento>{erro}</div>}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" onClick={fechar}>Voltar</Button>
                  <Button variant={modo === "substituir" ? "primary" : "danger"} disabled={!valido || (ctx.producaoFechada && modo !== "prefeitura")}
                    onClick={() => { setErro(""); setConfirmando(true); }} data-acao="seguir-cancelamento">
                    {modo === "prefeitura" ? MSG_CANCELAR.registrar : modo === "substituir" ? MSG_CANCELAR.substituir : MSG_CANCELAR.pedir}
                  </Button>
                </div>
              </>
            )}

            {s.pode && confirmando && (
              <div className="space-y-3" data-confirmar-cancelamento>
                <p className="font-semibold text-ink">{MSG_CANCELAR.confirmarTitulo}</p>
                <ul className="space-y-1 text-ink">
                  <li>{modo === "prefeitura" ? "Registrar que a nota foi cancelada no portal da prefeitura." : modo === "substituir" ? "Emitir uma nota nova que substitui esta." : "Pedir à prefeitura o cancelamento desta nota."}</li>
                  <li className="text-ink-muted">{rotuloMotivo(codigo)}: {textoMotivo(motivo)}</li>
                  {modo !== "substituir" && !levaVenda && (efeitosMarcados.length
                    ? efeitosMarcados.map((e) => <li key={e.id} data-confirma-efeito={e.id}>{e.rotulo}.</li>)
                    : <li className="text-ink-muted">{MSG_CANCELAR.semEfeitos}</li>)}
                </ul>
                {levaVenda && <OQueSai venda={venda!} confirma />}
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button variant="outline" onClick={() => setConfirmando(false)} disabled={enviando}>Voltar</Button>
                  <Button variant={modo === "substituir" ? "primary" : "danger"} onClick={enviar} loading={enviando} data-acao="confirmar-cancelamento">{levaVenda ? "Cancelar nota e venda" : "Confirmar"}</Button>
                </div>
              </div>
            )}
          </div>
        )}
    </Modal>
  );
}

/** O que é cancelado com a nota e o que continua */
function OQueSai({ venda, confirma }: { venda: NonNullable<ContextoCancelamento["venda"]>; confirma?: boolean }) {
  return (
    <div className={confirma ? "space-y-1" : "ml-6 space-y-1"} data-venda-itens>
      <p className="text-xs text-ink-muted">{MSG_CANCELAR.vendaDepois}</p>
      <ul className="list-disc pl-4 text-ink space-y-0.5">{venda.itens.map((i) => <li key={i}>{i}</li>)}</ul>
      {venda.ficam.length > 0 && <p className="text-xs text-ink-muted" data-venda-ficam>{MSG_CANCELAR.vendaFica} {venda.ficam.join(", ")}.</p>}
    </div>
  );
}
