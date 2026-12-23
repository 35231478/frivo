# Um dia inteiro da equipe

Pedido do Edione em 23/12/2026: 5 equipes, 9 técnicos e 30 OS, das 7h às 18h, com os imprevistos de verdade, do
"Cheguei" até o relatório do cliente, a cobrança e a comissão.

## Resultado

| Alvo | Resultado |
|---|---|
| Nada perdido | Nas 30 OS, o que o técnico registrou está no escritório. Só não ficou a foto tirada no instante em que o celular desligou (ver "O que se perdeu") |
| Nada em dobro | Nenhuma foto, resposta, material, fatura ou comissão repetida. Faturar a mesma OS de novo devolve a mesma fatura |
| Preventiva simples em até 12 toques, fora as fotos | **12**, do "Cheguei" à assinatura, com a quantidade prevista informada na OS. Sem ela, 13: entra a pergunta "Concluir com menos equipamentos?" |
| Servidor no pico | Nenhum erro. Na primeira rodada, o pico das 14h travou o app por 10 segundos (corrigido) |

- 30 de 30 OS concluídas, 112 equipamentos atendidos, 432 fotos: o mesmo número no app, no escritório e no relatório do
  cliente.
- R$ 24.530,00 faturados em 29 OS, com a conta a receber do mesmo valor, e R$ 1.665,00 de comissão.
- Uma OS ficou sem cobrança e sem comissão: a emergência, aberta pelo escritório sem serviço (ver "Para decidir").

## Como foi feito

- **Base local de demonstração** (empresa Polar), sem produção e sem dado real. O relógio do servidor e dos celulares
  andou de 23/12, 6h50, até 24/12, 10h.
- **9 celulares ao mesmo tempo:** 390 × 844 e 360 × 800, com toques de verdade na tela.
- **Código:** o Pacote L, o mais novo, que já tem o #1408, o #1423 e o #1449, mais o #1464 e as correções daqui.
- **Conferência:** depois do dia, um segundo robô abre cada OS como escritório, abre o link do relatório sem entrar no
  sistema, fatura e confere a comissão.
- **Para repetir:** `tests/robo/seed-dia.ts` cria o dia; `tests/robo/dia/roteiro.mjs` trabalha;
  `tests/robo/dia/conferir.mjs` compara.

O dia foi repetido até ficar limpo. Passos que falharam em cada rodada completa: 19, 9, 1, 0 e 0. As duas
últimas, de 68 passos, são a mesma versão antes e depois de juntar o Pacote L. Os números abaixo são os da última.

## OS por OS

- **Toques:** todos os toques na tela; entre parênteses, os que não são de foto.
- **Telas:** quantas telas e janelas o técnico atravessou.
- **Tempo no celular:** estimativa de 2,5 s por toque e 4 s por foto. Não inclui o serviço em si.
- **Fotos:** no app, no escritório e no relatório do cliente.
- **Ordem:** a da agenda. A OS-1333 é a emergência aberta às 11h.

