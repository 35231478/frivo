"use client";

import { confirmar, toast } from "@/components/ui/avisos";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import {
  Mail, MessageCircle, Link2, Send, Ban, Pencil, Check, AlertCircle,
  FileCheck, ScrollText, Receipt, DollarSign, Trash2,
} from "lucide-react";
import { motivoNaoRegistrarPagamento, numeroFatura } from "@/lib/faturamento/fatura";
import { EVENTO_EMITIR_NOTA, type ChavePasso } from "@/lib/faturamento/fatura-detalhe";
import { chaveHojeBR } from "@/lib/fuso";
import { InputData } from "@/components/ui/input-data";
import { GavetaPedido } from "@/components/pedido-cliente/gaveta-pedido";
import { usePermissoes } from "@/components/providers/permissoes-provider";

interface MedicaoAcoesProps {
  medicaoId: string;
  numero: string;
  tokenPublico: string;
  status: string;
  /** Fatura avulsa: textos dizem "fatura" */
  avulsa?: boolean;
  /** D9: por que este rascunho não pode ser excluído (conta ou nota gerada); null = pode */
  motivoNaoExcluir?: string | null;
  /** O banco (Inter) está ligado: a fatura emite o boleto de verdade */
  bancoAtivo?: boolean;
  /** QA-65: a forma que o "Informar recebimento" já traz (a da conta, senão a do orçamento aprovado); null = Boleto */
  formaSugerida?: string | null;
  /**
   * Faturar o mês (PR2): o próximo passo da fatura (lib/faturamento/fatura-detalhe). Com ele, só esse botão fica em
   * destaque e os outros viram secundários. Sem ele (undefined), os botões como sempre foram.
   */
  proximo?: ChavePasso | null;
  /** Emite NFS-e aqui (módulo fiscal e permissão): o "Emitir nota" abre a emissão no quadro da NFS-e */
  emiteNota?: boolean;
}


/** O resultado da emissão na fatura em uma frase */
export function textoBoletosDaFatura(r: { emitidas: string[]; jaTinham: string[]; emailNaoSaiu: string[] }): string {
  const partes: string[] = [];
  if (r.emitidas.length) partes.push(r.emitidas.length === 1 ? `Boleto emitido: ${r.emitidas[0]}.` : `Boletos emitidos: ${r.emitidas.join(", ")}.`);
  if (r.jaTinham.length) partes.push(`Já tinham boleto: ${r.jaTinham.join(", ")}.`);
  if (r.emailNaoSaiu.length) partes.push(`O e-mail não saiu (${r.emailNaoSaiu.join("; ")}): mande pela conta a receber.`);
  return partes.join(" ");
}

type Painel = "PC" | "NF" | "BOLETO" | "PAGAMENTO" | null;

/** O que o toast diz quando a ação dá certo. */
const FEITO = (acao: string, doc: string): string => ({
  ENVIAR: `${doc} enviada para aprovação.`,
  APROVAR_MANUAL: `Aprovação registrada: a ${doc.toLowerCase()} seguiu no ciclo.`,
  REGISTRAR_PC: "Pedido do cliente informado.",
  REGISTRAR_NF: "Nota fiscal registrada.",
  REGISTRAR_BOLETO: "Boleto registrado.",
  REGISTRAR_PAGAMENTO: `Pagamento registrado: ${doc.toLowerCase()} quitada.`,
  CANCELAR: `${doc} cancelada.`,
}[acao] ?? "Pronto.");

