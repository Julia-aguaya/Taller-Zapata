package com.tallerzapata.backend.api.insurance;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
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

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class InsuranceIntegrationTest {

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
    void shouldCreateCompanyAndContact() throws Exception {
        String companyResponse = mockMvc.perform(post("/api/v1/insurance/companies")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new InsuranceCompanyCreateRequest("RIVADAVIA", "Rivadavia Seguros", "30711222334", true, 30, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("RIVADAVIA"))
                .andReturn().getResponse().getContentAsString();

        Long companyId = objectMapper.readTree(companyResponse).get("id").asLong();

        mockMvc.perform(post("/api/v1/insurance/companies/{companyId}/contacts", companyId)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new InsuranceCompanyContactCreateRequest(10L, "TRAMITADOR"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.contactRoleCode").value("TRAMITADOR"));

        mockMvc.perform(get("/api/v1/insurance/companies/{companyId}/contacts", companyId)
                .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].personId").value(10));

        mockMvc.perform(put("/api/v1/insurance/companies/{companyId}", companyId)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new InsuranceCompanyUpdateRequest("RIVADAVIA", "Rivadavia Actualizada", "30711222334", false, 15))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Rivadavia Actualizada"));

        Long contactId = jdbcTemplate.queryForObject("SELECT id FROM companias_contactos WHERE compania_id = ?", Long.class, companyId);
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/v1/insurance/companies/{companyId}/contacts/{contactId}", companyId, contactId)
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/insurance/companies/{companyId}/deactivate", companyId)
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));
    }

    @Test
    void shouldCreateCompanyWithNameOnlyAndKeepExplicitCodeCompatible() throws Exception {
        String generatedCodeResponse = mockMvc.perform(post("/api/v1/insurance/companies")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Seguros Delta\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Seguros Delta"))
                .andExpect(jsonPath("$.code").value(org.hamcrest.Matchers.startsWith("AUTO-")))
                .andReturn().getResponse().getContentAsString();
        assertThat(objectMapper.readTree(generatedCodeResponse).get("code").asText()).hasSizeLessThanOrEqualTo(50);

        mockMvc.perform(post("/api/v1/insurance/companies")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"DELTA\",\"name\":\"Seguros Delta Codigo\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("DELTA"));

        mockMvc.perform(get("/api/v1/insurance/companies")
                        .param("q", "Delta")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    void shouldSearchProvidersByNameWithoutSurnameFields() throws Exception {
        jdbcTemplate.update("INSERT INTO proveedores (id, public_id, nombre, activo) VALUES (?, ?, ?, ?)", 701L, "00000000-0000-0000-0000-000000007001", "Autopartes Delta", true);

        mockMvc.perform(get("/api/v1/providers")
                        .param("q", "partes del")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Autopartes Delta"))
                .andExpect(jsonPath("$[0].surname").doesNotExist());
    }

    @Test
    void shouldUpsertCaseInsuranceProcessingAndFranchise() throws Exception {
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 1L, "00000000-0000-0000-0000-000000004001", "RIVA", "Rivadavia", "30711222334", true, 30, true);

        mockMvc.perform(put("/api/v1/cases/100/insurance")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseInsuranceUpsertRequest(1L, "POL-123", "CERT-1", "Todo riesgo", null, null, null, null, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.insuranceCompanyId").value(1));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-05-12\",\"inspectionForwardedAt\":\"2026-05-13\",\"modalityCode\":\"PRESENCIAL\",\"opinionCode\":\"APROBADO\",\"quotationStatusCode\":\"ACEPTADA\",\"quotationDate\":\"2026-05-14\",\"agreedAmount\":2500,\"partsSupplierText\":\"Proveedor X\",\"finalAmountForWorkshop\":1800}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.modalityCode").value("PRESENCIAL"))
                .andExpect(jsonPath("$.inspectionDate").doesNotExist());

        mockMvc.perform(put("/api/v1/cases/100/franchise")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseFranchiseUpsertRequest("PENDIENTE", new BigDecimal("500.00"), "ABONA_CLIENTE", null, "A_FAVOR", true, new BigDecimal("500.00"), "Recuperar luego"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.franchiseStatusCode").value("PENDIENTE"));

        mockMvc.perform(get("/api/v1/insurance/catalogs")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.modalityCodes.length()").value(2))
                .andExpect(jsonPath("$.modalityCodes[?(@.code == 'PRESENCIAL')].name").value("Presencial"))
                .andExpect(jsonPath("$.modalityCodes[?(@.code == 'POR_FOTOS')].name").value("Por fotos"))
                .andExpect(jsonPath("$.franchiseStatusCodes.length()").isNumber());

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo IN ('upsert_caso_seguro', 'patch_tramitacion_seguro', 'upsert_franquicia')", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(3);
    }

    @Test
    void shouldCreateFranchiseRecoveryWithRequiredProcessingBooleansDisabled() throws Exception {
        mockMvc.perform(put("/api/v1/cases/100/franchise")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseFranchiseUpsertRequest(
                                "PENDIENTE", new BigDecimal("500.00"), "CIA_TERCERO", null,
                                "A_FAVOR", true, new BigDecimal("500.00"), null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.relatedCaseId").isNumber());

        Long recoveryCaseId = jdbcTemplate.queryForObject(
                "SELECT caso_id FROM recuperos_franquicia WHERE caso_base_id = ?", Long.class, 100L);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT lleva_repuestos FROM recuperos_franquicia WHERE caso_id = ?", Boolean.class, recoveryCaseId)).isFalse();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT repara_vehiculo FROM recuperos_franquicia WHERE caso_id = ?", Boolean.class, recoveryCaseId)).isFalse();
    }

    @Test
    void shouldReturnDerivedProcessingProjectionBeforeAnyProcessingIsSaved() throws Exception {
        jdbcTemplate.update("INSERT INTO presupuestos (id, caso_id, organizacion_id, sucursal_id, fecha_presupuesto, informe_estado_codigo, monto_minimo_cierre_mo, version_actual) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 500L, 100L, 1L, 1L, LocalDate.of(2026, 1, 1), "PENDIENTE", new BigDecimal("100.00"), 1);
        jdbcTemplate.update("INSERT INTO presupuesto_items (id, presupuesto_id, orden_visual, pieza_afectada, decision_repuesto_codigo, accion_codigo, requiere_reemplazo, valor_repuesto, importe_mano_obra, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 501L, 500L, 1, "Paragolpes", "DEBE_REEMPLAZARSE", "REEMPLAZAR", false, BigDecimal.ZERO, BigDecimal.ZERO, true);

        mockMvc.perform(get("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").doesNotExist())
                .andExpect(jsonPath("$.caseId").value(100))
                .andExpect(jsonPath("$.version").value(0))
                .andExpect(jsonPath("$.minimumCloseAmount").value(100))
                .andExpect(jsonPath("$.includesParts").value(true))
                .andExpect(jsonPath("$.amountToBillCompany").doesNotExist());
    }

    @Test
    void shouldAssociateInsuranceContactsByPersonIdAndRenderTheirLinkedIdentityInPdf() throws Exception {
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 1L, "00000000-0000-0000-0000-000000004001", "RIVA", "Rivadavia", "30711222334", true, 30, true);
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "OTRA", "Otra", "30711222335", true, 30, true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, tipo_documento_codigo, numero_documento, numero_documento_normalizado, email_principal, telefono_principal, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 11L, "00000000-0000-0000-0000-000000001011", "fisica", "Ana", "Tramitadora", "Ana Tramitadora", "DNI", "30111223", "30111223", "ana@riva.test", "111", true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, tipo_documento_codigo, numero_documento, numero_documento_normalizado, email_principal, telefono_principal, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 12L, "00000000-0000-0000-0000-000000001012", "fisica", "Ines", "Inspectora", "Ines Inspectora", "DNI", "30111224", "30111224", "ines@riva.test", "222", true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, tipo_documento_codigo, numero_documento, numero_documento_normalizado, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 13L, "00000000-0000-0000-0000-000000001013", "fisica", "Otra", "Compania", "Otra Compania", "DNI", "30111225", "30111225", true);
        jdbcTemplate.update("INSERT INTO companias_contactos (id, compania_id, persona_id, rol_contacto_codigo) VALUES (?, ?, ?, ?)", 1L, 1L, 11L, "TRAMITADOR");
        jdbcTemplate.update("INSERT INTO companias_contactos (id, compania_id, persona_id, rol_contacto_codigo) VALUES (?, ?, ?, ?)", 2L, 1L, 12L, "INSPECTOR");
        jdbcTemplate.update("INSERT INTO companias_contactos (id, compania_id, persona_id, rol_contacto_codigo) VALUES (?, ?, ?, ?)", 3L, 2L, 13L, "TRAMITADOR");
        // case-person ID 11 deliberately collides with processor person ID 11 but points to another person.
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas) VALUES (?, ?, ?, ?, ?, ?, ?)", 11L, 100L, 10L, "CLIENTE", null, false, null);

        mockMvc.perform(put("/api/v1/cases/100/insurance")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"insuranceCompanyId\":1,\"processorPersonId\":11,\"inspectorPersonId\":12}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processorPersonId").value(11))
                .andExpect(jsonPath("$.inspectorPersonId").value(12))
                .andExpect(jsonPath("$.processorCasePersonId").isNumber())
                .andExpect(jsonPath("$.inspectorCasePersonId").isNumber());

        assertThat(jdbcTemplate.queryForObject("SELECT persona_id FROM caso_personas WHERE caso_id = ? AND rol_caso_codigo = 'TRAMITADOR'", Long.class, 100L)).isEqualTo(11L);
        assertThat(jdbcTemplate.queryForObject("SELECT persona_id FROM caso_personas WHERE caso_id = ? AND rol_caso_codigo = 'INSPECTOR'", Long.class, 100L)).isEqualTo(12L);
        assertThat(jdbcTemplate.queryForObject("SELECT tramitador_caso_persona_id FROM caso_seguro WHERE caso_id = ?", Long.class, 100L)).isNotEqualTo(11L);

        byte[] pdf = mockMvc.perform(get("/api/v1/cases/100/tramite/pdf").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        PdfReader reader = new PdfReader(pdf);
        String text = new PdfTextExtractor(reader).getTextFromPage(1);
        assertThat(text).contains("Ana Tramitadora", "Ines Inspectora");

        mockMvc.perform(put("/api/v1/cases/100/insurance")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"insuranceCompanyId\":1,\"processorPersonId\":12}"))
                .andExpect(status().isConflict());
        mockMvc.perform(put("/api/v1/cases/100/insurance")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"insuranceCompanyId\":1,\"processorPersonId\":13}"))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldRejectAmbiguousLegacyCasePersonContactFields() throws Exception {
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 1L, "00000000-0000-0000-0000-000000004001", "RIVA", "Rivadavia", "30711222334", true, 30, true);

        mockMvc.perform(put("/api/v1/cases/100/insurance")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"insuranceCompanyId\":1,\"processorCasePersonId\":1}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void shouldUpsertCaseCleas() throws Exception {
        setCaseType("CLEAS");

        mockMvc.perform(put("/api/v1/cases/100/cleas")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseCleasUpsertRequest("DANIO_TOTAL", "A_FAVOR", new BigDecimal("800.00"), new BigDecimal("200.00"), "PENDIENTE", null, new BigDecimal("800.00"), "PENDIENTE", null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scopeCode").value("DANIO_TOTAL"))
                .andExpect(jsonPath("$.opinionCode").value("A_FAVOR"));

        mockMvc.perform(get("/api/v1/cases/100/cleas")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customerPaymentStatusCode").value("PENDIENTE"));

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'upsert_caso_cleas'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldUpsertCaseThirdParty() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", "30711222335", false, 20, true);

        CaseThirdPartyUpsertRequest thirdPartyRequest = new CaseThirdPartyUpsertRequest(2L, "REC-98765", "EN_REVISION", false, "TALLER", new BigDecimal("1500.00"), new BigDecimal("800.00"), new BigDecimal("2300.00"), new BigDecimal("2100.00"), new BigDecimal("3800.00"), new BigDecimal("3200.00"));
        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(thirdPartyRequest)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.thirdPartyCompanyId").value(2))
                .andExpect(jsonPath("$.claimReference").value("REC-98765"));

        mockMvc.perform(get("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.partsProvisionModeCode").value("TALLER"));

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'upsert_caso_terceros'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldPersistAndReloadThirdPartyWorkshopContactsVehicleAndDriver() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, activo) VALUES (?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, email_principal, telefono_principal, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", 11L, "00000000-0000-0000-0000-000000001011", "fisica", "Ana", "Tramitadora", "Ana Tramitadora", "ana@sancor.test", "111", true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, email_principal, telefono_principal, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", 12L, "00000000-0000-0000-0000-000000001012", "fisica", "Ines", "Inspectora", "Ines Inspectora", "ines@sancor.test", "222", true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, activo) VALUES (?, ?, ?, ?, ?, ?, ?)", 13L, "00000000-0000-0000-0000-000000001013", "fisica", "Dario", "Conductor", "Dario Conductor", true);
        jdbcTemplate.update("INSERT INTO companias_contactos (compania_id, persona_id, rol_contacto_codigo) VALUES (?, ?, ?)", 2L, 11L, "TRAMITADOR");
        jdbcTemplate.update("INSERT INTO companias_contactos (compania_id, persona_id, rol_contacto_codigo) VALUES (?, ?, ?)", 2L, 12L, "INSPECTOR");

        mockMvc.perform(put("/api/v1/cases/100/insurance").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"insuranceCompanyId\":2,\"claimNumber\":\"SIN-456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.insuranceCompanyId").value(2))
                .andExpect(jsonPath("$.claimNumber").value("SIN-456"));

        String payload = "{\"thirdPartyCompanyId\":2,\"claimReference\":\"REC-456\",\"thirdPartyVehicleId\":10,\"driverPersonId\":13,\"processorPersonId\":11,\"inspectorPersonId\":12}";
        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON).content(payload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processor.personId").value(11))
                .andExpect(jsonPath("$.processor.name").value("Ana Tramitadora"))
                .andExpect(jsonPath("$.inspector.personId").value(12))
                .andExpect(jsonPath("$.thirdPartyVehicleId").value(10))
                .andExpect(jsonPath("$.driverPersonId").value(13));

        jdbcTemplate.update("UPDATE personas SET nombre_mostrar = ?, email_principal = ? WHERE id = ?", "Ana Editada", "editada@sancor.test", 11L);
        mockMvc.perform(get("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimReference").value("REC-456"))
                .andExpect(jsonPath("$.processor.name").value("Ana Tramitadora"))
                .andExpect(jsonPath("$.processor.email").value("ana@sancor.test"));

        mockMvc.perform(get("/api/v1/cases/100/insurance").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.insuranceCompanyId").value(2))
                .andExpect(jsonPath("$.claimNumber").value("SIN-456"));
    }

    @Test
    void shouldCreateWorkshopContactAndRejectInvalidExistingContactRole() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, activo) VALUES (?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, activo) VALUES (?, ?, ?, ?, ?, ?, ?)", 11L, "00000000-0000-0000-0000-000000001011", "fisica", "Ana", "SoloInspectora", "Ana SoloInspectora", true);
        jdbcTemplate.update("INSERT INTO companias_contactos (compania_id, persona_id, rol_contacto_codigo) VALUES (?, ?, ?)", 2L, 11L, "INSPECTOR");

        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"thirdPartyCompanyId\":2,\"processorPersonId\":11}"))
                .andExpect(status().isConflict());

        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                .content("{\"thirdPartyCompanyId\":2,\"newProcessor\":{\"name\":\"Nora\",\"lastName\":\"Nueva\",\"email\":\"nora@sancor.test\",\"phone\":\"333\"}}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processor.name").value("Nora Nueva"));

        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                .content("{\"thirdPartyCompanyId\":2,\"newProcessor\":{\"name\":\"Nora\",\"lastName\":\"Nueva\",\"email\":\"nora@sancor.test\",\"phone\":\"333\"}}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processor.name").value("Nora Nueva"));
        Integer contactCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM companias_contactos WHERE compania_id = ? AND rol_contacto_codigo = ?", Integer.class, 2L, "TRAMITADOR");
        assertThat(contactCount).isEqualTo(1);
    }

    @Test
    void shouldRejectThirdPartyWorkshopDataForNonWorkshopCase() throws Exception {
        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"claimReference\":\"REC-456\"}"))
                .andExpect(status().isConflict());
        mockMvc.perform(get("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3"))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldDeriveFinalAmountForWorkshopWhenThirdPartyPartsProvidedByWorkshop() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", "30711222335", false, 20, true);
        createBudgetWithReplacementPart(100L);
        setThirdPartyAgreementAndPartPrices(new BigDecimal("3800.00"), new BigDecimal("2100.00"));

        // El valor enviado para finalAmountForWorkshop (9999) se ignora: el backend lo recalcula.
        CaseThirdPartyUpsertRequest request = new CaseThirdPartyUpsertRequest(2L, "REC-111", "ACEPTADA", true, "TALLER",
                new BigDecimal("1500.00"), new BigDecimal("800.00"), new BigDecimal("2100.00"),
                new BigDecimal("2100.00"), new BigDecimal("3800.00"), new BigDecimal("9999.00"));
        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(request)))
                .andExpect(status().isOk())
                // A facturar Cia. (3800) - Total final repuestos (2100) = 1700
                .andExpect(jsonPath("$.minimumPartsAmount").value(2100.00))
                .andExpect(jsonPath("$.finalAmountForWorkshop").value(1700.00))
                .andExpect(jsonPath("$.finalPartsTotal").value(2100.00));
    }

    @Test
    void shouldKeepCompanyAmountWhenClientProvidesThirdPartyParts() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", "30711222335", false, 20, true);
        setThirdPartyAgreement(new BigDecimal("3800.00"));

        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(2L, "REC-CLIENTE", "ACEPTADA", true, "CLIENTE", new BigDecimal("1"), new BigDecimal("2"), new BigDecimal("3"), new BigDecimal("4"), new BigDecimal("5"), new BigDecimal("9999")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.partsProvisionModeCode").value("CLIENTE"))
                .andExpect(jsonPath("$.finalPartsTotal").doesNotExist())
                .andExpect(jsonPath("$.finalAmountForWorkshop").value(3800.00));
    }

    @Test
    void shouldPersistThirdPartyWorkshopOpinionAndProjectRejectedProcedure() throws Exception {
        setCaseType("RECLAMO_TERCEROS");

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-10\",\"opinionCode\":\"RECHAZADO\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.opinionCode").value("RECHAZADO"));

        assertThat(jdbcTemplate.queryForObject("SELECT dictamen_codigo FROM caso_tramitacion_seguro WHERE caso_id = 100", String.class)).isEqualTo("RECHAZADO");
        mockMvc.perform(get("/api/v1/cases/100").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visibleTramiteState.code").value("RECHAZADO"));
    }

    @Test
    void shouldSynchronizeThirdPartyAmountsOnlyForWorkshopClaims() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", "30711222335", false, 20, true);
        createBudgetWithReplacementPart(100L);
        setThirdPartyAgreementAndPartPrices(new BigDecimal("3800.00"), new BigDecimal("2100.00"));

        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(2L, "REC-TALLER", "ACEPTADA", true, "TALLER", new BigDecimal("1"), new BigDecimal("2"), new BigDecimal("3"), new BigDecimal("4"), new BigDecimal("5"), new BigDecimal("6")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amountToBillCompany").value(3800.00))
                .andExpect(jsonPath("$.finalPartsTotal").value(2100.00))
                .andExpect(jsonPath("$.finalAmountForWorkshop").value(1700.00));
    }

    @Test
    void shouldPersistAndReloadUpdatedThirdPartyMinimumsAfterBudgetChanges() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", "30711222335", false, 20, true);
        createBudgetWithReplacementPart(100L);

        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(2L, "REC-MINIMOS", null, false, "TALLER", null, null, null, null, null, null))))
                .andExpect(status().isOk());

        Long partId = jdbcTemplate.queryForObject("SELECT id FROM repuestos_caso WHERE caso_id = 100", Long.class);
        jdbcTemplate.update("INSERT INTO cotizaciones_repuesto (repuesto_id, proveedor, importe, facturacion_codigo, medio_pago_codigo) VALUES (?, ?, ?, ?, ?)", partId, "Proveedor mínimo", new BigDecimal("1234.56"), "A", "CONTADO");

        mockMvc.perform(put("/api/v1/cases/100/budget")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"budgetDate\":\"2026-01-02\",\"reportStatusCode\":\"BORRADOR\",\"laborWithoutVat\":71234.56,\"vatRate\":21,\"partsTotal\":1234.56,\"estimatedDays\":2,\"items\":[{\"visualOrder\":1,\"affectedPiece\":\"Puerta\",\"taskCode\":\"CHAPA\",\"damageLevelCode\":\"LEVE\",\"partDecisionCode\":\"REEMPLAZAR\",\"actionCode\":\"REEMPLAZAR\",\"requiresReplacement\":true,\"partValue\":1234.56,\"estimatedHours\":2,\"laborAmount\":71234.56,\"active\":true}]}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/third-party").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.minimumLaborAmount").value(71234.56))
                .andExpect(jsonPath("$.minimumPartsAmount").value(1234.56));

        assertThat(jdbcTemplate.queryForObject("SELECT monto_minimo_labor FROM caso_terceros WHERE caso_id = 100", BigDecimal.class)).isEqualByComparingTo("71234.56");
        assertThat(jdbcTemplate.queryForObject("SELECT monto_minimo_repuestos FROM caso_terceros WHERE caso_id = 100", BigDecimal.class)).isEqualByComparingTo("1234.56");
    }

    @Test
    void shouldNotSynchronizeThirdPartyAmountsForCleas() throws Exception {
        setCaseType("CLEAS");
        insertThirdPartyWithStoredAmounts();

        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(null, "CLEAS-REF", "ACEPTADA", true, "COMPANIA", new BigDecimal("1"), new BigDecimal("2"), new BigDecimal("3"), new BigDecimal("4"), new BigDecimal("5"), new BigDecimal("6")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.minimumLaborAmount").value(111.00))
                .andExpect(jsonPath("$.minimumPartsAmount").value(222.00))
                .andExpect(jsonPath("$.bestQuotationSubtotal").value(333.00))
                .andExpect(jsonPath("$.finalPartsTotal").value(444.00))
                .andExpect(jsonPath("$.amountToBillCompany").value(555.00))
                .andExpect(jsonPath("$.finalAmountForWorkshop").value(666.00));
    }

    @Test
    void shouldNotSynchronizeThirdPartyAmountsForLawyerClaims() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");
        insertThirdPartyWithStoredAmounts();

        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(null, "ABOGADO-REF", "ACEPTADA", true, "COMPANIA", new BigDecimal("1"), new BigDecimal("2"), new BigDecimal("3"), new BigDecimal("4"), new BigDecimal("5"), new BigDecimal("6")))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.minimumLaborAmount").value(111.00))
                .andExpect(jsonPath("$.minimumPartsAmount").value(222.00))
                .andExpect(jsonPath("$.bestQuotationSubtotal").value(333.00))
                .andExpect(jsonPath("$.finalPartsTotal").value(444.00))
                .andExpect(jsonPath("$.amountToBillCompany").value(555.00))
                .andExpect(jsonPath("$.finalAmountForWorkshop").value(666.00));
    }

    @Test
    void shouldRejectSharedProvisionModesForWorkshopThirdPartyClaims() throws Exception {
        setCaseType("RECLAMO_TERCEROS");

        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(null, "TALLER-REF", "PENDIENTE", false, "TERCERO", null, null, null, null, null, null))))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldKeepSharedProvisionModesCompatibleForCleasAndLawyerClaims() throws Exception {
        setCaseType("CLEAS");
        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(null, "CLEAS-REF", "PENDIENTE", false, "TERCERO", null, null, null, null, null, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.partsProvisionModeCode").value("TERCERO"));

        jdbcTemplate.update("DELETE FROM caso_terceros WHERE caso_id = ?", 100L);
        setCaseType("RECLAMO_TERCEROS_ABOGADO");
        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseThirdPartyUpsertRequest(null, "ABOGADO-REF", "PENDIENTE", false, "NO_APLICA", null, null, null, null, null, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.partsProvisionModeCode").value("NO_APLICA"));
    }

    @Test
    void shouldNormalizePartsFieldsWhenThirdPartyPartsAreNotProvidedByWorkshop() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", "30711222335", false, 20, true);
        setThirdPartyAgreement(new BigDecimal("3800.00"));

        // Provee la Cia.: el total final repuestos no aplica y Final a favor Taller = A facturar Cia.
        CaseThirdPartyUpsertRequest request = new CaseThirdPartyUpsertRequest(2L, "REC-222", "ACEPTADA", true, "COMPANIA",
                new BigDecimal("1500.00"), new BigDecimal("800.00"), new BigDecimal("2100.00"),
                new BigDecimal("2100.00"), new BigDecimal("3800.00"), new BigDecimal("9999.00"));
        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.finalPartsTotal").doesNotExist())
                .andExpect(jsonPath("$.finalAmountForWorkshop").value(3800.00));
    }

    @Test
    void shouldKeepAgreedAmountAsFinalWhenWorkshopProvidesPartsWithoutReplacementItems() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000004002", "SANCOR", "Sancor", "30711222335", false, 20, true);

        // Provee Taller pero el presupuesto no tiene repuestos a reemplazar:
        // Final a favor Taller = A facturar Cia. y el total final de repuestos es cero.
        setThirdPartyAgreement(new BigDecimal("3800.00"));
        CaseThirdPartyUpsertRequest request = new CaseThirdPartyUpsertRequest(2L, "REC-333", "ACEPTADA", true, "TALLER",
                new BigDecimal("1500.00"), new BigDecimal("800.00"), new BigDecimal("2100.00"),
                new BigDecimal("2100.00"), new BigDecimal("3800.00"), new BigDecimal("9999.00"));
        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.finalPartsTotal").value(0.00))
                .andExpect(jsonPath("$.finalAmountForWorkshop").value(3800.00));
    }

    private void createBudgetWithReplacementPart(Long caseId) throws Exception {
        mockMvc.perform(put("/api/v1/cases/{caseId}/budget", caseId)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"budgetDate\":\"2026-01-01\",\"reportStatusCode\":\"BORRADOR\",\"laborWithoutVat\":50000,\"vatRate\":21,\"partsTotal\":2100,\"estimatedDays\":2,\"items\":[{\"visualOrder\":1,\"affectedPiece\":\"Puerta\",\"taskCode\":\"CHAPA\",\"damageLevelCode\":\"LEVE\",\"partDecisionCode\":\"REEMPLAZAR\",\"actionCode\":\"REEMPLAZAR\",\"requiresReplacement\":true,\"partValue\":2100,\"estimatedHours\":2,\"laborAmount\":50000,\"active\":true}]}"))
                .andExpect(status().isOk());
    }

    private void setThirdPartyAgreement(BigDecimal agreedAmount) throws Exception {
        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-01\",\"agreedAmount\":" + agreedAmount + "}"))
                .andExpect(status().isOk());
    }

    private void setThirdPartyAgreementAndPartPrices(BigDecimal agreedAmount, BigDecimal finalPartPrice) throws Exception {
        setThirdPartyAgreement(agreedAmount);
        Long budgetItemId = jdbcTemplate.queryForObject("SELECT id FROM presupuesto_items WHERE presupuesto_id = (SELECT id FROM presupuestos WHERE caso_id = ?)", Long.class, 100L);
        Long partId = jdbcTemplate.query("SELECT id FROM repuestos_caso WHERE caso_id = ? AND presupuesto_item_id = ?", rs -> rs.next() ? rs.getLong(1) : null, 100L, budgetItemId);
        if (partId == null) {
            partId = 502L;
            jdbcTemplate.update("INSERT INTO repuestos_caso (id, caso_id, presupuesto_item_id, descripcion, autorizado_codigo, estado_codigo, precio_presupuestado, precio_final, usado, devuelto, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BUDGET_ITEM')", partId, 100L, budgetItemId, "Puerta", "AUTORIZADO", "PEDIDO", finalPartPrice, finalPartPrice, false, false);
        } else {
            jdbcTemplate.update("UPDATE repuestos_caso SET autorizado_codigo = 'AUTORIZADO', estado_codigo = 'PEDIDO', precio_presupuestado = ?, precio_final = ? WHERE id = ?", finalPartPrice, finalPartPrice, partId);
        }
        jdbcTemplate.update("INSERT INTO cotizaciones_repuesto (repuesto_id, proveedor, importe, facturacion_codigo, medio_pago_codigo) VALUES (?, ?, ?, ?, ?)",
                partId, "Proveedor prueba", finalPartPrice, "A", "CONTADO");
    }

    private void insertThirdPartyWithStoredAmounts() {
        jdbcTemplate.update("INSERT INTO caso_terceros (caso_id, referencia_reclamo, documentacion_estado_codigo, documentacion_aceptada, modo_provision_repuestos_codigo, monto_minimo_labor, monto_minimo_repuestos, subtotal_mejor_cotizacion, total_final_repuestos, monto_facturar_compania, monto_final_favor_taller) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                100L, "ORIGINAL", "PENDIENTE", false, "TALLER", new BigDecimal("111.00"), new BigDecimal("222.00"), new BigDecimal("333.00"), new BigDecimal("444.00"), new BigDecimal("555.00"), new BigDecimal("666.00"));
    }

    @Test
    void shouldRejectGranizoFranchiseCleasAndThirdPartyWrites() throws Exception {
        jdbcTemplate.update("UPDATE casos SET tipo_tramite_id = ? WHERE id = ?", 3L, 100L);

        mockMvc.perform(put("/api/v1/cases/100/franchise")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isConflict());
        mockMvc.perform(put("/api/v1/cases/100/cleas")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isConflict());
        mockMvc.perform(put("/api/v1/cases/100/third-party")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldReturnAllCatalogsIncludingCleasAndThirdParty() throws Exception {
        mockMvc.perform(get("/api/v1/insurance/catalogs")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cleasScopeCodes.length()").isNumber())
                .andExpect(jsonPath("$.cleasOpinionCodes.length()").isNumber())
                .andExpect(jsonPath("$.paymentStatusCodes.length()").isNumber())
                .andExpect(jsonPath("$.thirdPartyDocumentationStatusCodes.length()").isNumber())
                .andExpect(jsonPath("$.partsProvisionModeCodes.length()").isNumber());
    }

    @Test
    void shouldUpsertCaseLegal() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseLegalUpsertRequest("CON_PODER", "DANIO_MATERIAL", "JUDICIAL", LocalDate.of(2026, 1, 15), "CIUJ-12345", "Juzgado Civil 42", "Autos 1234/2026", "Dr. Gomez", "1144445555", "gomez@estudio.com", true, "CONCILIACION", LocalDate.of(2026, 6, 1), new BigDecimal("150000.00"), "Observaciones iniciales", "Notas de cierre"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processorCode").value("CON_PODER"))
                .andExpect(jsonPath("$.claimantCode").value("DANIO_MATERIAL"))
                .andExpect(jsonPath("$.instanceCode").value("JUDICIAL"))
                .andExpect(jsonPath("$.entryDate").value("2026-01-15"))
                .andExpect(jsonPath("$.cuij").value("CIUJ-12345"))
                .andExpect(jsonPath("$.court").value("Juzgado Civil 42"))
                .andExpect(jsonPath("$.caseNumber").value("Autos 1234/2026"))
                .andExpect(jsonPath("$.repairsVehicle").value(true))
                .andExpect(jsonPath("$.closedByCode").value("CONCILIACION"))
                .andExpect(jsonPath("$.totalProceedsAmount").value(150000.00));

        mockMvc.perform(get("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entryDate").value("2026-01-15"))
                .andExpect(jsonPath("$.cuij").value("CIUJ-12345"))
                .andExpect(jsonPath("$.court").value("Juzgado Civil 42"))
                .andExpect(jsonPath("$.caseNumber").value("Autos 1234/2026"));

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'upsert_caso_legal'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldSaveLegalNotesWithNoProcessorOrClaimant() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");
        mockMvc.perform(put("/api/v1/cases/100/legal").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"observations\":\"Antecedente existente\",\"closingNotes\":\"Nota de cierre previa\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/cases/100/legal").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.observations").value("Antecedente existente"))
                .andExpect(jsonPath("$.closingNotes").value("Nota de cierre previa"));
        mockMvc.perform(patch("/api/v1/cases/100/legal/notes").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"observations\":\"Antecedente existente\\nNueva observación\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/cases/100/legal").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.observations").value("Antecedente existente\nNueva observación"))
                .andExpect(jsonPath("$.closingNotes").value("Nota de cierre previa"))
                .andExpect(jsonPath("$.repairsVehicle").value(true));
    }

    @Test
    void shouldPersistEntryDateForAdministrativeLegalCase() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseLegalUpsertRequest("CON_PODER", "DANIO_MATERIAL", "ADMINISTRATIVA", LocalDate.of(2026, 11, 17), null, null, null, null, null, null, true, null, null, null, null, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entryDate").value("2026-11-17"));

        mockMvc.perform(get("/api/v1/cases/100/legal").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entryDate").value("2026-11-17"));
    }

    @Test
    void shouldCreateAndListLegalNews() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseLegalUpsertRequest("CON_PATROCINIO", "FRANQUICIA", "ADMINISTRATIVA", null, null, null, null, null, null, null, false, null, null, null, null, null))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/cases/100/legal-news")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new LegalNewsCreateRequest(LocalDate.of(2026, 3, 10), "Se presento demanda", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detail").value("Se presento demanda"))
                .andExpect(jsonPath("$.notifyCustomer").value(true));

        mockMvc.perform(get("/api/v1/cases/100/legal-news")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].detail").value("Se presento demanda"));

        Long newsId = jdbcTemplate.queryForObject("SELECT id FROM legal_novedades WHERE caso_legal_id = (SELECT id FROM caso_legal WHERE caso_id = ?)", Long.class, 100L);
        mockMvc.perform(put("/api/v1/cases/100/legal-news/{newsId}", newsId)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"newsDate\":\"2026-03-11\",\"detail\":\"Demanda ratificada\",\"notifyCustomer\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detail").value("Demanda ratificada"))
                .andExpect(jsonPath("$.notifyCustomer").value(false));
        mockMvc.perform(delete("/api/v1/cases/100/legal-news/{newsId}", newsId).header("X-User-Id", "3"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/cases/100/legal-news").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'crear_legal_novedad'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldInitializeLegalCaseWhenFirstLawyerChildRecordIsCreated() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(post("/api/v1/cases/100/legal-news")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new LegalNewsCreateRequest(LocalDate.of(2026, 3, 10), "Primer avance", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detail").value("Primer avance"));

        mockMvc.perform(get("/api/v1/cases/100/legal").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repairsVehicle").value(true));
    }

    @Test
    void shouldInitializeLegalCaseWithRepairsAndForeignKeyForFirstInjuryOrExpense() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(post("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"OTRO\",\"fullName\":\"Primera lesionada\"}"))
                .andExpect(status().isOk());
        Long injuryLegalCaseId = jdbcTemplate.queryForObject("SELECT caso_legal_id FROM caso_legal_lesionados", Long.class);
        assertThat(jdbcTemplate.queryForObject("SELECT repara_vehiculo FROM caso_legal WHERE id = ?", Boolean.class, injuryLegalCaseId)).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT caso_legal_id FROM caso_legal_lesionados", Long.class)).isEqualTo(injuryLegalCaseId);

        jdbcTemplate.update("DELETE FROM caso_legal_lesionados");
        jdbcTemplate.update("DELETE FROM caso_legal WHERE caso_id = ?", 100L);

        mockMvc.perform(post("/api/v1/cases/100/legal-expenses")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Primer gasto\",\"amount\":1000,\"expenseDate\":\"2026-03-10\",\"paidByCode\":\"CLIENTE\"}"))
                .andExpect(status().isOk());
        Long expenseLegalCaseId = jdbcTemplate.queryForObject("SELECT caso_legal_id FROM legal_gastos", Long.class);
        assertThat(jdbcTemplate.queryForObject("SELECT repara_vehiculo FROM caso_legal WHERE id = ?", Boolean.class, expenseLegalCaseId)).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT caso_legal_id FROM legal_gastos", Long.class)).isEqualTo(expenseLegalCaseId);
    }

    @Test
    void shouldAllowThirdPartyWorkshopOperationsForLawyerClaims() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/third-party-workshop")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"claimReference\":\"ABOGADO-456\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimReference").value("ABOGADO-456"));
        mockMvc.perform(get("/api/v1/cases/100/third-party-workshop").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimReference").value("ABOGADO-456"));
    }

    @Test
    void shouldRejectLegalChildCreationOutsideLawyerScopeWithoutCreatingLegalCase() throws Exception {
        setCaseType("RECLAMO_TERCEROS");

        mockMvc.perform(post("/api/v1/cases/100/legal-news").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"newsDate\":\"2026-03-10\",\"detail\":\"No permitido\",\"notifyCustomer\":false}"))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/api/v1/cases/100/legal/lesionados").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"OTRO\",\"fullName\":\"No permitido\"}"))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/api/v1/cases/100/legal-expenses").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"No permitido\",\"amount\":1000,\"expenseDate\":\"2026-03-10\",\"paidByCode\":\"CLIENTE\"}"))
                .andExpect(status().isConflict());

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_legal WHERE caso_id = ?", Integer.class, 100L)).isZero();
    }

    @Test
    void shouldCreateAndListLegalExpenses() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseLegalUpsertRequest("CON_PODER", "DANIO_MATERIAL", "ADMINISTRATIVA", null, null, null, null, null, null, null, false, null, null, null, null, null))))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/cases/100/legal-expenses")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new LegalExpenseCreateRequest("Honorarios abogado", new BigDecimal("50000.00"), LocalDate.of(2026, 2, 20), "CLIENTE", null, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.concept").value("Honorarios abogado"))
                .andExpect(jsonPath("$.amount").value(50000.00))
                .andExpect(jsonPath("$.paidByCode").value("CLIENTE"));

        mockMvc.perform(get("/api/v1/cases/100/legal-expenses")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].concept").value("Honorarios abogado"));

        Integer auditCount = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'crear_legal_gasto'", Integer.class, 100L);
        assertThat(auditCount).isEqualTo(1);
    }

    @Test
    void shouldIgnoreLegacyWorkshopDocumentationValuesAndReportTheWorkflowState() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        // El front puede representar “sin proveedor” como cadena vacía: debe normalizarse,
        // no fallar la validación de catálogo con 409.
        CaseThirdPartyUpsertRequest complete = new CaseThirdPartyUpsertRequest(null, null, "ACEPTADA", true, "", null, null, null, null, null, null);

        mockMvc.perform(put("/api/v1/cases/100/third-party").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsBytes(complete)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.documentationStatusCode").value("PENDIENTE")).andExpect(jsonPath("$.documentationAccepted").value(false));
        mockMvc.perform(put("/api/v1/cases/100/third-party").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsBytes(complete)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.documentationAccepted").value(false));
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_terceros WHERE caso_id = 100", Integer.class)).isEqualTo(1);

        mockMvc.perform(get("/api/v1/cases/100/third-party").header("X-User-Id", "3"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.documentationStatusCode").value("PENDIENTE")).andExpect(jsonPath("$.documentationAccepted").value(false));

        CaseThirdPartyUpsertRequest incomplete = new CaseThirdPartyUpsertRequest(null, null, "PENDIENTE", false, null, null, null, null, null, null, null);
        mockMvc.perform(put("/api/v1/cases/100/third-party").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsBytes(incomplete)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.documentationStatusCode").value("PENDIENTE")).andExpect(jsonPath("$.documentationAccepted").value(false));
    }

    @Test
    void shouldExportOnlyLegalExpensesAsExcel() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");
        mockMvc.perform(put("/api/v1/cases/100/legal").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new CaseLegalUpsertRequest("CON_PODER", "DANIO_MATERIAL", "ADMINISTRATIVA", null, null, null, null, null, null, null, false, null, null, null, null, null))))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/cases/100/legal-expenses").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsBytes(new LegalExpenseCreateRequest("Tasa judicial", new BigDecimal("123.45"), LocalDate.of(2026, 3, 1), "ABOGADO", null, false))))
                .andExpect(status().isOk());

        byte[] file = mockMvc.perform(get("/api/v1/cases/100/legal-expenses/export").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Content-Disposition", org.hamcrest.Matchers.containsString("erogaciones-legales-100.xlsx")))
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(file).startsWith((byte) 'P', (byte) 'K');
    }

    @Test
    void shouldReturnAllCatalogsIncludingLegal() throws Exception {
        mockMvc.perform(get("/api/v1/insurance/catalogs")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.legalProcessorCodes.length()").isNumber())
                .andExpect(jsonPath("$.legalClaimantCodes.length()").isNumber())
                .andExpect(jsonPath("$.legalInstanceCodes.length()").isNumber())
                .andExpect(jsonPath("$.legalClosureReasonCodes.length()").isNumber())
                .andExpect(jsonPath("$.legalExpensePayerCodes.length()").isNumber())
                .andExpect(jsonPath("$.legalInjuredPartyTypeCodes.length()").isNumber());
    }

    @Test
    void shouldCreateAndUpdateInsuranceProcessing() throws Exception {
        jdbcTemplate.update("INSERT INTO companias_seguro (id, public_id, codigo, nombre, cuit, requiere_fotos_reparado, dias_pago_esperados, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 1L, "00000000-0000-0000-0000-000000004001", "RIVA", "Rivadavia", "30711222334", true, 30, true);
        mockMvc.perform(put("/api/v1/cases/{caseId}/insurance", 100L)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"insuranceCompanyId\":1,\"policyNumber\":\"POL-123\",\"certificateNumber\":\"CERT-456\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/v1/cases/{caseId}/insurance-processing", 100L)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-10\",\"inspectionForwardedAt\":\"2026-01-15\",\"modalityCode\":\"PRESENCIAL\",\"opinionCode\":null,\"quotationStatusCode\":null,\"quotationDate\":null,\"agreedAmount\":null,\"partsSupplierText\":\"CIA\",\"finalAmountForWorkshop\":null}"))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/v1/cases/{caseId}/insurance-processing", 100L)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedVersion\":0,\"opinionCode\":\"APROBADO\",\"quotationStatusCode\":\"ACEPTADA\",\"quotationDate\":\"2026-01-20\",\"agreedAmount\":120000,\"partsSupplierText\":\"CIA\",\"finalAmountForWorkshop\":120000}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/{caseId}/insurance-processing", 100L)
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.agreedAmount").value(120000))
                .andExpect(jsonPath("$.quotationStatusCode").value("ACEPTADA"))
                .andExpect(jsonPath("$.amountToBillCompany").value(120000))
                .andExpect(jsonPath("$.paymentStatusCode").value("PENDIENTE"));
    }

    @Test
    void shouldCreateAndUpdateFranchise() throws Exception {
        mockMvc.perform(put("/api/v1/cases/{caseId}/franchise", 100L)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"franchiseStatusCode\":\"PENDIENTE\",\"franchiseAmount\":50000,\"recoveryTypeCode\":\"ABONA_CLIENTE\",\"franchiseOpinionCode\":\"A_FAVOR\",\"exceedsFranchise\":true,\"recoveryAmount\":0}"))
                .andExpect(status().isOk());

        mockMvc.perform(put("/api/v1/cases/{caseId}/franchise", 100L)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"franchiseStatusCode\":\"PENDIENTE\",\"franchiseAmount\":50000,\"recoveryTypeCode\":\"ABONA_CLIENTE\",\"franchiseOpinionCode\":\"A_FAVOR\",\"exceedsFranchise\":true,\"recoveryAmount\":50000}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/{caseId}/franchise", 100L)
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.franchiseStatusCode").value("PENDIENTE"))
                .andExpect(jsonPath("$.recoveryAmount").value(50000));
    }

    @Test
    void shouldCreateFranchiseRecoveryWithPartsDerivedFromTheTodoRiesgoBaseCase() throws Exception {
        createBudgetWithReplacementPart(100L);

        String franchise = mockMvc.perform(put("/api/v1/cases/100/franchise")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"franchiseStatusCode\":\"PENDIENTE\",\"franchiseAmount\":50000,\"recoveryTypeCode\":\"CIA_TERCERO\",\"franchiseOpinionCode\":\"A_FAVOR\",\"exceedsFranchise\":true,\"recoveryAmount\":50000}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.relatedCaseId").isNumber())
                .andReturn().getResponse().getContentAsString();
        Long recoveryCaseId = objectMapper.readTree(franchise).get("relatedCaseId").asLong();

        assertThat(jdbcTemplate.queryForObject("SELECT lleva_repuestos FROM recuperos_franquicia WHERE caso_id = ?", Boolean.class, recoveryCaseId)).isTrue();
    }

    @Test
    void shouldStoreInsuranceProviderSnapshotAndRejectInactiveProviders() throws Exception {
        jdbcTemplate.update("INSERT INTO proveedores (id, public_id, nombre, activo) VALUES (?, ?, ?, ?)", 702L, "00000000-0000-0000-0000-000000007002", "Proveedor Seguro", true);

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-10\",\"providerId\":702,\"partsSupplierText\":\"Ignorado\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.providerId").value(702))
                .andExpect(jsonPath("$.partsSupplierText").value("Proveedor Seguro"));

        jdbcTemplate.update("UPDATE proveedores SET activo = false WHERE id = ?", 702L);
        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":702}"))
                .andExpect(status().isConflict());

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":null,\"partsSupplierText\":\"Proveedor Libre\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.providerId").doesNotExist())
                .andExpect(jsonPath("$.partsSupplierText").value("Proveedor Libre"));
    }

    @Test
    void shouldKeepBelowMinimumAgreementPendingUntilGlobalAdminApprovesIt() throws Exception {
        jdbcTemplate.update("INSERT INTO presupuestos (id, caso_id, organizacion_id, sucursal_id, fecha_presupuesto, informe_estado_codigo, monto_minimo_cierre_mo, version_actual) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 500L, 100L, 1L, 1L, LocalDate.of(2026, 1, 1), "PENDIENTE", new BigDecimal("100.00"), 1);

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-10\",\"agreedAmount\":90}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROCESSING_AMOUNT_BELOW_MINIMUM_CONFIRMATION_REQUIRED"))
                .andExpect(jsonPath("$.data.minimumCloseAmount").value(100))
                .andExpect(jsonPath("$.data.difference").value(10));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-10\",\"agreedAmount\":90,\"belowMinimumReason\":\"La aseguradora no mejora su oferta\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.minimumCloseAmount").value(100))
                .andExpect(jsonPath("$.amountToBillCompany").value(90))
                .andExpect(jsonPath("$.belowMinimumApproval.status").value("PENDIENTE"))
                .andExpect(jsonPath("$.belowMinimumApproval.reason").value("La aseguradora no mejora su oferta"));

        assertThat(jdbcTemplate.queryForObject("SELECT usuario_solicitante_id FROM aprobaciones_acuerdo_bajo_minimo WHERE caso_id = ?", Long.class, 100L)).isEqualTo(3L);
        assertThat(jdbcTemplate.queryForObject("SELECT despues_json FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'patch_tramitacion_seguro'", String.class, 100L))
                .contains("\"agreedAmount\":90.00", "\"minimumCloseAmount\":100.00", "\"status\":\"PENDIENTE\"");
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM notificaciones WHERE caso_id = ? AND tipo_codigo = 'MONTO_BAJO_MINIMO' AND usuario_id = 1", Integer.class, 100L)).isEqualTo(1);

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"agreementDate\":\"2026-01-11\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROCESSING_AMOUNT_BELOW_MINIMUM_APPROVAL_PENDING"));

        mockMvc.perform(post("/api/v1/cases/100/insurance-processing/below-minimum-approval").header("X-User-Id", "3"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/cases/100/insurance-processing/below-minimum-approval").header("X-User-Id", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.belowMinimumApproval.status").value("APROBADO"))
                .andExpect(jsonPath("$.belowMinimumApproval.approvedByAdminId").value(1));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"agreementDate\":\"2026-01-11\"}"))
                .andExpect(status().isOk());

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'aprobar_acuerdo_bajo_minimo'", Integer.class, 100L)).isEqualTo(1);
    }

    @Test
    void shouldPersistInspectionRejectPrematureFieldsAndDetectVersionConflicts() throws Exception {
        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"inspectionDate\":\"2026-02-10\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROCESSING_PRESENTATION_DATE_REQUIRED"));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"partsAuthorizationCode\":\"TOTAL\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROCESSING_PRESENTATION_DATE_REQUIRED"));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-02-01\",\"inspectionDate\":\"2026-02-10\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inspectionDate").value("2026-02-10"))
                .andExpect(jsonPath("$.version").value(0));

        mockMvc.perform(get("/api/v1/cases/100/insurance-processing").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inspectionDate").value("2026-02-10"));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedVersion\":99,\"partsSupplierText\":\"Proveedor\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROCESSING_VERSION_CONFLICT"))
                .andExpect(jsonPath("$.data.expectedVersion").value(99))
                .andExpect(jsonPath("$.data.actualVersion").value(0));
    }

    @Test
    void shouldSaveLawyerThirdPartyDataBeforePresentationAndTransitionWhenPresentedLater() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"incidentDate\":\"2026-02-10\",\"incidentTime\":null,\"location\":\"Mitre 400\",\"dynamics\":\"Alcance\",\"observations\":\"Sin heridos\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedVersion\":0,\"presentedAt\":null,\"opinionCode\":\"APROBADO\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.presentedAt").doesNotExist())
                .andExpect(jsonPath("$.opinionCode").value("APROBADO"));

        mockMvc.perform(get("/api/v1/cases/100/incident").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.incidentDate").value("2026-02-10"))
                .andExpect(jsonPath("$.location").value("Mitre 400"));
        mockMvc.perform(get("/api/v1/cases/100").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visibleTramiteState.code").value("SIN_PRESENTAR"));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedVersion\":0,\"agreedAmount\":100}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROCESSING_PRESENTATION_DATE_REQUIRED"));

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedVersion\":0,\"presentedAt\":\"2026-02-15\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.presentedAt").value("2026-02-15"));

        mockMvc.perform(get("/api/v1/cases/100/insurance-processing").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.presentedAt").value("2026-02-15"));
        mockMvc.perform(get("/api/v1/cases/100").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visibleTramiteState.code").value("PRESENTADO"));
    }

    @Test
    void shouldRecalculateAmountToBillFromCurrentFranchise() throws Exception {
        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-02-01\",\"agreedAmount\":50}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amountToBillCompany").value(50));

        mockMvc.perform(put("/api/v1/cases/100/franchise")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"franchiseStatusCode\":\"PENDIENTE\",\"franchiseAmount\":80,\"recoveryTypeCode\":\"ABONA_CLIENTE\",\"franchiseOpinionCode\":\"A_FAVOR\",\"exceedsFranchise\":true,\"recoveryAmount\":0}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/insurance-processing").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amountToBillCompany").value(0));

        mockMvc.perform(put("/api/v1/cases/100/franchise")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"franchiseStatusCode\":\"PENDIENTE\",\"franchiseAmount\":80,\"recoveryTypeCode\":\"PROPIA_CIA\",\"franchiseOpinionCode\":\"A_FAVOR\",\"exceedsFranchise\":true,\"recoveryAmount\":0}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100/insurance-processing").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amountToBillCompany").value(50));
    }

    @Test
    void shouldClearPartsAuthorizationWhenBudgetNoLongerRequiresPartsEvenIfHistoricalPartRemains() throws Exception {
        jdbcTemplate.update("INSERT INTO presupuestos (id, caso_id, organizacion_id, sucursal_id, fecha_presupuesto, informe_estado_codigo, version_actual) VALUES (?, ?, ?, ?, ?, ?, ?)", 500L, 100L, 1L, 1L, LocalDate.of(2026, 1, 1), "PENDIENTE", 1);
        jdbcTemplate.update("INSERT INTO presupuesto_items (id, presupuesto_id, orden_visual, pieza_afectada, decision_repuesto_codigo, accion_codigo, requiere_reemplazo, valor_repuesto, importe_mano_obra, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 501L, 500L, 1, "Paragolpes", "DEBE_REEMPLAZARSE", "REEMPLAZAR", false, BigDecimal.ZERO, BigDecimal.ZERO, true);
        jdbcTemplate.update("INSERT INTO repuestos_caso (id, caso_id, presupuesto_item_id, descripcion, autorizado_codigo, estado_codigo, usado, devuelto, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'BUDGET_ITEM')", 502L, 100L, 501L, "Paragolpes", "AUTORIZADO", "PEDIDO", false, false);

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-02-01\",\"partsAuthorizationCode\":\"PARCIAL\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.includesParts").value(true))
                .andExpect(jsonPath("$.partsAuthorizationCode").value("PARCIAL"));

        mockMvc.perform(get("/api/v1/cases/100/insurance-processing").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.includesParts").value(true))
                .andExpect(jsonPath("$.partsAuthorizationCode").value("PARCIAL"));

        assertThat(jdbcTemplate.queryForObject("SELECT autorizado_codigo FROM repuestos_caso WHERE id = ?", String.class, 502L)).isEqualTo("AUTORIZADO");
        assertThat(jdbcTemplate.queryForObject("SELECT antes_json FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'patch_tramitacion_seguro'", String.class, 100L)).contains("\"partsAuthorizationCode\":null");
        assertThat(jdbcTemplate.queryForObject("SELECT despues_json FROM auditoria_eventos WHERE caso_id = ? AND accion_codigo = 'patch_tramitacion_seguro'", String.class, 100L)).contains("\"partsAuthorizationCode\":\"PARCIAL\"");

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"partsAuthorizationCode\":\"PENDIENTE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.partsAuthorizationCode").doesNotExist());

        jdbcTemplate.update("UPDATE presupuesto_items SET requiere_reemplazo = false, accion_codigo = 'REPARAR', decision_repuesto_codigo = 'REPARAR' WHERE presupuesto_id = ?", 500L);
        mockMvc.perform(get("/api/v1/cases/100/insurance-processing").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.includesParts").value(false))
                .andExpect(jsonPath("$.partsAuthorizationCode").doesNotExist());
    }

    @Test
    void shouldCreateAndListLegalLesionados() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL_LESIONES\",\"instanceCode\":\"ADMINISTRATIVA\",\"repairsVehicle\":true}"))
                .andExpect(status().isOk());

        // Lesionado = el cliente: se vincula por persona
        mockMvc.perform(post("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"CLIENTE\",\"personId\":10,\"lastName\":\"Snapshot\",\"firstName\":\"Cliente\",\"documentNumber\":\"30111222\",\"birthDate\":\"1996-02-29\",\"address\":\"Calle 123\",\"civilStatusCode\":\"SOLTERO\",\"phone\":\"341-555\",\"email\":\"cliente@example.com\",\"profession\":\"Docente\",\"provesIncome\":true,\"notes\":\"Constancia adjunta\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lesionadoEsCode").value("CLIENTE"))
                .andExpect(jsonPath("$.personId").value(10))
                .andExpect(jsonPath("$.lastName").value("Snapshot"))
                .andExpect(jsonPath("$.birthDate").value("1996-02-29"))
                .andExpect(jsonPath("$.provesIncome").value(true));

        assertThat(jdbcTemplate.queryForObject("SELECT apellido FROM caso_legal_lesionados WHERE persona_id = 10", String.class)).isEqualTo("Snapshot");
        assertThat(jdbcTemplate.queryForObject("SELECT apellido FROM personas WHERE id = 10", String.class)).isNotEqualTo("Snapshot");

        // Lesionado "otro": datos manuales
        mockMvc.perform(post("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"OTRO\",\"fullName\":\"Juan Perez\",\"documentNumber\":\"30111222\",\"provesIncome\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Juan Perez"));

        mockMvc.perform(get("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        // Sin persona ni datos manuales → conflicto
        mockMvc.perform(post("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"OTRO\"}"))
                .andExpect(status().isConflict());

        // Una persona existente pero con un rol incoherente no puede ser titular lesionado.
        mockMvc.perform(post("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"TITULAR_REGISTRAL\",\"personId\":10}"))
                .andExpect(status().isConflict());

        // Código de catálogo inválido → conflicto
        mockMvc.perform(post("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"INVALIDO\",\"fullName\":\"X\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldUpdateAndDeleteLegalLesionado() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL_LESIONES\",\"instanceCode\":\"ADMINISTRATIVA\",\"repairsVehicle\":true}"))
                .andExpect(status().isOk());

        String createResponse = mockMvc.perform(post("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"OTRO\",\"fullName\":\"Juan Perez\",\"documentNumber\":\"30111222\",\"provesIncome\":false}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        Long lesionadoId = objectMapper.readTree(createResponse).get("id").asLong();

        // Edicion: cambia nombre, documento y acredita ingresos
        mockMvc.perform(put("/api/v1/cases/100/legal/lesionados/{lesionadoId}", lesionadoId)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"OTRO\",\"fullName\":\"Juan Perez Gimenez\",\"documentNumber\":\"35555666\",\"provesIncome\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fullName").value("Juan Perez Gimenez"))
                .andExpect(jsonPath("$.documentNumber").value("35555666"))
                .andExpect(jsonPath("$.provesIncome").value(true));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = 100 AND accion_codigo = 'actualizar_legal_lesionado'", Integer.class)).isEqualTo(1);

        // El lesionado de otro caso no se toca
        mockMvc.perform(put("/api/v1/cases/100/legal/lesionados/{lesionadoId}", lesionadoId + 1)
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"lesionadoEsCode\":\"OTRO\",\"fullName\":\"X\"}"))
                .andExpect(status().isNotFound());

        // Baja
        mockMvc.perform(delete("/api/v1/cases/100/legal/lesionados/{lesionadoId}", lesionadoId)
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk());

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_legal_lesionados WHERE id = ?", Integer.class, lesionadoId)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM auditoria_eventos WHERE caso_id = 100 AND accion_codigo = 'eliminar_legal_lesionado'", Integer.class)).isEqualTo(1);

        mockMvc.perform(get("/api/v1/cases/100/legal/lesionados")
                        .header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void shouldIgnoreLegacySumaTallerForLegalExpenses() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL\",\"instanceCode\":\"ADMINISTRATIVA\",\"entryDate\":\"2026-01-15\",\"repairsVehicle\":true}"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/cases/100/legal-expenses")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Honorarios\",\"amount\":50000,\"expenseDate\":\"2026-02-20\",\"paidByCode\":\"ABOGADO\",\"sumsToWorkshop\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sumsToWorkshop").value(false));

        mockMvc.perform(post("/api/v1/cases/100/legal-expenses")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Certificados\",\"amount\":8000,\"expenseDate\":\"2026-02-21\",\"paidByCode\":\"CLIENTE\",\"sumsToWorkshop\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sumsToWorkshop").value(false));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM legal_gastos WHERE caso_legal_id = (SELECT id FROM caso_legal WHERE caso_id = 100) AND suma_taller = 1", Integer.class)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM legal_gastos WHERE caso_legal_id = (SELECT id FROM caso_legal WHERE caso_id = 100) AND suma_taller = 0", Integer.class)).isEqualTo(2);
    }

    @Test
    void shouldRequireInsuranceCreatePermissionToUpdateProcessingPartsAuthorization() throws Exception {
        jdbcTemplate.update("INSERT INTO usuarios (id, public_id, username, email, password_hash, nombre, apellido, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 4L, "00000000-0000-0000-0000-000000000400", "sin-permiso", "sin-permiso@tallerzapata.local", "hash", "Sin", "Permiso", true);

        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "4")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"partsAuthorizationCode\":\"TOTAL\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void shouldNotifyEveryGlobalAdminWhenBelowMinimumApprovalIsRequested() throws Exception {
        // Admin global extra (rol 1 = ROLE_ADMIN). El admin base (usuario 1) ya existe.
        jdbcTemplate.update("INSERT INTO usuarios (id, public_id, username, email, password_hash, nombre, apellido, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 2L, "00000000-0000-0000-0000-000000000200", "admin-test", "admin-test@tallerzapata.local", "hash", "Ana", "Admin", true);
        // Sin id explicito: otros tests siembran usuario_roles con ids fijos para el usuario base
        jdbcTemplate.update("INSERT INTO usuario_roles (usuario_id, rol_id, organizacion_id, sucursal_id, activo) VALUES (?, ?, ?, ?, ?)", 2L, 1L, null, null, true);
        // Presupuesto con minimo de cierre fijado en 1000
        jdbcTemplate.update("INSERT INTO presupuestos (id, caso_id, organizacion_id, sucursal_id, fecha_presupuesto, informe_estado_codigo, monto_minimo_cierre_mo, version_actual) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 500L, 100L, 1L, 1L, LocalDate.of(2026, 1, 1), "BORRADOR", new BigDecimal("1000"), 1);

        // Sin motivo, el monto por debajo del minimo se rechaza y no notifica.
        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-02\",\"agreedAmount\":800}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROCESSING_AMOUNT_BELOW_MINIMUM_CONFIRMATION_REQUIRED"));

        Integer notificationsBefore = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM notificaciones WHERE caso_id = 100 AND tipo_codigo = 'MONTO_BAJO_MINIMO'", Integer.class);
        assertThat(notificationsBefore).isEqualTo(0);

        // La solicitud pendiente queda registrada y todos los admins globales reciben el aviso.
        mockMvc.perform(patch("/api/v1/cases/100/insurance-processing")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"presentedAt\":\"2026-01-02\",\"agreedAmount\":800,\"belowMinimumReason\":\"Oferta final de la compania\"}"))
                .andExpect(status().isOk());

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM notificaciones WHERE caso_id = 100 AND tipo_codigo = 'MONTO_BAJO_MINIMO' AND usuario_id = 2", Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM notificaciones WHERE caso_id = 100 AND tipo_codigo = 'MONTO_BAJO_MINIMO' AND usuario_id = 1", Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("SELECT titulo FROM notificaciones WHERE caso_id = 100 AND tipo_codigo = 'MONTO_BAJO_MINIMO' AND usuario_id = 2", String.class)).isEqualTo("Monto acordado por debajo del minimo");
    }

    @Test
    void shouldSuppressRepairWhenLawyerMarksRepairsVehicleNoForThirdParty() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(get("/api/v1/cases/100").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visibleRepairState.code").value("SIN_TURNO"));

        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL\",\"instanceCode\":\"ADMINISTRATIVA\",\"entryDate\":\"2026-01-15\",\"repairsVehicle\":false}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visibleRepairState.code").value("NO_DEBE_REPARARSE"));

        assertThat(jdbcTemplate.queryForObject("SELECT no_repara FROM caso_tramitacion_seguro WHERE caso_id = 100", Boolean.class)).isTrue();

        // A partial save must preserve the explicit "No repara" decision rather
        // than silently persisting false while leaving repair workflow unsynchronised.
        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL\",\"instanceCode\":\"ADMINISTRATIVA\",\"entryDate\":\"2026-01-15\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repairsVehicle").value(false));

        assertThat(jdbcTemplate.queryForObject("SELECT no_repara FROM caso_tramitacion_seguro WHERE caso_id = 100", Boolean.class)).isTrue();

        // Volver a "repara" revierte el estado al flujo automatico
        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL\",\"instanceCode\":\"ADMINISTRATIVA\",\"entryDate\":\"2026-01-15\",\"repairsVehicle\":true}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/cases/100").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.visibleRepairState.code").value("SIN_TURNO"));

        assertThat(jdbcTemplate.queryForObject("SELECT no_repara FROM caso_tramitacion_seguro WHERE caso_id = 100", Boolean.class)).isFalse();
    }

    @Test
    void shouldPersistLawyerThirdPartyIncidentSeparatelyFromGenericIncident() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");

        mockMvc.perform(put("/api/v1/cases/100/incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"location\":\"Mitre 400\",\"incidentTime\":\"09:30\",\"dynamics\":\"Alcance\",\"observations\":\"Sin heridos\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"thirdPartyPlate\":\"AB123CD\",\"thirdPartyMake\":\"Ford\",\"thirdPartyModel\":\"Focus\",\"driverName\":\"Ana Conductora\",\"driverDni\":\"30111222\",\"driverAddress\":\"Calle 1\",\"driverIsOwner\":false,\"ownerName\":\"Beto Titular\",\"ownerDni\":\"32111222\",\"ownerAddress\":\"Calle 2\",\"ownershipPercentage\":50}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.thirdPartyPlate").value("AB123CD"))
                .andExpect(jsonPath("$.driverIsOwner").value(false));

        mockMvc.perform(get("/api/v1/cases/100/lawyer-third-party-incident").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ownerName").value("Beto Titular"))
                .andExpect(jsonPath("$.ownershipPercentage").value(50));
        mockMvc.perform(get("/api/v1/cases/100/incident").header("X-User-Id", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.location").value("Mitre 400"))
                .andExpect(jsonPath("$.incidentTime").value("09:30"))
                .andExpect(jsonPath("$.dynamics").value("Alcance"))
                .andExpect(jsonPath("$.observations").value("Sin heridos"));
    }

    @Test
    void shouldRejectLawyerThirdPartyIncidentForWorkshopClaim() throws Exception {
        setCaseType("RECLAMO_TERCEROS");
        mockMvc.perform(put("/api/v1/cases/100/lawyer-third-party-incident")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"thirdPartyPlate\":\"AB123CD\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void shouldRejectLegalSavesForOtherCaseTypes() throws Exception {
        // El caso 100 es TODO_RIESGO (fixture), por lo que el guard legal debe rechazarlo.
        mockMvc.perform(put("/api/v1/cases/100/legal")
                        .header("X-User-Id", "3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL\",\"instanceCode\":\"JUDICIAL\",\"entryDate\":\"2026-01-15\",\"repairsVehicle\":false}"))
                .andExpect(status().isConflict());

        Integer processingRows = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM caso_tramitacion_seguro WHERE caso_id = 100", Integer.class);
        assertThat(processingRows).isEqualTo(0);
    }

    @Test
    void shouldManageLawyerClosureExpensesAndRecoverablesWithoutDuplicatingFinance() throws Exception {
        setCaseType("RECLAMO_TERCEROS_ABOGADO");
        mockMvc.perform(put("/api/v1/cases/100/legal").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL\",\"instanceCode\":\"ADMINISTRATIVA\",\"repairsVehicle\":true,\"closedByCode\":\"PENDIENTE\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/v1/cases/100/legal").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"processorCode\":\"CON_PODER\",\"claimantCode\":\"DANIO_MATERIAL\",\"instanceCode\":\"ADMINISTRATIVA\",\"repairsVehicle\":true,\"closedByCode\":\"CONCILIACION\"}"))
                .andExpect(status().isConflict());
        mockMvc.perform(post("/api/v1/cases/100/legal-expenses").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Tasa\",\"amount\":100,\"expenseDate\":\"2026-02-20\",\"paidByCode\":\"CLIENTE\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.active").value(true));
        Long expenseId = jdbcTemplate.queryForObject("SELECT id FROM legal_gastos WHERE concepto = 'Tasa'", Long.class);
        mockMvc.perform(put("/api/v1/cases/100/legal-expenses/" + expenseId).header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Tasa judicial\",\"amount\":200,\"expenseDate\":\"2026-02-21\",\"paidByCode\":\"ABOGADO\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.amount").value(200));
        mockMvc.perform(delete("/api/v1/cases/100/legal-expenses/" + expenseId).header("X-User-Id", "3")).andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/cases/100/legal-expenses").header("X-User-Id", "3")).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(post("/api/v1/cases/100/legal-recoverables").header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Daño material\",\"amount\":500,\"expectedPaymentDate\":\"2026-03-01\",\"sumsToWorkshop\":true}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.collectionStatusCode").value("PENDIENTE"));
        Long itemId = jdbcTemplate.queryForObject("SELECT id FROM legal_rubros_recuperables WHERE concepto = 'Daño material'", Long.class);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM movimientos_financieros WHERE origen_flujo_codigo = 'LEGAL'", Integer.class)).isEqualTo(1);
        mockMvc.perform(put("/api/v1/cases/100/legal-recoverables/" + itemId).header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Daño material actualizado\",\"amount\":600,\"expectedPaymentDate\":\"2026-03-02\",\"sumsToWorkshop\":true,\"effectivePaymentDate\":\"2026-03-03\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.collectionStatusCode").value("COBRADO"));
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM movimientos_financieros WHERE origen_flujo_codigo = 'LEGAL'", Integer.class)).isEqualTo(1);
        mockMvc.perform(put("/api/v1/cases/100/legal-recoverables/" + itemId).header("X-User-Id", "3").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"concept\":\"Daño material actualizado\",\"amount\":600,\"sumsToWorkshop\":false}"))
                .andExpect(status().isOk());
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM movimientos_financieros WHERE origen_flujo_codigo = 'LEGAL'", Integer.class)).isEqualTo(0);
    }

    private void seedBaseData() {
        jdbcTemplate.update("INSERT INTO usuarios (id, public_id, username, email, password_hash, nombre, apellido, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", 3L, "00000000-0000-0000-0000-000000000300", "operador", "operador@tallerzapata.local", "hash", "Olivia", "Operadora", true);
        jdbcTemplate.update("INSERT INTO usuario_roles (id, usuario_id, rol_id, organizacion_id, sucursal_id, activo) VALUES (?, ?, ?, ?, ?, ?)", 3L, 3L, 2L, 1L, 1L, true);
        jdbcTemplate.update("INSERT INTO personas (id, public_id, tipo_persona, nombre, apellido, nombre_mostrar, tipo_documento_codigo, numero_documento, numero_documento_normalizado, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 10L, "00000000-0000-0000-0000-000000001010", "fisica", "Carlos", "Cliente", "Carlos Cliente", "DNI", "30111222", "30111222", true);
        jdbcTemplate.update("INSERT INTO vehiculos (id, public_id, dominio, dominio_normalizado, activo) VALUES (?, ?, ?, ?, ?)", 10L, "00000000-0000-0000-0000-000000002010", "AB123CD", "AB123CD", true);
        jdbcTemplate.update("INSERT INTO casos (id, public_id, codigo_carpeta, numero_orden, tipo_tramite_id, organizacion_id, sucursal_id, vehiculo_principal_id, cliente_principal_persona_id, referenciado, usuario_creador_id, estado_tramite_actual_id, estado_reparacion_actual_id, estado_pago_actual_id, estado_documentacion_actual_id, estado_legal_actual_id, prioridad_codigo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 100L, "00000000-0000-0000-0000-000000003100", "0100PZ", 100L, 2L, 1L, 1L, 10L, 10L, false, 1L, 1L, 4L, 7L, 9L, 11L, "MEDIA");
        jdbcTemplate.update("INSERT INTO caso_personas (id, caso_id, persona_id, rol_caso_codigo, vehiculo_id, es_principal, notas) VALUES (?, ?, ?, ?, ?, ?, ?)", 1L, 100L, 10L, "CLIENTE", null, true, null);
    }

    private void setCaseType(String caseTypeCode) {
        jdbcTemplate.update("""
                UPDATE casos
                SET tipo_tramite_id = (SELECT id FROM tipos_tramite WHERE codigo = ?)
                WHERE id = ?
                """, caseTypeCode, 100L);
    }
}
