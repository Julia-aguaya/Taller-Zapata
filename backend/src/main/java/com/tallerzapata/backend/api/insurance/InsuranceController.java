package com.tallerzapata.backend.api.insurance;

import com.tallerzapata.backend.application.casefile.TramitePdfService;
import com.tallerzapata.backend.application.insurance.InsuranceCatalogService;
import com.tallerzapata.backend.application.insurance.LegalRecoverableItemService;
import com.tallerzapata.backend.application.insurance.InsuranceService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Seguros y Legal", description = "Gestion de aseguradoras, procesos de seguro, franquicias, CLEAS, terceros y aspectos legales")
public class InsuranceController {
    private final InsuranceCatalogService insuranceCatalogService;
    private final InsuranceService insuranceService;
    private final LegalRecoverableItemService legalRecoverableItemService;
    private final TramitePdfService tramitePdfService;

    public InsuranceController(InsuranceCatalogService insuranceCatalogService, InsuranceService insuranceService, LegalRecoverableItemService legalRecoverableItemService, TramitePdfService tramitePdfService) {
        this.insuranceCatalogService = insuranceCatalogService;
        this.insuranceService = insuranceService;
        this.legalRecoverableItemService = legalRecoverableItemService;
        this.tramitePdfService = tramitePdfService;
    }

    @Operation(summary = "Listar catalogos de seguros", description = "Devuelve los catalogos disponibles para seguros")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/insurance/catalogs")
    public InsuranceCatalogsResponse listCatalogs() { return insuranceCatalogService.listCatalogs(); }

    @Operation(summary = "Listar companias aseguradoras", description = "Devuelve el listado de companias de seguro")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/insurance/companies")
    public List<InsuranceCompanyResponse> listCompanies(@RequestParam(defaultValue = "") String q, @RequestParam(required = false) Boolean active) { return insuranceService.listCompanies(q, active); }

    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/insurance/companies/{companyId}")
    public InsuranceCompanyResponse getCompany(@PathVariable Long companyId) { return insuranceService.getCompany(companyId); }

