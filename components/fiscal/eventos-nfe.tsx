"use client";

/**
 * NF-e de produto (PR4): cancelar com justificativa e carta de correção, só homologação (sandbox do PlugNotas).
 *  - SituacaoEventosNfe: o que aconteceu depois da emissão (cancelada, cancelamento pedido ou recusado, a última carta).
 *  - CancelarNfe: justificativa de 15 a 255 caracteres, dentro de 24 h da autorização (o prazo aparece; depois dele,
 *    a saída é a NF-e de devolução). Pergunta se cancela só a nota ou a nota e a venda com o financeiro, mostra o que
 *    sai junto e pede a confirmação; venda com recebimento ou boleto ativo não entra na escolha, com o motivo.
 *  - CartaCorrecaoNfe: texto de 15 a 1.000 caracteres, até 30 dias e 20 cartas; a nova substitui a anterior, então o
 *    texto da última vem preenchido para completar. O que a carta não corrige fica na dica.
 */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { formatarDataHora } from "@/lib/utils";
import {
  cancelaAte, CORRECAO_MAX, CORRECAO_MIN, corrigeAte, JUSTIFICATIVA_MAX, JUSTIFICATIVA_MIN, MAXIMO_CCE, podeCancelarNfe, podeCorrigirNfe,
  rotuloNumeroNfe, textoDoEvento,
} from "@/lib/nfe/nota-nfe";
import type { NotaNfeTela } from "@/components/fiscal/emitir-nfe";

const LABEL_CCE: Record<string, string> = { PENDENTE: "aguardando a SEFAZ", CONCLUIDO: "registrada", REJEITADO: "recusada" };

async function enviar(url: string, corpo: unknown): Promise<{ ok: true; nota: NotaNfeTela } | { ok: false; erro: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d?.nota) return { ok: false, erro: d?.erro ?? "Não foi possível enviar. Tente de novo." };
    return { ok: true, nota: d.nota };
  } catch { return { ok: false, erro: "Sem conexão. Tente novamente." }; }
}

/** O que aconteceu com a nota depois de emitida */
export function SituacaoEventosNfe({ nota }: { nota: NotaNfeTela }) {
  const ultima = nota.correcoes?.[0];
  return (
    <>
      {nota.status === "CANCELADO" && (
        <p className="text-sm text-ink-muted" data-nfe-cancelada>
          Cancelada{nota.canceladaEm ? ` em ${formatarDataHora(nota.canceladaEm)}` : ""}{nota.cancelamentoJustificativa ? `: ${nota.cancelamentoJustificativa}` : "."}
        </p>
      )}
      {nota.status === "CANCELADO" && nota.eventos?.[0] && (
        <p className={`text-sm ${nota.eventos[0].status === "MANTIDA" ? "text-atrasado-texto" : "text-ink-muted"}`} data-nfe-venda={nota.eventos[0].status ?? ""}>{nota.eventos[0].mensagem}</p>
      )}
      {nota.cancelamentoStatus === "PENDENTE" && (
        <p className="text-sm text-ink-muted flex items-center gap-2" data-cancelamento-pendente><Loader2 className="w-4 h-4 animate-spin" />Cancelamento pedido. Aguardando a SEFAZ.</p>
      )}
      {nota.status === "CONCLUIDO" && nota.cancelamentoStatus === "REJEITADO" && nota.cancelamentoMotivo && (
        <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-cancelamento-recusado>
          Cancelamento recusado: {nota.cancelamentoMotivo}
        </div>
      )}
      {ultima && (
        <div className="text-sm" data-cce-ultima={ultima.status}>
          <p className="text-ink">
            Carta de correção {ultima.sequencia}: <span className={ultima.status === "REJEITADO" ? "text-atrasado-texto font-semibold" : ultima.status === "CONCLUIDO" ? "text-ok-texto font-semibold" : "text-atencao-texto font-semibold"}>{LABEL_CCE[ultima.status] ?? ultima.status}</span>
          </p>
          {ultima.status === "REJEITADO" && ultima.motivo && <p className="text-xs text-atrasado-texto">{ultima.motivo}</p>}
        </div>
      )}
    </>
  );
}

