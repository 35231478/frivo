import {
  formatarCpfCnpj, formatarData, formatarMoeda, formatarTelefone,
  nomeMes, TITULO_RELATORIO,
} from "@/lib/utils";
import { horasReais, textoQuandoFeita } from "@/lib/relatorio-os/horas";
import type { Intervalo } from "@/lib/pausas/regras";
import { AssinaturaRt, EquipamentosTabela, LinhasContratoRt, type EquipamentoInfo } from "@/components/relatorio/cabecalho-relatorio";
import { rtDoRelatorio, type PmocDaOs } from "@/lib/pmoc-rt-relatorio";
import { BlocosEquipamentos, SecaoAdicionais, SecaoFotosServico } from "@/components/relatorio/relatorio-os-documento";
import type { AdicionalRelatorio, BlocoEquipamento, FotoRelatorio } from "@/lib/relatorio-os/dados";
import { nomesTecnicosAtividade, textoTecnicosAtividade } from "@/lib/atividade-equipe";
import { FotosRelatorio, SEM_QUEBRA } from "@/components/relatorio/fotos-relatorio";
import { ExecutadoPor } from "@/components/relatorio/executado-por";
import type { ExecutorRelatorio } from "@/lib/relatorio-os/executado-por";

/** `arquivoCheio`: a foto já apontada para a rota do link (lib/relatorio-os/foto-link › linkarRespostas) */
interface Resposta { id?: string; resposta: string | null; arquivoUrl: string | null; arquivoCheio?: string | null; campo: { label: string; tipo: string } }
interface Atividade {
  id: string; titulo: string; criadoEm: Date | string; resumo: string | null;
  /** As horas reais que o app gravou (lib/relatorio-os/horas); sem elas, o dia agendado */
  iniciadaEm?: Date | string | null; concluidaEm?: Date | string | null; dataAgendada?: Date | string | null;
  avisosCliente?: { evento: string; registradoEm: Date | string }[]; pausas?: Intervalo[];
  tecnico?: { nome: string } | null; tipoOs?: { nome: string } | null; respostas: Resposta[];
  tecnicosEquipe?: { tecnico: { nome: string } }[]; equipe?: { nome: string } | null;
}
type Equip = EquipamentoInfo;

export interface RelatorioDocumentoProps {
  relatorio: {
    numero: string; tipo: string; status: string; mesReferencia: number; anoReferencia: number;
    valorFinanceiro: unknown; observacao: string | null; criadoEm: Date | string;
    assinadoPor?: string | null; assinadoCpf?: string | null; assinaturaUrl?: string | null; assinadoEm?: Date | string | null;
  };
  empresa: {
    nome: string; nomeFantasia?: string | null; cnpj: string; email?: string | null; telefone?: string | null;
    logo?: string | null; endereco?: string | null; numero?: string | null; complemento?: string | null;
    bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null;
  };
  os: {
    numero: string; descricao: string; criadoEm: Date | string; dataInicio?: Date | string | null; dataConclusao?: Date | string | null;
    cliente: {
      nome: string; nomeFantasia?: string | null; cpfCnpj: string; logo?: string | null; email?: string | null; telefone?: string | null;
      endereco?: string | null; numero?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null;
    };
    contrato?: { numero: string; artNumero?: string | null; responsavelTecnico?: { nome: string; crea?: string | null } | null } | null;
    /** O plano PMOC de que a OS veio (o RT e a ART dele vão no relatório) */
    pmoc?: PmocDaOs | null;
    unidade?: { nome: string } | null;
    atividades: Atividade[];
  };
  equipamentos: Equip[];
  /** Blocos dos equipamentos ATENDIDOS (checklist, fotos e observação de cada um); sem eles, a tabela simples */
  blocos?: BlocoEquipamento[];
  /** Serviços adicionais pedidos na visita (destacados) */
  adicionais?: AdicionalRelatorio[];
  /** Fotos do serviço (app) que não são de um equipamento atendido */
  fotosServico?: FotoRelatorio[];
  /** DOC-34: quem executou (lib/relatorio-os/executado-por-server › executadoPorDoRelatorio) */
  executadoPor?: ExecutorRelatorio[];
}

