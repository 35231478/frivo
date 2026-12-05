import { formatarData } from "@/lib/utils";

/** "2", "1,5", "0,25" */
const quantidadeTexto = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
import { CabecalhoEmpresa, DadosClienteContrato, type EmpresaInfo, type ClienteInfo, type ContratoInfo } from "./cabecalho-relatorio";
import type { PmocDaOs } from "@/lib/pmoc-rt-relatorio";
import { SecaoAtividade, type AtividadeSecao } from "./secao-atividade";
import { BlocosEquipamentos, EtiquetaSituacao, SecaoAdicionais, SecaoFotosServico } from "./relatorio-os-documento";
import { PRESO_AO_SEGUINTE, SEM_QUEBRA } from "./fotos-relatorio";
import type { AdicionalRelatorio, BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { ExecutadoPor } from "./executado-por";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { montarConteudoAtividade, type ConteudoAtividade } from "@/lib/relatorio-os/conteudo-atividade";
import { textoDuracao, textoHora } from "@/lib/relatorio-os/horas";

export interface MaterialRelatorio { id: string; descricao: string; quantidade: number; unidade: string; equipamento: string | null }
export interface AceiteRelatorio { nome: string | null; assinatura: string | null; confirmadoEm: Date | string | null; noLocal: boolean }

export interface AtividadeDocumentoProps {
  empresa: EmpresaInfo;
  os: { numero: string; criadoEm: Date | string; dataConclusao?: Date | string | null; cliente: ClienteInfo; contrato?: ContratoInfo | null; pmoc?: PmocDaOs | null; unidade?: { nome: string } | null };
  atividade: AtividadeSecao;
  /** SÓ os equipamentos atendidos nesta atividade (cada um com checklist, fotos e observação dele) */
  equipamentos: BlocoEquipamento[];
  /** Serviços adicionais pedidos na visita (destacados) */
  adicionais?: AdicionalRelatorio[];
  /** Fotos do serviço (app) que não são de um equipamento atendido */
  fotosServico?: FotoRelatorio[];
  numero: string;
  /** Materiais usados em campo nesta atividade (sem valores) */
  materiais?: MaterialRelatorio[];
  /** O aceite do cliente na OS, quando já confirmou (com a assinatura colhida no local) */
  aceite?: AceiteRelatorio | null;
  /** R1 "Executado por": um bloco por técnico, com a assinatura congelada na conclusão (vazio: a linha do técnico de antes) */
  executadoPor?: ExecutorRelatorio[];
  /**
   * R4: o conteúdo já decidido (título, localização, horas, resumo, seções do modelo; lib/relatorio-os/conteudo-atividade).
   * Ausente (quem monta o documento à mão): o mesmo cálculo com a configuração padrão.
   */
  conteudo?: ConteudoAtividade;
  /** R4: o código de verificação (o mesmo impresso no PDF, junto do QR que abre este link) */
  verificacao?: { codigo: string } | null;
}


function Titulo({ children }: { children: React.ReactNode }) {
  return <p className="text-xs uppercase tracking-wider text-ink-muted mb-2" style={PRESO_AO_SEGUINTE}>{children}</p>;
}

/** R4: as horas reais da visita (só as que o app gravou) e o dia; nada de hora agendada como início */
function DadosVisita({ os, conteudo: c }: { os: AtividadeDocumentoProps["os"]; conteudo: ConteudoAtividade }) {
  const h = c.horas;
  const itens = [
    { rotulo: "OS", valor: os.numero, mono: true },
    { rotulo: "Data", valor: h.dia ? formatarData(h.dia) : null },
    { rotulo: "Chegada", valor: h.chegada ? textoHora(h.chegada, h.dia) : null },
    { rotulo: "Início", valor: h.inicio ? textoHora(h.inicio, h.dia) : null },
    { rotulo: "Fim", valor: h.fim ? textoHora(h.fim, h.dia) : null },
    { rotulo: "Duração", valor: textoDuracao(h.duracaoMin) },
  ].filter((i) => i.valor);
  return (
    <div className="py-4 border-b border-surface-border flex flex-wrap gap-x-8 gap-y-3 text-sm" data-dados-visita>
      {itens.map((i) => (
        <div key={i.rotulo} data-hora={i.rotulo}><span className="text-ink-muted block text-xs">{i.rotulo}</span><span className={i.mono ? "font-mono font-semibold" : undefined}>{i.valor}</span></div>
      ))}
    </div>
  );
}

/** As colunas da tabela do resumo (classes inteiras: o Tailwind só gera o que aparece escrito) */
const COLUNAS_RESUMO: Record<string, string> = {
  "": "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]",
  s: "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]",
  n: "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.2fr)]",
  sn: "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto_minmax(0,1.2fr)]",
};

/**
 * R4: o RESUMO NO TOPO (no lugar da descrição montada pela máquina): a contagem (nunca zerada), o escopo da
 * localização, quem acompanhou, a tabela curta por equipamento (que é também o índice do link: cada linha leva ao
 * bloco do equipamento) e o relato do técnico.
 */
export function ResumoTopo({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  const temAlgo = c.contagem || c.escopo || c.acompanhante || c.linhas.length || c.relato;
  if (!temAlgo) return null;
  const colunas = COLUNAS_RESUMO[`${c.mostrarSituacao ? "s" : ""}${c.mostrarNecessidade ? "n" : ""}`];
  return (
    <section className="py-4 border-b border-surface-border space-y-3" data-resumo-topo>
      <Titulo>Resumo</Titulo>
      {(c.contagem || c.escopo) && (
        <div className="space-y-0.5">
          {c.contagem && <p className="text-sm font-semibold text-ink" data-contagem>{c.contagem}</p>}
          {c.escopo && <p className="text-xs text-ink-muted" data-escopo>{c.escopo}</p>}
        </div>
      )}
      {c.acompanhante && (
        <p className="text-sm text-ink" data-acompanhante>
          <span className="text-ink-muted">Acompanhou no local:</span> {c.acompanhante.nome}{c.acompanhante.funcao && <span className="text-ink-muted"> ({c.acompanhante.funcao})</span>}
        </p>
      )}
      {c.linhas.length > 0 && (
        <nav aria-label="Equipamentos do relatório" className="text-sm" data-indice-equipamentos>
          <div className={`hidden sm:grid ${colunas} gap-x-3 px-2 py-1.5 bg-surface-alt border-b border-surface-border text-xs uppercase font-semibold text-ink-muted`}>
            <span>Ambiente</span><span>Equipamento</span>{c.mostrarSituacao && <span>Situação</span>}{c.mostrarNecessidade && <span>O que precisa</span>}
          </div>
          <ul className="divide-y divide-surface-border">
            {c.linhas.map((l) => (
              <li key={l.id} className={`grid grid-cols-1 ${colunas} gap-x-3 gap-y-0.5 px-2 py-2 items-start`} style={SEM_QUEBRA} data-linha-resumo={l.id}>
                <span className="text-xs sm:text-sm text-ink-muted sm:text-ink break-words">{l.ambiente ?? "Ambiente não informado"}</span>
                <a href={`#equipamento-${l.id}`} className="font-semibold text-primary-700 hover:underline break-words">
                  {l.equipamento}{l.tag && <span className="font-mono text-xs font-normal text-ink-muted"> · TAG {l.tag}</span>}
                </a>
                {c.mostrarSituacao && <span>{l.situacao ? <EtiquetaSituacao situacao={l.situacao} /> : <span className="text-xs text-ink-subtle">Não informada</span>}</span>}
                {c.mostrarNecessidade && <span className="text-sm text-ink break-words">{l.necessidade ?? ""}</span>}
              </li>
            ))}
          </ul>
        </nav>
      )}
      {c.relato && (
        <div>
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-1">Relato do técnico</p>
          <p className="text-sm text-ink whitespace-pre-wrap" data-relato-tecnico>{c.relato}</p>
        </div>
      )}
    </section>
  );
}

/** R4, vistoria: o resumo de defeitos (situação com restrição ou parado; sem situação, os itens em atenção) */
function DefeitosVistoria({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  if (!c.defeitos?.length) return null;
  return (
    <section className="py-4 border-b border-surface-border" data-secao-atividade="vistoriaDefeitos">
      <Titulo>Resumo de defeitos</Titulo>
      <ul className="space-y-3">
        {c.defeitos.map((d) => (
          <li key={d.id} style={SEM_QUEBRA} data-defeito={d.id}>
            <p className="text-sm font-semibold text-ink flex flex-wrap items-center gap-2">
              <a href={`#equipamento-${d.id}`} className="hover:underline">{d.equipamento}</a>
              {d.situacao && <EtiquetaSituacao situacao={d.situacao} />}
            </p>
            {d.ambiente && <p className="text-xs text-ink-muted">{d.ambiente}</p>}
            {d.itens.length > 0 && <ul className="list-disc pl-5 text-sm text-ink mt-1">{d.itens.map((t, i) => <li key={i}>{t}</li>)}</ul>}
            {d.observacoes.map((o, i) => <p key={i} className="text-sm text-ink-muted whitespace-pre-wrap mt-1">{o}</p>)}
            {d.necessidade && <p className="text-sm text-ink mt-1"><span className="font-semibold">Precisa:</span> {d.necessidade}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** R4, higienização: o produto usado (fabricante e registro) e o método */
function Higienizacao({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  const h = c.higienizacao;
  if (!h) return null;
  const produto = [h.produto, h.fabricante && `Fabricante: ${h.fabricante}`, h.registro && `Registro: ${h.registro}`].filter(Boolean);
  return (
    <section className="py-4 border-b border-surface-border grid grid-cols-1 md:grid-cols-2 gap-4" style={SEM_QUEBRA} data-secao-atividade="higienizacao">
      {produto.length > 0 && (
        <div data-higienizacao-produto>
          <Titulo>Produto usado</Titulo>
          {produto.map((p, i) => <p key={i} className={i === 0 && h.produto ? "text-sm font-semibold text-ink" : "text-sm text-ink-muted"}>{p}</p>)}
        </div>
      )}
      {h.metodo && (
        <div data-higienizacao-metodo>
          <Titulo>Método</Titulo>
          <p className="text-sm text-ink whitespace-pre-wrap">{h.metodo}</p>
        </div>
      )}
    </section>
  );
}

/** R4: a conclusão e o próximo passo, texto do escritório */
function Conclusao({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  if (!c.conclusao) return null;
  return (
    <section className="py-4 border-b border-surface-border space-y-2" style={SEM_QUEBRA} data-secao-atividade="conclusao">
      <Titulo>Conclusão</Titulo>
      {c.conclusao.texto && <p className="text-sm text-ink whitespace-pre-wrap" data-conclusao>{c.conclusao.texto}</p>}
      {c.conclusao.proximoPasso && <p className="text-sm text-ink" data-proximo-passo><span className="font-semibold">Próximo passo:</span> {c.conclusao.proximoPasso}</p>}
    </section>
  );
}

export function AtividadeDocumento({ empresa, os, atividade, equipamentos, adicionais = [], fotosServico = [], numero, materiais = [], aceite = null, executadoPor = [], conteudo: pronto, verificacao = null }: AtividadeDocumentoProps) {
  const conteudo = pronto ?? montarConteudoAtividade({ tipoOs: atividade.tipoOs ?? null, atividade, cliente: os.cliente, unidade: os.unidade ?? null, blocos: equipamentos });
  return (
    <div className="bg-white text-ink">
      <CabecalhoEmpresa empresa={empresa} titulo={conteudo.titulo.toLocaleUpperCase("pt-BR")} numero={numero} subtitulo={`Emitido em ${formatarData(new Date(), "dd/MM/yyyy")}`} />

      <DadosClienteContrato cliente={os.cliente} contrato={os.contrato} pmoc={os.pmoc} localizacao={conteudo.localizacao} />

      <DadosVisita os={os} conteudo={conteudo} />

      <ResumoTopo conteudo={conteudo} />
      <DefeitosVistoria conteudo={conteudo} />
      <Higienizacao conteudo={conteudo} />

      <BlocosEquipamentos blocos={equipamentos} contagem={conteudo.modelo?.contagemChecklist ?? true} />
      <SecaoAdicionais adicionais={adicionais} fotos interna={false} />
      <SecaoFotosServico fotos={fotosServico} />

      {materiais.length > 0 && (
        <div className="py-4 border-b border-surface-border" data-secao-materiais>
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Materiais usados</p>
          <ul className="divide-y divide-dashed divide-surface-border/80 text-sm">
            {materiais.map((m) => (
              <li key={m.id} className="py-1 flex items-start justify-between gap-3" data-material-relatorio>
                <span className="text-ink">{m.descricao}{m.equipamento && <span className="text-ink-muted"> · {m.equipamento}</span>}</span>
                <span className="shrink-0 font-semibold text-ink tabular-nums">{quantidadeTexto(m.quantidade)} {m.unidade}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Na impressão, a "Execução técnica" e o "Executado por" vão juntos: o fecho nunca cai sozinho na última folha */}
      <div style={{ breakInside: "avoid", pageBreakInside: "avoid" }} data-execucao-com-fecho>
        <div className="py-4 border-b border-surface-border">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-3">Execução técnica</p>
          <SecaoAtividade atividade={atividade} semHorasERelato />
        </div>

        <Conclusao conteudo={conteudo} />

        {/* R1: "Executado por" (assinatura de cada técnico) no lugar da linha do técnico; desligado, a linha volta */}
        <ExecutadoPor executores={executadoPor} />
      </div>

      <div className={`pt-10 grid grid-cols-1 gap-8 ${aceite && !executadoPor.length ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {!executadoPor.length && (
          <div className="border-t border-ink/40 pt-1 text-sm text-center">
            <p className="text-ink-muted">{atividade.tecnico?.nome ?? "Técnico executor"}</p>
            <p className="text-xs text-ink-subtle">Técnico responsável</p>
            {(atividade.tecnicosEquipe?.length ?? 0) > 0 && (
              <p data-membros-relatorio className="text-xs text-ink-subtle mt-1">
                {atividade.equipe ? `Equipe ${atividade.equipe.nome}: ` : "Com: "}{atividade.tecnicosEquipe!.map((t) => t.tecnico.nome).join(", ")}
              </p>
            )}
          </div>
        )}
        {aceite && (
          <div className="text-sm text-center" data-aceite-atividade>
            {aceite.assinatura && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={aceite.assinatura} alt={`Assinatura de ${aceite.nome ?? "cliente"}`} className="h-16 max-w-[14rem] mx-auto object-contain" data-assinatura-atividade />
            )}
            <div className="border-t border-ink/40 pt-1">
              <p className="text-ink-muted">{aceite.nome ?? "Cliente"}</p>
              <p className="text-xs text-ink-subtle">Cliente · {aceite.noLocal ? "assinou no local" : "confirmou pelo link"}{aceite.confirmadoEm ? ` em ${formatarData(aceite.confirmadoEm, "dd/MM/yyyy 'às' HH:mm")}` : ""}</p>
            </div>
          </div>
        )}
        <div className="text-right text-xs text-ink-subtle self-end">
          <p>Conclusão: {os.dataConclusao ? formatarData(os.dataConclusao, "dd/MM/yyyy 'às' HH:mm") : "—"}</p>
          {verificacao && <p className="mt-1" data-codigo-verificacao>Código de verificação <span className="font-mono font-semibold text-ink">{verificacao.codigo}</span></p>}
          <p className="mt-1">{empresa.nomeFantasia ?? empresa.nome} · Documento eletrônico — Frivo</p>
        </div>
      </div>
    </div>
  );
}
