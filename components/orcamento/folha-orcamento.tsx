import "./folha-orcamento.css";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { MarcaCancelado } from "@/components/orcamento/marca-cancelado";
import { nomeDaFolha, semCepSolto, textoCss, type EmpresaDocumento } from "@/components/documento/timbre-empresa";
import { LINHA_LONGA } from "@/components/documento/texto-corrido";
import { coresDoDocumento } from "@/lib/documento-cor";
import { timbreEmpresa } from "@/lib/orcamentos/proposta";
import { textoDoGrupo, type GrupoDeEquipamentos } from "@/lib/orcamentos/equipamentos-do-documento";
import { emVirgulas } from "@/lib/orcamentos/condicoes-do-documento";
import { textoCpfDeQuemAssinou } from "@/lib/publico/cpf-de-quem-assinou";
import { neutro } from "@/lib/ui/tokens";
import { formatarCpfCnpj, formatarData, formatarTelefone } from "@/lib/utils";

/**
 * O DESENHO ÚNICO do orçamento, da venda e da proposta de contrato, aprovado em 02/01/2027: cabeçalho, quadro do cliente,
 * condições, assinatura e fotos. O documento inteiro vale para o PDF, a impressão e o link do cliente. Os espaços e as
 * cores estão em folha-orcamento.css. Os outros documentos (OS, fatura, recibo) seguem com o timbre de sempre.
 */
export type EmpresaDoOrcamento = EmpresaDocumento & {
  /** O registro da empresa no CREA (Dados da empresa), opcional */
  registroCrea?: string | null;
  configuracao?: { portalCorPrimaria?: string | null } | null;
};

const curto = (v: string, max: number) => (v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v);
/** "CREA 12345/D-GO": com ou sem a sigla no cadastro, ela sai uma vez */
const textoDoCrea = (v: string | null | undefined) => { const c = (v ?? "").trim(); return !c ? null : /^crea/i.test(c) ? c : `CREA ${c}`; };

/** O papel: a margem do documento e, da 2ª folha em diante, o cabeçalho curto com a empresa, o número e o cliente */
function Papel({ folha, empresa, documento, cliente, cor }: { folha: string; empresa: string; documento: string; cliente: string; cor: string }) {
  const topo = `font: 600 9.5pt "Source Sans 3", sans-serif; color: ${cor}; border-bottom: 2.5px solid ${cor}; vertical-align: bottom; padding-bottom: 5px; margin-bottom: 12px; width: 50%;`;
  const pe = `font: 8.5pt "Source Sans 3", sans-serif; color: ${neutro.secundario};`;
  const vazio = "content: none; border: 0;";
  return (
    <style data-cabecalho-das-folhas>{`@page ${folha} { size: A4; margin: 22mm 12mm 15mm; @top-left { content: "${textoCss(curto(empresa, 50))}"; text-align: left; ${topo} } @top-right { content: "${textoCss(`${documento}, ${curto(cliente, 34)}`)}"; text-align: right; ${topo} } @bottom-left { content: "${textoCss(documento)}"; text-align: left; ${pe} } @bottom-right { content: "Página " counter(page) " de " counter(pages); text-align: right; white-space: nowrap; ${pe} } }
@page ${folha}:first { margin-top: 10mm; @top-left { ${vazio} } @top-right { ${vazio} } }
@media print { [data-folha="${folha}"] { page: ${folha}; } }`}</style>
  );
}

