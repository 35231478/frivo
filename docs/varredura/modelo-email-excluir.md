# Modelos de e-mail: Excluir

O servidor já excluía o modelo, mas nenhuma tela oferecia o botão. O editor passa a ter **Excluir modelo**, ao lado de Voltar ao padrão.

A confirmação diz o que acontece com o envio:

| Modelo | Depois de excluir |
|---|---|
| Ativo | o e-mail sai com o texto padrão |
| Inativo | o e-mail volta a ser enviado, com o texto padrão |
| OS concluída (envio automático) | vale o Relatório de serviço ao cliente |

O modelo excluído volta por "Carregar modelos que faltam". Quem só vê as Configurações não tem o botão.

Testes: `modelos-email-texto-ui` e `modelos-email-texto-pg`. Prints: `prints/modelo-email-excluir/`.
