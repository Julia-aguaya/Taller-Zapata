package com.tallerzapata.backend.api.casefile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.tallerzapata.backend.testsupport.TestDatabaseCleaner;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CaseManagementIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private TestDatabaseCleaner cleaner;

    @BeforeEach
    void setUp() {
        cleaner.cleanAll();
        seedBaseData();
    }

    @Test
    void shouldAddPersonToCase() throws Exception {
        mockMvc.perform(post("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TERCERO", null, false, "Nota de prueba"))))
                .andExpect(status().isOk());

        Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_personas WHERE caso_id = ? AND persona_id = ?", Integer.class, 100L, 11L);
        assertThat(count).isEqualTo(1);

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'agregar_persona_caso'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldAddTitularWithOwnershipPercentage() throws Exception {
        mockMvc.perform(post("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TITULAR", 10L, false, null, 100))))
                .andExpect(status().isOk());

        Integer percentage = jdbcTemplate.queryForObject("SELECT porcentaje_titularidad FROM caso_personas WHERE caso_id = 100 AND persona_id = 11", Integer.class);
        assertThat(percentage).isEqualTo(100);
    }

    @Test
    void shouldListCasePersonsWithOwnershipPercentage() throws Exception {
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas, porcentaje_titularidad) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 5L, 100L, 11L, "TITULAR", 10L, false, null, 50);

        mockMvc.perform(get("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                // La persona CLIENTE del fixture (id 1) encabeza el listado; el titular sembrado es el segundo
                .andExpect(jsonPath("$[1].caseRoleCode").value("TITULAR"))
                .andExpect(jsonPath("$[1].registryOwnershipPercentage").value(50))
                .andExpect(jsonPath("$[1].displayName").value("Ana Test"));
    }

    @Test
    void shouldRejectInvalidOwnershipPercentage() throws Exception {
        mockMvc.perform(post("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TITULAR", 10L, false, null, 70))))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldRejectOwnershipPercentageForNonTitularRole() throws Exception {
        mockMvc.perform(post("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TERCERO", 10L, false, null, 100))))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldRejectOwnershipSumAbove100() throws Exception {
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas, porcentaje_titularidad) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 5L, 100L, 11L, "TITULAR", 10L, false, null, 50);

        // 50 + 50 = 100: el segundo titular entra
        mockMvc.perform(post("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(10L, "TITULAR", 10L, false, null, 50))))
                .andExpect(status().isOk());

        // 100 ya cubierto: un tercer titular al 50% no entra
        mockMvc.perform(post("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TITULAR", 10L, false, null, 50))))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldUpdateWorkshopOwnerPercentage() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 5 WHERE id = 100");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas, porcentaje_titularidad) VALUES (5, 100, 11, 'TITULAR', 10, false, 'Titular registral', 50)");

        mockMvc.perform(put("/api/v1/cases/100/persons/5").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonUpdateRequest("TITULAR", 10L, "Titular registral", 75))))
                .andExpect(status().isOk());

        assertThat(jdbcTemplate.queryForObject("SELECT porcentaje_titularidad FROM caso_personas WHERE id = 5", Integer.class)).isEqualTo(75);
    }

    @Test
    void shouldRejectOwnerUpdateAboveWorkshopOwnershipTotal() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 5 WHERE id = 100");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas, porcentaje_titularidad) VALUES (5, 100, 11, 'TITULAR', 10, false, null, 50)");
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, nombre_mostrar, activo) VALUES (12, '00000000-0000-0000-0000-000000001012', 'fisica', 'Beto', 'Beto Test', true)");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas, porcentaje_titularidad) VALUES (6, 100, 12, 'TITULAR', 10, false, null, 30)");

        mockMvc.perform(put("/api/v1/cases/100/persons/5").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonUpdateRequest("TITULAR", 10L, null, 80))))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldDeleteOwnerLinkWithoutDeletingGeneralPerson() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 5 WHERE id = 100");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas, porcentaje_titularidad) VALUES (5, 100, 11, 'TITULAR', 10, false, null, 50)");

        mockMvc.perform(delete("/api/v1/cases/100/persons/5").header("X-User-Id", "3")).andExpect(status().isOk());

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_personas WHERE id = 5", Integer.class)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM personas WHERE id = 11", Integer.class)).isEqualTo(1);
    }

    @Test
    void shouldManageLawyerOwnersAgainstPrimaryOwnershipPercentage() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 6L, 100L);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, nombre_mostrar, activo) VALUES (?, ?, ?, ?, ?, ?)", 12L, "00000000-0000-0000-0000-000000001012", "fisica", "Beto", "Beto Test", true);
        jdbcTemplate.update("INSERT INTO caso_terceros (caso_id, vehiculo_tercero_id) VALUES (?, ?)", 100L, 11L);
        jdbcTemplate.update("INSERT INTO caso_terceros_abogado_siniestro (caso_id, porcentaje_titularidad) VALUES (?, ?)", 100L, 40);

        mockMvc.perform(post("/api/v1/cases/100/persons").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TITULAR", 11L, false, null, 30))))
                .andExpect(status().isOk());
        Long relationId = jdbcTemplate.queryForObject("SELECT id FROM caso_personas WHERE caso_id = ? AND persona_id = ?", Long.class, 100L, 11L);

        mockMvc.perform(put("/api/v1/cases/100/persons/{relationId}", relationId).header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonUpdateRequest("TITULAR", 11L, null, 50))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/cases/100/persons").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(12L, "TITULAR", 11L, false, null, 20))))
                .andExpect(status().isConflict());

        mockMvc.perform(delete("/api/v1/cases/100/persons/{relationId}", relationId).header("X-User-Id", "3"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/cases/100/persons").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(12L, "TITULAR", 11L, false, null, 60))))
                .andExpect(status().isOk());

        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ownershipPercentage\":50}"))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldAllowOneHundredPercentPerVehicleWithoutDuplicatingLawyerOwnership() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 6 WHERE id = 100");
        jdbcTemplate.update("INSERT INTO caso_terceros (caso_id, vehiculo_tercero_id) VALUES (100, 11)");
        // This is the registral ownership saved from Ficha técnica, not the third-party incident.
        mockMvc.perform(post("/api/v1/cases/100/persons").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(10L, "TITULAR", 10L, false, "Ficha histórica", 100))))
                .andExpect(status().isOk());
        Long primaryOwnerId = jdbcTemplate.queryForObject("SELECT id FROM caso_personas WHERE caso_id = 100 AND rol_caso_codigo = 'TITULAR' AND vehiculo_id = 10", Long.class);

        String incident = "{\"driverName\":\"Ana Test\",\"driverIsOwner\":true,\"ownershipPercentage\":100}";
        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON).content(incident))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ownershipPercentage").value(100));
        Long incidentId = jdbcTemplate.queryForObject("SELECT id FROM caso_terceros_abogado_siniestro WHERE caso_id = 100", Long.class);
        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON).content(incident))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.driverIsOwner").value(true));
        assertThat(jdbcTemplate.queryForList("SELECT id FROM caso_terceros_abogado_siniestro WHERE caso_id = 100", Long.class)).containsExactly(incidentId);

        // The primary owner can also be saved again while the third-party incident is at 100%.
        mockMvc.perform(post("/api/v1/cases/100/persons").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(10L, "TITULAR", 10L, false, null, 100))))
                .andExpect(status().isOk());
        for (long vehicleId : new long[]{10L, 11L}) {
            mockMvc.perform(post("/api/v1/cases/100/persons").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TITULAR", vehicleId, false, null, 1))))
                    .andExpect(status().isConflict());
        }
        assertThat(jdbcTemplate.queryForList("SELECT id FROM caso_personas WHERE caso_id = 100 AND rol_caso_codigo = 'TITULAR'", Long.class)).containsExactly(primaryOwnerId);
        assertThat(jdbcTemplate.queryForObject("SELECT porcentaje_titularidad FROM caso_personas WHERE id = ?", Integer.class, primaryOwnerId)).isEqualTo(100);
        assertThat(jdbcTemplate.queryForObject("SELECT notas FROM caso_personas WHERE id = ?", String.class, primaryOwnerId)).isEqualTo("Ficha histórica");
        mockMvc.perform(get("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.ownershipPercentage").value(100));
    }

    @Test
    void shouldValidateLawyerIncidentAgainstOwnersOfTheVehicleIdentifiedByPlateBeforeLinking() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 6 WHERE id = 100");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, porcentaje_titularidad) VALUES (5, 100, 11, 'TITULAR', 11, false, 40)");

        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"thirdPartyPlate\":\"xy 987-za\",\"driverIsOwner\":true,\"ownershipPercentage\":60}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"thirdPartyPlate\":\"XY987ZA\",\"driverIsOwner\":true,\"ownershipPercentage\":61}"))
                .andExpect(status().isConflict());
        assertThat(jdbcTemplate.queryForObject("SELECT porcentaje_titularidad FROM caso_terceros_abogado_siniestro WHERE caso_id = 100", Integer.class)).isEqualTo(60);
        assertThat(jdbcTemplate.queryForObject("SELECT porcentaje_titularidad FROM caso_personas WHERE id = 5", Integer.class)).isEqualTo(40);
    }

    @Test
    void shouldValidateAnIncidentWithoutPlateWhenItsThirdPartyVehicleIsLinked() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 6 WHERE id = 100");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, porcentaje_titularidad) VALUES (5, 100, 11, 'TITULAR', 11, false, 40)");

        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"driverIsOwner\":true,\"ownershipPercentage\":100}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"thirdPartyVehicleId\":11}"))
                .andExpect(status().isConflict());
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_terceros WHERE caso_id = 100", Integer.class)).isZero();

        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"driverIsOwner\":true,\"ownershipPercentage\":60}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"thirdPartyVehicleId\":11}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.thirdPartyVehicleId").value(11));
        assertThat(jdbcTemplate.queryForObject("SELECT porcentaje_titularidad FROM caso_personas WHERE id = 5", Integer.class)).isEqualTo(40);
    }

    @Test
    void shouldRejectDeletingPrincipalClientLink() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 5 WHERE id = 100");
        mockMvc.perform(delete("/api/v1/cases/100/persons/1").header("X-User-Id", "3")).andExpect(status().isConflict());
    }

    @Test
    void shouldRejectOperationForLinkInAnotherCase() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = 5 WHERE id = 100");
        jdbcTemplate.update("INSERT INTO casos (id, public_id, codigo_carpeta, numero_orden, tipo_tramite_id, organizacion_id, sucursal_id, vehiculo_principal_id, cliente_principal_persona_id, referenciado, usuario_creador_id, estado_tramite_actual_id, estado_reparacion_actual_id, estado_pago_actual_id, estado_documentacion_actual_id, estado_legal_actual_id, prioridad_codigo) VALUES (101, '00000000-0000-0000-0000-000000003101', '0101PZ', 101, 5, 1, 1, 10, 10, false, 1, 1, 4, 7, 9, 11, 'MEDIA')");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas, porcentaje_titularidad) VALUES (5, 101, 11, 'TITULAR', 10, false, null, 50)");

        mockMvc.perform(delete("/api/v1/cases/100/persons/5").header("X-User-Id", "3")).andExpect(status().isNotFound());
    }

    @Test
    void shouldAddVehicleToCase() throws Exception {
        mockMvc.perform(post("/api/v1/cases/100/vehicles")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseVehicleAddRequest(11L, "CONDUCTOR", false, "Nota vehiculo"))))
                .andExpect(status().isOk());

        Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_vehiculos WHERE caso_id = ? AND vehiculo_id = ?", Integer.class, 100L, 11L);
        assertThat(count).isEqualTo(1);

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'agregar_vehiculo_caso'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldUpdateCaseIncident() throws Exception {
        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseIncidentUpdateRequest(
                                LocalDate.of(2026, 4, 20),
                                "14:30",
                                "Av. Libertador 1234",
                                "Colision por alcance",
                                "Observaciones del siniestro",
                                LocalDate.of(2027, 4, 20)
                        ))))
                .andExpect(status().isOk());

        Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_siniestro WHERE caso_id = ?", Integer.class, 100L);
        assertThat(count).isEqualTo(1);

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'actualizar_siniestro_caso'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldReadCaseIncident() throws Exception {
        jdbcTemplate.update("INSERT INTO caso_siniestro (id, caso_id, fecha_siniestro, hora_siniestro, lugar, dinamica, observaciones, fecha_prescripcion) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                1L, 100L, LocalDate.of(2026, 4, 20), "14:30:00", "Av. Libertador 1234", "Colision por alcance", "Observaciones del siniestro", LocalDate.of(2027, 4, 20));

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.incidentDate").value("2026-04-20"))
                .andExpect(jsonPath("$.incidentTime").value("14:30"))
                .andExpect(jsonPath("$.location").value("Av. Libertador 1234"))
                .andExpect(jsonPath("$.dynamics").value("Colision por alcance"))
                .andExpect(jsonPath("$.observations").value("Observaciones del siniestro"))
                .andExpect(jsonPath("$.prescriptionDate").value("2027-04-20"));
    }

    @Test
    void shouldOwnGranizoPrescriptionAndRejectClientOverride() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 3L, 100L);

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isConflict());

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"incidentDate\":\"2026-04-20\",\"prescriptionDate\":\"2029-04-20\"}"))
                .andExpect(status().isConflict());

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"incidentDate\":\"2026-04-20\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prescriptionDate").value("2027-04-20"));
    }

    @Test
    void shouldPreserveTodoRiesgoClientPrescriptionWithoutRequiringIncidentDate() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 2L, 100L);

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prescriptionDate\":\"2029-04-20\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.incidentDate").doesNotExist())
                .andExpect(jsonPath("$.prescriptionDate").value("2029-04-20"));
    }

    @Test
    void shouldKeepOneYearDefaultPrescriptionForTodoRiesgoWithIncidentDate() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 2L, 100L);

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"incidentDate\":\"2026-04-20\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prescriptionDate").value("2027-04-20"));
    }

    @Test
    void shouldComputeThirdPartyWorkshopPrescriptionFromPresentationAndRejectClientOverride() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 5L, 100L);

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"prescriptionDate\":\"2027-04-20\"}"))
                .andExpect(status().isConflict());

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-04-20\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prescriptionDate").value("2029-04-20"));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2027-05-10\",\"opinionCode\":\"RECHAZADO\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prescriptionDate").value("2030-05-10"));

        mockMvc.perform(get("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.opinionCode").value("RECHAZADO"));
    }

    @Test
    void shouldComputeLawyerThirdPartyPrescriptionAsThreeYearsFromIncident() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 6L, 100L);

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"incidentDate\":\"2026-04-20\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prescriptionDate").value("2029-04-20"));
    }

    @Test
    void shouldComputeLawyerDaysInProcessFromExpedienteEntryDate() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 6L, 100L);
        jdbcTemplate.update("INSERT INTO caso_siniestro (id, caso_id, fecha_siniestro, fecha_prescripcion) VALUES (?, ?, ?, ?)", 1L, 100L, LocalDate.of(2026, 4, 20), LocalDate.of(2029, 4, 20));
        jdbcTemplate.update("INSERT INTO caso_legal (caso_id, fecha_ingreso, instancia_codigo) VALUES (?, ?, ?)", 100L, LocalDate.now().minusDays(5), "ADMINISTRATIVA");
        // La presentacion ante compania no corre los dias del expediente del abogado
        jdbcTemplate.update("INSERT INTO caso_tramitacion_seguro (caso_id, fecha_presentacion) VALUES (?, ?)", 100L, LocalDate.now().minusDays(40));

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.daysInProcess").value(5));
    }

    @Test
    void shouldComputeThirdPartyWorkshopDaysInProcessFromPresentationDate() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 5L, 100L);
        jdbcTemplate.update("INSERT INTO caso_siniestro (id, caso_id, fecha_siniestro) VALUES (?, ?, ?)", 1L, 100L, LocalDate.of(2026, 4, 20));
        jdbcTemplate.update("INSERT INTO caso_tramitacion_seguro (caso_id, fecha_presentacion) VALUES (?, ?)", 100L, LocalDate.now().minusDays(3));

        mockMvc.perform(get("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.daysInProcess").value(3));
    }

    @Test
    void shouldRejectDuplicateMainPerson() throws Exception {
        mockMvc.perform(post("/api/v1/cases/100/persons")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CasePersonAddRequest(11L, "TERCERO", null, true, null))))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldRejectDuplicateMainVehicle() throws Exception {
        mockMvc.perform(post("/api/v1/cases/100/vehicles")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseVehicleAddRequest(11L, "TERCERO", true, null))))
                .andExpect(status().isConflict());
    }

    private void seedBaseData() {
        jdbcTemplate.update("INSERT INTO usuarios (id, public_id, username, email, password_hash, nombre, apellido, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 3L, "00000000-0000-0000-0000-000000000300", "operador", "operador@tallerzapata.local", "hash", "Olivia", "Operadora", true);
        jdbcTemplate.update("INSERT INTO usuario_roles (id, usuario_id, rol_id, organizacion_id, sucursal_id, activo) VALUES (?, ?, ?, ?, ?, ?)", 3L, 3L, 2L, 1L, 1L, true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, tipo_documento_codigo, numero_documento, numero_documento_normalizado, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 10L, "00000000-0000-0000-0000-000000001010", "fisica", "Carlos", "Cliente", "Carlos Cliente", "DNI", "30111222", "30111222", true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, tipo_documento_codigo, numero_documento, numero_documento_normalizado, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 11L, "00000000-0000-0000-0000-000000001011", "fisica", "Ana", "Test", "Ana Test", "DNI", "30222333", "30222333", true);
        jdbcTemplate.update("INSERT INTO vehiculos (id, public_id, dominio, dominio_normalizado, activo) VALUES (?, ?, ?, ?, ?)", 10L, "00000000-0000-0000-0000-000000002010", "AB123CD", "AB123CD", true);
        jdbcTemplate.update("INSERT INTO vehiculos (id, public_id, dominio, dominio_normalizado, activo) VALUES (?, ?, ?, ?, ?)", 11L, "00000000-0000-0000-0000-000000002011", "XY987ZA", "XY987ZA", true);
        jdbcTemplate.update("INSERT INTO casos (id, public_id, codigo_carpeta, numero_orden, tipo_tramite_id, organizacion_id, sucursal_id, vehiculo_principal_id, cliente_principal_persona_id, referenciado, usuario_creador_id, estado_tramite_actual_id, estado_reparacion_actual_id, estado_pago_actual_id, estado_documentacion_actual_id, estado_legal_actual_id, prioridad_codigo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 100L, "00000000-0000-0000-0000-000000003100", "0100PZ", 100L, 1L, 1L, 1L, 10L, 10L, false, 1L, 1L, 4L, 7L, 9L, 11L, "MEDIA");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas) VALUES (?, ?, ?, ?, ?, ?, ?)", 1L, 100L, 10L, "CLIENTE", null, true, null);
        jdbcTemplate.update("INSERT INTO caso_vehiculos (id, caso_id, vehiculo_id, rol_vehiculo_codigo, es_principal, orden_visual) VALUES (?, ?, ?, ?, ?, ?)", 1L, 100L, 10L, "TITULAR", true, 1);
    }
}
