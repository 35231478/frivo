# Auditoria — pontas soltas do app do técnico (05/12)

Pedido do Edione em 05/12: achar bugs, falhas, telas sem saída e coisas sem lógica **só no app do técnico** (`/tecnico`),
pensando no técnico de outra empresa usando sozinho, no celular, com sinal ruim. **Sem função nova.**

## Como foi feita

- **Demo local** (banco descartável, nunca o de produção) em 390 e 360 px. Técnico com 4 OS: uma com 3 equipamentos e
  dois técnicos, uma sem equipamento, uma cancelada e uma com 1 equipamento. Passeio com Playwright em Meu dia, OS, abas,
  menus, material sem sinal e volta do sinal, botão voltar do aparelho e posição dos botões em relação à barra em
  cápsula.
- **Leitura do código**, de cada botão até a rota da API e a regra no servidor: `components/tecnico/*`,
  `lib/tecnico/*` (inclusive o motor offline), `app/api/tecnico/*` e `lib/execucao/*`.
- Os critérios do pedido aparecem entre parênteses em cada linha:
  - (a) saída;
  - (b) corrigir ou apagar antes de concluir;
  - (c) botão que não faz nada ou que a API nega;
  - (d) sem sinal;
  - (e) erro sem mensagem ou carregando sem fim;
  - (f) estados de borda;
  - (g) fluxo sem lógica ou nomes;
  - (h) barra em cápsula.

Gravidade:
- **bloqueia**: o técnico fica preso, perde o que lançou, ou o trabalho dele não sobe nem pode ser corrigido;
- **atrapalha**: dá para seguir, mas com volta, dúvida ou retrabalho;
- **acabamento**: texto, ordem, nome.

## Bloqueia (PR 1)

