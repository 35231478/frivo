"use client";

import { useEffect, useId, useState } from "react";

/**
 * O id que liga o botão de salvar do rodapé (`form={id}`) ao `<form id={id}>` que está em outro lugar da tela.
 *
 * O id do useId pode sair diferente no servidor e no navegador, e o React não corrige atributo ao assumir o HTML do
 * servidor: o formulário ficava com um id, o botão (criado só no navegador) com outro, e o salvar não fazia nada, sem
 * aviso. Por isso o id só entra depois de montar: aí ele é uma mudança de verdade, e os dois recebem o mesmo.
 */
export function useIdDoForm(): string | undefined {
  const id = useId();
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  return montado ? id : undefined;
}
