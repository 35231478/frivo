import { textoCpfDeQuemAssinou } from "@/lib/publico/cpf-de-quem-assinou";
import { rotuloValorNoDocumento } from "@/lib/orcamentos/valor-da-negociacao";
import { quebraDaLinha, TextoCorrido } from "@/components/documento/texto-corrido";
import { MarcaCancelado } from "@/components/orcamento/marca-cancelado";
import { rotuloDiaCurto, textoVigencia } from "@/lib/orcamentos/recorrencia";
import {
  formatarCpfCnpj, formatarData, formatarMoeda, formatarTelefone,
  aplicarVariaveis,
} from "@/lib/utils";
import { Fragment } from "react";
import { FaixaDoDocumento, TextoItemDocumento, type ItemDoc } from "@/components/orcamento/orcamento-documento";
import { linhasComFaixas } from "@/lib/orcamentos/grupos";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { rotuloRt } from "@/lib/rt/registro";
import { enderecoEmLinha, numeroFormalOrcamento, quantidadesAlinhadas } from "@/lib/orcamentos/proposta";
import { CabecalhoDasFolhas, nomeDaFolha, CabecalhoDocumento, EmPartes, RodapeDocumento, semCepSolto } from "@/components/documento/timbre-empresa";
import { DOC, ValorTotal } from "@/components/documento/estilo-documento";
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
  };
  empresa: {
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
  equipamentos?: { id: string; rotulo: string }[];
}

function n(v: unknown): number {
  return typeof v === "number" ? v : Number(v ?? 0);
}

const TITULO = DOC.titulo;
const SECAO = `${DOC.secao} border-b border-surface-border`;

/** "Em até 4 horas" (o campo guarda horas) */
const horas = (h: number) => `Em até ${h} ${h === 1 ? "hora" : "horas"}`;

/**
 * A proposta de contrato de manutenção: o cabeçalho e o rodapé únicos dos documentos, e as seções em sequência. Sem capa
 * nem uma página por seção: a proposta curta cabe em uma folha, e o que não foi preenchido não aparece (nem "—").
 */
