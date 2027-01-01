import type { Metadata } from "next";
import Link from "next/link";
import { partesSemRepetir } from "@/lib/publico/local";
import { notFound } from "next/navigation";
import { FileText, Headset, MessageSquareWarning } from "lucide-react";
import { equipamentosQuePrecisamDeAtencao, reclamacaoNoPortal } from "@/lib/ocorrencias/portal-server";
import { AtencaoPortal } from "@/components/portal/atencao-portal";
import { requirePortalSession, exigePermissao, podeVerChamados, escopoDasOs } from "@/lib/portal-server";
import { equipamentoDoPortal, type AtendimentoPortal } from "@/lib/portal/equipamentos-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { temModulo } from "@/lib/modulos/servidor";
import { PortalDados, PortalSecao, PortalTitulo, diaBR } from "@/components/portal/portal-ui";
import { FotoEquipamento } from "@/components/portal/foto-equipamento";
import { Situacao } from "@/components/portal/equipamentos-portal";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { hojeISO } from "@/lib/pmoc";
import { linkDoRelatorioNoPortal } from "@/lib/portal/paginas-publicas";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Portal · Equipamento" };
export const dynamic = "force-dynamic";

const COLUNAS_ATENDIMENTOS: ColunaPro[] = [
  { id: "data", titulo: "Data", largura: 110 },
  { id: "os", titulo: "Atendimento", largura: 130 },
  { id: "servico", titulo: "Serviço", obrigatoria: true, minimo: 180 },
  { id: "status", titulo: "Situação", largura: 140 },
  { id: "relatorio", titulo: "Relatório", largura: 150 },
];

/**
 * O equipamento no portal: os dados, a situação, o histórico de atendimentos (cada OS com o relatório do cliente), as
 * ocorrências do PMOC e "Abrir chamado" já com o equipamento. Cada bloco segue a permissão do contato.
 */
