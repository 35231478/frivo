# App do técnico — equipamento em etapas (PR3 de 5)

**Sem mudança de banco.** Segue o PR2 (`docs/tecnico-os-redesenho-pr2.md`). A tela do equipamento passa a ser
guiada em três etapas, com um botão principal só embaixo.

## O que muda

1. **Etapas: Antes › Checklist e medições › Depois** (`lib/tecnico/etapas-equipamento.ts`).
   - **Onde abre:** nada feito abre em Antes; começado, em Checklist; completo, em Depois (falta só a foto e a
     observação finais).
   - **Visto:** cada etapa ganha um visto quando está feita. Antes e Depois, com foto; o Checklist, quando nada falta.
   - **Navegação:** "Continuar: checklist" / "Continuar: fotos depois" no fim de cada etapa. As etapas guiam e não
     travam: o técnico toca em qualquer uma.
2. **Embaixo, sempre:** ⋯ e **"Concluir e ir para o próximo"** (com o nome e a posição do próximo). Se falta algo, o
   botão diz quantos itens faltam; tocar mostra a lista e abre o Checklist, onde tudo o que pode faltar está.
3. **"Tudo normal"** (antes "TUDO OK") marca OK o que está sem resposta, como antes. A conferência da câmera rápida
   e o histórico do Perfil usam o mesmo nome.
4. **Medição fora da faixa vira "Atenção"**, com a **foto do item a um toque** (a câmera segue pelas fotos que
   faltam) e a observação ao lado.
5. **⋯ do equipamento:** "Materiais deste equipamento" (numa folha) e "Marcar como não atendido" (com o motivo).
6. **A exibição das fotos do atendimento ficou isolada** em `components/tecnico/fotos-equipamento.tsx` (endereço da
   imagem, miniatura e legenda). A leva FOTOS DOS EQUIPAMENTOS troca o leitor ali, sem mexer nas etapas.

## Decisões de produto

- **Fora da faixa é "Atenção" na tela, sem mudar o dado nem travar.** O servidor recusa status em item de medição (a
  medição é só número), e o relatório já marca a medição fora da faixa. Por isso:
  - a foto e a observação ficam a um toque, mas não são exigidas;
  - concluir o equipamento continua igual.
- **Materiais do equipamento e "Não atendido" foram para o ⋯** (decisão 4 do plano aprovado).
- **O principal é sempre concluir.** Avançar de etapa é o botão do fim de cada etapa, para o dedão não confundir
  "continuar" com "concluir".
- **"Tudo normal" no app; o escritório continua com "TUDO OK"** na execução pelo desktop. É outra tela, fora desta
  leva, e pode seguir o mesmo nome depois.

## Arquivos

- `lib/tecnico/etapas-equipamento.ts` (novo): onde abre, vistos e a etapa seguinte —
  `tests/unit/tecnico-etapas-equipamento.test.ts`.
- `components/tecnico/fotos-equipamento.tsx` (novo): a exibição das fotos do atendimento, isolada.
- `components/tecnico/equipamento.tsx`: etapas, rodapé com ⋯, menu, "Tudo normal" e a Atenção da medição fora da
  faixa — `tests/unit/tecnico-etapas-equipamento-ui.test.ts`.
- `components/tecnico/execucao.tsx`: a tela do equipamento reabre limpa a cada equipamento (`key`).
- `conferencia-rapida.tsx` e `perfil.tsx`: "Tudo normal".
- Testes ajustados:
  - `app-campo-leva1-ui`: os materiais do equipamento abrem pelo ⋯;
  - `app-tecnico-ui`: "Concluir e ir para o próximo";
  - `camera-rapida-ui`: "Tudo normal".

## Prints

`docs/prints/tecnico-os-redesenho-pr3/`: antes (o PR2, base deste) e depois, em 390 px (celular) e 768 px (tablet),
com dados fictícios. Telas:
- equipamento sem nada feito;
- checklist com medição fora da faixa (início e fim da tela);
- menu ⋯;
- equipamento completo.
