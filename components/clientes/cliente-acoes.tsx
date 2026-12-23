"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Calculator, Eye, Pencil, Receipt, RotateCcw, Trash2 } from "lucide-react";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { InativarRegistro } from "@/components/ui/inativar-registro";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { useExcluirCliente } from "@/components/clientes/excluir-cliente";
import { TEXTO_INATIVAR_CLIENTE, TEXTO_REATIVAR_CLIENTE, atalhosDaLinha } from "@/lib/clientes/cabecalho";
import { hrefFornecedorAvulso, podePerfilFornecedor } from "@/lib/clientes/perfis";

const ICONE_ATALHO = { orcar: Calculator, vender: Receipt } as const;

/**
 * "Ações" da linha do cadastro (pedido do Edione, 23/12: como no Conta Azul): Editar, Inativar ou Reativar, Vender,
 * Orçar e Excluir. Cada item só aparece para quem tem a permissão dele; quem não edita abre a ficha em consulta.
 * `avulso`: quem existe só como fornecedor (a permissão e a rota são as do cadastro de fornecedor; sem Vender e Orçar,
 * que são de cliente). Excluir só vale sem histórico: quem confere é o servidor, ao apagar.
 */
export function ClienteAcoes({ id, nome, ativo, avulso = false }: { id: string; nome: string; ativo: boolean; avulso?: boolean }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const [inativando, setInativando] = useState(false);
  const gravaFornecedor = podePerfilFornecedor(pode);
  const podeEditar = avulso ? gravaFornecedor : pode("clientes", "editar");
  const podeInativar = avulso ? gravaFornecedor : pode("clientes", ativo ? "excluir" : "editar");
  const podeExcluir = avulso ? gravaFornecedor : pode("clientes", "excluir");
  const { excluir, ocupado } = useExcluirCliente(id, nome, undefined, { linha: {
    url: avulso ? `/api/cadastros-perfis/fornecedor/${id}` : `/api/clientes/${id}/excluir`,
    aoInativar: ativo && podeInativar ? () => setInativando(true) : undefined,
  } });
  const ficha = avulso ? hrefFornecedorAvulso(id) : `/clientes/${id}`;
  const atalhos = avulso ? [] : atalhosDaLinha(id, ativo, pode, tem);

  return (
    <span className="inline-flex items-center justify-end print:hidden" data-acoes-cliente={id}>
      <MenuAcoes rotulo={`Ações de ${nome}`} largura="min-w-44" ocupado={ocupado}>
        {(fechar) => (
          <>
            {podeEditar
              ? <ItemMenu id="editar" icone={Pencil} href={avulso ? ficha : `${ficha}/editar`} onClick={fechar} dados={{ "data-abrir-cliente": "" }}>Editar</ItemMenu>
              : <ItemMenu id="visualizar" icone={Eye} href={ficha} onClick={fechar} dados={{ "data-abrir-cliente": "" }}>Visualizar</ItemMenu>}
            {podeInativar && (
              <ItemMenu id="inativar" icone={ativo ? Ban : RotateCcw} onClick={() => { fechar(); setInativando(true); }}>{ativo ? "Inativar" : "Reativar"}</ItemMenu>
            )}
            {(["vender", "orcar"] as const).map((x) => atalhos.find((a) => a.id === x)).map((a) => a && (
              <ItemMenu key={a.id} id={a.id} icone={ICONE_ATALHO[a.id]} href={a.href} onClick={fechar} dados={{ "data-atalho-cliente": a.id }}>{a.rotulo}</ItemMenu>
            ))}
            {podeExcluir && (
              <>
                <SeparadorMenu />
                <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { fechar(); void excluir(); }}>Excluir</ItemMenu>
              </>
            )}
          </>
        )}
      </MenuAcoes>
      {inativando && (
        <InativarRegistro
          url={avulso ? `/api/cadastros/fornecedores/${id}` : `/api/clientes/${id}`} modulo="clientes" acaoReativar="editar" permitido={podeInativar}
          variante="oculto" abrirAoMontar ativo={ativo} nome={nome} entidade={avulso ? "fornecedor" : "cliente"} comMotivo={false}
          textoInativar={TEXTO_INATIVAR_CLIENTE} textoReativar={TEXTO_REATIVAR_CLIENTE}
          aoConcluir={() => router.refresh()} onFechar={() => setInativando(false)}
        />
      )}
    </span>
  );
}
