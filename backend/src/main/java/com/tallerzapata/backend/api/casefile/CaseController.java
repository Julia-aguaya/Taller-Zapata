package com.tallerzapata.backend.api.casefile;

import com.tallerzapata.backend.application.casefile.CaseService;
import com.tallerzapata.backend.application.casefile.CaseDeletionService;
import com.tallerzapata.backend.application.casefile.CaseAuditService;
import com.tallerzapata.backend.application.casefile.CaseListFilters;
import com.tallerzapata.backend.application.casefile.CaseReadinessService;
import com.tallerzapata.backend.application.casefile.CaseWorkspaceService;
import com.tallerzapata.backend.application.casefile.CaseWorkflowService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.time.LocalDate;

@RestController
@RequestMapping("/api/v1/cases")
@Tag(name = "Casos", description = "Gestion de expedientes/casos del taller, workflow, auditoria y relaciones")
public class CaseController {

    private final CaseService caseService;
    private final CaseDeletionService caseDeletionService;
    private final CaseReadinessService caseReadinessService;
    private final CaseWorkspaceService caseWorkspaceService;
    private final CaseWorkflowService caseWorkflowService;
    private final CaseAuditService caseAuditService;

    public CaseController(
            CaseService caseService,
            CaseDeletionService caseDeletionService,
            CaseReadinessService caseReadinessService,
            CaseWorkspaceService caseWorkspaceService,
            CaseWorkflowService caseWorkflowService,
            CaseAuditService caseAuditService
    ) {
        this.caseService = caseService;
        this.caseDeletionService = caseDeletionService;
        this.caseReadinessService = caseReadinessService;
        this.caseWorkspaceService = caseWorkspaceService;
        this.caseWorkflowService = caseWorkflowService;
        this.caseAuditService = caseAuditService;
    }

