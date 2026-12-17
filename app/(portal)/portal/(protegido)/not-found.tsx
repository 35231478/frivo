import { SearchX } from "lucide-react";
import { TelaErro, LinkErro } from "@/components/erro/tela-erro";
import { BotaoVoltar } from "@/components/erro/acoes-erro";

/**
 * 404 DENTRO do portal do cliente (PC2-01): o menu e a marca da empresa continuam e a saída é o Início do portal.
 * Antes caía na tela do Frivo, e "Ir para o início" levava ao site do Frivo. Vale para o chamado, o equipamento e a
 * obra que não existem ou que não são do contato (o 404 do isolamento não diz se o registro existe) e para o endereço
 * do portal que não existe ([...naoExiste]).
 */
export default function NaoEncontradoNoPortal() {
  return (
    <TelaErro icone={SearchX} titulo="Página não encontrada" texto="O endereço não existe ou não está disponível para o seu acesso." data-pagina-erro="404-portal">
      <BotaoVoltar />
      <LinkErro href="/portal/dashboard" data-acao-erro="portal">Ir para o início</LinkErro>
    </TelaErro>
  );
}