| # | Tela | Problema | Correção proposta |
|---|---|---|---|
| B1 | OS › Mais ações | (h)(c) A folha "Mais ações" e os modais que ela abre (Pausar, Lançar despesa desta OS, Encerrar visita) são desenhados **dentro** do rodapé fixo da OS. O rodapé tem desfoque, e isso prende o modal na caixa do rodapé. Resultado, visto na demo em 390 px: a tela não escurece, o último item fica sob a cápsula e o toque cai na barra; no modal Pausar, o botão **Pausar** fica fora da tela. O menu do equipamento não tem o problema, porque já fica fora do rodapé. | Desenhar o menu (e o que ele abre) fora da caixa do rodapé, como no equipamento. Teste que garante que a folha não fica dentro de `[data-rodape-os]`. |
| B2 | OS cancelada com a tela aberta | (f) O escritório cancela a OS. O app recebe o status "CANCELADA", mas a trava de edição é calculada pelo status da atividade, que continua aberta. A tela segue editável: câmera, checklist, Próximo equipamento, Concluir. A faixa "Atividade cancelada pelo escritório" não aparece. Tudo o que o técnico grava volta recusado (409) depois. | Na rota da atividade do app, OS cancelada = só leitura (a mesma regra `statusNoApp` que já esconde a OS do Meu dia). Teste da rota. |
| B3 | Sincronização (todas as telas) | (d)(c)(e) Se o servidor responde ao envio inteiro com 401/403/413/500, o motor trata como "sem sinal". O topo mostra "Offline · N" com sinal, e o envio tenta para sempre sem dizer por quê. Caso real: perfil com OS › Visualizar sem Editar/Concluir. O app deixa lançar despesa ("Despesa lançada."), mas o envio exige Editar ou Concluir e responde 403. | Separar "sem sinal" (falha de rede) de "servidor recusou o envio" (4xx). Mostrar o motivo em Perfil › Sincronização. Teste do motor. |
| B4 | Sincronização (ordem) | (d) A regra "depois de uma recusada, as seguintes da mesma OS esperam" é montada uma vez por rodada. Com muitas fotos, o envio é dividido em lotes; se uma resposta do lote 1 é recusada, o lote 3 ainda leva o "concluir". O servidor conclui por cima da resposta que não entrou, e ela não entra mais. | Depois de cada lote, travar a atividade que teve recusa e não mandar o resto dela na mesma rodada. Teste do motor com dois lotes. |
| B5 | Despesas | (d) Despesa **nova** recusada trava a OS. Ex.: o escritório desligou despesas, ou passou a exigir foto, enquanto o técnico estava sem sinal. A correção e a exclusão de despesa já não travam; o lançamento trava. Na OS, o Concluir fica esperando atrás dela. Fora de OS, as despesas seguintes ficam "No aparelho" sem motivo. | Despesa também "não trava" (no aparelho e no servidor, a mesma regra). Teste. |
| B6 | Perfil › Sincronização › Descartar | (b) "Descartar todas desta OS" apaga tudo o que não subiu daquela OS, **inclusive mensagens do chat**, que a própria tela diz que "sobem normalmente". No grupo "sem OS", apaga também despesas e mensagens que não têm nada a ver com a recusada. A contagem na confirmação não bate com o que é apagado. | Descartar só a recusada e o que espera por ela (fora o chat). No grupo sem OS, só a recusada e as correções da mesma despesa. A confirmação mostra o número certo. Teste. |
| B7 | OS › gravação recusada | (b)(e) Uma gravação recusada continua aplicada na tela. Ex.: "concluir" recusado porque faltou o resumo, porque um colega deixou equipamento incompleto, ou por horário inválido. A OS fica "Atividade concluída no aparelho (a enviar). Só leitura." e o técnico não consegue corrigir nada. A faixa diz que as gravações "sobem sozinhas", o que não vale para as recusadas, e nada na OS aponta para Perfil › Sincronização. O botão do relatório e o aceite do cliente ficam esperando para sempre. | Não aplicar na tela o "concluir" e o "não concluída" recusados. Na OS, mostrar "N não enviada(s): ver motivo", que leva a Sincronização. Teste. |
| B8 | OS › Extras | (b) O modal do serviço extra trabalha com uma cópia tirada ao abrir. Ao apagar uma foto (X), a miniatura continua lá; um segundo toque manda outra exclusão. Para foto já enviada, o servidor responde 404, recusa definitiva que trava todas as gravações seguintes da OS, inclusive a conclusão. | O modal lê o extra atualizado a cada desenho (pelo id). Teste. |
| B9 | OS sem equipamento › "Concluir sem equipamento — justificar" | (d) Vai direto ao servidor, fora da fila. Com sinal ruim e fotos, materiais ou extras ainda no aparelho, a OS é concluída antes. Essas gravações voltam recusadas ("atividade concluída") e o resumo obrigatório nunca é pedido. | Oferecer só quando não há nada desta OS esperando para subir; senão, dizer "Aguarde as gravações desta OS subirem". Teste. |
| B10 | Encerrar visita (não concluída) | (f) O "não concluída" só existe no aparelho. Quando o servidor devolve a atividade (AGENDADA, sem pausa aberta), a OS reabre editável com "Próximo equipamento". O próximo toque manda "iniciar" e desfaz o "reagendar" do escritório. | A rota da atividade passa a dizer que a visita de hoje foi encerrada como não concluída (último registro de pausa `naoConcluida` depois do último início), e o app mantém só leitura. Teste da rota e do estado. |
| B11 | App inteiro (aba anônima / navegador sem armazenamento) | (e) Sem o banco do aparelho, o motor nunca liga: o spinner fica para sempre e a faixa vermelha só fala de "sem sinal". | Tela clara: "Este navegador não guarda dados no aparelho. Abra o app instalado ou uma janela normal." com Sair. Teste. |
| B12 | Trava "Exigir localização" | (d)(e) No meio do serviço, um TIMEOUT do GPS (casa de máquinas, subsolo) volta o estado para "Procurando sua localização…" e o app inteiro troca para a tela de trava. A tela aberta e o modal somem, e o que estava digitado se perde. | Depois da primeira posição, só travar de novo quando a permissão for **negada**. Falta de sinal do GPS não trava; o rastreio já registra a falta. Teste. |