    @Operation(summary = "Listar casos", description = "Devuelve una pagina de casos con filtros opcionales por organizacion y sucursal")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping
    public CasePageResponse list(
            @RequestParam(name = "page", defaultValue = "0") int page,
            @RequestParam(name = "size", defaultValue = "50") int size,
            @RequestParam(name = "organizationId", required = false) Long organizationId,
            @RequestParam(name = "branchId", required = false) Long branchId,
            @RequestParam(name = "folderStatus", required = false) String folderStatus,
            @RequestParam(name = "openedFrom", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate openedFrom,
            @RequestParam(name = "openedTo", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate openedTo,
            @RequestParam(name = "paidFrom", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate paidFrom,
            @RequestParam(name = "paidTo", required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate paidTo,
            @RequestParam(name = "caseTypeCode", required = false) String caseTypeCode,
            @RequestParam(name = "opinionCode", required = false) String opinionCode,
            @RequestParam(name = "managerCode", required = false) String managerCode,
            @RequestParam(name = "visibleTramiteState", required = false) String visibleTramiteState,
            @RequestParam(name = "visibleRepairState", required = false) String visibleRepairState,
            @RequestParam(name = "paymentStateCode", required = false) String paymentStateCode,
            @RequestParam(name = "hasPendingTasks", required = false) Boolean hasPendingTasks,
            @RequestParam(name = "pendingTaskAssignedUserId", required = false) Long pendingTaskAssignedUserId,
            @RequestParam(name = "companyId", required = false) Long companyId,
            @RequestParam(name = "q", required = false) String q
    ) {
        return caseService.list(
                page,
                size,
                organizationId,
                branchId,
                new CaseListFilters(
                        folderStatus,
                        openedFrom,
                        openedTo,
                        paidFrom,
                        paidTo,
                        caseTypeCode,
                        opinionCode,
                        managerCode,
                        visibleTramiteState,
                        visibleRepairState,
                        paymentStateCode,
                        hasPendingTasks,
                        pendingTaskAssignedUserId,
                        companyId,
                        q
                )
        );
    }

    @Operation(summary = "Listar catalogos de casos", description = "Devuelve los catalogos necesarios para crear/editar casos")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/catalogs")
    public CaseCatalogsResponse listCatalogs() {
        return caseService.listCatalogs();
    }

    @Operation(summary = "Obtener caso por ID", description = "Devuelve los detalles de un caso especifico")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/{caseId}")
    public CaseResponse getById(@PathVariable Long caseId) {
        return caseService.getById(caseId);
    }

    @Operation(summary = "Obtener readiness del caso", description = "Devuelve el estado de habilitacion, completitud y bloqueos por solapa")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/{caseId}/readiness")
    public CaseReadinessResponse getReadiness(@PathVariable Long caseId) {
        return caseReadinessService.getReadiness(caseId);
    }

    @Operation(summary = "Obtener workspace del caso", description = "Devuelve el bootstrap compuesto de la carpeta para evitar waterfalls en frontend")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/{caseId}/workspace")
    public CaseWorkspaceResponse getWorkspace(@PathVariable Long caseId) {
        return caseWorkspaceService.getWorkspace(caseId);
    }

    @Operation(summary = "Crear caso", description = "Crea un nuevo caso/expediente en el sistema")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping
    public CaseResponse create(@RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey, @Valid @RequestBody CaseCreateRequest request, HttpServletRequest httpRequest) {
        return caseService.create(request, idempotencyKey, httpRequest);
    }

    @Operation(summary = "Crear caso con referenciador", description = "Crea una carpeta y su referenciador en una sola transaccion")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/with-referenciador")
    public CaseResponse createWithReferenciador(@RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey, @Valid @RequestBody CaseCreateWithReferenciadorRequest request, HttpServletRequest httpRequest) {
        return caseService.createWithReferenciador(request, idempotencyKey, httpRequest);
    }

    @Operation(summary = "Crear caso con seguro", description = "Crea una carpeta y su contacto tramitador de aseguradora en una sola transaccion")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/with-insurance")
    public CaseResponse createWithInsurance(@RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey, @Valid @RequestBody CaseCreateWithInsuranceRequest request, HttpServletRequest httpRequest) {
        return caseService.createWithInsurance(request, idempotencyKey, httpRequest);
    }

    @Operation(summary = "Actualizar caso", description = "Actualiza los datos de un caso existente")
    @ApiResponse(responseCode = "200", description = "OK")
    @PutMapping("/{caseId}")
    public CaseResponse update(
            @PathVariable Long caseId,
            @RequestBody CaseUpdateRequest request,
            HttpServletRequest httpRequest
    ) {
        return caseService.update(caseId, request, httpRequest);
    }

    @Operation(summary = "Eliminar caso", description = "Elimina definitivamente una carpeta sin actividad. Requiere permiso caso.eliminar (solo admin)")
    @ApiResponse(responseCode = "200", description = "OK")
    @DeleteMapping("/{caseId}")
    public void delete(
            @PathVariable Long caseId,
            @RequestBody DeleteCaseRequest request,
            HttpServletRequest httpRequest
    ) {
        caseDeletionService.delete(caseId, request.reason(), httpRequest);
    }

    @Operation(summary = "Listar relaciones de caso", description = "Devuelve las relaciones de un caso con otros casos")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/{caseId}/relations")
    public List<CaseRelationResponse> listRelations(@PathVariable Long caseId) {
        return caseService.listRelations(caseId);
    }

    @Operation(summary = "Crear relacion de caso", description = "Relaciona un caso con otro caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/{caseId}/relations")
    public CaseRelationResponse createRelation(
            @PathVariable Long caseId,
            @Valid @RequestBody CaseRelationCreateRequest request,
            HttpServletRequest httpRequest
    ) {
        return caseService.createRelation(caseId, request, httpRequest);
    }

    @Operation(summary = "Transicionar workflow", description = "Ejecuta una transicion de estado en el workflow del caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/{caseId}/workflow/transitions")
    public void transition(
            @PathVariable Long caseId,
            @Valid @RequestBody CaseWorkflowTransitionRequest request,
            HttpServletRequest httpRequest
    ) {
        caseWorkflowService.transition(caseId, request, httpRequest);
    }

    @Operation(summary = "Historial de workflow", description = "Devuelve el historial de transiciones de workflow de un caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/{caseId}/workflow/history")
    public List<CaseWorkflowHistoryResponse> history(@PathVariable Long caseId) {
        return caseWorkflowService.getHistory(caseId);
    }

    @Operation(summary = "Listar acciones de workflow", description = "Devuelve las acciones disponibles para el estado actual del caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/{caseId}/workflow/actions")
    public CaseWorkflowActionsResponse listWorkflowActions(
            @PathVariable Long caseId,
            @RequestParam(name = "domain", required = false) String domain
    ) {
        return caseWorkflowService.getAvailableActions(caseId, domain);
    }

    @Operation(summary = "Definir estado visible manual", description = "Permite fijar o limpiar el estado visible de tramite o reparacion")
    @ApiResponse(responseCode = "200", description = "OK")
    @PutMapping("/{caseId}/visible-states")
    public void overrideVisibleState(
            @PathVariable Long caseId,
            @RequestBody CaseVisibleStateOverrideRequest request,
            HttpServletRequest httpRequest
    ) {
        caseWorkflowService.overrideVisibleState(caseId, request, httpRequest);
    }

    @Operation(summary = "Marcar un vehículo como no reparable", description = "Completa la gestión de reparación sin modificar el estado del trámite")
    @PostMapping("/{caseId}/repair/no-repair")
    public CaseResponse markNoRepair(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request, HttpServletRequest httpRequest) {
        caseWorkflowService.markNoRepair(caseId, request.reason(), httpRequest);
        return caseService.getById(caseId);
    }

    @Operation(summary = "Revertir vehículo no reparable", description = "Restablece el seguimiento automático de la reparación")
    @PostMapping("/{caseId}/repair/no-repair/revert")
    public CaseResponse revertNoRepair(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request, HttpServletRequest httpRequest) {
        caseWorkflowService.revertNoRepair(caseId, request.reason(), httpRequest);
        return caseService.getById(caseId);
    }

    @Operation(summary = "Marcar TODO_RIESGO como no reparable")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/{caseId}/todo-riesgo/no-repair")
    public CaseResponse markTodoRiesgoNoRepair(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request) {
        caseWorkflowService.markTodoRiesgoNoRepair(caseId, request.reason());
        return caseService.getById(caseId);
    }

    @Operation(summary = "Revertir no reparable en TODO_RIESGO")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/{caseId}/todo-riesgo/no-repair/revert")
    public CaseResponse revertTodoRiesgoNoRepair(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request) {
        caseWorkflowService.revertTodoRiesgoNoRepair(caseId, request.reason());
        return caseService.getById(caseId);
    }

    @Operation(summary = "Marcar TODO_RIESGO reparado urgente")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/{caseId}/todo-riesgo/urgent-repaired")
    public CaseResponse markTodoRiesgoUrgentRepaired(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request) {
        caseWorkflowService.markTodoRiesgoUrgentRepaired(caseId, request.reason());
        return caseService.getById(caseId);
    }

    @PostMapping("/{caseId}/cleas/no-repair")
    public CaseResponse markCleasNoRepair(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request) { caseWorkflowService.markTodoRiesgoNoRepair(caseId, request.reason()); return caseService.getById(caseId); }
    @PostMapping("/{caseId}/cleas/no-repair/revert")
    public CaseResponse revertCleasNoRepair(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request) { caseWorkflowService.revertTodoRiesgoNoRepair(caseId, request.reason()); return caseService.getById(caseId); }
    @PostMapping("/{caseId}/cleas/urgent-repaired")
    public CaseResponse markCleasUrgentRepaired(@PathVariable Long caseId, @Valid @RequestBody TodoRiesgoNoRepairRequest request) { caseWorkflowService.markTodoRiesgoUrgentRepaired(caseId, request.reason()); return caseService.getById(caseId); }

    @Operation(summary = "Agregar nota al caso", description = "Registra una anotacion manual en la auditoria del caso")
    @ApiResponse(responseCode = "200", description = "OK")
    @PostMapping("/{caseId}/notes")
    public void addNote(
            @PathVariable Long caseId,
            @Valid @RequestBody CaseNoteCreateRequest request,
            HttpServletRequest httpRequest
    ) {
        caseAuditService.registerNote(caseId, request.text(), httpRequest);
    }

    @Operation(summary = "Listar eventos de auditoria", description = "Devuelve el log de auditoria de un caso con filtros opcionales")
    @ApiResponse(responseCode = "200", description = "OK")
    @GetMapping("/{caseId}/audit/events")
    public List<CaseAuditEventResponse> listAuditEvents(
            @PathVariable Long caseId,
            @RequestParam(name = "actionCode", required = false) String actionCode,
            @RequestParam(name = "domain", required = false) String domain,
            @RequestParam(name = "userId", required = false) Long userId,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @RequestParam(name = "size", defaultValue = "50") int size
    ) {
        return caseAuditService.listCaseAuditEvents(caseId, actionCode, domain, userId, page, size);
    }
}
