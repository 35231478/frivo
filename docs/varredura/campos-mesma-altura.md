# Campos lado a lado com a mesma altura

**Defeito:** telefone, WhatsApp, hora e data com hora tinham 38 px; os outros campos, 42 px. Em Novo cadastro, Telefone e Celular ficavam
mais baixos que E-mail na mesma linha. O botão Inativar das fichas também era mais baixo que Excluir.

**Correção:** no componente, então vale para todos os formulários. Telefone e WhatsApp também passam a ter a cor de foco, de erro e de
campo travado dos outros.

Teste: `campos-mesma-altura`. Sem SQL.