| OS | Serviço e equipamentos | Quem | Toques | Telas | Tempo no celular | Fotos | Atendidos | Cliente | Cobrança | Comissão |
|---|---|---|---|---|---|---|---|---|---|---|
| 1300 | Preventiva, 45 | Ana e Bruno | 518 (156) | 337 | 30 min 38 s | 180 / 180 / 180 | 45 de 45 | assinou | R$ 8.100,00 | R$ 675,00 |
| 1301 | Corretiva, 1 | Ana | 25 (17) | 16 | 1 min 15 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1302 | Vistoria, 1 | Bruno | 12 (12) | 7 | 30 s | — | 1 de 1 | assinou | R$ 150,00 | R$ 15,00 |
| 1303 | Preventiva, 1 | Ana | 22 (14) | 14 | 1 min 07 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1304 | Preventiva, 1 | Bruno | 22 (14) | 14 | 1 min 07 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1305 | Corretiva, 1 | Ana | 26 (15) | 18 | 1 min 22 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1306 | Preventiva, 20 | Caio e Diego | 235 (75) | 157 | 13 min 48 s | 80 / 80 / 80 | 20 de 20 | assinou | R$ 3.600,00 | R$ 300,00 |
| 1307 | Corretiva, 1 | Caio | 21 (13) | 14 | 1 min 05 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1308 | Instalação, 1 | Diego | 24 (16) | 16 | 1 min 12 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 900,00 | R$ 15,00 |
| 1309 | Preventiva, 1 | Caio | 21 (13) | 14 | 1 min 05 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1310 | Vistoria, 1 | Diego | 12 (12) | 7 | 30 s | — | 1 de 1 | assinou | R$ 150,00 | R$ 15,00 |
| 1311 | Preventiva, 1 | Caio | 19 (11) | 14 | 1 min 00 s | 4 / 4 / 4 | 1 de 1 | recusou | R$ 180,00 | R$ 15,00 |
| 1312 | Preventiva, 20 | Fábio e Elisa | 217 (92) | 90 | 12 min 10 s | 80 / 80 / 80 | 20 de 20 | assinou | R$ 3.600,00 | R$ 300,00 |
| 1313 | Corretiva, 1 | Fábio | 32 (23) | 23 | 1 min 34 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1314 | Instalação, 1 | Elisa | 19 (15) | 7 | 54 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 900,00 | R$ 15,00 |
| 1315 | Preventiva, 1 | Fábio | 21 (13) | 14 | 1 min 05 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1316 | Corretiva, 1 | Elisa e Fábio | 26 (20) | 13 | 1 min 14 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1317 | Preventiva, 1 | Fábio | 21 (13) | 14 | 1 min 05 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1318 | Corretiva, 1 | Gustavo | 20 (12) | 13 | 1 min 02 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1319 | Instalação, 1 | Helena | 20 (12) | 13 | 1 min 02 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 900,00 | R$ 15,00 |
| 1320 | Preventiva, 1 | Gustavo | 33 (25) | 23 | 1 min 35 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1321 | Vistoria, 1 | Helena | 12 (12) | 7 | 30 s | — | 1 de 1 | assinou | R$ 150,00 | R$ 15,00 |
| 1322 | Corretiva, 1 | Helena | 21 (13) | 14 | 1 min 05 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1323 | Instalação, 1 | Helena | 23 (15) | 16 | 1 min 10 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 850,00 | R$ 15,00 |
| 1324 | Preventiva, 1 | Ivo | 22 (13) | 13 | 1 min 09 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1325 | Corretiva, 1 | Ivo | 28 (22) | 14 | 1 min 19 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 320,00 | R$ 15,00 |
| 1333 | Corretiva, 1 | Ivo | 26 (22) | 13 | 1 min 11 s | 4 / 4 / 4 | 1 de 1 | assinou | sem serviço na OS | R$ 0,00 |
| 1326 | Preventiva, 1 | Ivo | 19 (15) | 7 | 54 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 180,00 | R$ 15,00 |
| 1327 | Vistoria, 1 | Ivo | 12 (12) | 7 | 30 s | — | 1 de 1 | assinou | R$ 150,00 | R$ 15,00 |
| 1328 | Instalação, 1 | Ivo | 19 (15) | 7 | 54 s | 4 / 4 / 4 | 1 de 1 | assinou | R$ 900,00 | R$ 15,00 |

### A preventiva simples, toque por toque

1. Cheguei
2. Tudo normal
3. Primeira medição (a tecla "próximo" leva às outras)
4. Voltar para a atividade
5. Concluir atividade
6. Não usei material
7. Concluir atividade
8. Cliente assina agora
9. Usar o contato do cliente
10. Assinatura
11. Estrelas
12. Confirmar

- As fotos somam 8 toques: 2 de antes e depois, 2 do checklist, e abrir e fechar a câmera.
- Depois da assinatura, "Meu dia" leva à próxima OS (1 toque, contado na tabela).
- Se o celular não libera a câmera dentro do app, são 14: o app não avança sozinho depois de cada foto.

## Os imprevistos

| Imprevisto | O que aconteceu | Resultado |
|---|---|---|
| Duas horas sem internet (OS-1300) | Ana com 221 gravações no celular e Bruno com 209, mais uma despesa com cupom | Tudo subiu em 6 s quando a internet voltou |
| Celular reiniciado no meio de uma foto (OS-1306) | O app voltou na mesma OS, com tudo o que estava feito | A foto daquele instante não ficou; o app mostrou que faltava e ela foi tirada de novo |
| Cliente ausente (OS-1320) | Encerrada como não concluída, com o motivo; o escritório remarcou | Concluída no dia seguinte, na mesma OS; o motivo da primeira ida continua registrado |
| Peça que falta (OS-1313) | Pausada às 11h e retomada às 15h, com a peça | Pausa e material registrados |
| Técnico trocado antes de chegar (OS-1322) | Saiu do dia do Gustavo e entrou no da Helena | Sem perda |
| Técnico trocado no meio, sem internet (OS-1316) | Elisa registrou 12 itens sem sinal; o escritório passou a OS ao Fábio | **Perdia tudo; corrigido.** O que ela registrou entrou e o Fábio só completou |
| OS que virou a noite (OS-1305) | Começou às 17h e terminou às 8h do dia seguinte | Sem perda, com as duas datas certas |
| Dois técnicos na mesma OS (OS-1300, OS-1306 e OS-1312) | Cada um com a sua parte dos equipamentos | Sem falta e sem repetição; a comissão seguiu quem atendeu cada um |
| Emergência no meio do dia (OS-1333) | Ivo pausou a corretiva, atendeu e voltou | Sem perda; ficou sem cobrança (ver "Para decidir") |
| Despesa com cupom (OS-1300 e OS-1325) | Uma lançada sem internet e outra com | As duas no escritório, com a foto, à espera de aprovação |
| Material a mais (OS-1308) | Instalação com material além do previsto | Lançado na OS |
| Assinatura recusada (OS-1311) | O cliente quis falar com a empresa antes | **Não havia onde registrar; corrigido.** O motivo aparece na OS e no histórico |

