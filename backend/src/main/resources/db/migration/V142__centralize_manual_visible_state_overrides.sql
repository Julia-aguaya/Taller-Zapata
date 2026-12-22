-- The case-level columns are the single source of truth for a manual state.
-- Preserve historical terminal overrides before retiring the per-projection copies.
UPDATE casos c
SET c.estado_visible_tramite_override_codigo = COALESCE(c.estado_visible_tramite_override_codigo, (SELECT s.tramite_terminal_override_codigo FROM particular_effective_state s WHERE s.caso_id = c.id)),
    c.estado_visible_reparacion_override_codigo = COALESCE(c.estado_visible_reparacion_override_codigo, (SELECT s.reparacion_terminal_override_codigo FROM particular_effective_state s WHERE s.caso_id = c.id))
WHERE EXISTS (SELECT 1 FROM particular_effective_state s WHERE s.caso_id = c.id);

UPDATE casos c
SET c.estado_visible_reparacion_override_codigo = COALESCE(c.estado_visible_reparacion_override_codigo, (SELECT s.reparacion_terminal_override_codigo FROM todo_riesgo_effective_state s WHERE s.caso_id = c.id))
WHERE EXISTS (SELECT 1 FROM todo_riesgo_effective_state s WHERE s.caso_id = c.id);

UPDATE casos c
SET c.estado_visible_tramite_override_codigo = COALESCE(c.estado_visible_tramite_override_codigo, (SELECT s.tramite_terminal_override_codigo FROM cleas_effective_state s WHERE s.caso_id = c.id)),
    c.estado_visible_reparacion_override_codigo = COALESCE(c.estado_visible_reparacion_override_codigo, (SELECT s.reparacion_terminal_override_codigo FROM cleas_effective_state s WHERE s.caso_id = c.id))
WHERE EXISTS (SELECT 1 FROM cleas_effective_state s WHERE s.caso_id = c.id);

UPDATE particular_effective_state
SET tramite_terminal_override_codigo = NULL,
    reparacion_terminal_override_codigo = NULL;

UPDATE todo_riesgo_effective_state
SET reparacion_terminal_override_codigo = NULL;

UPDATE cleas_effective_state
SET tramite_terminal_override_codigo = NULL,
    reparacion_terminal_override_codigo = NULL;