export function FolhaOrcamento({ empresa, tipo, numero, emitidoEm, cliente, status, atributos, atributosNumero, children }: {
  empresa: EmpresaDoOrcamento;
  tipo: "Orçamento" | "Venda" | "Proposta";
  numero: string; emitidoEm: Date | string; cliente: string; status: string;
  atributos?: Record<string, string | boolean>; atributosNumero?: Record<string, string | boolean>;
  children: ReactNode;
}) {
  const { cor, faixa, linha } = coresDoDocumento(empresa.configuracao?.portalCorPrimaria);
  const timbre = timbreEmpresa(empresa, { doc: formatarCpfCnpj, tel: formatarTelefone });
  const documentos = [emVirgulas(timbre.documentos), textoDoCrea(empresa.registroCrea)].filter(Boolean).join(", ");
  const folha = nomeDaFolha(numero);
  const estilo = { "--orc-cor": cor, "--orc-faixa": faixa, "--orc-linha": linha, "--orc-texto": neutro.texto, "--orc-apoio": neutro.secundario } as CSSProperties;
  return (
    <div className="orc" style={estilo} data-folha={folha} {...atributos}>
      <Papel folha={folha} empresa={timbre.titulo} documento={`${tipo} ${numero}`} cliente={cliente} cor={cor} />
      <MarcaCancelado status={status} />
      <header className="orc-cabecalho" data-timbre>
        {empresa.logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={empresa.logo} alt={`Logo ${timbre.titulo}`} data-logo-empresa />
        )}
        <div className="orc-empresa">
          <p className="orc-empresa-nome" data-timbre-nome>{timbre.titulo}</p>
          {timbre.razaoSocial && <p data-timbre-razao>{timbre.razaoSocial}</p>}
          {documentos && <p data-timbre-documentos>{documentos}</p>}
          {timbre.endereco && <p>{semCepSolto(emVirgulas(timbre.endereco))}</p>}
          {timbre.contato && <p data-timbre-contato>{emVirgulas(timbre.contato)}</p>}
        </div>
        <div className="orc-numero" data-identificacao-documento>
          <p className="orc-numero-tipo" data-rotulo-documento>{tipo}</p>
          <strong data-numero-documento {...atributosNumero}>{numero}</strong>
          <p data-emissao-documento>Emitido em {formatarData(emitidoEm)}</p>
        </div>
      </header>
      {children}
    </div>
  );
}

export interface CampoDoQuadro { rotulo: string; valor: ReactNode; atributos?: Record<string, string | boolean>; inteiro?: boolean }

