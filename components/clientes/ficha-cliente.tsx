import { Building2, DollarSign, FileText, MapPin, Receipt, ShieldCheck, Users, Wallet } from "lucide-react";
import { FormSection } from "@/components/ui/form-field";
import { COR_SITUACAO_GARANTIA, LABELS_SITUACAO_GARANTIA, type SituacaoGarantia } from "@/lib/equipamento-garantia";
import {
  emOrdem, meiosDoContato, secoesDaFicha,
  type ClienteDaFicha, type ContatoDaFicha, type EnderecoDaFicha,
} from "@/lib/clientes/ficha";
import { enderecosIguais } from "@/lib/clientes/endereco-principal";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { rotuloDoCentro } from "@/lib/financeiro/centros-custo";

const ICONE: Record<string, React.ReactNode> = {
  identificacao: <Building2 className="w-3.5 h-3.5" />,
  endereco: <MapPin className="w-3.5 h-3.5" />,
  fiscal: <Receipt className="w-3.5 h-3.5" />,
  comercial: <DollarSign className="w-3.5 h-3.5" />,
  cobranca: <Wallet className="w-3.5 h-3.5" />,
  fornecedor: <Wallet className="w-3.5 h-3.5" />,
};

/**
 * "Dados" da ficha em CONSULTA: o cadastro como texto, nas mesmas seções da edição, só com o que está
 * preenchido. Contatos em lista; os locais ficam na aba Locais. Mudar é pelo "Editar".
 */
/** Projetos O-5 (PR C): a obra entregue e a garantia dela (a seção "Obras entregues") */
export interface ObraEntregueDaFicha { id: string; numero: string; titulo: string; dataEntrega: string; garantiaAte: string | null; situacaoGarantia: SituacaoGarantia | null }

const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** A categoria e o centro de custo que as compras do fornecedor já sugerem */
export interface PadraoDaFicha { categoriaPadrao?: { nome: string } | null; centroCustoPadrao?: { nome: string; codigo?: string | null } | null }

export function FichaCliente({ cliente, layoutField = false, padraoFornecedor }: {
  padraoFornecedor?: PadraoDaFicha | null;
  cliente: ClienteDaFicha & { contatosCliente?: ContatoDaFicha[]; obrasEntregues?: ObraEntregueDaFicha[]; unidades?: EnderecoDaFicha[] };
  /** Na Geral igual ao Field, os contatos (coluna da direita) e as observações (Dados do cliente) já estão à vista */
  layoutField?: boolean;
}) {
  // Na Geral, o nome e o documento estão em Dados do cliente e o endereço, no local que tem o mesmo (linha 113)
  const secoes = secoesDaFicha(cliente, layoutField ? { nomeEDocumento: true, endereco: (cliente.unidades ?? []).some((u) => enderecosIguais(u, cliente)) } : {});
  const contatos = emOrdem(cliente.contatosCliente ?? []);
  // Identificação e endereço principal primeiro; depois os contatos; depois o resto (fiscal, comercial, cobrança)
  const topo = secoes.filter((x) => x.id === "identificacao" || x.id === "endereco");
  const resto = secoes.filter((x) => !topo.includes(x));
  const observacoes = cliente.observacoes?.trim();
  const padrao = [
    { rotulo: "Categoria padrão", valor: padraoFornecedor?.categoriaPadrao?.nome ?? "" },
    { rotulo: "Centro de custo padrão", valor: padraoFornecedor?.centroCustoPadrao ? rotuloDoCentro(padraoFornecedor.centroCustoPadrao) : "" },
  ].filter((l) => l.valor);

  return (
    <>
      {topo.map((x) => <Secao key={x.id} id={x.id} titulo={x.titulo} linhas={x.linhas} />)}

      {!layoutField && <FormSection title="Contatos" icon={<Users className="w-3.5 h-3.5" />}>
        {contatos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum contato cadastrado." data-ficha-vazio="contatos" />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2" data-ficha-contatos>
            {contatos.map((c) => (
              <li key={c.id} className="rounded-lg border border-surface-border px-4 py-3" data-ficha-contato={c.id}>
                <p className="text-sm font-semibold text-ink flex items-center gap-2 flex-wrap">
                  {c.nome}
                  {c.cargo && <span className="text-xs font-normal text-ink-muted">{c.cargo}</span>}
                  {c.principal && <span className="text-[10px] font-semibold uppercase tracking-wider text-acento bg-acento-claro rounded px-1.5 py-0.5">Principal</span>}
                </p>
                {meiosDoContato(c).length > 0 && <p className="text-sm text-ink-muted mt-0.5 break-words">{meiosDoContato(c).join(" · ")}</p>}
              </li>
            ))}
          </ul>
        )}
      </FormSection>}

      {resto.map((s) => <Secao key={s.id} id={s.id} titulo={s.titulo} linhas={s.linhas} />)}

      {padrao.length > 0 && <Secao id="fornecedor" titulo="Padrão das compras" linhas={padrao} />}

      {!!cliente.obrasEntregues?.length && (
        <FormSection title="Obras entregues" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
          <ul className="divide-y divide-surface-border" data-ficha-obras-entregues>
            {cliente.obrasEntregues.map((o) => (
              <li key={o.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-ficha-obra={o.numero}>
                <LinkSePode href={`/projetos/${o.id}`} className="font-semibold text-acento hover:underline tabular-nums">{o.numero}</LinkSePode>
                <span className="text-ink min-w-0 break-words">{o.titulo}</span>
                <span className="text-ink-muted tabular-nums">Entregue em {dataBR(o.dataEntrega)}</span>
                {o.garantiaAte && <span className="text-ink-muted tabular-nums" data-garantia-obra>Garantia até {dataBR(o.garantiaAte)}</span>}
                {o.situacaoGarantia && (
                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${COR_SITUACAO_GARANTIA[o.situacaoGarantia]}`} data-situacao-garantia={o.situacaoGarantia}>
                    {LABELS_SITUACAO_GARANTIA[o.situacaoGarantia]}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </FormSection>
      )}

      {observacoes && !layoutField && (
        <FormSection title="Observações" icon={<FileText className="w-3.5 h-3.5" />}>
          <p className="text-sm text-ink whitespace-pre-wrap break-words" data-observacoes-ficha>{observacoes}</p>
        </FormSection>
      )}
    </>
  );
}

function Secao({ id, titulo, linhas }: { id: string; titulo: string; linhas: { rotulo: string; valor: string }[] }) {
  return (
    <FormSection title={titulo} icon={ICONE[id]}>
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2" data-ficha-secao={id}>
        {linhas.map((l) => (
          <div key={l.rotulo} className="min-w-0">
            <dt className="text-xs text-ink-muted">{l.rotulo}</dt>
            <dd className="text-sm text-ink break-words">{l.valor}</dd>
          </div>
        ))}
      </dl>
    </FormSection>
  );
}