## Atrapalha (PR 2)

| # | Tela | Problema | Correção proposta |
|---|---|---|---|
| A1 | OS › Mais ações | (a) Na demo, o voltar do aparelho com a folha aberta saiu da OS para o Meu dia em vez de fechar a folha. | Conferir depois do B1 (a folha passa a ser uma camada normal); se persistir, a folha registra a camada como o Modal. Teste. |
| A2 | Botões "voltar" da tela | (a) Botões como "Perfil" na Sincronização, Despesas › voltar, O que levar › voltar, QR › voltar, "Equipamentos da OS" e "Meu dia" na OS **abrem uma entrada nova** no histórico. O voltar do aparelho volta para a tela de onde se saiu, em ciclo. Tocar a aba em que já se está duplica a entrada, e o voltar parece não fazer nada. | Voltar da tela = voltar do histórico quando a tela anterior é o destino; tocar a aba atual não empilha. Teste. |
| A3 | Meu dia › QR | (a) O voltar do aparelho não fecha a câmera do QR: aparece "Toque em voltar de novo para sair" com a câmera aberta, e o segundo toque sai do app. | O leitor registra a camada como o Modal. Teste. |
| A4 | Despesas | (a)(b) A linha "Não enviada" mostra o motivo, mas esconde Corrigir e Excluir e não tem Descartar nem caminho para a Sincronização. | Link "Resolver em Sincronização" na linha. Teste. |
| A5 | Despesas pelo atalho do Meu dia | (g) Com "despesa exige OS" ligado, o técnico preenche tudo e só no fim, abaixo da dobra em 360 px, descobre que não pode. | Com a exigência ligada e sem OS, o modal mostra só o aviso e o caminho (abrir pela OS). Teste. |
| A6 | Despesas | (e) Sem espaço no aparelho, lançar ou excluir não dá mensagem nenhuma (erro solto). A OS já mostra "sem espaço?" no mesmo caso. | Mesma mensagem `MSG_SEM_ESPACO`. Teste. |
| A7 | Trava do checklist do veículo | (b) O técnico não consegue corrigir o checklist já enviado (ex.: marcou pneu "Ruim" por engano). A função existe, mas nada a chama desde que saiu do Perfil. | Link "Corrigir checklist do veículo" no Meu dia quando o de hoje está feito (como o atalho atual). Teste. |
| A8 | Trava do checklist do veículo | (d)(e) Checklist recusado não avisa: o erro só aparece dentro de Perfil › Sincronização, o indicador do topo e o "Sair com gravações" não contam essa fila, e o erro antigo nunca some (fica semanas). | Limpar o erro no sucesso; contar a fila do checklist no indicador e no Sair. Teste. |
| A9 | Agenda | (d)(e) Sem sinal ou com erro do servidor, a tela fica em branco (o Meu dia mostra "Sem sinal… Tentar de novo"), e a Agenda não recarrega quando o sinal volta. | O mesmo bloco de vazio/sem sinal e os mesmos gatilhos do Meu dia. Teste. |
| A10 | O que levar (aberto pela Agenda › Hoje) | (a)(g) O voltar vai para o Meu dia com a barra marcando Agenda, e a lista (do Meu dia) não bate com o cartão tocado. | Com dia informado, usar os dados da Agenda e voltar para a Agenda. Teste. |
| A11 | Comissões | (d) Privacidade: a cópia guardada no aparelho tem chave fixa. Outro técnico que entra no mesmo celular vê por 5 minutos (ou, sem sinal, sem prazo) o "R$ … a receber" do anterior. | Chave com o id do usuário. Teste. |
| A12 | Comissões (detalhe) | (d)(e) O cartão mostra o valor guardado sem sinal, mas o detalhe dá "Não foi possível carregar" sem "Tentar de novo". Depois de um envio, o "aguardando" some antes do "a receber" atualizar, e o valor parece cair. | "Tentar de novo"; recarregar depois de um envio. Teste. |
| A13 | Desempenho, Dados de pagamento, QR do equipamento, Minhas comissões | (e) Buscas sem prazo: com conexão pendurada, o spinner roda minutos, e não há "Tentar de novo". | Prazo (como o resto do app, 30 s) e "Tentar de novo". Teste. |
| A14 | QR do equipamento (Meu dia) | (c) Exige Equipamentos › Visualizar **antes** de ver se o equipamento é da OS de hoje do técnico. Se a OS ainda não baixou (sinal ruim), o técnico com perfil só de OS recebe "Sem permissão". | Conferir a OS de hoje antes da permissão de equipamento. Teste da rota. |
| A15 | Equipamento › não atendido | (g) O equipamento marcado "não atendido" continua sendo o "próximo": o botão principal fica "Próximo equipamento" e volta para ele, em vez de "Concluir". Marcar sem motivo não muda nada visível ("A fazer"). | O "próximo" pula o equipamento com motivo de não atendido; sem motivo, o botão de marcar pede o motivo. Teste. |
| A16 | Equipamento › motivo × observação | (b)(g) O motivo do "não atendido" e a "Observação do equipamento" são o mesmo campo, e salvar qualquer observação volta o equipamento para "atendido" ("Faltam N"), travando o Concluir. | Separar as duas ações: salvar observação não muda o "não atendido". Teste. |
| A17 | Equipamento tirado da OS pelo escritório | (f) Some calado. As gravações dele na fila dão 404 e travam a OS, e é preciso descartar uma a uma. | Aviso "Este equipamento saiu da OS" com "Descartar o que não subiu dele". Teste. |
| A18 | Sessão expirada | (a) O indicador diz "Entre de novo" e abre a Sincronização, que só tem "Sincronizar agora" (401 de novo). A saída é Perfil › Sair, que assusta com "Sair com gravações no aparelho?". | Na sessão expirada, botão "Entrar de novo", explicando que nada se perde. Teste. |
| A19 | Sincronização (detalhe) | (e) Item pendente com erro 5xx fica sem motivo, e o Perfil só mostra a contagem. | Listar os pendentes com o último erro. Teste. |
| A20 | Armazenamento do aparelho | (d) Fotos já enviadas só saem do aparelho quando chega uma cópia nova da OS. Se essa cópia falha (sinal ruim) e a OS sai do dia, a foto fica para sempre, até "sem espaço". | Limpar as enviadas com mais de N dias, e as cópias de OS que não estão no dia nem na Agenda. Teste. |
| A21 | OS › QR com sinal | (e) O aviso "QR enviado: o escritório confere ao sincronizar" aparece mesmo quando o servidor recusa (etiqueta desconhecida, outro cliente). O técnico só descobre no Perfil. | Com sinal, esperar a resposta e mostrar o erro. Teste. |
| A22 | OS sem equipamento | (g)(d) A mensagem manda "usar um tipo de OS que não exige equipamento", coisa do escritório. Sem sinal, o botão de justificar some sem dizer que precisa de sinal. Com os módulos Equipamentos/QR desligados, a dica de vincular por QR ou lista é impossível. Ver também a decisão N13. | Texto para o técnico (o que ele pode fazer agora) e "precisa de sinal" quando offline. Teste. |
| A23 | OS concluída offline › legenda | (b) A edição de legenda continua oferecida depois de concluir a última atividade sem sinal. Ao subir, ela é recusada (OS fechada) e segura a assinatura do cliente que veio depois. | Atividade concluída no aparelho = legenda só leitura. Teste. |
| A24 | Câmera rápida | (b) Se a atividade foi fechada por outra pessoa com fotos ainda "a conferir", somem "Conferir" e a câmera, e as fotos não podem ser abertas nem descartadas. | Manter "Conferir" (só para descartar) quando há fotos a conferir. Teste. |
| A25 | OS › Extras | (b) "Tirar este serviço extra" apaga na hora, com as fotos, sem confirmar. Material e foto pedem confirmação. | Confirmar como nos outros. Teste. |
| A26 | Dois técnicos na mesma OS | (f) Quando A conclui, o que B tinha na fila volta recusado, e a faixa de B diz "Atividade concluída no aparelho (a enviar)", como se B tivesse concluído. Se os dois pausam sem sinal, a pausa de B é recusada ("já pausada") e trava a fila de B. | Faixa de B com o motivo real (concluída por outro técnico). Pausa repetida aceita como já pausada, sem travar. Teste. Ver também a decisão N9. |
| A27 | Checklist › N/A e limites | (b)(d) Marcar N/A esconde as fotos do item, mas elas continuam subindo e não dá para apagar. O aparelho não confere o limite de 40 fotos nem o valor máximo da medição antes de enfileirar: o erro só aparece ao subir e trava a OS. | Mostrar as fotos com N/A (para apagar); conferir os limites ao lançar. Teste. |

