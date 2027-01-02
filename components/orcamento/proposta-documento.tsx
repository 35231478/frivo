import { rotuloValorNoDocumento } from "@/lib/orcamentos/valor-da-negociacao";
import { linhaLonga, TextoCorrido } from "@/components/documento/texto-corrido";
import { rotuloDiaCurto, textoVigencia } from "@/lib/orcamentos/recorrencia";
import { formatarCpfCnpj, formatarData, formatarMoeda, formatarTelefone, aplicarVariaveis } from "@/lib/utils";
import { Fragment } from "react";
import { FaixaDaTabela, ItemNoDocumento, LinhasDoTotal, type ItemDoc } from "@/components/orcamento/orcamento-documento";
import { Assinatura, CondicoesEAssinatura, FolhaOrcamento, QuadroDoCliente, TabelaDeEquipamentos, type Condicao, type EmpresaDoOrcamento } from "@/components/orcamento/folha-orcamento";
import { linhasComFaixas } from "@/lib/orcamentos/grupos";
import { emVirgulas, textoDoAtendimento, textoDasVisitas } from "@/lib/orcamentos/condicoes-do-documento";
import { agruparEquipamentos, type EquipamentoDoDocumento } from "@/lib/orcamentos/equipamentos-do-documento";
import { formatarQtd } from "@/lib/estoque/regras";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { registroCompletoRt } from "@/lib/rt/registro";
import { destinatarioOrcamento, numeroFormalOrcamento, type ContatoPara, type UnidadePara } from "@/lib/orcamentos/proposta";
import { semCepSolto } from "@/components/documento/timbre-empresa";
import { CorpoTabela } from "@/components/documento/estilo-documento";
import { rotuloDocumento } from "@/lib/documento";
import { rotuloVisitas } from "@/lib/contratos/frequencia-visitas";
import { rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";

export interface PropostaDocumentoProps {
  orcamento: {
    codigo: string;
    nome: string;
    status: string;
    descricao?: string | null;
    validadeEm?: Date | string | null;
    criadoEm: Date | string;
    assinadoEm?: Date | string | null;
    assinadoPor?: string | null;
    assinadoCpf?: string | null;
    assinaturaUrl?: string | null;
    valorMensal?: unknown;
    frequenciaContrato?: string | null;
    intervaloContrato?: number | null;
    intervaloVisitas?: number | null;
    diaExecucao?: number | null;
    dataInicioContrato?: Date | string | null;
    vigenciaMeses?: number | null;
    dataFimContrato?: Date | string | null;
    condicaoPagamento?: string | null;
    diaFaturamento?: number | null;
    diaVencimentoContrato?: number | null;
    exigePcAntesNf?: boolean;
    artNumero?: string | null;
    termoReferencia?: string | null;
    visitasPorPeriodo?: number | null;
    prazoEmergencial?: number | null;
    prazoNormal?: number | null;
    horarioAtendimento?: string | null;
    servicos: ItemDoc[];
    unidade?: UnidadePara | null;
    contatoCliente?: ContatoPara | null;
    /** Quem vende assina à esquerda; sem vendedor escolhido, quem fez a proposta */
    vendedor?: { nome: string } | null;
    criadoPor?: { nome: string } | null;
  };
  empresa: EmpresaDoOrcamento & {
    nome: string;
    nomeFantasia?: string | null;
    cnpj: string;
    email?: string | null;
    telefone?: string | null;
    logo?: string | null;
    endereco?: string | null;
    numero?: string | null;
    bairro?: string | null;
    cidade?: string | null;
    estado?: string | null;
    cep?: string | null;
  };
  cliente: {
    nome: string;
    nomeFantasia?: string | null;
    cpfCnpj: string | null;
    email?: string | null;
    telefone?: string | null;
    endereco?: string | null;
    numero?: string | null;
    bairro?: string | null;
    cidade?: string | null;
    estado?: string | null;
    cep?: string | null;
  };
  responsavelTecnico?: { nome: string; crea?: string | null; formacao?: string | null; registroUf?: string | null; rnp?: string | null } | null;
  equipamentos?: readonly EquipamentoDoDocumento[];
  /** A página do cliente com os botões de resposta: as linhas de assinar só saem impressas */
  respondeNaTela?: boolean;
}

function n(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}

/**
 * A proposta de contrato de manutenção, no mesmo desenho do orçamento (components/orcamento/folha-orcamento.tsx): os
 * serviços sem preço por linha, a barra com o valor do período, os equipamentos cobertos e as condições do contrato. O que
 * não foi preenchido não aparece (nem "—").
 */
export function PropostaDocumento({ orcamento: o, empresa, cliente, responsavelTecnico, equipamentos = [], respondeNaTela = false }: PropostaDocumentoProps) {
  const freqLabel = o.frequenciaContrato ? rotuloPeriodicidade({ periodicidade: o.frequenciaContrato, intervaloMeses: o.intervaloContrato }) : null;
  const visitas = rotuloVisitas({ intervaloVisitas: o.intervaloVisitas });
  const vars: Record<string, string> = {
    cliente_nome: nomeExibido(cliente),
    valor_mensal: formatarMoeda(n(o.valorMensal)),
    vigencia: textoVigencia(o.vigenciaMeses),
    frequencia: freqLabel ?? "a definir",
    data_inicio: o.dataInicioContrato ? formatarData(o.dataInicioContrato) : "a definir",
    responsavel_tecnico: responsavelTecnico?.nome ?? "a definir",
    art_numero: o.artNumero ?? "a emitir",
  };
  const termo = o.termoReferencia ? aplicarVariaveis(o.termoReferencia, vars).trim() : "";
  const nome = nomeExibido(cliente), razao = cliente.nome.trim();
  const para = destinatarioOrcamento({ inscricaoEstadual: null, ...cliente }, o.unidade, o.contatoCliente, { doc: formatarCpfCnpj, tel: formatarTelefone });
  const contato = [para.aosCuidados, emVirgulas(para.contato)].filter(Boolean).join(", ");
  const inicio = o.dataInicioContrato && formatarData(o.dataInicioContrato), termino = o.dataFimContrato && formatarData(o.dataFimContrato);
  const vigencia = [vars.vigencia, inicio && termino ? `de ${inicio} a ${termino}` : inicio ? `a partir de ${inicio}` : termino && `até ${termino}`].filter(Boolean).join(", ");

  const condicoes: Condicao[] = [];
  const juntar = (rotulo: string, texto: string | null | undefined, valor?: React.ReactNode, atributos?: Record<string, string>) => { if (texto?.trim()) condicoes.push({ rotulo, texto, valor: valor ?? texto, atributos }); };
  juntar("Pagamento", [
    o.condicaoPagamento?.trim(), freqLabel && `cobrança ${freqLabel.toLocaleLowerCase("pt-BR")}`,
    o.diaFaturamento && `faturamento: ${rotuloDiaCurto(o.diaFaturamento)?.toLocaleLowerCase("pt-BR")}`, o.diaVencimentoContrato && `vencimento: ${rotuloDiaCurto(o.diaVencimentoContrato)?.toLocaleLowerCase("pt-BR")}`,
  ].filter(Boolean).join(", ").replace(/^./, (c) => c.toLocaleUpperCase("pt-BR")), undefined, { "data-pagamento-proposta": "" });
  juntar("Visitas", textoDasVisitas(visitas ?? freqLabel, o.diaExecucao, o.visitasPorPeriodo), undefined, { "data-visitas-proposta": "" });
  juntar("Atendimento", textoDoAtendimento(o), undefined, { "data-atendimento-proposta": "" });
  juntar("Ped. de compra", o.exigePcAntesNf ? "Necessário antes da emissão da nota fiscal" : null);
  const rt = responsavelTecnico, registro = rt && emVirgulas(registroCompletoRt(rt, { ufUmaVez: true }) ?? "");
  juntar("Resp. técnico", rt?.nome, <>
    <p>{[rt?.nome, rt?.formacao?.trim(), registro].filter(Boolean).join(", ")}</p>
    {o.artNumero?.trim() && <p data-art>ART nº {o.artNumero.trim()}</p>}
  </>, { "data-rt-documento": "" });
  if (!rt) juntar("ART nº", o.artNumero);

  const aprovada = o.status === "APROVADO" || o.status === "CONVERTIDA";
  const assinatura = (
    <div data-aprovacao-proposta>
      <Assinatura vendedor={o.vendedor?.nome ?? o.criadoPor?.nome} empresa={empresa.nomeFantasia?.trim() || empresa.nome} cliente={nome} soNoPapel={respondeNaTela}
        aprovacao={aprovada ? { nome: o.assinadoPor, cpf: o.assinadoCpf, quando: o.assinadoEm, assinatura: o.assinaturaUrl } : null} />
    </div>
  );
  const grupos = agruparEquipamentos(equipamentos);

  return (
    <FolhaOrcamento empresa={empresa} tipo="Proposta" numero={numeroFormalOrcamento(o.codigo)} emitidoEm={o.criadoEm} cliente={nome} status={o.status}
      atributos={{ "data-documento-proposta": "" }} atributosNumero={{ "data-numero-proposta": "" }}>
      <QuadroDoCliente campos={[
        // QA-18: a razão social embaixo só quando é outra
        { rotulo: "Cliente", valor: <><b>{nome}</b>{razao !== nome && <span className="orc-apoio block" data-contratante-razao>{razao}</span>}</>, atributos: { "data-contratante": "" } },
        !!cliente.cpfCnpj?.trim() && { rotulo: rotuloDocumento(cliente.cpfCnpj), valor: formatarCpfCnpj(cliente.cpfCnpj) },
        !!(para.unidade || para.endereco) && { rotulo: "Local", valor: <>{para.unidade}{para.unidade && para.endereco && ", "}{para.endereco && semCepSolto(emVirgulas(para.endereco))}</> },
        !!contato && { rotulo: "Contato", valor: contato },
        { rotulo: "Vigência", valor: vigencia, atributos: { "data-vigencia-proposta": "" } },
        !!o.validadeEm && { rotulo: "Válido até", valor: <b>{formatarData(o.validadeEm)}</b>, atributos: { "data-validade-documento": "" } },
      ]} />

      <section data-objeto-documento>
        <h2>{o.nome}</h2>
        {o.descricao?.trim() && o.descricao.trim() !== o.nome.trim() && <TextoCorrido texto={o.descricao} />}
      </section>

      <table className="orc-tabela" data-escopo-proposta>
        {o.servicos.length > 0 && <thead><tr><th scope="col">Serviço</th><th scope="col" className="orc-n">Quantidade</th></tr></thead>}
        <CorpoTabela colunas={2} partir={linhaLonga(o.servicos.at(-1)?.descricao, o.servicos.at(-1)?.observacao)}
          linhas={linhasComFaixas(o.servicos, () => 0).map(({ item: s, faixas }, i) => (
            <Fragment key={i}>
              {faixas.map((f) => <FaixaDaTabela key={f.nivel} nome={f.nome} colunas={2} ambiente={f.nivel === "ambiente"} data-faixa-grupo={f.nivel} />)}
              <tr className={linhaLonga(s.descricao, s.observacao) ? "orc-longa" : undefined} data-linha-item>
                <td><ItemNoDocumento item={s} materiais={[]} /></td>
                <td className="orc-n" data-qtd>{formatarQtd(n(s.quantidade))}</td>
              </tr>
            </Fragment>
          ))}
          linhaTotal={<LinhasDoTotal rotulo={rotuloValorNoDocumento({ periodicidade: o.frequenciaContrato, intervaloMeses: o.intervaloContrato })} valor={n(o.valorMensal)} colunas={2} atributos={{ "data-valor-mensal": "" }} />} />
      </table>

      {grupos.length > 0 && <TabelaDeEquipamentos titulo="Equipamentos cobertos" grupos={grupos} comLetra={false} atributos={{ "data-equipamentos-proposta": "" }} />}

      {termo && <section data-termo-proposta><h2>Termo de referência</h2><TextoCorrido texto={termo} /></section>}

      {condicoes.length > 0 ? <CondicoesEAssinatura condicoes={condicoes} assinatura={assinatura} atributos={{ "data-condicoes-proposta": "" }} /> : assinatura}
    </FolhaOrcamento>
  );
}
