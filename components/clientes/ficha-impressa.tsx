import { CorpoTabela, Dado, DOC } from "@/components/documento/estilo-documento";
import { TextoCorrido } from "@/components/documento/texto-corrido";
import { semCepSolto } from "@/components/documento/timbre-empresa";
import type { ObraEntregueDaFicha } from "@/components/clientes/ficha-cliente";
import { emOrdem, enderecoEmUmaLinha, secoesDaFicha, type ClienteDaFicha, type ContatoDaFicha, type EnderecoDaFicha } from "@/lib/clientes/ficha";
import { LABELS_SITUACAO_GARANTIA } from "@/lib/equipamento-garantia";
import { cn, formatarTelefone } from "@/lib/utils";

const dia = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
/** Com "CEP 78000-000": o cadastro antigo guarda só os números */
const endereco = (texto: string) => semCepSolto(texto.replace(/CEP (\d{5})(\d{3})$/, "CEP $1-$2"));
const SECAO = cn(DOC.secao, "border-b border-surface-border last-of-type:border-0");

/** O corpo da ficha do cliente no papel: as mesmas seções da tela, com contatos, locais e obras em tabela */
export function FichaImpressa({ cliente, locais, contatos, obras }: {
  cliente: ClienteDaFicha & { telefone?: string | null; celular?: string | null; email?: string | null }; locais: EnderecoDaFicha[]; contatos: ContatoDaFicha[]; obras: ObraEntregueDaFicha[];
}) {
  const observacoes = cliente.observacoes?.trim();
  // Os meios de contato do próprio cadastro: na tela, em "Dados do cliente"
  const doCadastro = [["Telefone", cliente.telefone && formatarTelefone(cliente.telefone)], ["Celular", cliente.celular && formatarTelefone(cliente.celular)], ["E-mail", cliente.email]]
    .flatMap(([rotulo, valor]) => (rotulo && valor?.trim() ? [{ rotulo, valor: valor.trim() }] : []));
  return (
    <>
      {secoesDaFicha(cliente).map((s) => (
        <section key={s.id} className={cn(SECAO, "break-inside-avoid")} data-ficha-secao={s.id}>
          <h2 className={DOC.titulo}>{s.titulo}</h2>
          <dl className={cn("grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2", DOC.texto)}>
            {[...s.linhas, ...(s.id === "identificacao" ? doCadastro : [])].map((l) => (
              // O nome e o endereço ocupam a linha toda; o resto, dois por linha
              <Dado key={l.rotulo} rotulo={l.rotulo} className={l.valor.length > 45 ? "sm:col-span-2" : undefined}>{l.rotulo === "Endereço" ? endereco(l.valor) : l.valor}</Dado>
            ))}
          </dl>
        </section>
      ))}
      <Tabela id="contatos" titulo="Contatos" colunas={[["Nome"], ["Cargo"], ["Telefone", "w-px whitespace-nowrap"], ["E-mail"]]}
        linhas={emOrdem(contatos).map((c) => [c.nome + (c.principal ? " (principal)" : ""), c.cargo, telefones(c), c.email])} />
      <Tabela id="locais" titulo="Locais" colunas={[["Nome"], ["Endereço"], ["Telefone", "w-px whitespace-nowrap"]]}
        linhas={emOrdem(locais).map((l) => [l.nome + (l.principal ? " (principal)" : ""), endereco(enderecoEmUmaLinha(l)), l.telefone ? formatarTelefone(l.telefone) : null])} />
      <Tabela id="obras" titulo="Obras entregues" colunas={[["Número", "w-px whitespace-nowrap"], ["Obra"], ["Entrega", "w-px"], ["Garantia até", "w-px whitespace-nowrap"], ["Garantia"]]}
        linhas={obras.map((o) => [o.numero, o.titulo, dia(o.dataEntrega), o.garantiaAte ? dia(o.garantiaAte) : null, o.situacaoGarantia ? LABELS_SITUACAO_GARANTIA[o.situacaoGarantia] : null])} />
      {observacoes && (
        <section className={SECAO} data-ficha-secao="observacoes">
          <h2 className={DOC.titulo}>Observações</h2>
          <TextoCorrido texto={observacoes} className={cn("[overflow-wrap:anywhere] leading-relaxed", DOC.texto)} />
        </section>
      )}
    </>
  );
}

/** Telefone e WhatsApp; iguais, uma vez só */
function telefones(c: ContatoDaFicha) {
  const [tel, zap] = [c.telefone, c.whatsapp].map((t) => (t?.trim() ? formatarTelefone(t.trim()) : ""));
  if (!zap || zap === tel) return tel;
  return <>{tel && <span className="block">{tel}</span>}<span className="block">{zap} (WhatsApp)</span></>;
}

/** Sem linhas, a seção não sai: a ficha só mostra o que está preenchido */
function Tabela({ id, titulo, colunas, linhas }: { id: string; titulo: string; colunas: readonly (readonly [nome: string, largura?: string])[]; linhas: React.ReactNode[][] }) {
  if (linhas.length === 0) return null;
  // A coluna que ninguém preencheu também não sai
  const usadas = colunas.map((c, n) => ({ nome: c[0], largura: c[1], n })).filter(({ n }) => linhas.some((l) => l[n]));
  return (
    <section className={SECAO} data-ficha-secao={id}>
      <h2 className={DOC.titulo}>{titulo}</h2>
      <div className="overflow-x-auto print:overflow-visible">
        <table className={DOC.tabela}>
          <thead className="[display:table-header-group]"><tr className={DOC.cabecalho}>{usadas.map(({ nome, largura }) => <th key={nome} scope="col" className={cn(DOC.th, "text-left", largura)}>{nome}</th>)}</tr></thead>
          <CorpoTabela colunas={usadas.length} linhas={linhas.map((celulas, i) => (
            <tr key={i} className={cn(DOC.linha, DOC.zebra(i), "break-inside-avoid")}>
              {usadas.map(({ largura, n }) => <td key={n} className={cn(DOC.td, largura?.includes("w-px") ? "whitespace-nowrap tabular-nums" : "[overflow-wrap:anywhere]")}>{celulas[n]}</td>)}
            </tr>
          ))} />
        </table>
      </div>
    </section>
  );
}