function n(v: unknown): number { return typeof v === "number" ? v : Number(v ?? 0); }
function ehImagem(url: string | null): boolean { return !!url && /^data:image\//.test(url); }

function enderecoStr(e: any): string {
  const p: string[] = [];
  if (e.endereco) p.push(`${e.endereco}${e.numero ? `, ${e.numero}` : ""}`);
  if (e.bairro) p.push(e.bairro);
  if (e.cidade && e.estado) p.push(`${e.cidade}/${e.estado}`);
  if (e.cep) p.push(`CEP ${e.cep}`);
  return p.join(" — ");
}

export function RelatorioDocumento({ relatorio, empresa, os, equipamentos, blocos, adicionais = [], fotosServico = [], executadoPor = [] }: RelatorioDocumentoProps) {
  const rt = rtDoRelatorio(os);
  // a foto já apontada para a rota do link (arquivoCheio) ou a imagem embutida
  const ehFoto = (r: Resposta) => !!r.arquivoCheio || ehImagem(r.arquivoUrl);
  const cards = os.atividades
    .map((a) => ({ a, fotos: a.respostas.filter(ehFoto), textos: a.respostas.filter((r) => !ehFoto(r) && (r.resposta ?? "").trim()) }))
    // DOC-33: com os blocos de equipamento, o card sem texto, resumo nem foto (ex.: "Limpeza química" vazio) não sai
    .filter((c) => !blocos || c.textos.length > 0 || !!(c.a.resumo ?? "").trim() || c.fotos.length > 0);
  // Todos os técnicos das atividades (responsáveis e membros das equipes)
  const equipe = [...new Set(os.atividades.flatMap((a) => nomesTecnicosAtividade(a)))];
  const tipos = [...new Set(os.atividades.map((a) => a.tipoOs?.nome).filter(Boolean))] as string[];

  return (
    <div className="bg-white text-ink">
      {/* CABEÇALHO */}
      <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-primary-500">
        <div className="flex items-start gap-4 flex-1 min-w-0">
          {empresa.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={empresa.logo} alt={empresa.nome} className="w-20 h-20 object-contain rounded-lg border border-surface-border" />
          ) : (
            <div className="w-20 h-20 rounded-lg bg-acento flex items-center justify-center text-white font-display text-2xl font-bold">
              {empresa.nome.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-ink">{empresa.nomeFantasia ?? empresa.nome}</h1>
            <p className="text-xs text-ink-muted">CNPJ {formatarCpfCnpj(empresa.cnpj)}</p>
            {enderecoStr(empresa) && <p className="text-xs text-ink-muted mt-0.5">{enderecoStr(empresa)}</p>}
            <p className="text-xs text-ink-muted mt-0.5">
              {empresa.telefone && `Tel: ${formatarTelefone(empresa.telefone)}`}{empresa.email && ` · ${empresa.email}`}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono text-xl font-bold text-primary-600">{relatorio.numero}</p>
          <p className="text-xs text-ink-muted">Ref.: {nomeMes(relatorio.mesReferencia)}/{relatorio.anoReferencia}</p>
          {/* Sem a etiqueta de situação ("Rascunho"): é interna; o aprovado tem a faixa própria na página */}
        </div>
      </div>

      <h2 className="text-center text-base font-bold tracking-wide text-ink my-5">{TITULO_RELATORIO[relatorio.tipo] ?? "RELATÓRIO"}</h2>

      {/* DADOS DO CONTRATO / CLIENTE */}
      {/* DOC-35: metade da largura para contrato/PMOC e RT (em 1/3, "Resp. técnico" e o nome do plano quebravam) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4 border-y border-surface-border" data-cliente-contrato>
        <div className="flex items-start gap-3">
          {os.cliente.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={os.cliente.logo} alt={os.cliente.nome} className="w-14 h-14 object-contain rounded border border-surface-border" />
          )}
          <div>
            <p className="text-xs uppercase tracking-wider text-ink-muted">Cliente</p>
            <p className="font-semibold text-ink">{os.cliente.nomeFantasia ?? os.cliente.nome}</p>
            <p className="text-sm text-ink-muted">CPF/CNPJ {formatarCpfCnpj(os.cliente.cpfCnpj)}</p>
            {enderecoStr(os.cliente) && <p className="text-sm text-ink-muted">{enderecoStr(os.cliente)}</p>}
          </div>
        </div>
        <div className="text-sm space-y-1">
          <LinhasContratoRt contrato={os.contrato} pmoc={os.pmoc} />
        </div>
      </div>

      {/* EXECUÇÃO */}
      <div className="py-4 border-b border-surface-border">
        <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Execução</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <div><span className="text-ink-muted block text-xs">OS</span><span className="font-mono font-semibold">{os.numero}</span></div>
          <div><span className="text-ink-muted block text-xs">Abertura</span>{formatarData(os.criadoEm)}</div>
          <div><span className="text-ink-muted block text-xs">Conclusão</span>{os.dataConclusao ? formatarData(os.dataConclusao) : "—"}</div>
          <div><span className="text-ink-muted block text-xs">Tipo</span>{tipos.length ? tipos.join(", ") : "—"}</div>
        </div>
        {equipe.length > 0 && <p className="text-sm mt-2"><span className="text-ink-muted">Equipe:</span> {equipe.join(", ")}</p>}
        {os.descricao && <p className="text-sm mt-2 text-ink-muted whitespace-pre-wrap">{os.descricao}</p>}
      </div>

      {/* EQUIPAMENTOS ATENDIDOS — ambiente e equipamento separados (tabela compartilhada) */}
      {blocos ? <BlocosEquipamentos blocos={blocos} /> : <EquipamentosTabela equipamentos={equipamentos} unidadeNome={os.unidade?.nome} />}
      <SecaoAdicionais adicionais={adicionais} fotos interna={false} />
      <SecaoFotosServico fotos={fotosServico} />

      {/* RELATÓRIO TÉCNICO — DOC-33: com os blocos de equipamento, só o card que tem o que mostrar (texto, resumo
          ou foto), e sem a equipe, que já está em Execução. Sem nenhum card, a seção não sai. */}
      {cards.length > 0 || !blocos ? (
      <div className="py-4 border-b border-surface-border" data-secao-relatorio-tecnico>
        <p className="text-xs uppercase tracking-wider text-ink-muted mb-3">Relatório técnico</p>
        {os.atividades.length === 0 && <p className="text-sm text-ink-subtle italic">Sem atividades registradas.</p>}
        <div className="space-y-4">
          {cards.map(({ a, fotos, textos }) => {
            // Sem `break-inside: avoid` na atividade inteira (com fotos passa de uma página): o cabeçalho e as linhas de fotos é que não se partem
            return (
              <div key={a.id} className="border border-surface-border rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 mb-2" style={SEM_QUEBRA}>
                  <p className="font-semibold text-ink">{a.titulo}</p>
                  {/* DOC-32: quando foi feita (as horas do app), nunca a data em que a atividade foi criada */}
                  <p className="text-xs text-ink-muted" data-quando-feita>{[textoQuandoFeita(horasReais(a)), blocos ? null : textoTecnicosAtividade(a)].filter(Boolean).join(" · ")}</p>
                </div>
                {textos.length > 0 && (
                  <div className="space-y-1 text-sm">
                    {textos.map((r, i) => (
                      <div key={i}><span className="text-ink-muted">{r.campo.label}:</span> <span className="text-ink">{r.resposta}</span></div>
                    ))}
                  </div>
                )}
                {a.resumo && textos.length === 0 && <pre className="text-sm text-ink whitespace-pre-wrap font-sans">{a.resumo}</pre>}
                {fotos.length > 0 && (
                  <div className="mt-3">
                    <FotosRelatorio tituloUnico={false}
                      fotos={fotos.map((r) => ({ url: r.arquivoUrl!, legenda: r.campo.label, ...(r.arquivoCheio && { urlCheia: r.arquivoCheio }) }))} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      ) : null}

      {/* FINANCEIRO */}
      {n(relatorio.valorFinanceiro) > 0 && (
        <div className="py-4 border-b border-surface-border">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Financeiro</p>
          <div className="flex justify-between max-w-xs ml-auto text-sm">
            <span className="text-ink-muted">Valor do período</span>
            <span className="font-bold text-success-700">{formatarMoeda(n(relatorio.valorFinanceiro))}</span>
          </div>
        </div>
      )}

      {relatorio.observacao && (
        <div className="py-4 border-b border-surface-border">
          <p className="text-xs uppercase tracking-wider text-ink-muted mb-2">Observações</p>
          <p className="text-sm whitespace-pre-wrap">{relatorio.observacao}</p>
        </div>
      )}

      {/* DOC-34: quem executou, com a assinatura do cadastro, como no relatório da OS */}
      <ExecutadoPor executores={executadoPor} />

      {/* RODAPÉ / ASSINATURA (sem RT, sem a linha "Responsável técnico" sem nome) */}
      <div className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-end">
        <div>
          {relatorio.assinaturaUrl ? (
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={relatorio.assinaturaUrl} alt="Assinatura" className="h-20 object-contain" />
              <div className="border-t border-ink/40 pt-1 text-sm">
                <p className="font-semibold">{relatorio.assinadoPor}</p>
                {relatorio.assinadoCpf && <p className="text-xs text-ink-muted">CPF {formatarCpfCnpj(relatorio.assinadoCpf)}</p>}
                {relatorio.assinadoEm && <p className="text-xs text-ink-muted">Aprovado em {formatarData(relatorio.assinadoEm, "dd/MM/yyyy 'às' HH:mm")}</p>}
              </div>
            </div>
          ) : rt ? (
            <div className="mt-10 border-t border-ink/40 pt-1 text-sm text-center">
              <AssinaturaRt rt={rt} />
            </div>
          ) : null}
        </div>
        <div className="text-right text-xs text-ink-subtle">
          <p>Emitido em {formatarData(relatorio.criadoEm, "dd/MM/yyyy 'às' HH:mm")}</p>
          <p className="mt-1">{empresa.nomeFantasia ?? empresa.nome} · Documento eletrônico — Frivo</p>
        </div>
      </div>
    </div>
  );
}
