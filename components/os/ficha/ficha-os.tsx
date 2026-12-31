"use client";

/**
 * FICHA DA OS, parte 3 — a coluna da direita: a ficha (quem, onde, quando) e a descrição do pedido.
 *
 * Junta o que o Resumo tinha em dois cartões, "Cliente e local" e "Datas", num cartão só, estreito, que
 * fica ao lado do atendimento. O lápis do cliente e do local continua o mesmo (corrige o CADASTRO e vale
 * com a OS fechada: a trava é das linhas, não do cadastro).
 */
import Link from "next/link";
import { FileText, MapPin, User } from "lucide-react";
import { Card, CardTitulo } from "@/components/ui/card";
import { EditarNoContexto } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE, UNIDADE } from "@/components/cadastro-rapido/definicoes";
import { ObraDaOsInfo } from "@/components/projetos/obra-da-os";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { formatarDataHora, LABELS_PRIORIDADE } from "@/lib/utils";
import { formatarDiaCivil } from "@/lib/os/prazos";
import { LinhaOrigem, LinhaPrazoDaOs, LinhaResponsavel, LinhasDoOrcamento } from "@/components/os/ficha/dados-ficha";
import { quemAbriu, telefoneDoContato } from "@/lib/os/quem-abriu";
import type { CentralOs } from "@/lib/os/central";