## Acabamento (PR 3)

| # | Tela | Problema | Correção proposta |
|---|---|---|---|
| C1 | Meu dia × OS | (g) Ordem invertida: na linha do Meu dia o principal é "Cheguei" e o secundário "A caminho"; no rodapé da OS é o contrário. | A mesma ordem nos dois. |
| C2 | Meu dia | (e) Diz "Sem sinal e nada guardado ainda" também quando há sinal e o servidor deu erro. | Texto conforme a causa. |
| C3 | Chat | (e) Diz "Sem sinal" quando o servidor recusou (ex.: o líder saiu da equipe). | Mostrar o motivo do servidor. |
| C4 | Meu dia | (f) Uma OS cuja cópia no aparelho já diz CANCELADA pode virar "próxima" com "Cheguei" (só CONCLUIDA é excluída ali). | Excluir CANCELADA também, como já faz a "Próxima parada". |
| C5 | OS | (g) Nomes diferentes para a mesma coisa: "Extras" (aba), "Serviço extra" (título), "Adicional" (linha), "Serviços extras" (resumo); "Confirmação do cliente", "Aceite do cliente", "Cliente confirmou o serviço". | Um nome só para cada coisa. |
| C6 | Comissões, Perfil | (g) "a receber" no cartão, mas Prevista/Liberada/Paga no extrato; "R$ … pendente" no Perfil, mas "Aguardando aprovação" nas linhas. | Os mesmos termos do extrato. |
| C7 | Perfil › Sair (sem sinal) | (e) O Sair sem sinal falha sem retorno nenhum. | Aviso "Sem sinal: tente de novo com sinal". |
| C8 | Perfil › Não enviadas | (g) O título não diz qual equipamento ou item ("Resposta do checklist — OS-123"), e depois de descartar o técnico não sabe o que refazer. "fotoChatEquipamento" aparece cru. O texto diz "desta OS" para itens sem OS. | Nome do equipamento e do item; rótulo que falta; "sem OS". |
| C9 | Chat | (g) A mensagem de permissão cita só OS › Editar, mas escrever vale com Editar ou Concluir. | Texto certo. |
| C10 | OS › Concluir bloqueado | (g) O texto do bloqueio é longo e técnico ("…(quem pode concluir OS)"). | Junto com o A22. |

