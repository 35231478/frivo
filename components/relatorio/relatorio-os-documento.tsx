import { AlertTriangle, BadgeCheck, CalendarClock, Camera, ClipboardCheck, MapPin, Sparkles, Truck } from "lucide-react";
import { cn, formatarData, formatarDataHora } from "@/lib/utils";
import { textoFaixa } from "@/lib/checklist/faixas";
import { enderecoStr } from "@/components/relatorio/cabecalho-relatorio";
import { mostraSecao, type ConfigRelatorioOs, type SecaoRelatorioId } from "@/lib/relatorio-os/config";
import type { AdicionalRelatorio, BlocoEquipamento, ChecklistTipoRelatorio, FotoRelatorio, GrupoChecklist, RelatorioOsDados, SecaoAtividadeRelatorio } from "@/lib/relatorio-os/dados";
import { ROTULO_STATUS, type StatusItem } from "@/lib/execucao/pendencias";
import { comoFoiOAceite, textoDoAceite } from "@/lib/os/aceite";
import { Estrelas } from "@/components/os/estrelas";
import { FotosRelatorio, PRESO_AO_SEGUINTE, SEM_QUEBRA } from "@/components/relatorio/fotos-relatorio";
import { TITULO_FOTOS_GERAIS } from "@/lib/relatorio-os/fotos";
import { CelulasExecutadoPor, ExecutadoPor } from "@/components/relatorio/executado-por";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";
import { documentoParaMostrar } from "@/lib/documento";
import { nomesDoCliente } from "@/lib/relatorio-os/nome-cliente";
import { ROTULO_SITUACAO, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { identificacaoEquipamento, tituloDoEquipamento } from "@/lib/relatorio-os/conteudo-atividade";
import { MiniaturaEquipamento } from "@/components/relatorio/miniatura-equipamento";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { VerMaisRelatorio } from "@/components/relatorio/ver-mais-relatorio";
import { AparelhoRecolhivel, FotosRecolhiveis } from "@/components/relatorio/aparelho-recolhivel";
import { ancoraDoBloco, conteudoDoBloco, modoDoBloco, type ModoDoBloco } from "@/lib/relatorio-os/bloco-na-tela";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { CAMPOS_PRODUTO_APLICADO } from "@/lib/relatorio-os/modelos";
import { ancoraDaAtividade } from "@/lib/relatorio-os/ancora";
import { topoDaOs } from "@/lib/relatorio-os/topo-os";
import { ContagemDaOs, ForaDoNormal, IndiceDaOs } from "@/components/relatorio/topo-da-os";
import { emitidoNoIdioma, moedaNoIdioma, palavraNoIdioma, resultadoNoIdioma, textosRelatorio, type IdiomaRelatorio } from "@/lib/relatorio-os/idioma";
import type { AssinaturaRt } from "@/lib/relatorio-os/revisao-rt";
import { numeroArt } from "@/lib/arts/rotulo";

/**
 * Relatório da OS — na ordem do Field (OS igual ao Field, parte 6): o cabeçalho com a empresa e o "OS n" com o tipo;
 * Resumo; Dados do cliente e Localização lado a lado; Informações complementares; Descrição do serviço; Informações
 * de atendimento (uma por atividade, com os cinco quadros e a descrição da conclusão); Formulários; Anexos;
 * Observações; Assinatura e o rodapé. Do Frivo continuam o previsto × vinculado, os adicionais, os não atendidos, o
 * aceite e o "Executado por". Layout por equipamento nos Formulários.
 * Relatório único (decisão do Edione, 21/12): UMA versão só, a mesma na tela da empresa, no link, no portal e no PDF.
 * Sem "versão interna": as pausas, a cobrança dos adicionais e a marca de áudio ficam na OS, no sistema. Os
 * formulários marcados Privado não entram no relatório para ninguém (lib/relatorio-os/privados); continuam na OS.
 * Seção desligada na configuração ou sem dado na OS não aparece. O cabeçalho sai sempre.
 */
export function RelatorioOsDocumento({ dados: d, config, executadoPor = [], idioma = "pt", recolher = false }: {
  dados: RelatorioOsDados; config: ConfigRelatorioOs; executadoPor?: ExecutorRelatorio[];
  /** O idioma dos títulos e rótulos (o seletor PT EN ES do Field); o texto da equipe sai como foi escrito */
  idioma?: IdiomaRelatorio;
  /**
   * Na tela (link, aceite, portal e empresa): com mais de um equipamento, o sem problema vem recolhido, com a contagem,
   * e o com problema, com o formulário aberto e as fotos no botão; com um só, o formulário mostra o começo e o resto no "Ver mais". No papel sai tudo
   */
  recolher?: boolean;
}) {
  // O documento do cliente só quando é um CPF ou CNPJ de verdade (lib/documento)
  const docCliente = documentoParaMostrar(d.cliente.cpfCnpj);
  const nomes = nomesDoCliente(d.cliente);
  const t = textosRelatorio(idioma);
  const w = (s: string) => palavraNoIdioma(s, idioma);
  const ve = (s: SecaoRelatorioId) => mostraSecao(config, s);
  const topo = topoDaOs(d, ve);
  // DOC-20: linha para assinar só de quem existe e ainda não assinou (sem RT, sem a linha do RT)
  // Um bloco só (23/12), com todas as assinaturas lado a lado: as dos formulários, a aprovação, o aceite, a do RT, a de
  // quem executou. A linha em branco do cliente só quando ninguém do cliente assinou (assinaturaDoCliente).
  const blocoAssinaturas = ve("assinaturas");
  const executores = ve("executadoPor") ? executadoPor : [];
  // O RT que também executou e assinou já está em "Executado por": sem uma segunda célula, vazia, com o mesmo nome
  const rtAssinou = (nome: string) => executores.some((e) => !!e.assinatura && mesmoNome(e.nome, nome));
  const rt = d.assinaturas.responsavel, nomeRt = (rt?.nome ?? "").trim();
  // O modelo exige responsável técnico: a assinatura dele sai sempre, mesmo com a seção desligada
  const revisao = d.assinaturas.revisao ?? null;
  const linhaRt = !revisao && nomeRt && !rtAssinou(nomeRt) ? { nome: nomeRt, registro: rt?.registro ?? null } : null;
  const linhaCliente = !d.aceite && !d.assinaturas.coletadas.some((a) => assinaturaDoCliente(a.rotulo));
  const visitaDa = (url: string) => (d.secoes.length > 1 ? d.secoes.find((s) => s.assinaturas.some((a) => a.url === url))?.numero ?? null : null);
  const aceiteNoBloco = blocoAssinaturas && d.aceite?.assinatura ? { nome: d.aceite.nome, url: d.aceite.assinatura, data: d.aceite.confirmadoEm } : null;

  return (
    <article className="bg-white text-ink text-sm" data-relatorio-os>
      {/* ── Cabeçalho (sempre) ── */}
      {/* DOC-09: o cabeçalho único dos documentos */}
      <header className="pb-4 border-b border-surface-border" data-secao="cabecalho">
        <CabecalhoDocumento empresa={d.empresa} rotulo={t.ordemServico} numero={d.numeroOs} titulo={d.tipos.length ? d.tipos.join(", ") : t.relatorioAtendimento} textoEmitido={idioma === "pt" ? undefined : (q) => emitidoNoIdioma(q, idioma)} atributosNumero={{ "data-numero-os": true }}>
          {/* Relatório único (d): o número do relatório é o da OS (logo acima); o REL-n fica só no banco */}
          {/* G8: o local atendido junto do número (a unidade: "Colégio Estadual ..."), não só lá embaixo */}
          {d.local && <p className="mt-1 text-sm font-semibold text-ink break-words max-w-[18rem] sm:ml-auto" data-local-topo>{d.local.nome}</p>}
        </CabecalhoDocumento>
        {/* G8: sem "Tipo" (é o título logo acima); início e conclusão com a hora. Data que ainda não existe não sai como "—" */}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <Dado rotulo={t.situacao} valor={w(d.situacao)} destaque={d.status === "CONCLUIDA" ? "ok" : d.status === "CANCELADA" ? "erro" : undefined} />
          <Dado rotulo={t.abertura} valor={formatarData(d.datas.abertura)} />
          {d.datas.inicio && <Dado data-data-inicio rotulo={t.inicio} valor={formatarData(d.datas.inicio, DATA_E_HORA)} />}
          {(d.datas.conclusao ?? d.datas.previsao) && <Dado data-data-conclusao rotulo={d.datas.conclusao ? t.conclusao : t.previsao} valor={d.datas.conclusao ? formatarData(d.datas.conclusao, DATA_E_HORA) : formatarData(d.datas.previsao!)} />}
        </dl>
      </header>

      {/* ── Resultado (linha curta no topo) ── */}
      {ve("resultado") && (d.resultado.texto || d.resumoOs) && (
        <section className="mt-4 rounded-lg border border-acento/20 bg-acento-claro px-4 py-3" data-secao="resultado">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-primary-700">{t.resumo}</p>
          {/* Parte 7: o Resumo da OS (IA ou à mão), como no Field; a contagem fica embaixo */}
          {d.resumoOs && <p className="text-sm text-ink mt-0.5 whitespace-pre-wrap" data-resumo-os-relatorio>{d.resumoOs}</p>}
          {d.resultado.texto && <p className={d.resumoOs ? "text-xs text-ink-muted mt-1.5" : "text-sm text-ink mt-0.5"}>{resultadoNoIdioma(d.resultado, idioma)}</p>}
          <ContagemDaOs topo={topo} idioma={idioma} />
        </section>
      )}
      {ve("resultado") && <ForaDoNormal topo={topo} idioma={idioma} />}
      {ve("resultado") && <IndiceDaOs topo={topo} idioma={idioma} />}

      {/* ── A25: previsto x vinculado (só quando a OS tem previsto e ele é diferente dos vinculados) ── */}
      {ve("previstoVinculado") && d.previstoVinculado && (
        <section className="mt-3 flex items-start gap-1.5 rounded-lg border border-atencao/30 bg-atencao-claro px-4 py-2 text-sm text-atencao-texto" data-secao="previstoVinculado">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
          <p><span className="font-semibold">{t.equipamentos}:</span> {d.previstoVinculado.aviso}</p>
        </section>
      )}

      {/* ── Cliente e local ── */}
      {ve("clienteLocal") && (
        <section className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 py-3 border-y border-surface-border" data-secao="clienteLocal">
          <div>
            <Titulo>{t.dadosCliente}</Titulo>
            {/* G8: o nome por extenso (o abreviado fica embaixo), quebrando a linha em vez de cortar */}
            <p className="font-semibold text-ink break-words" data-nome-cliente>{nomes.principal}</p>
            {nomes.outro && <p className="text-xs text-ink-muted break-words" data-outro-nome-cliente>{nomes.outro}</p>}
            {docCliente && <p className="text-xs text-ink-muted" data-documento-cliente>{docCliente.rotulo} {docCliente.valor}</p>}
            {enderecoStr(d.cliente) && <p className="text-xs text-ink-muted">{enderecoStr(d.cliente)}</p>}
            {/* Como no Field: o telefone e o e-mail do cliente (o que tiver) */}
            {(d.cliente.telefone || d.cliente.celular) && (
              <p className="text-xs text-ink-muted" data-telefone-cliente>{t.telefone} {d.cliente.telefone || d.cliente.celular}</p>
            )}
            {d.cliente.email && <p className="text-xs text-ink-muted break-all" data-email-cliente>{t.email} {d.cliente.email}</p>}
          </div>
          {/* Sem local e sem endereço no cadastro, não há o que localizar */}
          {(d.local || enderecoStr(d.cliente)) && <div>
            <Titulo>{t.localizacao}</Titulo>
            {d.local ? (
              <>
                <p className="font-semibold text-ink flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-ink-muted" /> {d.local.nome}</p>
                {d.local.endereco && <p className="text-xs text-ink-muted">{d.local.endereco}</p>}
                {d.local.responsavel && <p className="text-xs text-ink-muted break-words" data-responsavel-local>{t.responsavelLocal}: {d.local.responsavel}</p>}
              </>
            ) : <p className="text-xs text-ink-muted">{t.enderecoCliente}</p>}
          </div>}
        </section>
      )}

      {/* ── Informações complementares: o contrato, o plano PMOC e a ART ── */}
      {ve("clienteLocal") && (d.contrato || d.pmoc || d.assinaturas.responsavel?.art) && (
        <section className="mt-4" data-secao="complementares">
          <Titulo>{t.complementares}</Titulo>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {d.contrato && <Dado rotulo={t.contrato} valor={d.contrato.numero} />}
            {d.pmoc && <Dado data-plano-pmoc rotulo="PMOC" valor={d.pmoc.nome} />}
            {d.assinaturas.responsavel?.art && <Dado data-art rotulo="ART" valor={d.assinaturas.responsavel.art} />}
          </dl>
        </section>
      )}

      {/* ── Descrição do serviço (o que foi pedido) ── */}
      {d.solicitacao?.trim() && (
        <section className="mt-4" data-secao="descricao">
          <Titulo>{t.descricaoServico}</Titulo>
          <p className="text-sm whitespace-pre-wrap">{d.solicitacao}</p>
        </section>
      )}

      {/* ── Relatório único (a2): uma seção por atividade (visita), com tudo o que aconteceu nela: a informação de
          atendimento (os cinco quadros do Field e a descrição da conclusão), os equipamentos atendidos nela, os
          adicionais, o formulário da atividade e as assinaturas colhidas nela ── */}
      {d.secoes.length > 0 && (
        <section className="mt-5" data-secao="atividades">
          <Titulo icone={<CalendarClock className="w-3.5 h-3.5" />}>{t.informacoesAtendimento}</Titulo>
          <div className="space-y-6">
            {d.secoes.map((s) => {
              const a = s.atendimento;
              const blocos = ve("equipamentos") || ve("fotos") ? s.equipamentos : [];
              const checklist = ve("checklistGeral") ? s.geral.checklist : [];
              const fotosGerais = ve("checklistGeral") && ve("fotos") ? s.geral.fotos : [];
              return (
                <div key={s.atividadeId} id={ancoraDaAtividade(s.atividadeId)} data-atividade-secao={s.numero} className="scroll-mt-4">
                  <div className="rounded-lg border border-surface-border p-3" style={{ breakInside: "avoid" }} data-atendimento-relatorio={s.numero} data-tempo={a.real ? "real" : "agendado"}>
                    <div className="flex items-baseline justify-between gap-3 flex-wrap" style={PRESO_AO_SEGUINTE}>
                      <h3 className="text-sm font-semibold text-ink">{t.atividade} {s.numero}<span className="font-normal text-ink-muted"> · {a.titulo}</span></h3>
                      <span className="text-xs font-semibold text-ink-muted" data-situacao-atividade>{w(a.situacao)}</span>
                    </div>
                    {a.observacao && <p className="mt-1 text-xs text-ink-muted whitespace-pre-wrap">{a.observacao}</p>}
                    {/* Os quadros do Field: data e horários numa linha (escondem com "Horários e duração"); o colaborador na linha de baixo, inteiro (some com "Equipe") */}
                    {(ve("tempos") || ve("equipe")) && (
                      <dl className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs" data-quadros-atendimento>
                        {ve("tempos") && (
                          <>
                            <Dado rotulo={t.data} valor={a.data ? formatarData(a.data) : "—"} />
                            <Dado rotulo={a.real ? t.inicio : t.inicioAgendado} valor={a.inicio ? hora(a.inicio) : !a.real && a.data ? hora(a.data) : "—"} />
                            <Dado rotulo={t.fim} valor={a.fim ? hora(a.fim) : "—"} />
                            <Dado rotulo={a.real ? t.duracao : t.duracaoPrevista} valor={duracao(a.duracaoMin)} />
                          </>
                        )}
                        {ve("equipe") && <Dado rotulo={t.colaborador} valor={a.colaborador ?? "—"} largo antes={ve("fotoQuemAtendeu") && s.quem && <FotosDeQuemAtendeu quem={s.quem} />} />}
                      </dl>
                    )}
                    {ve("equipe") && a.veiculo && <p className="mt-1 text-xs text-ink-muted inline-flex items-center gap-1"><Truck className="w-3.5 h-3.5" /> {a.veiculo}</p>}
                    {ve("acompanhante") && s.acompanhante && (
                      <p className="mt-2 text-xs text-ink-muted" data-acompanhante>{t.acompanhouLocal}: <span className="font-semibold text-ink">{[s.acompanhante.nome, s.acompanhante.funcao].filter(Boolean).join(", ")}</span></p>
                    )}
                    {ve("conclusao") && a.conclusao && (
                      <div className="mt-2" data-conclusao-atividade>
                        <p className="text-[11px] uppercase tracking-wider text-ink-muted font-semibold">{t.descricaoConclusao}</p>
                        <p className="text-sm whitespace-pre-wrap">{a.conclusao}</p>
                      </div>
                    )}
                  </div>

                  <ProdutoAplicado h={s.higienizacao} produto={ve("higienizacaoProduto")} metodo={ve("higienizacaoMetodo")} idioma={idioma} />

                  {/* Um bloco por equipamento atendido nesta visita */}
                  {blocos.length > 0 && (
                    <div className="mt-4" data-parte="equipamentos">
                      <Titulo icone={<ClipboardCheck className="w-3.5 h-3.5" />}>{t.formularios} · {t.equipamentosAtendidos} ({blocos.length})</Titulo>
                      <div>
                        {blocos.map((b) => (
                          <BlocoEquip key={b.id} b={ve("situacaoEquipamento") ? b : { ...b, situacao: null, necessidade: null }} checklist={ve("equipamentos")} fotos={ve("fotos")} idioma={idioma}
                            modo={modoDoBloco(b, d.secoes, recolher)} ancora={ancoraDoBloco(b.id, s, d.secoes)} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Serviços adicionais pedidos nesta visita, destacados */}
                  {ve("adicionais") && <SecaoAdicionais adicionais={s.adicionais} fotos={ve("fotos")} parte />}

                  {/* Formulário da atividade (respostas sem equipamento) */}
                  {(checklist.length > 0 || fotosGerais.length > 0) && (
                    <div className="mt-5" data-parte="checklistGeral">
                      <Titulo>{t.formularioAtividade}</Titulo>
                      <Checklist grupos={checklist} idioma={idioma} />
                      {fotosGerais.length > 0 && <div className="mt-2"><FotosRelatorio fotos={fotosGerais} /></div>}
                    </div>
                  )}

                  {/* Os materiais usados, sem valores: depois do formulário, como no PDF */}
                  {s.materiais.length > 0 && (
                    <div className="mt-5" style={SEM_QUEBRA} data-parte="materiais">
                      <Titulo>{t.materiais}</Titulo>
                      <ul className="mt-1 divide-y divide-surface-border text-sm">
                        {s.materiais.map((m) => (
                          <li key={m.id} className="py-1.5 flex items-start justify-between gap-3" data-material-relatorio>
                            <span className="min-w-0 break-words text-ink">{m.descricao}{m.equipamento && <span className="block text-xs text-ink-muted">{m.equipamento}</span>}</span>
                            <span className="shrink-0 font-semibold text-ink tabular-nums">{m.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} {m.unidade}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* A conclusão e o próximo passo: os do escritório; em branco, os que saem das situações (como no PDF) */}
                  {ve("conclusao") && s.conclusao && (
                    <div className="mt-5 space-y-1" style={SEM_QUEBRA} data-parte="conclusao">
                      <Titulo>{t.conclusaoServico}</Titulo>
                      {s.conclusao.texto && <p className="text-sm text-ink whitespace-pre-wrap" data-conclusao>{s.conclusao.texto}</p>}
                      {s.conclusao.proximoPasso && <p className="text-sm text-ink whitespace-pre-wrap" data-proximo-passo><span className="font-semibold">{t.proximoPasso}:</span> {s.conclusao.proximoPasso}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Linha de totais, como no Field (pergunta 13): depois dos formulários ── */}
      {ve("totais") && d.totais && (
        <section className="mt-5 rounded-lg border border-surface-border bg-surface-page px-4 py-3" style={{ breakInside: "avoid" }} data-secao="totais">
          <Titulo>{t.totais}</Titulo>
          <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm" data-linha-totais>
            <div className="flex items-baseline gap-1.5"><dt className="text-ink-muted">{t.servicos}</dt><dd className="font-semibold tabular-nums" data-total="servicos">{moedaNoIdioma(d.totais.servicos, idioma)}</dd></div>
            <span className="text-ink-subtle" aria-hidden>+</span>
            <div className="flex items-baseline gap-1.5"><dt className="text-ink-muted">{t.produtos}</dt><dd className="font-semibold tabular-nums" data-total="produtos">{moedaNoIdioma(d.totais.produtos, idioma)}</dd></div>
            <span className="text-ink-subtle" aria-hidden>=</span>
            <div className="flex items-baseline gap-1.5"><dt className="text-ink-muted">{t.total}</dt><dd className="font-bold text-ink tabular-nums" data-total="total">{moedaNoIdioma(d.totais.total, idioma)}</dd></div>
          </dl>
        </section>
      )}

      {/* ── Não atendidos ── */}
      {ve("naoAtendidos") && d.naoAtendidos.length > 0 && (
        <section className="mt-5" data-secao="naoAtendidos">
          <Titulo>{t.naoAtendidos} ({d.naoAtendidos.length})</Titulo>
          <ul className="text-sm list-disc pl-5 space-y-0.5">
            {d.naoAtendidos.map((e) => <li key={e.id}>{e.titulo}{e.local && <span className="text-ink-muted">, {e.local}</span>}</li>)}
          </ul>
        </section>
      )}

      {/* ── Anexos, como no Field: as fotos do serviço (tiradas no app) que não são de um equipamento atendido, com a legenda ── */}
      {ve("fotos") && <SecaoFotosServico fotos={d.fotosServico} titulo={t.anexos} />}

      {/* ── Observações ── */}
      {ve("observacoes") && d.observacoes.length > 0 && (
        <section className="mt-5" data-secao="observacoes">
          <Titulo>{t.observacoes}</Titulo>
          {d.observacoes.map((o, i) => <p key={i} className="text-sm whitespace-pre-wrap">{o}</p>)}
        </section>
      )}

      {/* ── Aceite do cliente (a prova da entrega): sai sempre que ele confirmou, nas duas versões ── */}
      {d.aceite && (
        <section className="mt-6 border border-ok/30 bg-ok-claro rounded-lg p-4 flex items-start justify-between gap-4 flex-wrap" style={{ breakInside: "avoid" }} data-secao="aceite">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-ok-texto flex items-center gap-1.5"><BadgeCheck className="w-4 h-4" aria-hidden /> {d.aceite.ressalva ? t.aceiteRessalva : t.aceite}</p>
            <p className="text-sm font-semibold text-ink" data-aceite-relatorio-quem>{textoDoAceite(d.aceite)}</p>
            <p className="text-xs text-ink-muted" data-aceite-relatorio-prova>{comoFoiOAceite(d.aceite)}</p>
            {d.aceite.ressalva && (
              <p className="text-sm text-ink whitespace-pre-wrap break-words" data-aceite-relatorio-ressalva><strong>{t.ressalva}:</strong> {d.aceite.ressalva}</p>
            )}
            {d.aceite.avaliacao && (
              <div className="pt-1 space-y-0.5" data-aceite-relatorio-avaliacao={d.aceite.avaliacao}>
                <p className="text-sm text-ink flex items-center gap-2 flex-wrap"><strong>{t.avaliacao}:</strong> <Estrelas nota={d.aceite.avaliacao} tamanho="sm" /></p>
                {d.aceite.avaliacaoComentario && <p className="text-sm text-ink whitespace-pre-wrap break-words" data-aceite-relatorio-avaliacao-comentario>{d.aceite.avaliacaoComentario}</p>}
              </div>
            )}
          </div>
          {/* A assinatura vai com as outras, no bloco Assinaturas; com o bloco desligado, fica aqui */}
          {d.aceite.assinatura && !aceiteNoBloco && (
            <figure className="text-center shrink-0" data-aceite-relatorio-assinatura>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={d.aceite.assinatura} alt={`Assinatura de ${d.aceite.nome ?? "cliente"}`} className="h-16 max-w-[12rem] object-contain bg-white rounded" />
              <figcaption className="border-t border-ink/40 pt-1 text-xs font-semibold">{d.aceite.nome}</figcaption>
            </figure>
          )}
        </section>
      )}

      {/* ── Assinaturas: um bloco só, todas lado a lado ── */}
      {revisao && !blocoAssinaturas && (
        <section className="mt-8" style={SEM_QUEBRA} data-secao="assinatura-rt">
          <Titulo>{t.assinaturas}</Titulo>
          <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-4"><AssinaturaDoRt r={revisao} idioma={idioma} /></div>
        </section>
      )}
      {blocoAssinaturas && (!!revisao || d.assinaturas.coletadas.length > 0 || aceiteNoBloco || linhaRt || linhaCliente || executores.length > 0) && (
        <section className="mt-8" style={SEM_QUEBRA} data-secao="assinaturas">
          <Titulo>{t.assinaturas}</Titulo>
          <div className="grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 gap-4" data-lista-assinaturas>
            {d.assinaturas.coletadas.map((a) => {
              const visita = visitaDa(a.url);
              return <Assinatura key={a.url} a={a} idioma={idioma} detalhe={visita ? `${t.atividade} ${visita}` : null} />;
            })}
            {aceiteNoBloco && <div data-aceite-relatorio-assinatura><Assinatura a={{ ...aceiteNoBloco, rotulo: t.aceite }} idioma={idioma} /></div>}
            {revisao && <AssinaturaDoRt r={revisao} idioma={idioma} />}
            {linhaRt && (
              <LinhaParaAssinar nome={linhaRt.nome} atributos={{ "data-assinatura-rt": true }}>{linhaRt.registro}</LinhaParaAssinar>
            )}
            {linhaCliente && (
              <LinhaParaAssinar nome={d.assinaturas.clienteNome} atributos={{ "data-assinatura-cliente-linha": true }}>{t.cliente}</LinhaParaAssinar>
            )}
            {/* R1: quem executou, com a assinatura congelada na conclusão; liga e desliga à parte na configuração */}
            <CelulasExecutadoPor executores={executores} />
          </div>
        </section>
      )}
      {!blocoAssinaturas && <ExecutadoPor executores={executores} />}

      <RodapeDocumento empresa={d.empresa}>{t.documentoEletronico}</RodapeDocumento>
    </article>
  );
}

/**
 * O campo de assinatura do formulário é de alguém do cliente? Sim, menos quando o nome do campo diz que é da equipe
 * ("Assinatura do técnico", "do executor", "da empresa"). "Responsável no local" é do cliente.
 */
export function assinaturaDoCliente(rotulo: string): boolean {
  const r = rotulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\bcliente\b/.test(r)) return true;
  return !/\b(tecnic[oa]s?|executor(a|es)?|instalador(a|es)?|mecanic[oa]s?|auxiliar(es)?|ajudantes?|supervisor(a|es)?|encarregad[oa]s?|engenheir[oa]s?|colaborador(a|es)?|equipe|prestador(a|es)?|(da|pela) empresa|rt|art)\b/.test(r);
}
const mesmoNome = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Como no Field: o quadro com a assinatura e, embaixo, "Assinatura de ..." e quando foi assinada */
function Assinatura({ a, idioma, detalhe }: { a: { url: string; rotulo: string; nome: string | null; data: Date | null }; idioma: IdiomaRelatorio; detalhe?: string | null }) {
  const p = ASSINADO[idioma];
  return (
    <figure className="min-w-0" data-assinatura>
      <div className="flex h-24 items-center justify-center rounded-lg border border-surface-border bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.url} alt={a.rotulo} className="max-h-full max-w-full object-contain" />
      </div>
      <figcaption className="pt-1.5 text-xs">
        <span className="block font-semibold text-ink break-words">{a.nome ? `${p.de} ${a.nome}` : a.rotulo}</span>
        {a.nome && <span className="block text-ink-muted">{a.rotulo}</span>}
        {detalhe && <span className="block text-ink-muted">{detalhe}</span>}
        {a.data && <span className="block text-ink-subtle">{p.em}: {formatarDataHora(a.data)}</span>}
      </figcaption>
    </figure>
  );
}

/** O responsável técnico que revisou o relatório: o registro, a ART e quando assinou */
function AssinaturaDoRt({ r, idioma }: { r: AssinaturaRt; idioma: IdiomaRelatorio }) {
  return (
    <div data-assinatura-rt-revisao>
      <Assinatura a={{ url: r.url, nome: r.nome, rotulo: RESPONSAVEL_TECNICO[idioma], data: r.em }} idioma={idioma} detalhe={[r.registro, r.art && `ART ${numeroArt(r.art)}`].filter(Boolean).join(" · ") || null} />
    </div>
  );
}
const RESPONSAVEL_TECNICO: Record<IdiomaRelatorio, string> = { pt: "Responsável técnico", en: "Technical supervisor", es: "Responsable técnico" };

/** Quem ainda não assinou: a linha, na mesma altura dos quadros, com o nome embaixo */
function LinhaParaAssinar({ nome, children, atributos }: { nome: string; children?: React.ReactNode; atributos: Record<string, boolean> }) {
  return (
    <div className="min-w-0 text-xs" {...atributos}>
      <div className="h-24 border-b border-ink/40" />
      <p className="pt-1.5 font-semibold text-ink break-words">{nome}</p>
      {children && <p className="text-ink-muted break-words">{children}</p>}
    </div>
  );
}
const ASSINADO: Record<IdiomaRelatorio, { de: string; em: string }> = {
  pt: { de: "Assinatura de", em: "Assinado em" }, en: { de: "Signature of", em: "Signed on" }, es: { de: "Firma de", em: "Firmado el" },
};

function Titulo({ children, icone }: { children: React.ReactNode; icone?: React.ReactNode }) {
  // O título da seção não fica sozinho no fim da página
  return <h2 className="text-[11px] uppercase tracking-wider font-semibold text-ink-muted mb-1.5 flex items-center gap-1" style={PRESO_AO_SEGUINTE}>{icone}{children}</h2>;
}

/** "Foto de quem atendeu": a foto de perfil de cada presente ao lado dos nomes; sem foto, as iniciais */
function FotosDeQuemAtendeu({ quem }: { quem: NonNullable<SecaoAtividadeRelatorio["quem"]> }) {
  return (
    <span className="flex shrink-0 gap-1" data-quem-atendeu>
      {quem.fotoEquipe?.url && <AvatarTecnico nome="Equipe" fotoUrl={quem.fotoEquipe.url} size={36} title="" className="border-surface-border" />}
      {quem.pessoas.map((p) => <AvatarTecnico key={p.tecnicoId} nome={p.nome} fotoUrl={p.foto?.url || null} size={36} className="border-surface-border" />)}
    </span>
  );
}

/** R12: o "Produto aplicado" na visita (produto, fabricante e registro) e o método; cada parte com a sua chave */
function ProdutoAplicado({ h, produto, metodo, idioma }: { h: SecaoAtividadeRelatorio["higienizacao"]; produto: boolean; metodo: boolean; idioma: IdiomaRelatorio }) {
  const t = textosRelatorio(idioma);
  const campos = h && produto ? CAMPOS_PRODUTO_APLICADO.filter((c) => h[c.campo]) : [];
  const comMetodo = metodo && !!h?.metodo;
  if (!h || (!campos.length && !comMetodo)) return null;
  return (
    <div className="mt-4" style={SEM_QUEBRA} data-parte="produtoAplicado">
      <Titulo>{t.produtoAplicado}</Titulo>
      {campos.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs" data-higienizacao-produto>
          {campos.map((c) => <Dado key={c.campo} rotulo={t[c.campo]} valor={h[c.campo]!} />)}
        </dl>
      )}
      {comMetodo && <p className="mt-2 text-sm text-ink whitespace-pre-wrap" data-higienizacao-metodo><span className="font-semibold">{t.metodo}:</span> {h.metodo}</p>}
    </div>
  );
}

function Dado({ rotulo, valor, destaque, largo, antes, ...marcas }: { rotulo: string; valor: string; destaque?: "ok" | "erro"; largo?: boolean; /** à esquerda do valor */ antes?: React.ReactNode } & { [marca: `data-${string}`]: boolean }) {
  return (
    <div className={cn("rounded-md bg-surface-alt px-2.5 py-1.5", largo && "col-span-full")} {...marcas}>
      <dt className="text-[10px] uppercase tracking-wider text-ink-muted">{rotulo}</dt>
      <dd className={cn("font-semibold break-words", antes && "mt-1 flex items-center gap-2", destaque === "ok" ? "text-success-700" : destaque === "erro" ? "text-atrasado" : "text-ink")}>{antes || null}{antes ? <span className="min-w-0">{valor}</span> : valor}</dd>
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
export function EtiquetaSituacao({ situacao, discreta = false, idioma = "pt" }: { situacao: SituacaoEquipamento; discreta?: boolean; idioma?: IdiomaRelatorio }) {
  return <span className={cn("inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap", (discreta ? COR_SITUACAO_DISCRETA : COR_SITUACAO)[situacao])} data-situacao={situacao}>{palavraNoIdioma(ROTULO_SITUACAO[situacao], idioma)}</span>;
}

/**
 * "Serviços adicionais": o que o cliente pediu a mais na visita — mesma OS, mesmo relatório, em
 * destaque. A situação da cobrança e quem registrou ficam na OS, no sistema (relatório único: o mesmo para todos).
 */
export function SecaoAdicionais({ adicionais, fotos, parte = false }: { adicionais: AdicionalRelatorio[]; fotos: boolean; /** a2: dentro da seção da atividade */ parte?: boolean }) {
  if (!adicionais.length) return null;
  return (
    // Sem `break-inside: avoid` na seção inteira (com muitas fotos ele deixava a página em branco ou era ignorado): o
    // que não se parte é cada cabeçalho junto da primeira linha de fotos dele, e cada linha
    <section className="mt-5" {...(parte ? { "data-parte": "adicionais" } : { "data-secao": "adicionais" })}>
      <Titulo icone={<Sparkles className="w-3.5 h-3.5" />}>Serviços adicionais ({adicionais.length})</Titulo>
      <div className="space-y-2">
        {adicionais.map((a) => {
          const cabeca = (
            <div className="space-y-1 mb-1" data-cabeca-adicional>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider bg-acento text-white px-1.5 py-0.5 rounded">Adicional</span>
                <span className="text-[11px] text-ink-muted">{[a.atividade, a.equipamento].filter(Boolean).join(" · ")}</span>
              </div>
              <p className="text-sm text-ink whitespace-pre-wrap">{a.descricao}</p>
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
export function BlocoEquip({ b, checklist, fotos, contagem = true, idioma = "pt", modo = "aberto", ancora = `equipamento-${b.id}` }: {
  b: BlocoEquipamento; checklist: boolean; fotos: boolean; contagem?: boolean; idioma?: IdiomaRelatorio;
  /** Na tela: "recolhido" (só o cabeçalho e a contagem), "fotosRecolhidas" (só as fotos no botão), "verMais" (o começo do formulário) ou "aberto" */
  modo?: ModoDoBloco;
  /** O id do bloco na página: o mesmo equipamento em duas visitas tem um para cada */
  ancora?: string;
}) {
  const t = textosRelatorio(idioma);
  const w = (s: string) => palavraNoIdioma(s, idioma);
  const r = b.resumoChecklist;
  const temChecklist = b.checklistTipo.length > 0 || b.checklist.length > 0;
  const comFotos = fotos && b.fotos.length > 0;
  // R4 (pedido do Edione): a miniatura (foto do cadastro ou ícone do tipo), a SALA como título, o setor menor, a
  // identificação embaixo e a situação como etiqueta discreta. A unidade não se repete aqui (já está no topo)
  const setor = b.local.principal ? b.local.complemento : null;
  const recolhido = modo === "recolhido";
  const cabecalho = (
    <div className={cn("flex items-start gap-3", recolhido ? "print:mb-2" : "mb-2")} style={PRESO_AO_SEGUINTE} data-cabecalho-equipamento>
      <MiniaturaEquipamento b={b} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1" data-local>
          <span className="font-semibold text-ink text-base" data-sala>{tituloDoEquipamento(b)}</span>
          {setor && <span className="text-xs text-ink-muted" data-setor>{setor}</span>}
          {b.situacao && <EtiquetaSituacao situacao={b.situacao} discreta idioma={idioma} />}
        </p>
        <p className="text-xs text-ink-muted break-words" data-identificacao>{identificacaoEquipamento(b, { qr: true })}</p>
        {b.necessidade && <p className="text-xs text-ink mt-0.5" data-necessidade><span className="font-semibold">{t.precisa}:</span> {b.necessidade}</p>}
        {/* R4: nunca uma contagem zerada (só o que tem) e, na vistoria, sem as etiquetas */}
        {checklist && contagem && !recolhido && r.ok + r.atencao + r.naoSeAplica + (r.medicoes ?? 0) > 0 && (
          <p className="mt-1 flex flex-wrap gap-1.5 text-[11px]" data-resumo-checklist>
            {r.ok > 0 && <span className="px-1.5 py-0.5 rounded bg-ok-claro text-ok-texto font-semibold">{r.ok} OK</span>}
            {r.atencao > 0 && <span className="px-1.5 py-0.5 rounded bg-atencao-claro text-atencao-texto font-semibold">{r.atencao} {w("Atenção")}</span>}
            {r.naoSeAplica > 0 && <span className="px-1.5 py-0.5 rounded bg-surface-linha text-ink-muted font-semibold">{r.naoSeAplica} {w("Não se aplica")}</span>}
            {(r.foraDaFaixa ?? 0) > 0 && <span className="px-1.5 py-0.5 rounded bg-atencao-claro text-atencao-texto font-semibold" data-resumo-fora>{r.foraDaFaixa} {t.foraEsperado.toLowerCase()}</span>}
            {(r.medicoes ?? 0) > 0 && <span className="px-1.5 py-0.5 rounded bg-primary-50 text-primary-700 font-semibold">{r.medicoes} {r.medicoes === 1 ? t.medicao : t.medicoes}</span>}
          </p>
        )}
      </div>
    </div>
  );
  // A primeira parte do conteúdo, que vai presa ao cabeçalho num bloco só
  const tipoPrimeiro = checklist && b.checklistTipo.length > 0;
  const formPrimeiro = checklist && !tipoPrimeiro && b.checklist.length > 0;
  const inicio = tipoPrimeiro ? <ChecklistTipo grupos={b.checklistTipo} parte="inicio" idioma={idioma} />
    : formPrimeiro ? <Checklist grupos={b.checklist} parte="inicio" idioma={idioma} />
      : null; // sem checklist, nada: o cliente não precisa ler o que ficou por preencher
  // O que vem depois do começo do formulário. Na tela do cliente fica no "Ver mais" do Field; no papel, inteiro
  // Jornada 20/12: as fotos (antes, depois, filtros...) ficam FORA do "Ver mais": no link, o cliente via só 3 itens do
  // formulário por equipamento e nenhuma foto, a não ser abrindo um por um. O "Ver mais" guarda só o resto do formulário
  const temRestoFormulario = (tipoPrimeiro && (partes(b.checklistTipo, "resto").length > 0 || b.checklist.length > 0))
    || (checklist && !tipoPrimeiro && (formPrimeiro ? partes(b.checklist, "resto").length > 0 : b.checklist.length > 0))
    || (checklist && b.observacoes.length > 0);
  const restoFormulario = (
    <>
      {tipoPrimeiro && <ChecklistTipo grupos={b.checklistTipo} parte="resto" idioma={idioma} />}
      {checklist && <Checklist grupos={b.checklist} parte={formPrimeiro ? "resto" : undefined} idioma={idioma} />}
      {checklist && b.observacoes.length > 0 && (
        <div style={SEM_QUEBRA} data-observacao-equipamento>
          <p className="text-[11px] font-semibold text-ink-muted" style={PRESO_AO_SEGUINTE}>{t.observacaoTecnico}</p>
          {b.observacoes.map((o, i) => <p key={i} className="text-sm whitespace-pre-wrap">{o}</p>)}
        </div>
      )}
    </>
  );
  // Em Atenção ou Parado, numa OS com vários: só as fotos ficam atrás do botão, e o formulário e as observações, à vista
  const contagemFotos = modo === "fotosRecolhidas" && comFotos ? conteudoDoBloco(b, { checklist: false, fotos }, idioma) : null;
  const guardadas = contagemFotos && <FotosRecolhiveis abrir={contagemFotos} fechar={t.recolher} nome={tituloDoEquipamento(b)}><FotosRelatorio fotos={b.fotos} /></FotosRecolhiveis>;
  const fotosDepois = guardadas || (comFotos && inicio ? <FotosRelatorio fotos={b.fotos} /> : null);
  const classe = "pt-4 pb-2 border-t-2 border-surface-border first:border-t-0 first:pt-1 space-y-2 scroll-mt-4";
  const conteudo = conteudoDoBloco(b, { checklist, fotos }, idioma);
  if (recolhido && conteudo) return (
    <div id={ancora} className={cn(classe, "max-print:pb-0")} data-equipamento={b.id}>
      <AparelhoRecolhivel ancora={ancora} cabecalho={cabecalho} inicio={inicio} abrir={conteudo} fechar={t.recolher} nome={tituloDoEquipamento(b)} estiloInicio={SEM_QUEBRA}>
        {restoFormulario}
        {comFotos && <FotosRelatorio fotos={b.fotos} />}
      </AparelhoRecolhivel>
    </div>
  );
  return (
    // Separação entre um equipamento e o outro: espaço e uma linha, sem caixa (R4)
    <div id={ancora} className={classe} data-equipamento={b.id}>
      {inicio || !comFotos || guardadas
        ? <div style={SEM_QUEBRA} data-inicio-equipamento>{cabecalho}{inicio}</div>
        : <FotosRelatorio fotos={b.fotos} cabeca={cabecalho} />}
      {modo === "verMais" && temRestoFormulario ? <VerMaisRelatorio verMais={t.verMais} verMenos={t.verMenos}>{restoFormulario}</VerMaisRelatorio> : restoFormulario}
      {fotosDepois}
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
 * e a observação do item. A observação em áudio fica na OS, no sistema (o relatório é o mesmo para todos).
 */
export function ChecklistTipo({ grupos, parte, idioma = "pt" }: { grupos: ChecklistTipoRelatorio[]; parte?: Parte; idioma?: IdiomaRelatorio }) {
  const t = textosRelatorio(idioma);
  const ps = partes(grupos, parte);
  if (!ps.length) return null;
  return (
    <div className="space-y-2">
      {ps.map(({ g, i, de }) => (
        <div key={i} data-checklist-tipo={parte ?? ""}>
          {grupos.length > 1 && !de && <p className="text-[11px] font-semibold text-ink-muted" style={PRESO_AO_SEGUINTE}>{t.checklist}: {g.atividade}</p>}
          <ul className={cn("divide-y divide-dashed divide-surface-border/80", de > 0 && "border-t border-dashed border-surface-border/80")}>
            {g.itens.map((it, j) => (
              <li key={j} className="py-1" style={SEM_QUEBRA} data-item-relatorio data-status={it.status ?? ""}>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-ink">{it.texto}</span>
                  {it.status
                    ? <span className={cn("shrink-0 text-[11px] font-semibold px-1.5 py-0.5 rounded border", COR_STATUS_REL[it.status])}>{palavraNoIdioma(ROTULO_STATUS[it.status], idioma)}</span>
                    : it.medicao
                      ? <span className={cn("shrink-0 text-xs font-bold tabular-nums", it.medicao.fora ? "text-atencao-texto" : "text-ink")} data-medicao-relatorio data-fora={it.medicao.fora || undefined}>{textoMedicao(it.medicao)}</span>
                      : <span className="shrink-0 text-[11px] text-ink-subtle">—</span>}
                </div>
                {it.medicao?.faixa && (
                  <p className={cn("text-[11px] mt-0.5", it.medicao.fora ? "text-atencao-texto font-semibold" : "text-ink-subtle")} data-faixa-relatorio>
                    {it.medicao.fora ? t.foraEsperado : t.esperado}: {textoFaixa(it.medicao.faixa, it.medicao.unidade)}
                  </p>
                )}
                {it.observacao && <p className="text-xs text-ink-muted whitespace-pre-wrap mt-0.5">{it.observacao}</p>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function Checklist({ grupos, parte, idioma = "pt" }: { grupos: GrupoChecklist[]; parte?: Parte; idioma?: IdiomaRelatorio }) {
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
                <dd className={cn("font-medium text-right whitespace-pre-wrap", it.tipo === "SIM_NAO" && (it.valor === "Sim" ? "text-success-700" : it.valor === "Atenção" ? "text-atencao-texto" : "text-atrasado"))}>{it.tipo === "SIM_NAO" ? palavraNoIdioma(it.valor, idioma) : it.valor}</dd>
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
export function SecaoFotosServico({ fotos, titulo = TITULO_FOTOS_GERAIS }: { fotos: FotoRelatorio[]; titulo?: string }) {
  if (!fotos.length) return null;
  return (
    <section className="mt-5" data-secao="fotosServico">
      {/* o título da seção vai no bloco da primeira linha de fotos */}
      <FotosRelatorio fotos={fotos} tituloUnico={false} pequena cabeca={<Titulo icone={<Camera className="w-3.5 h-3.5" />}>{titulo} ({fotos.length})</Titulo>} />
    </section>
  );
}

/** G8: "19/12/2026 08:00" (o "às" de formatarDataHora não cabe na grade do topo) */
const DATA_E_HORA = "dd/MM/yyyy HH:mm";
const hora = (d: Date | string) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

function duracao(min: number | null) {
  if (!min) return "—";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}
