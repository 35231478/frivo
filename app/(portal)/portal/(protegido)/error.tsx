"use client";

import { TriangleAlert } from "lucide-react";
import { TelaErro, LinkErro } from "@/components/erro/tela-erro";
import { BotaoTentarDeNovo, DicaCodigoErro, useRegistrarErro } from "@/components/erro/acoes-erro";

/**
 * Erro inesperado DENTRO do portal do cliente (PC2-01): o menu continua e "Ir para o início" é o Início do portal
 * (o erro da raiz leva a "/", o site do Frivo). Sem detalhe técnico; o código fica no ⓘ.
 */
export default function ErroNoPortal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useRegistrarErro(error);
  return (
    <TelaErro icone={TriangleAlert} titulo="Página indisponível" texto="Não foi possível abrir esta página."
      dica={<DicaCodigoErro digest={error.digest} />} data-pagina-erro="erro-portal">
      <LinkErro href="/portal/dashboard" simples secundario data-acao-erro="portal">Ir para o início</LinkErro>
      <BotaoTentarDeNovo reset={reset} />
    </TelaErro>
  );
}