/** Só os campos preenchidos, dois por linha; o que sobra no fim e os equipamentos ocupam a linha inteira */
export function QuadroDoCliente({ campos }: { campos: (CampoDoQuadro | false | null | undefined)[] }) {
  const cheios = campos.filter((c): c is CampoDoQuadro => !!c);
  const aos = cheios.filter((c) => !c.inteiro).length;
  return (
    <dl className="orc-quadro" data-quadro-cliente>
      {cheios.map((c, i) => (
        <Fragment key={c.rotulo}>
          <dt>{c.rotulo}</dt>
          <dd className={c.inteiro || (i === aos - 1 && aos % 2 === 1) ? "orc-inteiro" : undefined} {...c.atributos}>{c.valor}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** "A  Split hi-wall 12.000 BTU/h, R-32, 220 V (5), Consultório 1 a 5" */
export const ListaDeGrupos = ({ grupos }: { grupos: readonly GrupoDeEquipamentos[] }) => (
  <>{grupos.map((g) => <span key={g.letra} className="block" data-grupo-equipamento={g.letra}><span className="orc-letra">{g.letra}</span> {textoDoGrupo(g)}</span>)}</>
);

export function TabelaDeEquipamentos({ titulo, grupos, comLetra, atributos }: { titulo: string; grupos: readonly GrupoDeEquipamentos[]; comLetra: boolean; atributos: Record<string, string | boolean> }) {
  return (
    <section {...atributos}>
      <h2>{titulo} ({grupos.reduce((s, g) => s + g.ids.length, 0)})</h2>
      <table className="orc-tabela" style={{ marginTop: 0 }}>
        <thead><tr>{comLetra && <th scope="col" className="orc-c">Equip.</th>}<th scope="col" style={{ width: "45%" }}>Equipamento</th><th scope="col">Ambiente</th><th scope="col" className="orc-n">Qtd.</th></tr></thead>
        <tbody>
          {grupos.map((g) => (
            <tr key={g.letra} data-grupo-equipamento={g.letra}>
              {comLetra && <td className="orc-c"><span className="orc-letra">{g.letra}</span></td>}<td>{g.nome}</td><td>{g.onde}</td><td className="orc-n">{g.ids.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** `texto`: o tamanho do que está escrito, para a condição longa poder passar de uma folha para a outra */
export interface Condicao { rotulo: string; valor: ReactNode; texto: string; atributos?: Record<string, string | boolean> }

const ListaDeCondicoes = ({ linhas, primeiras }: { linhas: Condicao[]; primeiras: boolean }) => (
  <dl className={`orc-condicoes${primeiras ? " orc-primeiras" : ""}`}>
    {linhas.map((c) => (
      <Fragment key={c.rotulo}><dt>{c.rotulo}</dt><dd className={c.texto.length > LINHA_LONGA ? "orc-longa" : undefined} {...c.atributos}>{c.valor}</dd></Fragment>
    ))}
  </dl>
);

/** As condições e a assinatura: ela sai sempre na folha das duas últimas condições, nunca sozinha */
export function CondicoesEAssinatura({ condicoes, assinatura, atributos }: { condicoes: Condicao[]; assinatura: ReactNode; atributos: Record<string, string | boolean> }) {
  const cabem = condicoes.slice(-2).reduce((s, c) => s + c.texto.length, 0) <= LINHA_LONGA ? 2 : condicoes.at(-1)!.texto.length <= LINHA_LONGA ? 1 : 0;
  const juntas = condicoes.length <= 2 && cabem === 2 ? condicoes.length : cabem;
  const antes = condicoes.slice(0, condicoes.length - juntas), finais = condicoes.slice(condicoes.length - juntas);
  return (
    <section {...atributos}>
      {antes.length > 0 && <><h2>Condições</h2><ListaDeCondicoes linhas={antes} primeiras /></>}
      <div className={finais.length ? "orc-junto" : undefined} data-bloco>
        {!antes.length && <h2>Condições</h2>}
        {finais.length > 0 && <ListaDeCondicoes linhas={finais} primeiras={!antes.length} />}
        {assinatura}
      </div>
    </section>
  );
}

export interface Aprovacao { nome?: string | null; cpf?: string | null; quando?: Date | string | null; assinatura?: string | null; atributos?: Record<string, string | boolean> }

/**
 * À esquerda quem vende; à direita o "De acordo" em branco ou quem aprovou, na mesma altura: aprovar não muda as folhas.
 * `soNoPapel`: a página do cliente com os botões de resposta. Ele aprova ali, e as linhas de assinar só saem impressas.
 */
export function Assinatura({ vendedor, empresa, cliente, aprovacao, soNoPapel }: { vendedor?: string | null; empresa: string; cliente: string; aprovacao?: Aprovacao | null; soNoPapel?: boolean }) {
  return (
    <div className={soNoPapel ? "orc-assinatura orc-so-no-papel" : "orc-assinatura"} data-assinatura-documento>
      <div className="orc-vendedor" data-vendedor-documento>
        <div className="orc-assinar"><b>{vendedor?.trim() || empresa}</b></div>
        {vendedor?.trim() && <p className="orc-apoio">{empresa}</p>}
      </div>
      {aprovacao ? (
        <div className="orc-aceite orc-aprovado" data-aprovado-documento {...aprovacao.atributos}>
          <div>
            <p className="orc-aceite-titulo">Aprovado pelo cliente</p>
            {aprovacao.nome && <p>{aprovacao.nome}</p>}
            <p className="orc-apoio">{[aprovacao.cpf && `CPF ${textoCpfDeQuemAssinou(aprovacao.cpf)}`, aprovacao.quando && formatarData(aprovacao.quando, "dd/MM/yyyy 'às' HH:mm")].filter(Boolean).map((t, i) => (
              <span key={i}>{i > 0 && ", "}<span className="whitespace-nowrap">{t}</span></span>
            ))}</p>
          </div>
          {aprovacao.assinatura && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={aprovacao.assinatura} alt="Assinatura" />
          )}
        </div>
      ) : (
        <div className="orc-aceite" data-de-acordo>
          <p className="orc-aceite-titulo">De acordo, {cliente}</p>
          <div className="orc-aceite-campos">
            <p className="orc-assinar orc-apoio">Nome, cargo e assinatura</p>
            <p className="orc-assinar orc-apoio">Data</p>
          </div>
        </div>
      )}
    </div>
  );
}