## Decisões de negócio do Edione (não decidi)

| # | Assunto | O que acontece hoje | Pergunta |
|---|---|---|---|
| N1 | Comissões × "Exibir dados do cliente" | O extrato de comissões mostra o nome do cliente mesmo com "Exibir dados do cliente" desligado. | Esconder o nome também nas comissões? |
| N2 | Despesas desligadas | Com "lançar despesas" desligado, o Perfil esconde a linha Despesas, e o técnico perde de vista a aprovação e o reembolso das que já lançou. | Manter a lista (só leitura) com o lançamento desligado? |
| N3 | Travas (localização e checklist do veículo) | Na tela de trava não há Sair nem Sincronização. | Oferecer Sair e Sincronização na trava? |
| N4 | Agenda › dias futuros | A Agenda oferece "Cheguei" e "A caminho" em dias futuros, com confirmação (documentado). | Manter? |
| N5 | Chat › mensagem pendente | A mensagem "Enviando…" não pode ser cancelada nem editada antes de subir; só a recusada. | Permitir cancelar antes de subir? |
| N6 | Equipamento cadastrado em campo | O técnico não consegue editar nem tirar da OS o equipamento que cadastrou errado (tipo errado = checklist errado); só "não atendido". | O técnico pode desfazer o próprio cadastro antes de concluir? |
| N7 | "Não atendido" | Pede o motivo, mas não exige. | Exigir o motivo? |
| N8 | Dois técnicos no mesmo equipamento | A última gravação vale, item a item, sem aviso; um apaga as fotos do outro. | Avisar? Restringir a exclusão a quem tirou? |
| N9 | Dado atrasado do colega | Atividade concluída por A: as gravações atrasadas de B são recusadas. | Aceitar o que B fez (fotos, respostas) ou recusar com mensagem clara? |
| N10 | Extras e fotos de serviço × materiais | Extras e fotos de serviço podem ser editados e apagados por qualquer técnico da atividade; materiais só por quem lançou. | Uma regra só? Qual? |
| N11 | Assinatura do cliente | Depois de confirmada não pode ser refeita; só "Limpar" antes. | Permitir refazer antes de sincronizar? |
| N12 | Perfil só com "Concluir OS" | Esse técnico nunca vê o cartão do aceite do cliente, e nada explica por quê. | Concluir deve dar acesso ao aceite? |
| N13 | OS sem equipamento quando o tipo exige | O técnico no campo depende do escritório ou do "justificar" (só com permissão de concluir e com sinal). | Quem resolve no campo? |

