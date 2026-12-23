# Caçada dos avisos, 22/12: sino, e-mail, push e WhatsApp

Base: a master de 22/12/2026 (`f45eb9406`). Banco local com dados fictícios e canais falsos: nenhum e-mail, push ou WhatsApp saiu da máquina.

Prova principal: `tests/unit/avisos-uma-vez-pg.test.ts` (PostgreSQL real, 22 casos: 19 falham na master e os 22 passam aqui) e `tests/unit/avisos-uma-vez-ui.test.ts` (navegador e regras puras).

## 1. O que foi corrigido

| # | Canal | Defeito na master | Agora |
|---|---|---|---|
| 1 | Push | Colaborador com a ficha inativa e o login aberto continuava recebendo | Não recebe |
| 2 | Push | Empresa inativa continuava recebendo | Não recebe |
| 3 | Push | 50 OS canceladas de uma vez eram 50 avisos no celular | Um resumo com a contagem, que abre a lista |
| 4 | Push | Trocar o colaborador e a data na mesma gravação mandava dois avisos a quem entrou | Um |
| 5 | Push | Visita que mudava de dia e voltava ao dia anterior não avisava a volta | Avisa cada mudança |
| 6 | Push | OS cancelada, reaberta e cancelada de novo não avisava; aceite e orçamento refeitos também não | Avisa de novo |
| 7 | Push | Acima de 50 atividades esquecidas (ou alarmes do WhatsApp), da 51ª em diante ninguém era avisado | Seguem na conferência seguinte |
| 8 | Push | Em OS com duas equipes, o aviso do aceite abria a atividade da outra equipe | Abre a atividade da própria pessoa |
| 9 | Push | Despesa lançada pelo escritório abria o app do colaborador | Abre Despesas de campo |
| 10 | Push | "Desativar neste aparelho" e "Revogar" eram desfeitos ao abrir o Frivo de novo | Só o botão Ativar liga outra vez |
| 11 | Push | Depois de Sair, o aparelho seguia recebendo os avisos de quem saiu | Sair solta o aparelho; quem entra leva para o nome dele |
| 12 | Push | OS futura do PMOC ou da obra cancelada, movida ou atribuída em lote não avisava o colaborador | Avisa, em resumo |
| 13 | Sino | Dois avisos tocados ao mesmo tempo: um voltava a contar | Os dois ficam lidos |
| 14 | Sino | Ler 3, resolver os 3 e chegarem 2 novos: o sino não contava os novos | Conta |
| 15 | E-mail | Admissão assinada ia a quem gerou o convite, mesmo inativo | Não vai |
| 16 | E-mail | Renovação de ART ia ao responsável técnico inativo, com o contrato em anexo | Vai ao próximo responsável ativo |
| 17 | E-mail | Relatório agendado ia a ex-usuário que ficou na lista | Não vai; o envio registra o motivo |
| 18 | E-mail | Resumo financeiro repetia se a rotina rodasse duas vezes; ignorava empresa inativa e módulo desligado | Uma vez por pessoa e dia, só com o Financeiro ligado |
| 19 | E-mail | 30 orçamentos a fazer vencidos eram 30 e-mails por pessoa | Um e-mail com a lista |
| 20 | E-mail | Detalhes do contrato saíam por empresa inativa; lembrete de orçamento ia a cliente inativo | Não saem |
| 21 | E-mail | Dois contatos com o mesmo endereço recebiam dois relatórios da OS | Um |
| 22 | E-mail e WhatsApp | Falha ao registrar um envio já entregue virava "não enviado", e a rotina mandava outra vez | Conta como enviado |
| 23 | WhatsApp | Mensagens seguidas do cliente podiam gerar mais de uma resposta automática | Uma por conversa (trava) |
| 24 | E-mail e WhatsApp | Régua: a rotina ou a conexão caía logo depois de entregar a mensagem, e a mesma parcela saía de novo | Não sai de novo; o histórico da parcela mostra "Entrega não confirmada" |

Os casos 17, 21, 22 e 23 estão em `agendador-relatorios-pg`, `r2-envio-relatorio-pg` e `whatsapp-pr5-pg`; o 12, em `pmoc-b1-pg`, `pmoc-cronograma-pg` e `projetos-os-pg`. Sem caso próprio: no 20, a empresa inativa nos detalhes do contrato; no 7, os alarmes do WhatsApp (a mesma função das atividades esquecidas); no 6, a repetição do aceite e do orçamento.

### Régua de cobrança: uma mensagem por parcela

Decisão de 22/12: a régua segue por parcela, como no Conta Azul. O que impede a mesma parcela de chegar duas vezes:

- a chave única por parcela, canal, etapa e vencimento, reservada antes do envio;
- no e-mail, a mesma chave vai ao provedor, que recusa a repetição por 24 horas; queda de conexão é tentada de novo na hora, com a chave;
- o destinatário é gravado antes da entrega: se a rotina cair depois disso, o lembrete conta como enviado, sem confirmação;
- no WhatsApp, a falta de resposta da Meta conta como enviado, sem confirmação. Recusa da Meta continua tentando no dia seguinte.

