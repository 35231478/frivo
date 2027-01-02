"use client";

import { useState } from "react";
import { CalendarClock, Copy, MessageCircle, Pencil, Printer, Send, ShoppingCart } from "lucide-react";
import { AcoesEnvio } from "@/components/orcamento/acoes-envio";
import { useRetorno } from "@/components/orcamento/retorno-orcamento";
import { ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AcoesComBotao, ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { Modal } from "@/components/ui/modal";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { motivoSemCompartilhar } from "@/lib/orcamentos/painel";
import { ItensMenuDesconto, useDecidirDesconto } from "@/components/orcamento/decidir-desconto";
import { motivoCriarVenda, motivoEditarNaLista, travaDaLinha, type LinhaNegociacao } from "@/lib/orcamentos/acoes-da-lista";
import { cn } from "@/lib/utils";

/**
 * As ações de uma linha da lista de Orçamentos e vendas, como no Conta Azul: o aviãozinho envia dali mesmo e o botão
 * Ações tem Editar, Enviar, Clonar, Imprimir, Criar venda e Excluir. O que não vale agora fica apagado, com o motivo.
 * No cartão do celular (`cartao`), o menu é o ⋮. Na lista de retornos (`retornos`), o WhatsApp com a mensagem fica à vista.
 */
export function AcoesDaNegociacao({ linha: l, cartao = false, retornos = false }: { linha: LinhaNegociacao; cartao?: boolean; retornos?: boolean }) {
  const { pode } = usePermissoes();
  const [enviando, setEnviando] = useState(false);
  const criar = pode("orcamentos", "criar"), editar = pode("orcamentos", "editar"), aprovar = pode("orcamentos", "aprovar");
  const oQue = l.venda ? "venda" : "orçamento";
  const trava = travaDaLinha(l);
  const semEnvio = motivoSemCompartilhar(l.etapa, editar, l.venda, trava);
  const decidir = useDecidirDesconto(l);
  const retorno = useRetorno({ orcamentoId: l.id, codigo: l.codigo, retorno: l.retorno ?? { em: null, nota: null } });
  const semEditar = motivoEditarNaLista(l, { editar, aprovar });
  const semVenda = motivoCriarVenda(l, { editar, aprovar });
  const menu = (
    <MenuAcoes rotulo={`Ações do ${l.codigo}`} dadosGatilho={{ "data-acoes-negociacao": l.id }}>
      {(f) => (
        <>
          <ItensMenuDesconto desconto={l.desconto ?? null} decidir={decidir} fechar={f} />
          <ItemMenu id="editar" icone={Pencil} href={`/orcamentos/${l.id}/editar`} onClick={f} desabilitado={!!semEditar} motivo={semEditar} dados={{ "data-editar-orcamento": l.id }}>Editar</ItemMenu>
          <ItemMenu id="enviar" icone={Send} onClick={() => { f(); setEnviando(true); }} desabilitado={!!semEnvio} motivo={semEnvio}>Enviar</ItemMenu>
          {l.retorno && editar && <ItemMenu id="retorno" icone={CalendarClock} onClick={() => { f(); retorno.alterar(); }} dados={{ "data-retorno-da-linha": l.id }}>Alterar retorno</ItemMenu>}
          <ItemMenu id="clonar" icone={Copy} href={`/orcamentos/novo?copiarDe=${encodeURIComponent(l.id)}`} onClick={f} desabilitado={!criar} motivo={criar ? null : "Sem permissão para criar orçamentos. Fale com o administrador."}>Clonar</ItemMenu>
          <ItemMenu id="imprimir" icone={Printer} href={`/orcamento/${l.tokenPublico}/imprimir`} novaAba onClick={f} desabilitado={!!trava} motivo={trava}>Imprimir</ItemMenu>
          {!l.venda && (
            <ItemMenu id="criar-venda" icone={ShoppingCart} href={`/orcamentos/${l.id}/editar?venda=1`} onClick={f} desabilitado={!!semVenda} motivo={semVenda}>Criar venda</ItemMenu>
          )}
          <SeparadorMenu />
          <ItemExcluirRegistro tipo="orcamento" id={l.id} nome={l.codigo} fechar={f} />
        </>
      )}
    </MenuAcoes>
  );
  return (
    <span className="inline-flex items-center gap-1 print:hidden" data-acoes-da-linha={l.id}>
      {retornos && l.retorno && editar && (
        <button type="button" onClick={retorno.abrirWhatsapp} disabled={retorno.abrindo || !!trava} title={trava ?? "WhatsApp com a mensagem de retorno"} aria-label={`WhatsApp de retorno do ${l.codigo}`} data-whatsapp-retorno={l.id}
          className={cn(ALVO_TOQUE, "md:w-7 md:h-7 rounded-md text-ok hover:bg-primary-50 disabled:opacity-40 disabled:hover:bg-transparent")}>
          <MessageCircle className="w-4 h-4" aria-hidden />
        </button>
      )}
      {!cartao && (
        <button type="button" onClick={() => setEnviando(true)} disabled={!!semEnvio} title={semEnvio ?? "Enviar"} aria-label={`Enviar ${l.codigo}`} data-enviar-da-lista
          className={cn(ALVO_TOQUE, "md:w-7 md:h-7 rounded-md text-ink-muted hover:text-primary-600 hover:bg-primary-50 disabled:opacity-40 disabled:hover:bg-transparent")}>
          <Send className="w-4 h-4" aria-hidden />
        </button>
      )}
      {cartao ? menu : <AcoesComBotao>{menu}</AcoesComBotao>}
      <Modal aberto={enviando} onFechar={() => setEnviando(false)} titulo={`Enviar ${oQue} ${l.codigo}`} tamanho="lg">
        <AcoesEnvio orcamentoId={l.id} codigo={l.codigo} tokenPublico={l.tokenPublico} status={l.status} etapa={l.etapa} venda={l.venda} />
      </Modal>
      {decidir.janela}
      {l.retorno && retorno.janela}
    </span>
  );
}