export function MedicaoAcoes({ medicaoId, numero, tokenPublico, status, motivoNaoExcluir, bancoAtivo, formaSugerida, proximo, emiteNota }: MedicaoAcoesProps) {
  const router = useRouter();
  // Enviar, aprovar, registrar PC/NF/boleto/pagamento e cancelar mexem no faturamento: só para quem
  // tem Financeiro › medições (a mesma permissão que a rota da ação exige). Ver a página do cliente
  // é leitura e continua para quem só consulta.
  const podeMexer = usePermissoes().pode("financeiro", "medicoes");
  // Emitir no banco: a permissão do "Emitir boleto" da conta a receber
  const podeEmitirBoleto = usePermissoes().pode("financeiro", "contasReceber");
  const emiteNoBanco = !!bancoAtivo && podeMexer && podeEmitirBoleto;
  // Faturar o mês (PR3): na gestão é sempre a fatura; "medição" fica só no boletim que o cliente aprova
  const doc = "Fatura";
  // PR2: com o próximo passo, só ele em destaque; sem (undefined), as cores de sempre
  const comPasso = proximo !== undefined;
  const destaque = (chave: ChavePasso, sempre: "primary" | "success" = "primary") => (!comPasso ? sempre : proximo === chave ? sempre : "secondary");
  const [carregando, setCarregando] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "erro"; msg: string } | null>(null);
  const [painel, setPainel] = useState<Painel>(null);

  // Campos dos painéis
  const [nfNumero, setNfNumero] = useState("");
  const [nfUrl, setNfUrl] = useState("");
  const [boletoUrl, setBoletoUrl] = useState("");
  const [boletoCodigo, setBoletoCodigo] = useState("");
  const [dataPagamento, setDataPagamento] = useState(chaveHojeBR());
  const [formaPagamento, setFormaPagamento] = useState(formaSugerida && formaSugerida in LABELS_FORMA_PAGAMENTO ? formaSugerida : "BOLETO");

  // O caminho no link (igual no servidor e no navegador, sem erro de hidratação); o endereço completo só ao copiar
  const caminhoPublico = `/medicao/${tokenPublico}`;
  const publicUrl = () => `${window.location.origin}${caminhoPublico}`;

  /** Emite no banco o boleto de cada cobrança em aberto da fatura (e o e-mail ao cliente, como na conta a receber) */
  async function emitirBoleto() {
    if (!(await confirmar({ mensagem: "Emitir no Banco Inter o boleto das cobranças em aberto desta fatura? O cliente recebe por e-mail.", confirmarTexto: "Emitir boleto", cancelarTexto: "Voltar" }))) return;
    setCarregando("EMITIR_BOLETO");
    setFeedback(null);
    try {
      const res = await fetch(`/api/medicoes/${medicaoId}/boleto`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setFeedback({ tipo: "erro", msg: d.erro ?? "Não foi possível emitir o boleto." }); return; }
      toast(textoBoletosDaFatura(d), d.emailNaoSaiu?.length ? "info" : "sucesso");
      setPainel(null);
      router.refresh();
    } catch {
      setFeedback({ tipo: "erro", msg: "Sem conexão. Tente novamente." });
    } finally {
      setCarregando(null);
    }
  }

  async function executar(acao: string, extra: Record<string, unknown> = {}, viaAposta?: "mailto" | "whatsapp" | "copiar") {
    setCarregando(viaAposta ?? acao);
    setFeedback(null);
    try {
      const res = await fetch(`/api/medicoes/${medicaoId}/acao`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao, ...extra }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFeedback({ tipo: "erro", msg: err.erro ?? "Erro ao processar ação." });
        return false;
      }
      const data = await res.json();

      // Sucesso é toast (padrão da casa); o erro de validação fica na tela, onde a pessoa está olhando
      if (viaAposta === "mailto") {
        if (!data.mailtoUrl) { setFeedback({ tipo: "erro", msg: "Cliente sem e-mail de faturamento cadastrado." }); return false; }
        toast(FEITO(acao, doc));
        window.location.href = data.mailtoUrl;
      } else if (viaAposta === "whatsapp") {
        if (!data.whatsappUrl) { setFeedback({ tipo: "erro", msg: "Cliente sem WhatsApp de faturamento cadastrado." }); return false; }
        toast(FEITO(acao, doc));
        window.open(data.whatsappUrl, "_blank", "noopener");
      } else if (viaAposta === "copiar") {
        await navigator.clipboard.writeText(publicUrl());
        toast("Link copiado.");
      } else {
        toast(FEITO(acao, doc));
      }
      setPainel(null);
      router.refresh();
      return true;
    } catch {
      setFeedback({ tipo: "erro", msg: "Erro de conexão." });
      return false;
    } finally {
      setCarregando(null);
    }
  }

  // D8: no rascunho, copiar o link só copia (o status não muda); enviar para aprovação é pelos botões de envio
  async function copiarLinkRascunho() {
    setFeedback(null);
    try {
      await navigator.clipboard.writeText(publicUrl());
      toast(`Link copiado. A ${doc.toLowerCase()} segue em rascunho.`);
    } catch {
      setFeedback({ tipo: "erro", msg: "Não foi possível copiar o link." });
    }
  }

  // D9: excluir o rascunho (sem conta e sem nota) apaga só ele e os itens; a rota confere a mesma regra
  async function excluirRascunho() {
    if (!(await confirmar({
      titulo: `Excluir o rascunho ${numero}?`,
      mensagem: `A ${doc.toLowerCase()} e os itens dela são apagados. Nada mais muda.`,
      confirmarTexto: "Excluir", cancelarTexto: "Voltar", perigo: true,
    }))) return;
    setCarregando("EXCLUIR");
    setFeedback(null);
    try {
      const res = await fetch(`/api/medicoes/${medicaoId}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setFeedback({ tipo: "erro", msg: err.erro ?? "Erro ao excluir." });
        return;
      }
      toast("Rascunho excluído.");
      router.push("/financeiro/faturas");
      router.refresh();
    } catch {
      setFeedback({ tipo: "erro", msg: "Erro de conexão." });
    } finally {
      setCarregando(null);
    }
  }

  // D7: o pagamento só entra depois da aprovação do cliente (a mesma regra da rota)
  const motivoPagamento = motivoNaoRegistrarPagamento({ status });

  return (
    <div className="space-y-3">
      {feedback && (
        <div className={
          feedback.tipo === "ok"
            ? "bg-success-50 border border-success-200 text-success-700 text-sm rounded-lg px-3 py-2 flex items-center gap-2"
            : "bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2"
        }>
          {feedback.tipo === "ok" ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {feedback.msg}
        </div>
      )}

      <div className="flex flex-wrap gap-2" data-acoes-medicao>
        {/* RASCUNHO → enviar para aprovação */}
        {podeMexer && status === "RASCUNHO" && (
          <>
            {/* O canal vai junto: sem o contato, a rota recusa antes de mudar o status (o rascunho fica) */}
            <Button variant="primary" data-enviar-email onClick={() => executar("ENVIAR", { canal: "email" }, "mailto")} loading={carregando === "mailto"}>
              <Mail className="w-4 h-4" /> Enviar por e-mail
            </Button>
            <Button variant="secondary" data-enviar-whatsapp onClick={() => executar("ENVIAR", { canal: "whatsapp" }, "whatsapp")} loading={carregando === "whatsapp"}>
              <MessageCircle className="w-4 h-4" /> Enviar por WhatsApp
            </Button>
            <Button variant="outline" data-copiar-link-rascunho onClick={copiarLinkRascunho}>
              <Link2 className="w-4 h-4" /> Copiar link
            </Button>
            <Link href={`/financeiro/faturas/${medicaoId}/editar`} data-editar-medicao className="btn-secondary">
              <Pencil className="w-4 h-4" /> Editar
            </Link>
            <Button
              variant="ghost" size="sm" data-excluir-medicao
              disabled={!!motivoNaoExcluir} title={motivoNaoExcluir ?? undefined}
              onClick={excluirRascunho} loading={carregando === "EXCLUIR"}
            >
              <Trash2 className="w-3.5 h-3.5" /> Excluir
            </Button>
          </>
        )}

        {/* AGUARDANDO_APROVACAO */}
        {podeMexer && status === "AGUARDANDO_APROVACAO" && (
          <>
            <Button variant="primary" onClick={() => executar("ENVIAR", { canal: "copiar" }, "copiar")} loading={carregando === "copiar"}>
              <Link2 className="w-4 h-4" /> Reenviar / copiar link
            </Button>
            <Button variant={comPasso ? "secondary" : "success"} data-aprovar-manual onClick={() => executar("APROVAR_MANUAL")} loading={carregando === "APROVAR_MANUAL"}>
              <FileCheck className="w-4 h-4" /> Registrar aprovação manual
            </Button>
          </>
        )}

        {/* AGUARDANDO_PC */}
        {podeMexer && status === "AGUARDANDO_PC" && (
          <Button variant="primary" data-registrar-pc onClick={() => setPainel("PC")}>
            <ScrollText className="w-4 h-4" /> Informar pedido do cliente
          </Button>
        )}

        {/* PC_RECEBIDO → registrar NF */}
        {/* PR2: com a NFS-e aqui, "Emitir nota" (abre a emissão no quadro da NFS-e) é o passo; registrar a nota feita fora fica ao lado */}
        {podeMexer && status === "PC_RECEBIDO" && (
          <>
          {emiteNota && (
            <Button variant={destaque("NOTA")} data-proximo-emitir-nota
              onClick={() => { window.dispatchEvent(new Event(EVENTO_EMITIR_NOTA)); document.getElementById("nfse")?.scrollIntoView({ behavior: "smooth" }); }}>
              <Send className="w-4 h-4" /> Emitir nota
            </Button>
          )}
          <Button variant={emiteNota ? "secondary" : "primary"} data-registrar-nf onClick={() => setPainel(painel === "NF" ? null : "NF")}>
            <Receipt className="w-4 h-4" /> Registrar NF emitida
          </Button>
          </>
        )}

        {/* NF_EMITIDA → emitir o boleto no banco (com o banco ligado) ou registrar o gerado fora */}
        {emiteNoBanco && status === "NF_EMITIDA" && (
          <Button variant="primary" data-emitir-boleto-fatura loading={carregando === "EMITIR_BOLETO"} onClick={emitirBoleto}>
            <Receipt className="w-4 h-4" /> Emitir boleto
          </Button>
        )}
        {podeMexer && status === "NF_EMITIDA" && (
          <Button variant={emiteNoBanco ? "secondary" : "primary"} data-registrar-boleto onClick={() => setPainel(painel === "BOLETO" ? null : "BOLETO")}>
            <Receipt className="w-4 h-4" /> Registrar boleto gerado
          </Button>
        )}

        {/* Registrar pagamento: só depois da aprovação do cliente (D7). Aguardando aprovação, fica indisponível */}
        {podeMexer && status !== "RASCUNHO" && status !== "PAGO" && status !== "CANCELADA" && (
          motivoPagamento ? (
            <Button variant={comPasso ? "secondary" : "success"} disabled title={motivoPagamento} data-pagamento-indisponivel>
              <DollarSign className="w-4 h-4" /> Informar recebimento
            </Button>
          ) : (
            <Button variant={destaque("RECEBIMENTO", "success")} data-registrar-pagamento onClick={() => setPainel(painel === "PAGAMENTO" ? null : "PAGAMENTO")}>
              <DollarSign className="w-4 h-4" /> Informar recebimento
            </Button>
          )
        )}

        {/* Link público sempre disponível */}
        {status !== "RASCUNHO" && (
          <a href={caminhoPublico} target="_blank" rel="noopener" data-pagina-cliente className="btn-secondary">
            <Send className="w-4 h-4" /> Ver página do cliente
          </a>
        )}

        {/* Cancelar. No rascunho que se exclui, só "Excluir" (os dois lado a lado confundiam); o cancelar
            volta quando o rascunho já gerou conta ou nota e não pode ser excluído */}
        {podeMexer && status !== "PAGO" && status !== "CANCELADA" && (status !== "RASCUNHO" || !!motivoNaoExcluir) && (
          <Button
            variant="ghost"
            size="sm"
            data-cancelar-medicao
            onClick={async () => {
              if (await confirmar({
                // O que o servidor faz (desfazerContasDaMedicao): a conta de contrato ou de orçamento volta a ser a
                // previsão; as demais contas geradas (a medição manual) são canceladas
                titulo: `Cancelar ${doc.toLowerCase()} ${numeroFatura(numero)}?`,
                mensagem: "A conta a receber de contrato ou de orçamento volta a previsto; as demais contas geradas são canceladas.",
                perigo: true, confirmarTexto: "Cancelar fatura", cancelarTexto: "Voltar",
              })) executar("CANCELAR");
            }}
            loading={carregando === "CANCELAR"}
          >
            <Ban className="w-3.5 h-3.5" /> Cancelar
          </Button>
        )}
      </div>

      {/* Por que um botão está indisponível: visível também no celular (o title só aparece no mouse) */}
      {podeMexer && status === "AGUARDANDO_APROVACAO" && motivoPagamento && (
        <p className="text-xs text-ink-muted" data-motivo-pagamento>{motivoPagamento}</p>
      )}
      {podeMexer && status === "RASCUNHO" && motivoNaoExcluir && (
        <p className="text-xs text-ink-muted" data-motivo-nao-excluir>{motivoNaoExcluir}</p>
      )}

      {/* Pedido do cliente (o antigo "PC"): a MESMA gaveta da OS e do orçamento — o pedido fica nas OS/orçamentos da
          fatura, entra na NFS-e e a fatura segue para a nota (lib/pedido-cliente) */}
      {painel === "PC" && <GavetaPedido aberto onFechar={() => setPainel(null)} alvo={{ medicaoId }} />}

      {/* Painel: NF */}
      {painel === "NF" && (
        <div className="border border-surface-border bg-surface-alt/60 rounded-lg p-4 space-y-3">
          <h4 className="text-sm font-semibold text-ink">Registrar nota fiscal</h4>
          <FormGrid cols={2}>
            <FormField label="Número da NF" required>
              <Input value={nfNumero} onChange={(e) => setNfNumero(e.target.value)} placeholder="Ex.: 12345" />
            </FormField>
            <FormField label="Link da NF (URL)" hint="Opcional">
              <Input value={nfUrl} onChange={(e) => setNfUrl(e.target.value)} placeholder="https://..." />
            </FormField>
          </FormGrid>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPainel(null)}>Cancelar</Button>
            <Button onClick={() => executar("REGISTRAR_NF", { nfNumero, nfUrl })} loading={carregando === "REGISTRAR_NF"}>
              <Check className="w-4 h-4" /> Confirmar NF
            </Button>
          </div>
        </div>
      )}

      {/* Painel: Boleto */}
      {painel === "BOLETO" && (
        <div className="border border-surface-border bg-surface-alt/60 rounded-lg p-4 space-y-3">
          <h4 className="text-sm font-semibold text-ink">Registrar boleto</h4>
          <FormGrid cols={2}>
            <FormField label="Link do boleto (URL)" hint="Opcional">
              <Input value={boletoUrl} onChange={(e) => setBoletoUrl(e.target.value)} placeholder="https://..." />
            </FormField>
            <FormField label="Linha digitável / código de barras" hint="Opcional">
              <Input value={boletoCodigo} onChange={(e) => setBoletoCodigo(e.target.value)} placeholder="00000.00000 ..." />
            </FormField>
          </FormGrid>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPainel(null)}>Cancelar</Button>
            <Button onClick={() => executar("REGISTRAR_BOLETO", { boletoUrl, boletoCodigoBarras: boletoCodigo })} loading={carregando === "REGISTRAR_BOLETO"}>
              <Check className="w-4 h-4" /> Confirmar boleto
            </Button>
          </div>
        </div>
      )}

      {/* Painel: Pagamento */}
      {painel === "PAGAMENTO" && (
        <div className="border border-surface-border bg-surface-alt/60 rounded-lg p-4 space-y-3">
          <h4 className="text-sm font-semibold text-ink">Informar recebimento</h4>
          <FormGrid cols={2}>
            <FormField label="Data do recebimento" required>
              <InputData value={dataPagamento} onChange={(v) => setDataPagamento(v)} />
            </FormField>
            <FormField label="Forma de pagamento">
              <Select value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)}>
                {Object.entries(LABELS_FORMA_PAGAMENTO).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </FormField>
          </FormGrid>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPainel(null)}>Cancelar</Button>
            <Button variant="success" onClick={() => executar("REGISTRAR_PAGAMENTO", { dataPagamento, formaPagamento })} loading={carregando === "REGISTRAR_PAGAMENTO"}>
              <Check className="w-4 h-4" /> Confirmar recebimento
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
