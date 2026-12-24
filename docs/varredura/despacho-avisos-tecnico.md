# Despacho, parte 4: o técnico recebe na hora, avisos ao cliente e conversa com a equipe

Base de QA local com 12 equipes e 60 OS no dia. A regra conferida: toda mudança do escritório que muda o dia de alguém
chega ao celular dessa pessoa, uma vez só, e some se a gravação for desfeita.

## Defeitos corrigidos

| Nº | O que acontecia | Como reproduzir | Agora | Teste |
| --- | --- | --- | --- | --- |
| DE-23 | Cancelar só a visita, com a OS aberta, não avisava quem ia | OS com 2 visitas, cancelar uma | "Visita retirada: OS-1234", com cliente, dia e "Não precisa mais ir." | `push-visita-pg` |
| DE-24 | Excluir a visita, ou tirar visitas do plano de visitas, não avisava | Excluir a atividade na OS; diminuir os dias do plano | O mesmo aviso, um só por pessoa, com todas as visitas da ação | `push-visita-pg` |
| DE-25 | OS cancelada por engano e reaberta: o último aviso do técnico seguia "Não precisa mais ir" | Cancelar a OS e reabrir | "Visita de volta na agenda: OS-1234" | `push-visita-pg` |
| DE-26 | Trocar o executor do PMOC ou da etapa da obra, levando às OS futuras, não avisava quem entrou nem quem saiu | Novo executor no plano, com "levar às OS futuras" | Quem entrou recebe as visitas; quem saiu, um aviso com todas | `push-visita-pg` |
| DE-27 | Na mesma troca, a lista de OS continuava com a equipe anterior | Conferir a coluna de equipe depois da troca | A equipe acompanha a troca | `push-visita-pg` |
| DE-28 | Com o Meu dia ou a Agenda do app abertos, o aviso chegava e a lista ficava a antiga até sair e voltar | App na frente, escritório reagenda | A lista se atualiza quando o aviso chega | `meu-dia-aviso-ui` |

O aviso não sai para visita concluída, já cancelada ou de dia passado, nem para outra empresa.

## Limite conhecido

- Com as notificações do celular bloqueadas, o app só atualiza ao voltar para a tela, ao recuperar o sinal ou no botão
  Atualizar. A tela "Sem notificações" mostra ao escritório quem está assim.

## Avisos ao cliente

Os e-mails da visita e o "a caminho" no portal estão em outra sessão
([PR 1668](https://github.com/35231478/frivo/pull/1668), [PR 1667](https://github.com/35231478/frivo/pull/1667)). Nada foi mexido aqui.

## Conversa com a equipe no volume do dia

24 técnicos com 50 mensagens cada, dois despachantes e o app abertos ao mesmo tempo. Sem defeito.

- Lista de conversas em 1,6 s; conversa aberta em 2,3 s.
- Mensagem do escritório no app em 1,9 s; do app no escritório em até 2,4 s. O outro despachante vê junto.
- Duplo clique em Enviar grava uma mensagem só. Dois despachantes enviando juntos: as duas chegam.

## Relatórios operacionais no volume do dia

12 abas, de 01/12/2026 a 31/01/2027, com 3.137 OS. Sem defeito.

- Cada aba abre entre 0,5 e 1,5 s, sem erro de console e sem rolagem lateral em 390.
- Cada quantidade, soma em R$, tempo e percentual é o da lista que abre.
- PDF e Excel saem nas 12 abas em até 1,7 s, com as mesmas linhas da tela.

## Decisão para o Edione

- **D-50 OS que se repete sem PMOC?** Hoje a OS que se repete nasce do plano de manutenção. Para um serviço avulso
  periódico, como a limpeza mensal, resta Duplicar ou o plano de visitas da mesma OS. O Field mostra séries mensais do
  mesmo cliente. Recomendação: opção "Repetir" na OS nova (semanal, mensal, até uma data), com uma OS por data, conferência
  de choque e cancelamento da série. Nada foi mudado.
