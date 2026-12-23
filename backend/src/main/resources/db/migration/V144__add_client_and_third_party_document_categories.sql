INSERT INTO categorias_documentales (codigo, nombre, modulo_codigo, requiere_fecha, visible_cliente, activo)
VALUES
    ('DOCUMENTACION_CLIENTE', 'Documentación del cliente', 'OPERACION', 0, 0, 1),
    ('DOCUMENTACION_TERCEROS', 'Documentación de terceros', 'OPERACION', 0, 0, 1)
ON DUPLICATE KEY UPDATE
    nombre = VALUES(nombre),
    modulo_codigo = VALUES(modulo_codigo),
    activo = VALUES(activo);
