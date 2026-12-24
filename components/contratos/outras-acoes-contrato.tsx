"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, CalendarX, Copy, FileCheck, FolderOutput, Landmark, Printer, TrendingUp, XCircle } from "lucide-react";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { ItemExcluirRegistro } from "@/components/exclusao/excluir-registro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { hrefNovoEnvio } from "@/components/documentacao/atalho-documentacao";
import { ItemDescontoMeses, JanelaDescontoMeses } from "@/components/contratos/desconto-meses";
import { JanelaStatusContrato } from "@/components/contratos/status-contrato";
import { limparAcaoDaUrl } from "@/lib/contratos/acoes-linha";
import { ItemRelatorioDoMes, JanelaRelatorioDoMes, type DadosRelatorioDoMes } from "@/components/contratos/relatorio-do-mes";
import { JanelaAtualizarContratos } from "@/components/contratos/atualizar-contratos";
import { JanelaRecusaRenovacao } from "@/components/contratos/recusa-renovacao";

/**
 * "Outras ações" do contrato aberto (pedido do Edione, 23/12, como no Conta Azul): Atualizar contrato (o reajuste anual),
 * Encerrar contrato, Cancelar contrato e Excluir (sem OS, fatura nem recebimento: CE-01). Duplicar, Enviar documentação
 * e Imprimir, antes botões soltos, ficam aqui também. Cada item só aparece para quem tem a permissão dele.
 */
export function OutrasAcoesContrato({ contrato, podeEditar, podeCancelar, duplicarHref, abrir = null, fimParaRenovar = null, relatorio, ligarPublicoHref = null }: {
  contrato: { id: string; numero: string; status: string; cliente: string; clienteId: string };
  podeEditar: boolean; podeCancelar: boolean; duplicarHref: string | null;
  /** O "Encerrar" e o "Atualizar" da linha da lista abrem o contrato já na janela deles (`?acao=`) */
  abrir?: "encerrar" | "atualizar" | null;
  /** O fim da vigência ("2027-08-31") de quem ainda se renova: só aí o cliente pode recusar a renovação */
  fimParaRenovar?: string | null;
  /** Os meses e os locais do relatório mensal; sem mês (o contrato que ainda não começou), o item não aparece */
  relatorio?: DadosRelatorioDoMes;
  /** O contrato ainda não é público: a pessoa pode ligar (abre o Editar com o bloco ligado; nada grava antes do Salvar) */
  ligarPublicoHref?: string | null;
}) {
  const { pode } = usePermissoes();
  const [descontando, setDescontando] = useState(false);
  const [status, setStatus] = useState<"ENCERRADO" | "CANCELADO" | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const [recusando, setRecusando] = useState(false);
  const [relatorioAberto, setRelatorioAberto] = useState(false);
  const terminado = contrato.status === "ENCERRADO" || contrato.status === "CANCELADO";
  const motivo = contrato.status === "CANCELADO" ? "O contrato está cancelado." : contrato.status === "ENCERRADO" ? "O contrato está encerrado." : null;
  useEffect(() => {
    if (!abrir) return;
    limparAcaoDaUrl();
    if (!podeEditar || terminado) return;
    if (abrir === "encerrar") setStatus("ENCERRADO"); else setAtualizando(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrir]);

  return (
    <>
      <MenuAcoes rotulo="Outras ações" largura="min-w-60" classeGatilho="btn-secondary min-h-[44px] whitespace-nowrap" dadosGatilho={{ "data-outras-acoes-contrato": "" }}
        gatilho={<>Outras ações <ChevronDown className="w-4 h-4" aria-hidden /></>}>
        {(fechar) => (
          <>
            {podeEditar && (
              <>
                {contrato.status === "ATIVO" && <ItemDescontoMeses onClick={() => { fechar(); setDescontando(true); }} />}
                <ItemMenu id="atualizar" icone={TrendingUp} desabilitado={terminado} motivo={motivo} onClick={() => { fechar(); setAtualizando(true); }}>Atualizar contrato</ItemMenu>
                {fimParaRenovar && <ItemMenu id="recusa-renovacao" icone={CalendarX} onClick={() => { fechar(); setRecusando(true); }}>Cliente recusou a renovação</ItemMenu>}
                {ligarPublicoHref && !terminado && <ItemMenu id="contrato-publico" icone={Landmark} href={ligarPublicoHref} onClick={fechar}>Marcar como contrato público</ItemMenu>}
                <ItemMenu id="encerrar" icone={FileCheck} desabilitado={terminado} motivo={motivo} onClick={() => { fechar(); setStatus("ENCERRADO"); }}>Encerrar contrato</ItemMenu>
                {podeCancelar && (
                  <ItemMenu id="cancelar" icone={XCircle} perigo desabilitado={contrato.status === "CANCELADO"} motivo={contrato.status === "CANCELADO" ? motivo : null}
                    onClick={() => { fechar(); setStatus("CANCELADO"); }}>Cancelar contrato</ItemMenu>
                )}
                <SeparadorMenu />
              </>
            )}
            {duplicarHref && <ItemMenu id="duplicar" icone={Copy} href={duplicarHref} onClick={fechar} dados={{ "data-duplicar-contrato": "" }}>Clonar</ItemMenu>}
            {/* O contrato vai junto do envio só quando está ativo: é dos ativos que a tela de envio tira "quem atende" */}
            {pode("documentos", "enviar") && (
              <ItemMenu id="documentacao" icone={FolderOutput} href={hrefNovoEnvio(contrato.clienteId, contrato.status === "ATIVO" ? contrato.id : null)} onClick={fechar} dados={{ "data-atalho-documentacao": "" }}>
                Enviar documentação da equipe
              </ItemMenu>
            )}
            {!!relatorio?.meses.length && <ItemRelatorioDoMes onClick={() => { fechar(); setRelatorioAberto(true); }} />}
            <ItemMenu id="imprimir" icone={Printer} onClick={() => { fechar(); window.setTimeout(() => window.print(), 0); }}>Imprimir</ItemMenu>
            <ItemExcluirRegistro tipo="contrato" id={contrato.id} nome={`Contrato ${contrato.numero}`} voltarPara="/contratos" fechar={fechar} />
          </>
        )}
      </MenuAcoes>
      {descontando && createPortal(<JanelaDescontoMeses contratoId={contrato.id} numero={contrato.numero} onFechar={() => setDescontando(false)} />, document.body)}
      {status && createPortal(
        <JanelaStatusContrato contratoId={contrato.id} alvo={status} onFechar={() => setStatus(null)}
          titulo={`${status === "ENCERRADO" ? "Encerrar" : "Cancelar"} o contrato ${contrato.numero}?`} confirmar={status === "ENCERRADO" ? "Encerrar contrato" : "Cancelar contrato"} />,
        document.body,
      )}
      {recusando && fimParaRenovar && createPortal(<JanelaRecusaRenovacao contratoId={contrato.id} numero={contrato.numero} fimAtual={fimParaRenovar} onFechar={() => setRecusando(false)} />, document.body)}
      {relatorioAberto && relatorio && createPortal(<JanelaRelatorioDoMes contratoId={contrato.id} numero={contrato.numero} dados={relatorio} onFechar={() => setRelatorioAberto(false)} />, document.body)}
      {atualizando && createPortal(<JanelaAtualizarContratos contratos={[{ id: contrato.id, numero: contrato.numero, cliente: contrato.cliente }]} onFechar={() => setAtualizando(false)} />, document.body)}
    </>
  );
}