    @Operation(summary = "Crear compania aseguradora", description = "Crea una nueva compania de seguro")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/insurance/companies")
    public InsuranceCompanyResponse createCompany(@Valid @RequestBody InsuranceCompanyCreateRequest request, HttpServletRequest httpRequest) { return insuranceService.createCompany(request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/insurance/companies/{companyId}")
    public InsuranceCompanyResponse updateCompany(@PathVariable Long companyId, @Valid @RequestBody InsuranceCompanyUpdateRequest request, HttpServletRequest httpRequest) { return insuranceService.updateCompany(companyId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/insurance/companies/{companyId}/deactivate")
    public InsuranceCompanyResponse deactivateCompany(@PathVariable Long companyId, HttpServletRequest httpRequest) { return insuranceService.deactivateCompany(companyId, httpRequest); }

    @Operation(summary = "Listar contactos de aseguradora", description = "Devuelve los contactos de una compania de seguro")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/insurance/companies/{companyId}/contacts")
    public List<InsuranceCompanyContactResponse> listCompanyContacts(@PathVariable Long companyId) { return insuranceService.listCompanyContacts(companyId); }

    @Operation(summary = "Crear contacto de aseguradora", description = "Agrega un contacto a una compania de seguro")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/insurance/companies/{companyId}/contacts")
    public InsuranceCompanyContactResponse createCompanyContact(@PathVariable Long companyId, @Valid @RequestBody InsuranceCompanyContactCreateRequest request, HttpServletRequest httpRequest) { return insuranceService.createCompanyContact(companyId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @DeleteMapping("/insurance/companies/{companyId}/contacts/{contactId}")
    public void deleteCompanyContact(@PathVariable Long companyId, @PathVariable Long contactId, HttpServletRequest httpRequest) { insuranceService.deleteCompanyContact(companyId, contactId, httpRequest); }

    @Operation(summary = "Obtener seguro de caso", description = "Devuelve la informacion de seguro de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/insurance")
    public CaseInsuranceResponse getCaseInsurance(@PathVariable Long caseId) { return insuranceService.getCaseInsurance(caseId); }

    @Operation(summary = "Actualizar seguro de caso", description = "Crea o actualiza la informacion de seguro de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/insurance")
    public CaseInsuranceResponse upsertCaseInsurance(@PathVariable Long caseId, @Valid @RequestBody CaseInsuranceUpsertRequest request, HttpServletRequest httpRequest) { return insuranceService.upsertCaseInsurance(caseId, request, httpRequest); }

    @Operation(summary = "Obtener procesamiento de seguro", description = "Devuelve el estado de procesamiento del seguro de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/insurance-processing")
    public InsuranceProcessingResponse getCaseInsuranceProcessing(@PathVariable Long caseId) { return insuranceService.getCaseInsuranceProcessing(caseId); }

    @Operation(summary = "Actualizar parcialmente el procesamiento de seguro", description = "Actualiza campos operativos y devuelve derivados calculados por el servidor")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PatchMapping("/cases/{caseId}/insurance-processing")
    public InsuranceProcessingResponse patchCaseInsuranceProcessing(@PathVariable Long caseId, @RequestBody InsuranceProcessingPatchRequest request, HttpServletRequest httpRequest) { return insuranceService.patchCaseInsuranceProcessing(caseId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/cases/{caseId}/insurance-processing/below-minimum-approval")
    public InsuranceProcessingResponse approveBelowMinimumAgreement(@PathVariable Long caseId, HttpServletRequest httpRequest) { return insuranceService.approveBelowMinimumAgreement(caseId, httpRequest); }

    @Operation(summary = "Obtener franquicia de caso", description = "Devuelve la informacion de franquicia de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/franchise")
    public CaseFranchiseResponse getCaseFranchise(@PathVariable Long caseId) { return insuranceService.getCaseFranchise(caseId); }

    @Operation(summary = "Actualizar franquicia de caso", description = "Crea o actualiza la franquicia de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/franchise")
    public CaseFranchiseResponse upsertCaseFranchise(@PathVariable Long caseId, @RequestBody CaseFranchiseUpsertRequest request, HttpServletRequest httpRequest) { return insuranceService.upsertCaseFranchise(caseId, request, httpRequest); }

    @Operation(summary = "Obtener CLEAS de caso", description = "Devuelve la informacion CLEAS de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/cleas")
    public CaseCleasResponse getCaseCleas(@PathVariable Long caseId) { return insuranceService.getCaseCleas(caseId); }

    @Operation(summary = "Actualizar CLEAS de caso", description = "Crea o actualiza la informacion CLEAS de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/cleas")
    public CaseCleasResponse upsertCaseCleas(@PathVariable Long caseId, @RequestBody CaseCleasUpsertRequest request, HttpServletRequest httpRequest) { return insuranceService.upsertCaseCleas(caseId, request, httpRequest); }

    @Operation(summary = "Obtener tercero de caso", description = "Devuelve la informacion de terceros involucrados en un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/third-party")
    public CaseThirdPartyResponse getCaseThirdParty(@PathVariable Long caseId) { return insuranceService.getCaseThirdParty(caseId); }

    @Operation(summary = "Actualizar tercero de caso", description = "Crea o actualiza la informacion de terceros de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/third-party")
    public CaseThirdPartyResponse upsertCaseThirdParty(@PathVariable Long caseId, @RequestBody CaseThirdPartyUpsertRequest request, HttpServletRequest httpRequest) { return insuranceService.upsertCaseThirdParty(caseId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/lawyer-third-party-incident")
    public LawyerThirdPartyIncidentResponse getLawyerThirdPartyIncident(@PathVariable Long caseId) { return insuranceService.getLawyerThirdPartyIncident(caseId); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/lawyer-third-party-incident")
    public LawyerThirdPartyIncidentResponse upsertLawyerThirdPartyIncident(@PathVariable Long caseId, @RequestBody LawyerThirdPartyIncidentUpsertRequest request, HttpServletRequest httpRequest) { return insuranceService.upsertLawyerThirdPartyIncident(caseId, request, httpRequest); }

    @Operation(summary = "Obtener datos operativos de reclamo de terceros por taller")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/third-party-workshop")
    public CaseThirdPartyWorkshopResponse getCaseThirdPartyWorkshop(@PathVariable Long caseId) { return insuranceService.getCaseThirdPartyWorkshop(caseId); }

    @Operation(summary = "Actualizar datos operativos de reclamo de terceros por taller")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/third-party-workshop")
    public CaseThirdPartyWorkshopResponse upsertCaseThirdPartyWorkshop(@PathVariable Long caseId, @Valid @RequestBody CaseThirdPartyWorkshopUpsertRequest request, HttpServletRequest httpRequest) { return insuranceService.upsertCaseThirdPartyWorkshop(caseId, request, httpRequest); }

    @Operation(summary = "Obtener legal de caso", description = "Devuelve la informacion legal de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/legal")
    public CaseLegalResponse getCaseLegal(@PathVariable Long caseId) { return insuranceService.getCaseLegal(caseId); }

    @Operation(summary = "Actualizar legal de caso", description = "Crea o actualiza la informacion legal de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/legal")
    public CaseLegalResponse upsertCaseLegal(@PathVariable Long caseId, @RequestBody CaseLegalUpsertRequest request, HttpServletRequest httpRequest) { return insuranceService.upsertCaseLegal(caseId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PatchMapping("/cases/{caseId}/legal/notes")
    public CaseLegalResponse updateCaseLegalNotes(@PathVariable Long caseId, @RequestBody CaseLegalNotesUpdateRequest request, HttpServletRequest httpRequest) {
        return insuranceService.updateCaseLegalNotes(caseId, request, httpRequest);
    }

    @Operation(summary = "Listar novedades legales", description = "Devuelve las novedades legales de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/legal-news")
    public List<LegalNewsResponse> listCaseLegalNews(@PathVariable Long caseId) { return insuranceService.listCaseLegalNews(caseId); }

    @Operation(summary = "Crear novedad legal", description = "Agrega una novedad legal a un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/cases/{caseId}/legal-news")
    public LegalNewsResponse createCaseLegalNews(@PathVariable Long caseId, @RequestBody LegalNewsCreateRequest request, HttpServletRequest httpRequest) { return insuranceService.createCaseLegalNews(caseId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/legal-news/{newsId}")
    public LegalNewsResponse updateCaseLegalNews(@PathVariable Long caseId, @PathVariable Long newsId, @RequestBody LegalNewsUpdateRequest request, HttpServletRequest httpRequest) { return insuranceService.updateCaseLegalNews(caseId, newsId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @DeleteMapping("/cases/{caseId}/legal-news/{newsId}")
    public void deleteCaseLegalNews(@PathVariable Long caseId, @PathVariable Long newsId, HttpServletRequest httpRequest) { insuranceService.deleteCaseLegalNews(caseId, newsId, httpRequest); }

    @Operation(summary = "Listar gastos legales", description = "Devuelve los gastos legales de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/legal-expenses")
    public List<LegalExpenseResponse> listCaseLegalExpenses(@PathVariable Long caseId) { return insuranceService.listCaseLegalExpenses(caseId); }

    @Operation(summary = "Crear gasto legal", description = "Agrega un gasto legal a un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/cases/{caseId}/legal-expenses")
    public LegalExpenseResponse createCaseLegalExpense(@PathVariable Long caseId, @RequestBody LegalExpenseCreateRequest request, HttpServletRequest httpRequest) { return insuranceService.createCaseLegalExpense(caseId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/legal-expenses/{expenseId}")
    public LegalExpenseResponse updateCaseLegalExpense(@PathVariable Long caseId, @PathVariable Long expenseId, @RequestBody LegalExpenseUpdateRequest request, HttpServletRequest httpRequest) { return insuranceService.updateCaseLegalExpense(caseId, expenseId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @DeleteMapping("/cases/{caseId}/legal-expenses/{expenseId}")
    public void deleteCaseLegalExpense(@PathVariable Long caseId, @PathVariable Long expenseId, HttpServletRequest httpRequest) { insuranceService.deleteCaseLegalExpense(caseId, expenseId, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/legal-expenses/export")
    public ResponseEntity<byte[]> exportCaseLegalExpenses(@PathVariable Long caseId) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=erogaciones-legales-" + caseId + ".xlsx")
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .body(insuranceService.exportCaseLegalExpenses(caseId));
    }

    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/legal-recoverables")
    public List<LegalRecoverableItemResponse> listLegalRecoverables(@PathVariable Long caseId) { return legalRecoverableItemService.list(caseId); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/cases/{caseId}/legal-recoverables")
    public LegalRecoverableItemResponse createLegalRecoverable(@PathVariable Long caseId, @RequestBody LegalRecoverableItemCreateRequest request, HttpServletRequest httpRequest) { return legalRecoverableItemService.create(caseId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/legal-recoverables/{itemId}")
    public LegalRecoverableItemResponse updateLegalRecoverable(@PathVariable Long caseId, @PathVariable Long itemId, @RequestBody LegalRecoverableItemUpdateRequest request, HttpServletRequest httpRequest) { return legalRecoverableItemService.update(caseId, itemId, request, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @DeleteMapping("/cases/{caseId}/legal-recoverables/{itemId}")
    public void deleteLegalRecoverable(@PathVariable Long caseId, @PathVariable Long itemId, HttpServletRequest httpRequest) { legalRecoverableItemService.delete(caseId, itemId, httpRequest); }

    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/cases/{caseId}/legal-recoverables/{itemId}/collect")
    public LegalRecoverableItemResponse collectLegalRecoverable(@PathVariable Long caseId, @PathVariable Long itemId, HttpServletRequest httpRequest) { return legalRecoverableItemService.markCollected(caseId, itemId, httpRequest); }

    @Operation(summary = "Listar lesionados del expediente", description = "Devuelve los lesionados cargados en la gestion legal del caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/legal/lesionados")
    public List<LegalLesionadoResponse> listCaseLegalLesionados(@PathVariable Long caseId) { return insuranceService.listCaseLegalLesionados(caseId); }

    @Operation(summary = "Registrar lesionado", description = "Agrega un lesionado al expediente legal del caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PostMapping("/cases/{caseId}/legal/lesionados")
    public LegalLesionadoResponse createCaseLegalLesionado(@PathVariable Long caseId, @RequestBody LegalLesionadoCreateRequest request, HttpServletRequest httpRequest) { return insuranceService.createCaseLegalLesionado(caseId, request, httpRequest); }

    @Operation(summary = "Actualizar lesionado", description = "Modifica los datos de un lesionado del expediente legal")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @PutMapping("/cases/{caseId}/legal/lesionados/{lesionadoId}")
    public LegalLesionadoResponse updateCaseLegalLesionado(@PathVariable Long caseId, @PathVariable Long lesionadoId, @RequestBody LegalLesionadoCreateRequest request, HttpServletRequest httpRequest) { return insuranceService.updateCaseLegalLesionado(caseId, lesionadoId, request, httpRequest); }

    @Operation(summary = "Eliminar lesionado", description = "Quita un lesionado del expediente legal")
    @ApiResponse(responseCode = "200", description = "OK")
    @PreAuthorize("hasAuthority('seguro.crear')")
    @DeleteMapping("/cases/{caseId}/legal/lesionados/{lesionadoId}")
    public void deleteCaseLegalLesionado(@PathVariable Long caseId, @PathVariable Long lesionadoId, HttpServletRequest httpRequest) { insuranceService.deleteCaseLegalLesionado(caseId, lesionadoId, httpRequest); }

    @Operation(summary = "Generar PDF de gestion del tramite", description = "Genera un PDF con todos los datos del tramite del caso")
    @ApiResponse(responseCode = "200", description = "PDF generado")
    @PreAuthorize("hasAuthority('seguro.ver')")
    @GetMapping("/cases/{caseId}/tramite/pdf")
    public ResponseEntity<byte[]> getTramitePdf(@PathVariable Long caseId) {
        byte[] pdf = tramitePdfService.generate(caseId);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=tramite-" + caseId + ".pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }
}
