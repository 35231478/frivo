"use client";

import { useState } from "react";
import { Download, Loader2, Mail, MessageCircle, Send } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { faltaParaEnviar, pedidoEncerrado, type CanalEnvioPedido, type PedidoTela } from "@/lib/compras/pedido";

/** O que enviar precisa saber da compra */
export type CompraParaEnviar = Pick<PedidoTela, "id" | "tokenPublico" | "status"> & { fornecedor: { nome: string; email?: string | null; telefone?: string | null } | null };

/** Por que este canal não vale agora (null = vale). O PDF sempre baixa */
export const naoEnviaPor = (canal: CanalEnvioPedido, p: CompraParaEnviar): string | null =>
  (canal !== "BAIXAR" && pedidoEncerrado(p.status) ? "Pedido encerrado: não dá mais para enviar." : faltaParaEnviar(canal, p.fornecedor as PedidoTela["fornecedor"]));

/** Baixar PDF, E-mail e WhatsApp ao fornecedor: o servidor registra no histórico. Serve o detalhe e a linha da lista */
export function useEnviarPedido(aoEnviar: () => unknown) {
  const [ocupado, setOcupado] = useState<CanalEnvioPedido | null>(null);
  async function enviar(p: CompraParaEnviar, canal: CanalEnvioPedido) {
    const aba = canal === "WHATSAPP" ? abaPendente() : null;
    // O PDF abre já no clique (o navegador não bloqueia); o servidor só registra
    if (canal === "BAIXAR") {
      try { window.open(`/pedido-compra/${p.tokenPublico}?imprimir=1`, "_blank", "noopener"); } catch { /* sem janela */ }
    }
    setOcupado(canal);
    try {
      const res = await fetch(`/api/pedidos-compra/${p.id}/enviar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { aba?.fechar(); toast(d.erro ?? "Não foi possível enviar. Tente de novo.", "erro"); return; }
      if (canal === "WHATSAPP" && d.whatsappUrl) aba?.ir(d.whatsappUrl);
      if (canal === "EMAIL") {
        if (d.emailEnviado) toast(`Pedido enviado por e-mail para ${p.fornecedor?.email}.`);
        else if (d.mailtoUrl) { toast("E-mail da empresa não configurado: abrimos o seu e-mail com o pedido.", "info"); window.location.href = d.mailtoUrl; }
      }
      await aoEnviar();
    } catch { aba?.fechar(); toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }
  return { enviar, ocupado };
}

/** O ícone de enviar da linha, como no Conta Azul: abre E-mail, WhatsApp e Baixar PDF */
export function EnviarNaLinha({ compra, aoEnviar }: { compra: CompraParaEnviar & { numero: string }; aoEnviar: () => unknown }) {
  const { enviar, ocupado } = useEnviarPedido(aoEnviar);
  const item = (canal: CanalEnvioPedido, rotulo: string, icone: typeof Mail, fechar: () => void) => {
    const motivo = naoEnviaPor(canal, compra);
    return <ItemMenu id={`enviar-${canal.toLowerCase()}`} icone={icone} desabilitado={!!motivo} motivo={motivo} onClick={() => { fechar(); void enviar(compra, canal); }}>{rotulo}</ItemMenu>;
  };
  return (
    <MenuAcoes rotulo={`Enviar ${compra.numero}`} largura="min-w-48" dadosGatilho={{ "data-enviar-linha": compra.id }}
      gatilho={ocupado ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Send className="w-4 h-4" aria-hidden />}
      classeGatilho="inline-flex items-center justify-center h-7 w-7 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt">
      {(fechar) => <>{item("EMAIL", "E-mail", Mail, fechar)}{item("WHATSAPP", "WhatsApp", MessageCircle, fechar)}{item("BAIXAR", "Baixar PDF", Download, fechar)}</>}
    </MenuAcoes>
  );
}