## O que se perdeu

- **Uma foto:** a tirada 0,1 segundo antes de o celular desligar. O app não a conta como feita, e o técnico vê que ela
  falta.
- **Nada mais:** as filas dos 9 celulares terminaram vazias às 18h e na manhã seguinte.

## O que foi corrigido

Cada item tem teste automático que falha sem a correção.

| Gravidade | Defeito | Correção |
|---|---|---|
| Perde dado | Técnico trocado enquanto estava sem internet: tudo o que ele registrou era recusado, sem entrar na OS | Fotos, respostas, medições e situação do equipamento entram. Não trocam a resposta de quem está com a OS |
| Perde dado | Falha de um instante numa gravação deixava o "Concluir" passar na frente, e ela era recusada depois | O "Concluir" espera a gravação que falhou |
| Trava | Servidor parava por 10 s com a equipe abrindo OS ao mesmo tempo: a conta da comissão segurava a empresa inteira | Cada OS segura só a si mesma. No teste, de 24 aberturas juntas falhavam 21; agora, nenhuma |
| Trava | Meu dia ficava vazio enquanto o servidor demorava, com a lista do dia já no celular | A lista guardada aparece em 1 segundo |
| Trava | Dois técnicos na mesma OS: o segundo não via o que o colega já tinha feito e não conseguia concluir | A OS se atualiza ao concluir, ao voltar à lista e ao voltar ao app |
| Trava | OS que falhou ao baixar dizia "OS fora do celular", mesmo com sinal, sem saída | O app tenta de novo sozinho e há o botão "Tentar de novo" |
| Falta registro | Cliente que não assina não tinha onde ser registrado | "Cliente não assinou", com motivo |
| Privacidade | Com o acesso encerrado, cópias das OS continuavam na memória do app até fechar (junção do #1408 com o pacote) | A memória é limpa junto |
| Visual | "Concluir mesmo assim" ficava fora da tela | A tela rola até o botão |
| Visual | Aviso de erro da foto espremia os botões do rodapé | O aviso sai no alto da tela |
| Visual | Cartão parado sem o número da OS e com "Pausada por outro" | Mostra o número e "Pausada por outro motivo" |
| Toque a mais | "Concluir com menos equipamentos?" aparecia com todos os previstos já atendidos | Não pergunta quando a quantidade prevista foi atendida |

Prints de antes e depois, em 390 e 360: `docs/varredura/prints/app-tecnico/um-dia-inteiro/`.

## Decisões tomadas, para o Edione confirmar

1. **Técnico trocado sem internet.** O que ele registrou no equipamento entra por até 3 dias, e só se a OS já foi dele.
   Material, serviço extra e conclusão não entram, porque mexem com estoque e cobrança; ficam no celular dele, com o
   motivo.
2. **"Concluir com menos equipamentos?".** A pergunta sai quando a quantidade prevista está na OS e foi atendida. Sem a
   quantidade prevista, continua como estava.

## Para decidir

1. **Emergência sem serviço não é cobrada nem gera comissão.** O escritório abriu a OS sem serviço, o técnico atendeu, e
   ninguém é avisado de que falta cobrar. Sugestão: aviso no escritório "OS concluída sem valor".
2. **Comissão da OS trocada no meio.** A Elisa fez a maior parte e o Fábio terminou: a comissão foi toda para o Fábio,
   que estava com a OS.
3. **Emergência com o técnico dentro de um equipamento.** Ela depende da notificação do celular. Sugestão: uma faixa no
   alto, "Nova OS urgente".
4. **"Voltar para a atividade".** É o único toque que ainda daria para tirar da preventiva simples. Fica, pela decisão de
   que dentro do equipamento o botão nunca conclui a atividade.

## Limites do teste

- Os celulares são simulados. O iPhone simulado não tem câmera ao vivo: usou a câmera do sistema.
- O tempo no celular é estimado pelos toques, não medido com pessoas.
- O envio do relatório por e-mail e WhatsApp não foi testado: a base local não tem os dois configurados.
