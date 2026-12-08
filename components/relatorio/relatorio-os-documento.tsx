import { AlertTriangle, BadgeCheck, CalendarClock, Camera, ClipboardCheck, Lock, MapPin, Mic, Sparkles, Truck, Users } from "lucide-react";
import { duracaoCurta } from "@/lib/pausas/regras";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarTelefone } from "@/lib/utils";
import { textoFaixa } from "@/lib/checklist/faixas";
import { enderecoStr } from "@/components/relatorio/cabecalho-relatorio";
import { mostraSecao, type ConfigRelatorioOs, type SecaoRelatorioId, type VersaoRelatorio } from "@/lib/relatorio-os/config";
import type { AdicionalRelatorio, BlocoEquipamento, ChecklistTipoRelatorio, FotoRelatorio, GrupoChecklist, RelatorioOsDados } from "@/lib/relatorio-os/dados";
import { ROTULO_COBRANCA } from "@/lib/execucao/adicional";
import { ROTULO_STATUS, type StatusItem } from "@/lib/execucao/pendencias";
import { provaDoAceite, rotuloDaOs, textoDoAceite } from "@/lib/os/aceite";
import { Estrelas } from "@/components/os/estrelas";
import { FotosRelatorio, PRESO_AO_SEGUINTE, SEM_QUEBRA } from "@/components/relatorio/fotos-relatorio";
import { TITULO_FOTOS_GERAIS } from "@/lib/relatorio-os/fotos";
import { ExecutadoPor } from "@/components/relatorio/executado-por";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { rotuloDocumento } from "@/lib/documento";
import { ROTULO_SITUACAO, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { identificacaoEquipamento, tituloDoEquipamento } from "@/lib/relatorio-os/conteudo-atividade";
import { MiniaturaEquipamento } from "@/components/relatorio/miniatura-equipamento";

/**
 * Relatório da OS — layout por equipamento. Mesmo componente para as duas versões:
 *  - "cliente": só as seções ligadas e marcadas "cliente vê";
 *  - "interna": todas as seções ligadas (marca "Versão interna" no topo).
 * Seção sem dado na OS não aparece. O cabeçalho sai sempre.
 */
export function RelatorioOsDocumento({ dados: d, config, versao, executadoPor = [] }: { dados: RelatorioOsDados; config: ConfigRelatorioOs; versao: VersaoRelatorio; executadoPor?: ExecutorRelatorio[] }) {
  const ve = (s: SecaoRelatorioId) => mostraSecao(config, s, versao);
  const mostraBlocos = (ve("equipamentos") || ve("fotos")) && d.equipamentos.length > 0;
  const geralChecklist = ve("checklistGeral") ? d.geral.checklist : [];
  const geralFotos = ve("checklistGeral") && ve("fotos") ? d.geral.fotos : [];
  // DOC-20: linha para assinar só de quem existe e ainda não assinou. Sem RT, sem a linha do RT;
  // com aceite registrado ou aprovação assinada no relatório, sem a linha em branco do cliente.
  const linhaRt = d.assinaturas.responsavel;
  const clienteJaAssinou = !!d.aceite || d.assinaturas.coletadas.some((a) => a.rotulo === "Aprovação do cliente");
  const linhaCliente = !clienteJaAssinou;

  return (
    <article className="bg-white text-ink text-sm" data-relatorio-os data-versao={versao}>
      {/* ── Cabeçalho (sempre) ── */}
      <header className="pb-4 border-b-2 border-primary-500" data-secao="cabecalho">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            {d.empresa.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.empresa.logo} alt={d.empresa.nome} className="w-16 h-16 object-contain rounded-lg border border-surface-border shrink-0" />
            ) : (
              <div className="w-16 h-16 rounded-lg bg-acento flex items-center justify-center text-white font-display text-xl font-bold shrink-0">
                {d.empresa.nome.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-base font-bold text-ink">{d.empresa.nomeFantasia ?? d.empresa.nome}</p>
              <p className="text-xs text-ink-muted">CNPJ {formatarCpfCnpj(d.empresa.cnpj)}</p>
              {enderecoStr(d.empresa) && <p className="text-xs text-ink-muted">{enderecoStr(d.empresa)}</p>}
              <p className="text-xs text-ink-muted">{[d.empresa.telefone && `Tel: ${formatarTelefone(d.empresa.telefone)}`, d.empresa.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <div className="sm:text-right shrink-0">
            <p className="text-[11px] uppercase tracking-wider text-ink-muted">Ordem de serviço</p>
            <p className="font-mono text-xl font-bold text-primary-600" data-numero-os>{d.numeroOs}</p>
            {d.numeroRelatorio && <p className="text-xs text-ink-muted">Relatório {d.numeroRelatorio}</p>}
            {versao === "interna" && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider bg-ink text-white px-2 py-0.5 rounded" data-marca-interna>
                <Lock className="w-3 h-3" /> Versão interna
              </p>
            )}
          </div>
        </div>
        <h1 className="text-center text-base font-bold tracking-wide text-ink mt-4">RELATÓRIO DE ATENDIMENTO</h1>
        <dl className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
          <Dado rotulo="Tipo" valor={d.tipos.join(", ") || "—"} />
          <Dado rotulo="Situação" valor={d.situacao} destaque={d.status === "CONCLUIDA" ? "ok" : d.status === "CANCELADA" ? "erro" : undefined} />
          <Dado rotulo="Abertura" valor={formatarData(d.datas.abertura)} />
          <Dado rotulo="Início" valor={d.datas.inicio ? formatarData(d.datas.inicio) : "—"} />
          <Dado rotulo={d.datas.conclusao ? "Conclusão" : "Previsão"} valor={d.datas.conclusao ? formatarData(d.datas.conclusao) : d.datas.previsao ? formatarData(d.datas.previsao) : "—"} />
        </dl>
      </header>

      {/* ── Resultado (linha curta no topo) ── */}
      {ve("resultado") && d.resultado.texto && (
        <section className="mt-4 rounded-lg border border-acento/20 bg-acento-claro px-4 py-3" data-secao="resultado">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-primary-700">Resultado</p>
          <p className="text-sm text-ink mt-0.5">{d.resultado.texto}</p>
          {d.solicitacao && <p className="text-xs text-ink-muted mt-1"><span className="font-semibold">Solicitação:</span> {d.solicitacao}</p>}
        </section>
      )}

      {/* ── A25: previsto x vinculado (só quando a OS tem previsto e ele é diferente dos vinculados) ── */}
      {ve("previstoVinculado") && d.previstoVinculado && (
        <section className="mt-3 flex items-start gap-1.5 rounded-lg border border-atencao/30 bg-atencao-claro px-4 py-2 text-sm text-atencao-texto" data-secao="previstoVinculado">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
          <p><span className="font-semibold">Equipamentos:</span> {d.previstoVinculado.aviso}</p>
        </section>
      )}

      {/* ── Cliente e local ── */}
      {ve("clienteLocal") && (
        <section className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 py-3 border-y border-surface-border" data-secao="clienteLocal">
          <div>
            <Titulo>Cliente</Titulo>
            <p className="font-semibold text-ink">{d.cliente.nomeFantasia ?? d.cliente.nome}</p>
            {d.cliente.nomeFantasia && <p className="text-xs text-ink-muted">{d.cliente.nome}</p>}
            <p className="text-xs text-ink-muted">{rotuloDocumento(d.cliente.cpfCnpj, d.cliente.tipoPessoa)} {formatarCpfCnpj(d.cliente.cpfCnpj)}</p>
            {enderecoStr(d.cliente) && <p className="text-xs text-ink-muted">{enderecoStr(d.cliente)}</p>}
            {d.contrato && <p className="text-xs text-ink-muted mt-1">Contrato {d.contrato.numero}</p>}
            {d.pmoc && <p className="text-xs text-ink-muted mt-1" data-plano-pmoc>PMOC {d.pmoc.nome}</p>}
            {d.assinaturas.responsavel?.art && <p className="text-xs text-ink-muted" data-art>ART {d.assinaturas.responsavel.art}</p>}
          </div>
          <div>
            <Titulo>Local atendido</Titulo>
            {d.local ? (
              <>
                <p className="font-semibold text-ink flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-ink-muted" /> {d.local.nome}</p>
                {d.local.endereco && <p className="text-xs text-ink-muted">{d.local.endereco}</p>}
              </>
            ) : <p className="text-xs text-ink-muted">Endereço do cliente</p>}
          </div>
        </section>
      )}

      {/* ── Equipe / técnico / veículo ── */}
      {ve("equipe") && d.equipe.length > 0 && (
        <section className="mt-4" data-secao="equipe">
          <Titulo icone={<Users className="w-3.5 h-3.5" />}>Equipe</Titulo>
          <ul className="space-y-1">
            {d.equipe.map((e, i) => (
              <li key={i} className="flex flex-col sm:flex-row sm:items-center gap-x-3 text-sm">
                <span className="text-ink">{e.tecnicos ?? "—"}</span>
                {e.veiculo && <span className="text-xs text-ink-muted inline-flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> {e.veiculo}</span>}
                {d.equipe.length > 1 && <span className="text-xs text-ink-subtle">({e.atividade})</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── Um bloco por equipamento ── */}
      {mostraBlocos && (
        <section className="mt-5" data-secao="equipamentos">
          <Titulo icone={<ClipboardCheck className="w-3.5 h-3.5" />}>Equipamentos atendidos ({d.equipamentos.length})</Titulo>
          <div>
            {d.equipamentos.map((b) => (
              <BlocoEquip key={b.id} b={b} checklist={ve("equipamentos")} fotos={ve("fotos")} interna={versao === "interna"} />
            ))}
          </div>
        </section>
      )}

      {/* ── Serviços adicionais (pedidos na visita), destacados ── */}
      {ve("adicionais") && <SecaoAdicionais adicionais={d.adicionais} fotos={ve("fotos")} interna={versao === "interna"} />}

      {/* ── Fotos do serviço (tiradas no app) que não são de um equipamento atendido ── */}
      {ve("fotos") && <SecaoFotosServico fotos={d.fotosServico} />}

      {/* ── Formulário geral da atividade (respostas sem equipamento) ── */}
      {(geralChecklist.length > 0 || geralFotos.length > 0) && (
        <section className="mt-5" data-secao="checklistGeral">
          <Titulo>Formulário da atividade</Titulo>
          <Checklist grupos={geralChecklist} />
          {geralFotos.length > 0 && <div className="mt-2"><FotosRelatorio fotos={geralFotos} /></div>}
        </section>
      )}

      {/* ── Não atendidos ── */}
      {ve("naoAtendidos") && d.naoAtendidos.length > 0 && (
        <section className="mt-5" data-secao="naoAtendidos">
          <Titulo>Equipamentos não atendidos ({d.naoAtendidos.length})</Titulo>
          <ul className="text-sm list-disc pl-5 space-y-0.5">
            {d.naoAtendidos.map((e) => <li key={e.id}>{e.titulo}{e.local && <span className="text-ink-muted"> — {e.local}</span>}</li>)}
          </ul>
        </section>
      )}

      {/* ── Horários e duração ── */}
      {ve("tempos") && d.tempos.length > 0 && (
        <section className="mt-5" data-secao="tempos">
          <Titulo icone={<CalendarClock className="w-3.5 h-3.5" />}>Horários e duração</Titulo>
          <table className="w-full text-xs">
            <thead><tr className="text-left text-ink-muted border-b border-surface-border"><th className="py-1 pr-2 font-semibold">Atividade</th><th className="py-1 pr-2 font-semibold">Início</th><th className="py-1 pr-2 font-semibold">Fim</th><th className="py-1 font-semibold text-right">Duração</th></tr></thead>
            <tbody>
              {/* DOC-24: a visita real quando o app registrou; senão o agendado, com o rótulo dizendo isso */}
              {d.tempos.map((t, i) => (
                <tr key={i} className="border-b border-surface-border/60" data-tempo={t.real ? "real" : "agendado"}>
                  <td className="py-1 pr-2">{t.atividade}</td>
                  <td className="py-1 pr-2 whitespace-nowrap">{t.inicio ? formatarDataHora(t.inicio) : "—"}{!t.real && t.inicio && <span className="text-ink-subtle"> (agendado)</span>}</td>
                  <td className="py-1 pr-2 whitespace-nowrap">{t.fim ? formatarDataHora(t.fim) : "—"}</td>
                  <td className="py-1 text-right whitespace-nowrap">{duracao(t.duracaoMin)}{!t.real && t.duracaoMin ? <span className="text-ink-subtle"> (prevista)</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* ── D1: Pausas do técnico — SÓ na versão interna (o cliente nunca vê almoço nem impedimento) ── */}
      {versao === "interna" && d.pausas.length > 0 && (
        <section className="mt-5" data-secao="pausas">
          <Titulo icone={<CalendarClock className="w-3.5 h-3.5" />}>Pausas (só o escritório vê)</Titulo>
          <table className="w-full text-xs">
            <thead><tr className="text-left text-ink-muted border-b border-surface-border"><th className="py-1 pr-2 font-semibold">Atividade</th><th className="py-1 pr-2 font-semibold">Motivo</th><th className="py-1 pr-2 font-semibold">Início</th><th className="py-1 text-right font-semibold">Duração</th></tr></thead>
            <tbody>
              {d.pausas.map((p, i) => (
                <tr key={i} className="border-b border-surface-border/60" data-pausa-relatorio>
                  <td className="py-1 pr-2">{p.atividade}</td>
                  <td className="py-1 pr-2">{p.motivo}{p.naoConcluida ? " — visita não concluída" : ""}{p.observacao ? <span className="text-ink-muted"> ({p.observacao})</span> : null}</td>
                  <td className="py-1 pr-2 whitespace-nowrap">{formatarDataHora(p.inicio)}</td>
                  <td className="py-1 text-right whitespace-nowrap">{p.fim ? duracaoCurta(new Date(p.fim).getTime() - new Date(p.inicio).getTime()) : "em aberto"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* ── Observações ── */}
      {ve("observacoes") && d.observacoes.length > 0 && (
        <section className="mt-5" data-secao="observacoes">
          <Titulo>Observações</Titulo>
          {d.observacoes.map((o, i) => <p key={i} className="text-sm whitespace-pre-wrap">{o}</p>)}
        </section>
      )}

      {/* ── Aceite do cliente (a prova da entrega): sai sempre que ele confirmou, nas duas versões ── */}
      {d.aceite && (
        <section className="mt-6 border border-ok/30 bg-ok-claro rounded-lg p-4 flex items-start justify-between gap-4 flex-wrap" style={{ breakInside: "avoid" }} data-secao="aceite">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-ok-texto flex items-center gap-1.5"><BadgeCheck className="w-4 h-4" aria-hidden /> {d.aceite.ressalva ? "Aceite do cliente, com ressalva" : "Aceite do cliente"}</p>
            <p className="text-sm font-semibold text-ink" data-aceite-relatorio-quem>{textoDoAceite(d.aceite)}</p>
            <p className="text-xs text-ink-muted" data-aceite-relatorio-prova>{provaDoAceite(d.aceite)}</p>
            {d.aceite.ressalva && (
              <p className="text-sm text-ink whitespace-pre-wrap break-words" data-aceite-relatorio-ressalva><strong>Ressalva do cliente:</strong> {d.aceite.ressalva}</p>
            )}
            {d.aceite.avaliacao && (
              <div className="pt-1 space-y-0.5" data-aceite-relatorio-avaliacao={d.aceite.avaliacao}>
                <p className="text-sm text-ink flex items-center gap-2 flex-wrap"><strong>Avaliação do cliente:</strong> <Estrelas nota={d.aceite.avaliacao} tamanho="sm" /></p>
                {d.aceite.avaliacaoComentario && <p className="text-sm text-ink whitespace-pre-wrap break-words" data-aceite-relatorio-avaliacao-comentario>{d.aceite.avaliacaoComentario}</p>}
              </div>
            )}
          </div>
          {d.aceite.assinatura && (
            <figure className="text-center shrink-0" data-aceite-relatorio-assinatura>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={d.aceite.assinatura} alt={`Assinatura de ${d.aceite.nome ?? "cliente"}`} className="h-16 max-w-[12rem] object-contain bg-white rounded" />
              <figcaption className="border-t border-ink/40 pt-1 text-xs font-semibold">{d.aceite.nome}</figcaption>
            </figure>
          )}
        </section>
      )}

      {/* ── Assinaturas ── */}
      {ve("assinaturas") && (d.assinaturas.coletadas.length > 0 || linhaRt || linhaCliente) && (
        <section className="mt-8" style={{ breakInside: "avoid" }} data-secao="assinaturas">
          <Titulo>Assinaturas</Titulo>
          {d.assinaturas.coletadas.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-6">
              {d.assinaturas.coletadas.map((a) => (
                <figure key={a.url} className="text-center" data-assinatura>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.url} alt={a.rotulo} className="h-16 mx-auto object-contain" />
                  <figcaption className="border-t border-ink/40 pt-1 text-xs">
                    <span className="font-semibold">{a.nome ?? a.rotulo}</span>
                    {a.nome && <span className="block text-ink-muted">{a.rotulo}</span>}
                    {a.data && <span className="block text-ink-subtle">{formatarDataHora(a.data)}</span>}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
          {(linhaRt || linhaCliente) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-10 mt-10">
              {linhaRt && (
                <div className="border-t border-ink/40 pt-1 text-center text-xs">
                  <p className="text-ink" data-assinatura-rt>{linhaRt.nome}</p>
                  {linhaRt.registro && <p className="text-ink-subtle">{linhaRt.registro}</p>}
                </div>
              )}
              {linhaCliente && (
                <div className="border-t border-ink/40 pt-1 text-center text-xs" data-assinatura-cliente-linha>
                  <p className="text-ink">{d.assinaturas.clienteNome}</p>
                  <p className="text-ink-subtle">Cliente</p>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ── R1: Executado por (assinatura de cada técnico, congelada na conclusão) ── */}
      {ve("executadoPor") && <ExecutadoPor executores={executadoPor} />}

      <footer className="mt-8 pt-3 border-t border-surface-border text-[11px] text-ink-subtle flex flex-wrap justify-between gap-2">
        <span>{d.empresa.nomeFantasia ?? d.empresa.nome} · {rotuloDaOs(d.numeroOs)}</span>
        <span>{versao === "interna" ? "Versão interna — não enviar ao cliente" : "Documento eletrônico"} · Frivo</span>
      </footer>
    </article>
  );
}

function Titulo({ children, icone }: { children: React.ReactNode; icone?: React.ReactNode }) {
  // O título da seção não fica sozinho no fim da página
  return <h2 className="text-[11px] uppercase tracking-wider font-semibold text-ink-muted mb-1.5 flex items-center gap-1" style={PRESO_AO_SEGUINTE}>{icone}{children}</h2>;
}

function Dado({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: "ok" | "erro" }) {
  return (
    <div className="rounded-md bg-surface-alt px-2.5 py-1.5">
      <dt className="text-[10px] uppercase tracking-wider text-ink-muted">{rotulo}</dt>
      <dd className={cn("font-semibold", destaque === "ok" ? "text-success-700" : destaque === "erro" ? "text-atrasado" : "text-ink")}>{valor}</dd>
    </div>
  );
}

/**
 * Seção "Equipamentos atendidos" dos relatórios antigos (atividade e link do relatório): os mesmos blocos.
 * `contagem` (R4): as etiquetas de contagem do checklist (a vistoria não leva).
 */
export function BlocosEquipamentos({ blocos, contagem = true }: { blocos: BlocoEquipamento[]; contagem?: boolean }) {
  if (!blocos.length) return null;
  return (
    <div className="py-4 border-b border-surface-border" data-equipamentos-relatorio>
      <p className="text-xs uppercase tracking-wider text-ink-muted mb-2" style={PRESO_AO_SEGUINTE}>Equipamentos atendidos ({blocos.length})</p>
      <div>
        {blocos.map((b) => <BlocoEquip key={b.id} b={b} checklist fotos contagem={contagem} />)}
      </div>
    </div>
  );
}

const COR_SITUACAO: Record<SituacaoEquipamento, string> = {
  FUNCIONANDO: "bg-ok-claro text-ok-texto border-ok/20",
  COM_RESTRICAO: "bg-atencao-claro text-atencao-texto border-atencao/20",
  PARADO: "bg-atrasado-claro text-atrasado-texto border-atrasado/20",
};

/** A etiqueta discreta (cabeçalho do equipamento): só o texto e a borda na cor da situação, fundo branco */
const COR_SITUACAO_DISCRETA: Record<SituacaoEquipamento, string> = {
  FUNCIONANDO: "bg-white text-ok-texto border-ok/30",
  COM_RESTRICAO: "bg-white text-atencao-texto border-atencao/40",
  PARADO: "bg-white text-atrasado-texto border-atrasado/40",
};

/** R4: a etiqueta da situação do equipamento (Normal / Atenção / Parado); `discreta` no cabeçalho do bloco */
export function EtiquetaSituacao({ situacao, discreta = false }: { situacao: SituacaoEquipamento; discreta?: boolean }) {
  return <span className={cn("inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap", (discreta ? COR_SITUACAO_DISCRETA : COR_SITUACAO)[situacao])} data-situacao={situacao}>{ROTULO_SITUACAO[situacao]}</span>;
}

/**
 * "Serviços adicionais": o que o cliente pediu a mais na visita — mesma OS, mesmo relatório, em
 * destaque. Na versão interna, com a situação da cobrança (o escritório decide).
 */
export function SecaoAdicionais({ adicionais, fotos, interna }: { adicionais: AdicionalRelatorio[]; fotos: boolean; interna: boolean }) {
  if (!adicionais.length) return null;
  return (
    // Sem `break-inside: avoid` na seção inteira (com muitas fotos ele deixava a página em branco ou era ignorado): o
    // que não se parte é cada cabeçalho junto da primeira linha de fotos dele, e cada linha
    <section className="mt-5" data-secao="adicionais">
      <Titulo icone={<Sparkles className="w-3.5 h-3.5" />}>Serviços adicionais ({adicionais.length})</Titulo>
      <div className="space-y-2">
        {adicionais.map((a) => {
          const cabeca = (
            <div className="space-y-1 mb-1" data-cabeca-adicional>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider bg-acento text-white px-1.5 py-0.5 rounded">Adicional</span>
                {interna && <span className="text-[11px] font-semibold border border-acento/40 bg-white text-acento-hover px-1.5 py-0.5 rounded" data-cobranca={a.statusCobranca}>Cobrança: {ROTULO_COBRANCA[a.statusCobranca]}</span>}
                <span className="text-[11px] text-ink-muted">{[a.atividade, a.equipamento].filter(Boolean).join(" · ")}</span>
              </div>
              <p className="text-sm text-ink whitespace-pre-wrap">{a.descricao}</p>
              {interna && a.criadoPor && <p className="text-[11px] text-ink-muted">Registrado por {a.criadoPor}</p>}
            </div>
          );
          return (
            <div key={a.id} className="rounded-lg border-2 border-acento/40 bg-acento-claro/60 px-3 py-2" data-adicional-relatorio>
              {fotos && a.fotos.length > 0 ? <FotosRelatorio fotos={a.fotos} cabeca={cabeca} /> : <div style={SEM_QUEBRA}>{cabeca}</div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Itens do checklist que vão junto do cabeçalho do equipamento (o cabeçalho nunca fica sozinho no fim da página) */
const ITENS_COM_CABECALHO = 3;

/**
 * Um equipamento atendido: local, identificação, checklist do tipo, observação e as fotos DELE.
 * Impressão: o bloco inteiro NÃO leva `break-inside: avoid` (com 9 fotos e checklist longo, ele empurrava o bloco
 * para a página seguinte deixando um buraco, ou era ignorado). O que não se parte: o cabeçalho junto da primeira parte
 * do conteúdo (os primeiros itens do checklist, ou a primeira linha de fotos), cada item e cada linha de fotos.
 */
export function BlocoEquip({ b, checklist, fotos, interna = false, contagem = true }: { b: BlocoEquipamento; checklist: boolean; fotos: boolean; interna?: boolean; contagem?: boolean }) {
  const r = b.resumoChecklist;
  const temChecklist = b.checklistTipo.length > 0 || b.checklist.length > 0;
  const comFotos = fotos && b.fotos.length > 0;
  // R4 (pedido do Edione): a miniatura (foto do cadastro ou ícone do tipo), a SALA como título, o setor menor, a
  // identificação embaixo e a situação como etiqueta discreta. A unidade não se repete aqui (já está no topo)
  const setor = b.local.principal ? b.local.complemento : null;
  const cabecalho = (
    <div className="flex items-start gap-3 mb-2" style={PRESO_AO_SEGUINTE} data-cabecalho-equipamento>
      <MiniaturaEquipamento b={b} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1" data-local>
          <span className="font-semibold text-ink text-base" data-sala>{tituloDoEquipamento(b)}</span>
          {setor && <span className="text-xs text-ink-muted" data-setor>{setor}</span>}
          {b.situacao && <EtiquetaSituacao situacao={b.situacao} discreta />}
        </p>
        <p className="text-xs text-ink-muted break-words" data-identificacao>{identificacaoEquipamento(b, { qr: true })}</p>
        {b.necessidade && <p className="text-xs text-ink mt-0.5" data-necessidade><span className="font-semibold">Precisa:</span> {b.necessidade}</p>}
        {/* R4: nunca uma contagem zerada (só o que tem) e, na vistoria, sem as etiquetas */}
        {checklist && contagem && r.ok + r.atencao + r.naoSeAplica + (r.medicoes ?? 0) > 0 && (
          <p className="mt-1 flex flex-wrap gap-1.5 text-[11px]" data-resumo-checklist>
            {r.ok > 0 && <span className="px-1.5 py-0.5 rounded bg-ok-claro text-ok-texto font-semibold">{r.ok} OK</span>}
            {r.atencao > 0 && <span className="px-1.5 py-0.5 rounded bg-atencao-claro text-atencao-texto font-semibold">{r.atencao} Atenção</span>}
            {r.naoSeAplica > 0 && <span className="px-1.5 py-0.5 rounded bg-surface-linha text-ink-muted font-semibold">{r.naoSeAplica} Não se aplica</span>}
            {(r.foraDaFaixa ?? 0) > 0 && <span className="px-1.5 py-0.5 rounded bg-atencao-claro text-atencao-texto font-semibold" data-resumo-fora>{r.foraDaFaixa} fora do esperado</span>}
            {(r.medicoes ?? 0) > 0 && <span className="px-1.5 py-0.5 rounded bg-primary-50 text-primary-700 font-semibold">{r.medicoes} {r.medicoes === 1 ? "medição" : "medições"}</span>}
          </p>
        )}
      </div>
    </div>
  );
  // A primeira parte do conteúdo, que vai presa ao cabeçalho num bloco só
  const tipoPrimeiro = checklist && b.checklistTipo.length > 0;
  const formPrimeiro = checklist && !tipoPrimeiro && b.checklist.length > 0;
  const inicio = tipoPrimeiro ? <ChecklistTipo grupos={b.checklistTipo} interna={interna} parte="inicio" />
    : formPrimeiro ? <Checklist grupos={b.checklist} parte="inicio" />
      : checklist ? <p className="text-xs text-ink-subtle">Sem checklist preenchido.</p> : null;
  return (
    // Separação entre um equipamento e o outro: espaço e uma linha, sem caixa (R4)
    <div id={`equipamento-${b.id}`} className="pt-4 pb-2 border-t-2 border-surface-border first:border-t-0 first:pt-1 space-y-2 scroll-mt-4" data-equipamento={b.id}>
      {inicio || !comFotos
        ? <div style={SEM_QUEBRA} data-inicio-equipamento>{cabecalho}{inicio}</div>
        : <FotosRelatorio fotos={b.fotos} cabeca={cabecalho} />}
      {tipoPrimeiro && <ChecklistTipo grupos={b.checklistTipo} interna={interna} parte="resto" />}
      {checklist && <Checklist grupos={b.checklist} parte={formPrimeiro ? "resto" : undefined} />}
      {checklist && b.observacoes.length > 0 && (
        <div style={SEM_QUEBRA} data-observacao-equipamento>
          <p className="text-[11px] font-semibold text-ink-muted" style={PRESO_AO_SEGUINTE}>Observação do técnico</p>
          {b.observacoes.map((o, i) => <p key={i} className="text-sm whitespace-pre-wrap">{o}</p>)}
        </div>
      )}
      {comFotos && inicio && <FotosRelatorio fotos={b.fotos} />}
    </div>
  );
}

/** "inicio": só os primeiros itens do primeiro grupo (com o título dele); "resto": o restante; sem parte: tudo */
type Parte = "inicio" | "resto" | undefined;
function partes<G extends { itens: unknown[] }>(grupos: G[], parte: Parte): { g: G; i: number; de: number }[] {
  if (!parte) return grupos.map((g, i) => ({ g, i, de: 0 }));
  if (parte === "inicio") return grupos.length ? [{ g: { ...grupos[0], itens: grupos[0].itens.slice(0, ITENS_COM_CABECALHO) }, i: 0, de: 0 }] : [];
  return grupos.map((g, i) => (i === 0 ? { g: { ...g, itens: g.itens.slice(ITENS_COM_CABECALHO) }, i, de: ITENS_COM_CABECALHO } : { g, i, de: 0 })).filter((x) => x.g.itens.length);
}

const COR_STATUS_REL: Record<StatusItem, string> = {
  OK: "bg-ok-claro text-ok-texto border-ok/20",
  ATENCAO: "bg-atencao-claro text-atencao-texto border-atencao/20",
  NAO_SE_APLICA: "bg-surface-page text-ink-muted border-surface-border",
};

/** Valor medido para leitura: "118,5 psi" (sem avaliação — o número como o técnico registrou). */
export const textoMedicao = (m: { valor: number; unidade: string | null }) =>
  `${m.valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}${m.unidade ? ` ${m.unidade}` : ""}`;

/**
 * Checklist do tipo de equipamento: item, situação (OK / Atenção / Não se aplica) ou o VALOR medido,
 * e a observação do item. Áudio: só a marca, e só na versão interna (ouve-se na OS).
 */
export function ChecklistTipo({ grupos, interna, parte }: { grupos: ChecklistTipoRelatorio[]; interna: boolean; parte?: Parte }) {
  const ps = partes(grupos, parte);
  if (!ps.length) return null;
  return (
    <div className="space-y-2">
      {ps.map(({ g, i, de }) => (
        <div key={i} data-checklist-tipo={parte ?? ""}>
          {grupos.length > 1 && !de && <p className="text-[11px] font-semibold text-ink-muted" style={PRESO_AO_SEGUINTE}>Checklist — {g.atividade}</p>}
          <ul className={cn("divide-y divide-dashed divide-surface-border/80", de > 0 && "border-t border-dashed border-surface-border/80")}>
            {g.itens.map((it, j) => (
              <li key={j} className="py-1" style={SEM_QUEBRA} data-item-relatorio data-status={it.status ?? ""}>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-ink">{it.texto}</span>
                  {it.status
                    ? <span className={cn("shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded border", COR_STATUS_REL[it.status])}>{ROTULO_STATUS[it.status]}</span>
                    : it.medicao
                      ? <span className={cn("shrink-0 text-xs font-bold tabular-nums", it.medicao.fora ? "text-atencao-texto" : "text-ink")} data-medicao-relatorio data-fora={it.medicao.fora || undefined}>{textoMedicao(it.medicao)}</span>
                      : <span className="shrink-0 text-[11px] text-ink-subtle">—</span>}
                </div>
                {it.medicao?.faixa && (
                  <p className={cn("text-[11px] mt-0.5", it.medicao.fora ? "text-atencao-texto font-semibold" : "text-ink-subtle")} data-faixa-relatorio>
                    {it.medicao.fora ? "Fora do esperado" : "Esperado"}: {textoFaixa(it.medicao.faixa, it.medicao.unidade)}
                  </p>
                )}
                {it.observacao && <p className="text-xs text-ink-muted whitespace-pre-wrap mt-0.5">{it.observacao}</p>}
                {interna && it.audio && <p className="text-[11px] text-acento-hover mt-0.5 inline-flex items-center gap-1" data-audio-relatorio><Mic className="w-3 h-3" /> Observação em áudio (ouvir na OS)</p>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function Checklist({ grupos, parte }: { grupos: GrupoChecklist[]; parte?: Parte }) {
  const ps = partes(grupos, parte);
  if (!ps.length) return null;
  return (
    <div className="space-y-2">
      {ps.map(({ g, i, de }) => (
        <div key={i} data-checklist={parte ?? ""}>
          {!de && <p className="text-[11px] font-semibold text-ink-muted" style={PRESO_AO_SEGUINTE}>{g.formulario}</p>}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            {g.itens.map((it, j) => (
              <div key={j} className="flex justify-between gap-3 py-0.5 border-b border-dashed border-surface-border/80" style={SEM_QUEBRA}>
                <dt className="text-ink-muted">{it.label}</dt>
                <dd className={cn("font-medium text-right whitespace-pre-wrap", it.tipo === "SIM_NAO" && (it.valor === "Sim" ? "text-success-700" : it.valor === "Atenção" ? "text-atencao-texto" : "text-atrasado"))}>{it.valor}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

/**
 * "Fotos gerais da OS": as que o técnico tirou no app e que não são de um equipamento atendido (as "Geral da OS" e
 * as de equipamento não atendido). As de equipamento atendido saem no bloco dele. Em GRADE PEQUENA (o app permite até
 * 60 por OS), ampliando no toque com a legenda. Sem foto, a seção não aparece.
 */
export function SecaoFotosServico({ fotos }: { fotos: FotoRelatorio[] }) {
  if (!fotos.length) return null;
  return (
    <section className="mt-5" data-secao="fotosServico">
      {/* o título da seção vai no bloco da primeira linha de fotos */}
      <FotosRelatorio fotos={fotos} tituloUnico={false} pequena cabeca={<Titulo icone={<Camera className="w-3.5 h-3.5" />}>{TITULO_FOTOS_GERAIS} ({fotos.length})</Titulo>} />
    </section>
  );
}

function duracao(min: number | null) {
  if (!min) return "—";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}