export function FichaOs({ os, central, onAtualizado, mais = false }: {
  os: any;
  /**
   * OS bem igual ao Field (parte 1): o que só o Frivo tem, dentro de "Mais informações" no fim da Geral. Sem o cliente
   * e o local (estão em Dados do cliente) e sem a descrição (está em Dados da OS); as observações ficam.
   */
  mais?: boolean;
  central: Pick<CentralOs, "prazoOs">;
  /** O cadastro do cliente ou do local foi corrigido daqui: a tela acompanha */
  onAtualizado?: (parcial: any) => void;
}) {
  const { pode } = usePermissoes();
  const { tem: temModulo } = useModulos(); // PMOC desligado: o nome do plano fica (é da OS), o link não
  const abriu = quemAbriu(os);

  return (
    <div className="space-y-5" data-ficha-os>
      <Card as="section" data-cartao="informacoes" className={mais ? "!p-0 !border-0 !shadow-none" : undefined}>
        {!mais && <CardTitulo icone={User}>Ficha</CardTitulo>}
        <dl className="space-y-2 text-sm">
          {/* a prioridade saiu do topo (o Field não tem): fica aqui */}
          {mais && os.prioridade && <Info rotulo="Prioridade"><span data-prioridade-os={os.prioridade}>{LABELS_PRIORIDADE[os.prioridade] ?? os.prioridade}</span></Info>}
          {!mais && <Info rotulo="Cliente" acao={<EditarNoContexto id={os.cliente.id} rotulo="Editar o cadastro do cliente" edicao={CLIENTE.edicao()} />}>
            {nomeExibido(os.cliente)}
          </Info>}
          {!mais && os.unidade && (
            <Info rotulo="Local" acao={<EditarNoContexto id={os.unidade.id} rotulo="Editar o cadastro do local"
              edicao={UNIDADE.edicao<{ id: string; nome: string; cidade?: string | null; estado?: string | null }>(os.cliente.id, (u) => onAtualizado?.({ unidade: { ...os.unidade, nome: u.nome, cidade: u.cidade ?? null, estado: u.estado ?? null } }))} />}>
              <span className="flex items-start gap-1 min-w-0"><MapPin className="w-3.5 h-3.5 mt-0.5 text-ink-subtle shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{os.unidade.nome}{os.unidade.cidade ? ` — ${os.unidade.cidade}/${os.unidade.estado}` : ""}</span></span>
            </Info>
          )}
          {os.contrato && <Info rotulo="Contrato"><span className="font-mono">{os.contrato.numero}</span></Info>}
          {/* OS gerada pelo cronograma de um PMOC: atalho para o plano (só vira link para quem vê o módulo) */}
          {os.pmoc && (
            <Info rotulo="PMOC">
              {pode("pmoc", "visualizar") && temModulo("pmoc")
                ? <Link href={`/pmoc/${os.pmoc.id}?aba=cronograma`} data-pmoc-da-os className="text-acento hover:underline">{os.pmoc.nome}</Link>
                : <span data-pmoc-da-os>{os.pmoc.nome}</span>}
            </Info>
          )}
          {/* Projetos (O-1, PR B): a OS de uma obra mostra a obra e a etapa (com o link) e a quantidade executada */}
          {os.obra && <Info rotulo="Obra"><ObraDaOsInfo osId={os.id} obra={os.obra} fechada={os.status === "CANCELADA"} /></Info>}
          {/* parte 2: quem responde (o da OS ou o das atividades) e de onde a OS veio, que estavam soltos embaixo do cabeçalho */}
          <LinhaResponsavel os={os} />
          <LinhaOrigem os={os} />
          <LinhasDoOrcamento os={os} />
        </dl>
        <dl className="space-y-2 text-sm mt-4 pt-4 border-t border-surface-linha" data-cartao="datas">
          <Info rotulo="Aberta">
            {/* QA-24: no chamado aberto pelo cliente (QR, portal), "por" é quem pediu, não o gestor dono do registro */}
            <span data-ficha-aberta>{formatarDataHora(os.criadoEm)}{abriu && <> por <span data-aberta-por>{abriu}</span></>}</span>
          </Info>
          {/* #607, item h: o contato que quem abriu pelo QR sem login digitou, para retornar sem abrir a descrição */}
          {os.solicitanteContato && (
            <Info rotulo="Contato">
              <span data-contato-solicitante>
                {telefoneDoContato(os.solicitanteContato)
                  ? <a href={`tel:${telefoneDoContato(os.solicitanteContato)}`} className="text-acento hover:underline">{os.solicitanteContato}</a>
                  : os.solicitanteContato}
              </span>
            </Info>
          )}
          <Info rotulo="Data prevista">{formatarDiaCivil(os.previsaoConclusao)}</Info>
          {/* o prazo de execução (o próprio ou, sem ele, o dia previsto) com a situação, o atraso justificado e o prazo do contrato */}
          <LinhaPrazoDaOs os={os} central={central} />
          {os.dataInicio && <Info rotulo="Início">{formatarDataHora(os.dataInicio)}</Info>}
          {os.dataConclusao && <Info rotulo="Conclusão">{formatarDataHora(os.dataConclusao)}</Info>}
        </dl>
      </Card>

      {mais ? os.observacoes && (
        <div data-observacoes-ficha>
          <h4 className="text-xs font-semibold text-ink-muted uppercase tracking-wider mb-1">Observações</h4>
          <p className="text-sm text-ink-muted whitespace-pre-wrap break-words">{os.observacoes}</p>
        </div>
      ) : (
      <Card as="section" data-cartao="descricao">
        <CardTitulo icone={FileText}>Descrição</CardTitulo>
        <p className="text-sm text-ink whitespace-pre-wrap break-words">{os.descricao}</p>
        {os.observacoes && (
          <>
            <h4 className="text-xs font-semibold text-ink-muted uppercase tracking-wider mt-4 mb-1">Observações</h4>
            <p className="text-sm text-ink-muted whitespace-pre-wrap break-words">{os.observacoes}</p>
          </>
        )}
      </Card>
      )}
    </div>
  );
}

function Info({ rotulo, children, acao }: { rotulo: string; children: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <div className="flex gap-2 items-start">
      <dt className="text-ink-muted w-24 shrink-0">{rotulo}</dt>
      <dd className="text-ink min-w-0 flex-1 break-words">{children}</dd>
      {/* -my-1.5: o lápis não aumenta a altura da linha */}
      {acao && <dd className="shrink-0 -my-1.5">{acao}</dd>}
    </div>
  );
}
