import { formatarData } from "@/lib/utils";

/** "2", "1,5", "0,25" */
const quantidadeTexto = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { DadosClienteContrato, type EmpresaInfo, type ClienteInfo, type ContratoInfo } from "./cabecalho-relatorio";
import type { PmocDaOs } from "@/lib/pmoc-rt-relatorio";
import { SecaoAtividade, type AtividadeSecao } from "./secao-atividade";
import { EtiquetaSituacao, SecaoAdicionais, SecaoFotosServico } from "./relatorio-os-documento";
import { CartoesEquipamentos, NumeroEquipamento } from "./cartao-equipamento";
import { PRESO_AO_SEGUINTE, SEM_QUEBRA } from "./fotos-relatorio";
import type { AdicionalRelatorio, BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { BlocoResponsavelTecnico } from "./responsavel-tecnico";
import { QuemAtendeu } from "./quem-atendeu";
import type { PessoaQueAtendeu } from "@/lib/relatorio-os/quem-atendeu";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { responsavelTecnico } from "@/lib/relatorio-os/responsavel-tecnico";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { montarConteudoAtividade, resumoTemEncontrado, type ConteudoAtividade, type LinhaResumo } from "@/lib/relatorio-os/conteudo-atividade";
import { ROTULO_TEMPO_EM_SERVICO, textoHora, textoTempoEmServico } from "@/lib/relatorio-os/horas";
import { rotuloComum, textoItensComuns } from "@/lib/relatorio-os/checklist-comum";
import { CAMPOS_PRODUTO_APLICADO } from "@/lib/relatorio-os/modelos";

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
  /**
   * R1 "Executado por" (com a assinatura congelada na conclusão). R18: o fecho é o bloco "Responsável técnico"
   * (lib/relatorio-os/responsavel-tecnico): o primeiro daqui, quando a OS não tem RT; vazio, o técnico da atividade
   */
  executadoPor?: ExecutorRelatorio[];
  /**
   * R4: o conteúdo já decidido (título, localização, horas, resumo, seções do modelo; lib/relatorio-os/conteudo-atividade).
   * Ausente (quem monta o documento à mão): o mesmo cálculo com a configuração padrão.
   */
  conteudo?: ConteudoAtividade;
  /** R4: o código de verificação (o mesmo impresso no PDF, junto do QR que abre este link) */
  verificacao?: { codigo: string } | null;
  /**
   * Anotação 07/12: "Quem atendeu" (foto, nome e função de cada presente). `pessoas` vem de todos os executores,
   * mesmo com o "Executado por" desligado; `fotos` = a URL da foto de perfil de quem tem uma
   */
  quemAtendeu?: { pessoas: PessoaQueAtendeu[]; fotos: Record<string, string>; fotoEquipe?: string | null } | null;
}


function Titulo({ children }: { children: React.ReactNode }) {
  return <p className="text-xs uppercase tracking-wider text-ink-muted mb-2" style={PRESO_AO_SEGUINTE}>{children}</p>;
}

/**
 * R4: as horas reais da visita (só as que o app gravou) e o dia; nada de hora agendada como início. O tempo em serviço
 * vem com as pausas (das 08:10 às 15:31 com 1 h 38 de almoço: "5 h 43 min (pausas 1 h 38 min)")
 */
