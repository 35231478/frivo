# Um dia inteiro do técnico (31/12)

Pedido do Edione em 31/12/2026: o dia de um técnico no app, com tudo que entrou em 30 e 31/12, em 390 e 360, com sinal
ruim e sem sinal. Contar toques e tempo, achar onde o app para, repete ou perde dado, e corrigir.

## Resultado

| Pergunta | Resposta |
|---|---|
| Perdeu dado? | Não. Foram 24 OS e 4 registros de Serviço já feito: fotos, respostas, material, horários e assinatura estão no escritório |
| Repetiu dado? | Não. Nenhuma foto, resposta, material ou assinatura em dobro, mesmo com a resposta do servidor perdida no caminho |
| Parou? | Sim, em dois pontos, corrigidos: o Serviço já feito não abria sem sinal, e a OS recém-concluída voltava a "Em andamento" |
| Fez repetir passo? | Sim, em um ponto, corrigido: depois de fechar o app no checklist, era preciso procurar o equipamento |
| Tempo de tela no dia | Cerca de 10 minutos e 170 toques (55 de foto), para 6 OS, o almoço e 1 Serviço já feito |

## Como foi feito

- **Base local de demonstração** (empresa Polar), sem produção e sem dado real. O dia simulado é 05/01/2027.
- **Quatro celulares ao mesmo tempo**, com toques de verdade na tela:

| Celular | Tamanho | Sinal |
|---|---|---|
| Lia | 390 | Ruim: lento, cai 8 s a cada 40 s, e uma resposta do servidor em cada quatro se perde |
| Nina | 360 | Ruim, igual |
| Beto | 390 | Sem sinal na OS; o sinal volta no almoço e no fim do dia |
| Davi | 360 | Sem sinal, igual |

- O mesmo dia rodou na master (3397ceab5) e com as correções. No fim, cada OS foi conferida no banco.

## Parte por parte

- **Toques:** todos; entre parênteses, os de foto.
- **Tempo:** estimativa de 2,5 s por toque, 4 s por foto e o tempo de digitar. Não inclui o serviço.
- Os números são iguais em 390 e 360. Nenhum toque demorou mais de 0,4 s para responder, com uma exceção de 0,42 s.

| Hora | Parte | Toques antes | Toques depois | Tempo | Observação |
|---|---|---|---|---|---|
| 8h | Preventiva, 2 equipamentos, 18 itens cada | 37 (17) | 36 (17) | 2 min 15 s | O app foi fechado no meio do checklist |
| 10h | Corretiva com peça | 23 (8) | 23 (8) | 1 min 17 s | |
| 11h30 | OS com modelo de relatório exigente | 26 (8) | 26 (8) | 1 min 30 s | O app foi fechado na assinatura |
| 12h48 | Almoço, com a fila subindo | 1 | 1 | 3 s | |
| 13h36 | Serviço já feito, sinal ruim | 19 (3) | 19 (3) | 1 min 30 s | O app foi fechado no cartão de conferência |
| 13h36 | Serviço já feito, sem sinal | não abria | 8 (1) na hora e 12 (2) no fim do dia | 1 min 33 s | |
| 14h | OS reaberta | 17 (3) | 17 (3) | 58 s | 20 toques com outra OS em andamento |
| 15h30 | Primeira das duas seguidas | 23 (8) | 23 (8) | 1 min 19 s | |
| 16h30 | Segunda das duas seguidas | 21 (8) | 21 (8) | 1 min 09 s | "Ir para a próxima" já abre a OS |

## Fechar o app no meio

| Onde fechou | O que voltou |
|---|---|
| Checklist, com fotos, respostas e observação | Tudo. Agora o botão da OS leva de volta ao mesmo equipamento |
| Cartão do Serviço já feito | Tudo, como estava |
| Assinatura, com o nome já digitado | A OS continua concluída. O nome digitado não fica; "Usar Teresa Lima" põe de volta com um toque |

