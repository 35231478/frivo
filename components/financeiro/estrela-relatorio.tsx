"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Pencil, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFiltrosFavoritos } from "@/components/listagem/gaveta-filtros";
import { SalvarPersonalizado } from "@/components/financeiro/relatorios-personalizados";
import { BarraEdicao, useEdicaoNoLugar } from "@/components/relatorios/edicao-no-lugar";
import { useRelatorioLembrado } from "@/components/relatorios/use-relatorio-lembrado";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { hrefEditar } from "@/lib/relatorios/editar";

/** A chave dos favoritos dos relatórios (a mesma rota das preferências: "filtros:relatorios", uma lista de ids, por usuário) */
export const TELA_FAVORITOS_RELATORIOS = "relatorios";

/**
 * A estrela do relatório: marca ou tira o relatório da aba Favoritos de Relatórios. A mesma da lista (mesma chave e mesma
 * gravação), para favoritar de dentro do relatório aberto, sem voltar à lista.
 */
export function EstrelaRelatorio({ id, nome, favorito, alternar }: { id: string; nome: string; favorito: boolean; alternar: (id: string) => void }) {
  return (
    <button type="button" onClick={() => alternar(id)} aria-pressed={favorito} data-favoritar-relatorio={id}
      aria-label={favorito ? `Tirar ${nome} dos favoritos` : `Marcar ${nome} como favorito`}
      title={favorito ? "Tirar dos favoritos" : "Favorito: fica na aba Favoritos de Relatórios"}
      className="alvo-44 p-1.5 -m-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-alt transition-colors shrink-0">
      <Star className={cn("w-4 h-4", favorito && "fill-atencao text-atencao")} aria-hidden />
    </button>
  );
}

/** "Editar", ao lado do título: as linhas, as colunas, os totais e o gráfico do relatório; sem `href`, a edição na própria tela */
export function EditarRelatorio({ href, aoEditar }: { href?: string; aoEditar?: () => void }) {
  const classe = "inline-flex items-center gap-1.5 whitespace-nowrap max-sm:min-h-11 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
  const conteudo = <><Pencil className="w-4 h-4" aria-hidden /> Editar</>;
  return href
    ? <Link prefetch={false} href={href} data-editar-relatorio className={classe}>{conteudo}</Link>
    : <button type="button" onClick={aoEditar} data-editar-relatorio className={classe}>{conteudo}</button>;
}

/** O título do relatório aberto com a estrela, o Editar e o Salvar filtros (aba Personalizados) ao lado. `editar` e `salvar`: false esconde */
export function TituloComEstrela({ id, nome, editar, salvar = true, children }: { id: string; nome: string; editar?: string | false; salvar?: boolean; children: ReactNode }) {
  const sp = useSearchParams();
  const { somenteLeitura } = usePermissoes();
  const href = editar === false ? null : editar ?? hrefEditar(id, sp ?? new URLSearchParams());
  const naTela = salvar && editar === undefined && !href;
  const edicao = useEdicaoNoLugar(naTela ? sp : null);
  const editando = naTela && !somenteLeitura && edicao.editando;
  useRelatorioLembrado(id);
  const { favoritos, alternar } = useFiltrosFavoritos(TELA_FAVORITOS_RELATORIOS);
  return (
    <>
      {/* No celular o Editar e o Salvar filtros vão para a linha de baixo: ao lado, quebravam em duas linhas e espremiam o título */}
      <div className="flex items-center gap-1.5 min-w-0 max-sm:flex-wrap" data-titulo-relatorio={id}>
        <div className="flex items-center gap-1.5 min-w-0 max-sm:basis-full">
          {children}
          <EstrelaRelatorio id={id} nome={nome} favorito={favoritos.includes(id)} alternar={alternar} />
        </div>
        {!editando && (
          <span className="ml-1.5 max-sm:ml-0 max-sm:my-1 inline-flex items-center gap-2 flex-wrap" data-acoes-titulo>
            {href ? <EditarRelatorio href={href} /> : naTela && !somenteLeitura && <EditarRelatorio aoEditar={() => edicao.setEditando(true)} />}
            {salvar && <SalvarPersonalizado nome={edicao.personalizado?.nome ?? nome} />}
          </span>
        )}
      </div>
      {naTela && edicao.personalizado && <p className="text-sm text-ink-muted" data-personalizado-aberto>Personalizado: {edicao.personalizado.nome}</p>}
      {editando && (
        <BarraEdicao nome={nome} personalizado={edicao.personalizado} aoFechar={() => edicao.setEditando(false)}
          aoSalvar={(salvo) => { if (salvo) edicao.abrir(salvo); edicao.setEditando(false); }} />
      )}
    </>
  );
}
