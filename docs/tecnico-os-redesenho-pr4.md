# App do técnico — tela Concluir (PR4 de 5)

**Sem mudança de banco.** Segue o PR3 (`docs/tecnico-os-redesenho-pr3.md`). Concluir a OS passa a ser conferir, sem
digitar: o app escreve o resumo, mostra os horários e, depois de concluir, aponta a próxima parada do dia.

## O que muda

1. **Concluir sobe da base da tela** (folha, ao alcance do polegar), com:
   - **o resumo em números**, numa linha: "2 atendidos · 1 não atendido · 1 serviço extra · 3 materiais · 4 fotos";
   - **os horários, sem digitar**: "Início 10:00 · Término 12:00 (agora) · 2h". O início é o que o app já gravou
     ("Cheguei" ou a 1ª gravação); o término é a hora de concluir. Com tempo suspeito (esqueceu de concluir), continua
     a escolha de hoje: última gravação, agora ou outro horário.
2. **Resumo automático da OS** (`lib/tecnico/conclusao-os.ts › resumoAutomatico`). O campo "Resumo para o escritório"
   já vem escrito com o que foi registrado, uma linha por assunto:
   - quantos equipamentos foram atendidos ("2 de 3 equipamentos atendidos.");
   - cada não atendido, com o motivo;
   - cada medição fora da faixa, com o valor e a faixa esperada;
   - cada item marcado Atenção, com a observação;
   - os serviços extras;
   - os materiais.

   O técnico confere e conclui. Se quiser, corrige ou completa por voz ou teclado. O campo cresce para mostrar o texto
   inteiro.

   Hoje o resumo dos equipamentos sai no formato do resumo do relatório ao cliente, por bloco e sala, com a mesma
   função (`lib/relatorio-os/resumo-equipamentos.ts › resumoDosEquipamentos` e `textoDoResumo`). Os serviços extras
   e os materiais continuam no fim.
3. **Próxima parada** (`components/tecnico/proxima-parada.tsx`). Concluída, a OS mostra logo abaixo do aceite e do
   relatório a próxima OS do Meu dia (hora, cliente, número, endereço), com **"Ir para a próxima"**. Sem outra OS no
   dia: "Nenhuma outra OS hoje." Funciona sem sinal: lê a lista que o Meu dia já guardou no aparelho.
4. **O que falta, o aceite (assinatura no local ou link) e o relatório** continuam como estão, na mesma ordem.

## Decisões de produto

- **O resumo do app vale como resumo.**
  - Com "Campo de conclusão obrigatório" ligado, o texto automático já cumpre a regra: o técnico conclui sem digitar.
  - Apagado, o botão trava como antes.
  - O texto só traz fatos registrados na OS: nada é inventado nem avaliado.
- **O resumo vai para o mesmo campo de sempre** (o resumo da conclusão). O escritório e o relatório o leem como
  hoje, sem coluna nova.
- **A próxima parada é botão de contorno.** O botão principal da OS concluída continua sendo o aceite do cliente ou o
  relatório, que fecham a visita.
- **A próxima parada só aparece quando o Meu dia já foi baixado no aparelho.** Sem a lista, não há como saber a
  próxima, e o app não diz "fim do dia" sem ter certeza.
- **O relatório ao cliente automático foi para o PR6.** Mandar sem toque é um envio pelo servidor (e-mail ao
  concluir) a clientes reais. Entra desligado por padrão, com uma chave da empresa. Se a chave precisar de coluna, o
  SQL vem separado para aprovação.

## Arquivos

- `lib/tecnico/conclusao-os.ts` (novo): o resumo automático, o resumo em números, os horários, a altura do campo e a
  próxima parada. Testes em `tests/unit/tecnico-conclusao-os.test.ts`.
- `components/tecnico/proxima-parada.tsx` (novo): o card da próxima parada.
- `components/tecnico/execucao.tsx`: a folha Concluir e a próxima parada na OS concluída. Testes em
  `tests/unit/tecnico-concluir-ui.test.ts`.
- `components/tecnico/captura.tsx`: o campo de texto por voz aceita a altura em linhas (padrão: as 2 de sempre).
- Testes ajustados:
  - `app-campo-leva1-pr2-ui` e `projetos-o2-app-ui`: a operação de concluir leva também o resumo que o app escreveu.

## Prints

Em `docs/prints/tecnico-os-redesenho-pr4/`:
- antes (o PR3, base deste) e depois;
- 390 px (celular) e 768 px (tablet);
- com dados fictícios.

Telas:
- a folha Concluir;
- a OS concluída (início e fim da tela).