## Conferido e certo (não mexer)

- **Sem duplicidade ao reenviar.** Cada gravação tem um id do aparelho e o servidor ignora a repetida. Na demo: material lançado sem sinal → "no aparelho", "1 gravação desta OS no aparelho", "Offline · 1" → volta do sinal → "Sincronizado", com **uma** linha no banco.
- **Material**: lançar, corrigir e apagar sem sinal, inclusive antes de subir; só quem lançou mexe, com a mesma regra no aparelho e no servidor.
- **Foto de serviço**: referência e legenda obrigatórias, apagar pede confirmação, apagar antes de subir funciona.
- **Despesa**: corrigir e excluir enquanto "No aparelho" seguem a ordem certa; a excluída não volta; o modal fecha com o voltar e pergunta se há algo digitado.
- **Checklist**: medição pode ser limpa ou corrigida; N/A liga e desliga; Atenção pode ser editada; áudio pode ser apagado.
- **Câmeras**: o X e o voltar do aparelho fecham as duas; câmera negada cai na câmera do sistema; cada foto é guardada no aparelho ao ser tirada.
- **Pausa e retomada** funcionam sem sinal; "não concluída" pede confirmação.
- **Assinatura**: Limpar e Cancelar funcionam, ela sobrevive a girar o celular, e o toque duplo gera uma só.
- **Depois de concluir**: aceite, relatório, "Próxima parada" e Meu dia.
- **Meu dia**:
  - sem OS mostra "Nenhuma OS hoje" com link para a Agenda;
  - a OS cancelada some (visto na demo);
  - "Saiu do seu dia" cobre reagendada e cancelada;
  - a OS em equipe aparece para os dois.
- **Voltar do aparelho**: da OS volta ao Meu dia; o modal de despesa fecha.
- **Barra em cápsula**: o fim das listas e da OS fica acima da barra; o rodapé do equipamento, a câmera e os modais fora do rodapé da OS ficam acima dela. A exceção é o B1.
- **Prazos**: carregar a OS desiste em 30 s; "Esta OS ainda não está no aparelho" tem saída.

## Fora do escopo do app (anotado)

- `npx prisma db seed` falha (ts-node não resolve `@/lib/ui/tokens`). `npx tsx prisma/seed.ts` funciona. É do repositório, não do app.