export function PropostaDocumento({ orcamento: o, empresa, cliente, responsavelTecnico, equipamentos = [] }: PropostaDocumentoProps) {
  const freqLabel = o.frequenciaContrato ? rotuloPeriodicidade({ periodicidade: o.frequenciaContrato, intervaloMeses: o.intervaloContrato }) : null;
  // Só quando alguém separou a visita da cobrança: a proposta de antes sai igual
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
  const endereco = enderecoEmLinha(cliente);
  const contato = [cliente.telefone && formatarTelefone(cliente.telefone), cliente.email].filter(Boolean).join(" · ");
  const qtds = quantidadesAlinhadas(o.servicos.map((s) => n(s.quantidade)));
  const condicoes = ([
    [visitas ? "Periodicidade da cobrança" : "Periodicidade", freqLabel],
    ["Periodicidade das visitas", visitas],
    ["Vigência", vars.vigencia],
    ["Início", o.dataInicioContrato ? formatarData(o.dataInicioContrato) : null],
    ["Término", o.dataFimContrato ? formatarData(o.dataFimContrato) : null],
    ["Visitas por período", o.visitasPorPeriodo ? String(o.visitasPorPeriodo) : null],
    ["Dia de execução", o.diaExecucao ? `Dia ${o.diaExecucao}` : null],
    ["Condição de pagamento", o.condicaoPagamento?.trim()],
    ["Dia de faturamento", rotuloDiaCurto(o.diaFaturamento)],
    ["Dia do vencimento", rotuloDiaCurto(o.diaVencimentoContrato)],
    ["Pedido de compra", o.exigePcAntesNf ? "Necessário antes da emissão da nota fiscal" : null],
    ["Responsável técnico", responsavelTecnico ? rotuloRt(responsavelTecnico) : null],
    ["ART nº", o.artNumero?.trim()],
  ] as [string, string | null | undefined][]).filter((l): l is [string, string] => !!l[1]);
  const atendimento = ([
    ["Emergencial", o.prazoEmergencial != null ? horas(o.prazoEmergencial) : null],
    ["Normal", o.prazoNormal != null ? horas(o.prazoNormal) : null],
    ["Horário de atendimento", o.horarioAtendimento?.trim()],
  ] as [string, string | null | undefined][]).filter((l): l is [string, string] => !!l[1]);
  const aprovada = o.status === "APROVADO" || o.status === "CONVERTIDA";

  const folha = nomeDaFolha(numeroFormalOrcamento(o.codigo));

  return (
    <div className="bg-white text-ink print:text-[12px]" data-documento-proposta data-folha={folha}>
      <CabecalhoDasFolhas empresa={empresa} documento={`Proposta Nº ${numeroFormalOrcamento(o.codigo)}`} cliente={nomeExibido(cliente)} folha={folha} />
      <MarcaCancelado status={o.status} />
      <CabecalhoDocumento empresa={empresa} rotulo="Proposta" numero={numeroFormalOrcamento(o.codigo)} titulo="Proposta de contrato de manutenção"
        emitidoEm={o.criadoEm} atributosNumero={{ "data-numero-proposta": true }}>
        {o.validadeEm && <p className="text-xs text-ink-muted" data-validade-documento>Válida até {formatarData(o.validadeEm)}</p>}
      </CabecalhoDocumento>

      <section className={`${SECAO} break-inside-avoid`} data-contratante>
        <h2 className={TITULO}>Contratante</h2>
        <p className={DOC.destaque}>{nomeExibido(cliente)}</p>
        {/* QA-18: a razão social embaixo só quando é outra (fantasia igual à razão: o nome uma vez) */}
        {cliente.nomeFantasia && cliente.nomeFantasia.trim() !== cliente.nome.trim() && <p className="text-xs text-ink-muted" data-contratante-razao>{cliente.nome}</p>}
        {cliente.cpfCnpj?.trim() && <p className="text-sm print:text-xs text-ink-muted">{rotuloDocumento(cliente.cpfCnpj)} {formatarCpfCnpj(cliente.cpfCnpj)}</p>}
        {endereco && <p className="text-sm print:text-xs text-ink-muted">{semCepSolto(endereco)}</p>}
        {contato && <p className="text-sm print:text-xs text-ink-muted [overflow-wrap:anywhere]"><EmPartes texto={contato} /></p>}
      </section>

      <section className={SECAO}>
        <h2 className={TITULO}>Objeto da proposta</h2>
        <p className={DOC.destaque}>{o.nome}</p>
        {o.descricao?.trim() && o.descricao.trim() !== o.nome.trim() && <TextoCorrido texto={o.descricao} className="text-sm print:text-xs mt-2" />}
        <div className={`mt-4 print:mt-3 ${DOC.presoAoDeCima}`}><ValorTotal rotulo={rotuloValorNoDocumento({ periodicidade: o.frequenciaContrato, intervaloMeses: o.intervaloContrato })} valor={formatarMoeda(n(o.valorMensal))} atributos={{ "data-valor-mensal": "" }} /></div>
      </section>

      {condicoes.length > 0 && (
        <section className={`${SECAO} break-inside-avoid`} data-condicoes-proposta>
          <h2 className={TITULO}>Condições do contrato</h2>
          <Linhas linhas={condicoes} />
        </section>
      )}

      {o.servicos.length > 0 && (
        <section className={SECAO} data-escopo-proposta>
          <h2 className={TITULO}>Serviços incluídos</h2>
          <table className={DOC.tabela}>
            <thead className="[display:table-header-group]">
              <tr className={DOC.cabecalho}>
                <th scope="col" className={`${DOC.th} text-left`}>Descrição</th>
                <th scope="col" className={`${DOC.th} text-right w-28`}>Quantidade</th>
              </tr>
            </thead>
            <tbody>
              {linhasComFaixas(o.servicos, () => 0).map(({ item: s, faixas }, i) => (
                <Fragment key={i}>
                {faixas.map((f) => <FaixaDoDocumento key={f.nivel} faixa={f} colunas={2} semValor />)}
                <tr className={`${DOC.linha} ${DOC.zebra(i)} ${quebraDaLinha(s.descricao, s.observacao)}`}>
                  <td className={`${DOC.td} text-ink [overflow-wrap:anywhere]`}><TextoItemDocumento item={s} /></td>
                  <td className={`${DOC.td} ${DOC.numero} text-ink-muted`}>{qtds[o.servicos.indexOf(s)]}</td>
                </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {equipamentos.length > 0 && (
        <section className={`${SECAO}${equipamentos.length <= 12 ? " break-inside-avoid" : ""}`} data-equipamentos-proposta>
          <h2 className={TITULO}>Equipamentos cobertos ({equipamentos.length})</h2>
          <ul className="grid sm:grid-cols-2 gap-x-8 text-sm print:text-[11px] leading-snug text-ink">
            {equipamentos.map((e) => <li key={e.id} className="break-inside-avoid py-0.5">{e.rotulo}</li>)}
          </ul>
        </section>
      )}

      {atendimento.length > 0 && (
        <section className={`${SECAO} break-inside-avoid`} data-atendimento-proposta>
          <h2 className={TITULO}>Prazo de atendimento</h2>
          <Linhas linhas={atendimento} />
        </section>
      )}

      {termo && (
        <section className={SECAO} data-termo-proposta>
          <h2 className={TITULO}>Termo de referência</h2>
          <TextoCorrido texto={termo} className="text-sm print:text-xs text-ink leading-relaxed" />
        </section>
      )}

      {/* A assinatura nunca fica sozinha na última folha: leva junto a seção de cima */}
      <section className={`${DOC.secao} ${DOC.presoAoDeCima}`} data-aprovacao-proposta>
        <h2 className={TITULO}>Aprovação</h2>
        {aprovada ? (
          o.assinaturaUrl || o.assinadoPor ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1 text-sm print:text-xs">
                {o.assinadoPor && <div><span className="text-ink-muted">Aprovado por:</span> <span className="font-semibold">{o.assinadoPor}</span></div>}
                {o.assinadoCpf && <div><span className="text-ink-muted">CPF:</span> {textoCpfDeQuemAssinou(o.assinadoCpf)}</div>}
                {o.assinadoEm && <div><span className="text-ink-muted">Data:</span> {formatarData(o.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}</div>}
              </div>
              {o.assinaturaUrl && (
                <div className="border border-surface-border rounded-lg p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={o.assinaturaUrl} alt="Assinatura" className="w-full h-24 object-contain" />
                  <p className="text-center text-[10px] text-ink-subtle mt-1">Assinatura digital</p>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm font-semibold">Proposta aprovada pelo cliente.</p>
          )
        ) : (
          <>
            <p className="text-sm print:text-xs text-ink-muted">De acordo com as condições desta proposta.</p>
            <div className="mt-10 print:mt-10 grid grid-cols-[2fr_1fr_1fr] gap-6 text-xs text-ink-muted">
              {["Nome e assinatura do responsável", "CPF", "Data"].map((r) => <p key={r} className="border-t border-ink-subtle pt-1">{r}</p>)}
            </div>
          </>
        )}
      </section>

      <RodapeDocumento empresa={empresa} documento={`Proposta Nº ${numeroFormalOrcamento(o.codigo)}`} folha={folha} />
    </div>
  );
}

function Linhas({ linhas }: { linhas: [string, string][] }) {
  return (
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm print:text-xs">
      {linhas.map(([rotulo, valor]) => (
        <div key={rotulo}>
          <dt className="text-ink-muted">{rotulo}</dt>
          <dd className="font-medium text-ink">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}