Casos em `regua-cobranca-pg` e `regua-whatsapp-pg`.

### Como funciona o resumo do push

- Até 5 avisos do mesmo tipo, por pessoa, em 10 minutos: saem um por um.
- Do sexto em diante: um aviso só, com a contagem. Ele se atualiza no aparelho e toca apenas na primeira vez.
- Ação em massa, plano de visitas, PMOC, obra e fila do app que sobe de uma vez: os avisos esperam o fim e saem juntos.
- Conversa conta por conversa, não por mensagem.
- Cada evento continua gravado em `push_envios`, com a mesma trava contra repetição. Nenhuma tabela mudou.

## 2. Push do app e do navegador

Em todos: a trava é `push_envios` (pessoa + chave do evento, gravada antes do envio); a empresa é a do registro; valem a permissão, a regra da empresa e a preferência da pessoa.

| Evento | Quem recebe | O toque abre |
|---|---|---|
| Nova OS | Colaborador que entrou na atividade | A atividade |
| OS reagendada | Colaboradores da atividade | A atividade |
| OS cancelada | Colaboradores com atividade não concluída | A OS |
| Atividade esquecida em andamento | O colaborador e o escritório | A atividade ou a OS |
| Mensagem no chat | O outro lado da conversa | A conversa |
| Despesa aprovada, recusada ou paga | Quem lançou | Despesas |
| Impedimento em campo | Escritório | A OS |
| Aceite com ressalva ou nota baixa | Escritório e colaboradores da OS | A OS ou a atividade da pessoa |
| Chamado novo do portal | Escritório | A OS |
| Resposta do orçamento e pedido de ajuste | Escritório com acesso a orçamentos | O orçamento |
| Pedido do cliente recebido | Escritório | O pedido |
| Saldo negativo por uso em campo | Escritório com acesso a estoque | O produto |
| WhatsApp sem resposta ou sem OS | Escritório com acesso ao atendimento | A conversa |
| Pendência técnica aberta, escalonada ou parada | Quem trata o tipo | A pendência |

## 3. Sino

- São os avisos de `lib/alertas/lidos.ts` (`AVISOS_DO_NUMERO`), contados na hora, por empresa, permissão e escopo da pessoa.
- O toque marca como lido e o número cai. Volta a contar quando chega um novo ou quando vira o dia com o aviso ainda de pé.
- O teste confere que todos os destinos, com um registro e com vários, abrem uma tela que existe.

## 4. E-mail

Todos param com o e-mail da empresa desligado. "Trava" é a marca gravada antes do envio.

| Evento | Destino | Uma vez | Vários juntos |
|---|---|---|---|
| Orçamento a fazer (novo e vencido) | Quem faz orçamento | Trava por etapa | Resumo |
| Resposta do orçamento | Quem criou | Mudança de situação | Um por orçamento |
| Resumo de pendências técnicas | Responsáveis | Trava do dia | Resumo |
| Resumo financeiro do dia | Quem ligou | Trava do dia | Resumo |
| NFS-e rejeitada | Quem emitiu | Mudança de situação | Um por nota |
| NF do pedido de peça | Solicitante | Vínculo novo | Um por nota |
| Admissão assinada | Quem gerou o convite | Na assinatura | Um por admissão |
| Renovação de ART | Responsável técnico, cópia ao escritório | Trava por etapa | Um por ART |
| Relatório agendado | Lista do agendamento | Trava do dia | Um com os anexos |
| Lembrete de orçamento | Cliente | Trava | Um por orçamento |
| Régua de cobrança | Cliente | Trava por parcela e etapa | Um por parcela |
| Boleto, fatura, detalhes do contrato, pagamento confirmado | Cliente | Trava ou mudança de situação | Um por documento |
| Relatório da OS | Contatos marcados | Trava por atividade | Um por atividade |
| A caminho e Cheguei | Cliente | Trava por atividade e dia | Um por atividade |
| Pedido do cliente pendente | Cliente | Trava | Resumo |
| Convite, recuperação de senha e envios manuais | Quem foi escolhido | Pelo clique | Não se aplica |

## 5. WhatsApp

| Evento | Destino | Uma vez |
|---|---|---|
| Régua de cobrança, por modelo aprovado | Cliente | Trava por parcela e etapa |
| Resposta automática fora do expediente | Cliente | Uma por conversa e período |

Os demais botões de WhatsApp abrem a conversa com o texto pronto; nada sai sozinho.

## 6. O que ficou como está, para decidir

- **Login do ex-colaborador**: inativar a ficha não encerra o login. Os avisos do push param; o acesso continua até alguém inativar o usuário.
- **OS geradas em lote pelo PMOC e pela obra**: a criação não avisa o colaborador (só mudança, cancelamento e troca de quem executa).
- **"Enviar agora" do relatório agendado e do pacote do contador**: sem trava no servidor contra dois cliques simultâneos.
- **Marcar todos como lidos**: não existe no sino.
