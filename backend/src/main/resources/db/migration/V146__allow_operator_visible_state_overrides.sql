-- The visible-state endpoint still checks access to the case's organization and branch.
INSERT INTO rol_permisos (rol_id, permiso_id, allow_flag)
SELECT r.id, p.id, 1
FROM roles r
JOIN permisos p ON p.codigo = 'workflow.estado.visible.override'
WHERE r.codigo = 'ROLE_OPERADOR'
ON DUPLICATE KEY UPDATE allow_flag = 1;