function DadosVisita({ os, conteudo: c }: { os: AtividadeDocumentoProps["os"]; conteudo: ConteudoAtividade }) {
  const h = c.horas;
  const itens = [
    { rotulo: "OS", valor: os.numero, mono: true },
    { rotulo: "Data", valor: h.dia ? formatarData(h.dia) : null },
    { rotulo: "Chegada", valor: h.chegada ? textoHora(h.chegada, h.dia) : null },
    { rotulo: "Início", valor: h.inicio ? textoHora(h.inicio, h.dia) : null },
    { rotulo: "Fim", valor: h.fim ? textoHora(h.fim, h.dia) : null },
    { rotulo: ROTULO_TEMPO_EM_SERVICO, valor: textoTempoEmServico(h) },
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
const COLUNAS_RESUMO = {
  comSituacao: "sm:grid-cols-[2rem_minmax(0,0.9fr)_minmax(0,1.2fr)_auto_minmax(0,1.5fr)]",
  semSituacao: "sm:grid-cols-[2rem_minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,1.5fr)]",
  // DOC-72: sem a coluna "Encontrado e o que precisa" quando nenhuma linha tem texto
  comSituacaoSemTexto: "sm:grid-cols-[2rem_minmax(0,0.9fr)_minmax(0,1.2fr)_auto]",
  semSituacaoSemTexto: "sm:grid-cols-[2rem_minmax(0,0.9fr)_minmax(0,1.2fr)]",
};

/**
 * Uma linha da tabela (o índice): o número e a sala levam ao cartão do equipamento (que tem o mesmo número); o setor,
 * o equipamento, a situação e o que foi encontrado só aqui
 */
function LinhaDoResumo({ l, numero, colunas, comSituacao, agrupado, comEncontrado = true }: { l: LinhaResumo; numero: number; colunas: string; comSituacao: boolean; agrupado: boolean; comEncontrado?: boolean }) {
  return (
    <li className={`grid grid-cols-[2rem_minmax(0,1fr)] ${colunas} gap-x-3 gap-y-1 px-2 py-2 items-start`} style={SEM_QUEBRA} data-linha-resumo={l.id}>
      <a href={`#equipamento-${l.id}`} className="row-span-4 sm:row-span-1" aria-label={`Equipamento ${numero}`}><NumeroEquipamento n={numero} /></a>
      <span className="break-words">
        <a href={`#equipamento-${l.id}`} className="font-semibold text-ink hover:underline" data-sala>{l.sala ?? "Ambiente não informado"}</a>
        {l.setor && !agrupado && <span className="block text-xs text-ink-muted" data-setor>{l.setor}</span>}
        {l.qr && <span className="block text-xs font-mono text-ink-muted" data-qr-linha>{l.qr}</span>}
      </span>
      <span className="text-sm text-ink-muted break-words" data-equipamento-resumo>{l.equipamento}</span>
      {comSituacao && <span>{l.situacao && <EtiquetaSituacao situacao={l.situacao} />}</span>}
      {comEncontrado && (
        <span className="text-sm text-ink break-words space-y-0.5" data-encontrado>
          {l.encontrado.map((t, i) => <span key={i} className="block whitespace-pre-wrap">{t}</span>)}
          {l.precisa && <span className="block" data-precisa><span className="font-semibold">Precisa:</span> {l.precisa}</span>}
        </span>
      )}
    </li>
  );
}

/**
 * R4: o RESUMO NO TOPO (revisão do Edione, vistoria OS-4474; no lugar do texto corrido montado pela máquina): a linha
 * de totais, o escopo da localização, o checklist igual em todos ("Em todos os 32") e a TABELA NUMERADA com uma linha
 * por equipamento (com defeito primeiro; por setor quando há mais de um), que é também o índice do link: cada linha
 * leva ao cartão do equipamento, com o mesmo número.
 */
export function ResumoTopo({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  const temAlgo = c.contagem || c.escopo || c.checklistComum || c.linhas.length;
  if (!temAlgo) return null;
  const comEncontrado = resumoTemEncontrado(c.linhas);
  const colunas = c.mostrarSituacao
    ? (comEncontrado ? COLUNAS_RESUMO.comSituacao : COLUNAS_RESUMO.comSituacaoSemTexto)
    : (comEncontrado ? COLUNAS_RESUMO.semSituacao : COLUNAS_RESUMO.semSituacaoSemTexto);
  const agrupado = c.grupos.some((g) => g.setor);
  return (
    <section id="resumo" className="py-4 border-b border-surface-border space-y-3 scroll-mt-4" data-resumo-topo>
      <Titulo>Resumo</Titulo>
      {(c.contagem || c.escopo) && (
        <div className="space-y-0.5">
          {c.contagem && <p className="text-sm font-semibold text-ink" data-contagem>{c.contagem}</p>}
          {c.escopo && <p className="text-xs text-ink-muted" data-escopo>{c.escopo}</p>}
        </div>
      )}
      {c.checklistComum && (
        <p className="text-sm text-ink" data-checklist-comum>
          <span className="font-semibold">{rotuloComum(c.checklistComum)}:</span> {textoItensComuns(c.checklistComum)}
        </p>
      )}
      {c.linhas.length > 0 && (
        <nav aria-label="Equipamentos do relatório" className="text-sm" data-indice-equipamentos>
          <div className={`hidden sm:grid ${colunas} gap-x-3 px-2 py-1.5 bg-surface-alt border-b border-surface-border text-xs uppercase font-semibold text-ink-muted`}>
            <span>Nº</span><span>Sala / ambiente</span><span>Equipamento</span>{c.mostrarSituacao && <span>Situação</span>}{comEncontrado && <span>Encontrado e o que precisa</span>}
          </div>
          {c.grupos.map((g, i) => (
            <div key={g.setor ?? `g${i}`} data-grupo-resumo={g.setor ?? ""}>
              {agrupado && (
                <p className="px-2 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted border-b border-surface-border" style={PRESO_AO_SEGUINTE} data-setor-grupo>
                  {g.setor ?? "Sem setor informado"}
                </p>
              )}
              <ul className="divide-y divide-surface-border">
                {g.linhas.map((l) => <LinhaDoResumo key={l.id} l={l} numero={c.numeros[l.id]} colunas={colunas} comSituacao={c.mostrarSituacao} agrupado={agrupado} comEncontrado={comEncontrado} />)}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </section>
  );
}

/** R4: no fim da "Execução técnica", só a observação geral do técnico (o que o app monta já está no resumo do topo) */
function ObservacaoTecnico({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  if (!c.observacao) return null;
  return (
    <div className="mt-3" data-observacao-tecnico>
      <p className="text-xs uppercase tracking-wider text-ink-muted mb-1">Observação do técnico</p>
      <p className="text-sm text-ink whitespace-pre-wrap">{c.observacao}</p>
    </div>
  );
}

/**
 * R12 (REL-4453): o "Produto aplicado": nome, fabricante e registro Anvisa (do produto lançado com registro, do que a
 * OS informa ou, na higienização, do padrão da empresa) e o método
 */
function ProdutoAplicado({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  const h = c.higienizacao;
  if (!h) return null;
  const campos = CAMPOS_PRODUTO_APLICADO.filter((x) => h[x.campo]);
  return (
    <section className="py-4 border-b border-surface-border" style={SEM_QUEBRA} data-secao-atividade="higienizacao" data-produto-aplicado>
      <Titulo>Produto aplicado</Titulo>
      {campos.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm" data-higienizacao-produto>
          {campos.map((x) => (
            <div key={x.campo} data-produto-campo={x.campo}><dt className="text-xs text-ink-muted">{x.rotulo}</dt><dd className={x.campo === "produto" ? "font-semibold text-ink" : "text-ink"}>{h[x.campo]}</dd></div>
          ))}
        </dl>
      )}
      {h.metodo && (
        <div className={campos.length ? "mt-3" : undefined} data-higienizacao-metodo>
          <p className="text-xs text-ink-muted">Método</p>
          <p className="text-sm text-ink whitespace-pre-wrap">{h.metodo}</p>
        </div>
      )}
    </section>
  );
}

/**
 * Revisão do relatório ao cliente (REL-4453): a "Execução técnica" diz o serviço executado (uma vez), a equipe com os
 * nomes e quem acompanhou no local; o questionário e as fotos da atividade seguem embaixo, sem repetir o título
 */
function ExecucaoTecnica({ atividade, conteudo: c, quem }: { atividade: AtividadeSecao; conteudo: ConteudoAtividade; quem: AtividadeDocumentoProps["quemAtendeu"] }) {
  const e = c.execucao;
  // Anotação 07/12: com as pessoas, o bloco "Quem atendeu" (foto, nome e função) no lugar da linha de nomes
  const pessoas = quem?.pessoas ?? [];
  const campos = [
    { rotulo: "Serviço", valor: e.servico, dado: "servico" },
    { rotulo: "Equipe", valor: pessoas.length ? null : e.equipe, dado: "equipe" },
    { rotulo: "Acompanhou no local", valor: c.acompanhante && [c.acompanhante.nome, c.acompanhante.funcao].filter(Boolean).join(", "), dado: "acompanhante" },
  ].filter((x) => x.valor);
  return (
    <div className="py-4 border-b border-surface-border" data-execucao-tecnica>
      <Titulo>Execução técnica</Titulo>
      {campos.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-2 text-sm mb-3">
          {campos.map((x) => (
            <div key={x.dado} data-execucao={x.dado}><dt className="text-xs text-ink-muted">{x.rotulo}</dt><dd className="text-ink">{x.valor}</dd></div>
          ))}
        </dl>
      )}
      <QuemAtendeu pessoas={pessoas} equipe={atividade.equipe?.nome ? rotuloEquipe(atividade.equipe.nome) : null} comFoto={c.fotoQuemAtendeu} fotos={quem?.fotos ?? {}} fotoEquipe={quem?.fotoEquipe ?? null} />
      <SecaoAtividade atividade={atividade} semHorasERelato semCabecalho />
      <ObservacaoTecnico conteudo={c} />
    </div>
  );
}

/** R4: a conclusão e o próximo passo: os do escritório; em branco, os automáticos das situações (R13) */
function Conclusao({ conteudo: c }: { conteudo: ConteudoAtividade }) {
  if (!c.conclusao) return null;
  return (
    <section className="py-4 border-b border-surface-border space-y-2" style={SEM_QUEBRA} data-secao-atividade="conclusao">
      <Titulo>Conclusão</Titulo>
      {c.conclusao.texto && <p className="text-sm text-ink whitespace-pre-wrap" data-conclusao data-automatica={c.conclusao.automatica.texto || undefined}>{c.conclusao.texto}</p>}
      {c.conclusao.proximoPasso && (
        <p className="text-sm text-ink" data-proximo-passo data-automatica={c.conclusao.automatica.proximoPasso || undefined}><span className="font-semibold">Próximo passo:</span> {c.conclusao.proximoPasso}</p>
      )}
    </section>
  );
}

export function AtividadeDocumento({ empresa, os, atividade, equipamentos, adicionais = [], fotosServico = [], numero, materiais = [], aceite = null, executadoPor = [], conteudo: pronto, verificacao = null, quemAtendeu = null }: AtividadeDocumentoProps) {
  // Sem o conteúdo pronto, o mesmo cálculo (e os blocos na ordem do resumo); com ele, os blocos já vêm na ordem
  const montado = pronto ? null : montarConteudoAtividade({ tipoOs: atividade.tipoOs ?? null, atividade, cliente: os.cliente, unidade: os.unidade ?? null, blocos: equipamentos });
  const conteudo: ConteudoAtividade = pronto ?? montado!;
  const blocos = montado?.blocos ?? equipamentos;
  return (
    <div className="bg-white text-ink">
      {/* DOC-09: o cabeçalho único. DOC-70: sem relatório registrado, o número é o da OS (e o rótulo também) */}
      <CabecalhoDocumento empresa={empresa} rotulo={/^OS-/i.test(numero) ? "Ordem de serviço" : "Relatório"} numero={numero} titulo={conteudo.titulo} />

      <DadosClienteContrato cliente={os.cliente} contrato={os.contrato} pmoc={os.pmoc} localizacao={conteudo.localizacao} />

      <DadosVisita os={os} conteudo={conteudo} />

      <ResumoTopo conteudo={conteudo} />
      <ProdutoAplicado conteudo={conteudo} />

      <CartoesEquipamentos blocos={blocos} numeros={conteudo.numeros} />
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

      {/* DOC-71: a mesma ordem do PDF — a Conclusão antes da "Execução técnica", que fecha com o "Responsável técnico" */}
      <Conclusao conteudo={conteudo} />

      {/* Na impressão, a "Execução técnica" e o "Responsável técnico" vão juntos: o fecho nunca cai sozinho na última folha */}
      <div style={{ breakInside: "avoid", pageBreakInside: "avoid" }} data-execucao-com-fecho>
        <ExecucaoTecnica atividade={atividade} conteudo={conteudo} quem={quemAtendeu} />

        {/* R18: "Responsável técnico" + código de verificação; a assinatura desenhada só quando foi capturada */}
        <BlocoResponsavelTecnico codigo={verificacao?.codigo ?? null} responsavel={responsavelTecnico({
          contrato: os.contrato, pmoc: os.pmoc, executores: executadoPor, tecnico: atividade.tecnico, concluidaEm: atividade.concluidaEm,
        })} />
      </div>

      {aceite && (
      <div className="pt-10 grid grid-cols-1 gap-8 md:grid-cols-2">
        {(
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
      </div>
      )}

      {/* DOC-09: o rodapé único */}
      <RodapeDocumento empresa={empresa}>Documento eletrônico · Frivo</RodapeDocumento>
    </div>
  );
}
