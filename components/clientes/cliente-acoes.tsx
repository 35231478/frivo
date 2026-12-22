"use client";

import Link from "next/link";
import { Pencil, Eye } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { VisualizacaoRapidaCliente } from "@/components/clientes/visualizacao-rapida";
import { ExcluirCliente } from "@/components/clientes/excluir-cliente";
import { cn } from "@/lib/utils";
import { ALVO_TOQUE, ENTRE_ALVOS } from "@/lib/listas/alvo-toque";
import { TEXTO_INATIVAR_CLIENTE, TEXTO_REATIVAR_CLIENTE } from "@/lib/clientes/cabecalho";

/**
 * Ações da linha de cliente na lista, no padrão das outras listas: ícones discretos na própria linha
 * (cinza; primário ou vermelho ao passar), sem menu de três pontos.
 *
 * A ficha do cliente tem a consulta (/clientes/[id]) e a edição (/clientes/[id]/editar). Quem pode editar vai
 * direto à edição pelo lápis; quem não pode abre a ficha em consulta pelo olho.
 *
 * O primeiro ícone abre a visualização rápida (gaveta com contatos, locais, OS em aberto e contratos), sem sair da lista.
 *
 * Inativar/Reativar (IN-20: o cliente se inativa, como os locais e os contatos) é o botão padrão dos cadastros
 * (InativarRegistro): a mesma confirmação da ficha, com o que continua andando (contratos, OS, cobranças) antes de confirmar.
 * - excluir → "Inativar" (reversível; DELETE /api/clientes/[id] só marca como inativo; volta pelo filtro Inativos);
 * - editar  → "Reativar" no cliente inativo (PATCH { ativo: true }), a mesma regra da ficha.
 * Recusado pelo servidor, a lista fica como está e o motivo aparece no modal.
 *
 * Frente F, item 5: "Excluir" (a lixeira, depois do Inativar) só no cadastro SEM nenhum histórico (`excluivel`, que a
 * lista calcula em lib/clientes/exclusao-server) e só para quem tem Clientes › Excluir; com histórico, só Inativar.
 */
export function ClienteAcoes({ id, nome, ativo = true, excluivel = false }: { id: string; nome?: string; ativo?: boolean; excluivel?: boolean }) {
  const { pode } = usePermissoes();
  const podeEditar = pode("clientes", "editar");
  // O lápis vai direto para a edição; sem permissão de editar, o olho abre a ficha em consulta
  const fichaHref = podeEditar ? `/clientes/${id}/editar` : `/clientes/${id}`;
  const alvo = nome ?? "cliente";

  // QA-62: no celular cada ícone tem 44 px de área de toque (lib/listas/alvo-toque)
  const btn = cn(ALVO_TOQUE, "p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50 transition-colors disabled:opacity-50");
  return (
    <span className={cn("inline-flex items-center justify-end", ENTRE_ALVOS)} data-acoes-cliente={id}>
      <VisualizacaoRapidaCliente id={id} nome={alvo} />
      <Link href={fichaHref} aria-label={`${podeEditar ? "Editar" : "Ver"} ${alvo}`} title={podeEditar ? "Editar" : "Ver"} className={btn} data-abrir-cliente>
        {podeEditar ? <Pencil className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
      </Link>
      <InativarRegistro url={`/api/clientes/${id}`} modulo="clientes" acaoReativar="editar" ativo={ativo} nome={nome ?? ""} entidade="cliente" comMotivo={false}
        textoInativar={TEXTO_INATIVAR_CLIENTE} textoReativar={TEXTO_REATIVAR_CLIENTE} />
      {excluivel && pode("clientes", "excluir") && <ExcluirCliente id={id} nome={alvo} className={btn} />}
    </span>
  );
}
