import { CabecalhoDocumento, EmPartes, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { CorpoTabela, DOC } from "@/components/documento/estilo-documento";
import { linhaLonga, quebraDaLinha, TextoCorrido } from "@/components/documento/texto-corrido";
import { cn, formatarCpfCnpj, formatarData, formatarTelefone } from "@/lib/utils";
import { quantidadesAlinhadas, type EmpresaTimbre } from "@/lib/orcamentos/proposta";
import type { Origem } from "@/lib/compras/pedido";
import { rotuloDaOs } from "@/lib/os/aceite";
import { rotuloDocumento } from "@/lib/documento";

export interface DadosDocumentoPedido {
  numero: string;
  emitidoEm: Date | string;
  prazoNecessario: Date | string | null;
  observacao: string | null;
  motivo: string | null;
  origem: Origem;
  comprador: { nome: string; email?: string | null; telefone?: string | null } | null;
  fornecedor: { nome: string; documento?: string | null; email?: string | null; telefone?: string | null } | null;
  /** A descrição gravada no pedido: renomear o produto depois não muda o documento que o fornecedor recebeu */
  itens: { descricao: string; quantidade: number; unidade: string }[];
}

const { th, td, titulo } = DOC;
/** Espaço em branco para o fornecedor escrever (na tela e no papel) */
const branco = "border-b border-dashed border-ink/30 min-w-[4rem]";

/**
 * O Pedido de Compra que vai ao fornecedor (PDF/impressão e link público): timbre do orçamento,
 * número, emissão, prazo, origem; itens estilo planilha SEM preço, com colunas e campos em branco
 * para o fornecedor preencher preço, prazo de entrega e validade da proposta.
 */
export function PedidoCompraDocumento({ pedido, empresa }: { pedido: DadosDocumentoPedido; empresa: EmpresaTimbre & { logo?: string | null } }) {
  const qtds = quantidadesAlinhadas(pedido.itens.map((i) => i.quantidade));
  const { origem } = pedido;
  const curta = (pedido.observacao ?? "").length <= 600;
  const origemTxt = origem.os
    ? `${rotuloDaOs(origem.os.numero)}${origem.orcamento ? ` (orçamento ${origem.orcamento.codigo})` : ""}`
    : origem.orcamento ? `Orçamento ${origem.orcamento.codigo}` : origem.obra ? `Obra ${origem.obra.numero}` : pedido.motivo?.trim() || null;
  const f = pedido.fornecedor;
  const contatoResposta = [
    pedido.comprador?.email || empresa.email,
    pedido.comprador?.telefone ? formatarTelefone(pedido.comprador.telefone) : empresa.telefone ? formatarTelefone(empresa.telefone) : null,
  ].filter(Boolean).join(" ou ");

  // O que o fornecedor preenche, a observação e para onde responder: com a observação curta, saem na folha do último item
  const fechamento = (
    <div data-fechamento-pedido>
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 print:py-3 border-y border-surface-border text-sm break-inside-avoid" data-preencher-fornecedor>
        {["Validade da proposta", "Prazo de entrega", "Condição de pagamento"].map((rotulo) => (
          <div key={rotulo}>
            <p className="text-sm print:text-[13px] font-bold text-ink">{rotulo}</p>
            <span className={cn("block h-6", branco)} />
          </div>
        ))}
      </section>

      {pedido.observacao && (
        <section className="py-4 print:py-3" data-observacao-documento>
          <p className={titulo}>Observação</p>
          <TextoCorrido texto={pedido.observacao} className="text-sm print:text-xs" />
        </section>
      )}

      <p className="pt-4 text-xs text-ink-muted break-inside-avoid" data-responder-para>
        Responder com o preço unitário, a validade da proposta e o prazo de entrega de cada item
        {pedido.comprador ? <> — aos cuidados de <strong className="text-ink">{pedido.comprador.nome}</strong></> : null}
        {/* Para onde responder: o contato de quem comprou; sem ele, o da empresa */}
        {contatoResposta && <>, pelo <span className="text-ink" data-contato-resposta>{contatoResposta}</span></>}.
      </p>
      </div>
  );

  return (
    <div className="bg-white text-ink print:text-[12px]" data-documento-pedido-compra>
      <CabecalhoDocumento empresa={empresa} rotulo="Pedido de compra" numero={pedido.numero} titulo="Pedido de compra" emitidoEm={pedido.emitidoEm} atributosNumero={{ "data-numero-pedido": true }} />

      <section className="grid grid-cols-1 md:grid-cols-3 gap-5 py-5 print:py-3.5 border-b border-surface-border break-inside-avoid">
        <div className="md:col-span-2 min-w-0" data-para-fornecedor>
          <p className={titulo}>Fornecedor</p>
          {f ? (
            <>
              <p className={DOC.destaque}>{f.nome}</p>
              {f.documento && <p className="text-xs text-ink-muted">{rotuloDocumento(f.documento)} {formatarCpfCnpj(f.documento)}</p>}
              {(f.telefone || f.email) && <p className="text-xs text-ink-muted [overflow-wrap:anywhere]"><EmPartes texto={[f.telefone ? formatarTelefone(f.telefone) : null, f.email].filter(Boolean).join(" · ")} /></p>}
            </>
          ) : (
            <p className="text-sm text-ink-muted">A definir</p>
          )}
        </div>
        <dl className="text-sm print:text-xs space-y-1 md:border-l md:border-surface-border md:pl-5" data-dados-documento>
          {pedido.prazoNecessario && <div className="flex justify-between gap-3"><dt className="text-ink-muted whitespace-nowrap">Necessário até</dt><dd className="font-medium text-right" data-prazo-documento>{formatarData(pedido.prazoNecessario)}</dd></div>}
          {origemTxt && <div className="flex justify-between gap-3"><dt className="text-ink-muted whitespace-nowrap">Referente a</dt><dd className="font-medium text-right [overflow-wrap:anywhere]" data-origem-documento>{origemTxt}</dd></div>}
        </dl>
      </section>

      <section className="py-5 print:py-3.5 break-inside-auto">
        <p className={titulo}>Itens para cotação</p>
        <div className="overflow-x-auto print:overflow-visible">
          <table className={DOC.tabela} data-tabela-planilha data-itens-documento>
            {/* Celular: a unidade vai junto da quantidade; as colunas em branco são para preencher no papel */}
            <thead className="[display:table-header-group]">
              <tr className={DOC.cabecalho}>
                <th scope="col" className={cn(th, "text-right w-8 print:w-7")}>#</th>
                <th scope="col" className={cn(th, "text-left")}>Descrição</th>
                <th scope="col" className={cn(th, "text-right w-24 print:w-[4.75rem]")}>Quantidade</th>
                <th scope="col" className={cn(th, "hidden sm:table-cell text-left w-16 print:w-14")}>Unidade</th>
                <th scope="col" className={cn(th, "hidden sm:table-cell text-left w-36 print:w-[7.25rem] whitespace-nowrap")} data-coluna-fornecedor>Preço unitário (R$)</th>
                <th scope="col" className={cn(th, "hidden sm:table-cell text-left w-28 print:w-[6.75rem] whitespace-nowrap")} data-coluna-fornecedor>Prazo de entrega</th>
              </tr>
            </thead>
            <CorpoTabela colunas={6} fecho={curta && pedido.itens.length > 0 && <div className="pt-4 print:pt-3">{fechamento}</div>} partir={linhaLonga(pedido.itens.at(-1)?.descricao)} linhas={pedido.itens.map((it, i) => (
                <tr key={i} className={cn(DOC.linha, DOC.zebra(i), quebraDaLinha(it.descricao))} data-linha-item>
                  <td className={cn(td, "text-right text-ink-subtle tabular-nums")}>{i + 1}</td>
                  <td className={cn(td, "text-ink [overflow-wrap:anywhere]")}>
                    {it.descricao}
                  </td>
                  <td className={cn(td, "text-right tabular-nums whitespace-nowrap")} data-qtd>{qtds[i]}{it.unidade && <span className="sm:hidden"> {it.unidade}</span>}</td>
                  <td className={cn(td, "hidden sm:table-cell text-ink-muted")}>{it.unidade}</td>
                  <td className={cn(td, "hidden sm:table-cell")}><span className={cn("block h-4", branco)} /></td>
                  <td className={cn(td, "hidden sm:table-cell")}><span className={cn("block h-4", branco)} /></td>
                </tr>
              ))} />
          </table>
        </div>
      </section>

      {(!curta || pedido.itens.length === 0) && fechamento}
      <RodapeDocumento empresa={empresa} documento={`Pedido de compra Nº ${pedido.numero}`} />
    </div>
  );
}