## O que foi corrigido

Cada item tem teste automático que falha sem a correção. Nenhum precisa de SQL.

| Gravidade | Defeito | Correção |
|---|---|---|
| Trava | Serviço já feito não abria sem sinal: "Sem conexão" | A tela fica guardada no celular antes do primeiro uso |
| Trava | O sinal voltava por um instante e a OS já concluída e assinada aparecia "Em andamento", segurando a próxima | O celular conta a conclusão que a lista do dia ainda não sabe |
| Dado errado | OS reaberta mostrava "14:05–14:00 · 23h55" | "04/01 14:05–14:00 · 1h15 · pausas 22h40" |
| Falta informação | OS reaberta não dizia o motivo ao técnico | O motivo aparece no Meu dia e na OS |
| Falta informação | OS concluída sem assinatura só era percebida no escritório | "Falta a assinatura do cliente" no Meu dia |
| Falta informação | Relato do Serviço já feito por conferir ficava esquecido | "Serviço já feito · Falta conferir" no Meu dia |
| Passo repetido | App fechado no checklist: o botão mandava para outra sala | "Continuar equipamento", no mesmo equipamento |
| Ordem | "Próxima parada" sugeria a OS pausada, e não a próxima do dia | A mesma OS que o Meu dia põe em destaque |

Prints de antes e depois, em 390 e 360: `docs/prints/dia-do-tecnico/`.

## Comparação com o Field

Os três prints recebidos são do computador. Nenhum é do aplicativo do Field no celular.

| Assunto | Field | Frivo | Situação |
|---|---|---|---|
| Horários | Data e hora de início e de conclusão, editáveis, com aviso para ajustar | Serviço já feito: os mesmos quatro campos, na mesma ordem. OS comum: o app marca sozinho | Igual no que importa |
| Texto final | "Descrição da conclusão" | "Descrição da conclusão" no Serviço já feito; "Resumo" ao concluir a OS | Fica por decisão (23/12) |
| Equipe | "Atribuição de equipe", com Responsável e outros colaboradores | Mesmo título e mesma ordem | Igual |
| Foto | Legenda ao lado de cada foto | Serviço já feito: legenda ao lado. OS comum: Antes e Depois, sem legenda no app | Fica por decisão (23/12) |
| Checklist | Perguntas numeradas, uma resposta por vez | "Tudo normal" responde todos os itens com um toque | Fica: menos toques |

## Para decidir

1. **Serviço já feito que fica "em andamento".** Faltando item do checklist ou foto de antes e depois, a OS registrada não
   conclui. Ao iniciar a próxima, o app pede para pausar um serviço que já terminou, com motivo. São 3 toques a mais.
   *Recomendação:* a OS registrada depois não conta no bloqueio de uma OS por vez. Ela continua no Meu dia como "Falta
   completar".
2. **Fotos do Serviço já feito.** Todas entram como "Foto geral", e marcar Antes e Depois custa 4 toques. *Recomendação:*
   com um equipamento só, sugerir a primeira como Antes e a última como Depois, com troca livre.
3. **Checklist do Serviço já feito.** O cartão diz "Conferido: 1 resposta" e, ao registrar, avisa que faltam 16 itens.
   *Recomendação:* mostrar "Faltam 16 itens" já no cartão, ao lado de "Conferido".
4. **Resumo da OS reaberta.** Vem o texto da conclusão anterior, com "Usar o automático" ao lado. *Recomendação:* manter,
   porque o técnico costuma completar o que já estava escrito.

## Limites do teste

- Os celulares são simulados, e o tempo é estimado pelos toques, não medido com pessoas.
- No primeiro acesso, se o sinal cair antes de o app guardar os arquivos, a tela diz "Esta tela ainda não está no
  celular" e abre sozinha quando o sinal volta. Com o app já instalado, isso não ocorre.
- Nada foi enviado de verdade: e-mail, WhatsApp, nota e boleto não fazem parte deste dia.