export default async function PortalEquipamento({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePortalSession();
  if (!exigePermissao(sessao, "verEquipamentos")) return <SemAcesso />;
  // Caçada do portal P-2: com o módulo Equipamentos desligado, o detalhe (aberto por um link salvo) também some, como a lista
  if (!(await temModulo(sessao.user.empresaId, "equipamentos"))) return <PortalDesligado secao />;
  const { id } = await params;
  const d = await equipamentoDoPortal(sessao.user, id, { verAtendimentos: podeVerChamados(sessao), verOcorrencias: exigePermissao(sessao, "verDocumentos"), escopo: escopoDasOs(sessao.user) });
  if (!d) notFound();
  const e = d.equipamento;
  const abrir = exigePermissao(sessao, "abrirChamados");
  // A34: a situação aberta deste equipamento e a reclamação já com ele (Configurações › Ocorrências › Portal do cliente)
  const [atencao, reclamar] = await Promise.all([
    equipamentosQuePrecisamDeAtencao(sessao.user).then((l) => l.filter((o) => o.equipamentoId === e.id)),
    abrir ? reclamacaoNoPortal(sessao.user.empresaId) : Promise.resolve(false),
  ]);

  return (
    <div className="space-y-6" data-equipamento-detalhe={e.id}>
      <PortalTitulo
        voltar={{ href: "/portal/equipamentos", rotulo: "Equipamentos" }}
        titulo={e.nome}
        // Decisão 9 (jornada 20/12): quando o nome é a sala, o aparelho vem primeiro na linha de apoio
        descricao={partesSemRepetir([e.aparelho, e.local, e.setor]).join(" · ")}
        acoes={abrir ? (
          <>
            {reclamar && (
              <Link href={`/portal/reclamacao?equipamento=${e.id}`} className="btn-secondary" data-reclamacao-equipamento>
                <MessageSquareWarning className="w-4 h-4" aria-hidden /> Registrar reclamação
              </Link>
            )}
            <Link href={`/portal/chamados/novo?equipamento=${e.id}`} className="btn-primary" data-abrir-chamado-equipamento>
              <Headset className="w-4 h-4" aria-hidden /> Abrir chamado
            </Link>
          </>
        ) : undefined}
      />

      <AtencaoPortal itens={atencao} />

      <section className="bg-white rounded-card border border-surface-border shadow-card p-5 grid gap-6 md:grid-cols-[220px_1fr]">
        <FotoEquipamento src={e.foto} nome={e.nome} tamanho="lg" />
        <div className="space-y-5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Situacao e={e} hoje={hojeISO()} />
            {e.etiqueta && <StatusPill tom="previsto" data-etiqueta-equipamento>Etiqueta {e.etiqueta}</StatusPill>}
          </div>
          <PortalDados itens={[
            { rotulo: "Última manutenção", valor: e.ultima ? diaBR(e.ultima) : "Nenhuma registrada" },
            // Rodada 3 (PR 3): sem o vermelho de atrasada; no PMOC, sem data que ainda vem, "A agendar"
            { rotulo: "Próxima prevista", valor: e.proxima ? <span className="tabular-nums">{diaBR(e.proxima)}</span> : e.pmoc ? "A agendar" : "Sem previsão" },
            { rotulo: "Tipo", valor: e.tipo },
            { rotulo: "Marca", valor: e.marca },
            { rotulo: "Modelo", valor: e.modelo },
            { rotulo: "Capacidade", valor: e.capacidade },
            { rotulo: "Nº de série", valor: e.numeroSerie },
            { rotulo: "TAG", valor: e.tag },
            { rotulo: "Fluido refrigerante", valor: e.fluido },
            { rotulo: "Tensão", valor: e.tensao },
            { rotulo: "Instalação", valor: e.instalacao ? diaBR(e.instalacao) : null },
            { rotulo: "Garantia até", valor: e.garantiaAte ? diaBR(e.garantiaAte) : null },
          ]} />
        </div>
      </section>

      {d.atendimentos && (
        <PortalSecao titulo="Histórico de atendimentos" apoio={d.atendimentos.length || undefined} corpo="lista" data-historico-equipamento>
          {!d.atendimentos.length ? (
            <PrimeiraVez compacto frase="Nenhum atendimento registrado." texto="As visitas e os chamados deste equipamento aparecem aqui." />
          ) : (
            <HistoricoDeAtendimentos itens={d.atendimentos} />
          )}
        </PortalSecao>
      )}

      {/* O histórico do que saiu deste lugar, só para leitura (o inativo não tem página no portal) */}
      {d.anteriores.map((a) => (
        <PortalSecao key={a.id} titulo="Equipamento anterior" apoio={a.rotulo} corpo="lista" data-historico-anterior={a.id}>
          {a.atendimentos.length ? <HistoricoDeAtendimentos itens={a.atendimentos} /> : <p className="px-5 py-4 text-sm text-ink-muted">Nenhum atendimento registrado.</p>}
        </PortalSecao>
      ))}

      {/* PC-14: sem ocorrência, o bloco não aparece (bloco vazio não ajuda; o cliente sem PMOC via um bloco do PMOC) */}
      {!!d.ocorrencias?.length && (
        <PortalSecao titulo="Ocorrências do PMOC" apoio={d.ocorrencias.length} corpo="lista" data-ocorrencias-equipamento>
          <ul className="divide-y divide-surface-linha">
            {d.ocorrencias.map((o) => (
              <li key={o.id} className="px-5 py-3.5 flex items-start justify-between gap-3" data-ocorrencia-equipamento={o.id}>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs text-ink-muted"><span className="tabular-nums">{diaBR(o.data)}</span> · Gravidade {o.gravidade.toLowerCase()}</p>
                  <p className="text-sm text-ink break-words">{o.descricao}</p>
                  {o.resolucao && <p className="text-xs text-ink-muted break-words">Resolução{o.resolvidaEm ? ` (${diaBR(o.resolvidaEm)})` : ""}: {o.resolucao}</p>}
                </div>
                <StatusPill tom={o.aberta ? "atencao" : "ok"} className="shrink-0">{o.situacao}</StatusPill>
              </li>
            ))}
          </ul>
        </PortalSecao>
      )}
    </div>
  );
}

/** Os atendimentos de um equipamento (o atual ou o anterior): a tabela e, no celular, a lista */
function HistoricoDeAtendimentos({ itens }: { itens: AtendimentoPortal[] }) {
  return (
    <TabelaPro
      tela="portal-equipamento-atendimentos" preferencia="navegador" colunas={COLUNAS_ATENDIMENTOS}
      linhas={itens.map((a) => ({
        id: a.id, href: `/portal/chamados/${a.id}`, atributos: { "data-atendimento-equipamento": a.id }, titulos: { servico: a.servico },
        celulas: {
          data: <span className="tabular-nums">{diaBR(a.data)}</span>,
          os: <Link href={`/portal/chamados/${a.id}`} className="font-mono text-xs font-semibold text-acento hover:underline">{a.numero}</Link>,
          servico: <span className="truncate block">{a.servico}</span>,
          status: <StatusPill tom={TOM_ESTAGIO_OS[a.statusCodigo] ?? "previsto"}>{a.status}</StatusPill>,
          relatorio: a.relatorio
            ? <a href={linkDoRelatorioNoPortal(a.relatorio)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-acento hover:underline" data-relatorio-atendimento><FileText className="w-3.5 h-3.5" aria-hidden /> Ver relatório</a>
            : <span className="text-ink-muted">—</span>,
        },
      }))}
      cartoes={
        <ul className="divide-y divide-surface-linha">
          {itens.map((a) => (
            <li key={a.id} className="px-4 py-3 flex items-start justify-between gap-3" data-atendimento-equipamento={a.id}>
              <Link href={`/portal/chamados/${a.id}`} className="min-w-0">
                <p className="text-sm font-medium text-ink truncate">{a.servico}</p>
                <p className="text-xs text-ink-muted"><span className="font-mono">{a.numero}</span> · {diaBR(a.data)}</p>
              </Link>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <StatusPill tom={TOM_ESTAGIO_OS[a.statusCodigo] ?? "previsto"} tamanho="sm">{a.status}</StatusPill>
                {a.relatorio && <a href={linkDoRelatorioNoPortal(a.relatorio)} target="_blank" rel="noopener noreferrer" className="text-xs text-acento hover:underline">Relatório</a>}
              </div>
            </li>
          ))}
        </ul>
      }
    />
  );
}