/** Cancelar a NF-e emitida, com a justificativa */
export function CancelarNfe({ nota, aberto, onFechar, onPronto }: { nota: NotaNfeTela; aberto: boolean; onFechar: () => void; onPronto: (n: NotaNfeTela, fechar: boolean) => void }) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  // null = ainda não respondeu; { venda: null } = nota sem venda (a devolução)
  const [opcoes, setOpcoes] = useState<{ venda: { itens: string[]; bloqueio: string | null } | null } | null>(null);
  const [comVenda, setComVenda] = useState(false);
  const [semResposta, setSemResposta] = useState(false);
  useEffect(() => {
    if (!aberto) return;
    setTexto(""); setErro(""); setComVenda(false); setOpcoes(null); setSemResposta(false);
    let vivo = true;
    // Sem resposta, o cancelar segue só com a nota, e a janela avisa
    fetch(`/api/fiscal/nfe/${nota.id}/cancelar`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => { if (!vivo) return; if (d) setOpcoes(d); else setSemResposta(true); });
    return () => { vivo = false; };
  }, [aberto, nota.id]);
  const pode = podeCancelarNfe(nota);
  const ate = cancelaAte(nota);
  const tamanho = textoDoEvento(texto).length;
  const valido = tamanho >= JUSTIFICATIVA_MIN && tamanho <= JUSTIFICATIVA_MAX;

  async function cancelar() {
    if (!valido) { setErro(`Escreva a justificativa com pelo menos ${JUSTIFICATIVA_MIN} caracteres.`); return; }
    if (comVenda && !(await confirmar({
      titulo: "Cancelar a nota e a venda",
      mensagem: `Quando a SEFAZ confirmar, também são cancelados: ${(opcoes?.venda?.itens ?? []).join("; ")}.`,
      confirmarTexto: "Cancelar tudo", cancelarTexto: "Voltar", perigo: true,
    }))) return;
    setEnviando(true); setErro("");
    const r = await enviar(`/api/fiscal/nfe/${nota.id}/cancelar`, { justificativa: texto, ...(comVenda ? { venda: true } : {}) });
    setEnviando(false);
    if (!r.ok) { setErro(r.erro); return; }
    if (r.nota.cancelamentoStatus === "REJEITADO") { setErro(r.nota.cancelamentoMotivo ?? "O cancelamento foi recusado."); onPronto(r.nota, false); return; }
    const venda = r.nota.eventos?.[0];
    if (r.nota.status === "CANCELADO" && venda?.status === "MANTIDA") toast(venda.mensagem ?? "A nota foi cancelada, mas a venda não.", "erro");
    else toast(r.nota.status !== "CANCELADO" ? "Cancelamento pedido. Aguardando a SEFAZ." : venda?.status === "CANCELADA" ? "NF-e e venda canceladas." : "NF-e cancelada.");
    onPronto(r.nota, true);
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={`Cancelar NF-e — ${rotuloNumeroNfe(nota.serie, nota.numero)}`} tamanho="md">
      <div className="space-y-4" data-cancelar-nfe>
        <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1">Homologação: sem valor fiscal</span>
        {pode.ok ? (
          <p className="text-sm text-ink-muted" data-prazo-cancelamento>
            Prazo para cancelar: até {ate ? formatarDataHora(ate) : "—"}.
            <Dica texto="A SEFAZ aceita o cancelamento em até 24 horas da autorização e se a mercadoria não saiu. Depois disso, emita uma NF-e de devolução." />
          </p>
        ) : (
          <div role="alert" className="bg-atencao-claro text-atencao-texto text-sm rounded-lg px-3 py-2" data-cancelar-bloqueado>{pode.motivo}</div>
        )}
        <FormField label="Justificativa" required>
          <Textarea id="justificativa-cancelamento" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={JUSTIFICATIVA_MAX} rows={3}
            disabled={!pode.ok} placeholder="Ex.: nota emitida com o cliente errado" data-campo="justificativa" />
        </FormField>
        <p className={`text-xs ${tamanho && !valido ? "text-atencao-texto" : "text-ink-muted"}`} data-contador>{tamanho} de {JUSTIFICATIVA_MIN} a {JUSTIFICATIVA_MAX} caracteres</p>
        {pode.ok && semResposta && <p className="text-xs text-ink-muted">Não deu para conferir a venda. Aqui sai só a nota.</p>}
        {pode.ok && opcoes?.venda && (
          <fieldset className="space-y-2" data-escolha-venda>
            <legend className="text-sm font-medium text-ink mb-1">O que cancelar</legend>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="radio" name={`cancelar-${nota.id}`} checked={!comVenda} onChange={() => setComVenda(false)} className="mt-0.5" data-opcao="nota" />Só a nota
            </label>
            <label className={`flex items-start gap-2 text-sm ${opcoes.venda.bloqueio ? "text-ink-subtle" : "text-ink"}`}>
              <input type="radio" name={`cancelar-${nota.id}`} checked={comVenda} onChange={() => setComVenda(true)} disabled={!!opcoes.venda.bloqueio} className="mt-0.5" data-opcao="venda" />
              <span>
                A nota e a venda, com o financeiro
                {opcoes.venda.bloqueio && <span className="block text-xs text-atencao-texto" data-venda-bloqueada>{opcoes.venda.bloqueio}</span>}
              </span>
            </label>
            {comVenda && <ul className="ml-6 text-xs text-ink-muted space-y-0.5" data-venda-itens>{opcoes.venda.itens.map((i) => <li key={i}>{i}</li>)}</ul>}
          </fieldset>
        )}
        {erro && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-evento>{erro}</div>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onFechar}>Voltar</Button>
          <Button variant="danger" onClick={cancelar} loading={enviando} disabled={!pode.ok || !valido} data-acao="cancelar-nfe">{comVenda ? "Cancelar NF-e e venda" : "Cancelar NF-e"}</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Carta de correção: a nova substitui a anterior, então começa com o texto da última registrada */
export function CartaCorrecaoNfe({ nota, aberto, onFechar, onPronto }: { nota: NotaNfeTela; aberto: boolean; onFechar: () => void; onPronto: (n: NotaNfeTela, fechar: boolean) => void }) {
  const registradas = (nota.correcoes ?? []).filter((c) => c.status === "CONCLUIDO");
  const anterior = registradas[0]?.correcao ?? "";
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { if (aberto) { setTexto(anterior); setErro(""); } }, [aberto, anterior]);
  const pode = podeCorrigirNfe(nota);
  const ate = corrigeAte(nota);
  const tamanho = textoDoEvento(texto).length;
  const valido = tamanho >= CORRECAO_MIN && tamanho <= CORRECAO_MAX && textoDoEvento(texto) !== textoDoEvento(anterior);

  async function corrigir() {
    if (!valido) { setErro(textoDoEvento(texto) === textoDoEvento(anterior) && anterior ? "Inclua a nova correção no texto." : `Escreva a correção com pelo menos ${CORRECAO_MIN} caracteres.`); return; }
    setEnviando(true); setErro("");
    const r = await enviar(`/api/fiscal/nfe/${nota.id}/correcao`, { correcao: texto });
    setEnviando(false);
    if (!r.ok) { setErro(r.erro); return; }
    const ultima = r.nota.correcoes?.[0];
    if (ultima?.status === "REJEITADO") { setErro(ultima.motivo ?? "A carta foi recusada."); onPronto(r.nota, false); return; }
    toast(ultima?.status === "CONCLUIDO" ? "Carta de correção registrada." : "Carta enviada. Aguardando a SEFAZ.");
    onPronto(r.nota, true);
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={`Carta de correção — ${rotuloNumeroNfe(nota.serie, nota.numero)}`} tamanho="md">
      <div className="space-y-4" data-cce-nfe>
        <span className="inline-flex rounded-full bg-atencao-claro text-atencao-texto text-xs font-semibold px-2.5 py-1">Homologação: sem valor fiscal</span>
        {pode.ok ? (
          <p className="text-sm text-ink-muted" data-prazo-cce>
            Até {ate ? formatarDataHora(ate) : "—"} · {registradas.length} de {MAXIMO_CCE} cartas usadas.
            <Dica texto="A carta corrige dados como endereço, transportadora, volumes, CFOP e textos. Não corrige valores, impostos, quantidades, CNPJ ou nome do cliente nem a data. A nova carta substitui a anterior: deixe no texto todas as correções." />
          </p>
        ) : (
          <div role="alert" className="bg-atencao-claro text-atencao-texto text-sm rounded-lg px-3 py-2" data-cce-bloqueada>{pode.motivo}</div>
        )}
        <FormField label="Correção" required>
          <Textarea id="texto-cce" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={CORRECAO_MAX} rows={5} disabled={!pode.ok}
            placeholder="Ex.: o endereço de entrega é Rua das Acácias, 200, sala 3" data-campo="correcao" />
        </FormField>
        <p className={`text-xs ${tamanho && tamanho < CORRECAO_MIN ? "text-atencao-texto" : "text-ink-muted"}`} data-contador>{tamanho} de {CORRECAO_MIN} a {CORRECAO_MAX.toLocaleString("pt-BR")} caracteres</p>
        {erro && <div role="alert" className="bg-atrasado-claro text-atrasado-texto text-sm rounded-lg px-3 py-2" data-erro-evento>{erro}</div>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onFechar}>Voltar</Button>
          <Button onClick={corrigir} loading={enviando} disabled={!pode.ok || !valido} data-acao="enviar-cce">Enviar carta de correção</Button>
        </div>
      </div>
    </Modal>
  );
}
